// Pure, deterministic astrophotography scoring engine (no network calls).
// Implements SPEC.md section 1 Forecast shape and Verdict rules.

import {
  getSunPosition,
  getMoonPosition,
  getNightAstro,
  getMeteorEvents,
  getVisiblePlanets,
  computeOutlook,
  getLocalParts,
  getLocalDateStr,
  parseLocalTime,
  formatLocalIso,
  formatShortLocalTime,
  addDaysToDateStr
} from './astro.js';
import { createEngineError } from './errors.js';
import { getNightTargets } from './targets.js';
import { parseKpForecast, evaluateNightAurora } from './aurora.js';
import { parseIssElements, findIssPasses } from './passes.js';

const HOUR_MS = 3600000;
const STEP_MS = 30 * 60 * 1000; // 30-min resolution for window search
const MIN_WINDOW_STEPS = 3; // 90 minutes minimum

const VALID_SKIES = new Set(['city', 'suburb', 'rural', 'dark']);
const VALID_GEARS = new Set(['phone', 'camera', 'smart-telescope', 'telescope', 'any']);

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round(v) {
  return Math.round(v);
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function avg(arr) {
  if (!arr.length) return 0;
  return arr.reduce((s, x) => s + x, 0) / arr.length;
}

// --- Weather parsing & interpolation ---

/**
 * Clean a numeric hourly array of length `len`:
 * - Non-finite / null / undefined entries are linearly interpolated from nearest valid neighbors.
 * - If the entire array is missing or empty of valid numbers, returns null.
 */
function fillNumericSeries(arr, len, minVal = -Infinity, maxVal = Infinity) {
  if (!Array.isArray(arr)) return null;
  const vals = new Array(len).fill(null);
  let validCount = 0;
  for (let i = 0; i < len; i++) {
    const raw = arr[i];
    if (raw === null || raw === undefined || raw === '') continue;
    const n = Number(raw);
    if (Number.isFinite(n)) {
      vals[i] = clamp(n, minVal, maxVal);
      validCount++;
    }
  }
  if (validCount === 0) return null;
  if (validCount === len) return vals;

  // Fill leading/trailing/interior gaps from nearest valid neighbors
  let prevIdx = -1;
  for (let i = 0; i < len; i++) {
    if (vals[i] !== null) {
      if (prevIdx === -1) {
        for (let k = 0; k < i; k++) vals[k] = vals[i];
      } else if (i - prevIdx > 1) {
        const span = i - prevIdx;
        for (let k = prevIdx + 1; k < i; k++) {
          vals[k] = lerp(vals[prevIdx], vals[i], (k - prevIdx) / span);
        }
      }
      prevIdx = i;
    }
  }
  if (prevIdx >= 0 && prevIdx < len - 1) {
    for (let k = prevIdx + 1; k < len; k++) vals[k] = vals[prevIdx];
  }
  return vals;
}

function parseOpenMeteo(openMeteo, timezone) {
  const h = openMeteo?.hourly;
  if (!h || !Array.isArray(h.time) || h.time.length === 0) return [];

  const len = h.time.length;
  const cloudSeries = fillNumericSeries(h.cloud_cover, len, 0, 100);
  const lowSeries = fillNumericSeries(h.cloud_cover_low, len, 0, 100);
  const midSeries = fillNumericSeries(h.cloud_cover_mid, len, 0, 100);
  const highSeries = fillNumericSeries(h.cloud_cover_high, len, 0, 100);
  const hasAnyCloud = Boolean(cloudSeries || lowSeries || midSeries || highSeries);

  const visSeries = fillNumericSeries(h.visibility, len, 0, 200000);
  const humSeries = fillNumericSeries(h.relative_humidity_2m, len, 0, 100);
  const dewSeries = fillNumericSeries(h.dew_point_2m, len, -100, 60);
  const tempSeries = fillNumericSeries(h.temperature_2m, len, -100, 65);
  const windSeries = fillNumericSeries(h.wind_speed_10m, len, 0, 300);
  const gustSeries = fillNumericSeries(h.wind_gusts_10m, len, 0, 400);
  const precipSeries = fillNumericSeries(h.precipitation_probability, len, 0, 100);

  const rows = [];
  let prevTStr = null;
  let prevMs = -Infinity;

  for (let i = 0; i < len; i++) {
    const tStr = h.time[i];
    if (typeof tStr !== 'string' || !tStr) continue;
    const date =
      tStr.includes('Z') || /[+-]\d{2}:\d{2}$/.test(tStr)
        ? new Date(tStr)
        : parseLocalTime(tStr, timezone);
    let ms = date.getTime();
    if (!Number.isFinite(ms)) continue;

    // Preserve the second occurrence of a repeated local hour on DST fall-back nights
    if (tStr === prevTStr && ms <= prevMs) {
      ms = prevMs + HOUR_MS;
    }
    prevTStr = tStr;
    prevMs = ms;

    const cloudLow = lowSeries ? lowSeries[i] : hasAnyCloud ? 0 : 100;
    const cloudMid = midSeries ? midSeries[i] : hasAnyCloud ? 0 : 100;
    const cloudHigh = highSeries ? highSeries[i] : hasAnyCloud ? 0 : 100;
    const cloud = cloudSeries
      ? cloudSeries[i]
      : hasAnyCloud
        ? Math.max(cloudLow, cloudMid, cloudHigh)
        : 100;

    const temp = tempSeries ? tempSeries[i] : 10;
    const dewPoint = dewSeries ? dewSeries[i] : temp - 5;
    const windSpeed = windSeries ? windSeries[i] : 8;
    const windGusts = Math.max(windSpeed, gustSeries ? gustSeries[i] : windSpeed);

    rows.push({
      ms,
      cloud,
      cloudLow,
      cloudMid,
      cloudHigh,
      visibility: visSeries ? visSeries[i] : 15000,
      humidity: humSeries ? humSeries[i] : 65,
      dewPoint,
      temp,
      windSpeed,
      windGusts,
      precipProb: precipSeries ? precipSeries[i] : 0
    });
  }
  rows.sort((a, b) => a.ms - b.ms);
  return rows;
}

function parseSevenTimer(sevenTimer) {
  if (!sevenTimer?.init || !Array.isArray(sevenTimer.dataseries)) return [];
  const s = String(sevenTimer.init);
  if (!/^\d{10}/.test(s)) return [];
  const initMs = Date.UTC(
    Number(s.slice(0, 4)),
    Number(s.slice(4, 6)) - 1,
    Number(s.slice(6, 8)),
    Number(s.slice(8, 10))
  );
  if (!Number.isFinite(initMs)) return [];
  return sevenTimer.dataseries
    .map((d) => {
      const tp = Number(d?.timepoint);
      const seeing = Number(d?.seeing);
      const transparency = Number(d?.transparency);
      return {
        ms: initMs + tp * HOUR_MS,
        seeing: Number.isFinite(seeing) && seeing >= 1 && seeing <= 8 ? seeing : null,
        transparency:
          Number.isFinite(transparency) && transparency >= 1 && transparency <= 8
            ? transparency
            : null
      };
    })
    .filter((d) => Number.isFinite(d.ms) && (d.seeing !== null || d.transparency !== null))
    .sort((a, b) => a.ms - b.ms);
}

function sampleOpenMeteo(rows, ms) {
  if (!rows.length) return null;
  // Never extrapolate past the actual weather feed range (Minor 1)
  if (ms < rows[0].ms || ms > rows[rows.length - 1].ms) {
    return null;
  }
  if (ms <= rows[0].ms) return rows[0];
  if (ms >= rows[rows.length - 1].ms) return rows[rows.length - 1];

  // Binary search
  let lo = 0;
  let hi = rows.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].ms <= ms) lo = mid;
    else hi = mid;
  }
  const a = rows[lo];
  const b = rows[hi];
  const span = b.ms - a.ms;
  const t = span > 0 ? (ms - a.ms) / span : 0;

  return {
    ms,
    cloud: lerp(a.cloud, b.cloud, t),
    cloudLow: lerp(a.cloudLow, b.cloudLow, t),
    cloudMid: lerp(a.cloudMid, b.cloudMid, t),
    cloudHigh: lerp(a.cloudHigh, b.cloudHigh, t),
    visibility: lerp(a.visibility, b.visibility, t),
    humidity: lerp(a.humidity, b.humidity, t),
    dewPoint: lerp(a.dewPoint, b.dewPoint, t),
    temp: lerp(a.temp, b.temp, t),
    windSpeed: lerp(a.windSpeed, b.windSpeed, t),
    windGusts: lerp(a.windGusts, b.windGusts, t),
    precipProb: lerp(a.precipProb, b.precipProb, t)
  };
}

function sampleSevenTimer(rows, ms) {
  if (!rows.length) return null;
  let best = null;
  let bestDiff = Infinity;
  for (const r of rows) {
    const diff = Math.abs(r.ms - ms);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = r;
    }
  }
  // 7Timer is 3-hourly; accept nearest point within 3.5 hours
  if (!best || bestDiff > 3.5 * HOUR_MS) return null;
  return best;
}

// --- Factor scoring functions (conservative by design) ---

function effectiveCloudPct(low, mid, high, total) {
  const opaque = Math.max(low, mid);
  // Thin high cloud counts: weighted at 0.75 so 30% cirrus is treated seriously
  return clamp(Math.max(total * 0.85 + opaque * 0.15, opaque, high * 0.75), 0, 100);
}

function scoreCloud(low, mid, high, total, precipProb = 0) {
  const eff = effectiveCloudPct(low, mid, high, total);
  let score;
  if (eff <= 5) score = 100;
  else if (eff <= 15) score = 100 - ((eff - 5) / 10) * 18; // 100 -> 82
  else if (eff <= 30) score = 82 - ((eff - 15) / 15) * 27; // 82 -> 55
  else if (eff <= 50) score = 55 - ((eff - 30) / 20) * 30; // 55 -> 25
  else score = 25 - ((eff - 50) / 50) * 25; // 25 -> 0

  // Conservative thin high-cloud caps (SPEC: "Thin high cloud counts.")
  if (high >= 50) score = Math.min(score, 48);
  else if (high >= 25) score = Math.min(score, 74);

  // Precipitation risk penalty
  if (precipProb >= 25) {
    score -= (precipProb - 20) * 0.8;
  } else if (precipProb > 10) {
    score -= (precipProb - 10) * 0.4;
  }

  return clamp(round(score), 0, 100);
}

function scoreDarkness(astro) {
  if (!astro.neverFullyDark) {
    if (astro.darkHours >= 4) return 100;
    if (astro.darkHours >= 2.5) return round(85 + ((astro.darkHours - 2.5) / 1.5) * 15); // 85..100
    // Smoothly joins the -18° nautical boundary (65) so there is no cliff at the edge of summer
    return clamp(round(65 + (astro.darkHours / 2.5) * 20), 65, 85);
  }
  // Never reaches astronomical darkness (-18°)
  if (astro.minSunAlt > -6) return 0; // Polar day / civil twilight only
  if (astro.minSunAlt > -12) return round(15 + ((-6 - astro.minSunAlt) / 6) * 25); // 15..40
  // Nautical darkness (-12° to -18°), e.g. London midsummer (-15.1°)
  return round(45 + ((-12 - astro.minSunAlt) / 6) * 20); // 45..65
}

const SKY_MOON_MULT = {
  dark: 1.0,
  rural: 0.9,
  suburb: 0.7,
  city: 0.45
};

function scoreMoon(illumination, upInWindow, upFraction, sky) {
  if (!upInWindow || upFraction <= 0) return 100;
  const mult = SKY_MOON_MULT[sky] ?? 0.7;
  const penalty = illumination * (0.4 + 0.6 * upFraction) * 85 * mult;
  return clamp(round(100 - penalty), 10, 100);
}

const SEVEN_TIMER_SEEING_SCORE = [100, 94, 86, 76, 65, 52, 38, 22];

/**
 * Score atmospheric haze & dew risk using Open-Meteo ONLY so extension and website
 * always produce identical scores and verdicts regardless of 7Timer availability.
 */
function scoreHaze(visibilityM, humidity, temp, dewPoint) {
  let visScore;
  if (visibilityM >= 20000) visScore = 95;
  else if (visibilityM >= 12000) visScore = 78 + ((visibilityM - 12000) / 8000) * 17;
  else if (visibilityM >= 6000) visScore = 50 + ((visibilityM - 6000) / 6000) * 28;
  else if (visibilityM >= 2000) visScore = 20 + ((visibilityM - 2000) / 4000) * 30;
  else visScore = (clamp(visibilityM, 0, 2000) / 2000) * 20; // Fog (< 2 km): 0..20

  let transparencyLabel;
  if (visibilityM >= 20000) transparencyLabel = 'excellent';
  else if (visibilityM >= 12000) transparencyLabel = 'good';
  else if (visibilityM >= 7000) transparencyLabel = 'average';
  else transparencyLabel = 'poor';

  const spread = temp - dewPoint;
  let dewRisk = 'low';
  let dewPenalty = 0;
  if (spread <= 1.5 || humidity >= 92) {
    dewRisk = 'high';
    dewPenalty = 18;
  } else if (spread <= 3.0 || humidity >= 85) {
    dewRisk = 'moderate';
    dewPenalty = 8;
  }

  return {
    transparency: transparencyLabel,
    humidity: clamp(round(humidity), 0, 100),
    dewRisk,
    score: clamp(round(visScore - dewPenalty), 0, 100)
  };
}

const GEAR_WIND_MULT = {
  telescope: 1.25,
  'smart-telescope': 1.0,
  camera: 1.0,
  any: 1.0,
  phone: 0.85
};

function windLimitsForGear(gear) {
  const mult = GEAR_WIND_MULT[gear] ?? 1.0;
  return {
    mult,
    maxGustPerfect: round(25 / mult),
    maxGustNearly: round(35 / mult),
    maxGustUsable: round(40 / mult),
    maxSpeedUsable: round(30 / mult)
  };
}

function scoreWind(speedKmh, gustsKmh, gear) {
  const mult = GEAR_WIND_MULT[gear] ?? 1.0;
  const eff = Math.max(speedKmh, gustsKmh * 0.72) * mult;
  let score;
  if (eff <= 12) score = 100;
  else if (eff <= 18) score = 100 - ((eff - 12) / 6) * 16; // 100 -> 84 (gusts ~25 km/h)
  else if (eff <= 25.5) score = 84 - ((eff - 18) / 7.5) * 24; // 84 -> 60 (gusts ~35 km/h)
  else if (eff <= 30) score = 60 - ((eff - 25.5) / 4.5) * 25; // 60 -> 35 (gusts ~42 km/h)
  else if (eff <= 45) score = 35 - ((eff - 30) / 15) * 35; // 35 -> 0
  else score = 0;
  return clamp(round(score), 0, 100);
}

function scoreSeeing(stSeeing) {
  if (stSeeing == null || !Number.isFinite(stSeeing)) {
    return { value: null, score: null };
  }
  const val = clamp(round(stSeeing), 1, 8);
  return {
    value: val,
    score: SEVEN_TIMER_SEEING_SCORE[val - 1]
  };
}

// --- Slot scoring (used for both hourly[] and 30-min window search) ---

function evaluatePoint(ms, lat, lon, sky, gear, omRows, stRows, moonIllum) {
  const w = sampleOpenMeteo(omRows, ms);
  if (!w) return null;
  const st = sampleSevenTimer(stRows, ms);
  const date = new Date(ms);
  const sunAlt = getSunPosition(date, lat, lon).altitude;
  const moonAlt = getMoonPosition(date, lat, lon).altitude;
  // Match the -0.825° upper-limb moonrise/moonset threshold so moonless windows trim cleanly before moonrise
  const moonUp = moonAlt > -0.825;

  const cScore = scoreCloud(w.cloudLow, w.cloudMid, w.cloudHigh, w.cloud, w.precipProb);
  const mScore = scoreMoon(moonIllum, moonUp, moonUp ? 1 : 0, sky);
  const hRes = scoreHaze(w.visibility, w.humidity, w.temp, w.dewPoint);
  const wScore = scoreWind(w.windSpeed, w.windGusts, gear);

  // Instantaneous quality score (0..100), Open-Meteo + astro only
  const moonW = sky === 'city' ? 0.12 : 0.2;
  const cloudW = sky === 'city' ? 0.54 : 0.48;
  const hazeW = 0.18;
  const windW = 1 - moonW - cloudW - hazeW;

  let slotScore = cScore * cloudW + mScore * moonW + hRes.score * hazeW + wScore * windW;
  slotScore = Math.min(slotScore, cScore + 12, wScore + 20, hRes.score + 20);
  if (w.visibility < 2000) slotScore = Math.min(slotScore, 20);
  if (w.precipProb >= 25) slotScore = Math.min(slotScore, 35);

  // If sun is above -6° (daylight/civil twilight), not usable for stars
  if (sunAlt > -6) slotScore = Math.min(slotScore, 15);
  else if (sunAlt > -12) slotScore = Math.min(slotScore, 45);

  return {
    ms,
    w,
    st,
    sunAlt: round1(sunAlt),
    moonAlt: round1(moonAlt),
    moonUp,
    cScore,
    mScore,
    hRes,
    wScore,
    effCloud: effectiveCloudPct(w.cloudLow, w.cloudMid, w.cloudHigh, w.cloud),
    score: clamp(round(slotScore), 0, 100)
  };
}

// --- Best continuous window finder (min 90 min) ---

function searchBestStretch(slots, mask) {
  let best = null;
  for (let i = 0; i < slots.length - MIN_WINDOW_STEPS; i++) {
    if (!mask[i]) continue;
    let sumScore = 0;
    let sumCloudScore = 0;
    let maxEffCloud = 0;
    let minSlotScore = 100;

    for (let j = i; j < slots.length; j++) {
      if (!mask[j]) break;
      sumScore += slots[j].score;
      sumCloudScore += slots[j].cScore;
      if (slots[j].effCloud > maxEffCloud) maxEffCloud = slots[j].effCloud;
      if (slots[j].score < minSlotScore) minSlotScore = slots[j].score;

      const steps = j - i; // duration in 30-min steps (need >= 3 for 90 min)
      if (steps >= MIN_WINDOW_STEPS) {
        const count = steps + 1;
        const avgScore = sumScore / count;
        const avgCloudScore = sumCloudScore / count;
        const durationHours = (steps * STEP_MS) / HOUR_MS;
        // Prefer cleanest skies and extend across the full continuous clear stretch
        // while penalizing worse cloud/wind/haze slots so mediocre hours end the window.
        const rank = avgScore + durationHours * 0.6 - maxEffCloud * 0.25;
        if (!best || rank > best.rank) {
          best = { startIdx: i, endIdx: j, rank, avgCloudScore, minSlotScore };
        }
      }
    }
  }
  return best;
}

function findBestWindow(slots, { moonIllum = 0, gear = 'any' } = {}) {
  if (slots.length < MIN_WINDOW_STEPS + 1) return null;

  const { maxGustUsable, maxSpeedUsable } = windLimitsForGear(gear);

  // A slot is usable only if cloud, rain, wind/gusts, fog/visibility, and twilight all pass
  const usable = slots.map(
    (s) =>
      s.effCloud <= 32 &&
      s.w.precipProb < 25 &&
      s.w.windGusts <= maxGustUsable &&
      s.w.windSpeed <= maxSpeedUsable &&
      s.w.visibility >= 2000 &&
      s.sunAlt <= -11.5 &&
      s.cScore >= 52
  );

  // Part-night bright Moon: prefer a moonless stretch of >= 90 min when sky is good
  if (moonIllum > 0.25) {
    const moonlessMask = usable.map((ok, idx) => ok && !slots[idx].moonUp);
    const moonlessBest = searchBestStretch(slots, moonlessMask);
    if (moonlessBest && moonlessBest.avgCloudScore >= 72) {
      return moonlessBest;
    }
  }

  return searchBestStretch(slots, usable);
}

// --- Target recommendations (goodFor) ---

function computeGoodFor({ cloud, moon, darkness, haze, wind, sky, gear, window, visiblePlanets }) {
  if (!window || cloud.score < 45 || darkness.score < 20) return [];

  const candidates = [];
  const moonBright = moon.upInWindow && moon.illumination >= 0.35;
  const moonVisible = moon.upInWindow && moon.illumination >= 0.12;
  const moonDark = !moon.upInWindow || moon.illumination <= 0.25;
  const hasBrightPlanet = Array.isArray(visiblePlanets) && visiblePlanets.length > 0;

  if (gear === 'smart-telescope') {
    // Smart telescopes (e.g. DWARFLAB Dwarf mini, Seestar): excel at deep-sky (even in cities via stacking/dual-band) and the Moon
    if (cloud.score >= 65 && haze.score >= 48 && wind.score >= 48) {
      let ds = 94;
      if (moonBright && moon.illumination >= 0.75) ds -= 12;
      else if (moonBright) ds -= 5;
      if (darkness.neverFullyDark) ds -= 12;
      candidates.push({ id: 'deep-sky', score: ds });
    }
    if (moonVisible) {
      const ms = 78 + moon.illumination * 22;
      candidates.push({ id: 'moon', score: ms });
    }
    if (hasBrightPlanet && cloud.score >= 70) {
      // Wide-field smart telescopes can capture bright planets, but behind deep-sky and Moon
      candidates.push({ id: 'planets', score: 56 });
    }
    if (sky !== 'city' && !darkness.neverFullyDark && cloud.score >= 72 && haze.score >= 60 && moonDark) {
      candidates.push({ id: 'wide-field', score: 66 });
    }
  } else if (gear === 'phone') {
    // Phones: wide-field under dark skies, star trails, and bright Moon (no deep-sky or planets)
    if (sky !== 'city' && !darkness.neverFullyDark && cloud.score >= 72 && haze.score >= 60 && moonDark) {
      candidates.push({ id: 'wide-field', score: sky === 'dark' ? 94 : sky === 'rural' ? 86 : 74 });
    }
    if (cloud.score >= 65 && wind.score >= 45) {
      candidates.push({ id: 'star-trails', score: sky === 'city' ? 82 : 72 });
    }
    if (moonVisible && moon.illumination >= 0.25) {
      candidates.push({ id: 'moon', score: 68 + moon.illumination * 20 });
    }
  } else if (gear === 'camera') {
    // DSLR / mirrorless camera: wide-field, star trails, bright deep-sky, Moon
    if (sky !== 'city' && !darkness.neverFullyDark && cloud.score >= 72 && haze.score >= 60 && moonDark) {
      candidates.push({ id: 'wide-field', score: sky === 'dark' ? 96 : sky === 'rural' ? 88 : 76 });
    }
    if (sky !== 'city' && !darkness.neverFullyDark && cloud.score >= 68 && haze.score >= 52 && wind.score >= 48) {
      let ds = sky === 'dark' ? 90 : sky === 'rural' ? 82 : 70;
      if (moonBright) ds -= 30;
      if (ds >= 50) candidates.push({ id: 'deep-sky', score: ds });
    }
    if (moonVisible) {
      candidates.push({ id: 'moon', score: 72 + moon.illumination * 22 });
    }
    if (cloud.score >= 65 && wind.score >= 45) {
      candidates.push({ id: 'star-trails', score: sky === 'city' ? 80 : 70 });
    }
  } else if (gear === 'telescope') {
    // Traditional telescope: planets (only when up), Moon, deep-sky (no star-trails or wide-field)
    if (hasBrightPlanet && cloud.score >= 65) {
      let ps = 84;
      if (sky === 'city' || moonBright) ps += 10;
      candidates.push({ id: 'planets', score: ps });
    }
    if (moonVisible) {
      candidates.push({ id: 'moon', score: 76 + moon.illumination * 24 });
    }
    if (sky !== 'city' && !darkness.neverFullyDark && cloud.score >= 68 && haze.score >= 52 && wind.score >= 55) {
      let ds = sky === 'dark' ? 96 : sky === 'rural' ? 88 : 74;
      if (moonBright) ds -= 35;
      if (ds >= 50) candidates.push({ id: 'deep-sky', score: ds });
    }
  } else {
    // 'any': general recommendation based on sky, Moon, and genuinely visible planets
    if (moonVisible) {
      let s = 70 + moon.illumination * 28;
      if (sky === 'city') s += 8;
      if (cloud.score >= 85) s += 5;
      candidates.push({ id: 'moon', score: s });
    }
    if (hasBrightPlanet && cloud.score >= 65) {
      let s = 72;
      if (sky === 'city' || moonBright) s += 10;
      candidates.push({ id: 'planets', score: s });
    }
    if (sky !== 'city' && !darkness.neverFullyDark && cloud.score >= 68 && haze.score >= 52 && wind.score >= 48) {
      let s = 88 + (sky === 'dark' ? 12 : sky === 'rural' ? 6 : 0);
      if (moonBright) s -= 42;
      else if (!moonDark) s -= 12;
      if (s >= 50) candidates.push({ id: 'deep-sky', score: s });
    }
    if (sky !== 'city' && !darkness.neverFullyDark && cloud.score >= 72 && haze.score >= 60 && moonDark) {
      candidates.push({ id: 'wide-field', score: sky === 'dark' ? 92 : sky === 'rural' ? 84 : 68 });
    }
    if (cloud.score >= 65 && wind.score >= 45) {
      candidates.push({ id: 'star-trails', score: sky === 'city' && !moonBright ? 72 : 62 });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.map((c) => c.id);
}

// --- Plain-English copy (headline, summary, blockers) ---

const GOOD_FOR_LABEL = {
  moon: 'the Moon',
  planets: 'planets',
  'deep-sky': 'deep sky',
  'wide-field': 'wide field',
  'star-trails': 'star trails'
};

function formatGoodForPhrase(goodFor) {
  if (!Array.isArray(goodFor) || goodFor.length === 0) return '';
  const labels = goodFor.slice(0, 2).map((id) => GOOD_FOR_LABEL[id] || id);
  if (labels.length === 1) return ` Good for ${labels[0]}.`;
  return ` Good for ${labels[0]} and ${labels[1]}.`;
}

function buildCopy({
  verdict,
  confidence,
  window,
  factors,
  goodFor,
  astro,
  timezone,
  isTonight,
  moonCapped,
  tooCloseToDawn,
  isAllNight,
  maxPrecip,
  avgVis,
  hadClearSpell,
  noWeatherData
}) {
  const { cloud, moon, darkness, haze, wind, seeing } = factors;
  const blockers = [];

  if (noWeatherData) {
    return {
      headline: 'No forecast data',
      summary: 'No forecast data yet.',
      blockers: ['No forecast data']
    };
  }

  const isFog = avgVis < 2000;
  const isTooHazy = !isFog && haze.score < 48;
  const isRainLikely = maxPrecip >= 50;
  const isRainRisk = maxPrecip >= 25 && maxPrecip < 50;
  const isShowery = maxPrecip > 10 && maxPrecip < 25;
  const hasRealCloud = cloud.total >= 10 || cloud.low >= 10 || cloud.mid >= 10 || cloud.high >= 15;
  const isClearSky = cloud.score >= 85 && !isFog && !isTooHazy && maxPrecip < 25;

  if (verdict !== 'perfect') {
    if (isFog) {
      blockers.push('Fog');
    }

    if (cloud.total >= 70 || cloud.low >= 60 || cloud.mid >= 60) {
      blockers.push('Heavy cloud cover');
    } else if (cloud.high >= 25 && cloud.low < 20 && cloud.mid < 20) {
      blockers.push('Thin high cloud');
    } else if (cloud.score < 85 && hasRealCloud) {
      blockers.push('Patchy cloud');
    }

    if (isRainLikely) {
      blockers.push('Rain likely');
    } else if (isRainRisk || isShowery) {
      blockers.push('Showers possible');
    }

    if (darkness.neverFullyDark) {
      blockers.push('Never fully dark');
    } else if (darkness.score < 80) {
      blockers.push('Short dark window');
    }

    if (moon.upInWindow && moon.illumination >= 0.45) {
      blockers.push(`Bright ${moon.phaseName.toLowerCase()} washes out faint stars`);
    } else if (moon.upInWindow && moon.illumination > 0.25) {
      blockers.push(`${moon.phaseName} brightens the sky`);
    }

    if (!isFog && haze.dewRisk === 'high') {
      blockers.push('High dew risk');
    } else if (!isFog && haze.score < 70) {
      blockers.push(haze.transparency === 'poor' ? 'Hazy skies' : 'Moderate haze');
    }

    if (wind.score < 80) {
      blockers.push(wind.gusts >= 32 ? 'Strong gusts' : 'Breezy conditions');
    }

    if (seeing.score !== null && seeing.score < 45) {
      blockers.push('Unsteady seeing');
    }

    if (confidence === 'low') {
      blockers.push('Forecast still far out');
    }
  }

  // Headline (2-4 words, never say "Clear, ..." when cloud/fog/haze/rain is present)
  let headline;
  if (verdict === 'perfect') {
    headline = 'Clear dark skies';
  } else if (verdict === 'nearly') {
    if (moonCapped) {
      headline = moon.illumination >= 0.5 ? 'Clear, bright moon' : 'Clear, moonlit';
    } else if (darkness.neverFullyDark && isClearSky) {
      headline = 'Clear, twilight all night';
    } else if (!darkness.neverFullyDark && darkness.hours < 2.5 && isClearSky) {
      headline = 'Clear, brief darkness';
    } else if (cloud.high >= 25 && cloud.low < 20) {
      headline = 'Slight high cloud';
    } else if (cloud.score < 85 && hasRealCloud) {
      headline = 'Mostly clear';
    } else if (isShowery || isRainRisk) {
      headline = 'Chance of rain';
    } else if (moon.upInWindow && moon.illumination >= 0.5 && isClearSky) {
      headline = 'Clear, bright moon';
    } else if (wind.score < 80 && isClearSky) {
      headline = 'Clear, breezy';
    } else if (haze.dewRisk === 'high' && isClearSky) {
      headline = 'Clear, high dew';
    } else if (haze.score < 70 && !isTooHazy && cloud.score >= 85) {
      headline = 'Clear, some haze';
    } else if (isTooHazy) {
      headline = 'Hazy skies';
    } else {
      headline = 'Mostly clear';
    }
  } else if (verdict === 'promising') {
    if (confidence === 'low') {
      headline = 'Looking promising';
    } else if (wind.score < 60 && wind.score <= cloud.score) {
      headline = 'Windy night';
    } else if (haze.score < 48 && haze.score <= cloud.score) {
      headline = 'Hazy skies';
    } else if (isRainLikely || isRainRisk || isShowery) {
      headline = 'Chance of rain';
    } else if (isClearSky) {
      headline = 'Marginal conditions';
    } else {
      headline = 'Possible clear spell';
    }
  } else {
    if (isFog) headline = 'Fog';
    else if (darkness.neverFullyDark && darkness.score < 25) headline = 'No full darkness';
    else if (tooCloseToDawn) headline = 'Dawn approaching';
    else if (isTooHazy && cloud.score >= 65) headline = 'Too hazy';
    else if (isRainLikely && cloud.score >= 50) headline = 'Rain likely';
    else if (isRainRisk && cloud.score >= 50) headline = 'Rain risk';
    else if (wind.score < 40 && cloud.score >= 65) headline = 'Too windy';
    else if (cloud.total >= 75) headline = 'Overcast skies';
    else if (cloud.high >= 40 && cloud.low < 25 && cloud.mid < 25) headline = 'Persistent high cloud';
    else if (cloud.score >= 70 && darkness.score < 60) headline = 'Barely gets dark';
    else if (isRainLikely) headline = 'Rain likely';
    else if (isRainRisk) headline = 'Rain risk';
    else if (wind.score < 40) headline = 'Too windy';
    else if (isTooHazy) headline = 'Too hazy';
    else headline = 'Cloudy night';
  }

  // Summary (plain English, 24h clock, no em dashes, max ~90 chars)
  let summary;
  if (!window || verdict === 'poor') {
    if (isFog) {
      summary = 'Foggy overnight. Too thick for stargazing.';
    } else if (darkness.neverFullyDark && darkness.score < 25) {
      summary = 'Sky stays too bright overnight for astrophotography.';
    } else if (tooCloseToDawn) {
      summary = 'Too close to dawn for a 90-minute session.';
    } else if (isTooHazy && cloud.score >= 65) {
      summary = 'Hazy all night. Best to skip.';
    } else if (isRainLikely && cloud.score >= 50) {
      summary = 'Rain likely overnight. Best to skip.';
    } else if (isRainRisk && cloud.score >= 50) {
      summary = 'Showers possible overnight. Best to skip.';
    } else if (wind.score < 40 && cloud.score >= 65) {
      summary = 'Too windy overnight for steady imaging.';
    } else if (cloud.total >= 75) {
      if (hadClearSpell) {
        summary = 'Mostly overcast. No clear spell long enough.';
      } else {
        summary = isTonight
          ? 'Overcast all night. Best to skip tonight.'
          : 'Overcast all night. Best to skip.';
      }
    } else if (cloud.high >= 40 && cloud.low < 25 && cloud.mid < 25) {
      summary = 'Persistent thin high cloud all night. Best to wait.';
    } else if (cloud.score >= 70 && darkness.score < 60) {
      summary = 'Sky stays too bright overnight for astrophotography.';
    } else if (isRainLikely) {
      summary = 'Rain likely overnight. Best to skip.';
    } else if (isRainRisk) {
      summary = 'Showers possible overnight. Best to skip.';
    } else if (wind.score < 40) {
      summary = 'Too windy overnight for steady imaging.';
    } else if (isTooHazy) {
      summary = 'Hazy all night. Best to skip.';
    } else {
      summary = 'No reliable 90-minute clear window overnight.';
    }
  } else {
    const startStr = formatShortLocalTime(new Date(window.start), timezone);
    const endStr = formatShortLocalTime(new Date(window.end), timezone);
    const winStartMs = new Date(window.start).getTime();

    if (verdict === 'perfect') {
      const windowPart = isAllNight
        ? `Clear all night, ${startStr}–${endStr}.`
        : `Clear ${startStr}–${endStr}.`;
      let tail;
      if (!moon.upInWindow) {
        const risesBeforeDawn =
          astro.moonrise &&
          astro.darkEnd &&
          astro.moonrise.getTime() >= winStartMs &&
          astro.moonrise.getTime() < astro.darkEnd.getTime();
        const setDuringDarkBeforeWindow =
          astro.moonset &&
          astro.darkStart &&
          astro.moonset.getTime() > astro.darkStart.getTime() &&
          astro.moonset.getTime() <= winStartMs;
        if (risesBeforeDawn) {
          tail = ` No moon until ${formatShortLocalTime(astro.moonrise, timezone)}.`;
        } else if (setDuringDarkBeforeWindow) {
          tail = ` Moon sets at ${formatShortLocalTime(astro.moonset, timezone)}.`;
        } else {
          tail = isAllNight ? ' No moon.' : ' No moon all night.';
        }
      } else {
        tail = ' Thin crescent moon.';
      }
      summary = `${windowPart}${tail}`;
    } else if (verdict === 'nearly' && moonCapped) {
      const gf = formatGoodForPhrase(goodFor);
      summary = isAllNight
        ? `Clear all night, ${startStr}–${endStr}, moonlit.${gf}`
        : `Clear ${startStr}–${endStr}, moonlit.${gf}`;
    } else if (confidence === 'low') {
      const lead = isAllNight && isClearSky
        ? `Clear all night, ${startStr}–${endStr}.`
        : `Best ${startStr}–${endStr}.`;
      summary = `${lead} Too early to be sure. Check closer to the night.`;
    } else if (verdict === 'nearly' && darkness.neverFullyDark && isClearSky) {
      summary = `Twilight only, ${startStr}–${endStr}. Sky never gets fully dark.`;
    } else if (verdict === 'nearly' && !darkness.neverFullyDark && darkness.hours < 2.5 && isClearSky) {
      summary = `Clear ${startStr}–${endStr}. Only brief true darkness.`;
    } else if (verdict === 'nearly' && moon.upInWindow && moon.illumination >= 0.45 && isClearSky && !darkness.neverFullyDark) {
      const gf = formatGoodForPhrase(goodFor);
      summary = isAllNight
        ? `Clear all night, ${startStr}–${endStr}, moonlit.${gf}`
        : `Clear ${startStr}–${endStr}, moonlit.${gf}`;
    } else if (verdict === 'promising' && wind.score < 60 && wind.score <= cloud.score) {
      const windReason = wind.gusts >= 32 ? 'Strong gusts' : 'Breezy conditions';
      summary = `Best ${startStr}–${endStr}. ${windReason}.`;
    } else if (blockers.length > 0) {
      const lead = isAllNight && isClearSky
        ? `Clear all night, ${startStr}–${endStr}.`
        : `Best ${startStr}–${endStr}.`;
      summary = `${lead} ${blockers[0]}.`;
    } else {
      summary = isAllNight && isClearSky
        ? `Clear all night, ${startStr}–${endStr}. Mostly clear conditions.`
        : `Best ${startStr}–${endStr}. Mostly clear conditions.`;
    }
  }

  if (summary.length > 90) {
    summary = summary.slice(0, 87).trimEnd() + '...';
  }

  return { headline, summary, blockers };
}

// --- Input validation ---

export function validateOptions(options, fallbackLat, fallbackLon) {
  if (options !== undefined && options !== null && typeof options !== 'object') {
    throw createEngineError('BAD_INPUT', 'Options must be an object.');
  }
  const opts = options || {};

  const latVal = opts.lat !== undefined ? opts.lat : fallbackLat;
  const lonVal = opts.lon !== undefined ? opts.lon : fallbackLon;

  if (typeof latVal !== 'number' || !Number.isFinite(latVal) || latVal < -90 || latVal > 90) {
    throw createEngineError(
      'BAD_INPUT',
      `Invalid latitude: expected a number between -90 and 90, got ${String(latVal)}.`
    );
  }
  if (typeof lonVal !== 'number' || !Number.isFinite(lonVal) || lonVal < -180 || lonVal > 180) {
    throw createEngineError(
      'BAD_INPUT',
      `Invalid longitude: expected a number between -180 and 180, got ${String(lonVal)}.`
    );
  }

  const sky = opts.sky ?? 'suburb';
  if (typeof sky !== 'string' || !VALID_SKIES.has(sky)) {
    throw createEngineError(
      'BAD_INPUT',
      `Invalid sky class "${String(sky)}". Expected one of: city, suburb, rural, dark.`
    );
  }

  const gear = opts.gear ?? 'any';
  if (typeof gear !== 'string' || !VALID_GEARS.has(gear)) {
    throw createEngineError(
      'BAD_INPUT',
      `Invalid gear "${String(gear)}". Expected one of: phone, camera, smart-telescope, telescope, any.`
    );
  }

  let now = new Date();
  if (opts.now !== undefined && opts.now !== null) {
    now = opts.now instanceof Date ? new Date(opts.now.getTime()) : new Date(opts.now);
    if (!Number.isFinite(now.getTime())) {
      throw createEngineError('BAD_INPUT', `Invalid "now" date: ${String(opts.now)}.`);
    }
  }

  const name =
    typeof opts.name === 'string' && opts.name.trim() ? opts.name.trim() : undefined;

  return { lat: latVal, lon: lonVal, sky, gear, now, name };
}

function validateTimezone(timezone) {
  if (typeof timezone !== 'string' || !timezone.trim()) {
    throw createEngineError('BAD_INPUT', `Invalid timezone: ${String(timezone)}.`);
  }
  try {
    getLocalParts(new Date(0), timezone);
  } catch (err) {
    throw createEngineError('BAD_INPUT', `Unknown IANA timezone "${timezone}".`, err);
  }
  return timezone;
}

// --- Main pure scoring entrypoint ---

export function scoreForecast(raw, options = {}) {
  if (!raw || typeof raw !== 'object') {
    throw createEngineError('BAD_INPUT', 'scoreForecast requires raw weather data.');
  }
  const openMeteo = raw.openMeteo ?? raw;
  const sevenTimer = raw.sevenTimer ?? null;
  const kpRows = parseKpForecast(raw.kpForecast ?? null);
  const issElements = parseIssElements(raw.issTle ?? null);

  const { lat, lon, sky, gear, now, name } = validateOptions(
    options,
    openMeteo?.latitude,
    openMeteo?.longitude
  );
  const timezone = validateTimezone(options?.timezone || openMeteo?.timezone || 'UTC');

  const omRows = parseOpenMeteo(openMeteo, timezone);
  if (omRows.length === 0) {
    throw createEngineError(
      'WEATHER_UNAVAILABLE',
      'Weather forecast contains no usable hourly timestamps.'
    );
  }
  const stRows = parseSevenTimer(sevenTimer);

  // Determine first night's local date:
  // If local hour < 7 AM, "tonight" is the night in progress that started yesterday evening.
  const nowParts = getLocalParts(now, timezone);
  const todayStr = getLocalDateStr(now, timezone);
  const firstNightDate = nowParts.hour < 7 ? addDaysToDateStr(todayStr, -1) : todayStr;

  const nights = [];

  for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
    const dateStr = addDaysToDateStr(firstNightDate, dayIdx);
    const confidence = dayIdx <= 1 ? 'high' : dayIdx <= 3 ? 'medium' : 'low';
    const astro = getNightAstro(dateStr, lat, lon, timezone);

    // Search span for candidate windows:
    // Use astronomical darkness when >= 2.5h; otherwise fall back to nautical darkness
    // so edge-of-summer nights (e.g. London May 16-23, Jul 19-27) never fall into a hole.
    let searchStart = astro.darkStart;
    let searchEnd = astro.darkEnd;
    if (
      (!astro.neverFullyDark && astro.darkHours < 2.5) &&
      astro.nauticalDusk &&
      astro.nauticalDawn &&
      astro.nauticalDawn > astro.nauticalDusk
    ) {
      searchStart = astro.nauticalDusk;
      searchEnd = astro.nauticalDawn;
    }

    // Build hourly[] covering sunset..sunrise AND searchStart..searchEnd (so window is always inside hourly[])
    const hourly = [];
    const startCandidates = [];
    const endCandidates = [];
    if (astro.sunset) startCandidates.push(astro.sunset.getTime());
    if (searchStart) startCandidates.push(searchStart.getTime());
    if (astro.sunrise) endCandidates.push(astro.sunrise.getTime());
    if (searchEnd) endCandidates.push(searchEnd.getTime());

    const spanStartMs = startCandidates.length
      ? Math.floor(Math.min(...startCandidates) / HOUR_MS) * HOUR_MS
      : parseLocalTime(`${dateStr}T18:00`, timezone).getTime();
    const spanEndMs = Math.max(
      spanStartMs + HOUR_MS,
      endCandidates.length
        ? Math.ceil(Math.max(...endCandidates) / HOUR_MS) * HOUR_MS
        : spanStartMs + 12 * HOUR_MS
    );

    let hourlyWeatherCount = 0;
    for (let t = spanStartMs; t <= spanEndMs; t += HOUR_MS) {
      const pt = evaluatePoint(t, lat, lon, sky, gear, omRows, stRows, astro.moon.illumination);
      if (pt) {
        hourlyWeatherCount++;
        hourly.push({
          time: formatLocalIso(new Date(t), timezone),
          cloud: round(pt.w.cloud),
          cloudLow: round(pt.w.cloudLow),
          cloudMid: round(pt.w.cloudMid),
          cloudHigh: round(pt.w.cloudHigh),
          visibility: round(pt.w.visibility),
          precip: round(pt.w.precipProb),
          obscured: pt.w.visibility < 2000 || pt.w.precipProb >= 25,
          sunAlt: pt.sunAlt,
          moonAlt: pt.moonAlt,
          moonUp: pt.moonUp,
          score: pt.score
        });
      } else {
        // Outside available weather feed: keep astro times valid, mark visibility/precip null
        const d = new Date(t);
        const sunAlt = round1(getSunPosition(d, lat, lon).altitude);
        const moonAlt = round1(getMoonPosition(d, lat, lon).altitude);
        hourly.push({
          time: formatLocalIso(d, timezone),
          cloud: 100,
          cloudLow: 100,
          cloudMid: 100,
          cloudHigh: 100,
          visibility: null,
          precip: null,
          obscured: false,
          sunAlt,
          moonAlt,
          moonUp: moonAlt > 0,
          score: 0
        });
      }
    }

    // Build 30-min candidate slots inside dark/nautical hours for best window search
    const darkSlots = [];
    let tooCloseToDawn = false;
    if (searchStart && searchEnd && searchEnd > searchStart) {
      let candStart = searchStart.getTime();
      const candEnd = searchEnd.getTime();

      // For tonight (dayIdx === 0), never suggest a window starting in the past
      if (dayIdx === 0 && now.getTime() > candStart) {
        candStart = Math.ceil(now.getTime() / STEP_MS) * STEP_MS;
        if (candEnd - candStart < MIN_WINDOW_STEPS * STEP_MS) {
          tooCloseToDawn = true;
        }
      }

      // Snap start up to next 30-min mark for clean window times
      const alignedStart = Math.ceil(candStart / STEP_MS) * STEP_MS;
      for (let t = alignedStart; t <= candEnd; t += STEP_MS) {
        const pt = evaluatePoint(t, lat, lon, sky, gear, omRows, stRows, astro.moon.illumination);
        if (pt) darkSlots.push(pt);
      }
    }

    const noWeatherData = hourlyWeatherCount === 0 && darkSlots.length === 0;
    const bestWin = noWeatherData
      ? null
      : findBestWindow(darkSlots, { moonIllum: astro.moon.illumination, gear });
    const windowObj = bestWin
      ? {
          start: formatLocalIso(new Date(darkSlots[bestWin.startIdx].ms), timezone),
          end: formatLocalIso(new Date(darkSlots[bestWin.endIdx].ms), timezone)
        }
      : null;

    // Points to average for factors: inside window if available, else all darkSlots, else hourly
    let evalPoints = bestWin
      ? darkSlots.slice(bestWin.startIdx, bestWin.endIdx + 1)
      : darkSlots;

    if (evalPoints.length === 0 && !noWeatherData) {
      for (let t = spanStartMs; t <= spanEndMs; t += HOUR_MS) {
        const pt = evaluatePoint(t, lat, lon, sky, gear, omRows, stRows, astro.moon.illumination);
        if (pt) evalPoints.push(pt);
      }
    }

    const hadClearSpell = darkSlots.some((p) => p.effCloud <= 25);

    const cloudLow = noWeatherData ? 100 : round(avg(evalPoints.map((p) => p.w.cloudLow)));
    const cloudMid = noWeatherData ? 100 : round(avg(evalPoints.map((p) => p.w.cloudMid)));
    const cloudHigh = noWeatherData ? 100 : round(avg(evalPoints.map((p) => p.w.cloudHigh)));
    const cloudTotal = noWeatherData ? 100 : round(avg(evalPoints.map((p) => p.w.cloud)));
    const maxPrecip = noWeatherData ? 0 : Math.max(0, ...evalPoints.map((p) => p.w.precipProb));
    const cloudScore = noWeatherData ? 0 : scoreCloud(cloudLow, cloudMid, cloudHigh, cloudTotal, maxPrecip);

    const moonUpCount = evalPoints.filter((p) => p.moonUp).length;
    const moonUpInWindow = moonUpCount > 0;
    const moonUpFraction = evalPoints.length ? moonUpCount / evalPoints.length : 0;
    const moonScore = scoreMoon(astro.moon.illumination, moonUpInWindow, moonUpFraction, sky);

    const darknessScore = scoreDarkness(astro);

    const avgVis = noWeatherData ? 15000 : avg(evalPoints.map((p) => p.w.visibility));
    const avgHum = noWeatherData ? 65 : avg(evalPoints.map((p) => p.w.humidity));
    const avgTemp = noWeatherData ? 10 : avg(evalPoints.map((p) => p.w.temp));
    const avgDew = noWeatherData ? 5 : avg(evalPoints.map((p) => p.w.dewPoint));
    const hazeFactor = scoreHaze(avgVis, avgHum, avgTemp, avgDew);

    const avgWind = noWeatherData ? 0 : round(avg(evalPoints.map((p) => p.w.windSpeed)));
    const maxGusts = noWeatherData ? 0 : round(Math.max(0, ...evalPoints.map((p) => p.w.windGusts)));
    const windScore = scoreWind(avgWind, maxGusts, gear);

    const stSeeingVals = evalPoints.map((p) => p.st?.seeing).filter((v) => Number.isFinite(v));
    const seeingFactor = scoreSeeing(stSeeingVals.length ? avg(stSeeingVals) : null);

    const minTemp = evalPoints.length
      ? round1(Math.min(...evalPoints.map((p) => p.w.temp)))
      : 0;

    const factors = {
      cloud: noWeatherData
        ? { low: null, mid: null, high: null, total: null, score: null }
        : {
            low: cloudLow,
            mid: cloudMid,
            high: cloudHigh,
            total: cloudTotal,
            score: cloudScore
          },
      moon: {
        illumination: astro.moon.illumination,
        phase: astro.moon.phase,
        phaseName: astro.moon.phaseName,
        rise: astro.moonrise ? formatLocalIso(astro.moonrise, timezone) : null,
        set: astro.moonset ? formatLocalIso(astro.moonset, timezone) : null,
        upInWindow: moonUpInWindow,
        score: moonScore
      },
      darkness: {
        start: astro.darkStart ? formatLocalIso(astro.darkStart, timezone) : null,
        end: astro.darkEnd ? formatLocalIso(astro.darkEnd, timezone) : null,
        sunset: astro.sunset ? formatLocalIso(astro.sunset, timezone) : null,
        sunrise: astro.sunrise ? formatLocalIso(astro.sunrise, timezone) : null,
        hours: astro.darkHours,
        neverFullyDark: astro.neverFullyDark,
        score: darknessScore
      },
      haze: noWeatherData
        ? { transparency: null, humidity: null, dewRisk: null, score: null }
        : hazeFactor,
      wind: noWeatherData
        ? { speed: null, gusts: null, score: null }
        : {
            speed: avgWind,
            gusts: maxGusts,
            score: windScore
          },
      seeing: seeingFactor,
      temp: {
        min: noWeatherData ? null : minTemp
      }
    };

    // Combine factor scores (Open-Meteo + astro ONLY; 7Timer seeing is informational so extension & site always agree)
    const baseWeights =
      sky === 'city'
        ? { cloud: 0.46, moon: 0.1, haze: 0.2, darkness: 0.1, wind: 0.14 }
        : { cloud: 0.42, moon: 0.18, haze: 0.16, darkness: 0.1, wind: 0.14 };

    const totalWeight =
      baseWeights.cloud +
      baseWeights.moon +
      baseWeights.haze +
      baseWeights.darkness +
      baseWeights.wind;
    const weighted =
      cloudScore * baseWeights.cloud +
      moonScore * baseWeights.moon +
      hazeFactor.score * baseWeights.haze +
      darknessScore * baseWeights.darkness +
      windScore * baseWeights.wind;

    let score = noWeatherData ? 0 : weighted / totalWeight;

    // Conservative hard caps: a failing gating factor pulls the headline score down honestly
    if (!noWeatherData) {
      const weakestGate = Math.min(cloudScore, windScore, hazeFactor.score);
      score = Math.min(score, cloudScore + 12, weakestGate + 20);
      if (!windowObj) score = Math.min(score, 45);
      if (astro.neverFullyDark && darknessScore < 30) score = Math.min(score, 40);
      if (avgVis < 2000) score = Math.min(score, 30);
      if (maxPrecip >= 30) score = Math.min(score, 45);
      if (windScore < 35) score = Math.min(score, 45);
      else if (windScore < 60) score = Math.min(score, 65);
      if (hazeFactor.score < 35) score = Math.min(score, 48);
      else if (hazeFactor.score < 48) score = Math.min(score, 65);
    }

    score = clamp(round(score), 0, 100);

    // Visible bright planets during the window (for goodFor & events)
    const visiblePlanets = windowObj
      ? getVisiblePlanets(
          Date.parse(windowObj.start),
          Date.parse(windowObj.end),
          lat,
          lon,
          15
        )
      : [];

    const goodFor = computeGoodFor({
      cloud: factors.cloud,
      moon: factors.moon,
      darkness: factors.darkness,
      haze: factors.haze,
      wind: factors.wind,
      sky,
      gear,
      window: windowObj,
      visiblePlanets
    });

    // Verdict rules:
    // `perfect` requires stars: clear, dark, calm (gusts <= 25 km/h), dry (rain <= 10%), low dew risk, good visibility, and moon down or thin (<= 25%).
    const { maxGustPerfect, maxGustNearly } = windLimitsForGear(gear);
    const moonOkForPerfect = !moonUpInWindow || astro.moon.illumination <= 0.25;

    const isClearDarkCalm =
      !noWeatherData &&
      windowObj !== null &&
      cloudScore >= 88 &&
      cloudLow <= 10 &&
      cloudMid <= 10 &&
      cloudHigh <= 15 &&
      maxPrecip <= 10 &&
      avgVis >= 10000 &&
      darknessScore >= 80 &&
      !astro.neverFullyDark &&
      hazeFactor.score >= 72 &&
      hazeFactor.dewRisk !== 'high' &&
      windScore >= 82 &&
      maxGusts <= maxGustPerfect;

    const isPerfectQuality = isClearDarkCalm && score >= 82 && moonOkForPerfect;
    const moonCapped = isClearDarkCalm && !moonOkForPerfect;

    const isNearlyQuality =
      !noWeatherData &&
      windowObj !== null &&
      score >= 66 &&
      cloudScore >= 65 &&
      maxPrecip < 25 &&
      avgVis >= 5000 &&
      darknessScore >= 45 &&
      hazeFactor.score >= 48 &&
      windScore >= 60 &&
      maxGusts <= maxGustNearly;

    let verdict;
    if (noWeatherData || avgVis < 2000) {
      verdict = 'poor';
    } else if (isPerfectQuality) {
      verdict = confidence === 'low' ? 'promising' : 'perfect';
    } else if (isNearlyQuality || moonCapped) {
      verdict = confidence === 'low' ? 'promising' : 'nearly';
    } else if (windowObj !== null && score >= 50 && cloudScore >= 48) {
      verdict = 'promising';
    } else {
      verdict = 'poor';
    }

    const isAllNight = Boolean(
      windowObj &&
      searchStart &&
      searchEnd &&
      !(dayIdx === 0 && now.getTime() > searchStart.getTime() + 45 * 60000) &&
      new Date(windowObj.start).getTime() - searchStart.getTime() <= 45 * 60000 &&
      searchEnd.getTime() - new Date(windowObj.end).getTime() <= 45 * 60000
    );

    const { headline, summary, blockers } = buildCopy({
      verdict,
      confidence,
      window: windowObj,
      factors,
      goodFor,
      astro,
      timezone,
      isTonight: dayIdx === 0,
      moonCapped,
      tooCloseToDawn,
      isAllNight,
      maxPrecip,
      avgVis,
      hadClearSpell,
      noWeatherData
    });

    const events = getMeteorEvents(dateStr, lat);
    if (visiblePlanets.length > 0) {
      const names = visiblePlanets.map((p) => p.name).join(', ');
      const detail = visiblePlanets.map((p) => `${p.name} up to ${p.maxAlt}°`).join(', ');
      events.push({
        type: 'planets',
        name: names,
        note: `Well placed during the window (${detail}).`
      });
    }

    const targets = getNightTargets({
      lat,
      lon,
      timezone,
      sky,
      window: windowObj,
      darkStart: searchStart,
      darkEnd: searchEnd,
      minSunAlt: astro.minSunAlt,
      moon: astro.moon,
      moonUpInWindow
    });

    const aurora = evaluateNightAurora({
      kpRows,
      darkStartMs: searchStart ? searchStart.getTime() : NaN,
      darkEndMs: searchEnd ? searchEnd.getTime() : NaN,
      lat,
      lon,
      verdict
    });

    // Scan the next 3 nights (dayIdx 0..2) across the full twilight-to-twilight darkness span
    const passScanStartMs = astro.sunset
      ? astro.sunset.getTime()
      : searchStart
        ? searchStart.getTime()
        : spanStartMs;
    const passScanEndMs = astro.sunrise
      ? astro.sunrise.getTime()
      : searchEnd
        ? searchEnd.getTime()
        : spanEndMs;
    const passes =
      dayIdx < 3 && issElements && astro.minSunAlt < -6
        ? findIssPasses({
            issElements,
            scanStartMs: passScanStartMs,
            scanEndMs: passScanEndMs,
            lat,
            lon,
            timezone
          })
        : [];

    const nightObj = {
      date: dateStr,
      verdict,
      score,
      confidence,
      window: windowObj,
      headline,
      summary,
      goodFor,
      blockers,
      factors,
      hourly,
      events,
      targets,
      aurora,
      passes
    };
    if (noWeatherData) nightObj.noData = true;
    nights.push(nightObj);
  }

  const location = {
    lat: round(lat * 10000) / 10000,
    lon: round(lon * 10000) / 10000,
    timezone,
    sky
  };
  if (name) location.name = name;

  return {
    location,
    generatedAt: now.toISOString(),
    nights,
    outlook: computeOutlook(now, timezone)
  };
}
