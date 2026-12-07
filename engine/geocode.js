// Geocoding: OpenStreetMap Nominatim (primary, supports full addresses, UK postcodes, places)
// with Open-Meteo geocoding as fallback. Also accepts direct "lat, lon" coordinates.
// Guesses light-pollution class ('city'|'suburb'|'rural'|'dark') using place type & population.
// Pure ES modules, zero dependencies, global fetch only.

import { createEngineError } from './errors.js';

const IS_NODE = typeof process !== 'undefined' && Boolean(process.versions?.node);
const MAX_QUERY_LEN = 200;
const NOMINATIM_MIN_INTERVAL_MS = 1050; // Nominatim policy: max 1 req/s

let lastNominatimMs = 0;
let nominatimQueue = Promise.resolve();

const DARK_KEYWORDS = [
  'observatory',
  'dark sky',
  'national park',
  'nature reserve',
  'forest park',
  'wilderness',
  'moor',
  'peak district',
  'kielder',
  'exmoor',
  'brecon',
  'eryri',
  'snowdonia',
  'galloway',
  'atacama',
  'teide',
  'la palma'
];

const DARK_TYPES = new Set([
  'national_park',
  'nature_reserve',
  'protected_area',
  'peak',
  'volcano',
  'forest',
  'wood',
  'heath',
  'moor',
  'observatory',
  'wilderness_hut',
  'camp_site',
  'fell',
  'mountain_range'
]);

const RURAL_TYPES = new Set([
  'village',
  'hamlet',
  'isolated_dwelling',
  'farm',
  'farmyard',
  'allotments',
  'parish',
  'civil_parish',
  'croft',
  'locality'
]);

const SUBURB_TYPES = new Set([
  'town',
  'suburb',
  'neighbourhood',
  'neighborhood',
  'residential',
  'housing_estate'
]);

const NON_POSSESSIVE_S = new Set([
  'this', 'that', 'west', 'east', 'north', 'south', 'less', 'more', 'most',
  'pass', 'cross', 'hills', 'falls', 'woods', 'parks', 'downs', 'fields',
  'acres', 'gates', 'roads', 'lanes', 'lands', 'towns', 'mills', 'wells',
  'class', 'glass', 'grass', 'moss', 'ness', 'press', 'stress', 'paris',
  'wales', 'leeds', 'wells', 'bath', 'york', 'mass', 'plus', 'los', 'las',
  'des', 'les', 'dos', 'das'
]);

const GOOD_PLACE_TYPES = new Set([
  'city', 'town', 'suburb', 'neighbourhood', 'neighborhood', 'quarter',
  'borough', 'city_district', 'village', 'station', 'subway', 'park',
  'national_park', 'nature_reserve', 'forest', 'observatory', 'island',
  'administrative', 'municipality', 'locality'
]);

const NOISE_PLACE_TYPES = new Set([
  'residential', 'retail', 'commercial', 'industrial', 'shop', 'house',
  'building', 'bus_stop', 'platform', 'cycleway', 'footway', 'path',
  'service', 'unclassified', 'tertiary', 'secondary', 'primary', 'road',
  'trunk', 'motorway', 'living_street', 'pedestrian', 'apartments', 'yes'
]);

const ROAD_QUERY_RE = /\b(road|rd|street|st\.|avenue|ave|lane|ln|close|way|drive|dr|place|pl|crescent|terrace|mews)\b/i;

function isBarePlaceQuery(q) {
  if (/^\d/.test(q)) return false; // street number
  if (/^[A-Z]{1,2}\d[A-Z\d]?\s+\d[A-Z]{2}$/i.test(q)) return false; // UK postcode
  if (ROAD_QUERY_RE.test(q)) return false;
  return true;
}

/**
 * Generate a possessive or punctuation variant for queries missing apostrophes
 * (e.g. "kings cross" -> "king's cross", "shepherds bush" -> "shepherd's bush",
 * "elephant and castle" -> "elephant & castle"). Returns null if no variant applies.
 */
export function buildQueryVariant(q) {
  if (!q || q.includes("'") || q.includes('’')) return null;
  if (/^[A-Z]{1,2}\d[A-Z\d]?\s+\d[A-Z]{2}$/i.test(q)) return null;

  const words = q.split(' ');
  if (words.length >= 2) {
    // Try possessive on a non-final word ending in 's' (length >= 4, not a common non-possessive word)
    for (let i = 0; i < words.length - 1; i++) {
      const w = words[i];
      const lower = w.toLowerCase();
      if (lower.length >= 4 && /^[a-z]+s$/.test(lower) && !NON_POSSESSIVE_S.has(lower)) {
        const copy = [...words];
        copy[i] = `${w.slice(0, -1)}'s`;
        return copy.join(' ');
      }
    }
    // "&" <-> "and"
    if (/\band\b/i.test(q)) {
      return q.replace(/\band\b/i, '&');
    }
    if (q.includes('&')) {
      return q.replace(/\s*&\s*/g, ' and ');
    }
    // Leading "st " -> "saint "
    if (/^st\s+/i.test(q)) {
      return q.replace(/^st\s+/i, 'saint ');
    }
  }
  return null;
}

function approxKm(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * 111.32;
  const avgLatRad = ((lat1 + lat2) * 0.5 * Math.PI) / 180;
  const dLon = (lon2 - lon1) * 111.32 * Math.cos(avgLatRad);
  return Math.hypot(dLat, dLon);
}

function normalizePrimaryName(name) {
  return String(name || '')
    .split(',')[0]
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/^city of\s+/, '')
    .replace(/^london borough of\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

function isValidCoord(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/**
 * Parse direct coordinate input like "51.5, -0.12" or "-33.8688 151.2093".
 */
export function parseDirectCoords(query) {
  const m = /^([+-]?\d+(?:\.\d+)?)\s*[,;\s]\s*([+-]?\d+(?:\.\d+)?)$/.exec(query);
  if (!m) return { matched: false };
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (!isValidCoord(lat, lon)) return { matched: true, valid: false };
  return { matched: true, valid: true, lat: round4(lat), lon: round4(lon) };
}

/**
 * Normalize UK postcodes (e.g. "sw1a1aa" -> "SW1A 1AA") so Nominatim resolves them reliably.
 */
export function normalizeQuery(raw) {
  const collapsed = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LEN);
  if (!collapsed) return '';
  const uk = /^([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})$/i.exec(collapsed);
  if (uk) {
    return `${uk[1].toUpperCase()} ${uk[2].toUpperCase()}`;
  }
  return collapsed;
}

/**
 * Normalize optional country hint / countryCodes (e.g. 'en-GB' -> 'gb', ['GB', 'IE'] -> 'gb,ie').
 */
function normalizeCountryCodes(options) {
  const raw = options?.countryCodes ?? options?.countryHint;
  if (!raw) return null;
  const list = Array.isArray(raw) ? raw : String(raw).split(',');
  const codes = list
    .map((s) => {
      const clean = String(s || '').trim();
      // Accept locale strings like "en-GB" -> "gb"
      const m = /^[a-z]{2,3}[-_]([A-Za-z]{2})$/.exec(clean);
      const cc = m ? m[1] : clean;
      return /^[A-Za-z]{2}$/.test(cc) ? cc.toLowerCase() : null;
    })
    .filter(Boolean);
  return codes.length ? codes.join(',') : null;
}

function parsePopulation(raw) {
  if (raw == null) return 0;
  const n = Number(String(raw).replace(/[,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Guess sky darkness class ('city' | 'suburb' | 'rural' | 'dark') from a Nominatim result.
 */
export function guessSkyFromNominatim(item) {
  const text = `${item.display_name || ''} ${item.name || ''}`.toLowerCase();
  const type = (item.type || '').toLowerCase();
  const category = (item.category || '').toLowerCase();
  const addrType = (item.addresstype || '').toLowerCase();
  const addr = item.address || {};
  const pop = parsePopulation(item.extratags?.population);

  // 1. Dark-sky sites, national parks, observatories, natural features first
  const isUrbanPark =
    (type === 'park' || addrType === 'park') &&
    Boolean(addr.city || addr.borough || addr.city_district);

  if (
    !isUrbanPark &&
    (DARK_TYPES.has(type) ||
      DARK_TYPES.has(addrType) ||
      category === 'natural' ||
      DARK_KEYWORDS.some((kw) => text.includes(kw)))
  ) {
    // Guard against urban features inside major metro boroughs (e.g. "Hyde Park, London")
    if (!addr.borough && !addr.city_district) {
      return 'dark';
    }
  }

  // 2. Explicit rural place types override parent administrative city/district
  if (RURAL_TYPES.has(type) || RURAL_TYPES.has(addrType)) {
    return 'rural';
  }

  // 3. Explicit town/suburb types (e.g. Glossop where Nominatim sets addr.city = High Peak)
  if (type === 'town' || addrType === 'town') {
    if (pop >= 150000) return 'city';
    if (pop > 0 && pop < 15000) return 'rural';
    return 'suburb';
  }

  // 4. Population when available from Nominatim extratags
  if (pop > 0) {
    if (pop >= 150000) return 'city';
    if (pop >= 15000) return 'suburb';
    return 'rural';
  }

  // 5. Major cities / inner boroughs
  if (addr.city || addr.borough || addr.city_district || addrType === 'city' || type === 'city') {
    if (
      (addrType === 'suburb' || type === 'suburb') &&
      !text.includes('central') &&
      !text.includes('westminster') &&
      !text.includes('manhattan') &&
      !text.includes('city of london')
    ) {
      return 'suburb';
    }
    return 'city';
  }

  if (addr.village || addr.hamlet) {
    return 'rural';
  }

  if (SUBURB_TYPES.has(type) || SUBURB_TYPES.has(addrType) || addr.town || addr.suburb) {
    return 'suburb';
  }

  // 6. Fallback by Nominatim place_rank (16 = city, 18 = town, 19 = village, 20 = hamlet)
  if (typeof item.place_rank === 'number') {
    if (item.place_rank <= 16) return 'city';
    if (item.place_rank <= 18) return 'suburb';
    if (item.place_rank <= 21) return 'rural';
  }

  return 'suburb';
}

/**
 * Guess sky darkness class from an Open-Meteo geocoding result.
 */
export function guessSkyFromOpenMeteo(item) {
  const name = `${item.name || ''} ${item.admin2 || ''}`.toLowerCase();
  const code = (item.feature_code || '').toUpperCase();
  const pop = Number(item.population) || 0;

  if (DARK_KEYWORDS.some((kw) => name.includes(kw)) || code.startsWith('MT') || code === 'PK' || code === 'PRK') {
    return 'dark';
  }
  if (pop >= 150000 || (code === 'PPLC' && pop === 0)) return 'city';
  if (pop >= 15000) return 'suburb';
  if (pop > 0 && pop < 15000) return 'rural';
  return 'suburb';
}

function formatNominatimName(item) {
  const a = item.address || {};
  const parts = [];
  const pushUnique = (val) => {
    if (!val) return;
    const s = String(val).trim();
    if (!s) return;
    const lower = s.toLowerCase();
    if (parts.some((p) => p.toLowerCase() === lower)) return;
    parts.push(s);
  };

  const primary =
    a.house_number && a.road
      ? `${a.house_number} ${a.road}`
      : item.name || a.road || a.attraction || a.building || a.village || a.town || a.suburb || a.city;
  pushUnique(primary);

  const locality = a.suburb || a.town || a.village || a.city;
  pushUnique(locality);
  if (a.city) pushUnique(a.city);

  // Include county/state and country so identically named places (e.g. Cambridge, Brighton) are distinguishable
  const region = a.county || a.state_district || a.state;
  pushUnique(region);
  if (a.state && region !== a.state && parts.length < 4) pushUnique(a.state);
  if (a.postcode && parts.length < 4) pushUnique(a.postcode);
  pushUnique(a.country);

  if (parts.length === 0) return item.display_name || 'Unknown location';
  return parts.join(', ');
}

async function fetchWithTimeout(url, init, timeoutMs, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function scheduleNominatim(fn, minIntervalMs = NOMINATIM_MIN_INTERVAL_MS) {
  const run = async () => {
    if (minIntervalMs > 0) {
      const wait = lastNominatimMs + minIntervalMs - Date.now();
      if (wait > 0) {
        await new Promise((r) => setTimeout(r, wait));
      }
      lastNominatimMs = Date.now();
    }
    return fn();
  };
  const next = nominatimQueue.then(run, run);
  nominatimQueue = next.catch(() => {});
  return next;
}

async function searchNominatim(query, options = {}, countryCodes = null) {
  const fetchImpl = options.fetch || fetch;
  const timeoutMs = options.timeoutMs ?? 8000;
  const minIntervalMs = options.minIntervalMs ?? NOMINATIM_MIN_INTERVAL_MS;

  return scheduleNominatim(async () => {
    const params = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      addressdetails: '1',
      extratags: '1',
      limit: '10'
    });
    if (countryCodes) {
      params.set('countrycodes', countryCodes);
    }
    if (typeof options.email === 'string' && options.email.trim()) {
      params.set('email', options.email.trim());
    }

    const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
    const headers = {
      Accept: 'application/json',
      'Accept-Language': 'en'
    };
    // Browsers disallow setting User-Agent; only send in Node.
    if (IS_NODE) {
      headers['User-Agent'] = 'isitstarry/0.1 (astrophotography forecast)';
    }

    let res;
    try {
      res = await fetchWithTimeout(url, { headers }, timeoutMs, fetchImpl);
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw createEngineError('GEOCODE_UNAVAILABLE', 'Place search timed out. Please try again.', err);
      }
      throw createEngineError('OFFLINE', 'Could not reach the place search service. Check your connection.', err);
    }
    if (!res.ok) {
      throw createEngineError('GEOCODE_UNAVAILABLE', `Place search unavailable (HTTP ${res.status}).`);
    }
    let rows;
    try {
      rows = await res.json();
    } catch (err) {
      throw createEngineError('GEOCODE_UNAVAILABLE', 'Place search returned invalid data.', err);
    }
    if (!Array.isArray(rows)) {
      throw createEngineError('GEOCODE_UNAVAILABLE', 'Place search returned unexpected data.');
    }

    return rows
      .map((r) => ({
        name: formatNominatimName(r),
        lat: round4(Number(r.lat)),
        lon: round4(Number(r.lon)),
        country: r.address?.country || '',
        countryCode: (r.address?.country_code || '').toLowerCase(),
        importance: Number.isFinite(Number(r.importance)) ? Number(r.importance) : 0.2,
        placeRank: typeof r.place_rank === 'number' ? r.place_rank : 20,
        type: (r.type || '').toLowerCase(),
        category: (r.category || '').toLowerCase(),
        addrType: (r.addresstype || '').toLowerCase(),
        sky: guessSkyFromNominatim(r)
      }))
      .filter((r) => isValidCoord(r.lat, r.lon));
  }, minIntervalMs);
}

function placeTypeAdjustment(item, barePlace) {
  if (!barePlace) return 0;
  const t = item.type || '';
  const c = item.category || '';
  const a = item.addrType || '';
  if (
    GOOD_PLACE_TYPES.has(t) ||
    GOOD_PLACE_TYPES.has(a) ||
    c === 'boundary' ||
    c === 'place' ||
    (c === 'railway' && t === 'station') ||
    (c === 'leisure' && t === 'park')
  ) {
    return 0.08;
  }
  if (
    NOISE_PLACE_TYPES.has(t) ||
    NOISE_PLACE_TYPES.has(a) ||
    c === 'highway' ||
    c === 'shop' ||
    (c === 'amenity' && t !== 'observatory') ||
    c === 'landuse'
  ) {
    return -0.14;
  }
  return 0;
}

function rankAndDedupe(items, hintSet, barePlace = true) {
  const scored = items.map((item) => {
    const inHint = hintSet && item.countryCode && hintSet.has(item.countryCode);
    // Modest same-country boost (+0.22) puts UK districts/stations/parks ahead of obscure foreign matches
    // while never burying major world cities/islands like Paris, Sydney, or Tenerife.
    const typeAdj = placeTypeAdjustment(item, barePlace);
    const rankScore =
      (item.importance ?? 0.2) +
      (inHint ? 0.22 : 0) +
      typeAdj -
      (item.placeRank ?? 20) * 0.002;
    return { item, rankScore };
  });

  scored.sort((a, b) => b.rankScore - a.rankScore);

  const kept = [];
  for (const { item } of scored) {
    const lowerName = item.name.toLowerCase();
    const prim = normalizePrimaryName(item.name);
    const isDup = kept.some(
      (k) =>
        k.lowerName === lowerName ||
        (k.prim === prim && approxKm(k.lat, k.lon, item.lat, item.lon) <= 5)
    );
    if (isDup) continue;
    kept.push({
      lowerName,
      prim,
      lat: item.lat,
      lon: item.lon,
      result: {
        name: item.name,
        lat: item.lat,
        lon: item.lon,
        country: item.country,
        sky: item.sky
      }
    });
    if (kept.length >= 5) break;
  }
  return kept.map((k) => k.result);
}

function estimateOpenMeteoImportance(r) {
  const pop = Number(r.population) || 0;
  const code = (r.feature_code || '').toUpperCase();
  if (code === 'PPLC' || pop >= 1000000) return 0.9;
  if (pop >= 250000) return 0.75;
  if (pop >= 50000) return 0.6;
  if (pop >= 10000) return 0.45;
  return 0.3;
}

async function searchOpenMeteo(query, options = {}) {
  const fetchImpl = options.fetch || fetch;
  const timeoutMs = options.timeoutMs ?? 8000;

  const params = new URLSearchParams({
    name: query,
    count: '10',
    language: 'en',
    format: 'json'
  });
  const url = `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`;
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
      throw createEngineError('GEOCODE_UNAVAILABLE', 'Place search timed out. Please try again.', err);
    }
    throw createEngineError('OFFLINE', 'Could not reach the place search service. Check your connection.', err);
  }
  if (!res.ok) {
    throw createEngineError('GEOCODE_UNAVAILABLE', `Place search unavailable (HTTP ${res.status}).`);
  }
  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw createEngineError('GEOCODE_UNAVAILABLE', 'Place search returned invalid data.', err);
  }
  if (!Array.isArray(data?.results)) return [];

  return data.results
    .map((r) => {
      const parts = [];
      for (const v of [r.name, r.admin2, r.admin1, r.country]) {
        if (v && !parts.some((p) => p.toLowerCase() === String(v).toLowerCase())) {
          parts.push(v);
        }
      }
      return {
        name: parts.slice(0, 3).join(', '),
        lat: round4(Number(r.latitude)),
        lon: round4(Number(r.longitude)),
        country: r.country || '',
        countryCode: (r.country_code || '').toLowerCase(),
        importance: estimateOpenMeteoImportance(r),
        placeRank: 16,
        type: 'city',
        category: 'place',
        addrType: 'city',
        sky: guessSkyFromOpenMeteo(r)
      };
    })
    .filter((r) => isValidCoord(r.lat, r.lon));
}

/**
 * Geocode a full address, UK postcode, place name, or direct "lat, lon" coordinates.
 * Optional `options`: `{ countryHint?, countryCodes?, email?, fetch?, timeoutMs?, minIntervalMs? }`.
 * Returns [{ name, lat, lon, country, sky }] ([] only when no place matched).
 * Throws EngineError ('OFFLINE' | 'GEOCODE_UNAVAILABLE') if all search services fail.
 */
export async function geocode(query, options = {}) {
  const q = normalizeQuery(query);
  if (!q) return [];

  const coords = parseDirectCoords(q);
  if (coords.matched) {
    if (!coords.valid) return [];
    return [
      {
        name: `${coords.lat}, ${coords.lon}`,
        lat: coords.lat,
        lon: coords.lon,
        country: '',
        sky: 'suburb'
      }
    ];
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false && !options.fetch) {
    throw createEngineError(
      'OFFLINE',
      'You appear to be offline. Check your internet connection and try again.'
    );
  }

  const countryCodes = normalizeCountryCodes(options);
  const hintSet = countryCodes ? new Set(countryCodes.split(',')) : null;
  const barePlace = isBarePlaceQuery(q);
  const variant = buildQueryVariant(q);

  // Budget: at most 3 Nominatim requests total (each rate-limited at 1 req/s).
  let nomCalls = 0;
  const runNom = async (term, cc) => {
    nomCalls++;
    return searchNominatim(term, options, cc);
  };

  // 1. Worldwide Nominatim query, with one retry on failure
  let worldRows = [];
  let worldOk = false;
  let usedOpenMeteo = false;
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      worldRows = await runNom(q, null);
      worldOk = true;
      break;
    } catch (err) {
      lastError = err;
    }
  }

  // 2. If worldwide Nominatim failed twice, use Open-Meteo as the worldwide source
  if (!worldOk) {
    try {
      worldRows = await searchOpenMeteo(q, options);
      worldOk = true;
      usedOpenMeteo = true;
    } catch (err) {
      lastError = err;
    }
  }

  // Never return country-only results when worldwide lookup failed everywhere
  if (!worldOk) {
    throw (
      lastError ||
      createEngineError('OFFLINE', 'Could not reach the place search service. Check your connection.')
    );
  }

  let combined = [...worldRows];

  const hasStrongHintMatch = (rows) =>
    Boolean(
      hintSet &&
      rows.some(
        (r) =>
          r.countryCode &&
          hintSet.has(r.countryCode) &&
          (r.importance ?? 0) >= 0.45 &&
          placeTypeAdjustment(r, barePlace) >= 0
      )
    );

  const topImp = (rows) => (rows.length ? Math.max(...rows.map((r) => r.importance ?? 0)) : 0);

  // 3. Possessive / punctuation variant (e.g. "kings cross" -> "king's cross", "elephant and castle" -> "elephant & castle")
  // Only issue when the first response lacks a strong match (and within the 3-request Nominatim cap).
  if (variant && nomCalls < 3 && !hasStrongHintMatch(combined) && topImp(combined) < 0.65) {
    try {
      const varRows = await runNom(variant, null);
      if (varRows.length > 0) combined = [...combined, ...varRows];
    } catch {
      // Non-fatal; keep existing results
    }
  }

  // 4. Country-biased Nominatim query if countryHint was given and we still lack a strong local match
  // and no major world landmark (importance >= 0.65) already dominates.
  if (hintSet && nomCalls < 3 && !hasStrongHintMatch(combined) && topImp(combined) < 0.65) {
    try {
      const localTerm = variant && combined.every((r) => !hintSet.has(r.countryCode)) ? variant : q;
      const localRows = await runNom(localTerm, countryCodes);
      if (localRows.length > 0) combined = [...combined, ...localRows];
    } catch {
      // Non-fatal; keep existing results
    }
  }

  // 5. Merge Open-Meteo worldwide results when Nominatim's top results are weak (< 0.5) or empty
  if (!usedOpenMeteo && (combined.length === 0 || topImp(combined) < 0.5)) {
    try {
      const omRows = await searchOpenMeteo(q, options);
      if (omRows.length > 0) combined = [...combined, ...omRows];
    } catch {
      // Worldwide Nominatim already succeeded, so returning its results (or []) is truthful
    }
  }

  if (combined.length > 0) {
    return rankAndDedupe(combined, hintSet, barePlace);
  }

  return [];
}
