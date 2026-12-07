/* Is it starry? — small shared helpers. No DOM, no network. */

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape any string before it goes into HTML. Everything from an API or the URL passes through here. */
export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const f = (n) => (Math.round(n * 100) / 100).toString();
export const pad2 = (n) => (n < 10 ? '0' : '') + n;
export const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);

const fmtCache = new Map();
function partsFmt(tz) {
  const key = tz || 'local';
  let fmt = fmtCache.get(key);
  if (!fmt) {
    const base = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
    try {
      fmt = new Intl.DateTimeFormat('en-GB', { ...base, timeZone: tz || undefined });
    } catch {
      fmt = new Intl.DateTimeFormat('en-GB', base);
    }
    fmtCache.set(key, fmt);
  }
  return fmt;
}

/** Wall-clock parts of an instant in the place's timezone. */
export function local(iso, tz) {
  const out = { y: 0, mo: 0, d: 0, h: 0, m: 0 };
  for (const p of partsFmt(tz).formatToParts(new Date(iso))) {
    if (p.type === 'year') out.y = +p.value;
    else if (p.type === 'month') out.mo = +p.value;
    else if (p.type === 'day') out.d = +p.value;
    else if (p.type === 'hour') out.h = +p.value % 24;
    else if (p.type === 'minute') out.m = +p.value;
  }
  return out;
}
export const hm = local;

/** 24-hour time in the place's timezone, e.g. 18:15. */
export function time(iso, tz) {
  if (!iso) return '––:––';
  const t = local(iso, tz);
  return pad2(t.h) + ':' + pad2(t.m);
}

export function span(a, b) {
  const mins = Math.round((new Date(b) - new Date(a)) / 60000);
  const h = Math.floor(mins / 60), m = mins % 60;
  return h + 'h' + (m ? ' ' + pad2(m) + 'm' : '');
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 'YYYY-MM-DD' (+ days) -> names, with no timezone drift. */
export function dateParts(d, addDays) {
  const p = String(d).split('-');
  const dt = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + (addDays || 0)));
  return {
    day: DAYS[dt.getUTCDay()], dayLong: DAYS_LONG[dt.getUTCDay()], dd: pad2(dt.getUTCDate()), d: dt.getUTCDate(),
    mon: MONTHS[dt.getUTCMonth()], monLong: MONTHS_LONG[dt.getUTCMonth()], m: dt.getUTCMonth(), y: dt.getUTCFullYear(),
    iso: dt.toISOString().slice(0, 10)
  };
}
export const addDays = (d, n) => dateParts(d, n).iso;
export const dayShort = (d) => { const p = dateParts(d); return p.day + ' ' + p.dd; };
export const dayLong = (d) => { const p = dateParts(d); return p.day + ' ' + p.dd + ' ' + p.mon; };
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

/** The local date of "tonight" at a place: before 7am it is still last night. Mirrors the engine. */
export function tonightDate(now, tz) {
  const p = local(now, tz);
  const today = p.y + '-' + pad2(p.mo) + '-' + pad2(p.d);
  return p.h < 7 ? addDays(today, -1) : today;
}

/** Accepts 0 to 1 or 0 to 100. */
export function pct(v) {
  if (typeof v !== 'number' || !isFinite(v)) return null;
  return Math.round(v <= 1 ? v * 100 : v);
}

export function coords(loc) {
  if (!loc || typeof loc.lat !== 'number' || typeof loc.lon !== 'number') return '';
  return Math.abs(loc.lat).toFixed(2) + '°' + (loc.lat >= 0 ? 'N' : 'S') + ' ' +
         Math.abs(loc.lon).toFixed(2) + '°' + (loc.lon >= 0 ? 'E' : 'W');
}

export const isGo = (n) => !!n && (n.verdict === 'perfect' || n.verdict === 'nearly');
export const unsure = (n) => !!n && (n.confidence === 'low' || n.verdict === 'promising');

/**
 * Which hours of a night have the sky hidden by fog or rain. The engine marks them
 * (`hourly[].obscured`); cloud alone does not show them, so without this a foggy hour under
 * no cloud would be drawn as clear sky. Forecasts saved before the engine had the flag fall
 * back to the night's own "Fog" or "Rain" wording, applied to every hour.
 * Returns a function (hour) => boolean.
 */
export function obscuredHours(n) {
  const h = (n && n.hourly) || [];
  if (h.some((x) => x && typeof x.obscured === 'boolean')) return (x) => x.obscured === true;
  const words = [n && n.headline].concat((n && n.blockers) || []).map((w) => String(w || ''));
  const all = words.some((w) => /\bfog|\brain likely/i.test(w));
  return () => all;
}
export const anyObscured = (n) => { const is = obscuredHours(n); return ((n && n.hourly) || []).some((x) => is(x)); };

/** A place name short enough for the top bar and the tab: "Richmond" from "Richmond, North Yorkshire, United Kingdom". */
export function shortName(name) {
  const first = String(name || '').split(',')[0].trim();
  return first || String(name || '').trim();
}

/** True when the Sun never sets on this night (polar day): there is no night to draw. */
export function noNight(n) {
  const h = n && n.hourly;
  if (!h || !h.length) return false;
  return h.every((x) => num(x.sunAlt, -30) > -0.9);
}
