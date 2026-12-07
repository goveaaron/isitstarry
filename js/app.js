/* Is it starry? — the page.
   You put in your place once; it remembers, and opens straight to the answer.

   Storage (this browser only): starry.place, starry.settings, starry.forecast.
   URL: ?lat=..&lon=..&name=..[&sky=..] or ?q=London. A place that arrives in the
   URL is shown but never saved unless the visitor asks for it. */

import { geocode, getForecast } from '../engine/index.js';
import * as geo from '../engine/geocode.js';
import { dateParts, tonightDate, local, shortName } from './util.js';
import { dial, hourGrid, darkWeeks } from './draw.js';
import * as view from './view.js';
import { eventFor, buildIcs, icsName, placeUrl } from './calendar.js';

const $ = (id) => document.getElementById(id);
const SKIES = ['city', 'suburb', 'rural', 'dark'];
const GEARS = ['any', 'phone', 'camera', 'smart-telescope', 'telescope'];
const FRESH_MS = 30 * 60 * 1000;      // on opening the page: refresh a saved forecast older than this
const STALE_MS = 60 * 60 * 1000;      // on coming back to an open tab: refresh if older than this

/* ---------- storage: never let a full or blocked localStorage break the page ---------- */

const store = {
  get(key) { try { const v = localStorage.getItem('starry.' + key); return v ? JSON.parse(v) : null; } catch { return null; } },
  set(key, value) { try { localStorage.setItem('starry.' + key, JSON.stringify(value)); } catch { /* private mode or full */ } },
  del(key) { try { localStorage.removeItem('starry.' + key); } catch { /* ignore */ } }
};

function cleanPlace(p) {
  if (!p || typeof p !== 'object') return null;
  const lat = Number(p.lat), lon = Number(p.lon);
  if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const out = { name: String(p.name || '').replace(/\s+/g, ' ').trim().slice(0, 80), lat: Math.round(lat * 10000) / 10000, lon: Math.round(lon * 10000) / 10000 };
  if (SKIES.includes(p.sky)) out.sky = p.sky;
  return out;
}
const samePlace = (a, b) => !!a && !!b && Math.abs(a.lat - b.lat) < 0.002 && Math.abs(a.lon - b.lon) < 0.002;

/* ---------- state ---------- */

const S = {
  place: null,          // the place on screen
  saved: null,          // the place this browser remembers
  viewing: false,       // true when the place came from a link and is not the saved one
  settings: { gear: 'any', sky: 'auto' },
  forecast: null, at: 0,
  status: 'idle',       // idle | loading | refreshing | ready
  error: null,          // null | 'offline' | 'service'
  setup: { open: false, query: '', results: null, error: '', busy: '' },
  why: false, openNight: null, draw: false,
  tonight: '', today: '', late: false,   // late = after midnight, during the night that began yesterday
  req: 0
};

const skyFor = (place) => (S.settings.sky === 'auto' ? (place && place.sky) || 'suburb' : S.settings.sky);
const cacheKey = (place) => place.lat + ',' + place.lon + '|' + skyFor(place) + '|' + S.settings.gear;

/** Drop nights that have already passed from a saved forecast; null if nothing is left. */
function trim(fc, now = new Date()) {
  if (!fc || !fc.location || !Array.isArray(fc.nights)) return null;
  const tz = fc.location.timezone;
  let first;
  try { first = tonightDate(now, tz); } catch { return null; }
  const nights = fc.nights.filter((n) => n && typeof n.date === 'string' && n.date >= first);
  if (!nights.length || nights[0].date !== first) return null;
  return nights.length === fc.nights.length ? fc : { ...fc, nights };
}

function setClock() {
  const tz = S.forecast && S.forecast.location && S.forecast.location.timezone;
  let iso;
  try { iso = tonightDate(new Date(), tz); } catch { iso = tonightDate(new Date()); }
  S.tonight = S.forecast && S.forecast.nights[0] ? S.forecast.nights[0].date : iso;
  const p = dateParts(S.tonight);
  S.today = p.day + ' ' + p.dd + ' ' + p.mon;
  try { S.late = local(new Date(), tz).h < 7 && S.tonight === iso; } catch { S.late = false; }
}

/* ---------- rendering ---------- */

let drawQueued = false;
function drawAll() {
  drawQueued = false;
  const fc = S.forecast, tz = fc && fc.location.timezone, south = !!fc && fc.location.lat < 0;
  for (const el of document.querySelectorAll('[data-draw]')) {
    const w = Math.round(el.clientWidth);
    if (!w) continue;
    const kind = el.dataset.draw, i = Number(el.dataset.night);
    const night = fc && i >= 0 ? fc.nights[i] : null;
    const key = kind + '|' + w + '|' + i;
    if (el.dataset.key === key) continue;
    el.dataset.key = key;
    if (kind === 'dial') el.innerHTML = dial(night, tz, { south, k: w / 360 });
    else if (kind === 'hours') el.innerHTML = night ? hourGrid(night, tz, w) : '';
    else if (kind === 'months') el.innerHTML = fc ? darkWeeks(fc.outlook, S.tonight, w) : '';
  }
}
function queueDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(drawAll);
}

function renderBar() { $('bar-right').innerHTML = view.barRight(S); }
function renderNotice() { $('notice').innerHTML = view.notice(S); }

function renderSetup(keepFocus) {
  const el = $('setup');
  const active = document.activeElement;
  const hadInput = keepFocus && active && active.id === 'q';
  const hadRadio = keepFocus && active && active.type === 'radio' ? active.name + ':' + active.value : null;
  if (S.place && S.setup.open) { el.hidden = false; el.innerHTML = view.setupPanel(S); }
  else { el.hidden = true; el.innerHTML = ''; }
  if (hadInput) focusQuery();
  if (hadRadio) {
    const [n, v] = hadRadio.split(':');
    const r = el.querySelector('input[name="' + n + '"][value="' + v + '"]');
    if (r) r.focus();
  }
}

function renderMain(keepFocus) {
  const main = $('main');
  const active = document.activeElement;
  let refocus = null;
  if (keepFocus && active && main.contains(active)) {
    if (active.id === 'q') refocus = '#q';
    else if (active.dataset && active.dataset.action) {
      refocus = '[data-action="' + active.dataset.action + '"]' + (active.dataset.index != null ? '[data-index="' + active.dataset.index + '"]' : '');
    }
  }
  setClock();
  let html, state;
  if (!S.place) { html = view.firstRun(S); state = 'first'; }
  else if (S.forecast) { html = view.answer(S); state = S.error ? 'stale' : S.status === 'refreshing' ? 'refreshing' : 'answer'; }
  else if (S.error) { html = view.failure(S); state = S.error; }
  else { html = view.loading(S); state = 'loading'; }
  main.innerHTML = html;
  document.documentElement.dataset.state = state;
  drawAll();
  if (refocus) {
    const el = main.querySelector(refocus);
    if (el) { el.focus({ preventScroll: true }); if (el.id === 'q') el.setSelectionRange(el.value.length, el.value.length); }
  }
  S.draw = false;
  setHead();
}

function render(keepFocus) {
  renderBar();
  renderNotice();
  renderSetup(keepFocus);
  renderMain(keepFocus);
}

function setState() {      // status changed but the forecast on screen did not
  renderBar();
  renderNotice();
  document.documentElement.dataset.state = !S.place ? 'first' : S.forecast ? (S.error ? 'stale' : S.status === 'refreshing' ? 'refreshing' : 'answer') : S.error ? S.error : 'loading';
}

function setHead() {
  const night = S.forecast && S.forecast.nights[0];
  const name = S.place && shortName(S.place.name);
  let title = 'Is it starry? One answer: is tonight worth setting up for astrophotography';
  let icon = 'unknown';
  if (night) {
    const v = view.VERDICT[night.verdict] || view.VERDICT.poor;
    title = v.answer + ' ' + (name ? name + ' tonight' : 'Tonight') + ' · Is it starry?';
    icon = view.VERDICT[night.verdict] ? night.verdict : 'poor';
  } else if (name) title = name + ' · Is it starry?';
  document.title = title;
  const link = $('favicon');
  const href = 'icons/' + icon + '.svg';
  if (link && link.getAttribute('href') !== href) link.setAttribute('href', href);
}

function say(msg) { const el = $('live'); if (el) el.textContent = msg; }

function focusQuery() {
  const q = $('q');
  if (q) { q.focus({ preventScroll: true }); q.setSelectionRange(q.value.length, q.value.length); }
}

/* ---------- the URL ---------- */

function readUrl() {
  const p = new URLSearchParams(location.search);
  if (p.has('lat') && p.has('lon') && p.get('lat') !== '' && p.get('lon') !== '') {
    const place = cleanPlace({ lat: p.get('lat'), lon: p.get('lon'), name: p.get('name') || '', sky: p.get('sky') });
    if (place) return { place };
  }
  const q = (p.get('q') || '').trim().slice(0, 120);
  return q ? { q } : {};
}

function writeUrl(place) {
  try {
    const url = place ? placeUrl(place, location.pathname) : location.pathname;
    if (url !== location.pathname + location.search) history.replaceState(null, '', url);
  } catch { /* file:// or sandboxed */ }
}

/* ---------- forecast ---------- */

const signature = (fc) => JSON.stringify({ ...fc, generatedAt: 0 });

async function load() {
  const place = S.place;
  if (!place) return;
  const token = ++S.req;
  const key = cacheKey(place);
  S.status = S.forecast ? 'refreshing' : 'loading';
  S.forecast ? setState() : render(true);
  if (!S.forecast) say('Reading the sky over ' + (place.name || 'your place') + '.');
  let fc = null, failed = false;
  try {
    // seeing: false = skip 7Timer, which cannot be reached from a web page
    fc = await getForecast({ lat: place.lat, lon: place.lon, sky: skyFor(place), gear: S.settings.gear, seeing: false });
    if (!fc || !fc.location || !Array.isArray(fc.nights) || !fc.nights.length) throw new Error('empty forecast');
  } catch (err) {
    failed = err && err.code === 'OFFLINE' ? 'offline' : 'service';
  }
  if (token !== S.req) return;           // the place or settings changed while this was in flight
  S.status = 'ready';
  if (failed) {
    S.error = navigator.onLine === false ? 'offline' : failed;
    if (S.forecast) setState(); else render(true);
    say(S.error === 'offline' ? 'You are offline.' : 'The weather service is not answering.');
    return;
  }
  const changed = !S.forecast || signature(S.forecast) !== signature(fc);
  const first = !S.forecast;
  S.error = null;
  S.forecast = fc;
  S.at = Date.now();
  if (!S.viewing) store.set('forecast', { key, at: S.at, forecast: fc });
  if (changed) {
    S.draw = first;
    if (S.openNight != null && S.openNight >= fc.nights.length) S.openNight = null;
    try { render(true); }
    catch (err) { S.forecast = null; S.error = 'service'; render(true); return; }
  } else {
    setState();
    document.documentElement.dataset.state = 'answer';
    tickAge();
  }
  const v = view.VERDICT[fc.nights[0].verdict] || view.VERDICT.poor;
  if (first) say(v.answer + ' ' + (fc.nights[0].summary || ''));
}

/** Show a place. `save` remembers it on this device. */
function show(place, save) {
  S.place = place;
  if (save) { S.saved = place; store.set('place', place); }
  S.viewing = !samePlace(S.saved, place);
  if (!S.viewing) S.place = S.saved;
  S.forecast = null; S.at = 0; S.error = null; S.why = false; S.openNight = null;
  S.setup = { open: false, query: '', results: null, error: '', busy: '' };
  if (!S.viewing) {
    const c = store.get('forecast');
    const fc = c && c.key === cacheKey(S.place) ? trim(c.forecast) : null;
    if (fc) { S.forecast = fc; S.at = c.at || 0; }
  }
  S.draw = !!S.forecast;
  writeUrl(S.place);
  try { render(false); }
  catch (err) {                            // a saved forecast this version cannot draw: drop it and fetch a fresh one
    if (!S.forecast) throw err;
    S.forecast = null; S.at = 0; store.del('forecast');
    render(false);
  }
  if (!S.forecast || Date.now() - S.at > FRESH_MS) load();
  else S.status = 'ready';
}

/* ---------- finding a place ---------- */

async function search(query) {
  const q = String(query || '').trim().slice(0, 120);
  const st = S.setup;
  st.query = q;
  if (!q) { st.error = 'Type an address, a postcode or a place name.'; st.results = null; rerenderWhere(); focusQuery(); return; }
  if (st.busy) return;
  st.busy = 'search'; st.error = ''; st.results = null;
  rerenderWhere();
  let results = [];
  try { results = (await geocode(q, searchOptions())).map(cleanPlaceWithCountry).filter(Boolean); } catch { results = []; }
  st.busy = '';
  if (!results.length) {
    st.error = navigator.onLine === false
      ? 'You are offline, so the place can’t be looked up.'
      : 'Couldn’t find “' + q + '”. Try a postcode or the nearest town.';
    rerenderWhere(); focusQuery(); say(st.error);
    return;
  }
  if (results.length === 1) { show(results[0], true); return; }
  st.results = results;
  rerenderWhere();
  say(results.length + ' places match. Choose one.');
  const firstRow = document.querySelector('.row-place');
  if (firstRow) firstRow.focus({ preventScroll: true });
}

/** Places in the visitor's own country come first: the browser's region (en-GB -> gb) is passed as a hint. */
function searchOptions() {
  const lang = typeof navigator !== 'undefined' && typeof navigator.language === 'string' ? navigator.language : '';
  return /^[a-z]{2,3}[-_][A-Za-z]{2}$/.test(lang) ? { countryHint: lang, fetch: placeFetch } : { fetch: placeFetch };
}

/* OpenStreetMap's search only allows a web page to read its answer when the request says which
   page it came from, but its cache hands the same stored answer to everyone asking the same
   question in the same language. So if a program that is not a web page has just asked for
   "Paris", a browser can be handed that copy and be refused it. Asking with a slightly
   different (still English) language header gets a copy made for browsers, and one retry
   covers the rare case where that copy is unreadable too. */
const OSM_LANG = ['en,en;q=0.9', 'en,en;q=0.8'];
async function placeFetch(url, init = {}) {
  if (!/^https:\/\/nominatim\.openstreetmap\.org\//.test(String(url))) return fetch(url, init);
  const ask = (lang) => fetch(url, { ...init, headers: { ...(init.headers || {}), 'Accept-Language': lang } });
  try { return await ask(OSM_LANG[0]); }
  catch (err) {
    if (init.signal && init.signal.aborted) throw err;
    return ask(OSM_LANG[1]);
  }
}

function cleanPlaceWithCountry(r) {
  const p = cleanPlace(r);
  if (!p) return null;
  if (!p.name) p.name = 'Unnamed place';
  if (r && r.country) p.country = String(r.country).slice(0, 60);
  return p;
}

function rerenderWhere() {
  if (S.place) renderSetup(true); else renderMain(true);
}

async function nameFor(lat, lon) {
  try {
    const url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=14&lat=' + encodeURIComponent(lat) + '&lon=' + encodeURIComponent(lon);
    const res = await placeFetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return {};
    const r = await res.json();
    const a = (r && r.address) || {};
    const name = a.suburb || a.neighbourhood || a.village || a.town || a.city || a.municipality || a.county || '';
    const sky = typeof geo.guessSkyFromNominatim === 'function' ? geo.guessSkyFromNominatim(r) : undefined;
    return { name: String(name), sky };
  } catch { return {}; }
}

function locate() {
  const st = S.setup;
  if (st.busy) return;
  if (!('geolocation' in navigator)) { st.error = 'This browser can’t share a location. Type a place instead.'; rerenderWhere(); return; }
  st.busy = 'locate'; st.error = ''; st.results = null;
  rerenderWhere();
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const lat = Math.round(pos.coords.latitude * 1000) / 1000, lon = Math.round(pos.coords.longitude * 1000) / 1000;
    const found = await nameFor(lat, lon);
    st.busy = '';
    const place = cleanPlace({ lat, lon, name: found.name || 'My location', sky: found.sky });
    if (place) show(place, true);
    else { st.error = 'That location didn’t make sense. Type a place instead.'; rerenderWhere(); }
  }, (err) => {
    st.busy = '';
    st.error = err && err.code === 1
      ? 'Location is switched off for this site. Type a place instead, or allow it in your browser’s settings.'
      : 'Couldn’t get a fix on your location. Type a place instead.';
    rerenderWhere(); say(st.error); focusQuery();
  }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 600000 });
}

/* ---------- calendar file ---------- */

function downloadIcs(index) {
  const fc = S.forecast, night = fc && fc.nights[index];
  const ev = night && eventFor(night, S.place, fc);
  if (!ev) return;
  const blob = new Blob([buildIcs(ev)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = icsName(ev); a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  say('Calendar file downloaded.');
}

/* ---------- actions ---------- */

const actions = {
  'toggle-setup'() {
    S.setup.open = !S.setup.open;
    if (!S.setup.open) S.setup = { open: false, query: '', results: null, error: '', busy: '' };
    renderBar(); renderSetup(false);
    if (S.setup.open) focusQuery();
    else { const b = document.querySelector('.place'); if (b) b.focus(); }
  },
  'open-setup'(el) {
    if (!S.setup.open) { S.setup.open = true; renderBar(); renderSetup(false); }
    $('setup').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const r = document.querySelector('#setup input[name="' + (el && el.dataset.focus === 'sky' ? 'sky' : 'gear') + '"]:checked');
    if (r) r.focus({ preventScroll: true });
  },
  'toggle-why'() { S.why = !S.why; renderMain(true); },
  'toggle-night'(el) {
    const i = Number(el.dataset.index);
    S.openNight = S.openNight === i ? null : i;
    renderMain(false);
    const btn = document.querySelector('.row[data-action="toggle-night"][data-index="' + i + '"]');
    if (btn) btn.focus({ preventScroll: true });
    if (S.openNight != null) {
      const panel = $('night-' + i);
      if (panel && panel.getBoundingClientRect().bottom > innerHeight) {
        (matchMedia('(min-width: 1000px)').matches ? panel : btn).scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    }
  },
  'pick-place'(el) { const r = S.setup.results && S.setup.results[Number(el.dataset.index)]; if (r) show(r, true); },
  locate,
  retry() { S.error = null; load(); },
  ics(el) { downloadIcs(Number(el.dataset.index)); },
  'keep-place'() {
    if (!S.place) return;
    S.saved = S.place; S.viewing = false;
    store.set('place', S.place);
    if (S.forecast) store.set('forecast', { key: cacheKey(S.place), at: S.at, forecast: S.forecast });
    renderNotice();
    say((S.place.name || 'This place') + ' is now your place.');
  },
  'back-home'() { if (S.saved) show(S.saved, false); }
};

document.addEventListener('click', (e) => {
  const el = e.target.closest ? e.target.closest('[data-action]') : null;
  if (!el || el.tagName === 'FORM') return;
  if (el.getAttribute('aria-disabled') === 'true') { e.preventDefault(); return; }
  const fn = actions[el.dataset.action];
  if (fn) { if (el.tagName !== 'A') e.preventDefault(); fn(el); }
});

document.addEventListener('submit', (e) => {
  if (!e.target.matches('form.where')) return;
  e.preventDefault();
  search(e.target.elements.q ? e.target.elements.q.value : '');
});

document.addEventListener('input', (e) => { if (e.target.id === 'q') S.setup.query = e.target.value; });

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.type !== 'radio') return;
  if (t.name === 'gear' && GEARS.includes(t.value)) S.settings.gear = t.value;
  else if (t.name === 'sky' && (t.value === 'auto' || SKIES.includes(t.value))) S.settings.sky = t.value;
  else return;
  store.set('settings', S.settings);
  S.error = null;
  load();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.place && S.setup.open) actions['toggle-setup']();
});

let resizeW = innerWidth;
addEventListener('resize', () => { if (innerWidth !== resizeW) { resizeW = innerWidth; queueDraw(); } });
addEventListener('online', () => { if (S.place && S.error) { S.error = null; load(); } });
/* keep "Updated … ago" honest while the page stays open, and notice when tonight has changed */
function tickAge() {
  const up = $('updated');
  if (up && S.forecast) up.textContent = 'Updated ' + view.age(S.at || S.forecast.generatedAt);
}
function checkFresh(returning) {
  if (!S.place || !S.forecast || S.status === 'loading' || S.status === 'refreshing') return;
  let tonight = null;
  try { tonight = tonightDate(new Date(), S.forecast.location.timezone); } catch { /* unknown timezone: leave it */ }
  if (tonight && S.forecast.nights[0].date !== tonight) {       // the night on screen has passed
    S.forecast = trim(S.forecast);
    S.why = false; S.openNight = null;
    if (!S.forecast) S.at = 0;
    render(false);
    S.error = null;
    load();
  } else if (returning && Date.now() - S.at > STALE_MS) load();
}
setInterval(() => { tickAge(); if (document.visibilityState === 'visible') checkFresh(false); }, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { tickAge(); checkFresh(true); } });
addEventListener('pageshow', (e) => { if (e.persisted) { tickAge(); checkFresh(true); } });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueDraw);

/* ---------- start ---------- */

async function boot() {
  const settings = store.get('settings');
  if (settings && GEARS.includes(settings.gear)) S.settings.gear = settings.gear;
  if (settings && (settings.sky === 'auto' || SKIES.includes(settings.sky))) S.settings.sky = settings.sky;
  S.saved = cleanPlace(store.get('place'));

  const url = readUrl();
  if (url.place) { show(url.place, false); return; }
  if (url.q) {
    S.place = { name: url.q, lat: 0, lon: 0 };       // only to name the place while it is looked up
    S.viewing = false; S.status = 'loading';
    renderBar(); renderMain(false);
    let results = [];
    try { results = (await geocode(url.q, searchOptions())).map(cleanPlaceWithCountry).filter(Boolean); } catch { results = []; }
    if (results.length) { const keepQ = location.search; show(results[0], false); try { history.replaceState(null, '', location.pathname + keepQ); } catch { /* ignore */ } return; }
    S.place = null; S.status = 'idle';
    S.setup.query = url.q;
    S.setup.error = navigator.onLine === false ? 'You are offline, so the place can’t be looked up.' : 'Couldn’t find “' + url.q + '”. Try a postcode or the nearest town.';
    if (S.saved) { const err = S.setup.error; show(S.saved, false); S.setup = { open: true, query: url.q, results: null, error: err, busy: '' }; renderBar(); renderSetup(false); return; }
    render(false);
    return;
  }
  if (S.saved) { show(S.saved, false); return; }
  render(false);
}

boot();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is a bonus */ }); });
}
