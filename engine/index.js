// Is it starry? — Shared astrophotography scoring engine
// Pure ES modules, zero dependencies, global fetch only.
// Runs unchanged in browser, MV3 service worker, and Node 24.

import { geocode } from './geocode.js';
import { fetchWeather } from './weather.js';
import { fetchKpForecast } from './aurora.js';
import { fetchIssTle } from './passes.js';
import { scoreForecast, validateOptions } from './score.js';
import { createEngineError } from './errors.js';

export { geocode, scoreForecast };

/**
 * Fetch live weather (Open-Meteo + optional 7Timer ASTRO, NOAA SWPC Kp aurora, CelesTrak ISS TLE)
 * in parallel and return a scored 7-night Forecast.
 * @param {object} options { lat, lon, timezone?, sky?, gear?, now?, name?, seeing?, aurora?, passes? }
 */
export async function getForecast(options) {
  if (!options || typeof options !== 'object') {
    throw createEngineError('BAD_INPUT', 'getForecast requires an options object with numeric { lat, lon }.');
  }
  if (options.seeing !== undefined && typeof options.seeing !== 'boolean') {
    throw createEngineError('BAD_INPUT', 'options.seeing must be a boolean when provided.');
  }
  if (options.aurora !== undefined && typeof options.aurora !== 'boolean') {
    throw createEngineError('BAD_INPUT', 'options.aurora must be a boolean when provided.');
  }
  if (options.passes !== undefined && typeof options.passes !== 'boolean') {
    throw createEngineError('BAD_INPUT', 'options.passes must be a boolean when provided.');
  }
  // Validate lat, lon, sky, gear, now before making network calls
  validateOptions(options);

  const fetchOpts = {};
  if (typeof options.fetch === 'function') fetchOpts.fetch = options.fetch;
  if (typeof options.timeoutMs === 'number') fetchOpts.timeoutMs = options.timeoutMs;
  if (options.seeing === false) fetchOpts.seeing = false;

  const auxOpts = {};
  if (typeof options.fetch === 'function') auxOpts.fetch = options.fetch;
  if (typeof options.timeoutMs === 'number') {
    auxOpts.timeoutMs = Math.min(options.timeoutMs, 4000);
  }

  const includeAurora = options.aurora !== false;
  const includePasses = options.passes !== false;

  const [weather, kpForecast, issTle] = await Promise.all([
    fetchWeather(options.lat, options.lon, options.timezone || 'auto', fetchOpts),
    includeAurora ? fetchKpForecast(auxOpts) : Promise.resolve(null),
    includePasses ? fetchIssTle(auxOpts) : Promise.resolve(null)
  ]);

  const raw = { ...weather, kpForecast, issTle };
  return scoreForecast(raw, {
    ...options,
    timezone: options.timezone || raw.openMeteo?.timezone || 'UTC'
  });
}
