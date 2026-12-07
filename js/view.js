/* Is it starry? — the page's markup, built as strings from a Forecast (SPEC.md section 1).
   Every value that comes from an API, storage or the URL goes through esc().
   Drawings are left as empty <figure data-draw> slots; app.js fills them at the
   measured width so they stay crisp at any size. */

import { esc, f, num, time, span, dateParts, addDays, dayShort, dayLong, daysBetween, pct, coords, isGo, unsure, noNight, anyObscured, shortName } from './util.js';
import { mark, box, BOX_ON, BOX_HERE, strip, ghostStrip, mini, pips } from './draw.js';
import { eventFor, googleUrl } from './calendar.js';

export const VERDICT = {
  perfect:   { answer: 'Yes.',    label: 'Perfect night' },
  nearly:    { answer: 'Mostly.', label: 'Nearly perfect' },
  promising: { answer: 'Maybe.',  label: 'Promising' },
  poor:      { answer: 'No.',     label: 'Stay in' }
};
const TARGETS = [['deep-sky', 'Deep sky'], ['wide-field', 'Wide field'], ['star-trails', 'Star trails'], ['moon', 'The Moon'], ['planets', 'Planets']];
const TARGET_NAME = Object.fromEntries(TARGETS);

export const GEAR = [
  ['any', 'Any / not sure', ''],
  ['phone', 'Phone', 'Wide shots'],
  ['camera', 'Camera', 'On a tripod'],
  ['smart-telescope', 'Smart telescope', 'Seestar, Dwarf'],
  ['telescope', 'Telescope', 'Wind matters more']
];
export const SKY = [
  ['auto', 'Auto', 'Guessed from the place'],
  ['city', 'City', 'Brightest stars only'],
  ['suburb', 'Suburb', 'Main constellations'],
  ['rural', 'Rural', 'Faint Milky Way'],
  ['dark', 'Dark sky', 'Clear Milky Way']
];
const label = (list, id) => (list.find((x) => x[0] === id) || list[0])[1];

/** How long ago, in the extension's words: just now, 12 min ago, 3 h ago, 2 d ago. */
export function age(at, now = Date.now()) {
  const mins = Math.max(0, Math.floor((now - +new Date(at)) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + ' min ago';
  const hours = Math.floor(mins / 60);
  if (hours < 48) return hours + ' h ago';
  return Math.floor(hours / 24) + ' d ago';
}

const verdictOf = (n) => VERDICT[n && n.verdict] || VERDICT.poor;
const vClass = (n) => 'v-' + (VERDICT[n.verdict] ? n.verdict : 'poor') + (unsure(n) ? ' is-unsure' : '');

/* ---------- top bar ---------- */

export function barRight(S) {
  if (!S.place) return '<span class="quiet">No place set</span>';
  const busy = S.status === 'refreshing' ? 'Updating' : S.status === 'loading' ? 'Looking' : '';
  return '<span class="bar-status" id="bar-status">' + busy + '</span>' +
    '<button class="place" data-action="toggle-setup" aria-expanded="' + (S.setup.open ? 'true' : 'false') + '" aria-controls="setup" title="Change place, gear or sky">' +
    '<b>' + esc(shortName(S.place.name) || 'My place') + '</b><span class="place-co">' + coords(S.place) + '</span>' +
    '<span class="place-eq" aria-hidden="true">[' + (S.setup.open ? '×' : '=') + ']</span>' +
    '<span class="sr-only">' + (S.setup.open ? 'Close settings' : 'Change place, gear or sky') + '</span></button>';
}

/* ---------- notices: a shared link, or a problem while a saved forecast is on screen ---------- */

export function notice(S) {
  const rows = [];
  if (S.place && S.viewing) {
    rows.push('<p class="note-row"><span><span aria-hidden="true">[↗]</span> Shared link <i>·</i> not saved on this device</span><span class="note-acts">' +
      '<button class="link" data-action="keep-place">[+] ' + (S.saved ? 'Make this my place' : 'Remember this place') + '</button>' +
      (S.saved ? '<button class="link" data-action="back-home">[←] Back to ' + esc(shortName(S.saved.name) || 'my place') + '</button>' : '') +
      '</span></p>');
  }
  if (S.error && S.forecast) {
    const tz = S.forecast.location.timezone;
    const what = S.error === 'offline' ? 'Offline' : 'Weather service not answering';
    rows.push('<p class="note-row" data-problem="' + S.error + '"><span><span aria-hidden="true">[!]</span> ' + what + ' <i>·</i> showing the forecast from ' +
      esc(stampAge(S.at, tz)) + '</span><span class="note-acts"><button class="link" data-action="retry">[↵] Try again</button></span></p>');
  }
  return rows.join('');
}

function stampAge(at, tz) {
  if (!at) return 'earlier';
  const d = dateParts(new Date(at).toISOString().slice(0, 10));
  const sameDay = new Date(at).toDateString() === new Date().toDateString();
  return time(new Date(at).toISOString(), tz) + (sameDay ? '' : ' on ' + d.day + ' ' + d.dd + ' ' + d.mon);
}

/* ---------- where are you? ---------- */

function whereForm(S, big) {
  const st = S.setup;
  let o = '<form class="where" data-action="submit-place" autocomplete="off" novalidate>' +
    '<label class="lbl" for="q">Where are you?</label>' +
    '<div class="field"><span aria-hidden="true">&gt;</span><input id="q" name="q" type="text" value="' + esc(st.query || '') +
    '" placeholder="Address, postcode or place" spellcheck="false" autocapitalize="words" enterkeyhint="go" maxlength="120"' +
    (st.error ? ' aria-invalid="true" aria-describedby="where-error"' : '') + '></div>' +
    '<div class="where-acts">' +
    '<button class="go" type="submit"' + (st.busy ? ' aria-disabled="true"' : '') + '>' + (st.busy === 'search' ? 'Looking…' : '[↵] Check my sky') + '</button>' +
    '<button class="go go-quiet" type="button" data-action="locate"' + (st.busy ? ' aria-disabled="true"' : '') + '>' +
    (st.busy === 'locate' ? 'Finding you…' : box(BOX_HERE) + ' Use my location') + '</button>' +
    '</div></form>';
  if (st.error) o += '<p class="error" id="where-error" role="alert"><span aria-hidden="true">[×]</span> ' + esc(st.error) + '</p>';
  if (st.results && st.results.length) {
    o += '<h3 class="rule" id="which"><span>Which one?</span><span>' + st.results.length + '</span></h3><ol class="rows places" aria-labelledby="which">' +
      st.results.map((r, i) =>
        '<li><button class="row row-place" data-action="pick-place" data-index="' + i + '">' + box('') +
        '<span class="r-place">' + esc(r.name) + '</span>' +
        // the engine's names already end with the country; only add it when a name does not
        '<span class="r-note">' + (r.country && !String(r.name).includes(r.country) ? esc(r.country) : '') + '</span></button></li>').join('') + '</ol>';
  } else if (big) {
    o += '<p class="note">Your place is kept in this browser and only used to fetch the weather. No account, no cookies.</p>';
  }
  return o;
}

/** First visit: the question, one field, and an empty sky. */
export function firstRun(S) {
  return '<section class="sheet sheet-hero sheet-first" aria-labelledby="ask">' +
    '<p class="meta"><span>Tonight <i>·</i> ' + esc(S.today || '') + '</span><span class="status">' + box('') + ' Not asked yet</span></p>' +
    '<h2 class="answer ask" id="ask">Is it starry?</h2>' +
    '<p class="summary">One answer each evening: is tonight worth setting up for?</p>' +
    '<div class="ask-form">' + whereForm(S, true) + '</div>' +
    '<figure class="dial dial-ghost" data-draw="dial" data-night="-1"></figure>' +
    '<p class="base"><span>Sunset ––:––</span><b>No sky yet</b><span>Sunrise ––:––</span></p>' +
    '</section>';
}

function options(name, list, current, autoNote) {
  return list.map((x) =>
    '<label class="opt"><input type="radio" name="' + name + '" value="' + x[0] + '"' + (x[0] === current ? ' checked' : '') + '>' +
    box(BOX_ON) + '<span class="opt-name">' + x[1] + '</span><em>' + esc(x[0] === 'auto' && autoNote ? autoNote : x[2]) + '</em></label>').join('');
}

/** Place, gear and sky, tucked behind the place name in the top bar. */
export function setupPanel(S) {
  const guess = S.place && S.place.sky ? 'Guessed: ' + label(SKY, S.place.sky) : 'Guessed from the place';
  return '<div class="setup-in">' +
    '<div class="set set-place"><h2 class="rule"><span>Place</span><span>' + coords(S.place) + '</span></h2>' +
    '<p class="set-full">' + esc((S.place && S.place.name) || 'My place') + '</p>' + whereForm(S, false) + '</div>' +
    '<fieldset class="set"><legend class="rule"><span>Your gear</span><span>Used for targets</span></legend><div class="opts">' + options('gear', GEAR, S.settings.gear) + '</div></fieldset>' +
    '<fieldset class="set"><legend class="rule"><span>Sky darkness</span><span>' + (S.settings.sky === 'auto' ? 'Auto: ' + label(SKY, (S.place && S.place.sky) || 'suburb') : 'Override') + '</span></legend><div class="opts">' + options('sky', SKY, S.settings.sky, guess) + '</div></fieldset>' +
    '<p class="setup-foot"><span>Kept in this browser only</span><button class="link" data-action="toggle-setup">[×] Close</button></p>' +
    '</div>';
}

/* ---------- one night ---------- */

function whenBlock(night, tz) {
  if (!night.window || noNight(night)) return '';
  return '<div class="when"><span class="lbl">' + (unsure(night) ? 'Likely window' : 'Best window') + '</span>' +
    '<span class="times"><span class="time">' + time(night.window.start, tz) + '</span>' +
    '<span class="time"><i aria-hidden="true">→</i><span class="sr-only"> to </span>' + time(night.window.end, tz) + '</span></span>' +
    '<span class="len">' + span(night.window.start, night.window.end) + '</span></div>';
}

function goodFor(night) {
  const g = (night.goodFor || []).slice(0, 2).map((k, i) => (i === 0 ? '<b>' : '<span>') + esc(TARGET_NAME[k] || k) + (i === 0 ? '</b>' : '</span>'));
  return g.length ? '<span class="lbl">Good for</span> ' + g.join('<i>,</i> ') : '';
}

function nextGood(nights, from) {
  for (let i = from + 1; i < nights.length; i++) if (isGo(nights[i])) return { n: nights[i], sure: true };
  for (let i = from + 1; i < nights.length; i++) if (nights[i].verdict === 'promising') return { n: nights[i], sure: false };
  return null;
}

function baseLine(night, tz) {
  const h = night.hourly || [];
  if (h.length < 2) return '<p class="base"><span>Sunset ––:––</span><b>No sky yet</b><span>Sunrise ––:––</span></p>';
  const il = pct(night.factors && night.factors.moon && night.factors.moon.illumination);
  const sun = sunTimes(night);
  if (noNight(night)) return '<p class="base"><span>' + time(h[0].time, tz) + '</span><b>Sun up all night</b><span>' + time(h[h.length - 1].time, tz) + '</span></p>';
  const already = num(h[0].sunAlt, 0) < -6 && num(h[h.length - 1].sunAlt, 0) < -6;   // polar night: no dusk or dawn to name
  // real sunset and sunrise when they can be worked out; otherwise just the hours the drawing spans
  return '<p class="base"><span>' + (sun.set && !already ? 'Sunset ' + time(sun.set, tz) : time(h[0].time, tz)) + '</span>' +
    (il !== null ? '<b>Moon ' + il + '%</b>' : '<b></b>') +
    '<span>' + (sun.rise && !already ? 'Sunrise ' + time(sun.rise, tz) : time(h[h.length - 1].time, tz)) + '</span></p>';
}

/**
 * Sunset and sunrise for a night, as instants. Uses the engine's own times when a forecast
 * carries them; otherwise finds where the Sun's height crosses the horizon between two hourly
 * readings (good to a couple of minutes). Null when the Sun does not cross it.
 */
const HORIZON = -0.833;
export function sunTimes(night) {
  const pick = (...c) => c.find((v) => typeof v === 'string' && !isNaN(+new Date(v))) || null;
  const d = (night.factors && night.factors.darkness) || {};
  let set = pick(night.sunset, d.sunset), rise = pick(night.sunrise, d.sunrise);
  const h = night.hourly || [];
  const cross = (a, b) => {
    const x = num(a.sunAlt, NaN), y = num(b.sunAlt, NaN);
    if (isNaN(x) || isNaN(y) || x === y) return null;
    const k = (HORIZON - x) / (y - x);
    return k < 0 || k > 1 ? null : new Date(+new Date(a.time) + k * (+new Date(b.time) - +new Date(a.time))).toISOString();
  };
  for (let i = 0; i < h.length - 1 && !set; i++) if (num(h[i].sunAlt, -9) > HORIZON && num(h[i + 1].sunAlt, 9) <= HORIZON) set = cross(h[i], h[i + 1]);
  for (let i = h.length - 2; i >= 0 && !rise; i--) if (num(h[i].sunAlt, 9) <= HORIZON && num(h[i + 1].sunAlt, -9) > HORIZON) rise = cross(h[i], h[i + 1]);
  return { set, rise };
}

/** "Tonight", "Tomorrow"... After midnight the night in progress is still tonight, so the next one is this evening. */
function whenLabel(off, late, date) {
  if (off <= 0) return 'Tonight';
  if (late) return off === 1 ? 'This evening' : off === 2 ? 'Tomorrow evening' : dateParts(date).dayLong;
  return off === 1 ? 'Tomorrow' : 'In ' + off + ' nights';
}

function calendarActs(fc, night, index, place) {
  const ev = eventFor(night, place, fc);
  if (!ev) return '';
  return '<div class="acts"><span class="lbl">Add to calendar</span>' +
    '<button class="act" data-action="ics" data-index="' + index + '">[↓] Calendar file</button>' +
    '<a class="act" href="' + esc(googleUrl(ev)) + '" target="_blank" rel="noopener noreferrer" data-cal="google">[↗] Google Calendar</a></div>';
}

/**
 * A night as a sheet: answer, window, sentence, dial.
 * o = { hero, open, place, tonight, why }
 */
function sheet(fc, night, index, o) {
  const tz = fc.location.timezone, v = verdictOf(night);
  const off = daysBetween(o.tonight, night.date);
  const when = whenLabel(off, o.late, night.date);
  const H = o.hero ? 'h2' : 'h3';
  let s = '<article class="sheet ' + (o.hero ? 'sheet-hero' : 'sheet-sub') + ' ' + vClass(night) + '" aria-labelledby="ans-' + index + '">';
  s += '<p class="meta"><span>' + when + ' <i>·</i> ' + dayLong(night.date) + '</span><span class="status">' + mark(night.verdict) + ' ' + v.label + '</span></p>';
  s += '<' + H + ' class="answer' + (o.hero ? '' : ' answer-sm') + '" id="ans-' + index + '">' + v.answer + '</' + H + '>';
  s += whenBlock(night, tz);
  if (unsure(night) && !night.noData) {      // a night with no forecast at all is not "too early to call": there is nothing to firm up yet
    const firm = dateParts(o.tonight, Math.max(1, off - 3));
    s += '<p class="early"><span>Too early to call <i>·</i> firms up ' + firm.day + ' ' + firm.dd + '</span></p>';
  }
  s += '<p class="summary">' + esc(night.summary || night.headline || '') + '</p>';
  s += '<figure class="dial' + (o.draw ? ' is-drawing' : '') + '" data-draw="dial" data-night="' + index + '"></figure>';
  s += baseLine(night, tz);

  let line = '';
  if (isGo(night) || night.verdict === 'promising') line = goodFor(night);
  if (!line && o.hero) {
    const nx = nextGood(fc.nights, index);
    line = nx ? '<span class="lbl">' + (nx.sure ? 'Next good night' : 'Next chance') + '</span> <b>' + dayShort(nx.n.date) + '</b>'
              : '<span class="lbl">Nothing good this week</span>';
  }
  s += '<div class="strap"><span class="gf">' + line + '</span>' +
    (o.hero ? '<button class="link" data-action="toggle-why" aria-expanded="' + (o.why ? 'true' : 'false') + '" aria-controls="why">[' + (o.why ? '–' : '+') + '] Why</button>' : '') +
    '</div>';
  s += calendarActs(fc, night, index, o.place);
  if (o.hero && o.guess) {
    // the sky darkness is a guess from the kind of place: say so next to the answer it shapes
    s += '<p class="guess"><span class="lbl">Sky</span> <b>' + label(SKY, o.guess) + '</b> <span>(guessed)</span>' +
      '<button class="link" data-action="open-setup" data-focus="sky">[=] Change</button></p>';
  }
  s += '</article>';
  return s;
}

/* ---------- details: what to shoot, what's in the way, the receipt, hour by hour ---------- */

function leaderRow(k, value, score, sub) {
  return '<li class="fact"><div class="lead"><span class="k">' + k + '</span><span class="dots-lead"></span><span class="v">' + value + '</span>' +
    (score === false ? '<span class="pips pips-none"></span>' : pips(score)) + '</div>' +
    (sub ? '<div class="sub">' + sub + '</div>' : '') + '</li>';
}

function inNight(night, iso) {
  const h = night.hourly || [];
  if (!iso || h.length < 2) return false;
  const t = +new Date(iso);
  return t >= +new Date(h[0].time) && t <= +new Date(h[h.length - 1].time);
}

function factors(night, tz) {
  const F = night.factors || {};
  let o = '', x;
  // A night the weather feed does not reach has no weather numbers (the engine sends nulls):
  // those rows show a dash, never a made-up figure.
  const has = (v) => typeof v === 'number' && isFinite(v);
  const r = (v, unit) => (has(v) ? Math.round(v) + unit : '–');
  if ((x = F.cloud)) o += leaderRow('Cloud', r(x.total, '%'), x.score,
    has(x.low) || has(x.mid) || has(x.high) ? 'Low ' + r(x.low, '') + ' <i>·</i> Mid ' + r(x.mid, '') + ' <i>·</i> High ' + r(x.high, '') : 'No forecast for this night');
  if ((x = F.moon)) o += leaderRow('Moon', (pct(x.illumination) ?? '–') + '% lit', x.score,
    esc(x.phaseName || '') + (inNight(night, x.rise) ? ' <i>·</i> Rises ' + time(x.rise, tz) : '') + (inNight(night, x.set) ? ' <i>·</i> Sets ' + time(x.set, tz) : '') +
    (night.window ? '<br>' + (x.upInWindow ? 'Up during the window' : 'Down during the window') : ''));
  if ((x = F.darkness)) {
    const none = x.neverFullyDark || !x.start || !x.end;
    o += leaderRow('Darkness', none ? 'None' : f(Math.round(num(x.hours, 0) * 10) / 10) + ' h', x.score,
      noNight(night) ? 'The Sun does not set tonight' : none ? 'Never fully dark at this time of year' : 'Fully dark ' + time(x.start, tz) + ' → ' + time(x.end, tz));
  }
  if ((x = F.haze)) {
    let dew = x.dewRisk;
    dew = typeof dew === 'boolean' ? (dew ? 'likely' : 'unlikely') : typeof dew === 'number' ? pct(dew) + '%' : dew;
    o += leaderRow('Haze', has(x.humidity) ? Math.round(x.humidity) + '% humid' : '–', x.score,
      x.transparency == null && dew == null ? '' : (x.transparency != null ? 'Transparency ' + esc(x.transparency) + ' <i>·</i> ' : '') + 'Dew on lens ' + esc(dew == null ? '–' : dew));
  }
  if ((x = F.wind)) o += leaderRow('Wind', r(x.speed, ' km/h'), x.score, has(x.gusts) ? 'Gusts ' + r(x.gusts, ' km/h') : '');
  if ((x = F.seeing)) {
    // steadiness is not fetched on the website, so the row only appears if a forecast carries it
    if (x.score != null && isFinite(x.score)) o += leaderRow('Steadiness', Math.round(x.score) + '/100', x.score, 'For close-ups of planets and the Moon');
  }
  if ((x = F.temp) && has(x.min)) o += leaderRow('Coldest', Math.round(x.min) + '°C', false, x.min <= 2 ? 'Keep spare batteries warm' : '');
  else if (night.noData) o += leaderRow('Coldest', '–', false, '');
  return '<ul class="facts">' + o + '</ul>';
}

function legend(night) {
  return '<ul class="legend" aria-label="How to read the drawing">' +
    '<li><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="4" class="d-dot"/></svg>Clear, dark sky</li>' +
    '<li><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="1" class="d-speck"/></svg>' + (night.noData ? 'No forecast data' : anyObscured(night) ? 'Cloud, fog, rain or twilight' : 'Cloud or twilight') + '</li>' +
    // orange only ever means go: a night with no window has no orange, not even in the key
    (night.window && !noNight(night) ? '<li><svg viewBox="0 0 16 12" width="16" height="12" aria-hidden="true"><path d="M1 6h14" class="win' + (unsure(night) ? ' win-unsure' : '') + '"/></svg>' + (unsure(night) ? 'Likely window' : 'Best window') + '</li>' : '') +
    '<li><svg viewBox="0 0 16 12" width="16" height="12" aria-hidden="true"><path d="M1 6h10" class="moon-arc"/><circle cx="12.5" cy="6" r="2.5" class="moon-end"/></svg>Moon is up</li>' +
    (unsure(night) ? '<li><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="3.5" class="d-hollow"/></svg>Hollow = not sure yet</li>' : '') +
    '</ul>';
}

function details(fc, night, index, H) {
  const tz = fc.location.timezone;
  const gf = night.goodFor || [];
  const targets = TARGETS.slice().sort((a, b) => {
    const ia = gf.indexOf(a[0]), ib = gf.indexOf(b[0]);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const rule = (a, b) => '<' + H + ' class="rule"><span>' + a + '</span><span>' + b + '</span></' + H + '>';
  let o = '<div class="details">' + legend(night);

  o += '<div class="d-col d-what">';
  o += '<section class="block">' + rule('What to shoot', gf.length + ' of ' + TARGETS.length) + '<ul class="checks">' +
    targets.map((t) => {
      const on = gf.indexOf(t[0]) >= 0;
      return '<li class="' + (on ? 'on' : 'off') + '">' + box(on ? BOX_ON : '') + t[1] +
        '<span class="sr-only">' + (on ? ': yes' : ': no') + '</span>' + (on && gf[0] === t[0] ? '<em>Best bet</em>' : '') + '</li>';
    }).join('') + '</ul></section>';

  const bl = night.blockers || [];
  o += '<section class="block">' + rule('In the way', bl.length) +
    (bl.length ? '<ul class="blockers">' + bl.map((b) => '<li><span aria-hidden="true">[×]</span>' + esc(b) + '</li>').join('') + '</ul>'
               : '<p class="none">Nothing. Go.</p>') + '</section>';

  const ev = night.events || [];
  if (ev.length) {
    o += '<section class="block">' + rule('Also up', ev.length) + '<ul class="events events-notes">' +
      ev.map((e) => '<li><b>' + esc(e.name) + '</b><span>' + esc(e.note || '') + '</span></li>').join('') + '</ul></section>';
  }
  o += '</div>';

  o += '<section class="block d-col d-nums">' + rule('The numbers', night.noData ? 'No score' : 'Score ' + Math.round(num(night.score, 0)) + ' / 100') + factors(night, tz) + '</section>';
  o += '<section class="block d-col d-hours">' + rule('Hour by hour', 'Bigger dot = clearer') +
    '<figure class="hours-fig" data-draw="hours" data-night="' + index + '"></figure>' +
    '<p class="conf">Forecast confidence ' + esc(night.confidence || '–') + '</p></section>';
  o += '</div>';
  return o;
}

/* ---------- the next nights ---------- */

function row(fc, night, index, S) {
  const tz = fc.location.timezone, open = S.openNight === index;
  const hasWin = night.window && night.verdict !== 'poor' && !noNight(night);
  const head = esc(night.headline || verdictOf(night).label);
  let o = '<li class="night' + (open ? ' is-open' : '') + '">';
  o += '<button class="row ' + vClass(night) + '" data-action="toggle-night" data-index="' + index + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="night-' + index + '">' +
    mark(night.verdict) + '<span class="sr-only">' + verdictOf(night).label + ': </span>' +
    '<span class="r-day">' + dayShort(night.date) + '</span>' +
    strip(night) + mini(night) +
    '<span class="r-head">' + head + '</span><span class="r-lead"></span>' +
    (hasWin ? '<span class="r-when">' + time(night.window.start, tz) + '–' + time(night.window.end, tz) + '</span>'
            : '<span class="r-note">' + head + '</span><span class="r-stay">Stay in</span>') +
    '</button>';
  o += '<div class="panel" id="night-' + index + '"' + (open ? '' : ' hidden') + '>';
  if (open) {
    o += sheet(fc, night, index, { hero: false, place: S.place, tonight: S.tonight, late: S.late }) + details(fc, night, index, 'h4') +
      '<p class="panel-foot"><button class="link" data-action="toggle-night" data-index="' + index + '">[×] Close ' + dayShort(night.date) + '</button></p>';
  }
  o += '</div></li>';
  return o;
}

export function week(fc, S) {
  if (fc.nights.length < 2) return '';
  return '<section class="block week" aria-labelledby="week-h"><h2 class="rule" id="week-h"><span>Next nights</span><span>Sunset → sunrise</span></h2>' +
    '<ol class="nights" data-count="' + (fc.nights.length - 1) + '">' + fc.nights.slice(1).map((n, j) => row(fc, n, j + 1, S)).join('') + '</ol></section>';
}

function outlook(fc, S) {
  const ol = (fc.outlook || []).filter((r) => r && r.from && r.to && r.to >= S.tonight).slice(0, 4);
  if (!ol.length) return '';
  return '<section class="block outlook" aria-labelledby="out-h"><h2 class="rule" id="out-h"><span>Dark-moon weeks ahead</span><span>Keep free</span></h2>' +
    '<div class="outlook-in"><figure class="months-fig" data-draw="months"></figure><ul class="events">' +
    ol.map((r) => {
      const a = dateParts(r.from), b = dateParts(r.to);
      const m = /(\d{4}-\d{2}-\d{2})/.exec(r.note || '');
      const nm = m ? dateParts(m[1]) : null;
      return '<li><b>' + a.dd + ' ' + a.mon + ' → ' + b.dd + ' ' + b.mon + '</b><span>' + (nm ? 'New moon ' + nm.dd + ' ' + nm.mon : esc(r.note || '')) + '</span></li>';
    }).join('') + '</ul></div>' +
    '<p class="note">The Moon is known years ahead; the weather is not. These are the weeks worth keeping free for faint things.</p></section>';
}

function foot(fc, S) {
  const tz = fc.location.timezone;
  const sky = S.settings.sky === 'auto' ? (fc.location.sky || (S.place && S.place.sky) || 'suburb') : S.settings.sky;
  return '<p class="foot">' +
    '<button class="link" data-action="open-setup"><span class="lbl">Scored for</span> ' + (S.settings.gear === 'any' ? 'Any gear' : label(GEAR, S.settings.gear)) + ' <i>·</i> ' + label(SKY, sky) + (S.settings.sky === 'auto' ? ' (auto)' : '') + ' [=]</button>' +
    '<span><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Weather data by Open-Meteo.com</a></span>' +
    '<span id="updated">Updated ' + age(S.at || fc.generatedAt) + '</span></p>';
}

/** The answer view: tonight, why, the next nights, the months ahead. */
export function answer(S) {
  const fc = S.forecast, night = fc.nights[0];
  const guess = S.settings.sky === 'auto' ? (fc.location.sky || (S.place && S.place.sky) || 'suburb') : null;
  let o = sheet(fc, night, 0, { hero: true, why: S.why, place: S.place, tonight: S.tonight, late: S.late, draw: S.draw, guess });
  o += '<div class="why" id="why"' + (S.why ? '' : ' hidden') + '>' + (S.why ? details(fc, night, 0, 'h3') : '') + '</div>';
  o += week(fc, S);
  o += outlook(fc, S);
  o += foot(fc, S);
  return o;
}

/* ---------- waiting, and things going wrong with nothing saved to show ---------- */

function ghostWeek() {
  let rows = '';
  for (let i = 0; i < 6; i++) {
    rows += '<li class="night"><div class="row row-ghost">' + box('') + '<span class="r-day">––– ––</span>' + ghostStrip() + mini(null) +
      '<span class="r-head"></span><span class="r-lead"></span><span class="r-note">–</span></div><div class="panel" hidden></div></li>';
  }
  return '<section class="block week" aria-hidden="true"><h2 class="rule"><span>Next nights</span><span>Sunset → sunrise</span></h2><ol class="nights" data-count="6">' + rows + '</ol></section>';
}

export function loading(S) {
  const name = S.place && S.place.name ? esc(shortName(S.place.name)) : 'your place';
  return '<section class="sheet sheet-hero is-unsure is-waiting" aria-busy="true">' +
    '<p class="meta"><span>Tonight <i>·</i> ' + esc(S.today || '') + '</span><span class="status">' + box('') + ' Reading the sky</span></p>' +
    '<h2 class="answer">Looking.</h2>' +
    '<p class="summary">Reading the sky over ' + name + '.</p>' +
    '<figure class="dial dial-ghost is-loading" data-draw="dial" data-night="-1"></figure>' +
    '<p class="base"><span>Sunset ––:––</span><b>No sky yet</b><span>Sunrise ––:––</span></p>' +
    '<div class="strap"><span class="gf"><span class="lbl">Cloud, Moon, darkness, haze, wind</span></span></div>' +
    '</section>' + ghostWeek();
}

export function failure(S) {
  const offline = S.error === 'offline';
  const name = S.place && S.place.name ? esc(S.place.name) : 'your place';
  return '<section class="sheet sheet-hero v-poor is-failed" data-problem="' + (offline ? 'offline' : 'service') + '">' +
    '<p class="meta"><span>Tonight <i>·</i> ' + esc(S.today || '') + '</span><span class="status">' + box('') + ' No forecast</span></p>' +
    '<h2 class="answer">' + (offline ? 'Offline.' : 'No data.') + '</h2>' +
    '<p class="summary">' + (offline
      ? 'No connection, and no forecast saved for ' + name + ' yet. It needs the internet once to read the sky.'
      : 'The weather service is not answering. Nothing is wrong at your end; it usually comes back within minutes.') + '</p>' +
    '<figure class="dial dial-ghost" data-draw="dial" data-night="-1"></figure>' +
    '<p class="base"><span>Sunset ––:––</span><b>No sky yet</b><span>Sunrise ––:––</span></p>' +
    '<div class="strap"><span class="gf"><span class="lbl">' + (offline ? 'Waiting for a connection' : 'Open-Meteo did not respond') + '</span></span>' +
    '<button class="link" data-action="retry">[↵] Try again</button></div>' +
    '</section>';
}
