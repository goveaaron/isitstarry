/* Is it starry? — "Add to calendar" for a good night.
   Builds an RFC 5545 .ics file in the browser and a Google Calendar link.
   Times are written in UTC (…Z), which every calendar converts to the reader's
   own timezone, so no VTIMEZONE block is needed and nothing can drift. */

import { time, pct, isGo } from './util.js';

const GOOD_FOR = { 'deep-sky': 'deep-sky targets (nebulae and galaxies)', moon: 'the Moon', planets: 'planets', 'wide-field': 'wide-field nightscapes', 'star-trails': 'star trails' };

function moonText(m, tz) {
  if (!m || typeof m !== 'object') return null;
  const parts = [];
  const phase = typeof m.phaseName === 'string' && m.phaseName.trim() ? m.phaseName.trim() : null;
  const lit = pct(m.illumination);
  if (phase && lit !== null) parts.push(phase + ' (' + lit + '% lit)');
  else if (phase) parts.push(phase);
  else if (lit !== null) parts.push(lit + '% lit');
  const ok = (iso) => (iso && !isNaN(+new Date(iso)) ? time(iso, tz) : null);
  const set = ok(m.set), rise = ok(m.rise);
  if (m.upInWindow === false) parts.push(rise ? 'below horizon during window (rises at ' + rise + ')' : 'below horizon during window');
  else if (m.upInWindow === true) { parts.push('moonlit during window'); if (set) parts.push('sets at ' + set); else if (rise) parts.push('rises at ' + rise); }
  else if (set) parts.push('sets at ' + set);
  else if (rise) parts.push('rises at ' + rise);
  return parts.length ? parts.join(', ') : null;
}
const SITE = 'https://isitstarry.com/';

const z2 = (n) => String(n).padStart(2, '0');
/** 20261209T181500Z */
export function utcStamp(d) {
  const t = new Date(d);
  return t.getUTCFullYear() + z2(t.getUTCMonth() + 1) + z2(t.getUTCDate()) + 'T' + z2(t.getUTCHours()) + z2(t.getUTCMinutes()) + z2(t.getUTCSeconds()) + 'Z';
}

export function placeUrl(place, base = SITE) {
  if (!place) return base;
  const p = new URLSearchParams();
  p.set('lat', String(place.lat));
  p.set('lon', String(place.lon));
  if (place.name) p.set('name', place.name);
  if (place.sky) p.set('sky', place.sky);
  return base + '?' + p.toString();
}

/** The calendar event for a night, or null when the night is not good enough or has no window. */
export function eventFor(night, place, forecast) {
  if (!isGo(night) || !night.window || !night.window.start || !night.window.end) return null;
  const start = new Date(night.window.start), end = new Date(night.window.end);
  if (!(end > start)) return null;
  const tz = forecast && forecast.location && forecast.location.timezone;
  const lat = forecast && forecast.location ? forecast.location.lat : place && place.lat;
  const lon = forecast && forecast.location ? forecast.location.lon : place && place.lon;
  const name = (place && place.name) || '';
  const url = placeUrl(place);

  // Same layout as the extension's calendar events (extension/calendar/calendar.js), so the
  // same night reads the same whichever way it reached the calendar. Only the last line differs:
  // the extension keeps its events up to date, a downloaded file cannot.
  const lines = [];
  if (typeof night.summary === 'string' && night.summary.trim()) lines.push(night.summary.trim(), '');
  if (name) lines.push('Place: ' + name);
  const gf = (night.goodFor || []).filter((k) => typeof k === 'string' && k.trim()).map((k) => GOOD_FOR[k] || k.replace(/-/g, ' '));
  if (gf.length) lines.push('Good for: ' + gf.join(', '));
  const moon = moonText(night.factors && night.factors.moon, tz);
  if (moon) lines.push('Moon: ' + moon);
  const cold = night.factors && night.factors.temp && typeof night.factors.temp.min === 'number' && isFinite(night.factors.temp.min) ? night.factors.temp.min : null;
  if (cold != null) lines.push('Coldest temperature: ' + Math.round(cold) + '°C');
  const blockers = (night.blockers || []).filter((b) => typeof b === 'string' && b.trim()).map((b) => b.trim());
  if (blockers.length) lines.push('Watch out for: ' + blockers.join('; '));
  lines.push('', 'Added from Is it starry? Forecasts change, so check again before you set up: ' + url);

  return {
    title: night.verdict === 'perfect' ? 'Clear skies tonight: perfect for astrophotography' : 'Nearly perfect night for astrophotography',
    start, end,
    description: lines.join('\n').trim(),
    location: name,
    geo: typeof lat === 'number' && typeof lon === 'number' ? { lat, lon } : null,
    url,
    uid: 'night-' + night.date + '-' + String(lat).replace(/[^0-9.-]/g, '') + '_' + String(lon).replace(/[^0-9.-]/g, '') + '@isitstarry.com',
    date: night.date
  };
}

/* ---------- .ics ---------- */

// RFC 5545 3.3.11: escape backslash, semicolon, comma; newlines become \n.
const icsText = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');

// RFC 5545 3.1: lines are at most 75 octets; longer lines continue on the next line after one space.
function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '', bytes = 0, limit = 75;
  for (const ch of line) {            // by code point, so a character is never cut in half
    const n = enc.encode(ch).length;
    if (bytes + n > limit) { out.push(cur); cur = ' '; bytes = 1; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

export function buildIcs(ev, now = new Date()) {
  const L = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Is it starry?//isitstarry.com//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + icsText(ev.uid),
    'DTSTAMP:' + utcStamp(now),
    'DTSTART:' + utcStamp(ev.start),
    'DTEND:' + utcStamp(ev.end),
    'SUMMARY:' + icsText(ev.title),
    'DESCRIPTION:' + icsText(ev.description)
  ];
  if (ev.location) L.push('LOCATION:' + icsText(ev.location));
  if (ev.geo) L.push('GEO:' + ev.geo.lat.toFixed(6) + ';' + ev.geo.lon.toFixed(6));
  if (ev.url) L.push('URL:' + ev.url);
  L.push('TRANSP:TRANSPARENT', 'END:VEVENT', 'END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}

export const icsName = (ev) => 'is-it-starry-' + ev.date + '.ics';

/* ---------- Google Calendar ---------- */

export function googleUrl(ev) {
  const p = new URLSearchParams();
  p.set('action', 'TEMPLATE');
  p.set('text', ev.title);
  p.set('dates', utcStamp(ev.start) + '/' + utcStamp(ev.end));
  p.set('details', ev.description);
  if (ev.location) p.set('location', ev.location);
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}
