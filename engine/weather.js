// Weather data fetchers: Open-Meteo (hourly weather, 7+ days) and 7Timer ASTRO (seeing & transparency, ~3 days)
// Pure ES modules, zero dependencies, global fetch only.

import { createEngineError } from './errors.js';

const OPEN_METEO_HOURLY = [
  'cloud_cover',
  'cloud_cover_low',
  'cloud_cover_mid',
  'cloud_cover_high',
  'visibility',
  'relative_humidity_2m',
  'dew_point_2m',
  'temperature_2m',
  'wind_speed_10m',
  'wind_gusts_10m',
  'precipitation_probability'
].join(',');

/**
 * Fetch wrapper with AbortController timeout.
 */
async function fetchWithTimeout(url, init, timeoutMs, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch hourly weather from Open-Meteo (past 1 day + next 9 days so nights in progress and 7 full nights are covered).
 */
export async function fetchOpenMeteo(lat, lon, timezone = 'auto', options = {}) {
  const fetchImpl = options.fetch || fetch;
  const timeoutMs = options.timeoutMs ?? 12000;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw createEngineError(
      'OFFLINE',
      'You appear to be offline. Check your internet connection and try again.'
    );
  }

  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    hourly: OPEN_METEO_HOURLY,
    past_days: '1',
    forecast_days: '9',
    timezone: timezone || 'auto'
  });

  const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
  let res;
  try {
    res = await fetchWithTimeout(
      url,
      { headers: { Accept: 'application/json' } },
      timeoutMs,
      fetchImpl
    );
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw createEngineError(
        'WEATHER_UNAVAILABLE',
        'Weather service timed out. Please try again shortly.',
        err
      );
    }
    throw createEngineError(
      'OFFLINE',
      'Could not reach the weather service. Check your internet connection.',
      err
    );
  }

  if (!res.ok) {
    if (res.status === 429) {
      throw createEngineError(
        'WEATHER_UNAVAILABLE',
        'Weather service is temporarily rate-limited. Please try again shortly.'
      );
    }
    throw createEngineError(
      'WEATHER_UNAVAILABLE',
      `Weather data is temporarily unavailable (HTTP ${res.status}). Please try again shortly.`
    );
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw createEngineError(
      'WEATHER_UNAVAILABLE',
      'Weather service returned invalid data. Please try again shortly.',
      err
    );
  }

  if (!data?.hourly || !Array.isArray(data.hourly.time) || data.hourly.time.length === 0) {
    throw createEngineError(
      'WEATHER_UNAVAILABLE',
      'Weather service returned empty forecast data. Please try again shortly.'
    );
  }

  return data;
}

/**
 * Fetch 7Timer ASTRO seeing & transparency (~72h, 3-hourly).
 * Returns null if 7Timer is down, times out, or returns invalid data.
 */
export async function fetchSevenTimer(lat, lon, options = {}) {
  const fetchImpl = options.fetch || fetch;
  const timeoutMs = options.timeoutMs ?? 7000;
  const url = `https://www.7timer.info/bin/api.pl?lon=${encodeURIComponent(lon)}&lat=${encodeURIComponent(lat)}&product=astro&output=json`;
  try {
    const res = await fetchWithTimeout(
      url,
      { headers: { Accept: 'application/json' } },
      timeoutMs,
      fetchImpl
    );
    if (!res.ok) return null;
    const text = await res.text();
    const data = JSON.parse(text);
    if (!data?.init || !Array.isArray(data.dataseries) || data.dataseries.length === 0) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

/**
 * Fetch Open-Meteo and (unless `options.seeing === false`) 7Timer in parallel.
 * 7Timer sends no CORS header, so browser pages pass `{ seeing: false }` to skip it cleanly.
 * 7Timer failure is always non-fatal.
 */
export async function fetchWeather(lat, lon, timezone = 'auto', options = {}) {
  const includeSeeing = options.seeing !== false;
  const [openMeteo, sevenTimer] = await Promise.all([
    fetchOpenMeteo(lat, lon, timezone, options),
    includeSeeing ? fetchSevenTimer(lat, lon, options) : Promise.resolve(null)
  ]);
  return { openMeteo, sevenTimer };
}
