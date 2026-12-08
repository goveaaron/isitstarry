// ISS visible pass predictor using CelesTrak GP JSON (OMM) + Keplerian/J2 propagator.
// Pure ES module, zero dependencies, global fetch only.

import {
  getSunPosition,
  formatLocalIso,
  formatShortLocalTime
} from './astro.js';
import { azimuthToDirection } from './targets.js';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const TWO_PI = 2 * Math.PI;
const DAY_MS = 86400000;
const J2000_DAYS = 10957.5;
const OBLIQUITY = 23.4397 * RAD;

// WGS-84 / EGM Earth constants
const MU_EARTH = 398600.4418; // km^3 / s^2
const R_EARTH = 6378.137; // km (equatorial)
const EARTH_F = 1 / 298.257223563;
const EARTH_E2 = EARTH_F * (2 - EARTH_F);
const J2 = 1.08262668e-3;

export const CELESTRAK_ISS_URL =
  'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON';

/**
 * Fetch live ISS orbital elements (OMM JSON) from CelesTrak.
 * 4-second timeout; returns null gracefully on timeout, network error, or invalid payload.
 */
export async function fetchIssTle(options = {}) {
  const fetchImpl = options.fetch || fetch;
  const timeoutMs = options.timeoutMs ?? 4000;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(CELESTRAK_ISS_URL, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    const elem = Array.isArray(data) ? data[0] : data;
    if (!elem || typeof elem !== 'object' || !elem.EPOCH || !elem.MEAN_MOTION) {
      return null;
    }
    return elem;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parse a 2-line TLE pair into normalized orbital elements.
 */
function parseTwoLineTle(line1, line2) {
  if (typeof line1 !== 'string' || typeof line2 !== 'string') return null;
  const l1 = line1.trim();
  const l2 = line2.trim();
  if (l1.length < 68 || l2.length < 68 || l1[0] !== '1' || l2[0] !== '2') return null;

  const yy = Number(l1.slice(18, 20));
  const year = yy >= 57 ? 1900 + yy : 2000 + yy;
  const dayOfYear = Number(l1.slice(20, 32));
  if (!Number.isFinite(year) || !Number.isFinite(dayOfYear)) return null;
  const epochMs = Date.UTC(year, 0, 1) + (dayOfYear - 1) * DAY_MS;

  const meanMotionDot = Number(l1.slice(33, 43)) || 0;
  const incDeg = Number(l2.slice(8, 16));
  const raanDeg = Number(l2.slice(17, 25));
  const ecc = Number(`0.${l2.slice(26, 33).trim()}`);
  const argpDeg = Number(l2.slice(34, 42));
  const meanAnomDeg = Number(l2.slice(43, 51));
  const meanMotionRevDay = Number(l2.slice(52, 63));

  if (
    ![incDeg, raanDeg, ecc, argpDeg, meanAnomDeg, meanMotionRevDay].every(Number.isFinite) ||
    meanMotionRevDay <= 0
  ) {
    return null;
  }

  return buildPropagatorElements({
    epochMs,
    meanMotionRevDay,
    meanMotionDot,
    ecc,
    incDeg,
    raanDeg,
    argpDeg,
    meanAnomDeg
  });
}

function buildPropagatorElements({
  epochMs,
  meanMotionRevDay,
  meanMotionDot = 0,
  ecc,
  incDeg,
  raanDeg,
  argpDeg,
  meanAnomDeg
}) {
  const n0 = (meanMotionRevDay * TWO_PI) / 86400; // rad/s
  const a = Math.cbrt(MU_EARTH / (n0 * n0)); // km
  const e = ecc;
  const i = incDeg * RAD;
  const p = a * (1 - e * e);
  const cosI = Math.cos(i);
  const factor = (J2 * R_EARTH * R_EARTH) / (p * p);

  // Secular J2 rates (rad/s)
  const raanDot = -1.5 * factor * n0 * cosI;
  const argpDot = 0.75 * factor * n0 * (5 * cosI * cosI - 1);
  const meanAnomJ2Dot = 0.75 * factor * n0 * Math.sqrt(1 - e * e) * (3 * cosI * cosI - 1);
  const nDotRadSec2 = (meanMotionDot * TWO_PI) / (86400 * 86400);

  return {
    epochMs,
    a,
    e,
    i,
    n0,
    raan0: raanDeg * RAD,
    argp0: argpDeg * RAD,
    meanAnom0: meanAnomDeg * RAD,
    raanDot,
    argpDot,
    meanAnomRate: n0 + meanAnomJ2Dot,
    nDotRadSec2
  };
}

/**
 * Parse ISS orbital elements from CelesTrak OMM JSON (object or 1-element array),
 * a 2-line TLE string, or `{ line1, line2 }`. Returns null if invalid.
 */
export function parseIssElements(input) {
  if (!input) return null;

  if (typeof input === 'string') {
    const lines = input
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 68 && (l[0] === '1' || l[0] === '2'));
    if (lines.length >= 2) return parseTwoLineTle(lines[0], lines[1]);
    return null;
  }

  const obj = Array.isArray(input) ? input[0] : input;
  if (!obj || typeof obj !== 'object') return null;

  if (typeof obj.line1 === 'string' && typeof obj.line2 === 'string') {
    return parseTwoLineTle(obj.line1, obj.line2);
  }

  const epochStr = String(obj.EPOCH ?? '').trim();
  const epochIso = epochStr && !/[Z+-]\d*:?\d*$/.test(epochStr) ? `${epochStr}Z` : epochStr;
  const epochMs = Date.parse(epochIso);
  const meanMotionRevDay = Number(obj.MEAN_MOTION);
  const meanMotionDot = Number(obj.MEAN_MOTION_DOT) || 0;
  const ecc = Number(obj.ECCENTRICITY);
  const incDeg = Number(obj.INCLINATION);
  const raanDeg = Number(obj.RA_OF_ASC_NODE);
  const argpDeg = Number(obj.ARG_OF_PERICENTER);
  const meanAnomDeg = Number(obj.MEAN_ANOMALY);

  if (
    ![epochMs, meanMotionRevDay, ecc, incDeg, raanDeg, argpDeg, meanAnomDeg].every(Number.isFinite) ||
    meanMotionRevDay <= 0
  ) {
    return null;
  }

  return buildPropagatorElements({
    epochMs,
    meanMotionRevDay,
    meanMotionDot,
    ecc,
    incDeg,
    raanDeg,
    argpDeg,
    meanAnomDeg
  });
}

/**
 * Propagate satellite ECI position (km) at timestamp `ms` using Keplerian + secular J2 + drag.
 */
export function propagateEci(el, ms) {
  const dt = (ms - el.epochMs) / 1000;
  const raan = el.raan0 + el.raanDot * dt;
  const argp = el.argp0 + el.argpDot * dt;
  let M = (el.meanAnom0 + el.meanAnomRate * dt + el.nDotRadSec2 * dt * dt) % TWO_PI;
  if (M < 0) M += TWO_PI;

  // Solve Kepler's equation E - e*sin(E) = M
  let E = M + el.e * Math.sin(M);
  for (let k = 0; k < 5; k++) {
    const dE = (M - (E - el.e * Math.sin(E))) / (1 - el.e * Math.cos(E));
    E += dE;
    if (Math.abs(dE) < 1e-10) break;
  }

  const sinE = Math.sin(E);
  const cosE = Math.cos(E);
  const sqrtOneMinusE2 = Math.sqrt(1 - el.e * el.e);
  const nu = Math.atan2(sqrtOneMinusE2 * sinE, cosE - el.e);
  const r = el.a * (1 - el.e * cosE);
  const u = argp + nu;

  const cosO = Math.cos(raan);
  const sinO = Math.sin(raan);
  const cosU = Math.cos(u);
  const sinU = Math.sin(u);
  const cosI = Math.cos(el.i);
  const sinI = Math.sin(el.i);

  return {
    x: r * (cosO * cosU - sinO * sinU * cosI),
    y: r * (sinO * cosU + cosO * sinU * cosI),
    z: r * (sinU * sinI)
  };
}

/**
 * Unit vector from Earth toward the Sun in ECI coordinates at timestamp `ms`.
 */
export function getSunUnitEci(ms) {
  const d = ms / DAY_MS - J2000_DAYS;
  const M = (357.5291 + 0.98560028 * d) * RAD;
  const C =
    (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
  const L = M + C + 102.9372 * RAD + Math.PI;
  const cosL = Math.cos(L);
  const sinL = Math.sin(L);
  return {
    x: cosL,
    y: sinL * Math.cos(OBLIQUITY),
    z: sinL * Math.sin(OBLIQUITY)
  };
}

/**
 * Check whether a satellite at ECI position `sat` (km) is sunlit (outside Earth's cylindrical shadow cone).
 */
export function isSatelliteSunlit(sat, ms) {
  const sun = getSunUnitEci(ms);
  const dot = sat.x * sun.x + sat.y * sun.y + sat.z * sun.z;
  if (dot > 0) return true; // On the sunlit hemisphere of Earth
  const r2 = sat.x * sat.x + sat.y * sat.y + sat.z * sat.z;
  const perp2 = r2 - dot * dot;
  return perp2 > R_EARTH * R_EARTH;
}

/**
 * Compute topocentric elevation and azimuth (degrees, 0=N, 90=E) of a satellite ECI vector
 * from an observer at geodetic (lat, lon) degrees at timestamp `ms`.
 */
export function getTopocentricLookAngles(sat, ms, lat, lon) {
  const d = ms / DAY_MS - J2000_DAYS;
  const gmstDeg = 280.46061837 + 360.98564736629 * d;
  const lst = (gmstDeg + lon) * RAD;
  const phi = lat * RAD;

  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinLst = Math.sin(lst);
  const cosLst = Math.cos(lst);

  // Geodetic observer position in ECI (km)
  const N = R_EARTH / Math.sqrt(1 - EARTH_E2 * sinPhi * sinPhi);
  const obsX = N * cosPhi * cosLst;
  const obsY = N * cosPhi * sinLst;
  const obsZ = N * (1 - EARTH_E2) * sinPhi;

  const dx = sat.x - obsX;
  const dy = sat.y - obsY;
  const dz = sat.z - obsZ;

  // Rotate ECI range vector to local South-East-Zenith (SEZ)
  const S = sinPhi * cosLst * dx + sinPhi * sinLst * dy - cosPhi * dz;
  const E = -sinLst * dx + cosLst * dy;
  const Z = cosPhi * cosLst * dx + cosPhi * sinLst * dy + sinPhi * dz;

  const range = Math.hypot(S, E, Z);
  const altitude = Math.asin(Math.max(-1, Math.min(1, Z / range))) * DEG;
  const azimuth = ((Math.atan2(E, -S) * DEG) % 360 + 360) % 360;

  return { altitude, azimuth, rangeKm: range };
}

/**
 * Scan a night span [scanStartMs, scanEndMs] every 30 seconds for visible ISS passes:
 *  1. Observer in darkness (sunAlt < -6 deg)
 *  2. ISS is sunlit (outside Earth's cylindrical shadow)
 *  3. Pass peaks at >= 20 deg elevation (visible arc tracked while elevation >= 10 deg)
 * Returns up to 2 best passes sorted chronologically.
 */
export function findIssPasses({
  issElements,
  scanStartMs,
  scanEndMs,
  lat,
  lon,
  timezone = 'UTC',
  minPeakAlt = 20,
  minTrackAlt = 10
}) {
  if (
    !issElements ||
    !Number.isFinite(scanStartMs) ||
    !Number.isFinite(scanEndMs) ||
    scanEndMs <= scanStartMs
  ) {
    return [];
  }

  // Skip if more than 4 days away from TLE epoch (J2 drift degrades accuracy)
  const midMs = (scanStartMs + scanEndMs) / 2;
  if (Math.abs(midMs - issElements.epochMs) > 4.5 * DAY_MS) {
    return [];
  }

  const stepMs = 30 * 1000;
  const rawPasses = [];
  let active = null;

  for (let t = scanStartMs; t <= scanEndMs; t += stepMs) {
    const sunAlt = getSunPosition(new Date(t), lat, lon).altitude;
    if (sunAlt >= -6) {
      if (active) {
        rawPasses.push(active);
        active = null;
      }
      continue;
    }

    const sat = propagateEci(issElements, t);
    const look = getTopocentricLookAngles(sat, t, lat, lon);
    const visible = look.altitude >= minTrackAlt && isSatelliteSunlit(sat, t);

    if (visible) {
      if (!active) {
        active = {
          startMs: t,
          endMs: t,
          peakMs: t,
          maxAlt: look.altitude,
          startAz: look.azimuth,
          endAz: look.azimuth
        };
      } else {
        active.endMs = t;
        active.endAz = look.azimuth;
        if (look.altitude > active.maxAlt) {
          active.maxAlt = look.altitude;
          active.peakMs = t;
        }
      }
    } else if (active) {
      rawPasses.push(active);
      active = null;
    }
  }
  if (active) rawPasses.push(active);

  // Filter for passes peaking >= minPeakAlt and lasting at least 1 minute
  const qualified = rawPasses.filter(
    (p) => p.maxAlt >= minPeakAlt && p.endMs - p.startMs >= 60 * 1000
  );

  // Keep up to 2 highest passes, then order chronologically
  qualified.sort((a, b) => b.maxAlt - a.maxAlt);
  const top = qualified.slice(0, 2).sort((a, b) => a.startMs - b.startMs);

  return top.map((p) => {
    const startDate = new Date(p.startMs);
    const peakDate = new Date(p.peakMs);
    const endDate = new Date(p.endMs);
    const durationMin = Math.max(1, Math.round((p.endMs - p.startMs) / 60000));
    const maxAlt = Math.round(p.maxAlt);
    const startDir = azimuthToDirection(p.startAz, 0);
    const endDir = azimuthToDirection(p.endAz, 0);
    const startClock = formatShortLocalTime(startDate, timezone);
    const endClock = formatShortLocalTime(endDate, timezone);

    return {
      name: 'ISS',
      start: formatLocalIso(startDate, timezone),
      peak: formatLocalIso(peakDate, timezone),
      end: formatLocalIso(endDate, timezone),
      durationMin,
      maxAlt,
      startDir,
      endDir,
      note: `Visible ${startClock}–${endClock} · peaks ${maxAlt}° ${startDir} → ${endDir}`
    };
  });
}
