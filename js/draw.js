/* Is it starry? — the drawings, as SVG strings.
   Same geometry, dots, moon and marks as the popup (design/popup.js), written
   as an ES module and made to scale: every function that draws at a variable
   size takes `k`, the number of CSS pixels per drawing unit, so text and
   hairlines stay the same weight on a phone and on a very wide screen.

   Reading the dial: a half-dome from dusk (left) to dawn (right).
   Each dot is a patch of sky: big = clear and dark, speck = cloud or twilight.
   Inner rows are low cloud, middle rows mid cloud, outer rows high cloud.
   Hollow dots = forecast too far out to trust.
   Orange arc = the best window. Thin outer arc = moon above the horizon. */

import { esc, clamp, lerp, f, pad2, num, hm, time, pct, unsure, noNight, obscuredHours, dateParts, addDays, daysBetween } from './util.js';

const darkness = (sunAlt) => Math.pow(clamp((-num(sunAlt, -30) - 4) / 14, 0, 1), 1.5);
const clear = (cloud) => { const c = 1 - clamp(num(cloud, 0), 0, 100) / 100; return c * c; };

function sampler(hourly, hidden) {

  if (hidden) hourly = hourly.map((h) => (hidden(h) ? { ...h, cloud: 100, cloudLow: 100, cloudMid: 100, cloudHigh: 100 } : h));
  const ts = hourly.map((h) => +new Date(h.time));
  const t0 = ts[0], t1 = ts[ts.length - 1], len = Math.max(1, t1 - t0);
  function at(t) {
    const T = t0 + clamp(t, 0, 1) * len;
    let i = 0;
    while (i < ts.length - 2 && ts[i + 1] < T) i++;
    const a = hourly[i], b = hourly[Math.min(i + 1, hourly.length - 1)];
    const k = ts[i + 1] > ts[i] ? clamp((T - ts[i]) / (ts[i + 1] - ts[i]), 0, 1) : 0;
    const mix = (key, d) => lerp(num(a[key], d), num(b[key], d), k);
    const total = mix('cloud', 0);
    return {
      low: mix('cloudLow', total), mid: mix('cloudMid', total), high: mix('cloudHigh', total),
      total, dark: darkness(mix('sunAlt', -30))
    };
  }
  return { t0, t1, at, pos: (iso) => (+new Date(iso) - t0) / len };
}

const usable = (night) => (night && night.hourly && night.hourly.length > 1 ? night.hourly : null);

function moonDots(cx, cy, R, phase, south) {
  const step = R / 5, c = Math.cos(2 * Math.PI * phase), waxing = phase < 0.5;
  let out = '';
  for (let j = -5; j <= 5; j++) {
    for (let i = -5; i <= 5; i++) {
      const x = i / 5, y = j / 5;
      if (x * x + y * y > 1.02) continue;
      const edge = Math.sqrt(Math.max(0, 1 - y * y));
      const sx = (waxing ? x : -x) * (south ? -1 : 1);
      const lit = sx > c * edge + 0.001;
      out += '<circle style="--m:' + (j + 5) + '" cx="' + f(cx + i * step) + '" cy="' + f(cy + j * step) + '" r="' +
             (lit ? f(step * 0.4) : f(step * 0.13)) + '" class="' + (lit ? 'm-lit' : 'm-dark') + '"/>';
    }
  }
  return out;
}

export function moon(phase, opts = {}) {
  const s = opts.size || 48, R = s / 2 - 4;
  return '<svg class="moon" viewBox="0 0 ' + s + ' ' + s + '" width="' + s + '" height="' + s + '" aria-hidden="true">' +
    moonDots(s / 2, s / 2, R, num(phase, 0), opts.south) + '</svg>';
}

function dome(S, g) {
  const cols = [];
  for (let c = 0; c < g.cols; c++) cols.push('');
  for (let r = 0; r < g.rows; r++) {
    const rad = g.r0 * Math.pow(g.grow, r), gap = Math.PI * rad / g.cols, layer = r / (g.rows - 1) * 2;
    const n = r % 2 ? g.cols - 1 : g.cols;
    for (let c = 0; c < n; c++) {
      const t = (c + (r % 2 ? 1 : 0.5)) / g.cols;
      const a = Math.PI * (1 - t);
      const x = g.cx + rad * Math.cos(a), y = g.cy - rad * Math.sin(a);
      let v = 0;
      if (S) {
        const s = S.at(t);
        const cloud = layer <= 1 ? lerp(s.low, s.mid, layer) : lerp(s.mid, s.high, layer - 1);

        const worst = Math.max(s.low, s.mid, s.high, s.total);
        v = (1 - cloud / 100) * (1 - worst / 100) * s.dark;
      }
      const inWin = g.win && t >= g.win[0] && t <= g.win[1];
      if (v < 0.08) {
        cols[c] += '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(Math.min(g.speck, gap * 0.11)) + '" class="d-speck"/>';
      } else {
        const rr = gap * lerp(0.14, 0.40, v);
        cols[c] += '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(g.hollow ? Math.max(rr - g.thin, g.speck + 0.05) : rr) +
                   '" class="' + (g.hollow ? 'd-hollow' : 'd-dot') + (g.win && !inWin ? ' d-out' : '') + '"/>';
      }
    }
  }
  return '<g class="dots">' + cols.map((c, i) => '<g class="col" style="--i:' + i + '">' + c + '</g>').join('') + '</g>';
}

function windowOf(night, S) {
  if (!night || !night.window || !S) return null;
  const w = [clamp(S.pos(night.window.start), 0, 1), clamp(S.pos(night.window.end), 0, 1)];
  return w[1] > w[0] ? w : null;
}

const CHART_N = [
  [[0.14, 0.14, 1], [0.11, 0.34, 0.85], [0.82, 0.14, 0.95], [0.91, 0.42, 0.8], [0.05, 0.56, 0.75], [0.74, 0.08, 0.7]], // Winter: Sirius, Rigel, Capella, Betelgeuse, Procyon, Aldebaran
  [[0.18, 0.14, 1], [0.85, 0.20, 0.9], [0.10, 0.46, 0.8], [0.92, 0.52, 0.75], [0.28, 0.09, 0.7]],                        // Spring: Arcturus, Spica, Regulus, Pollux, Castor
  [[0.16, 0.12, 1], [0.84, 0.15, 0.95], [0.90, 0.45, 0.9], [0.09, 0.48, 0.8], [0.73, 0.09, 0.75]],                       // Summer: Vega, Deneb, Altair, Arcturus, Antares
  [[0.82, 0.16, 1], [0.15, 0.22, 0.9], [0.91, 0.48, 0.85], [0.08, 0.52, 0.8], [0.26, 0.10, 0.75]]                        // Autumn: Deneb, Capella, Fomalhaut, Altair, Aldebaran
];
const CHART_S = [
  [[0.86, 0.16, 1], [0.16, 0.18, 0.95], [0.92, 0.48, 0.85], [0.08, 0.46, 0.8], [0.27, 0.09, 0.75]],                      // S-Summer: Canopus, Sirius, Achernar, Rigel, Procyon
  [[0.15, 0.14, 1], [0.84, 0.16, 0.95], [0.10, 0.50, 0.85], [0.91, 0.44, 0.8], [0.74, 0.09, 0.75]],                      // S-Autumn: Alpha Cen, Crux, Canopus, Spica, Hadar
  [[0.84, 0.14, 1], [0.16, 0.16, 0.95], [0.90, 0.46, 0.85], [0.09, 0.48, 0.8], [0.26, 0.09, 0.75]],                      // S-Winter: Antares, Alpha Cen, Altair, Crux, Vega
  [[0.17, 0.16, 1], [0.85, 0.18, 0.9], [0.09, 0.48, 0.85], [0.91, 0.50, 0.8], [0.73, 0.09, 0.75]]                        // S-Spring: Achernar, Fomalhaut, Canopus, Altair, Formalhaut
];

function starVisibility(night) {
  if (!night) return 0.28;                               // first-visit ghost sky: quiet hint
  if (noNight(night) || night.noData) return 0;          // sun up or no data
  const v = night.verdict;
  if (v === 'poor') return 0.04;                         // clouds/fog/rain hide the stars
  if (v === 'promising') return 0.28;
  const moon = (night.factors && night.factors.moon) || {};
  const moonWash = moon.upInWindow ? clamp(num(moon.illumination, 0), 0, 1) * 0.22 : 0;
  return v === 'perfect' ? Math.max(0.55, 0.88 - moonWash) : Math.max(0.32, 0.54 - moonWash);
}

function starField(night, south) {
  const vis = starVisibility(night);
  if (vis <= 0) return '';
  const m = night && night.date ? dateParts(night.date).m : new Date().getUTCMonth();
  const season = m === 11 || m <= 1 ? 0 : m <= 4 ? 1 : m <= 7 ? 2 : 3;
  const bright = (south ? CHART_S : CHART_N)[season];
  let out = '';

  bright.forEach(([nx, ny, w], idx) => {
    const x = 10 + nx * (DIAL_W - 20), y = 8 + ny * (DIAL_H - 28);
    const arm = 2.4 + w * 1.4;
    const tw = idx % 2 === 0 ? ' st-tw' : '';
    const dur = (5.4 + (idx % 3) * 1.1).toFixed(1);
    const del = (idx * 0.9).toFixed(1);
    out += '<g class="st-bright' + tw + '" style="--sd:' + dur + 's;--sl:' + del + 's">' +
      '<line x1="' + f(x - arm) + '" y1="' + f(y) + '" x2="' + f(x + arm) + '" y2="' + f(y) + '"/>' +
      '<line x1="' + f(x) + '" y1="' + f(y - arm) + '" x2="' + f(x) + '" y2="' + f(y + arm) + '"/>' +
      '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(0.65 + w * 0.35) + '"/></g>';
  });

  let seed = (season + 1) * 9301 + (south ? 49297 : 12347);
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  let placed = 0;
  for (let tries = 0; tries < 90 && placed < 30; tries++) {
    const x = 8 + rnd() * (DIAL_W - 16);
    const y = 6 + rnd() * (DIAL_H - 22);
    const dCenter = Math.hypot(x - CX, CY - y);

    const inOuterSky = dCenter > R_TICK + 18;
    const inInnerArch = dCenter > 30 && dCenter < R0 - 7 && Math.hypot(x - CX, (CY - 28) - y) > 27;
    if (!inOuterSky && !inInnerArch) continue;
    const r = 0.45 + rnd() * 0.48;
    const tw = placed % 5 === 0 ? ' st-tw' : '';
    const dur = (5.2 + rnd() * 2.4).toFixed(1);
    const del = (rnd() * 4.5).toFixed(1);
    out += '<circle class="st-dim' + tw + '" style="--sd:' + dur + 's;--sl:' + del + 's" cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(r) + '"/>';
    placed++;
  }
  return '<g class="stars" style="--star-vis:' + f(vis) + '" aria-hidden="true">' + out + '</g>';
}

const COLS = 36, ROWS = 9, R0 = 60, GROW = 1 + Math.PI / COLS;
const CX = 180, CY = 172, R_WIN = 130, R_MOON = 139, R_TICK = 146;
export const GEOM = { CX, CY, R0, R_TICK, COLS };
export const DIAL_W = 360, DIAL_H = 172;

export function dial(night, tz, opts = {}) {
  const k = Math.max(0.5, opts.k || 1);
  const grow = 0.6 + 0.4 * k;
  const u = grow / k;
  const hourly = usable(night);
  const S = hourly ? sampler(hourly, obscuredHours(night)) : null;
  const hollow = unsure(night);
  const sunUp = noNight(night);
  const win = sunUp ? null : windowOf(night, S);
  const pt = (r, t) => { const a = Math.PI * (1 - t); return [CX + r * Math.cos(a), CY - r * Math.sin(a)]; };
  const arc = (r, ta, tb) => {
    const a = pt(r, ta), b = pt(r, tb);
    return 'M' + f(a[0]) + ' ' + f(a[1]) + 'A' + r + ' ' + r + ' 0 0 1 ' + f(b[0]) + ' ' + f(b[1]);
  };

  let o = starField(night, !!opts.south) +
    dome(S, { cols: COLS, rows: ROWS, r0: R0, grow: GROW, cx: CX, cy: CY, win, hollow, speck: 0.75, thin: 0.5 * u });

  if (S) {

    const first = hm(new Date(S.t0).toISOString(), tz);
    let T = S.t0 + ((60 - first.m) % 60) * 60000, hour = (first.h + (first.m ? 1 : 0)) % 24;
    const rLabel = R_TICK + 5 * u + 9 / k;
    let ticks = '', labels = '';
    for (; T <= S.t1 + 1; T += 3600000, hour = (hour + 1) % 24) {
      const t = (T - S.t0) / (S.t1 - S.t0);
      const major = hour % 3 === 0;
      const a = pt(R_TICK, t), b = pt(R_TICK + (major ? 5 : 2.5) * u, t);
      ticks += '<line x1="' + f(a[0]) + '" y1="' + f(a[1]) + '" x2="' + f(b[0]) + '" y2="' + f(b[1]) + '" class="' + (major ? 'tick major' : 'tick') + '" style="--i:' + f(t * COLS) + '"/>';
      if (major && t > 0.035 && t < 0.965) {
        const p = pt(rLabel, t);
        labels += '<text x="' + f(p[0]) + '" y="' + f(p[1]) + '" class="t-hour" style="--i:' + f(t * COLS) + '">' + pad2(hour) + '</text>';
      }
    }
    o += ticks + labels;

    const mf = (night.factors && night.factors.moon) || {};
    if (!sunUp) {
      const pos = hourly.map((h) => S.pos(h.time));
      const segs = [];
      let open = null;
      const snap = (mid, iso) => {
        if (!iso) return mid;
        const q = S.pos(iso), step = 1 / (hourly.length - 1);
        return Math.abs(q - mid) <= step ? clamp(q, 0, 1) : mid;
      };
      for (let i = 0; i < hourly.length; i++) {
        const up = !!hourly[i].moonUp;
        if (up && open === null) open = i === 0 ? 0 : snap((pos[i - 1] + pos[i]) / 2, mf.rise);
        if (!up && open !== null) { segs.push([open, snap((pos[i - 1] + pos[i]) / 2, mf.set)]); open = null; }
      }
      if (open !== null) segs.push([open, 1]);
      for (const sg of segs) {
        if (sg[1] - sg[0] < 0.01) continue;
        o += '<path d="' + arc(R_MOON, sg[0], sg[1]) + '" class="moon-arc"/>';
        for (const e of sg) {
          if (e > 0.001 && e < 0.999) {
            const q = pt(R_MOON, e);
            o += '<circle cx="' + f(q[0]) + '" cy="' + f(q[1]) + '" r="' + f(2.5 * u) + '" class="moon-end"/>';
          }
        }
      }
    }

    if (win) {

      const arcLen = Math.max(1, R_WIN * Math.PI * (win[1] - win[0]) + 2);
      o += '<path d="' + arc(R_WIN, win[0], win[1]) + '" class="win' + (hollow ? ' win-unsure' : '') + '"' +
        (hollow ? '' : ' style="--len:' + f(arcLen) + '"') + '/>';
      win.forEach((e, i) => {
        const a = pt(R_WIN - 5 * u, e), b = pt(R_WIN + 5 * u, e);
        o += '<line x1="' + f(a[0]) + '" y1="' + f(a[1]) + '" x2="' + f(b[0]) + '" y2="' + f(b[1]) + '" class="win-end win-' + (i ? 'b' : 'a') + '"/>';
      });
    }

    if (typeof mf.phase === 'number') {
      o += '<circle cx="' + CX + '" cy="' + (CY - 28) + '" r="23.5" class="moon-rim"/>';
      o += '<g class="moon-dots">' + moonDots(CX, CY - 28, 19, mf.phase, opts.south) + '</g>';
    }
  } else {
    o += '<circle cx="' + CX + '" cy="' + (CY - 28) + '" r="23.5" class="moon-rim"/>';
  }

  if (S && !sunUp) o += '<line class="scan" x1="' + CX + '" y1="' + (CY - R0 + 7) + '" x2="' + CX + '" y2="' + (CY - R_TICK - 1) + '"/>';

  const label = night ? 'The night from sunset to sunrise. ' + (night.summary || '') : 'An empty night dial: no forecast yet';
  return '<svg class="dial-svg" viewBox="0 0 ' + DIAL_W + ' ' + DIAL_H + '" style="--k:' + f(k) + ';--g:' + f(grow) +
    '" role="img" aria-label="' + esc(label) + '">' + o + '</svg>';
}

const MINI = { cols: 20, rows: 6, r0: 24, grow: 1 + Math.PI / 20, cx: 60, cy: 59, speck: 0.5 };

export function mini(night) {
  const hourly = usable(night);
  const S = hourly ? sampler(hourly, obscuredHours(night)) : null;
  const hollow = unsure(night);
  const win = noNight(night) ? null : windowOf(night, S);
  let o = dome(S, { ...MINI, win, hollow, thin: 0.3 });
  if (win) {
    const r = 56;
    const pt = (t) => { const a = Math.PI * (1 - t); return f(MINI.cx + r * Math.cos(a)) + ' ' + f(MINI.cy - r * Math.sin(a)); };
    o += '<path d="M' + pt(win[0]) + 'A' + r + ' ' + r + ' 0 0 1 ' + pt(win[1]) + '" class="win' + (hollow ? ' win-unsure' : '') + '"/>';
  }
  return '<svg class="mini" viewBox="0 0 120 60" aria-hidden="true">' + o + '</svg>';
}

export function mark(verdict) {
  let inner = '';
  if (verdict === 'perfect') inner = '<circle cx="6" cy="6" r="4.5" class="mk-fill"/>';
  else if (verdict === 'nearly') inner = '<circle cx="6" cy="6" r="3.9" class="mk-ring-a"/><path d="M6 1.5a4.5 4.5 0 0 1 0 9z" class="mk-fill"/>';
  else if (verdict === 'promising') inner = '<circle cx="6" cy="6" r="3.9" class="mk-ring"/>';
  return box(inner);
}

export function box(inner) {
  return '<span class="mark" aria-hidden="true"><i class="br">[</i><svg viewBox="0 0 12 12" width="12" height="12">' + (inner || '') + '</svg><i class="br">]</i></span>';
}
export const BOX_ON = '<circle cx="6" cy="6" r="3.5" class="mk-ink"/>';
export const BOX_HERE = '<circle cx="6" cy="6" r="4" class="mk-line"/><path d="M6 0v3.5M6 8.5V12M0 6h3.5M8.5 6H12" class="mk-line"/>';

export function strip(night) {
  const h = usable(night), N = 12;
  if (!h) return '<svg class="strip" viewBox="0 0 96 12" width="96" height="12" aria-hidden="true"></svg>';
  const S = sampler(h, obscuredHours(night)), hollow = unsure(night);
  const win = noNight(night) ? null : (night.window ? [S.pos(night.window.start), S.pos(night.window.end)] : null);
  let o = '';
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N, s = S.at(t);
    const v = clear(Math.max(s.total, s.low, s.mid, s.high)) * s.dark;
    const x = 4 + i * 8;
    if (v < 0.08) o += '<circle style="--j:' + i + '" cx="' + x + '" cy="6" r="0.75" class="d-speck"/>';
    else {
      const r = lerp(1.1, 3.1, v), inWin = win && t >= win[0] - 0.02 && t <= win[1] + 0.02;
      o += '<circle style="--j:' + i + '" cx="' + x + '" cy="6" r="' + f(hollow ? r - 0.5 : r) + '" class="' + (hollow ? 'd-hollow' : 'd-dot') + (win && !inWin ? ' d-out' : '') + '"/>';
    }
  }
  return '<svg class="strip" viewBox="0 0 96 12" width="96" height="12" aria-hidden="true">' + o + '</svg>';
}

export function ghostStrip() {
  let o = '';
  for (let i = 0; i < 12; i++) o += '<circle cx="' + (4 + i * 8) + '" cy="6" r="0.75" class="d-speck"/>';
  return '<svg class="strip" viewBox="0 0 96 12" width="96" height="12" aria-hidden="true">' + o + '</svg>';
}

export function pips(score) {
  if (typeof score !== 'number' || !isFinite(score)) return '<span class="pips pips-none"></span>';
  const n = clamp(Math.round(score / 20), 0, 5);
  let o = '';
  for (let i = 0; i < 5; i++) o += '<i class="' + (i < n ? 'on' : '') + '"></i>';
  return '<span class="pips" title="' + Math.round(score) + ' / 100" aria-label="' + n + ' out of 5">' + o + '</span>';
}

export function hourGrid(night, tz, width) {
  const h = usable(night);
  if (!h) return '';
  const n = h.length, x0 = 50, W = Math.round(clamp(width || 328, 280, 720)), run = W - x0 - 10, step = run / (n - 1);
  const rowsY = { high: 12, mid: 30, low: 48, moon: 70 }, hollow = unsure(night), hidden = obscuredHours(night);
  const maxR = Math.min(5.5, step * 0.36);
  let o = '';
  for (const r of [['High', 'high'], ['Mid', 'mid'], ['Low', 'low'], ['Moon', 'moon']]) {
    o += '<text x="0" y="' + rowsY[r[1]] + '" class="t-base" dominant-baseline="central">' + r[0].toUpperCase() + '</text>';
  }
  o += '<line x1="0" y1="59" x2="' + W + '" y2="59" class="hair"/>';
  const every = n <= 9 ? 1 : step * 3 < 34 ? 6 : 3;   // keep hour labels from touching on narrow screens
  for (let i = 0; i < n; i++) {
    const x = x0 + i * step;
    const d = hidden(h[i]) ? 0 : darkness(h[i].sunAlt), t = hm(h[i].time, tz);
    for (const r of [['cloudHigh', 'high'], ['cloudMid', 'mid'], ['cloudLow', 'low']]) {
      const v = clear(num(h[i][r[0]], num(h[i].cloud, 0))) * d;
      if (v < 0.08) o += '<circle cx="' + f(x) + '" cy="' + rowsY[r[1]] + '" r="0.8" class="d-speck"/>';
      else {
        const rr = lerp(1.4, maxR, v);
        o += '<circle cx="' + f(x) + '" cy="' + rowsY[r[1]] + '" r="' + f(hollow ? rr - 0.5 : rr) + '" class="' + (hollow ? 'd-hollow' : 'd-dot') + '"/>';
      }
    }
    if (h[i].moonUp) o += '<circle cx="' + f(x) + '" cy="' + rowsY.moon + '" r="3" class="moon-end"/>';
    else o += '<circle cx="' + f(x) + '" cy="' + rowsY.moon + '" r="0.8" class="d-speck"/>';
    if (every === 1 || t.h % every === 0) {
      o += '<line x1="' + f(x) + '" y1="82" x2="' + f(x) + '" y2="87" class="tick major"/>';
      o += '<text x="' + f(x) + '" y="98" class="t-hour">' + pad2(t.h) + '</text>';
    } else o += '<line x1="' + f(x) + '" y1="82" x2="' + f(x) + '" y2="85" class="tick"/>';
  }
  if (night.window && !noNight(night)) {
    const S = sampler(h);
    const a = x0 + clamp(S.pos(night.window.start), 0, 1) * run, b = x0 + clamp(S.pos(night.window.end), 0, 1) * run;
    o += '<path d="M' + f(a) + ' 77v5H' + f(b) + 'v-5" class="win' + (hollow ? ' win-unsure' : '') + '"/>';
  }
  return '<svg class="hours" viewBox="0 0 ' + W + ' 106" width="' + W + '" height="106" role="img" aria-label="Hour by hour: clear sky by cloud layer, and when the moon is up">' + o + '</svg>';
}

export function darkWeeks(outlook, today, width) {
  const ranges = (outlook || []).filter((r) => r && /^\d{4}-\d{2}-\d{2}$/.test(r.from) && /^\d{4}-\d{2}-\d{2}$/.test(r.to));
  if (!ranges.length) return '';
  const W = Math.round(clamp(width || 328, 280, 900)), x0 = 44, pitch = (W - x0 - 6) / 30, rowH = 20, top = 26;
  const start = dateParts(today || ranges[0].from);
  const last = dateParts(ranges[ranges.length - 1].to);
  const months = [];
  for (let y = start.y, m = start.m; (y < last.y || (y === last.y && m <= last.m)) && months.length < 4; m === 11 ? (m = 0, y++) : m++) {
    months.push({ y, m });
  }
  const strength = (iso) => {
    for (const r of ranges) {
      if (iso < r.from || iso > r.to) continue;
      const m = /(\d{4}-\d{2}-\d{2})/.exec(r.note || '');
      const len = Math.max(1, daysBetween(r.from, r.to));
      const mid = m ? m[1] : addDays(r.from, Math.round(len / 2));
      return clamp(1 - Math.abs(daysBetween(mid, iso)) / (len / 2 + 1), 0.15, 1);
    }
    return 0;
  };
  let o = '';
  for (const d of [1, 8, 15, 22, 29]) {
    o += '<text x="' + f(x0 + (d - 1) * pitch) + '" y="8" class="t-hour">' + pad2(d) + '</text>';
    o += '<line x1="' + f(x0 + (d - 1) * pitch) + '" y1="15" x2="' + f(x0 + (d - 1) * pitch) + '" y2="19" class="tick major"/>';
  }
  months.forEach((mo, row) => {
    const y = top + row * rowH + rowH / 2;
    const name = dateParts(mo.y + '-' + pad2(mo.m + 1) + '-01').mon.toUpperCase();
    o += '<text x="0" y="' + y + '" class="t-base" dominant-baseline="central">' + name + '</text>';
    const days = new Date(Date.UTC(mo.y, mo.m + 1, 0)).getUTCDate();
    for (let d = 1; d <= days; d++) {
      const iso = mo.y + '-' + pad2(mo.m + 1) + '-' + pad2(d);
      const x = x0 + (d - 1) * pitch;
      if (today && iso < today) continue;
      const s = strength(iso);
      if (s > 0) o += '<circle cx="' + f(x) + '" cy="' + y + '" r="' + f(lerp(1.5, Math.min(5, pitch * 0.34), s)) + '" class="d-dot"/>';
      else o += '<circle cx="' + f(x) + '" cy="' + y + '" r="0.8" class="d-speck"/>';
      if (today && iso === today) o += '<path d="M' + f(x) + ' ' + (y + 6) + 'v4" class="tick major"/>';
    }
  });
  const H = top + months.length * rowH + 4;
  return '<svg class="months" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H +
    '" role="img" aria-label="The next months, one dot per night. Big dots are nights when the Moon is out of the way.">' + o + '</svg>';
}
