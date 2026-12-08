import { clamp, lerp, pad2, num, hm, time, span, pct, coords, dayLong, unsure, noNight, obscuredHours, shortName } from './util.js';
import { sampler, windowOf, moonSegsOf, starVisibility, GEOM } from './draw.js';

const W = 1200, H = 630;
const BG = '#0b0b0a', INK = '#ece8df', INK2 = '#a39f96', INK3 = '#807d76';
const LINE = '#2b2a28', LINE2 = '#3d3b38', SPECK = '#5c5954', ACCENT = '#ff4a1c', AURORA = '#c8ddd5';
const SANS = '"Geist", "Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO = '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace';

const VERDICT = {
  perfect:   { answer: 'Yes.',    label: 'PERFECT NIGHT' },
  nearly:    { answer: 'Mostly.', label: 'NEARLY PERFECT' },
  promising: { answer: 'Maybe.',  label: 'PROMISING' },
  poor:      { answer: 'No.',     label: 'STAY IN' }
};

function wrapLines(ctx, text, maxW, maxLines) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = cur + ' ' + words[i];
    if (ctx.measureText(next).width <= maxW) {
      cur = next;
    } else {
      lines.push(cur);
      cur = words[i];
      if (lines.length === maxLines - 1) {
        while (i + 1 < words.length) {
          const cand = cur + ' ' + words[i + 1];
          if (ctx.measureText(cand + '…').width > maxW) { cur += '…'; break; }
          cur = cand; i++;
        }
        break;
      }
    }
  }
  lines.push(cur);
  return lines.slice(0, maxLines);
}

function drawTracked(ctx, text, x, y, tracking, align = 'left') {
  const s = String(text || '');
  if (!tracking) {
    ctx.textAlign = align;
    ctx.fillText(s, x, y);
    return ctx.measureText(s).width;
  }
  const widths = [...s].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * Math.max(0, s.length - 1);
  let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  ctx.textAlign = 'left';
  for (let i = 0; i < s.length; i++) {
    ctx.fillText(s[i], cx, y);
    cx += widths[i] + tracking;
  }
  return total;
}

function drawVerdictMark(ctx, verdict, x, y) {
  ctx.save();
  ctx.font = '400 15px ' + MONO;
  ctx.fillStyle = INK3;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('[', x, y);
  const cx = x + 17;
  if (verdict === 'perfect') {
    ctx.beginPath(); ctx.arc(cx, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = ACCENT; ctx.fill();
  } else if (verdict === 'nearly') {
    ctx.beginPath(); ctx.arc(cx, y, 4.4, 0, Math.PI * 2);
    ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, y, 5, -Math.PI / 2, Math.PI / 2);
    ctx.fillStyle = ACCENT; ctx.fill();
  } else if (verdict === 'promising') {
    ctx.beginPath(); ctx.arc(cx, y, 4.4, 0, Math.PI * 2);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
  }
  ctx.fillStyle = INK3;
  ctx.fillText(']', x + 26, y);
  ctx.restore();
}

function drawStars(ctx, night, south, ox, oy, sc) {
  const vis = starVisibility(night);
  if (vis <= 0) return;
  let dHash = 0;
  const ds = (night && night.date) || 'first';
  for (let i = 0; i < ds.length; i++) dHash = (dHash * 31 + ds.charCodeAt(i)) % 999983;
  let seed = ((1337 * 7919 + dHash * 104729 + (south ? 49297 : 12347)) % 2147483646) + 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  const toX = (dx) => ox + (dx - GEOM.CX) * sc;
  const toY = (dy) => oy - (GEOM.CY - dy) * sc;

  const pts = [];
  for (const side of [0, 1]) {
    let made = 0;
    for (let tries = 0; tries < 90 && made < 3; tries++) {
      const x = side ? 244 + rnd() * 102 : 14 + rnd() * 102;
      const y = 8 + rnd() * 94;
      if (Math.hypot(x - GEOM.CX, GEOM.CY - y) < GEOM.R_TICK + 24) continue;
      if (pts.some((p) => Math.hypot(p[0] - x, p[1] - y) < 24)) continue;
      pts.push([x, y, 0.65 + rnd() * 0.35, side]);
      made++;
    }
  }

  ctx.save();
  // Constellation links
  for (const side of [0, 1]) {
    const sp = pts.filter((p) => p[3] === side).sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < sp.length - 1; i++) {
      ctx.beginPath();
      ctx.moveTo(toX(sp[i][0]), toY(sp[i][1]));
      ctx.lineTo(toX(sp[i + 1][0]), toY(sp[i + 1][1]));
      ctx.strokeStyle = INK;
      ctx.globalAlpha = vis * 0.16;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Bright orbital stars
  for (const [x, y, w] of pts) {
    const px = toX(x), py = toY(y);
    ctx.beginPath();
    ctx.arc(px, py, (3.8 + w * 1.3) * sc * 0.85, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.globalAlpha = vis * 0.36;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(px, py, (0.85 + w * 0.42) * sc * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.globalAlpha = vis * 0.94;
    ctx.fill();
  }

  // Dim field pinpoints
  let placed = 0;
  for (let tries = 0; tries < 110 && placed < 34; tries++) {
    const x = 8 + rnd() * (360 - 16);
    const y = 4 + rnd() * (172 - 20);
    const dCenter = Math.hypot(x - GEOM.CX, GEOM.CY - y);
    const inOuter = dCenter > GEOM.R_TICK + 20;
    const inInner = dCenter > 30 && dCenter < GEOM.R0 - 7 && Math.hypot(x - GEOM.CX, (GEOM.CY - 28) - y) > 27;
    if (!inOuter && !inInner) continue;
    ctx.beginPath();
    ctx.arc(toX(x), toY(y), (0.55 + rnd() * 0.48) * sc * 0.85, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.globalAlpha = vis * 0.56;
    ctx.fill();
    placed++;
  }
  ctx.restore();
}

function drawDial(ctx, night, tz, south, cx, cy, sc) {
  const hourly = night && night.hourly && night.hourly.length > 1 ? night.hourly : null;
  const S = hourly ? sampler(hourly, obscuredHours(night)) : null;
  const hollow = unsure(night);
  const sunUp = noNight(night);
  const win = sunUp ? null : windowOf(night, S);

  const pt = (r, t) => {
    const a = Math.PI * (1 - t);
    return [cx + r * sc * Math.cos(a), cy - r * sc * Math.sin(a)];
  };

  // 1. Stars
  drawStars(ctx, night, south, cx, cy, sc);

  // 2. Dot-matrix dome (36 cols x 9 rows)
  ctx.save();
  for (let r = 0; r < GEOM.ROWS; r++) {
    const rad = GEOM.R0 * Math.pow(GEOM.GROW, r);
    const gap = Math.PI * rad / GEOM.COLS;
    const layer = (r / (GEOM.ROWS - 1)) * 2;
    const n = r % 2 ? GEOM.COLS - 1 : GEOM.COLS;
    for (let c = 0; c < n; c++) {
      const t = (c + (r % 2 ? 1 : 0.5)) / GEOM.COLS;
      const [x, y] = pt(rad, t);
      let v = 0;
      if (S) {
        const s = S.at(t);
        const cloud = layer <= 1 ? lerp(s.low, s.mid, layer) : lerp(s.mid, s.high, layer - 1);
        const worst = Math.max(s.low, s.mid, s.high, s.total);
        v = (1 - cloud / 100) * (1 - worst / 100) * s.dark;
      }
      const inWin = win && t >= win[0] && t <= win[1];
      ctx.beginPath();
      if (v < 0.08) {
        const rr = Math.min(0.75, gap * 0.11) * sc;
        ctx.arc(x, y, rr, 0, Math.PI * 2);
        ctx.fillStyle = SPECK;
        ctx.globalAlpha = 1;
        ctx.fill();
      } else {
        const rr = gap * lerp(0.14, 0.40, v) * sc;
        ctx.globalAlpha = win && !inWin ? (hollow ? 0.5 : 0.42) : 1;
        if (hollow) {
          ctx.arc(x, y, Math.max(rr - 0.5 * sc, 1.2), 0, Math.PI * 2);
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        } else {
          ctx.arc(x, y, rr, 0, Math.PI * 2);
          ctx.fillStyle = INK;
          ctx.fill();
        }
      }
    }
  }
  ctx.restore();

  if (S) {
    // 3. Hour ticks & labels
    ctx.save();
    const first = hm(new Date(S.t0).toISOString(), tz);
    let T = S.t0 + ((60 - first.m) % 60) * 60000;
    let hour = (first.h + (first.m ? 1 : 0)) % 24;
    const majorTs = [];
    ctx.font = '400 16px ' + MONO;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (; T <= S.t1 + 1; T += 3600000, hour = (hour + 1) % 24) {
      const t = (T - S.t0) / (S.t1 - S.t0);
      const major = hour % 3 === 0;
      const a = pt(GEOM.R_TICK, t);
      const b = pt(GEOM.R_TICK + (major ? 4.5 : 2.3), t);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = major ? INK2 : LINE2;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (major && t > 0.035 && t < 0.965) {
        majorTs.push(t);
        const lp = pt(GEOM.R_TICK + 13.5, t);
        ctx.fillStyle = INK2;
        ctx.fillText(pad2(hour), lp[0], lp[1]);
      }
    }
    ctx.restore();

    // 4. Moon-up arc
    const segs = moonSegsOf(night, hourly, S);
    if (segs.length) {
      ctx.save();
      for (const sg of segs) {
        const a0 = Math.PI + sg[0] * Math.PI;
        const a1 = Math.PI + sg[1] * Math.PI;
        ctx.beginPath();
        ctx.arc(cx, cy, GEOM.R_MOON * sc, a0, a1, false);
        ctx.strokeStyle = INK2;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        for (const e of sg) {
          if (e > 0.001 && e < 0.999) {
            const q = pt(GEOM.R_MOON, e);
            ctx.beginPath(); ctx.arc(q[0], q[1], 3.8, 0, Math.PI * 2);
            ctx.fillStyle = BG; ctx.fill();
            ctx.strokeStyle = INK2; ctx.lineWidth = 1.3; ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    // 5. Aurora hairline wave
    const au = night && night.aurora;
    if (au && au.level && au.level !== 'none' && !sunUp) {
      ctx.save();
      const t0 = 0.24, t1 = 0.76, steps = 32;
      const drawWave = (offset, amp, phase, dash, alpha) => {
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const u = i / steps, t = lerp(t0, t1, u), env = Math.sin(u * Math.PI);
          const r = GEOM.R_AURORA + offset + env * amp * Math.sin(u * Math.PI * 5 + phase);
          const p = pt(r, t);
          if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        }
        ctx.setLineDash(dash);
        ctx.strokeStyle = AURORA;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      };
      const strong = au.level === 'likely';
      drawWave(0, 1.15, 0, [], strong ? 0.82 : 0.62);
      drawWave(2.1, -0.9, 1.1, [5, 5], strong ? 0.56 : 0.4);
      ctx.restore();
    }

    // 6. Orange best-window arc
    if (win) {
      ctx.save();
      const a0 = Math.PI + win[0] * Math.PI;
      const a1 = Math.PI + win[1] * Math.PI;
      ctx.beginPath();
      ctx.arc(cx, cy, GEOM.R_WIN * sc, a0, a1, false);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 3.2;
      if (hollow) ctx.setLineDash([4, 7]);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const e of win) {
        const p0 = pt(GEOM.R_WIN - 4.5, e), p1 = pt(GEOM.R_WIN + 4.5, e);
        ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
        ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.6; ctx.stroke();
      }
      ctx.restore();
    }

    // 7. ISS diamond marker
    const passes = Array.isArray(night.passes) ? night.passes : [];
    if (passes.length && !sunUp) {
      ctx.save();
      for (const pass of passes) {
        const iso = pass && (pass.peak || pass.start);
        if (!iso) continue;
        const t = clamp(S.pos(iso), 0.04, 0.96);
        const a = pt(GEOM.R_WIN + 4, t), b = pt(GEOM.R_TICK + 1, t), c = pt(GEOM.R_TICK, t);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        ctx.strokeStyle = INK2; ctx.lineWidth = 1.1; ctx.setLineDash([3, 3]); ctx.stroke();
        ctx.setLineDash([]);
        const d = 5.5;
        ctx.beginPath();
        ctx.moveTo(c[0], c[1] - d); ctx.lineTo(c[0] + d, c[1]);
        ctx.lineTo(c[0], c[1] + d); ctx.lineTo(c[0] - d, c[1]);
        ctx.closePath();
        ctx.fillStyle = BG; ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();

        let tLbl = t;
        if (majorTs.some((mt) => Math.abs(mt - tLbl) < 0.068)) {
          tLbl = clamp(tLbl + (tLbl < 0.5 ? -0.075 : 0.075), 0.06, 0.94);
        }
        const lp = pt(GEOM.R_TICK + 14.5, tLbl);
        ctx.font = '500 14px ' + MONO;
        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ISS ' + time(iso, tz), clamp(lp[0], 540, W - 70), Math.max(90, lp[1]));
      }
      ctx.restore();
    }
  }

  // 8. Dot-matrix Moon phase inside inner arch
  const mf = (night && night.factors && night.factors.moon) || {};
  const mcx = cx, mcy = cy - 28 * sc, rimR = 23.5 * sc, moonR = 19 * sc;
  ctx.save();
  ctx.beginPath(); ctx.arc(mcx, mcy, rimR, 0, Math.PI * 2);
  ctx.fillStyle = BG; ctx.fill();
  ctx.strokeStyle = LINE2; ctx.lineWidth = 1.2; ctx.stroke();
  if (typeof mf.phase === 'number') {
    const step = moonR / 5, cosP = Math.cos(2 * Math.PI * mf.phase), waxing = mf.phase < 0.5;
    for (let j = -5; j <= 5; j++) {
      for (let i = -5; i <= 5; i++) {
        const x = i / 5, y = j / 5;
        if (x * x + y * y > 1.02) continue;
        const edge = Math.sqrt(Math.max(0, 1 - y * y));
        const sx = (waxing ? x : -x) * (south ? -1 : 1);
        const lit = sx > cosP * edge + 0.001;
        ctx.beginPath();
        ctx.arc(mcx + i * step, mcy + j * step, lit ? step * 0.4 : step * 0.13, 0, Math.PI * 2);
        ctx.fillStyle = lit ? INK : SPECK;
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/**
 * Render a 1200x630 museum-grade Swiss "Tonight's Sky" share card on an offscreen canvas.
 */
export function renderShareCardCanvas(forecast, nightIndex = 0, placeName = '') {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const nights = (forecast && Array.isArray(forecast.nights)) ? forecast.nights : [];
  const night = nights[clamp(nightIndex, 0, Math.max(0, nights.length - 1))] || {};
  const loc = (forecast && forecast.location) || {};
  const tz = loc.timezone || 'UTC';
  const south = typeof loc.lat === 'number' && loc.lat < 0;
  const v = VERDICT[night.verdict] || VERDICT.poor;
  const hollow = unsure(night);

  // Ground
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // Top bar (y = 0..64)
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, 64.5); ctx.lineTo(W, 64.5); ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.font = '500 16px ' + MONO;
  ctx.fillStyle = INK;
  drawTracked(ctx, 'IS IT STARRY?', 56, 34, 1.4, 'left');

  const pName = shortName(placeName || loc.name || 'MY PLACE').toUpperCase();
  const co = coords(loc).toUpperCase();
  const dt = night.date ? dayLong(night.date).toUpperCase() : '';
  const metaRight = [pName, co, dt].filter(Boolean).join(' · ');
  ctx.font = '400 14px ' + MONO;
  ctx.fillStyle = INK2;
  drawTracked(ctx, metaRight, W - 56, 34, 1.1, 'right');

  // Right column: live dot-matrix dial
  drawDial(ctx, night, tz, south, 842, 514, 1.84);

  // Horizon hairline under dial
  ctx.strokeStyle = LINE;
  ctx.beginPath(); ctx.moveTo(0, 514.5); ctx.lineTo(W, 514.5); ctx.stroke();

  // Left column: verdict label + giant answer + window + summary + badges
  drawVerdictMark(ctx, night.verdict, 56, 114);
  ctx.font = '400 14px ' + MONO;
  ctx.fillStyle = INK2;
  ctx.textBaseline = 'middle';
  drawTracked(ctx, v.label, 98, 114, 1.3, 'left');

  // Huge answer
  const longWord = v.answer.length > 4;
  const ansSize = longWord ? 118 : 148;
  ctx.save();
  ctx.font = '500 ' + ansSize + 'px ' + SANS;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const ansY = longWord ? 242 : 254;
  if (hollow) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.strokeText(v.answer, 52, ansY);
  } else {
    ctx.fillStyle = night.verdict === 'poor' ? INK2 : INK;
    ctx.fillText(v.answer, 52, ansY);
  }
  ctx.restore();

  let curY = 294;

  // Best window
  if (night.window && !noNight(night)) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(56, curY); ctx.lineTo(74, curY);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2.5;
    if (hollow) ctx.setLineDash([3, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '400 13px ' + MONO;
    ctx.fillStyle = INK2;
    ctx.textBaseline = 'middle';
    drawTracked(ctx, hollow ? 'LIKELY WINDOW' : 'BEST WINDOW', 84, curY, 1.1, 'left');
    ctx.restore();

    curY += 30;
    const winStr = time(night.window.start, tz) + ' → ' + time(night.window.end, tz);
    const lenStr = span(night.window.start, night.window.end).toUpperCase();
    ctx.font = '500 26px ' + MONO;
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(winStr, 56, curY);
    const wW = ctx.measureText(winStr).width;
    ctx.font = '400 15px ' + MONO;
    ctx.fillStyle = INK3;
    drawTracked(ctx, lenStr, 56 + wW + 16, curY + 1, 1.0, 'left');
    curY += 38;
  } else {
    curY += 8;
  }

  // Plain-English summary
  ctx.font = '400 22px ' + SANS;
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const sumLines = wrapLines(ctx, night.summary || night.headline || '', 432, 3);
  for (const line of sumLines) {
    ctx.fillText(line, 56, curY);
    curY += 30;
  }

  // Compact Aurora / ISS badge pills if active
  const badges = [];
  if (night.aurora && night.aurora.level && night.aurora.level !== 'none') {
    const lbl = night.aurora.level === 'likely' ? 'AURORA LIKELY' : 'AURORA POSSIBLE';
    const kp = typeof night.aurora.kpMax === 'number' ? ' · KP ' + night.aurora.kpMax.toFixed(1) : '';
    badges.push({ text: lbl + kp, stroke: '#7b9c91', fill: AURORA });
  }
  if (Array.isArray(night.passes) && night.passes.length) {
    const p = night.passes[0];
    const clk = time(p.peak || p.start, tz);
    badges.push({ text: '◇ ISS ' + clk + ' · ' + p.maxAlt + '° ' + p.startDir + '→' + p.endDir, stroke: LINE2, fill: INK });
  }
  if (badges.length) {
    let bx = 56;
    const by = Math.max(curY + 8, 456);
    ctx.save();
    ctx.font = '400 13px ' + MONO;
    ctx.textBaseline = 'middle';
    for (const b of badges) {
      const tw = ctx.measureText(b.text).width + b.text.length * 0.8;
      const pw = tw + 20, ph = 28;
      if (bx + pw > 515) break;
      ctx.strokeStyle = b.stroke;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, pw, ph);
      ctx.fillStyle = b.fill;
      drawTracked(ctx, b.text, bx + 10, by + ph / 2 + 0.5, 0.8, 'left');
      bx += pw + 10;
    }
    ctx.restore();
  }

  // Dial horizon stats right under horizon line (y = 538)
  const h = night.hourly || [];
  const il = pct(night.factors && night.factors.moon && night.factors.moon.illumination);
  const dark = (night.factors && night.factors.darkness) || {};
  const setStr = night.sunset || dark.sunset || (h[0] && h[0].time);
  const riseStr = night.sunrise || dark.sunrise || (h.length > 1 && h[h.length - 1].time);
  ctx.font = '400 13px ' + MONO;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK2;
  if (setStr) drawTracked(ctx, 'SUNSET ' + time(setStr, tz), 564, 538, 1.0, 'left');
  if (il !== null) {
    ctx.fillStyle = INK;
    drawTracked(ctx, 'MOON ' + il + '%', 842, 538, 1.0, 'center');
  }
  ctx.fillStyle = INK2;
  if (riseStr) drawTracked(ctx, 'SUNRISE ' + time(riseStr, tz), 1120, 538, 1.0, 'right');

  // Bottom bar (y = 564..630)
  ctx.strokeStyle = LINE;
  ctx.beginPath(); ctx.moveTo(0, 564.5); ctx.lineTo(W, 564.5); ctx.stroke();

  const targets = Array.isArray(night.targets) ? night.targets.slice(0, 3) : [];
  if (targets.length) {
    let tx = 56;
    const ty = 597;
    ctx.font = '400 13px ' + MONO;
    ctx.textBaseline = 'middle';
    const maxTx = 965;
    for (let i = 0; i < targets.length; i++) {
      const tg = targets[i];
      const namePart = String(tg.name || '').toUpperCase();
      const catPart = tg.catalog && tg.catalog !== 'Planet' ? ' ' + String(tg.catalog).toUpperCase() : '';
      const peakPart = ' · ' + tg.peakTime + ' ' + String(tg.direction || '').toUpperCase();
      const sep = i > 0 ? '   /   ' : '';
      const estW = ctx.measureText(sep + namePart + catPart + peakPart).width * 1.07;
      if (tx + estW > maxTx && i > 0) break;
      if (sep) {
        ctx.fillStyle = LINE2;
        tx += drawTracked(ctx, sep, tx, ty, 0.8, 'left');
      }
      ctx.fillStyle = INK;
      tx += drawTracked(ctx, namePart, tx, ty, 0.8, 'left');
      ctx.fillStyle = INK2;
      tx += drawTracked(ctx, catPart + peakPart, tx, ty, 0.8, 'left');
    }
  } else {
    ctx.font = '400 14px ' + MONO;
    ctx.fillStyle = INK2;
    drawTracked(ctx, pName + (dt ? ' · ' + dt : ''), 56, 597, 1.1, 'left');
  }

  ctx.font = '500 15px ' + MONO;
  ctx.fillStyle = INK2;
  drawTracked(ctx, 'ISITSTARRY.COM', W - 56, 597, 1.3, 'right');

  return canvas;
}

function slug(s) {
  return String(s || 'sky').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'sky';
}

/**
 * Generate the PNG share card and share natively on mobile or download on desktop.
 */
export async function shareCard(forecast, nightIndex = 0, placeName = '') {
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const canvas = renderShareCardCanvas(forecast, nightIndex, placeName);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not encode share card PNG');

  const night = forecast && forecast.nights && forecast.nights[nightIndex];
  const locName = shortName(placeName || (forecast && forecast.location && forecast.location.name) || 'sky');
  const dateStr = (night && night.date) || 'tonight';
  const filename = 'isitstarry-' + slug(locName) + '-' + dateStr + '.png';

  const v = VERDICT[night && night.verdict] || VERDICT.poor;
  const title = v.answer + ' ' + locName + ' · Is it starry?';
  const text = (night && night.summary) || "Tonight's stargazing forecast from isitstarry.com";

  const isMobile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (isMobile && typeof File === 'function' && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title, text });
        return 'shared';
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return 'downloaded';
}
