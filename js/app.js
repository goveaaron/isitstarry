import { geocode, getForecast } from '../engine/index.js';
import * as geo from '../engine/geocode.js';
import { clamp, lerp, f, dateParts, tonightDate, local, time, num, shortName, noNight } from './util.js';
import { dial, dialState, dialPt, arcPath, hourGrid, darkWeeks, GEOM, DIAL_W, DIAL_H } from './draw.js';
import * as view from './view.js';
import { eventFor, buildIcs, icsName, placeUrl } from './calendar.js';
const $ = (id) => document.getElementById(id);
const SKIES = ['city', 'suburb', 'rural', 'dark'];
const GEARS = ['any', 'phone', 'camera', 'smart-telescope', 'telescope'];
const FRESH_MS = 30 * 60 * 1000;
const STALE_MS = 60 * 60 * 1000;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = {
get(key) { try { const v = localStorage.getItem('starry.' + key); return v ? JSON.parse(v) : null; } catch { return null; } },
set(key, value) { try { localStorage.setItem('starry.' + key, JSON.stringify(value)); } catch {  } },
del(key) { try { localStorage.removeItem('starry.' + key); } catch {  } }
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
const S = {
place: null,
saved: null,
viewing: false,
settings: { gear: 'any', sky: 'auto' },
forecast: null, at: 0,
status: 'idle',
error: null,
setup: { open: false, query: '', results: null, error: '', busy: '' },
sel: 0,
why: false, outlook: false, draw: false,
tonight: '', today: '', late: false,
req: 0
};
const skyFor = (place) => (S.settings.sky === 'auto' ? (place && place.sky) || 'suburb' : S.settings.sky);
const cacheKey = (place) => place.lat + ',' + place.lon + '|' + skyFor(place) + '|' + S.settings.gear;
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
if (S.place && S.setup.open) {
const wasHidden = el.hidden;
el.hidden = false;
el.innerHTML = view.setupPanel(S);
if (wasHidden && !reducedMotion()) triggerReveal(el.firstElementChild);
} else {
el.hidden = true;
el.innerHTML = '';
}
if (hadInput) focusQuery();
if (hadRadio) {
const [n, v] = hadRadio.split(':');
const r = el.querySelector('input[name="' + n + '"][value="' + v + '"]');
if (r) r.focus();
}
}
function triggerReveal(el) {
if (!el || reducedMotion()) return;
el.classList.remove('is-revealing');
void el.offsetWidth;
el.classList.add('is-revealing');
}
function renderMain(keepFocus) {
const main = $('main');
const active = document.activeElement;
let refocus = null;
if (keepFocus && active && main.contains(active)) {
if (active.id === 'q') refocus = '#q';
else if (active.dataset && active.dataset.action) {
refocus = '[data-action="' + active.dataset.action + '"]' +
(active.dataset.index != null ? '[data-index="' + active.dataset.index + '"]' : '') +
(active.dataset.dir != null ? '[data-dir="' + active.dataset.dir + '"]' : '');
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
syncNightSlider(false);
if (S.draw && !reducedMotion()) {
schedulePowerCleanup();
rollSheetOnLoad(main);
}
if (refocus) {
const el = main.querySelector(refocus);
if (el) { el.focus({ preventScroll: true }); if (el.id === 'q') el.setSelectionRange(el.value.length, el.value.length); }
}
S.draw = false;
setHead();
}
let powerTimer = 0, stepTimer = 0;
function schedulePowerCleanup() {
clearTimeout(powerTimer);
powerTimer = setTimeout(() => {
const st = $('stage');
if (st) st.classList.remove('is-power-on');
const wk = document.querySelector('.week.is-power-on');
if (wk) wk.classList.remove('is-power-on');
}, 2500);
}
let meteorTimer = 0;
function scheduleMeteor() {
clearTimeout(meteorTimer);
if (reducedMotion()) return;
meteorTimer = setTimeout(() => {
const m = document.querySelector('.dial-svg .meteor');
if (m && document.visibilityState === 'visible') {
const right = Math.random() > 0.5;
const x1 = right ? 250 + Math.random() * 44 : 18 + Math.random() * 38;
const y1 = 10 + Math.random() * 24;
const dx = (right ? 1 : 1) * (46 + Math.random() * 26);
const dy = 22 + Math.random() * 20;
m.setAttribute('x1', x1.toFixed(1)); m.setAttribute('y1', y1.toFixed(1));
m.setAttribute('x2', (x1 + dx).toFixed(1)); m.setAttribute('y2', (y1 + dy).toFixed(1));
m.style.setProperty('--mlen', Math.round(Math.hypot(dx, dy) + 2));
m.classList.remove('is-streaking');
void m.getBoundingClientRect();
m.classList.add('is-streaking');
setTimeout(() => m.classList.remove('is-streaking'), 720);
}
scheduleMeteor();
}, 8000 + Math.random() * 6000);
}
function render(keepFocus) {
renderBar();
renderNotice();
renderSetup(keepFocus);
renderMain(keepFocus);
}
function setState() {
renderBar();
renderNotice();
const rf = document.querySelector('.refresh-btn');
if (rf) {
const busy = S.status === 'refreshing';
rf.classList.toggle('is-busy', busy);
if (busy) rf.setAttribute('aria-disabled', 'true'); else rf.removeAttribute('aria-disabled');
rf.innerHTML = '[<span class="rf-ic" aria-hidden="true">↻</span>] ' + (busy ? 'Updating…' : 'Refresh');
}
document.documentElement.dataset.state = !S.place ? 'first' : S.forecast ? (S.error ? 'stale' : S.status === 'refreshing' ? 'refreshing' : 'answer') : S.error ? S.error : 'loading';
}
function moonFaviconSvg(verdict, phase, south) {
const p = typeof phase === 'number' && isFinite(phase) ? ((phase % 1) + 1) % 1 : 0;
const r = 7.2, c = Math.cos(2 * Math.PI * p), rx = Math.abs(c) * r;
const wax = p < 0.5, flip = south ? !wax : wax;
const s1 = flip ? 1 : 0;
const s2 = (flip ? c > 0 : c < 0) ? 0 : 1;
const lit = p > 0.02 && p < 0.98
? '<path d="M16 ' + (16 - r) + 'A' + r + ' ' + r + ' 0 0 ' + s1 + ' 16 ' + (16 + r) + 'A' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + s2 + ' 16 ' + (16 - r) + 'Z" fill="' + (verdict === 'poor' ? '#a39f96' : '#ece8df') + '"/>'
: p <= 0.02 ? '' : '<circle cx="16" cy="16" r="' + r + '" fill="' + (verdict === 'poor' ? '#a39f96' : '#ece8df') + '"/>';
let ring = '<circle cx="16" cy="16" r="13" fill="none" stroke="#5c5954" stroke-width="2"/>';
if (verdict === 'perfect') ring = '<circle cx="16" cy="16" r="13" fill="none" stroke="#ff4a1c" stroke-width="2.5"/>';
else if (verdict === 'nearly') ring = '<circle cx="16" cy="16" r="13" fill="none" stroke="#3d3b38" stroke-width="2"/><path d="M16 3A13 13 0 0 1 16 29" fill="none" stroke="#ff4a1c" stroke-width="2.5"/>';
else if (verdict === 'promising') ring = '<circle cx="16" cy="16" r="13" fill="none" stroke="#ece8df" stroke-width="1.8" stroke-dasharray="3 2.5"/>';
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="15.5" fill="#0b0b0a"/>' + ring + '<circle cx="16" cy="16" r="' + r + '" fill="#1f1e1c"/>' + lit + '</svg>';
return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
function setHead() {
const night = S.forecast && S.forecast.nights[0];
const name = S.place && shortName(S.place.name);
let title = "Is it starry? — Tonight's astrophotography forecast";
let icon = 'unknown';
if (night) {
const v = view.VERDICT[night.verdict] || view.VERDICT.poor;
title = v.answer + ' ' + (name ? name + ' tonight' : 'Tonight') + ' · Is it starry?';
icon = view.VERDICT[night.verdict] ? night.verdict : 'poor';
} else if (name) title = name + ' · Is it starry?';
document.title = title;
const link = $('favicon');
if (link) {
const phase = night && night.factors && night.factors.moon && night.factors.moon.phase;
const south = !!(S.forecast && S.forecast.location && S.forecast.location.lat < 0);
const href = night ? moonFaviconSvg(icon, phase, south) : 'icons/unknown.svg';
if (link.getAttribute('href') !== href) link.setAttribute('href', href);
link.dataset.verdict = icon;
}
}
function say(msg) { const el = $('live'); if (el) el.textContent = msg; }
function focusQuery() {
const q = $('q');
if (q) { q.focus({ preventScroll: true }); q.setSelectionRange(q.value.length, q.value.length); }
}
function syncNightSlider(a){const l=document.querySelector('.nights');if(!l)return;const r=l.querySelector('.night.is-open>.row');let b=l.querySelector(':scope>.nights-slider');if(!r){if(b)b.classList.remove('is-ready');return;}if(!b){b=document.createElement('div');b.className='nights-slider';b.setAttribute('aria-hidden','true');l.appendChild(b);}l.classList.add('has-slider');const lr=l.getBoundingClientRect(),rr=r.getBoundingClientRect();if(!rr.width||!rr.height)return;const d=innerWidth>=1000,nt=!a||reducedMotion()||!b.classList.contains('is-ready');if(nt)b.classList.add('no-tx');b.style.cssText='width:'+(d?rr.width:2).toFixed(1)+'px;height:'+(d?2:rr.height).toFixed(1)+'px;transform:translate3d('+(rr.left-lr.left).toFixed(1)+'px,'+((d?rr.bottom-2:rr.top)-lr.top).toFixed(1)+'px,0)';if(nt){void b.offsetWidth;b.classList.add('is-ready');b.classList.remove('no-tx');}else b.classList.add('is-ready');}
function rollVal(el,fr,to,dur=820){if(!el)return;if(el._r){cancelAnimationFrame(el._r);el._r=0;}const end=()=>{el._r=0;el.classList.remove('is-rolling');el.removeAttribute('data-roll');};if(reducedMotion()||fr===to)return end();const ar=el.querySelector('i')?'→':'',mT=to.match(/^(.*?)(\d{1,2}):(\d{2})(.*)$/),mP=!mT&&to.match(/^(.*?)(\d+)(%.*)$/);if(!mT&&!mP)return end();let fV,tV,dl,fmt;if(mT){tV=((+mT[2]%24)*60+ +mT[3])%1440;const mF=fr&&fr.match(/^(.*?)(\d{1,2}):(\d{2})(.*)$/);fV=mF?((+mF[2]%24)*60+ +mF[3])%1440:(tV-18+1440)%1440;dl=tV-fV;if(dl>720)dl-=1440;if(dl<-720)dl+=1440;fmt=(v)=>{const c=((Math.round(v)%1440)+1440)%1440;return ar+mT[1]+String(Math.floor(c/60)).padStart(2,'0')+':'+String(c%60).padStart(2,'0')+mT[4];};}else{tV=+mP[2];const mF=fr&&fr.match(/^(.*?)(\d+)(%.*)$/);fV=mF?+mF[2]:Math.max(0,tV-14);dl=tV-fV;fmt=(v)=>mP[1]+Math.round(v)+mP[3];}if(!dl)return end();el.classList.add('is-rolling');el.setAttribute('data-roll',fmt(fV));const t0=performance.now(),tk=(n)=>{const p=clamp((n-t0)/dur,0,1);if(p>=1||!el.isConnected)return end();el.setAttribute('data-roll',fmt(fV+dl*(1-Math.pow(1-p,4))));el._r=requestAnimationFrame(tk);};el._r=requestAnimationFrame(tk);}
function rollSheetOnLoad(rt){const s=rt&&rt.querySelector('.sheet-night');if(!s)return;for(const e of s.querySelectorAll('.base>span,.base>b'))rollVal(e,null,e.textContent,900);for(const e of s.querySelectorAll('.when .time'))rollVal(e,null,e.textContent.replace(/→|\s*to\s*/g,'').trim(),820);}
function patchSheet(cur, next) {
cur.className = next.className;
cur.setAttribute('aria-labelledby', next.getAttribute('aria-labelledby'));
const oldW = Array.from(cur.querySelectorAll('.when .time')).map((e) => e.textContent.replace(/→|\s*to\s*/g,'').trim());
const sync = (sel, afterSel) => {
const a = cur.querySelector(sel), b = next.querySelector(sel);
if (a && b) {
if (sel === '.answer') a.id = b.id;
a.className = b.className;
a.innerHTML = b.innerHTML;
} else if (a && !b) {
a.remove();
} else if (!a && b) {
const ref = cur.querySelector(afterSel);
if (ref) ref.insertAdjacentElement('afterend', b);
}
};
sync('.meta');
sync('.answer');
sync('.when', '.answer');
sync('.early', '.when, .answer');
sync('.summary');
sync('.strap');
sync('.acts', '.strap');
sync('.scored', '.acts, .strap');
const newW = cur.querySelectorAll('.when .time');
for (let k = 0; k < newW.length; k++) rollVal(newW[k], oldW[k] ?? null, newW[k].textContent.replace(/→|\s*to\s*/g,'').trim(), 780);
const bCur = cur.querySelector('.base'), bNext = next.querySelector('.base');
if (bCur && bNext) {
const cSpans = bCur.querySelectorAll(':scope > span, :scope > b');
const nSpans = bNext.querySelectorAll(':scope > span, :scope > b');
if (cSpans.length === nSpans.length) {
for (let k = 0; k < cSpans.length; k++) {
const prev = cSpans[k].textContent, nxt = nSpans[k].textContent;
cSpans[k].textContent = nxt;
rollVal(cSpans[k], prev, nxt, 820);
}
} else {
bCur.innerHTML = bNext.innerHTML;
}
}
const dCur = cur.querySelector('.dial'), dNext = next.querySelector('.dial');
if (dCur && dNext) {
dCur.dataset.night = dNext.dataset.night;
const w = Math.round(dCur.clientWidth);
if (w) dCur.dataset.key = 'dial|' + w + '|' + dNext.dataset.night;
for (const attr of ['tabindex', 'role', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext']) {
const v = dNext.getAttribute(attr);
if (v != null) dCur.setAttribute(attr, v); else dCur.removeAttribute(attr);
}
}
}
function recalibrateDots(fig) {
const dots = fig._dots;
if (!dots) return;
for (let i = 0; i < dots.length; i++) {
const d = dots[i];
d.baseR = parseFloat(d.el.getAttribute('r')) || 0.75;
d.isSpeck = d.el.classList.contains('d-speck');
d.isOut = d.el.classList.contains('d-out');
const desired = d.isSpeck ? 2.65 : d.baseR < 1.8 ? 1.48 : 1.18;
const safeR = Math.max(d.baseR * 1.08, (d.minDist * (1 + LENS_PUSH / LENS_SIGMA * 0.7) - 1.35) / 2);
d.maxScale = Math.min(desired, safeR / d.baseR);
}
}
function setTick(el, r, t, u) {
const a = dialPt(r - 5 * u, t), b = dialPt(r + 5 * u, t);
el.setAttribute('x1', f(a[0])); el.setAttribute('y1', f(a[1]));
el.setAttribute('x2', f(b[0])); el.setAttribute('y2', f(b[1]));
}
function morphDial(fig, oldNight, newNight, tz, south, dir) {
const svg = fig && fig.querySelector('.dial-svg');
if (!svg) return false;
const dotEls = svg.querySelectorAll('.dots circle');
const winSlot = svg.querySelector('.win-slot');
if (!dotEls.length || !winSlot) return false;
const w = Math.round(fig.clientWidth) || DIAL_W;
const opts = { south, k: w / 360 };
const from = fig._morphLive || dialState(oldNight, tz, opts);
const to = dialState(newNight, tz, opts);
if (from.dots.length !== dotEls.length || to.dots.length !== dotEls.length) return false;
if (fig._morphRaf) { cancelAnimationFrame(fig._morphRaf); fig._morphRaf = 0; }
svg.setAttribute('aria-label', to.label);
const oldStars = svg.querySelector('.stars');
if (to.starsHtml) {
const parser = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
parser.innerHTML = to.starsHtml;
const nextStars = parser.firstElementChild;
if (nextStars) {
if (oldStars) oldStars.replaceWith(nextStars);
else svg.insertBefore(nextStars, svg.firstChild);
}
} else if (oldStars) {
oldStars.remove();
}
const mArcs = svg.querySelector('.moon-arcs');
if (mArcs) {
let mOut = '';
for (const sg of to.moonSegs) {
mOut += '<path d="' + arcPath(GEOM.R_MOON, sg[0], sg[1]) + '" class="moon-arc"/>';
for (const e of sg) {
if (e > 0.001 && e < 0.999) {
const q = dialPt(GEOM.R_MOON, e);
mOut += '<circle cx="' + f(q[0]) + '" cy="' + f(q[1]) + '" r="' + f(2.5 * to.u) + '" class="moon-end"/>';
}
}
}
mArcs.innerHTML = mOut;
}
const auSlot = svg.querySelector('.aurora-slot');
if (auSlot) auSlot.innerHTML = to.auroraHtml || '';
const issSlot = svg.querySelector('.iss-slot');
if (issSlot) issSlot.innerHTML = to.issHtml || '';
const winPath = winSlot.querySelector('path');
const winA = winSlot.querySelector('.win-a');
const winB = winSlot.querySelector('.win-b');
const moonEls = svg.querySelectorAll('.moon-dots circle');
const ease = (x) => (x < 0.5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2);
const wFrom=from.win,wTo=to.win,wStart=wFrom||(wTo?[(wTo[0]+wTo[1])/2,(wTo[0]+wTo[1])/2]:null),wEnd=wTo||(wFrom?[(wFrom[0]+wFrom[1])/2,(wFrom[0]+wFrom[1])/2]:null),liveDots=from.dots.map((d)=>({...d})),liveMoon=from.moon.map((m)=>({...m})),liveState={...from,dots:liveDots,moon:liveMoon};
const applyFrame=(elapsed)=>{
let allDone=elapsed>=1060;
for(let i=0;i<dotEls.length;i++){
const a=from.dots[i],b=to.dots[i],colOrder=dir>=0?b.col:(GEOM.COLS-1-b.col),p=clamp((elapsed-colOrder*5.8)/820,0,1);
if(p<1)allDone=false;
const e=ease(p),r=lerp(a.r,b.r,e),el=dotEls[i];
el.setAttribute('r',r.toFixed(2));liveDots[i].r=r;
const opA=a.out?0.42:1,opB=b.out?0.42:1;
if(p<1){
const src=((a.speck&&!b.speck)?p>0.14:(!a.speck&&b.speck)?p>0.86:b.hollow?true:p>0.5)?b:a;
const cls=src.speck?'d-speck':(src.hollow?'d-hollow':'d-dot');
if(el.getAttribute('class')!==cls)el.setAttribute('class',cls);
el.style.opacity=lerp(opA,opB,e).toFixed(3);
}else{
el.setAttribute('class',b.speck?'d-speck':(b.hollow?'d-hollow':'d-dot')+(b.out?' d-out':''));
el.style.opacity='';liveDots[i]={...b};
}
}
if(winPath&&winA&&winB&&wStart&&wEnd){
const wp=clamp(elapsed/1020,0,1),we=ease(wp),a0=lerp(wStart[0],wEnd[0],we),a1=lerp(wStart[1],wEnd[1],we);
if((wTo||wp<1)&&a1-a0>0.002){
const isHollow=wp<0.5?(wFrom?from.hollow:to.hollow):(wTo?to.hollow:from.hollow);
const cls=(wTo?'win':'win-out')+(isHollow?' win-unsure':'');
if(winPath.getAttribute('class')!==cls)winPath.setAttribute('class',cls);
winPath.setAttribute('d',arcPath(GEOM.R_WIN,a0,a1));
winPath.style.strokeDasharray='';winPath.style.strokeDashoffset='';
const wOp=(wFrom&&wTo?1:wTo?Math.min(1,we*1.45):Math.max(0,1-we*1.35)).toFixed(3);
winPath.style.opacity=wOp;winA.setAttribute('class','win-end win-a');winB.setAttribute('class','win-end win-b');
setTick(winA,GEOM.R_WIN,a0,to.u);setTick(winB,GEOM.R_WIN,a1,to.u);
winA.style.opacity=wOp;winB.style.opacity=wOp;liveState.win=[a0,a1];liveState.hollow=isHollow;
}else if(!wTo&&wp>=1){
winPath.setAttribute('class','win-idle');winPath.setAttribute('d','');winPath.style.opacity='';
winA.setAttribute('class','win-idle win-a');winB.setAttribute('class','win-idle win-b');winA.style.opacity='';winB.style.opacity='';liveState.win=null;
}
if(wp>=1&&wTo){winPath.style.opacity='';winA.style.opacity='';winB.style.opacity='';liveState.win=[...wTo];liveState.hollow=to.hollow;}
}
if (moonEls.length && from.moon.length === moonEls.length && to.moon.length === moonEls.length) {
const mp = clamp(elapsed / 820, 0, 1);
const me = ease(mp);
for (let j = 0; j < moonEls.length; j++) {
const mr = lerp(from.moon[j].r, to.moon[j].r, me);
moonEls[j].setAttribute('r', mr.toFixed(2));
liveMoon[j].r = mr;
if (mp > 0.5) {
moonEls[j].setAttribute('class', to.moon[j].lit ? 'm-lit' : 'm-dark');
liveMoon[j].lit = to.moon[j].lit;
}
}
}
fig._morphLive = liveState;
return allDone;
};
if (reducedMotion() || (newNight && newNight.noData)) {
applyFrame(9999);
fig._morphLive = to;
recalibrateDots(fig);
return true;
}
applyFrame(0);
const t0 = performance.now();
const step = (now) => {
const done = applyFrame(now - t0);
if (!done && fig.isConnected) {
fig._morphRaf = requestAnimationFrame(step);
} else {
fig._morphRaf = 0;
fig._morphLive = to;
recalibrateDots(fig);
}
};
fig._morphRaf = requestAnimationFrame(step);
return true;
}
function pickNight(nextIndex, opts = {}) {
const fc = S.forecast;
if (!fc || !fc.nights.length) return;
const i = clamp(nextIndex, 0, fc.nights.length - 1);
if (i === S.sel) return;
const prevIdx = S.sel;
const dir = i > prevIdx ? 1 : -1;
S.sel = i;
const stageEl = $('stage');
if (!stageEl) { renderMain(false); return; }
const curSheet = stageEl.querySelector('.sheet-night');
const fig = curSheet && curSheet.querySelector('.dial');
const canMorph = !!(curSheet && fig && fig.querySelector('.dial-svg .win-slot'));
stageEl.dataset.night = String(i);
stageEl.classList.remove('is-power-on', 'is-step-next', 'is-step-prev', 'is-tx-next', 'is-tx-prev');
clearTimeout(stepTimer);
if (canMorph) {
clearScan(fig);
const tmp = document.createElement('div');
tmp.innerHTML = view.stage(S);
const nextSheet = tmp.querySelector('.sheet-night');
if (nextSheet) patchSheet(curSheet, nextSheet);
const whyCur = $('why'), whyNext = tmp.querySelector('#why');
if (whyCur && whyNext) {
whyCur.hidden = whyNext.hidden;
whyCur.innerHTML = whyNext.innerHTML;
}
const morphed = morphDial(fig, fc.nights[prevIdx], fc.nights[i], fc.location.timezone, fc.location.lat < 0, dir);
if (!morphed) {
delete fig.dataset.key;
drawAll();
} else if (S.why) {
drawAll();
}
if (!reducedMotion()) {
void stageEl.offsetWidth;
stageEl.classList.add(dir > 0 ? 'is-tx-next' : 'is-tx-prev');
stepTimer = setTimeout(() => { stageEl.classList.remove('is-tx-next', 'is-tx-prev'); }, 1180);
}
} else {
stageEl.innerHTML = view.stage(S);
if (!reducedMotion()) {
void stageEl.offsetWidth;
stageEl.classList.add(dir > 0 ? 'is-step-next' : 'is-step-prev');
stepTimer = setTimeout(() => { stageEl.classList.remove('is-step-next', 'is-step-prev'); }, 1180);
}
drawAll();
}
for (const li of document.querySelectorAll('.nights > .night')) {
const btn = li.querySelector('.row[data-index]');
if (!btn) continue;
const on = Number(btn.dataset.index) === i;
li.classList.toggle('is-open', on);
btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}
syncNightSlider(true);
if (opts.focusStep) {
const target = stageEl.querySelector('.step-btn[data-dir="' + opts.focusStep + '"]');
if (target && target.getAttribute('aria-disabled') !== 'true') {
target.focus({ preventScroll: true });
} else {
const alt = stageEl.querySelector('.step-btn:not([aria-disabled="true"])');
if (alt) alt.focus({ preventScroll: true });
}
}
say(view.spoken(S));
}
const LENS_SIGMA = 27;
const LENS_CUTOFF_SQ = 64 * 64;
const LENS_INV_2S2 = 1 / (2 * LENS_SIGMA * LENS_SIGMA);
const LENS_PUSH = 3.2;
function dialData(fig) {
const fc = S.forecast;
if (!fc || !fig) return null;
const idx = Number(fig.dataset.night);
const night = idx >= 0 ? fc.nights[idx] : null;
if (!night || !night.hourly || night.hourly.length < 2 || night.noData || noNight(night)) return null;
return { night, tz: fc.location.timezone, hourly: night.hourly };
}
function formatHourReadout(h, tz) {
const clk = time(h.time, tz);
const cloud = typeof h.cloud === 'number' && isFinite(h.cloud) ? 'Cloud ' + Math.round(h.cloud) + '%' : 'Cloud –';
const moon = h.moonUp ? 'Moon up' : 'Moon down';
return clk + ' · ' + cloud + ' · ' + moon;
}
function ensureDots(fig) {
const svg = fig.querySelector('.dial-svg');
if (!svg) return null;
if (fig._dots && fig._dotsSvg === svg) return fig._dots;
const dots = [];
for (const el of svg.querySelectorAll('.dots circle')) {
const cx = parseFloat(el.getAttribute('cx')) || 0;
const cy = parseFloat(el.getAttribute('cy')) || 0;
const baseR = parseFloat(el.getAttribute('r')) || 0.75;
const isSpeck = el.classList.contains('d-speck');
const isOut = el.classList.contains('d-out');
el.style.transformOrigin = cx + 'px ' + cy + 'px';
dots.push({ el, cx, cy, baseR, isSpeck, isOut, minDist: 99, maxScale: 1, dirty: false });
}
const n = dots.length;
for (let i = 0; i < n; i++) {
const a = dots[i];
let best = 9999;
for (let j = 0; j < n; j++) {
if (i === j) continue;
const b = dots[j];
const dx = a.cx - b.cx, dy = a.cy - b.cy;
const d2 = dx * dx + dy * dy;
if (d2 < best) best = d2;
}
a.minDist = Math.sqrt(best);
const desired = a.isSpeck ? 2.65 : a.baseR < 1.8 ? 1.48 : 1.18;
const safeR = Math.max(a.baseR * 1.08, (a.minDist * (1 + LENS_PUSH / LENS_SIGMA * 0.7) - 1.35) / 2);
a.maxScale = Math.min(desired, safeR / a.baseR);
}
fig._dots = dots;
fig._dotsSvg = svg;
return dots;
}
function updateReadout(fig, t, hourIndex) {
const data = dialData(fig);
if (!data) return null;
const { hourly, tz } = data;
const t0 = +new Date(hourly[0].time);
const t1 = +new Date(hourly[hourly.length - 1].time);
const spanMs = Math.max(1, t1 - t0);
let idx = hourIndex;
let pos = t;
if (idx == null) {
const T = t0 + clamp(t, 0, 1) * spanMs;
idx = 0;
let best = Infinity;
for (let k = 0; k < hourly.length; k++) {
const d = Math.abs(+new Date(hourly[k].time) - T);
if (d < best) { best = d; idx = k; }
}
} else {
idx = clamp(idx, 0, hourly.length - 1);
pos = clamp((+new Date(hourly[idx].time) - t0) / spanMs, 0, 1);
}
const h = hourly[idx];
fig._hourIdx = idx;
const text = formatHourReadout(h, tz);
fig.setAttribute('aria-valuenow', String(idx));
fig.setAttribute('aria-valuetext', text);
const base = fig.nextElementSibling;
if (base && base.classList.contains('base')) {
base.classList.add('is-reading');
const out = base.querySelector('.read');
if (out && out.textContent !== text) out.textContent = text;
}
return pos;
}
function resetDots(fig) {
const dots = fig._dots;
if (!dots) return;
for (let i = 0; i < dots.length; i++) {
const d = dots[i];
if (d.dirty) {
d.el.style.transform = '';
d.el.style.opacity = '';
d.dirty = false;
}
}
}
function tickLens(fig) {
const L = fig._lens;
if (!L) return;
L.raf = 0;
if (!fig.isConnected) { resetDots(fig); return; }
const dots = ensureDots(fig);
const svg = fig.querySelector('.dial-svg');
const scan = svg && svg.querySelector('.scan');
L.x += (L.tx - L.x) * 0.20;
L.y += (L.ty - L.y) * 0.20;
L.s += (L.ts - L.s) * 0.20;
if (scan && L.s > 0.005) {
const a = Math.atan2(Math.max(0, GEOM.CY - L.y), L.x - GEOM.CX);
const t = clamp(1 - a / Math.PI, 0, 1);
scan.style.transform = 'rotate(' + ((t - 0.5) * 180).toFixed(2) + 'deg)';
}
if (dots) {
const lx = L.x, ly = L.y, ls = L.s;
for (let i = 0; i < dots.length; i++) {
const d = dots[i];
const dx = d.cx - lx, dy = d.cy - ly;
const d2 = dx * dx + dy * dy;
if (ls > 0.005 && d2 < LENS_CUTOFF_SQ) {
const w = Math.exp(-d2 * LENS_INV_2S2) * ls;
const sc = 1 + (d.maxScale - 1) * w;
let tx = 0, ty = 0;
if (d2 > 0.25) {
const dist = Math.sqrt(d2);
const push = LENS_PUSH * (dist / LENS_SIGMA) * w;
tx = (dx / dist) * push;
ty = (dy / dist) * push;
}
d.el.style.transform = 'translate(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px) scale(' + sc.toFixed(3) + ')';
if (d.isOut) d.el.style.opacity = (0.42 + 0.58 * w).toFixed(3);
d.dirty = true;
} else if (d.dirty) {
d.el.style.transform = '';
d.el.style.opacity = '';
d.dirty = false;
}
}
}
const settled = Math.abs(L.tx - L.x) < 0.15 && Math.abs(L.ty - L.y) < 0.15 && Math.abs(L.ts - L.s) < 0.004;
if (!settled) {
L.raf = requestAnimationFrame(() => tickLens(fig));
} else if (L.ts === 0) {
L.s = 0;
resetDots(fig);
}
}
function startLens(fig, tx, ty, t, hourIndex) {
fig.classList.add('is-scanning');
const pos = updateReadout(fig, t, hourIndex);
const svg = fig.querySelector('.dial-svg');
const scan = svg && svg.querySelector('.scan');
if (reducedMotion()) {
if (scan && pos != null) scan.style.transform = 'rotate(' + ((pos - 0.5) * 180).toFixed(2) + 'deg)';
return;
}
if (!fig._lens) fig._lens = { x: tx, y: ty, tx, ty, s: 0, ts: 1, raf: 0 };
const L = fig._lens;
if (L.s < 0.01) { L.x = tx; L.y = ty; }
L.tx = tx; L.ty = ty; L.ts = 1;
if (!L.raf) L.raf = requestAnimationFrame(() => tickLens(fig));
}
function clearScan(fig) {
if (!fig) return;
fig.classList.remove('is-scanning');
fig._hourIdx = null;
fig.setAttribute('aria-valuetext', 'Not reading');
const base = fig.nextElementSibling;
if (base && base.classList.contains('base')) {
base.classList.remove('is-reading');
const out = base.querySelector('.read');
if (out) out.textContent = '';
}
const L = fig._lens;
if (L) {
if (reducedMotion()) {
if (L.raf) { cancelAnimationFrame(L.raf); L.raf = 0; }
L.s = 0; L.ts = 0;
resetDots(fig);
} else if (L.s > 0.004) {
L.ts = 0;
if (!L.raf) L.raf = requestAnimationFrame(() => tickLens(fig));
}
}
}
function handleDialPointer(fig, clientX, clientY) {
if (!dialData(fig)) return;
const svg = fig.querySelector('.dial-svg');
if (!svg) return;
const rect = svg.getBoundingClientRect();
if (!rect.width || !rect.height) return;
const x = ((clientX - rect.left) / rect.width) * DIAL_W;
const y = ((clientY - rect.top) / rect.height) * DIAL_H;
const dx = x - GEOM.CX;
const dy = GEOM.CY - y;
const dist = Math.hypot(dx, dy);
if (dy < -8 || dist < GEOM.R0 - 20 || dist > GEOM.R_TICK + 24) {
clearScan(fig);
return;
}
const a = Math.atan2(Math.max(0, dy), dx);
const t = clamp(1 - a / Math.PI, 0, 1);
startLens(fig, x, y, t, null);
}
document.addEventListener('pointermove', (e) => {
const fig = e.target.closest ? e.target.closest('.dial[data-night]') : null;
if (!fig) return;
if (e.pointerType === 'touch' && !fig._touching) return;
handleDialPointer(fig, e.clientX, e.clientY);
}, { passive: true });
document.addEventListener('pointerdown', (e) => {
const fig = e.target.closest ? e.target.closest('.dial[data-night]') : null;
if (!fig || !dialData(fig)) return;
if (e.pointerType === 'touch') fig._touching = true;
handleDialPointer(fig, e.clientX, e.clientY);
}, { passive: true });
document.addEventListener('pointerup', () => {
for (const fig of document.querySelectorAll('.dial[data-night]')) fig._touching = false;
}, { passive: true });
document.addEventListener('pointerout', (e) => {
const fig = e.target.closest ? e.target.closest('.dial[data-night]') : null;
if (!fig) return;
if (e.relatedTarget && fig.contains(e.relatedTarget)) return;
fig._touching = false;
if (document.activeElement !== fig) clearScan(fig);
});
document.addEventListener('blur', (e) => {
if (e.target && e.target.classList && e.target.classList.contains('dial')) clearScan(e.target);
}, true);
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
} catch {  }
}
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
fc = await getForecast({ lat: place.lat, lon: place.lon, sky: skyFor(place), gear: S.settings.gear, seeing: false });
if (!fc || !fc.location || !Array.isArray(fc.nights) || !fc.nights.length) throw new Error('empty forecast');
} catch (err) {
failed = err && err.code === 'OFFLINE' ? 'offline' : 'service';
}
if (token !== S.req) return;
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
if (S.sel >= fc.nights.length) S.sel = 0;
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
function show(place, save) {
S.place = place;
if (save) { S.saved = place; store.set('place', place); }
S.viewing = !samePlace(S.saved, place);
if (!S.viewing) S.place = S.saved;
S.forecast = null; S.at = 0; S.error = null; S.sel = 0; S.why = false; S.outlook = false;
S.setup = { open: false, query: '', results: null, error: '', busy: '' };
if (!S.viewing) {
const c = store.get('forecast');
const fc = c && c.key === cacheKey(S.place) ? trim(c.forecast) : null;
if (fc) { S.forecast = fc; S.at = c.at || 0; }
}
S.draw = !!S.forecast;
writeUrl(S.place);
try { render(false); }
catch (err) {
if (!S.forecast) throw err;
S.forecast = null; S.at = 0; store.del('forecast');
render(false);
}
if (!S.forecast || Date.now() - S.at > FRESH_MS) load();
else S.status = 'ready';
}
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
function searchOptions() {
const lang = typeof navigator !== 'undefined' && typeof navigator.language === 'string' ? navigator.language : '';
return /^[a-z]{2,3}[-_][A-Za-z]{2}$/.test(lang) ? { countryHint: lang, fetch: placeFetch } : { fetch: placeFetch };
}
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
$('setup').scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
const r = document.querySelector('#setup input[name="' + (el && el.dataset.focus === 'sky' ? 'sky' : 'gear') + '"]:checked');
if (r) r.focus({ preventScroll: true });
},
'toggle-why'(el) {
S.why = !S.why;
const box = $('why');
if (!box) { renderMain(true); return; }
el.setAttribute('aria-expanded', S.why ? 'true' : 'false');
el.textContent = '[' + (S.why ? '–' : '+') + '] Why';
if (S.why) {
box.innerHTML = view.whyBody(S);
box.hidden = false;
drawAll();
triggerReveal(box);
} else {
box.hidden = true;
box.innerHTML = '';
}
},
'toggle-outlook'(el) {
S.outlook = !S.outlook;
const box = $('outlook-body');
if (!box) return;
el.setAttribute('aria-expanded', S.outlook ? 'true' : 'false');
el.textContent = '[' + (S.outlook ? '–' : '+') + '] Dark-moon weeks ahead';
if (S.outlook) {
box.innerHTML = view.outlookBody(S.forecast, S);
box.hidden = false;
drawAll();
triggerReveal(box);
} else {
box.hidden = true;
box.innerHTML = '';
}
},
'toggle-acc'(el) {
const open = el.getAttribute('aria-expanded') !== 'true';
const panel = $(el.getAttribute('aria-controls'));
el.setAttribute('aria-expanded', open ? 'true' : 'false');
const mk = el.querySelector('.acc-mark');
if (mk) mk.textContent = open ? '[–]' : '[+]';
if (panel) {
panel.classList.toggle('is-open', open);
panel.setAttribute('aria-hidden', open ? 'false' : 'true');
panel.inert = !open;
}
},
'pick-night'(el) {
pickNight(Number(el.dataset.index));
},
step(el) {
const dir = Number(el.dataset.dir);
if (dir) pickNight(S.sel + dir, { focusStep: dir });
},
'pick-place'(el) { const r = S.setup.results && S.setup.results[Number(el.dataset.index)]; if (r) show(r, true); },
locate,
retry() { S.error = null; load(); },
refresh() { if (S.place && S.status !== 'loading' && S.status !== 'refreshing') { S.error = null; load(); } },
ics(el) { downloadIcs(Number(el.dataset.index)); },
'toggle-theme'() {
const next = window.__starryTheme ? window.__starryTheme.toggle() : (document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
say(next === 'light' ? 'Light mode.' : 'Dark mode.');
},
async 'open-share'(el) {
if (!S.forecast || el.dataset.busy === '1') return;
el.dataset.busy = '1';
const idx = Number(el.dataset.index);
try {
const { openShareStudio } = await import('./share.js');
await openShareStudio(S.forecast, idx, S.place && S.place.name, el);
} catch {
say('Could not open share studio.');
} finally {
delete el.dataset.busy;
}
},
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
if (document.body.classList.contains('has-modal')) return;
if (e.key === 'Escape') {
if (S.place && S.setup.open) { actions['toggle-setup'](); return; }
if (document.activeElement && document.activeElement.classList.contains('dial')) {
clearScan(document.activeElement);
return;
}
}
if (document.activeElement && document.activeElement.classList.contains('dial')) {
const fig = document.activeElement;
const data = dialData(fig);
if (!data) return;
if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
e.preventDefault();
const max = data.hourly.length - 1;
const cur = fig._hourIdx;
let next;
if (e.key === 'Home') next = 0;
else if (e.key === 'End') next = max;
else if (cur == null) next = e.key === 'ArrowRight' ? 0 : max;
else next = clamp(cur + (e.key === 'ArrowRight' ? 1 : -1), 0, max);
const t0 = +new Date(data.hourly[0].time), t1 = +new Date(data.hourly[max].time);
const t = clamp((+new Date(data.hourly[next].time) - t0) / Math.max(1, t1 - t0), 0, 1);
const a = Math.PI * (1 - t), rMid = (GEOM.R0 + GEOM.R_TICK) * 0.46;
startLens(fig, GEOM.CX + rMid * Math.cos(a), GEOM.CY - rMid * Math.sin(a), t, next);
}
return;
}
if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.metaKey && !e.ctrlKey && !e.altKey) {
if (!S.forecast || S.setup.open) return;
const tag = e.target && e.target.tagName;
if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
e.preventDefault();
pickNight(S.sel + (e.key === 'ArrowRight' ? 1 : -1));
}
});
let swipeStart = null;
document.addEventListener('touchstart', (e) => {
if (!S.forecast || e.touches.length !== 1) { swipeStart = null; return; }
const t = e.touches[0];
if (!e.target.closest || !e.target.closest('#stage') || e.target.closest('.dial')) { swipeStart = null; return; }
swipeStart = { x: t.clientX, y: t.clientY, at: Date.now() };
}, { passive: true });
document.addEventListener('touchend', (e) => {
if (!swipeStart || !e.changedTouches.length) return;
const t = e.changedTouches[0];
const dx = t.clientX - swipeStart.x;
const dy = t.clientY - swipeStart.y;
const dt = Date.now() - swipeStart.at;
swipeStart = null;
if (dt < 700 && Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
pickNight(S.sel + (dx < 0 ? 1 : -1));
}
}, { passive: true });
let resizeW = innerWidth;
addEventListener('resize', () => { if (innerWidth !== resizeW) { resizeW = innerWidth; queueDraw(); syncNightSlider(false); } });
addEventListener('online', () => { if (S.place && S.error) { S.error = null; load(); } });
function tickAge() {
const up = $('updated');
if (up && S.forecast) up.textContent = 'Updated ' + view.age(S.at || S.forecast.generatedAt);
}
function checkFresh(returning) {
if (!S.place || !S.forecast || S.status === 'loading' || S.status === 'refreshing') return;
let tonight = null;
try { tonight = tonightDate(new Date(), S.forecast.location.timezone); } catch {  }
if (tonight && S.forecast.nights[0].date !== tonight) {
S.forecast = trim(S.forecast);
S.sel = 0; S.why = false; S.outlook = false;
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
async function boot() {
const settings = store.get('settings');
if (settings && GEARS.includes(settings.gear)) S.settings.gear = settings.gear;
if (settings && (settings.sky === 'auto' || SKIES.includes(settings.sky))) S.settings.sky = settings.sky;
S.saved = cleanPlace(store.get('place'));
const url = readUrl();
if (url.place) { show(url.place, false); return; }
if (url.q) {
S.place = { name: url.q, lat: 0, lon: 0 };
S.viewing = false; S.status = 'loading';
renderBar(); renderMain(false);
let results = [];
try { results = (await geocode(url.q, searchOptions())).map(cleanPlaceWithCountry).filter(Boolean); } catch { results = []; }
if (results.length) { const keepQ = location.search; show(results[0], false); try { history.replaceState(null, '', location.pathname + keepQ); } catch {  } return; }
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
scheduleMeteor();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {  }); });
}
