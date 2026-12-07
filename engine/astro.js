// Pure-JS astronomical calculations (sun, moon, twilight, meteor showers, dark-moon outlook)
// Zero dependencies. Runs in browser, MV3 service worker, and Node 24.

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const DAY_MS = 86400000;
const J2000_DAYS = 10957.5; // 2000-01-01T12:00:00Z in Unix days
const OBLIQUITY = 23.4397 * RAD;
const SUN_DIST_KM = 149598000;

function toDays(date) {
  return date.getTime() / DAY_MS - J2000_DAYS;
}

function siderealTime(d, lonDeg) {
  return (280.16 + 360.9856235 * d + lonDeg) * RAD;
}

function rightAscension(l, b) {
  return Math.atan2(
    Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY),
    Math.cos(l)
  );
}

function declination(l, b) {
  const sinDec =
    Math.sin(b) * Math.cos(OBLIQUITY) +
    Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l);
  return Math.asin(Math.max(-1, Math.min(1, sinDec)));
}

function sunCoords(d) {
  const M = (357.5291 + 0.98560028 * d) * RAD;
  const C =
    (1.9148 * Math.sin(M) +
      0.02 * Math.sin(2 * M) +
      0.0003 * Math.sin(3 * M)) *
    RAD;
  const L = M + C + 102.9372 * RAD + Math.PI;
  return {
    ra: rightAscension(L, 0),
    dec: declination(L, 0)
  };
}

// Lunar coordinates using Jean Meeus (Astronomical Algorithms, Ch. 47) primary periodic terms.
// Accurate to ~0.05 deg in longitude/latitude (~1-2 min for moonrise/moonset, <0.5% illumination).
function moonCoords(d) {
  const Lp = (218.3164477 + 13.17639648 * d) * RAD; // Moon's mean longitude
  const D = (297.8501921 + 12.19074912 * d) * RAD;  // Moon's mean elongation
  const M = (357.5291092 + 0.98560028 * d) * RAD;   // Sun's mean anomaly
  const Mp = (134.9633964 + 13.06499295 * d) * RAD; // Moon's mean anomaly
  const F = (93.2720950 + 13.22935024 * d) * RAD;   // Moon's argument of latitude

  const dl =
    6.288774 * Math.sin(Mp) +
    1.274027 * Math.sin(2 * D - Mp) +
    0.658314 * Math.sin(2 * D) +
    0.213618 * Math.sin(2 * Mp) -
    0.185116 * Math.sin(M) -
    0.114332 * Math.sin(2 * F) +
    0.058793 * Math.sin(2 * D - 2 * Mp) +
    0.057066 * Math.sin(2 * D - M - Mp) +
    0.053322 * Math.sin(2 * D + Mp) +
    0.045758 * Math.sin(2 * D - M) -
    0.040923 * Math.sin(M - Mp) -
    0.034720 * Math.sin(D) -
    0.030383 * Math.sin(M + Mp);

  const db =
    5.128122 * Math.sin(F) +
    0.280602 * Math.sin(Mp + F) +
    0.277693 * Math.sin(Mp - F) +
    0.173237 * Math.sin(2 * D - F) +
    0.055413 * Math.sin(2 * D - Mp + F) +
    0.046271 * Math.sin(2 * D - Mp - F) +
    0.032573 * Math.sin(2 * D + F) +
    0.017198 * Math.sin(2 * Mp + F);

  const dist =
    385000.56 -
    20905.355 * Math.cos(Mp) -
    3699.111 * Math.cos(2 * D - Mp) -
    2955.968 * Math.cos(2 * D) -
    569.925 * Math.cos(2 * Mp);

  const l = Lp + dl * RAD;
  const b = db * RAD;

  return {
    ra: rightAscension(l, b),
    dec: declination(l, b),
    dist
  };
}

function altitudeRad(H, phi, dec) {
  const sinAlt =
    Math.sin(phi) * Math.sin(dec) +
    Math.cos(phi) * Math.cos(dec) * Math.cos(H);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt)));
}

function azimuthRad(H, phi, dec) {
  return Math.atan2(
    Math.sin(H),
    Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)
  );
}

/**
 * Sun position at a given Date and lat/lon (degrees, East positive).
 * Returns altitude and azimuth in degrees (azimuth 0 = North, 90 = East).
 */
export function getSunPosition(date, lat, lon) {
  const d = toDays(date);
  const phi = lat * RAD;
  const c = sunCoords(d);
  const H = siderealTime(d, lon) - c.ra;
  const alt = altitudeRad(H, phi, c.dec) * DEG;
  const az = ((azimuthRad(H, phi, c.dec) * DEG + 180) % 360 + 360) % 360;
  return { altitude: alt, azimuth: az };
}

/**
 * Topocentric moon position at a given Date and lat/lon (degrees).
 * Includes horizontal parallax correction. Returns altitude and azimuth in degrees, plus distance in km.
 */
export function getMoonPosition(date, lat, lon) {
  const d = toDays(date);
  const phi = lat * RAD;
  const c = moonCoords(d);
  const H = siderealTime(d, lon) - c.ra;
  const altGeo = altitudeRad(H, phi, c.dec);
  // Horizontal parallax correction (topocentric altitude)
  const hp = Math.asin(Math.min(1, 6378.14 / c.dist));
  const altTopo = altGeo - hp * Math.cos(altGeo);
  const az = ((azimuthRad(H, phi, c.dec) * DEG + 180) % 360 + 360) % 360;
  return { altitude: altTopo * DEG, azimuth: az, distance: c.dist };
}

/**
 * Moon illumination (0..1), phase (0 = new, 0.5 = full, 1 = new), and plain-English phaseName.
 */
export function getMoonIllumination(date) {
  const d = toDays(date);
  const s = sunCoords(d);
  const m = moonCoords(d);

  const cosPhi = Math.max(
    -1,
    Math.min(
      1,
      Math.sin(s.dec) * Math.sin(m.dec) +
        Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra)
    )
  );
  const phi = Math.acos(cosPhi);
  const inc = Math.atan2(
    SUN_DIST_KM * Math.sin(phi),
    m.dist - SUN_DIST_KM * Math.cos(phi)
  );
  const angle = Math.atan2(
    Math.cos(s.dec) * Math.sin(s.ra - m.ra),
    Math.sin(s.dec) * Math.cos(m.dec) -
      Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra)
  );

  const illumination = (1 + Math.cos(inc)) / 2;
  const phase = 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI;

  return {
    illumination: Math.round(illumination * 1000) / 1000,
    phase: Math.round(phase * 1000) / 1000,
    phaseName: getPhaseName(phase)
  };
}

export function getPhaseName(phase) {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.03 || p >= 0.97) return 'New Moon';
  if (p < 0.22) return 'Waxing Crescent';
  if (p < 0.28) return 'First Quarter';
  if (p < 0.47) return 'Waxing Gibbous';
  if (p < 0.53) return 'Full Moon';
  if (p < 0.72) return 'Waning Gibbous';
  if (p < 0.78) return 'Last Quarter';
  return 'Waning Crescent';
}

// --- Timezone helpers (IANA via Intl.DateTimeFormat, works in browser, MV3 SW, Node 24) ---

const dtfCache = new Map();

function getFormatter(timezone) {
  let fmt = dtfCache.get(timezone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    dtfCache.set(timezone, fmt);
  }
  return fmt;
}

/**
 * Return local calendar parts { year, month, day, hour, minute, second } in `timezone`.
 */
export function getLocalParts(date, timezone = 'UTC') {
  const parts = getFormatter(timezone).formatToParts(date);
  const out = {};
  for (const p of parts) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out;
}

/**
 * Return local date string 'YYYY-MM-DD' in `timezone`.
 */
export function getLocalDateStr(date, timezone = 'UTC') {
  const p = getLocalParts(date, timezone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * Return UTC offset in minutes for `date` in `timezone` (e.g. +60 for BST, -300 for EST).
 */
export function getTimezoneOffsetMinutes(date, timezone = 'UTC') {
  const p = getLocalParts(date, timezone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const actual = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - actual) / 60000);
}

/**
 * Parse a local wall-clock string 'YYYY-MM-DDTHH:MM' in `timezone` to a UTC Date.
 */
export function parseLocalTime(localIso, timezone = 'UTC') {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(localIso);
  if (!m) return new Date(localIso);
  const [, y, mo, d, h, mi, s = '0'] = m;
  const wallUtc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  // Two-pass refinement handles DST transitions accurately
  let guess = new Date(wallUtc);
  let off = getTimezoneOffsetMinutes(guess, timezone);
  guess = new Date(wallUtc - off * 60000);
  const off2 = getTimezoneOffsetMinutes(guess, timezone);
  if (off2 !== off) {
    guess = new Date(wallUtc - off2 * 60000);
  }
  return guess;
}

/**
 * Format a Date as ISO 8601 in `timezone` with explicit offset, e.g. '2026-12-06T21:30:00+00:00'.
 */
export function formatLocalIso(date, timezone = 'UTC') {
  const p = getLocalParts(date, timezone);
  const off = getTimezoneOffsetMinutes(date, timezone);
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  const oh = String(Math.floor(abs / 60)).padStart(2, '0');
  const om = String(abs % 60).padStart(2, '0');
  return (
    `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}` +
    `T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}:${String(p.second).padStart(2, '0')}` +
    `${sign}${oh}:${om}`
  );
}

/**
 * Format a Date as 24-hour local time, e.g. '21:30' or '02:00'.
 */
export function formatShortLocalTime(date, timezone = 'UTC') {
  const p = getLocalParts(date, timezone);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/**
 * Add days to a 'YYYY-MM-DD' string.
 */
export function addDaysToDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

// --- Threshold crossing finder (robust at all latitudes including polar / midsummer) ---

function findCrossing(altFn, t0, t1, threshold, direction) {
  // direction: 'down' (setting/dusk) or 'up' (rising/dawn)
  const stepMs = 10 * 60 * 1000;
  let prevT = t0;
  let prevVal = altFn(new Date(prevT)) - threshold;

  for (let t = t0 + stepMs; t <= t1; t += stepMs) {
    const val = altFn(new Date(t)) - threshold;
    const crossed =
      direction === 'down'
        ? prevVal >= 0 && val < 0
        : prevVal <= 0 && val > 0;
    if (crossed) {
      let lo = prevT;
      let hi = t;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        const mv = altFn(new Date(mid)) - threshold;
        if (direction === 'down' ? mv >= 0 : mv <= 0) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      return new Date(Math.round((lo + hi) / 2 / 60000) * 60000);
    }
    prevT = t;
    prevVal = val;
  }
  return null;
}

/**
 * Compute all sun and moon events for the night starting on local evening `dateStr` ('YYYY-MM-DD').
 * Searches from 12:00 local on `dateStr` to 12:00 local the next day.
 */
export function getNightAstro(dateStr, lat, lon, timezone = 'UTC') {
  const noonStart = parseLocalTime(`${dateStr}T12:00`, timezone).getTime();
  const nextDateStr = addDaysToDateStr(dateStr, 1);
  const noonEnd = parseLocalTime(`${nextDateStr}T12:00`, timezone).getTime();

  const sunAltFn = (d) => getSunPosition(d, lat, lon).altitude;
  const moonAltFn = (d) => getMoonPosition(d, lat, lon).altitude;

  const sunset = findCrossing(sunAltFn, noonStart, noonEnd, -0.833, 'down');
  const sunrise = findCrossing(sunAltFn, noonStart, noonEnd, -0.833, 'up');

  const astroDusk = findCrossing(sunAltFn, noonStart, noonEnd, -18, 'down');
  const astroDawn = findCrossing(sunAltFn, noonStart, noonEnd, -18, 'up');

  const nauticalDusk = findCrossing(sunAltFn, noonStart, noonEnd, -12, 'down');
  const nauticalDawn = findCrossing(sunAltFn, noonStart, noonEnd, -12, 'up');

  // Find minimum sun altitude during the night
  let minSunAlt = 90;
  let minSunTime = new Date((noonStart + noonEnd) / 2);
  for (let t = noonStart; t <= noonEnd; t += 10 * 60 * 1000) {
    const alt = sunAltFn(new Date(t));
    if (alt < minSunAlt) {
      minSunAlt = alt;
      minSunTime = new Date(t);
    }
  }

  // Handle astronomical darkness:
  // Normal night: astroDusk and astroDawn both exist (and dusk < dawn)
  // Entering/leaving polar night: only one crossing exists while the other end is already <= -18°
  // Full polar night: sun stays <= -18° all 24h (minSunAlt <= -18 and no crossings)
  // Midsummer / high latitude: sun never reaches -18° (neverFullyDark = true)
  const sunAtStart = sunAltFn(new Date(noonStart));
  const sunAtEnd = sunAltFn(new Date(noonEnd));
  let darkStart = astroDusk;
  let darkEnd = astroDawn;
  let neverFullyDark = false;

  if (astroDusk && astroDawn && astroDusk < astroDawn) {
    neverFullyDark = false;
  } else if (minSunAlt <= -18 && !astroDusk && !astroDawn) {
    // Polar winter: astronomically dark the entire 24h period
    darkStart = new Date(noonStart);
    darkEnd = new Date(noonEnd);
    neverFullyDark = false;
  } else if (astroDusk && !astroDawn && sunAtEnd <= -18) {
    darkStart = astroDusk;
    darkEnd = new Date(noonEnd);
    neverFullyDark = false;
  } else if (!astroDusk && astroDawn && sunAtStart <= -18) {
    darkStart = new Date(noonStart);
    darkEnd = astroDawn;
    neverFullyDark = false;
  } else {
    neverFullyDark = true;
    // Fall back to nautical darkness (-12°), or sunset..sunrise
    if (nauticalDusk && nauticalDawn && nauticalDusk < nauticalDawn) {
      darkStart = nauticalDusk;
      darkEnd = nauticalDawn;
    } else if (minSunAlt <= -12 && !nauticalDusk && !nauticalDawn) {
      darkStart = new Date(noonStart);
      darkEnd = new Date(noonEnd);
    } else if (nauticalDusk && !nauticalDawn && sunAtEnd <= -12) {
      darkStart = nauticalDusk;
      darkEnd = new Date(noonEnd);
    } else if (!nauticalDusk && nauticalDawn && sunAtStart <= -12) {
      darkStart = new Date(noonStart);
      darkEnd = nauticalDawn;
    } else if (sunset && sunrise && sunset < sunrise) {
      darkStart = sunset;
      darkEnd = sunrise;
    } else {
      darkStart = null;
      darkEnd = null;
    }
  }

  const darkHours =
    darkStart && darkEnd && darkEnd > darkStart
      ? Math.round(((darkEnd - darkStart) / 3600000) * 10) / 10
      : 0;

  // Moonrise and moonset within the 24h noon-to-noon night span.
  // Topocentric altitude -0.825° ≈ apparent upper limb on horizon (-34' refraction - 15.5' semidiameter).
  const moonrise = findCrossing(moonAltFn, noonStart, noonEnd, -0.825, 'up');
  const moonset = findCrossing(moonAltFn, noonStart, noonEnd, -0.825, 'down');

  const midNight =
    darkStart && darkEnd
      ? new Date((darkStart.getTime() + darkEnd.getTime()) / 2)
      : minSunTime;
  const moonIllum = getMoonIllumination(midNight);

  return {
    sunset,
    sunrise,
    astroDusk,
    astroDawn,
    nauticalDusk,
    nauticalDawn,
    darkStart,
    darkEnd,
    darkHours,
    neverFullyDark,
    minSunAlt: Math.round(minSunAlt * 10) / 10,
    moonrise,
    moonset,
    moon: moonIllum
  };
}

// --- Major annual meteor showers (with radiant-based latitude visibility bounds) ---

const METEOR_SHOWERS = [
  { name: 'Quadrantids', month: 1, day: 3, windowDays: 2, zhr: 80, minLat: -15, maxLat: 90, note: 'Sharp peak, best after midnight' },
  { name: 'Lyrids', month: 4, day: 22, windowDays: 2, zhr: 18, minLat: -35, maxLat: 90, note: 'Medium shower, occasional bright fireballs' },
  { name: 'Eta Aquariids', month: 5, day: 6, windowDays: 3, zhr: 50, minLat: -70, maxLat: 50, note: 'Fast meteors, best before dawn' },
  { name: 'Perseids', month: 8, day: 12, windowDays: 4, zhr: 100, minLat: -20, maxLat: 90, note: 'Major summer shower, bright meteors' },
  { name: 'Draconids', month: 10, day: 8, windowDays: 1, zhr: 10, minLat: -20, maxLat: 90, note: 'Best in the early evening' },
  { name: 'Orionids', month: 10, day: 21, windowDays: 3, zhr: 20, minLat: -60, maxLat: 70, note: 'Fast meteors from Halley\'s Comet' },
  { name: 'Leonids', month: 11, day: 17, windowDays: 2, zhr: 15, minLat: -50, maxLat: 75, note: 'Fast meteors, best after midnight' },
  { name: 'Geminids', month: 12, day: 14, windowDays: 3, zhr: 120, minLat: -40, maxLat: 90, note: 'Strongest annual shower, active all night' },
  { name: 'Ursids', month: 12, day: 22, windowDays: 2, zhr: 10, minLat: 0, maxLat: 90, note: 'Modest winter shower near Little Dipper' }
];

/**
 * Return meteor shower events active on `dateStr` ('YYYY-MM-DD') and visible from `lat` (optional).
 */
export function getMeteorEvents(dateStr, lat = null) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const targetMs = Date.UTC(year, month - 1, day);
  const events = [];

  for (const s of METEOR_SHOWERS) {
    if (typeof lat === 'number' && Number.isFinite(lat)) {
      if (lat < s.minLat || lat > s.maxLat) continue;
    }
    // Check current, previous, and next year for Dec/Jan boundary
    for (const y of [year - 1, year, year + 1]) {
      const peakMs = Date.UTC(y, s.month - 1, s.day);
      const diffDays = Math.round((targetMs - peakMs) / DAY_MS);
      if (Math.abs(diffDays) <= s.windowDays) {
        const timing =
          diffDays === 0
            ? 'Peak tonight'
            : diffDays < 0
              ? `Peaks in ${-diffDays} day${-diffDays === 1 ? '' : 's'}`
              : `${diffDays} day${diffDays === 1 ? '' : 's'} past peak`;
        events.push({
          type: 'meteor-shower',
          name: s.name,
          note: `${timing} (~${s.zhr}/hr). ${s.note}.`
        });
        break;
      }
    }
  }
  return events;
}

// --- Bright planet positions (JPL approximate Keplerian elements, 1800-2050 AD) ---
// Elements: [a, aDot, e, eDot, I, IDot, L, LDot, wBar, wBarDot, Omega, OmegaDot] (AU, deg, /century)
const PLANET_ELEMENTS = {
  Earth:   [1.00000261,  0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668, 100.46457166, 35999.37244981, 102.93768193,  0.32327364,   0.0,         0.0],
  Venus:   [0.72333566,  0.00000390, 0.00677672, -0.00004107,  3.39467605, -0.00078890, 181.97909950, 58517.81538729, 131.60246718,  0.00268329,  76.67984255, -0.27769418],
  Mars:    [1.52371034,  0.00001847, 0.09339410,  0.00007882,  1.84969142, -0.00813131,  -4.55343205, 19140.30268499, -23.94362959,  0.44441088,  49.55953891, -0.29257343],
  Jupiter: [5.20288700, -0.00011607, 0.04838624, -0.00013253,  1.30439695, -0.00183714,  34.39644051,  3034.74612775,  14.72847983,  0.21252668, 100.47390909,  0.20469106],
  Saturn:  [9.53667594, -0.00125060, 0.05386179, -0.00050991,  2.48599187,  0.00193609,  49.95424423,  1222.49362201,  92.59887831, -0.41897216, 113.66242448, -0.28867794]
};

export const BRIGHT_PLANETS = ['Venus', 'Mars', 'Jupiter', 'Saturn'];

function heliocentricEcliptic(name, T) {
  const [a0, aD, e0, eD, I0, ID, L0, LD, wB0, wBD, O0, OD] = PLANET_ELEMENTS[name];
  const a = a0 + aD * T;
  const e = e0 + eD * T;
  const I = (I0 + ID * T) * RAD;
  const L = L0 + LD * T;
  const wBar = wB0 + wBD * T;
  const Omega = (O0 + OD * T) * RAD;
  const w = (wBar - (O0 + OD * T)) * RAD;

  let Mdeg = ((L - wBar) % 360 + 360) % 360;
  if (Mdeg > 180) Mdeg -= 360;
  const M = Mdeg * RAD;

  // Solve Kepler's equation E - e*sin(E) = M
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 6; i++) {
    const dE = (M - (E - e * Math.sin(E))) / (1 - e * Math.cos(E));
    E += dE;
    if (Math.abs(dE) < 1e-8) break;
  }

  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);

  const cosO = Math.cos(Omega);
  const sinO = Math.sin(Omega);
  const cosI = Math.cos(I);
  const sinI = Math.sin(I);
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);

  const x = (cosW * cosO - sinW * sinO * cosI) * xp + (-sinW * cosO - cosW * sinO * cosI) * yp;
  const y = (cosW * sinO + sinW * cosO * cosI) * xp + (-sinW * sinO + cosW * cosO * cosI) * yp;
  const z = sinW * sinI * xp + cosW * sinI * yp;
  return { x, y, z };
}

/**
 * Apparent altitude and azimuth (degrees) of a bright planet ('Venus'|'Mars'|'Jupiter'|'Saturn')
 * at a given Date and observer lat/lon. Accurate to well under 1 degree.
 */
export function getPlanetPosition(planetName, date, lat, lon) {
  const d = toDays(date);
  const T = d / 36525;
  const earth = heliocentricEcliptic('Earth', T);
  const planet = heliocentricEcliptic(planetName, T);

  const dx = planet.x - earth.x;
  const dy = planet.y - earth.y;
  const dz = planet.z - earth.z;

  const cosE = Math.cos(OBLIQUITY);
  const sinE = Math.sin(OBLIQUITY);
  const xEq = dx;
  const yEq = dy * cosE - dz * sinE;
  const zEq = dy * sinE + dz * cosE;

  const r = Math.hypot(xEq, yEq, zEq);
  const ra = Math.atan2(yEq, xEq);
  const dec = Math.asin(Math.max(-1, Math.min(1, zEq / r)));

  const phi = lat * RAD;
  const H = siderealTime(d, lon) - ra;
  const alt = altitudeRad(H, phi, dec) * DEG;
  const az = ((azimuthRad(H, phi, dec) * DEG + 180) % 360 + 360) % 360;
  return { altitude: alt, azimuth: az };
}

/**
 * Return bright planets reaching at least `minAltDeg` (default 15°) during [startMs, endMs].
 * Each entry: { name, maxAlt } sorted highest first.
 */
export function getVisiblePlanets(startMs, endMs, lat, lon, minAltDeg = 15) {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return [];
  const stepMs = 30 * 60 * 1000;
  const visible = [];
  for (const name of BRIGHT_PLANETS) {
    let maxAlt = -90;
    for (let t = startMs; t <= endMs; t += stepMs) {
      const alt = getPlanetPosition(name, new Date(t), lat, lon).altitude;
      if (alt > maxAlt) maxAlt = alt;
    }
    if (maxAlt >= minAltDeg) {
      visible.push({ name, maxAlt: Math.round(maxAlt) });
    }
  }
  visible.sort((a, b) => b.maxAlt - a.maxAlt);
  return visible;
}

/**
 * Compute dark-moon fortnights (illumination <= 30%) over the next ~95 days.
 * Returns [{ from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', note: string }].
 */
export function computeOutlook(fromDate, timezone = 'UTC', daysAhead = 95) {
  const startDateStr = getLocalDateStr(fromDate, timezone);
  const windows = [];
  let current = null;

  for (let i = 0; i <= daysAhead; i++) {
    const dStr = addDaysToDateStr(startDateStr, i);
    const midnight = parseLocalTime(`${dStr}T23:59`, timezone);
    const { illumination, phase } = getMoonIllumination(midnight);
    const isDarkMoon = illumination <= 0.3;

    if (isDarkMoon) {
      if (!current) {
        current = { from: dStr, to: dStr, minIllum: illumination, newMoonDate: dStr };
      } else {
        current.to = dStr;
        if (illumination < current.minIllum) {
          current.minIllum = illumination;
          current.newMoonDate = dStr;
        }
      }
    } else if (current) {
      windows.push(current);
      current = null;
    }
  }
  if (current) windows.push(current);

  return windows
    .filter((w) => w.from !== w.to)
    .map((w) => ({
      from: w.from,
      to: w.to,
      note: `Dark-moon window (new moon around ${w.newMoonDate})`
    }));
}
