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
function themeBtn() {
const light = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light';
return '<button class="link theme-btn" type="button" data-action="toggle-theme" aria-pressed="' + (light ? 'true' : 'false') + '" title="' + (light ? 'Switch to dark mode' : 'Switch to light mode') + '">[◐] ' + (light ? 'Dark' : 'Light') + '</button>';
}
export function barRight(S) {
if (!S.place) return '<span class="quiet">No place set</span>' + themeBtn();
const busy = S.status === 'refreshing' ? 'Updating' : S.status === 'loading' ? 'Looking' : '';
return '<span class="bar-status" id="bar-status">' + busy + '</span>' +
'<button class="place" data-action="toggle-setup" aria-expanded="' + (S.setup.open ? 'true' : 'false') + '" aria-controls="setup" title="Change place, gear or sky">' +
'<b>' + esc(shortName(S.place.name) || 'My place') + '</b><span class="place-co">' + coords(S.place) + '</span>' +
'<span class="place-eq" aria-hidden="true">[' + (S.setup.open ? '×' : '=') + ']</span>' +
'<span class="sr-only">' + (S.setup.open ? 'Close settings' : 'Change place, gear or sky') + '</span></button>' +
themeBtn();
}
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
function whereForm(S) {
const st = S.setup;
let o = '<form class="where" data-action="submit-place" autocomplete="off" novalidate>' +
'<label class="lbl" for="q">Where are you?</label>' +
'<div class="field"><span aria-hidden="true">&gt;</span><input id="q" name="q" type="text" value="' + esc(st.query || '') +
'" placeholder="Address, postcode or place" spellcheck="false" autocapitalize="words" enterkeyhint="go" maxlength="120"' +
(st.error ? ' aria-invalid="true" aria-describedby="where-error"' : '') + '></div>' +
'<button class="go" type="submit"' + (st.busy ? ' aria-disabled="true"' : '') + '>' + (st.busy === 'search' ? 'Looking…' : '[↵] Check my sky') + '</button>' +
'</form>' +
'<p class="locate"><button class="link" type="button" data-action="locate"' + (st.busy ? ' aria-disabled="true"' : '') + '>' +
(st.busy === 'locate' ? 'Finding you…' : box(BOX_HERE) + ' Use my location') + '</button></p>';
if (st.error) o += '<p class="error" id="where-error" role="alert"><span aria-hidden="true">[×]</span> ' + esc(st.error) + '</p>';
if (st.results && st.results.length) {
o += '<h3 class="rule" id="which"><span>Which one?</span><span>' + st.results.length + '</span></h3><ol class="rows places" aria-labelledby="which">' +
st.results.map((r, i) =>
'<li><button class="row row-place" data-action="pick-place" data-index="' + i + '" style="--n:' + i + '">' + box('') +
'<span class="r-place">' + esc(r.name) + '</span>' +
'<span class="r-note">' + (r.country && !String(r.name).includes(r.country) ? esc(r.country) : '') + '</span></button></li>').join('') + '</ol>';
}
return o;
}
export function firstRun(S) {
return '<section class="sheet sheet-hero sheet-first" aria-labelledby="ask">' +
'<h2 class="answer ask" id="ask">Is it starry?</h2>' +
'<div class="ask-form">' + whereForm(S) + '</div>' +
'<figure class="dial dial-ghost" data-draw="dial" data-night="-1"></figure>' +
'<p class="base"><span>Sunset ––:––</span><b>No sky yet</b><span>Sunrise ––:––</span></p>' +
'</section>';
}
function options(name, list, current, autoNote) {
return list.map((x) =>
'<label class="opt"><input type="radio" name="' + name + '" value="' + x[0] + '"' + (x[0] === current ? ' checked' : '') + '>' +
box(BOX_ON) + '<span class="opt-name">' + x[1] + '</span><em>' + esc(x[0] === 'auto' && autoNote ? autoNote : x[2]) + '</em></label>').join('');
}
export function setupPanel(S) {
const guess = S.place && S.place.sky ? 'Guessed: ' + label(SKY, S.place.sky) : 'Guessed from the place';
return '<div class="setup-in">' +
'<div class="set set-place"><h2 class="rule"><span>Place</span><span>' + coords(S.place) + '</span></h2>' +
'<p class="set-full">' + esc((S.place && S.place.name) || 'My place') + '</p>' + whereForm(S) + '</div>' +
'<fieldset class="set"><legend class="rule"><span>Your gear</span><span>Used for targets</span></legend><div class="opts">' + options('gear', GEAR, S.settings.gear) + '</div></fieldset>' +
'<fieldset class="set"><legend class="rule"><span>Sky darkness</span><span>' + (S.settings.sky === 'auto' ? 'Auto: ' + label(SKY, (S.place && S.place.sky) || 'suburb') : 'Override') + '</span></legend><div class="opts">' + options('sky', SKY, S.settings.sky, guess) + '</div></fieldset>' +
'<p class="setup-foot"><span>Kept in this browser only</span><span class="setup-foot-acts">' + themeBtn() + '<button class="link" data-action="toggle-setup">[×] Close</button></span></p>' +
'</div>';
}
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
const already = num(h[0].sunAlt, 0) < -6 && num(h[h.length - 1].sunAlt, 0) < -6;
return '<p class="base"><span>' + (sun.set && !already ? 'Sunset ' + time(sun.set, tz) : time(h[0].time, tz)) + '</span>' +
(il !== null ? '<b>Moon ' + il + '%</b>' : '<b></b>') +
'<span>' + (sun.rise && !already ? 'Sunrise ' + time(sun.rise, tz) : time(h[h.length - 1].time, tz)) + '</span>' +
'<output class="read" aria-hidden="true"></output></p>';
}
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
function whenLabel(off, late, date) {
if (off <= 0) return 'Tonight';
if (late) return off === 1 ? 'This evening' : off === 2 ? 'Tomorrow evening' : dateParts(date).dayLong;
return off === 1 ? 'Tomorrow' : 'In ' + off + ' nights';
}
function calendarActs(fc, night, index, place) {
const ev = eventFor(night, place, fc);
const shareBtn = '<button class="act" type="button" data-action="open-share" data-index="' + index + '">[↗] Share</button>';
if (!ev) return '<div class="acts"><span class="lbl">Share</span>' + shareBtn + '</div>';
return '<div class="acts"><span class="lbl">Add to calendar</span>' +
'<button class="act" type="button" data-action="ics" data-index="' + index + '">[↓] Calendar file</button>' +
'<a class="act" href="' + esc(googleUrl(ev)) + '" target="_blank" rel="noopener noreferrer" data-cal="google">[↗] Google Calendar</a>' +
shareBtn + '</div>';
}
function stepNav(index, total) {
const b = (dir, name, sym, off) => '<button class="link step-btn" data-action="step" data-dir="' + dir + '" aria-label="' + name + '"' +
(off ? ' aria-disabled="true"' : '') + '>[' + sym + ']</button>';
return '<span class="step" role="group" aria-label="Step through the nights">' + b(-1, 'Previous night', '←', index <= 0) +
'<span class="pos"><span class="sr-only">Night </span>' + (index + 1) + ' / ' + total + '</span>' + b(1, 'Next night', '→', index >= total - 1) + '</span>';
}
function scored(fc, S) {
const auto = S.settings.sky === 'auto';
const sky = auto ? (fc.location.sky || (S.place && S.place.sky) || 'suburb') : S.settings.sky;
return '<p class="scored"><span class="lbl">Scored for</span> <b>' + (S.settings.gear === 'any' ? 'Any gear' : label(GEAR, S.settings.gear)) + '</b> <i>·</i> <b>' +
label(SKY, sky) + '</b>' + (auto ? ' <span>(guessed)</span>' : '') +
'<button class="link" data-action="open-setup" data-focus="' + (auto ? 'sky' : 'gear') + '">[=] Change</button></p>';
}
function sheet(fc, night, index, o, S) {
const tz = fc.location.timezone, v = verdictOf(night);
const off = daysBetween(o.tonight, night.date);
const when = whenLabel(off, o.late, night.date);
const h = night.hourly || [];
const readable = h.length > 1 && !night.noData && !noNight(night);
let s = '<article class="sheet sheet-hero sheet-night ' + vClass(night) + '" aria-labelledby="ans-' + index + '">';
s += '<div class="meta"><span class="meta-when">' + when + ' <i>·</i> ' + dayLong(night.date) + '</span>' +
'<span class="meta-right"><span class="status">' + mark(night.verdict) + ' <span class="status-lbl">' + v.label + '</span></span>' +
(o.total > 1 ? stepNav(index, o.total) : '') + '</span></div>';
s += '<h2 class="answer" id="ans-' + index + '">' + v.answer + '</h2>';
s += whenBlock(night, tz);
const earlyBits = [];
const au = night.aurora;
if (au && au.level && au.level !== 'none') {
const auLbl = au.level === 'likely' ? 'Aurora likely' : 'Aurora possible';
const kp = typeof au.kpMax === 'number' ? ' <i>·</i> Kp ' + au.kpMax.toFixed(1) : '';
earlyBits.push('<span class="aurora-tag aurora-' + (au.level === 'likely' ? 'likely' : 'possible') + '">' + auLbl + kp + '</span>');
}
if (unsure(night) && !night.noData) {
const firm = dateParts(o.tonight, Math.max(1, off - 3));
earlyBits.push('<span>Too early to call <i>·</i> firms up ' + firm.day + ' ' + firm.dd + '</span>');
}
if (earlyBits.length) s += '<p class="early">' + earlyBits.join('') + '</p>';
s += '<p class="summary">' + esc(night.summary || night.headline || '') + '</p>';
s += '<figure class="dial" data-draw="dial" data-night="' + index + '"' +
(readable ? ' tabindex="0" role="slider" aria-label="Hour by hour. Left and right arrows read each hour." aria-valuemin="0" aria-valuemax="' + (h.length - 1) + '" aria-valuenow="0" aria-valuetext="Not reading"' : '') +
'></figure>';
s += baseLine(night, tz);
let line = '';
if (isGo(night) || night.verdict === 'promising') line = goodFor(night);
if (!line) {
const nx = nextGood(fc.nights, index);
line = nx ? '<span class="lbl">' + (nx.sure ? 'Next good night' : 'Next chance') + '</span> <b>' + dayShort(nx.n.date) + '</b>'
: '<span class="lbl">' + (index === 0 ? 'Nothing good this week' : 'Nothing better later this week') + '</span>';
}
s += '<div class="strap"><span class="gf">' + line + '</span>' +
'<button class="link" data-action="toggle-why" aria-expanded="' + (o.why ? 'true' : 'false') + '" aria-controls="why">[' + (o.why ? '–' : '+') + '] Why</button></div>';
s += calendarActs(fc, night, index, o.place);
s += scored(fc, S);
s += '</article>';
return s;
}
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
(night.window && !noNight(night) ? '<li><svg viewBox="0 0 16 12" width="16" height="12" aria-hidden="true"><path d="M1 6h14" class="win' + (unsure(night) ? ' win-unsure' : '') + '"/></svg>' + (unsure(night) ? 'Likely window' : 'Best window') + '</li>' : '') +
'<li><svg viewBox="0 0 16 12" width="16" height="12" aria-hidden="true"><path d="M1 6h10" class="moon-arc"/><circle cx="12.5" cy="6" r="2.5" class="moon-end"/></svg>Moon is up</li>' +
(night.aurora && night.aurora.level && night.aurora.level !== 'none' ? '<li><svg viewBox="0 0 16 12" width="16" height="12" aria-hidden="true"><path d="M1 7q3.5-3 7 0t7 0" class="aurora-line"/></svg>Aurora chance</li>' : '') +
(Array.isArray(night.passes) && night.passes.length ? '<li><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M6 2L10 6L6 10L2 6Z" class="iss-dia"/></svg>ISS pass</li>' : '') +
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
const au = night.aurora;
if (au && au.level && au.level !== 'none') {
const auLbl = au.level === 'likely' ? 'Aurora likely' : 'Aurora possible';
const kp = typeof au.kpMax === 'number' ? 'Kp ' + au.kpMax.toFixed(1) : '';
o += '<section class="block aurora-block">' + rule('Aurora', kp) +
'<p class="aurora-detail"><b>' + auLbl + (kp ? ' <i>·</i> ' + kp : '') + '</b><span>' + esc(au.note || '') + '</span></p></section>';
}
const passes = Array.isArray(night.passes) ? night.passes : [];
if (passes.length) {
o += '<section class="block iss-block">' + rule('ISS pass', passes.length) + '<ul class="events events-notes iss-list">' +
passes.map((p) => {
const spanClk = time(p.start, tz) + '–' + time(p.end, tz);
return '<li class="iss-row"><b>' + esc(p.name || 'ISS') + ' <i>·</i> ' + spanClk + ' <i>·</i> ' + Math.round(num(p.maxAlt, 0)) + '° ' + esc(p.startDir || '') + ' → ' + esc(p.endDir || '') + '</b>' +
'<span>' + esc(p.note || '') + '</span></li>';
}).join('') + '</ul></section>';
}
o += '</div>';
o += '<section class="block d-col d-nums">' + rule('The numbers', night.noData ? 'No score' : 'Score ' + Math.round(num(night.score, 0)) + ' / 100') + factors(night, tz) + '</section>';
o += '<div class="d-col d-hours"><section class="block">' + rule('Hour by hour', 'Bigger dot = clearer') +
'<figure class="hours-fig" data-draw="hours" data-night="' + index + '"></figure>' +
'<p class="conf">Forecast confidence ' + esc(night.confidence || '–') + '</p></section>';
const topTargets = night.verdict !== 'poor' && Array.isArray(night.targets) ? night.targets.slice(0, 3) : [];
if (topTargets.length) {
o += '<section class="block targets-block">' + rule("Tonight's targets", topTargets.length) +
'<ol class="targets-tbl">' + topTargets.map((tg) =>
'<li class="target-row"><div class="lead"><b class="t-name">' + esc(tg.name) + '</b>' +
(tg.catalog ? '<span class="t-cat">' + esc(tg.catalog) + '</span>' : '') +
'<span class="dots-lead"></span>' +
'<span class="t-peak">' + esc(tg.peakTime || '–') + ' <i>·</i> ' + Math.round(num(tg.peakAlt, 0)) + '° ' + esc(tg.direction || '') + '</span></div>' +
(tg.note ? '<p class="t-tip">' + esc(tg.note) + '</p>' : '') + '</li>'
).join('') + '</ol></section>';
}
o += '</div>';
o += '</div>';
return o;
}
function row(fc, night, index, S) {
const tz = fc.location.timezone, sel = S.sel === index, v = verdictOf(night);
const hasWin = night.window && night.verdict !== 'poor' && !noNight(night);
return '<li class="night' + (sel ? ' is-open' : '') + '">' +
'<button class="row ' + vClass(night) + '" data-action="pick-night" data-index="' + index + '" aria-pressed="' + (sel ? 'true' : 'false') + '" aria-controls="stage" style="--n:' + index + '">' +
mark(night.verdict) +
'<span class="r-day">' + (index === 0 && daysBetween(S.tonight, night.date) <= 0 ? 'Tonight' : dayShort(night.date)) + '</span>' +
'<span class="r-word">' + v.answer + '</span>' +
strip(night) + mini(night) +
'<span class="r-head">' + esc(night.headline || v.label) + '</span>' +
(hasWin ? '<span class="r-when">' + time(night.window.start, tz) + '–' + time(night.window.end, tz) + '</span>' : '') +
'</button></li>';
}
export function week(fc, S) {
if (fc.nights.length < 2) return '';
return '<section class="block week' + (S.draw ? ' is-power-on' : '') + '" aria-labelledby="week-h"><h2 class="rule" id="week-h"><span>The week</span><span>Sunset → sunrise</span></h2>' +
'<ol class="nights" data-count="' + fc.nights.length + '">' + fc.nights.map((n, j) => row(fc, n, j, S)).join('') + '</ol></section>';
}
const ranges = (fc, S) => (fc.outlook || []).filter((r) => r && r.from && r.to && r.to >= S.tonight).slice(0, 4);
const rangeText = (r) => { const a = dateParts(r.from), b = dateParts(r.to); return a.dd + ' ' + a.mon + ' → ' + b.dd + ' ' + b.mon; };
export function outlookBody(fc, S) {
return '<div class="outlook-in"><figure class="months-fig" data-draw="months"></figure><ul class="events">' +
ranges(fc, S).map((r) => {
const m = /(\d{4}-\d{2}-\d{2})/.exec(r.note || '');
const nm = m ? dateParts(m[1]) : null;
return '<li><b>' + rangeText(r) + '</b><span>' + (nm ? 'New moon ' + nm.dd + ' ' + nm.mon : esc(r.note || '')) + '</span></li>';
}).join('') + '</ul></div>' +
'<p class="note">The Moon is known years ahead; the weather is not. These are the weeks worth keeping free for faint things.</p>';
}
function outlook(fc, S) {
const ol = ranges(fc, S);
if (!ol.length) return '';
const next = ol.find((r) => r.from > S.tonight) || ol[0];
return '<section class="block outlook"><h2 class="rule">' +
'<button class="link disc" data-action="toggle-outlook" aria-expanded="' + (S.outlook ? 'true' : 'false') + '" aria-controls="outlook-body">[' + (S.outlook ? '–' : '+') + '] Dark-moon weeks ahead</button>' +
'<span>' + (next.from <= S.tonight ? 'Now until ' + rangeText(next).split(' → ')[1] : 'Next ' + rangeText(next)) + '</span></h2>' +
'<div class="outlook-body" id="outlook-body"' + (S.outlook ? '' : ' hidden') + '>' + (S.outlook ? outlookBody(fc, S) : '') + '</div></section>';
}
export function stage(S) {
const fc = S.forecast, i = S.sel, night = fc.nights[i];
return sheet(fc, night, i, { why: S.why, place: S.place, tonight: S.tonight, late: S.late, total: fc.nights.length }, S) +
'<div class="why" id="why"' + (S.why ? '' : ' hidden') + '>' + (S.why ? details(fc, night, i, 'h3') : '') + '</div>';
}
export const whyBody = (S) => details(S.forecast, S.forecast.nights[S.sel], S.sel, 'h3');
export function spoken(S) {
const fc = S.forecast, n = fc.nights[S.sel];
return dayLong(n.date) + ', night ' + (S.sel + 1) + ' of ' + fc.nights.length + '. ' + verdictOf(n).answer + ' ' + (n.summary || '');
}
function foot(fc, S) {
const busy = S.status === 'refreshing';
return '<p class="foot"><span id="updated">Updated ' + age(S.at || fc.generatedAt) + '</span>' +
'<button class="link refresh-btn' + (busy ? ' is-busy' : '') + '" type="button" data-action="refresh"' +
(busy ? ' aria-disabled="true"' : '') + '>[<span class="rf-ic" aria-hidden="true">↻</span>] ' +
(busy ? 'Updating…' : 'Refresh') + '</button></p>';
}
export function answer(S) {
const fc = S.forecast;
return '<div class="stage' + (S.draw ? ' is-power-on' : '') + '" id="stage" data-night="' + S.sel + '">' + stage(S) + '</div>' +
week(fc, S) + outlook(fc, S) + foot(fc, S);
}
function ghostWeek() {
let rows = '';
for (let i = 0; i < 7; i++) {
rows += '<li class="night"><div class="row row-ghost">' + box('') + '<span class="r-day">––– ––</span><span class="r-word">–</span>' + ghostStrip() + mini(null) +
'<span class="r-head">–</span></div></li>';
}
return '<section class="block week" aria-hidden="true"><h2 class="rule"><span>The week</span><span>Sunset → sunrise</span></h2><ol class="nights" data-count="7">' + rows + '</ol></section>';
}
export function loading(S) {
const name = S.place && S.place.name ? esc(shortName(S.place.name)) : 'your place';
return '<section class="sheet sheet-hero is-unsure is-waiting" aria-busy="true">' +
'<div class="meta"><span>Tonight <i>·</i> ' + esc(S.today || '') + '</span><span class="status">' + box('') + ' Reading the sky</span></div>' +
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
'<div class="meta"><span>Tonight <i>·</i> ' + esc(S.today || '') + '</span><span class="status">' + box('') + ' No forecast</span></div>' +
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
