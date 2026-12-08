// Aurora / geomagnetic storm alert from NOAA SWPC 3-day planetary Kp forecast.
// Pure ES module, zero dependencies, global fetch only.

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const HOUR_MS = 3600000;

// Centered dipole geomagnetic north pole (IGRF-13 / WMM ~80.7N, 72.7W)
const GEOMAG_POLE_LAT = 80.7 * RAD;
const GEOMAG_POLE_LON = -72.7 * RAD;

export const NOAA_KP_URL =
  'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';

/**
 * Fetch NOAA SWPC 3-day planetary Kp forecast JSON.
 * 4-second timeout; returns null gracefully on timeout, network error, or invalid payload.
 */
export async function fetchKpForecast(options = {}) {
  const fetchImpl = options.fetch || fetch;
  const timeoutMs = options.timeoutMs ?? 4000;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(NOAA_KP_URL, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parse a NOAA SWPC UTC timestamp string like "2026-12-08T15:00:00" or "2026-12-08 15:00:00".
 */
function parseUtcTimestamp(str) {
  if (typeof str !== 'string' || !str.trim()) return NaN;
  const s = str.trim().replace(' ', 'T');
  const iso = /[Z+-]\d*:?\d*$/.test(s) ? s : `${s}Z`;
  return Date.parse(iso);
}

/**
 * Parse NOAA SWPC Kp forecast array into sorted [{ ms, kp }] entries.
 * Supports both current array-of-objects ({ time_tag, kp }) and legacy array-of-arrays formats.
 */
export function parseKpForecast(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const rows = [];

  for (const item of raw) {
    let ms = NaN;
    let kp = NaN;

    if (Array.isArray(item)) {
      if (item.length < 2 || item[0] === 'time_tag') continue;
      ms = parseUtcTimestamp(String(item[0]));
      kp = Number(item[1]);
    } else if (item && typeof item === 'object') {
      ms = parseUtcTimestamp(String(item.time_tag ?? ''));
      kp = Number(item.kp);
    }

    if (Number.isFinite(ms) && Number.isFinite(kp) && kp >= 0 && kp <= 9) {
      rows.push({ ms, kp });
    }
  }

  rows.sort((a, b) => a.ms - b.ms);
  return rows;
}

/**
 * Compute approximate dipole geomagnetic latitude (degrees, -90..90) from geographic (lat, lon).
 */
export function computeGeomagLat(lat, lon) {
  const phi = lat * RAD;
  const lam = lon * RAD;
  const sinMlat =
    Math.sin(phi) * Math.sin(GEOMAG_POLE_LAT) +
    Math.cos(phi) * Math.cos(GEOMAG_POLE_LAT) * Math.cos(lam - GEOMAG_POLE_LON);
  return Math.asin(Math.max(-1, Math.min(1, sinMlat))) * DEG;
}

/**
 * Map absolute geomagnetic latitude to realistic Kp visibility thresholds.
 */
export function getAuroraThresholds(geomagLat) {
  const absLat = Math.abs(geomagLat);
  if (absLat >= 64) return { possible: 3, likely: 4 };
  if (absLat >= 59) return { possible: 5, likely: 6 };
  if (absLat >= 53) return { possible: 6, likely: 7 };
  if (absLat >= 47) return { possible: 7, likely: 8 };
  return { possible: 8.5, likely: 9 };
}

/**
 * Evaluate aurora potential for a single night's dark hours.
 * Returns `{ kpMax, threshold, level, note }` or `null` if no Kp data covers the night.
 */
export function evaluateNightAurora({
  kpRows,
  darkStartMs,
  darkEndMs,
  lat,
  lon,
  verdict = 'promising'
}) {
  if (
    !Array.isArray(kpRows) ||
    kpRows.length === 0 ||
    !Number.isFinite(darkStartMs) ||
    !Number.isFinite(darkEndMs) ||
    darkEndMs <= darkStartMs
  ) {
    return null;
  }

  // NOAA Kp entries cover 3-hour UT intervals [ms, ms + 3h)
  let maxKp = -1;
  for (const row of kpRows) {
    if (row.ms < darkEndMs && row.ms + 3 * HOUR_MS > darkStartMs) {
      if (row.kp > maxKp) maxKp = row.kp;
    }
  }

  if (maxKp < 0) return null;

  const kpMax = Math.round(maxKp * 10) / 10;
  const geomagLat = computeGeomagLat(lat, lon);
  const { possible, likely } = getAuroraThresholds(geomagLat);

  let level = 'none';
  if (kpMax >= likely) level = 'likely';
  else if (kpMax >= possible) level = 'possible';

  const kpStr = kpMax.toFixed(1);
  const horizon = lat >= 0 ? 'northern' : 'southern';

  let note;
  if (level !== 'none' && verdict === 'poor') {
    note = `Geomagnetic activity (Kp ${kpStr}), but clouds block the view.`;
  } else if (level === 'likely') {
    note = `Aurora likely on the ${horizon} horizon (Kp ${kpStr}).`;
  } else if (level === 'possible') {
    note = `Aurora possible on the ${horizon} horizon (Kp ${kpStr}).`;
  } else {
    note = `Quiet geomagnetic activity (Kp ${kpStr}, aurora needs Kp ${possible}+ here).`;
  }

  return {
    kpMax,
    threshold: possible,
    level,
    note
  };
}
