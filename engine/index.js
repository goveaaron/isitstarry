// Is it starry? — Shared astrophotography scoring engine
// Pure ES modules, zero dependencies, global fetch only.
// Runs unchanged in browser, MV3 service worker, and Node 24.

import { geocode } from './geocode.js';
import { fetchWeather } from './weather.js';
import { scoreForecast, validateOptions } from './score.js';
import { createEngineError } from './errors.js';

export { geocode, scoreForecast };

/**
 * Fetch live weather (Open-Meteo + optional 7Timer ASTRO) and return a scored 7-night Forecast.
 * @param {object} options { lat, lon, timezone?, sky?, gear?, now?, name?, seeing? }
 */
export async function getForecast(options) {
  if (!options || typeof options !== 'object') {
    throw createEngineError('BAD_INPUT', 'getForecast requires an options object with numeric { lat, lon }.');
  }
  if (options.seeing !== undefined && typeof options.seeing !== 'boolean') {
    throw createEngineError('BAD_INPUT', 'options.seeing must be a boolean when provided.');
  }
  // Validate lat, lon, sky, gear, now before making network calls
  validateOptions(options);

  const fetchOpts = {};
  if (typeof options.fetch === 'function') fetchOpts.fetch = options.fetch;
  if (typeof options.timeoutMs === 'number') fetchOpts.timeoutMs = options.timeoutMs;
  if (options.seeing === false) fetchOpts.seeing = false;

  const raw = await fetchWeather(options.lat, options.lon, options.timezone || 'auto', fetchOpts);
  return scoreForecast(raw, {
    ...options,
    timezone: options.timezone || raw.openMeteo?.timezone || 'UTC'
  });
}
