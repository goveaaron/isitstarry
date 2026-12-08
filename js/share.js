import { clamp, lerp, pad2, num, hm, time, span, pct, coords, dayShort, dayLong, daysBetween, unsure, noNight, obscuredHours, shortName, dateParts } from './util.js';
import { sampler, windowOf, moonSegsOf, starVisibility, GEOM } from './draw.js';

const SANS = '"Geist", "Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO = '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace';

export const FORMATS = [
  { id: 'stories',   label: 'Stories (9:16)',   ratio: '9x16', w: 1080, h: 1920 },
  { id: 'post',      label: 'Post (4:5)',       ratio: '4x5',  w: 1080, h: 1350 },
  { id: 'square',    label: 'Square (1:1)',     ratio: '1x1',  w: 1080, h: 1080 },
  { id: 'landscape', label: 'Landscape (16:9)', ratio: '16x9', w: 1920, h: 1080 }
];

export const THEMES = [
  {
    id: 'observatory', name: 'Observatory',
    bg: '#0B0B0A', surface: '#141413', ink: '#EDEBE4', ink2: '#A39F96', ink3: '#7D7A73',
    line: '#2B2A28', line2: '#3D3B38', speck: '#5C5954', accent: '#FF4A1C',
    aurora: '#C8DDD5', auroraBorder: '#7B9C91'
  },
  {
    id: 'almanac', name: 'Almanac',
    bg: '#F2EDE3', surface: '#E8E1D3', ink: '#141310', ink2: '#5A564D', ink3: '#635E55',
    line: '#D2CBBF', line2: '#A69F92', speck: '#A09A8E', accent: '#D93D16',
    aurora: '#1E5C4E', auroraBorder: '#2E6F60'
  },
  {
    id: 'midnight', name: 'Midnight',
    bg: '#0A1120', surface: '#111B30', ink: '#EBF0FA', ink2: '#9AA8C4', ink3: '#6E7D9B',
    line: '#1D2B47', line2: '#2D3F63', speck: '#485B7F', accent: '#FF4A1C',
    aurora: '#AEE6D8', auroraBorder: '#5C9A8C'
  },
  {
    id: 'redlight', name: 'Red Light',
    bg: '#0B0808', surface: '#150F0F', ink: '#D9483B', ink2: '#A63A30', ink3: '#8C3129',
    line: '#2B1412', line2: '#421E1B', speck: '#572420', accent: '#FF4A1C',
    aurora: '#D96B52', auroraBorder: '#8C3129'
  }
];

export const SLIDES = [
  { id: 'tonight', num: '01', label: '01. Tonight',  title: 'TONIGHT' },
  { id: 'targets', num: '02', label: '02. Targets',  title: 'TARGETS' },
  { id: 'week',    num: '03', label: '03. The Week', title: 'THE WEEK' }
];

const VERDICT = {
  perfect:   { answer: 'Yes.',    label: 'PERFECT NIGHT' },
  nearly:    { answer: 'Mostly.', label: 'NEARLY PERFECT' },
  promising: { answer: 'Maybe.',  label: 'PROMISING' },
  poor:      { answer: 'No.',     label: 'STAY IN' }
};

function getFormat(id) { return FORMATS.find((f) => f.id === id) || FORMATS[0]; }
function getTheme(id) { return THEMES.find((t) => t.id === id) || THEMES[0]; }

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

function measureTracked(ctx, text, tracking) {
  const s = String(text || '');
  if (!s.length) return 0;
  if (!tracking) return ctx.measureText(s).width;
  let w = 0;
  for (const ch of s) w += ctx.measureText(ch).width;
  return w + tracking * Math.max(0, s.length - 1);
}

function drawVerdictMark(ctx, T, verdict, x, y, scale = 1) {
  ctx.save();
  const fs = Math.round(16 * scale);
  ctx.font = '400 ' + fs + 'px ' + MONO;
  ctx.fillStyle = T.ink3;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('[', x, y);
  const cx = x + 18 * scale;
  const r = 5.2 * scale;
  if (verdict === 'perfect') {
    ctx.beginPath(); ctx.arc(cx, y, r, 0, Math.PI * 2);
    ctx.fillStyle = T.accent; ctx.fill();
  } else if (verdict === 'nearly') {
    ctx.beginPath(); ctx.arc(cx, y, r * 0.88, 0, Math.PI * 2);
    ctx.strokeStyle = T.accent; ctx.lineWidth = 1.5 * scale; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, y, r, -Math.PI / 2, Math.PI / 2);
    ctx.fillStyle = T.accent; ctx.fill();
  } else if (verdict === 'promising') {
    ctx.beginPath(); ctx.arc(cx, y, r * 0.88, 0, Math.PI * 2);
    ctx.strokeStyle = T.ink; ctx.lineWidth = 1.5 * scale; ctx.stroke();
  }
  ctx.fillStyle = T.ink3;
  ctx.fillText(']', x + 28 * scale, y);
  ctx.restore();
  return 40 * scale;
}

function drawMoonDisc(ctx, T, phase, south, mcx, mcy, rimR, moonR) {
  ctx.save();
  ctx.beginPath(); ctx.arc(mcx, mcy, rimR, 0, Math.PI * 2);
  ctx.fillStyle = T.bg; ctx.fill();
  ctx.strokeStyle = T.line2; ctx.lineWidth = Math.max(1.2, rimR * 0.032); ctx.stroke();
  if (typeof phase === 'number') {
    const step = moonR / 5, cosP = Math.cos(2 * Math.PI * phase), waxing = phase < 0.5;
    for (let j = -5; j <= 5; j++) {
      for (let i = -5; i <= 5; i++) {
        const x = i / 5, y = j / 5;
        if (x * x + y * y > 1.02) continue;
        const edge = Math.sqrt(Math.max(0, 1 - y * y));
        const sx = (waxing ? x : -x) * (south ? -1 : 1);
        const lit = sx > cosP * edge + 0.001;
        ctx.beginPath();
        ctx.arc(mcx + i * step, mcy + j * step, lit ? step * 0.4 : step * 0.14, 0, Math.PI * 2);
        ctx.fillStyle = lit ? T.ink : T.speck;
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawStars(ctx, T, night, south, ox, oy, sc) {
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
  for (const side of [0, 1]) {
    const sp = pts.filter((p) => p[3] === side).sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < sp.length - 1; i++) {
      ctx.beginPath();
      ctx.moveTo(toX(sp[i][0]), toY(sp[i][1]));
      ctx.lineTo(toX(sp[i + 1][0]), toY(sp[i + 1][1]));
      ctx.strokeStyle = T.ink;
      ctx.globalAlpha = vis * 0.16;
      ctx.lineWidth = Math.max(1, 0.6 * sc);
      ctx.stroke();
    }
  }

  for (const [x, y, w] of pts) {
    const px = toX(x), py = toY(y);
    ctx.beginPath();
    ctx.arc(px, py, (3.8 + w * 1.3) * sc * 0.85, 0, Math.PI * 2);
    ctx.strokeStyle = T.ink;
    ctx.globalAlpha = vis * 0.38;
    ctx.lineWidth = Math.max(1.1, 0.65 * sc);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(px, py, (0.85 + w * 0.42) * sc * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = T.ink;
    ctx.globalAlpha = vis * 0.94;
    ctx.fill();
  }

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
    ctx.fillStyle = T.ink;
    ctx.globalAlpha = vis * 0.54;
    ctx.fill();
    placed++;
  }
  ctx.restore();
}

function drawDial(ctx, T, night, tz, south, cx, cy, sc, showAuroraIss, bounds) {
  const hourly = night && night.hourly && night.hourly.length > 1 ? night.hourly : null;
  const S = hourly ? sampler(hourly, obscuredHours(night)) : null;
  const hollow = unsure(night);
  const sunUp = noNight(night);
  const win = sunUp ? null : windowOf(night, S);

  const pt = (r, t) => {
    const a = Math.PI * (1 - t);
    return [cx + r * sc * Math.cos(a), cy - r * sc * Math.sin(a)];
  };

  drawStars(ctx, T, night, south, cx, cy, sc);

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
        ctx.fillStyle = T.speck;
        ctx.globalAlpha = 1;
        ctx.fill();
      } else {
        const rr = gap * lerp(0.14, 0.40, v) * sc;
        ctx.globalAlpha = win && !inWin ? (hollow ? 0.5 : 0.42) : 1;
        if (hollow) {
          ctx.arc(x, y, Math.max(rr - 0.5 * sc, 1.2), 0, Math.PI * 2);
          ctx.strokeStyle = T.ink;
          ctx.lineWidth = Math.max(1.3, 0.85 * sc);
          ctx.stroke();
        } else {
          ctx.arc(x, y, rr, 0, Math.PI * 2);
          ctx.fillStyle = T.ink;
          ctx.fill();
        }
      }
    }
  }
  ctx.restore();

  if (S) {
    // Hour ticks & labels
    ctx.save();
    const first = hm(new Date(S.t0).toISOString(), tz);
    let Tm = S.t0 + ((60 - first.m) % 60) * 60000;
    let hour = (first.h + (first.m ? 1 : 0)) % 24;
    const majorTs = [];
    const tickFont = Math.max(14, Math.round(9.2 * sc));
    ctx.font = '400 ' + tickFont + 'px ' + MONO;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (; Tm <= S.t1 + 1; Tm += 3600000, hour = (hour + 1) % 24) {
      const t = (Tm - S.t0) / (S.t1 - S.t0);
      const major = hour % 3 === 0;
      const a = pt(GEOM.R_TICK, t);
      const b = pt(GEOM.R_TICK + (major ? 4.5 : 2.3), t);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = major ? T.ink2 : T.line2;
      ctx.lineWidth = Math.max(1.2, 0.7 * sc);
      ctx.stroke();
      if (major && t > 0.035 && t < 0.965) {
        majorTs.push(t);
        const lp = pt(GEOM.R_TICK + 13.5, t);
        ctx.fillStyle = T.ink2;
        ctx.fillText(pad2(hour), lp[0], lp[1]);
      }
    }
    ctx.restore();

    // Moon-up arc
    const segs = moonSegsOf(night, hourly, S);
    if (segs.length) {
      ctx.save();
      for (const sg of segs) {
        const a0 = Math.PI + sg[0] * Math.PI;
        const a1 = Math.PI + sg[1] * Math.PI;
        ctx.beginPath();
        ctx.arc(cx, cy, GEOM.R_MOON * sc, a0, a1, false);
        ctx.strokeStyle = T.ink2;
        ctx.lineWidth = Math.max(1.3, 0.75 * sc);
        ctx.stroke();
        for (const e of sg) {
          if (e > 0.001 && e < 0.999) {
            const q = pt(GEOM.R_MOON, e);
            ctx.beginPath(); ctx.arc(q[0], q[1], Math.max(3.5, 2.2 * sc), 0, Math.PI * 2);
            ctx.fillStyle = T.bg; ctx.fill();
            ctx.strokeStyle = T.ink2; ctx.lineWidth = Math.max(1.3, 0.75 * sc); ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    // Aurora hairline wave
    const au = night && night.aurora;
    if (showAuroraIss && au && au.level && au.level !== 'none' && !sunUp) {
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
        ctx.strokeStyle = T.aurora;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(1.5, 0.9 * sc);
        ctx.stroke();
      };
      const strong = au.level === 'likely';
      drawWave(0, 1.15, 0, [], strong ? 0.85 : 0.68);
      drawWave(2.1, -0.9, 1.1, [5, 5], strong ? 0.58 : 0.45);
      ctx.restore();
    }

    // Orange best-window arc
    if (win) {
      ctx.save();
      const a0 = Math.PI + win[0] * Math.PI;
      const a1 = Math.PI + win[1] * Math.PI;
      ctx.beginPath();
      ctx.arc(cx, cy, GEOM.R_WIN * sc, a0, a1, false);
      ctx.strokeStyle = T.accent;
      ctx.lineWidth = Math.max(3.2, 1.9 * sc);
      if (hollow) ctx.setLineDash([4 * sc * 0.6, 7 * sc * 0.6]);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const e of win) {
        const p0 = pt(GEOM.R_WIN - 4.5, e), p1 = pt(GEOM.R_WIN + 4.5, e);
        ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
        ctx.strokeStyle = T.accent; ctx.lineWidth = Math.max(1.6, 0.95 * sc); ctx.stroke();
      }
      ctx.restore();
    }

    // ISS diamond marker
    const passes = Array.isArray(night.passes) ? night.passes : [];
    if (showAuroraIss && passes.length && !sunUp) {
      ctx.save();
      const minX = (bounds && bounds.minX) || 70;
      const maxX = (bounds && bounds.maxX) || (cx + 170 * sc);
      const minY = (bounds && bounds.minY) || 80;
      for (const pass of passes) {
        const iso = pass && (pass.peak || pass.start);
        if (!iso) continue;
        const t = clamp(S.pos(iso), 0.04, 0.96);
        const a = pt(GEOM.R_WIN + 4, t), b = pt(GEOM.R_TICK + 1, t), c = pt(GEOM.R_TICK, t);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        ctx.strokeStyle = T.ink2; ctx.lineWidth = Math.max(1.1, 0.6 * sc); ctx.setLineDash([3, 3]); ctx.stroke();
        ctx.setLineDash([]);
        const d = Math.max(5.5, 3.1 * sc);
        ctx.beginPath();
        ctx.moveTo(c[0], c[1] - d); ctx.lineTo(c[0] + d, c[1]);
        ctx.lineTo(c[0], c[1] + d); ctx.lineTo(c[0] - d, c[1]);
        ctx.closePath();
        ctx.fillStyle = T.bg; ctx.fill();
        ctx.strokeStyle = T.ink; ctx.lineWidth = Math.max(1.8, 1.0 * sc); ctx.stroke();

        let tLbl = t;
        if (majorTs.some((mt) => Math.abs(mt - tLbl) < 0.075)) {
          tLbl = clamp(tLbl + (tLbl < 0.5 ? -0.085 : 0.085), 0.06, 0.94);
        }
        const lp = pt(GEOM.R_TICK + 14.5, tLbl);
        const issFont = Math.max(14, Math.round(8.2 * sc));
        ctx.font = '500 ' + issFont + 'px ' + MONO;
        ctx.fillStyle = T.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ISS ' + time(iso, tz), clamp(lp[0], minX, maxX), Math.max(minY, lp[1]));
      }
      ctx.restore();
    }
  }

  const mf = (night && night.factors && night.factors.moon) || {};
  drawMoonDisc(ctx, T, mf.phase, south, cx, cy - 28 * sc, 23.5 * sc, 19 * sc);
}

function drawChrome(ctx, T, W, H, pad, topH, botH, metaRight, botLeft) {
  // Ground
  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);

  // Top rule
  ctx.strokeStyle = T.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, topH + 0.5); ctx.lineTo(W, topH + 0.5); ctx.stroke();

  const brandFs = W > 1400 ? 22 : H > 1500 ? 22 : 19;
  const metaFs = W > 1400 ? 19 : H > 1500 ? 18 : 16;
  ctx.textBaseline = 'middle';
  ctx.font = '500 ' + brandFs + 'px ' + MONO;
  ctx.fillStyle = T.ink;
  drawTracked(ctx, 'IS IT STARRY?', pad, topH / 2, 1.6, 'left');

  ctx.font = '400 ' + metaFs + 'px ' + MONO;
  ctx.fillStyle = T.ink2;
  drawTracked(ctx, metaRight, W - pad, topH / 2, 1.2, 'right');

  // Bottom rule
  const by = H - botH;
  ctx.strokeStyle = T.line;
  ctx.beginPath(); ctx.moveTo(0, by + 0.5); ctx.lineTo(W, by + 0.5); ctx.stroke();

  const footY = by + botH / 2;
  if (botLeft) {
    ctx.font = '400 ' + metaFs + 'px ' + MONO;
    ctx.fillStyle = T.ink2;
    drawTracked(ctx, botLeft, pad, footY, 1.2, 'left');
  }
  ctx.font = '500 ' + brandFs + 'px ' + MONO;
  ctx.fillStyle = T.ink2;
  drawTracked(ctx, 'ISITSTARRY.COM', W - pad, footY, 1.5, 'right');
}

function drawBadges(ctx, T, night, tz, x, y, maxX, scale = 1) {
  const badges = [];
  if (night.aurora && night.aurora.level && night.aurora.level !== 'none') {
    const lbl = night.aurora.level === 'likely' ? 'AURORA LIKELY' : 'AURORA POSSIBLE';
    const kp = typeof night.aurora.kpMax === 'number' ? ' · KP ' + night.aurora.kpMax.toFixed(1) : '';
    badges.push({ text: lbl + kp, stroke: T.auroraBorder, fill: T.aurora });
  }
  if (Array.isArray(night.passes) && night.passes.length) {
    const p = night.passes[0];
    const clk = time(p.peak || p.start, tz);
    badges.push({ text: '◇ ISS ' + clk + ' · ' + Math.round(num(p.maxAlt, 0)) + '° ' + p.startDir + '→' + p.endDir, stroke: T.line2, fill: T.ink });
  }
  if (!badges.length) return 0;

  let bx = x;
  const fs = Math.round(16 * scale);
  const ph = Math.round(36 * scale);
  const px = Math.round(14 * scale);
  ctx.save();
  ctx.font = '400 ' + fs + 'px ' + MONO;
  ctx.textBaseline = 'middle';
  for (const b of badges) {
    const tw = measureTracked(ctx, b.text, 0.9);
    const pw = tw + px * 2;
    if (bx + pw > maxX && bx > x) break;
    ctx.strokeStyle = b.stroke;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(bx + 0.5, y + 0.5, pw, ph);
    ctx.fillStyle = b.fill;
    drawTracked(ctx, b.text, bx + px, y + ph / 2 + 0.5, 0.9, 'left');
    bx += pw + Math.round(12 * scale);
  }
  ctx.restore();
  return ph;
}

function drawHorizonLabels(ctx, T, night, tz, leftX, centerX, rightX, y, fs) {
  const h = night.hourly || [];
  const il = pct(night.factors && night.factors.moon && night.factors.moon.illumination);
  const dark = (night.factors && night.factors.darkness) || {};
  const setStr = night.sunset || dark.sunset || (h[0] && h[0].time);
  const riseStr = night.sunrise || dark.sunrise || (h.length > 1 && h[h.length - 1].time);
  ctx.save();
  ctx.font = '400 ' + fs + 'px ' + MONO;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = T.ink2;
  if (setStr) drawTracked(ctx, 'SUNSET ' + time(setStr, tz), leftX, y, 1.1, 'left');
  if (il !== null) {
    ctx.fillStyle = T.ink;
    drawTracked(ctx, 'MOON ' + il + '%', centerX, y, 1.1, 'center');
  }
  ctx.fillStyle = T.ink2;
  if (riseStr) drawTracked(ctx, 'SUNRISE ' + time(riseStr, tz), rightX, y, 1.1, 'right');
  ctx.restore();
}

function drawInlineTargets(ctx, T, targets, x, y, maxX, fs) {
  if (!targets || !targets.length) return false;
  let tx = x;
  ctx.save();
  ctx.font = '400 ' + fs + 'px ' + MONO;
  ctx.textBaseline = 'middle';
  for (let i = 0; i < targets.length; i++) {
    const tg = targets[i];
    const namePart = String(tg.name || '').toUpperCase();
    const catPart = tg.catalog && tg.catalog !== 'Planet' ? ' ' + String(tg.catalog).toUpperCase() : '';
    const peakPart = ' · ' + tg.peakTime + ' ' + String(tg.direction || '').toUpperCase();
    const sep = i > 0 ? '  /  ' : '';
    const estW = measureTracked(ctx, sep + namePart + catPart + peakPart, 0.8);
    if (tx + estW > maxX && i > 0) break;
    if (sep) {
      ctx.fillStyle = T.line2;
      tx += drawTracked(ctx, sep, tx, y, 0.8, 'left');
    }
    ctx.fillStyle = T.ink;
    tx += drawTracked(ctx, namePart, tx, y, 0.8, 'left');
    ctx.fillStyle = T.ink2;
    tx += drawTracked(ctx, catPart + peakPart, tx, y, 0.8, 'left');
  }
  ctx.restore();
  return true;
}

/* ---------- SLIDE 01: TONIGHT ---------- */

function drawSlideTonight(ctx, T, fmt, forecast, night, placeName, opts) {
  const { w: W, h: H, id } = fmt;
  const loc = (forecast && forecast.location) || {};
  const tz = loc.timezone || 'UTC';
  const south = typeof loc.lat === 'number' && loc.lat < 0;
  const v = VERDICT[night.verdict] || VERDICT.poor;
  const hollow = unsure(night);
  const pName = shortName(placeName || loc.name || 'MY PLACE').toUpperCase();
  const co = coords(loc).toUpperCase();
  const dt = night.date ? dayLong(night.date).toUpperCase() : '';
  const metaRight = opts.showPlace ? [pName, co, dt].filter(Boolean).join(' · ') : (dt || 'TONIGHT');
  const targets = opts.showTargets && Array.isArray(night.targets) ? night.targets.slice(0, 3) : [];

  if (id === 'landscape') {
    const pad = 84, topH = 96, botH = 104;
    drawChrome(ctx, T, W, H, pad, topH, botH, metaRight, targets.length ? '' : '01 / 03 · TONIGHT');

    // Right column: live dot-matrix dial
    const dialCx = 1368, dialCy = 842, dialSc = 2.74;
    drawDial(ctx, T, night, tz, south, dialCx, dialCy, dialSc, opts.showAuroraIss, { minX: 920, maxX: W - 96, minY: 132 });

    // Horizon rule
    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, dialCy + 0.5); ctx.lineTo(W, dialCy + 0.5); ctx.stroke();
    drawHorizonLabels(ctx, T, night, tz, 932, dialCx, W - pad, dialCy + 52, 19);

    // Left column: verdict + window + summary + badges
    const mkW = drawVerdictMark(ctx, T, night.verdict, pad, 178, 1.25);
    ctx.font = '400 20px ' + MONO;
    ctx.fillStyle = T.ink2;
    ctx.textBaseline = 'middle';
    drawTracked(ctx, v.label, pad + mkW + 10, 178, 1.6, 'left');

    const longWord = v.answer.length > 4;
    const ansSize = longWord ? 178 : 224;
    ctx.save();
    ctx.font = '500 ' + ansSize + 'px ' + SANS;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const ansY = longWord ? 386 : 404;
    if (hollow) {
      ctx.lineWidth = 5;
      ctx.strokeStyle = T.ink;
      ctx.strokeText(v.answer, pad - 6, ansY);
    } else {
      ctx.fillStyle = night.verdict === 'poor' ? T.ink2 : T.ink;
      ctx.fillText(v.answer, pad - 6, ansY);
    }
    ctx.restore();

    let curY = 474;
    if (night.window && !noNight(night)) {
      ctx.save();
      ctx.beginPath(); ctx.moveTo(pad, curY); ctx.lineTo(pad + 26, curY);
      ctx.strokeStyle = T.accent; ctx.lineWidth = 3.5;
      if (hollow) ctx.setLineDash([4, 5]);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '400 18px ' + MONO; ctx.fillStyle = T.ink2; ctx.textBaseline = 'middle';
      drawTracked(ctx, hollow ? 'LIKELY WINDOW' : 'BEST WINDOW', pad + 38, curY, 1.4, 'left');
      ctx.restore();

      curY += 46;
      const winStr = time(night.window.start, tz) + ' → ' + time(night.window.end, tz);
      const lenStr = span(night.window.start, night.window.end).toUpperCase();
      ctx.font = '500 40px ' + MONO; ctx.fillStyle = T.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(winStr, pad, curY);
      const wW = ctx.measureText(winStr).width;
      ctx.font = '400 22px ' + MONO; ctx.fillStyle = T.ink3;
      drawTracked(ctx, lenStr, pad + wW + 24, curY + 2, 1.2, 'left');
      curY += 62;
    } else {
      curY += 16;
    }

    ctx.font = '400 32px ' + SANS;
    ctx.fillStyle = T.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const sumLines = wrapLines(ctx, night.summary || night.headline || '', 720, 3);
    for (const line of sumLines) {
      ctx.fillText(line, pad, curY);
      curY += 44;
    }

    if (opts.showAuroraIss) {
      drawBadges(ctx, T, night, tz, pad, Math.max(curY + 14, 744), 850, 1.2);
    }

    if (targets.length) {
      drawInlineTargets(ctx, T, targets, pad, H - botH / 2, W - 360, 18);
    }
    return;
  }

  // Portrait & Square compositions (Stories 9:16, Post 4:5, Square 1:1)
  const pad = 64;
  const topH = id === 'stories' ? 104 : id === 'post' ? 88 : 80;
  const botH = id === 'stories' ? 104 : id === 'post' ? 88 : 82;
  drawChrome(ctx, T, W, H, pad, topH, botH, metaRight, (id === 'square' && targets.length) ? '' : '01 / 03 · TONIGHT');

  if (id === 'stories') {
    // Generous vertical poster (1080x1920)
    const mkW = drawVerdictMark(ctx, T, night.verdict, pad, 178, 1.25);
    ctx.font = '400 20px ' + MONO;
    ctx.fillStyle = T.ink2;
    ctx.textBaseline = 'middle';
    drawTracked(ctx, v.label, pad + mkW + 10, 178, 1.6, 'left');

    const longWord = v.answer.length > 4;
    const ansSize = longWord ? 186 : 230;
    ctx.save();
    ctx.font = '500 ' + ansSize + 'px ' + SANS;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const ansY = 398;
    if (hollow) {
      ctx.lineWidth = 5; ctx.strokeStyle = T.ink; ctx.strokeText(v.answer, pad - 6, ansY);
    } else {
      ctx.fillStyle = night.verdict === 'poor' ? T.ink2 : T.ink;
      ctx.fillText(v.answer, pad - 6, ansY);
    }
    ctx.restore();

    let curY = 472;
    if (night.window && !noNight(night)) {
      ctx.save();
      ctx.beginPath(); ctx.moveTo(pad, curY); ctx.lineTo(pad + 26, curY);
      ctx.strokeStyle = T.accent; ctx.lineWidth = 3.5;
      if (hollow) ctx.setLineDash([4, 5]);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '400 18px ' + MONO; ctx.fillStyle = T.ink2; ctx.textBaseline = 'middle';
      drawTracked(ctx, hollow ? 'LIKELY WINDOW' : 'BEST WINDOW', pad + 38, curY, 1.4, 'left');
      ctx.restore();

      curY += 48;
      const winStr = time(night.window.start, tz) + ' → ' + time(night.window.end, tz);
      const lenStr = span(night.window.start, night.window.end).toUpperCase();
      ctx.font = '500 42px ' + MONO; ctx.fillStyle = T.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(winStr, pad, curY);
      const wW = ctx.measureText(winStr).width;
      ctx.font = '400 22px ' + MONO; ctx.fillStyle = T.ink3;
      drawTracked(ctx, lenStr, pad + wW + 22, curY + 2, 1.2, 'left');
      curY += 66;
    } else {
      curY += 16;
    }

    ctx.font = '400 34px ' + SANS;
    ctx.fillStyle = T.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const sumLines = wrapLines(ctx, night.summary || night.headline || '', W - pad * 2, 3);
    for (const line of sumLines) {
      ctx.fillText(line, pad, curY);
      curY += 46;
    }

    if (opts.showAuroraIss) {
      drawBadges(ctx, T, night, tz, pad, curY + 12, W - pad, 1.15);
    }

    // Centered dot-matrix dial
    const dialCx = W / 2, dialCy = 1372, dialSc = 2.66;
    drawDial(ctx, T, night, tz, south, dialCx, dialCy, dialSc, opts.showAuroraIss, { minX: 92, maxX: W - 92, minY: 850 });

    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, dialCy + 0.5); ctx.lineTo(W, dialCy + 0.5); ctx.stroke();
    drawHorizonLabels(ctx, T, night, tz, pad, W / 2, W - pad, dialCy + 48, 20);

    // Lower receipt band (y = 1480..1790)
    const bandY = 1492;
    ctx.strokeStyle = T.line;
    ctx.beginPath(); ctx.moveTo(pad, bandY + 0.5); ctx.lineTo(W - pad, bandY + 0.5); ctx.stroke();

    if (targets.length) {
      ctx.font = '400 17px ' + MONO; ctx.fillStyle = T.ink3; ctx.textBaseline = 'middle';
      drawTracked(ctx, "TONIGHT'S TARGETS", pad, bandY + 34, 1.4, 'left');
      drawTracked(ctx, String(targets.length), W - pad, bandY + 34, 1.4, 'right');
      let ry = bandY + 86;
      for (let i = 0; i < targets.length; i++) {
        const tg = targets[i];
        if (i > 0) {
          ctx.save(); ctx.setLineDash([3, 5]); ctx.strokeStyle = T.line;
          ctx.beginPath(); ctx.moveTo(pad, ry - 34); ctx.lineTo(W - pad, ry - 34); ctx.stroke();
          ctx.restore();
        }
        ctx.font = '500 26px ' + SANS; ctx.fillStyle = T.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(tg.name, pad, ry);
        const nw = ctx.measureText(tg.name).width;
        if (tg.catalog && tg.catalog !== 'Planet') {
          ctx.font = '400 18px ' + MONO; ctx.fillStyle = T.ink3;
          drawTracked(ctx, tg.catalog.toUpperCase(), pad + nw + 16, ry + 1, 1.0, 'left');
        }
        const pk = (tg.peakTime || '–') + ' · ' + Math.round(num(tg.peakAlt, 0)) + '° ' + String(tg.direction || '').toUpperCase();
        ctx.font = '400 20px ' + MONO; ctx.fillStyle = T.ink2;
        drawTracked(ctx, pk, W - pad, ry, 1.0, 'right');
        ry += 68;
      }
    } else {
      drawSkyMetricsBand(ctx, T, night, tz, pad, bandY + 34, W - pad * 2, 1.08);
    }
    return;
  }

  if (id === 'post') {
    // Instagram Feed Portrait (1080x1350)
    const mkW = drawVerdictMark(ctx, T, night.verdict, pad, 146, 1.15);
    ctx.font = '400 18px ' + MONO;
    ctx.fillStyle = T.ink2;
    ctx.textBaseline = 'middle';
    drawTracked(ctx, v.label, pad + mkW + 10, 146, 1.5, 'left');

    const longWord = v.answer.length > 4;
    const ansSize = longWord ? 148 : 182;
    ctx.save();
    ctx.font = '500 ' + ansSize + 'px ' + SANS;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const ansY = 314;
    if (hollow) {
      ctx.lineWidth = 4.5; ctx.strokeStyle = T.ink; ctx.strokeText(v.answer, pad - 5, ansY);
    } else {
      ctx.fillStyle = night.verdict === 'poor' ? T.ink2 : T.ink;
      ctx.fillText(v.answer, pad - 5, ansY);
    }
    ctx.restore();

    // Right-aligned best window on same band as verdict
    if (night.window && !noNight(night)) {
      ctx.save();
      const lbl = hollow ? 'LIKELY WINDOW' : 'BEST WINDOW';
      ctx.font = '400 16px ' + MONO; ctx.fillStyle = T.ink2; ctx.textBaseline = 'middle';
      const lw = drawTracked(ctx, lbl, W - pad, 214, 1.3, 'right');
      ctx.beginPath(); ctx.moveTo(W - pad - lw - 34, 214); ctx.lineTo(W - pad - lw - 12, 214);
      ctx.strokeStyle = T.accent; ctx.lineWidth = 3;
      if (hollow) ctx.setLineDash([4, 4]);
      ctx.stroke(); ctx.setLineDash([]);

      const winStr = time(night.window.start, tz) + ' → ' + time(night.window.end, tz);
      const lenStr = span(night.window.start, night.window.end).toUpperCase();
      ctx.font = '500 34px ' + MONO; ctx.fillStyle = T.ink; ctx.textAlign = 'right';
      ctx.fillText(winStr, W - pad, 260);
      ctx.font = '400 18px ' + MONO; ctx.fillStyle = T.ink3;
      drawTracked(ctx, lenStr, W - pad, 298, 1.2, 'right');
      ctx.restore();
    }

    let curY = 382;
    ctx.font = '400 28px ' + SANS;
    ctx.fillStyle = T.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const sumLines = wrapLines(ctx, night.summary || night.headline || '', W - pad * 2, 2);
    for (const line of sumLines) {
      ctx.fillText(line, pad, curY);
      curY += 38;
    }

    if (opts.showAuroraIss) {
      drawBadges(ctx, T, night, tz, pad, curY + 8, W - pad, 1.02);
    }

    const dialCx = W / 2, dialCy = 1044, dialSc = 2.58;
    drawDial(ctx, T, night, tz, south, dialCx, dialCy, dialSc, opts.showAuroraIss, { minX: 90, maxX: W - 90, minY: 540 });

    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, dialCy + 0.5); ctx.lineTo(W, dialCy + 0.5); ctx.stroke();
    drawHorizonLabels(ctx, T, night, tz, pad, W / 2, W - pad, dialCy + 42, 18);

    // Compact targets or metrics strip (y = 1140..1240)
    const stripY = 1144;
    ctx.strokeStyle = T.line;
    ctx.beginPath(); ctx.moveTo(pad, stripY + 0.5); ctx.lineTo(W - pad, stripY + 0.5); ctx.stroke();
    if (targets.length) {
      ctx.font = '400 15px ' + MONO; ctx.fillStyle = T.ink3; ctx.textBaseline = 'middle';
      drawTracked(ctx, 'TARGETS', pad, stripY + 34, 1.3, 'left');
      drawInlineTargets(ctx, T, targets, pad, stripY + 72, W - pad, 17);
    } else {
      drawSkyMetricsBand(ctx, T, night, tz, pad, stripY + 30, W - pad * 2, 0.92);
    }
    return;
  }

  // Square (1080x1080)
  const mkW = drawVerdictMark(ctx, T, night.verdict, pad, 130, 1.05);
  ctx.font = '400 16px ' + MONO;
  ctx.fillStyle = T.ink2;
  ctx.textBaseline = 'middle';
  drawTracked(ctx, v.label, pad + mkW + 8, 130, 1.4, 'left');

  const longWord = v.answer.length > 4;
  const ansSize = longWord ? 124 : 154;
  ctx.save();
  ctx.font = '500 ' + ansSize + 'px ' + SANS;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const ansY = 272;
  if (hollow) {
    ctx.lineWidth = 4; ctx.strokeStyle = T.ink; ctx.strokeText(v.answer, pad - 4, ansY);
  } else {
    ctx.fillStyle = night.verdict === 'poor' ? T.ink2 : T.ink;
    ctx.fillText(v.answer, pad - 4, ansY);
  }
  ctx.restore();

  if (night.window && !noNight(night)) {
    ctx.save();
    const lbl = hollow ? 'LIKELY WINDOW' : 'BEST WINDOW';
    ctx.font = '400 15px ' + MONO; ctx.fillStyle = T.ink2; ctx.textBaseline = 'middle';
    const lw = drawTracked(ctx, lbl, W - pad, 182, 1.2, 'right');
    ctx.beginPath(); ctx.moveTo(W - pad - lw - 30, 182); ctx.lineTo(W - pad - lw - 10, 182);
    ctx.strokeStyle = T.accent; ctx.lineWidth = 2.8;
    if (hollow) ctx.setLineDash([4, 4]);
    ctx.stroke(); ctx.setLineDash([]);

    const winStr = time(night.window.start, tz) + ' → ' + time(night.window.end, tz);
    const lenStr = span(night.window.start, night.window.end).toUpperCase();
    ctx.font = '500 32px ' + MONO; ctx.fillStyle = T.ink; ctx.textAlign = 'right';
    ctx.fillText(winStr, W - pad, 224);
    ctx.font = '400 17px ' + MONO; ctx.fillStyle = T.ink3;
    drawTracked(ctx, lenStr, W - pad, 258, 1.1, 'right');
    ctx.restore();
  }

  let curY = 328;
  ctx.font = '400 24px ' + SANS;
  ctx.fillStyle = T.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const sumLines = wrapLines(ctx, night.summary || night.headline || '', W - pad * 2, 2);
  for (const line of sumLines) {
    ctx.fillText(line, pad, curY);
    curY += 32;
  }

  if (opts.showAuroraIss) {
    drawBadges(ctx, T, night, tz, pad, curY + 4, W - pad, 0.92);
  }

  const dialCx = W / 2, dialCy = 882, dialSc = 2.42;
  drawDial(ctx, T, night, tz, south, dialCx, dialCy, dialSc, opts.showAuroraIss, { minX: 84, maxX: W - 84, minY: 430 });

  ctx.strokeStyle = T.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, dialCy + 0.5); ctx.lineTo(W, dialCy + 0.5); ctx.stroke();
  drawHorizonLabels(ctx, T, night, tz, pad, W / 2, W - pad, dialCy + 42, 17);

  if (targets.length) {
    drawInlineTargets(ctx, T, targets, pad, H - botH / 2, W - 300, 15);
  }
}

function drawSkyMetricsBand(ctx, T, night, tz, x, y, width, scale = 1) {
  const F = night.factors || {};
  const cloud = F.cloud && typeof F.cloud.total === 'number' ? Math.round(F.cloud.total) + '%' : '–';
  const dark = F.darkness && !F.darkness.neverFullyDark && F.darkness.hours ? (Math.round(F.darkness.hours * 10) / 10) + 'H' : 'NONE';
  const wind = F.wind && typeof F.wind.speed === 'number' ? Math.round(F.wind.speed) + ' KM/H' : '–';
  const temp = F.temp && typeof F.temp.min === 'number' ? Math.round(F.temp.min) + '°C' : '–';
  const items = [
    ['CLOUD', cloud],
    ['DARKNESS', dark],
    ['WIND', wind],
    ['COLDEST', temp]
  ];
  const colW = width / items.length;
  ctx.save();
  for (let i = 0; i < items.length; i++) {
    const cx = x + i * colW;
    ctx.font = '400 ' + Math.round(15 * scale) + 'px ' + MONO;
    ctx.fillStyle = T.ink3;
    ctx.textBaseline = 'middle';
    drawTracked(ctx, items[i][0], cx, y + 10 * scale, 1.2, 'left');
    ctx.font = '500 ' + Math.round(32 * scale) + 'px ' + MONO;
    ctx.fillStyle = T.ink;
    ctx.textAlign = 'left';
    ctx.fillText(items[i][1], cx, y + 52 * scale);
  }
  ctx.restore();
}

/* ---------- SLIDE 02: TARGETS & MOON/DARKNESS RECEIPT ---------- */

function drawSlideTargets(ctx, T, fmt, forecast, night, placeName, opts) {
  const { w: W, h: H, id } = fmt;
  const loc = (forecast && forecast.location) || {};
  const tz = loc.timezone || 'UTC';
  const south = typeof loc.lat === 'number' && loc.lat < 0;
  const v = VERDICT[night.verdict] || VERDICT.poor;
  const pName = shortName(placeName || loc.name || 'MY PLACE').toUpperCase();
  const co = coords(loc).toUpperCase();
  const dt = night.date ? dayLong(night.date).toUpperCase() : '';
  const metaRight = opts.showPlace ? [pName, co, dt].filter(Boolean).join(' · ') : (dt || 'TONIGHT');

  const pad = id === 'landscape' ? 84 : 64;
  const topH = id === 'stories' ? 104 : id === 'landscape' ? 96 : id === 'post' ? 88 : 80;
  const botH = id === 'stories' ? 104 : id === 'landscape' ? 104 : id === 'post' ? 88 : 82;
  drawChrome(ctx, T, W, H, pad, topH, botH, metaRight, '02 / 03 · TARGETS');

  const targets = opts.showTargets && Array.isArray(night.targets) ? night.targets.slice(0, 3) : [];
  const F = night.factors || {};
  const mf = F.moon || {};
  const df = F.darkness || {};
  const cf = F.cloud || {};
  const wf = F.wind || {};
  const tf = F.temp || {};
  const il = pct(mf.illumination);
  const darkHours = df.neverFullyDark || !df.start || !df.end ? 'NONE' : (Math.round(num(df.hours, 0) * 10) / 10) + ' HOURS';
  const darkSpan = df.neverFullyDark || !df.start || !df.end ? 'Never fully dark' : time(df.start, tz) + ' → ' + time(df.end, tz);

  function drawTargetList(x, y, width, rowH, scale) {
    // Section header
    ctx.font = '400 ' + Math.round(17 * scale) + 'px ' + MONO;
    ctx.fillStyle = T.ink3;
    ctx.textBaseline = 'middle';
    drawTracked(ctx, targets.length ? "TONIGHT'S TOP TARGETS" : 'SKY CONDITIONS', x, y, 1.4, 'left');
    drawTracked(ctx, targets.length ? String(targets.length) + ' OBJECTS' : v.label, x + width, y, 1.4, 'right');

    ctx.strokeStyle = T.line2;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y + 24 * scale); ctx.lineTo(x + width, y + 24 * scale); ctx.stroke();

    let cy = y + 36 * scale;
    if (targets.length) {
      for (let i = 0; i < targets.length; i++) {
        const tg = targets[i];
        if (i > 0) {
          ctx.save(); ctx.setLineDash([3, 6]); ctx.strokeStyle = T.line;
          ctx.beginPath(); ctx.moveTo(x, cy); ctx.lineTo(x + width, cy); ctx.stroke();
          ctx.restore();
        }
        const iy = cy + Math.round(34 * scale);
        // Index number
        ctx.font = '400 ' + Math.round(18 * scale) + 'px ' + MONO;
        ctx.fillStyle = T.accent;
        ctx.textBaseline = 'middle';
        drawTracked(ctx, '0' + (i + 1), x, iy, 1.0, 'left');

        // Target Name
        ctx.font = '500 ' + Math.round(38 * scale) + 'px ' + SANS;
        ctx.fillStyle = T.ink;
        ctx.textAlign = 'left';
        ctx.fillText(tg.name, x + 48 * scale, iy);
        const nw = ctx.measureText(tg.name).width;

        // Catalog badge
        if (tg.catalog) {
          ctx.font = '400 ' + Math.round(18 * scale) + 'px ' + MONO;
          ctx.fillStyle = T.ink3;
          drawTracked(ctx, String(tg.catalog).toUpperCase(), x + 48 * scale + nw + 16 * scale, iy + 2, 1.1, 'left');
        }

        // Peak time + alt + dir right-aligned
        const peakTxt = (tg.peakTime || '–') + ' · ' + Math.round(num(tg.peakAlt, 0)) + '° ' + String(tg.direction || '').toUpperCase();
        ctx.font = '500 ' + Math.round(22 * scale) + 'px ' + MONO;
        ctx.fillStyle = T.ink;
        drawTracked(ctx, peakTxt, x + width, iy, 1.0, 'right');

        // Plain-English note
        if (tg.note) {
          ctx.font = '400 ' + Math.round(24 * scale) + 'px ' + SANS;
          ctx.fillStyle = T.ink2;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          const lines = wrapLines(ctx, tg.note, width - 48 * scale, 2);
          let ny = iy + Math.round(44 * scale);
          for (const line of lines) {
            ctx.fillText(line, x + 48 * scale, ny);
            ny += Math.round(32 * scale);
          }
        }
        cy += rowH;
      }
    } else {
      // No targets (or Show targets toggled off) -> clean conditions breakdown
      const rows = [
        ['VERDICT', v.answer + ' · ' + v.label],
        ['CLOUD LAYERS', typeof cf.total === 'number' ? Math.round(cf.total) + '% TOTAL (LOW ' + Math.round(num(cf.low, 0)) + ' · MID ' + Math.round(num(cf.mid, 0)) + ' · HIGH ' + Math.round(num(cf.high, 0)) + ')' : 'NO DATA'],
        ['WIND', typeof wf.speed === 'number' ? Math.round(wf.speed) + ' KM/H · GUSTS ' + Math.round(num(wf.gusts, 0)) + ' KM/H' : '–'],
        ['COLDEST', typeof tf.min === 'number' ? Math.round(tf.min) + '°C' : '–']
      ];
      let ry = cy + Math.round(38 * scale);
      for (let i = 0; i < rows.length; i++) {
        if (i > 0) {
          ctx.save(); ctx.setLineDash([3, 6]); ctx.strokeStyle = T.line;
          ctx.beginPath(); ctx.moveTo(x, ry - Math.round(34 * scale)); ctx.lineTo(x + width, ry - Math.round(34 * scale)); ctx.stroke();
          ctx.restore();
        }
        ctx.font = '400 ' + Math.round(18 * scale) + 'px ' + MONO;
        ctx.fillStyle = T.ink3; ctx.textBaseline = 'middle';
        drawTracked(ctx, rows[i][0], x, ry, 1.2, 'left');
        ctx.font = '500 ' + Math.round(22 * scale) + 'px ' + MONO;
        ctx.fillStyle = T.ink;
        drawTracked(ctx, rows[i][1], x + width, ry, 0.9, 'right');
        ry += Math.round(74 * scale);
      }
    }
  }

  function drawMoonReceipt(x, y, width, scale, stacked) {
    ctx.font = '400 ' + Math.round(17 * scale) + 'px ' + MONO;
    ctx.fillStyle = T.ink3;
    ctx.textBaseline = 'middle';
    drawTracked(ctx, 'MOON & DARKNESS', x, y, 1.4, 'left');
    drawTracked(ctx, il !== null ? il + '% LIT' : '–', x + width, y, 1.4, 'right');

    ctx.strokeStyle = T.line2;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y + 24 * scale); ctx.lineTo(x + width, y + 24 * scale); ctx.stroke();

    const rimR = Math.round((stacked ? 66 : 56) * scale);
    const moonR = Math.round(rimR * 0.80);
    const mcx = x + rimR + 6;
    const mcy = y + 36 * scale + rimR + 12 * scale;
    drawMoonDisc(ctx, T, mf.phase, south, mcx, mcy, rimR, moonR);

    const rx = mcx + rimR + Math.round(36 * scale);
    const rw = x + width - rx;
    const items = [
      ['PHASE', (mf.phaseName || 'Moon').toUpperCase() + (il !== null ? ' · ' + il + '%' : '')],
      ['TRUE DARKNESS', darkHours + (darkSpan !== 'Never fully dark' ? ' · ' + darkSpan : '')],
      ['CLOUD / WIND', (typeof cf.total === 'number' ? Math.round(cf.total) + '%' : '–') + ' CLOUD · ' + (typeof wf.speed === 'number' ? Math.round(wf.speed) + ' KM/H' : '–')]
    ];
    if (typeof tf.min === 'number') {
      items.push(['COLDEST', Math.round(tf.min) + '°C' + (tf.min <= 2 ? ' · KEEP BATTERIES WARM' : '')]);
    }
    let ry = y + 54 * scale;
    const step = Math.round((stacked ? 54 : 46) * scale);
    for (let i = 0; i < items.length; i++) {
      ctx.font = '400 ' + Math.round(14 * scale) + 'px ' + MONO;
      ctx.fillStyle = T.ink3; ctx.textBaseline = 'middle';
      drawTracked(ctx, items[i][0], rx, ry, 1.2, 'left');
      ctx.font = '500 ' + Math.round(20 * scale) + 'px ' + MONO;
      ctx.fillStyle = T.ink; ctx.textAlign = 'left';
      const val = items[i][1];
      ctx.fillText(val, rx, ry + Math.round(24 * scale), rw);
      ry += step;
    }
  }

  if (id === 'landscape') {
    // Two-column horizontal poster (1920x1080)
    const leftW = 1040;
    const rightX = pad + leftW + 84;
    const rightW = W - pad - rightX;

    // Big slide heading left
    ctx.font = '500 72px ' + SANS;
    ctx.fillStyle = T.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(targets.length ? "Tonight's targets." : 'Sky receipt.', pad, 214);

    drawTargetList(pad, 268, leftW, 198, 1.05);

    // Vertical divider
    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(pad + leftW + 42, topH + 36); ctx.lineTo(pad + leftW + 42, H - botH - 36); ctx.stroke();

    // Right column: Verdict summary + Moon & Darkness receipt + Aurora/ISS
    const mkW = drawVerdictMark(ctx, T, night.verdict, rightX, 174, 1.15);
    ctx.font = '500 44px ' + SANS; ctx.fillStyle = T.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(v.answer, rightX + mkW + 12, 174);
    if (night.window && !noNight(night)) {
      ctx.font = '400 20px ' + MONO; ctx.fillStyle = T.ink2;
      drawTracked(ctx, time(night.window.start, tz) + ' → ' + time(night.window.end, tz), rightX + rightW, 174, 1.0, 'right');
    }

    drawMoonReceipt(rightX, 268, rightW, 0.96, true);

    if (opts.showAuroraIss) {
      drawBadges(ctx, T, night, tz, rightX, 740, W - pad, 1.05);
    }
    return;
  }

  if (id === 'stories') {
    // Tall 1080x1920
    const mkW = drawVerdictMark(ctx, T, night.verdict, pad, 178, 1.15);
    ctx.font = '400 19px ' + MONO; ctx.fillStyle = T.ink2; ctx.textBaseline = 'middle';
    drawTracked(ctx, v.answer.toUpperCase() + ' · ' + v.label, pad + mkW + 10, 178, 1.5, 'left');

    ctx.font = '500 84px ' + SANS;
    ctx.fillStyle = T.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(targets.length ? "Tonight's targets." : 'Sky receipt.', pad, 294);

    drawTargetList(pad, 378, W - pad * 2, 262, 1.14);
    drawMoonReceipt(pad, 1296, W - pad * 2, 1.14, true);

    if (opts.showAuroraIss) {
      drawBadges(ctx, T, night, tz, pad, 1690, W - pad, 1.12);
    }
    return;
  }

  if (id === 'post') {
    // 1080x1350
    const mkW = drawVerdictMark(ctx, T, night.verdict, pad, 144, 1.05);
    ctx.font = '400 17px ' + MONO; ctx.fillStyle = T.ink2; ctx.textBaseline = 'middle';
    drawTracked(ctx, v.answer.toUpperCase() + ' · ' + v.label, pad + mkW + 8, 144, 1.4, 'left');

    ctx.font = '500 66px ' + SANS;
    ctx.fillStyle = T.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(targets.length ? "Tonight's targets." : 'Sky receipt.', pad, 232);

    drawTargetList(pad, 286, W - pad * 2, 186, 0.96);
    drawMoonReceipt(pad, 922, W - pad * 2, 0.95, false);
    return;
  }

  // Square (1080x1080)
  ctx.font = '500 54px ' + SANS;
  ctx.fillStyle = T.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(targets.length ? "Tonight's targets." : 'Sky receipt.', pad, 168);

  const mkW = drawVerdictMark(ctx, T, night.verdict, W - pad - 150, 152, 0.95);
  ctx.font = '500 28px ' + SANS; ctx.fillStyle = T.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(v.answer, W - pad - 150 + mkW + 6, 152);

  drawTargetList(pad, 214, W - pad * 2, 148, 0.84);
  drawMoonReceipt(pad, 704, W - pad * 2, 0.82, false);
}

/* ---------- SLIDE 03: THE WEEK ---------- */

function drawNightStrip(ctx, T, night, x, y, width, dotR) {
  const hourly = night && night.hourly && night.hourly.length > 1 ? night.hourly : null;
  const S = hourly ? sampler(hourly, obscuredHours(night)) : null;
  const hollow = unsure(night);
  const sunUp = noNight(night);
  const win = sunUp ? null : windowOf(night, S);
  const count = 12;
  const step = width / (count - 1);

  ctx.save();
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const cx = x + i * step;
    let v = 0;
    if (S) {
      const s = S.at(t);
      const worst = Math.max(s.low, s.mid, s.high, s.total);
      v = (1 - worst / 100) * s.dark;
    }
    const inWin = win && t >= win[0] && t <= win[1];
    ctx.beginPath();
    if (v < 0.08) {
      ctx.arc(cx, y, Math.max(1.5, dotR * 0.28), 0, Math.PI * 2);
      ctx.fillStyle = T.speck;
      ctx.globalAlpha = 1;
      ctx.fill();
    } else {
      const r = lerp(dotR * 0.45, dotR, v);
      ctx.globalAlpha = win && !inWin ? 0.42 : 1;
      if (hollow) {
        ctx.arc(cx, y, r, 0, Math.PI * 2);
        ctx.strokeStyle = T.ink;
        ctx.lineWidth = Math.max(1.5, dotR * 0.22);
        ctx.stroke();
      } else {
        ctx.arc(cx, y, r, 0, Math.PI * 2);
        ctx.fillStyle = inWin ? T.accent : T.ink;
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawSlideWeek(ctx, T, fmt, forecast, nightIndex, placeName, opts) {
  const { w: W, h: H, id } = fmt;
  const loc = (forecast && forecast.location) || {};
  const tz = loc.timezone || 'UTC';
  const nights = (forecast && Array.isArray(forecast.nights)) ? forecast.nights.slice(0, 7) : [];
  const tonight = (nights[0] && nights[0].date) || '';
  const pName = shortName(placeName || loc.name || 'MY PLACE').toUpperCase();
  const co = coords(loc).toUpperCase();
  const rangeStr = nights.length > 1
    ? (dateParts(nights[0].date).dd + ' ' + dateParts(nights[0].date).mon + ' – ' + dateParts(nights[nights.length - 1].date).dd + ' ' + dateParts(nights[nights.length - 1].date).mon).toUpperCase()
    : '';
  const metaRight = opts.showPlace ? [pName, co, rangeStr].filter(Boolean).join(' · ') : (rangeStr || '7 NIGHTS');

  const pad = id === 'landscape' ? 84 : 64;
  const topH = id === 'stories' ? 104 : id === 'landscape' ? 96 : id === 'post' ? 88 : 80;
  const botH = id === 'stories' ? 104 : id === 'landscape' ? 104 : id === 'post' ? 88 : 82;
  drawChrome(ctx, T, W, H, pad, topH, botH, metaRight, '03 / 03 · THE WEEK');

  const goCount = nights.filter((n) => n.verdict === 'perfect' || n.verdict === 'nearly').length;
  const subTxt = goCount === 0 ? 'NO CLEAR NIGHTS YET' : goCount === 1 ? '1 GOOD NIGHT THIS WEEK' : goCount + ' GOOD NIGHTS THIS WEEK';

  const scale = id === 'stories' ? 1.12 : id === 'landscape' ? 1.08 : id === 'post' ? 0.96 : 0.85;
  const titleY = id === 'stories' ? 248 : id === 'landscape' ? 204 : id === 'post' ? 198 : 162;

  ctx.font = '500 ' + Math.round(72 * scale) + 'px ' + SANS;
  ctx.fillStyle = T.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('The week.', pad, titleY);

  ctx.font = '400 ' + Math.round(18 * scale) + 'px ' + MONO;
  ctx.fillStyle = goCount > 0 ? T.accent : T.ink2;
  ctx.textBaseline = 'middle';
  drawTracked(ctx, subTxt, W - pad, titleY - Math.round(18 * scale), 1.4, 'right');

  // Table header rule
  const tblTop = id === 'stories' ? 320 : id === 'landscape' ? 260 : id === 'post' ? 256 : 210;
  ctx.font = '400 ' + Math.round(15 * scale) + 'px ' + MONO;
  ctx.fillStyle = T.ink3;
  ctx.textBaseline = 'middle';
  drawTracked(ctx, 'NIGHT', pad, tblTop, 1.3, 'left');
  drawTracked(ctx, 'SUNSET → SUNRISE', W / 2, tblTop, 1.3, 'center');
  drawTracked(ctx, 'WINDOW / SKY', W - pad, tblTop, 1.3, 'right');

  ctx.strokeStyle = T.line2;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(pad, tblTop + 24 * scale); ctx.lineTo(W - pad, tblTop + 24 * scale); ctx.stroke();

  const listTop = tblTop + 26 * scale;
  const legendH = id === 'stories' ? 170 : id === 'landscape' ? 84 : id === 'post' ? 104 : 74;
  const availH = (H - botH - legendH) - listTop;
  const rowH = Math.floor(availH / Math.max(1, nights.length));

  const contentW = W - pad * 2;
  const isWide = id === 'landscape';

  for (let i = 0; i < nights.length; i++) {
    const n = nights[i];
    const v = VERDICT[n.verdict] || VERDICT.poor;
    const hollow = unsure(n);
    const ry = listTop + i * rowH;
    const midY = ry + rowH / 2;

    if (i === nightIndex) {
      ctx.fillStyle = T.surface;
      ctx.fillRect(pad - 16, ry + 4, contentW + 32, rowH - 8);
    }

    if (i > 0) {
      ctx.save(); ctx.setLineDash([3, 6]); ctx.strokeStyle = T.line;
      ctx.beginPath(); ctx.moveTo(pad, ry + 0.5); ctx.lineTo(W - pad, ry + 0.5); ctx.stroke();
      ctx.restore();
    }

    // 1. Verdict mark
    const mkW = drawVerdictMark(ctx, T, n.verdict, pad, midY, scale * 0.95);

    // 2. Day label
    const dayLbl = (i === 0 && daysBetween(tonight, n.date) <= 0 ? 'TONIGHT' : dayShort(n.date).toUpperCase());
    ctx.font = '400 ' + Math.round(20 * scale) + 'px ' + MONO;
    ctx.fillStyle = n.verdict === 'poor' ? T.ink2 : T.ink;
    ctx.textBaseline = 'middle';
    drawTracked(ctx, dayLbl, pad + mkW + 14 * scale, midY, 1.1, 'left');

    // 3. Verdict word
    const wordX = pad + (isWide ? 290 : Math.round(218 * scale));
    ctx.save();
    ctx.font = '500 ' + Math.round(30 * scale) + 'px ' + SANS;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (hollow) {
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = T.ink;
      ctx.strokeText(v.answer, wordX, midY + 1);
    } else {
      ctx.fillStyle = n.verdict === 'poor' ? T.ink2 : T.ink;
      ctx.fillText(v.answer, wordX, midY + 1);
    }
    ctx.restore();

    // 4. Dot strip
    const stripX = isWide ? pad + 510 : pad + Math.round(368 * scale);
    const stripW = isWide ? 440 : Math.round(240 * scale);
    drawNightStrip(ctx, T, n, stripX, midY, stripW, Math.round((isWide ? 7.5 : 6.4) * scale));

    // 5. Window or headline on right
    const hasWin = n.window && n.verdict !== 'poor' && !noNight(n);
    const rightTxt = hasWin
      ? time(n.window.start, tz) + '–' + time(n.window.end, tz)
      : String(n.headline || v.label).toUpperCase();

    if (isWide) {
      ctx.font = '400 20px ' + MONO;
      ctx.fillStyle = T.ink2;
      drawTracked(ctx, String(n.headline || v.label).toUpperCase(), stripX + stripW + 64, midY, 0.9, 'left');
      ctx.font = '500 22px ' + MONO;
      ctx.fillStyle = hasWin ? T.ink : T.ink3;
      drawTracked(ctx, hasWin ? rightTxt : '—', W - pad, midY, 1.0, 'right');
    } else {
      ctx.font = (hasWin ? '500 ' : '400 ') + Math.round(19 * scale) + 'px ' + MONO;
      ctx.fillStyle = hasWin ? T.ink : T.ink2;
      drawTracked(ctx, rightTxt, W - pad, midY, 0.9, 'right');
    }
  }

  // Footer legend
  const legY = H - botH - Math.round(legendH * 0.52);
  ctx.strokeStyle = T.line;
  ctx.beginPath(); ctx.moveTo(pad, legY - Math.round(26 * scale)); ctx.lineTo(W - pad, legY - Math.round(26 * scale)); ctx.stroke();

  ctx.font = '400 ' + Math.round(15 * scale) + 'px ' + MONO;
  ctx.fillStyle = T.ink3;
  ctx.textBaseline = 'middle';
  drawTracked(ctx, '● BEST WINDOW   ○ TOO EARLY TO CALL   · CLOUD OR TWILIGHT', pad, legY + 6, 1.1, 'left');
}

/* ---------- PUBLIC RENDER API ---------- */

export function renderSlideCanvas(forecast, opts = {}) {
  const fmt = getFormat(opts.format || 'stories');
  const T = getTheme(opts.theme || 'observatory');
  const slide = opts.slide || 'tonight';
  const nights = (forecast && Array.isArray(forecast.nights)) ? forecast.nights : [];
  const nightIndex = clamp(opts.nightIndex || 0, 0, Math.max(0, nights.length - 1));
  const night = nights[nightIndex] || {};
  const placeName = opts.placeName || '';
  const flags = {
    showPlace: opts.showPlace !== false,
    showTargets: opts.showTargets !== false,
    showAuroraIss: opts.showAuroraIss !== false
  };

  const canvas = opts.canvas || document.createElement('canvas');
  if (canvas.width !== fmt.w) canvas.width = fmt.w;
  if (canvas.height !== fmt.h) canvas.height = fmt.h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, fmt.w, fmt.h);

  if (slide === 'targets') {
    drawSlideTargets(ctx, T, fmt, forecast, night, placeName, flags);
  } else if (slide === 'week') {
    drawSlideWeek(ctx, T, fmt, forecast, nightIndex, placeName, flags);
  } else {
    drawSlideTonight(ctx, T, fmt, forecast, night, placeName, flags);
  }
  return canvas;
}

export function renderShareCardCanvas(forecast, nightIndex = 0, placeName = '') {
  return renderSlideCanvas(forecast, {
    slide: 'tonight',
    format: 'landscape',
    theme: 'observatory',
    nightIndex,
    placeName
  });
}

/* ---------- SHARE STUDIO MODAL ---------- */

let studio = null;

function escAttr(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function canvasToBlob(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not encode PNG');
  return blob;
}

function buildFilename(slide, formatId, dateStr) {
  const fmt = getFormat(formatId);
  return 'isitstarry-' + slide + '-' + fmt.ratio + '-' + (dateStr || 'tonight') + '.png';
}

function flashBtn(btn, msg, original) {
  btn.textContent = msg;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { if (btn.isConnected) btn.textContent = original; }, 2200);
}

const STUDIO_CSS = 'body.has-modal{overflow:hidden}.studio-backdrop{position:fixed;inset:0;z-index:100;background:rgba(5,5,4,.82);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;opacity:0;pointer-events:none;transition:opacity 240ms var(--ease)}:root[data-theme="light"] .studio-backdrop{background:rgba(20,19,16,.58)}.studio-backdrop.is-open{opacity:1;pointer-events:auto}.studio-panel{position:relative;width:100%;max-width:940px;max-height:92vh;max-height:92dvh;overflow-y:auto;background:var(--bg);color:var(--ink);border:var(--hair) solid var(--line-2);box-shadow:0 24px 64px rgba(0,0,0,.45);padding:24px 20px;display:grid;grid-template-columns:minmax(0,1fr);gap:24px;transform:translateY(8px) scale(.99);transition:transform 280ms var(--ease)}.studio-backdrop.is-open .studio-panel{transform:none}.studio-close{position:absolute;top:16px;right:16px;z-index:2;color:var(--ink-2);padding:4px 6px;text-transform:uppercase;letter-spacing:var(--track-label);transition:color var(--t-micro) var(--ease)}.studio-close:hover{color:var(--ink)}.studio-stage{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;min-width:0}.studio-frame{position:relative;border:var(--hair) solid var(--line-2);background:#0B0B0A;overflow:hidden;max-width:100%;box-shadow:0 16px 40px rgba(0,0,0,.28);transition:width 240ms var(--ease),height 240ms var(--ease)}.studio-frame[data-ratio="stories"]{width:min(236px,68vw);aspect-ratio:9 / 16}.studio-frame[data-ratio="post"]{width:min(312px,78vw);aspect-ratio:4 / 5}.studio-frame[data-ratio="square"]{width:min(352px,82vw);aspect-ratio:1 / 1}.studio-frame[data-ratio="landscape"]{width:min(420px,86vw);aspect-ratio:16 / 9}.studio-frame canvas{display:block;width:100%;height:100%}.studio-tabs{display:flex;flex-wrap:wrap;justify-content:center;gap:6px}.studio-tab,.studio-chip{border:var(--hair) solid var(--line-2);background:transparent;color:var(--ink-2);padding:6px 10px;font-size:11px;text-transform:uppercase;letter-spacing:var(--track-label);white-space:nowrap;transition:background-color var(--t-micro) var(--ease),color var(--t-micro) var(--ease),border-color var(--t-micro) var(--ease)}.studio-tab:hover,.studio-chip:hover{color:var(--ink);border-color:var(--ink)}.studio-tab.is-active,.studio-chip.is-active{background:var(--ink);color:var(--bg);border-color:var(--ink)}.studio-controls{display:flex;flex-direction:column;gap:18px;min-width:0}.studio-head{display:flex;flex-direction:column;gap:4px;padding-right:40px}.studio-kicker{color:var(--ink-3);font-size:11px;text-transform:uppercase;letter-spacing:var(--track-label)}.studio-title{font-family:var(--font-sans);font-size:clamp(26px,3.2vw,34px);font-weight:500;line-height:1.05;letter-spacing:-0.025em;color:var(--ink)}.studio-group{display:flex;flex-direction:column;gap:8px}.studio-label-row{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.studio-label{color:var(--ink-3);font-size:11px;text-transform:uppercase;letter-spacing:var(--track-label)}.studio-theme-name{color:var(--ink-2);font-size:11px;text-transform:uppercase;letter-spacing:var(--track-label)}.studio-ratios{display:flex;flex-wrap:wrap;gap:6px}.studio-swatches{display:flex;align-items:center;gap:12px;padding:2px 0}.studio-swatch{width:26px;height:26px;border-radius:50%;border:1px solid var(--line-2);padding:0;transition:transform var(--t-micro) var(--ease),box-shadow var(--t-micro) var(--ease)}.studio-swatch:hover{transform:scale(1.1)}.studio-swatch.is-active{box-shadow:0 0 0 2.5px var(--bg),0 0 0 4.5px var(--ink);transform:scale(1.06)}.studio-swatch.swatch-observatory{background:#0B0B0A;border-color:#5C5954}.studio-swatch.swatch-almanac{background:#F2EDE3;border-color:#A69F92}.studio-swatch.swatch-midnight{background:#0A1120;border-color:#3D5585}.studio-swatch.swatch-redlight{background:#2B0D0B;border-color:#D9483B}.studio-toggles{display:flex;flex-direction:column;border-top:var(--hair) dotted var(--line)}.studio-toggle{display:flex;align-items:center;gap:10px;min-height:36px;padding:4px 0;border-bottom:var(--hair) dotted var(--line);color:var(--ink-2);text-transform:uppercase;letter-spacing:var(--track-label);transition:color var(--t-micro) var(--ease)}.studio-toggle:hover,.studio-toggle[aria-checked="true"]{color:var(--ink)}.studio-toggle .st-box{color:var(--ink-3);min-width:2.5em;display:inline-block}.studio-toggle[aria-checked="true"] .st-box{color:var(--accent)}.studio-actions{display:flex;flex-direction:column;gap:8px;margin-top:4px}.studio-actions .act{width:100%}.studio-act-primary{background:var(--ink);color:var(--bg);border-color:var(--ink)}.studio-act-primary:hover:not([aria-disabled="true"]){opacity:.88;background:var(--ink);color:var(--bg)}@media(min-width:820px){.studio-panel{grid-template-columns:436px minmax(0,1fr);gap:36px;padding:30px 34px;align-items:center}.studio-stage{min-height:476px}.studio-frame[data-ratio="stories"]{width:246px}.studio-frame[data-ratio="post"]{width:330px}.studio-frame[data-ratio="square"]{width:376px}.studio-frame[data-ratio="landscape"]{width:424px}}';

function ensureModal() {
  if (!document.getElementById('studio-css')) {
    const style = document.createElement('style');
    style.id = 'studio-css';
    style.textContent = STUDIO_CSS;
    document.head.appendChild(style);
  }
  if (studio && studio.backdrop && studio.backdrop.isConnected) return studio;

  const backdrop = document.createElement('div');
  backdrop.className = 'studio-backdrop';
  backdrop.id = 'share-studio';
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.hidden = true;

  backdrop.innerHTML =
    '<div class="studio-panel" role="dialog" aria-modal="true" aria-labelledby="studio-title">' +
      '<button type="button" class="studio-close" data-studio="close" aria-label="Close share studio">[×]</button>' +
      '<div class="studio-stage">' +
        '<div class="studio-frame" id="studio-frame" data-ratio="stories">' +
          '<canvas id="share-canvas" width="1080" height="1920"></canvas>' +
        '</div>' +
        '<div class="studio-tabs" role="tablist" aria-label="Share slides">' +
          SLIDES.map((s, i) =>
            '<button type="button" class="studio-tab' + (i === 0 ? ' is-active' : '') + '" role="tab" aria-selected="' + (i === 0 ? 'true' : 'false') + '" data-studio-slide="' + s.id + '">' + s.label + '</button>'
          ).join('') +
        '</div>' +
      '</div>' +
      '<div class="studio-controls">' +
        '<div class="studio-head">' +
          '<span class="studio-kicker">ISITSTARRY.COM</span>' +
          '<h2 class="studio-title" id="studio-title">Share the sky</h2>' +
        '</div>' +
        '<div class="studio-group">' +
          '<span class="studio-label">Format</span>' +
          '<div class="studio-ratios">' +
            FORMATS.map((f, i) =>
              '<button type="button" class="studio-chip' + (i === 0 ? ' is-active' : '') + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '" data-studio-format="' + f.id + '">' + f.label + '</button>'
            ).join('') +
          '</div>' +
        '</div>' +
        '<div class="studio-group">' +
          '<div class="studio-label-row"><span class="studio-label">Theme</span><span class="studio-theme-name" id="studio-theme-name">Observatory</span></div>' +
          '<div class="studio-swatches">' +
            THEMES.map((t, i) =>
              '<button type="button" class="studio-swatch swatch-' + t.id + (i === 0 ? ' is-active' : '') + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '" data-studio-theme="' + t.id + '" title="' + escAttr(t.name) + '" aria-label="' + escAttr(t.name) + ' theme"></button>'
            ).join('') +
          '</div>' +
        '</div>' +
        '<div class="studio-group">' +
          '<span class="studio-label">Customize</span>' +
          '<div class="studio-toggles">' +
            '<button type="button" class="studio-toggle" role="switch" aria-checked="true" data-studio-opt="showPlace"><span class="st-box" aria-hidden="true">[●]</span><span>Show place</span></button>' +
            '<button type="button" class="studio-toggle" role="switch" aria-checked="true" data-studio-opt="showTargets"><span class="st-box" aria-hidden="true">[●]</span><span>Show targets</span></button>' +
            '<button type="button" class="studio-toggle" role="switch" aria-checked="true" data-studio-opt="showAuroraIss"><span class="st-box" aria-hidden="true">[●]</span><span>Show aurora &amp; ISS</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="studio-actions">' +
          '<button type="button" class="act studio-act-primary" data-studio="download-one">[↓] Download slide</button>' +
          '<button type="button" class="act" data-studio="download-all">[↓] Download all 3</button>' +
          '<button type="button" class="act" data-studio="native-share">[↗] Share</button>' +
        '</div>' +
      '</div>' +
    '</div>';

  document.body.appendChild(backdrop);

  const state = {
    backdrop,
    panel: backdrop.querySelector('.studio-panel'),
    frame: backdrop.querySelector('#studio-frame'),
    canvas: backdrop.querySelector('#share-canvas'),
    themeName: backdrop.querySelector('#studio-theme-name'),
    opener: null,
    forecast: null,
    nightIndex: 0,
    placeName: '',
    slide: 'tonight',
    format: 'stories',
    theme: 'observatory',
    showPlace: true,
    showTargets: true,
    showAuroraIss: true
  };

  function redraw() {
    if (!state.forecast) return;
    state.frame.dataset.ratio = state.format;
    renderSlideCanvas(state.forecast, {
      canvas: state.canvas,
      slide: state.slide,
      format: state.format,
      theme: state.theme,
      nightIndex: state.nightIndex,
      placeName: state.placeName,
      showPlace: state.showPlace,
      showTargets: state.showTargets,
      showAuroraIss: state.showAuroraIss
    });
  }

  function syncUI() {
    for (const b of backdrop.querySelectorAll('[data-studio-slide]')) {
      const on = b.dataset.studioSlide === state.slide;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    }
    for (const b of backdrop.querySelectorAll('[data-studio-format]')) {
      const on = b.dataset.studioFormat === state.format;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    for (const b of backdrop.querySelectorAll('[data-studio-theme]')) {
      const on = b.dataset.studioTheme === state.theme;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const th = getTheme(state.theme);
    if (state.themeName) state.themeName.textContent = th.name;

    for (const b of backdrop.querySelectorAll('[data-studio-opt]')) {
      const k = b.dataset.studioOpt;
      const on = !!state[k];
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      const box = b.querySelector('.st-box');
      if (box) box.textContent = on ? '[●]' : '[ ]';
    }
  }

  backdrop.addEventListener('click', async (e) => {
    if (e.target === backdrop) { closeShareStudio(); return; }
    const btn = e.target.closest ? e.target.closest('button') : null;
    if (!btn) return;

    if (btn.dataset.studio === 'close') { closeShareStudio(); return; }
    if (btn.dataset.studioSlide) {
      state.slide = btn.dataset.studioSlide;
      syncUI(); redraw(); return;
    }
    if (btn.dataset.studioFormat) {
      state.format = btn.dataset.studioFormat;
      syncUI(); redraw(); return;
    }
    if (btn.dataset.studioTheme) {
      state.theme = btn.dataset.studioTheme;
      syncUI(); redraw(); return;
    }
    if (btn.dataset.studioOpt) {
      const k = btn.dataset.studioOpt;
      state[k] = !state[k];
      syncUI(); redraw(); return;
    }
    if (btn.dataset.studio === 'download-one') {
      const night = state.forecast && state.forecast.nights && state.forecast.nights[state.nightIndex];
      const dateStr = (night && night.date) || 'tonight';
      const blob = await canvasToBlob(state.canvas);
      downloadBlob(blob, buildFilename(state.slide, state.format, dateStr));
      flashBtn(btn, '[✓] Saved', '[↓] Download slide');
      return;
    }
    if (btn.dataset.studio === 'download-all') {
      if (btn.dataset.busy === '1') return;
      btn.dataset.busy = '1';
      try {
        const night = state.forecast && state.forecast.nights && state.forecast.nights[state.nightIndex];
        const dateStr = (night && night.date) || 'tonight';
        for (const s of SLIDES) {
          const off = renderSlideCanvas(state.forecast, {
            slide: s.id,
            format: state.format,
            theme: state.theme,
            nightIndex: state.nightIndex,
            placeName: state.placeName,
            showPlace: state.showPlace,
            showTargets: state.showTargets,
            showAuroraIss: state.showAuroraIss
          });
          const blob = await canvasToBlob(off);
          downloadBlob(blob, buildFilename(s.id, state.format, dateStr));
          await new Promise((r) => setTimeout(r, 180));
        }
        flashBtn(btn, '[✓] Saved 3', '[↓] Download all 3');
      } finally {
        delete btn.dataset.busy;
      }
      return;
    }
    if (btn.dataset.studio === 'native-share') {
      if (btn.dataset.busy === '1') return;
      btn.dataset.busy = '1';
      try {
        const night = state.forecast && state.forecast.nights && state.forecast.nights[state.nightIndex];
        const dateStr = (night && night.date) || 'tonight';
        const filename = buildFilename(state.slide, state.format, dateStr);
        const blob = await canvasToBlob(state.canvas);
        const locName = shortName(state.placeName || (state.forecast && state.forecast.location && state.forecast.location.name) || 'sky');
        const v = VERDICT[night && night.verdict] || VERDICT.poor;
        const title = state.showPlace ? v.answer + ' ' + locName + ' · Is it starry?' : v.answer + ' · Is it starry?';
        const text = (night && night.summary) || "Tonight's stargazing forecast from isitstarry.com";

        const isMobile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
        if (isMobile && typeof File === 'function' && navigator.share && navigator.canShare) {
          try {
            const file = new File([blob], filename, { type: 'image/png' });
            if (navigator.canShare({ files: [file] })) {
              await navigator.share({ files: [file], title, text });
              flashBtn(btn, '[✓] Shared', '[↗] Share');
              return;
            }
          } catch (err) {
            if (err && err.name === 'AbortError') return;
          }
        }
        if (navigator.clipboard && typeof ClipboardItem === 'function' && navigator.clipboard.write) {
          try {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            flashBtn(btn, '[✓] Copied', '[↗] Share');
            return;
          } catch { /* fall back to download */ }
        }
        downloadBlob(blob, filename);
        flashBtn(btn, '[✓] Saved', '[↗] Share');
      } finally {
        delete btn.dataset.busy;
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if (!studio || studio.backdrop.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeShareStudio();
      return;
    }
    if (e.key === 'Tab') {
      const focusable = [...studio.panel.querySelectorAll('button:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  state.redraw = redraw;
  state.syncUI = syncUI;
  studio = state;
  return studio;
}

export async function openShareStudio(forecast, nightIndex = 0, placeName = '', opener = null) {
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const st = ensureModal();
  st.forecast = forecast;
  st.nightIndex = nightIndex;
  st.placeName = placeName || '';
  st.opener = opener || document.activeElement;
  st.slide = 'tonight';
  // Match current site theme on open (Observatory for dark, Almanac for light)
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  st.theme = isLight ? 'almanac' : 'observatory';

  st.backdrop.hidden = false;
  st.backdrop.setAttribute('aria-hidden', 'false');
  document.body.classList.add('has-modal');
  st.syncUI();
  st.redraw();

  requestAnimationFrame(() => st.backdrop.classList.add('is-open'));
  const closeBtn = st.panel.querySelector('.studio-close');
  if (closeBtn) closeBtn.focus({ preventScroll: true });
}

export function closeShareStudio() {
  if (!studio || studio.backdrop.hidden) return;
  studio.backdrop.classList.remove('is-open');
  studio.backdrop.setAttribute('aria-hidden', 'true');
  studio.backdrop.hidden = true;
  document.body.classList.remove('has-modal');
  if (studio.opener && studio.opener.isConnected && typeof studio.opener.focus === 'function') {
    studio.opener.focus({ preventScroll: true });
  }
}
