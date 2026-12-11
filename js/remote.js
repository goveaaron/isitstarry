/* Is it starry? — 7-Night Global Remote Telescope Planner
   Features: Dual Observatory/Your Local Hours, 3-Tier Globe Lines (Green Best / Yellow Backup / Muted Red Cloudy),
   Live 3D ISS Orbit (CelesTrak OMM + Keplerian J2), 3D Rotating Starfield, Saved Location Sync, and .ICS Export */
(() => {
  const FALLBACK_DAYS = ['2026-12-10','2026-12-11','2026-12-12','2026-12-13','2026-12-14','2026-12-15','2026-12-16'];

  const OPTIONS = [
    {
      id: 'onething',
      name: 'One Thing Observatory',
      shortName: 'Hebei, China',
      location: 'Xinglong, Hebei, China',
      tz: 'Asia/Shanghai',
      tzLabel: 'China time (CST)',
      obsStartH: 19, obsEndH: 5,
      lat: 40.40, lon: 117.58,
      control: 'live', noSetup: true, valueRank: 1,
      priceMain: '$9.90', priceUnit: '24h night (~£7.80)',
      perPhoto: '~£4 – £8', perPhotoSub: '1–2 nebulae/galaxies per night',
      ease: 5, easeText: 'Seestar app · auto-stacks like Dwarf mini',
      bortle: 'Bortle 2', clearYr: '220 nights/yr',
      gear: 'ZWO Seestar S50 / S50 Pro',
      summary: 'Cheapest way to capture your own live photo. Control a Seestar S50 through the easy app during your afternoon — zero setup.',
      links: [{ label: 'Book on onethingastro.com', url: 'https://onethingastro.com', primary: true }],
      nights: [
        { date: '2026-12-10', cloud: 37, temp: -10 }, { date: '2026-12-11', cloud: 39, temp: -10 },
        { date: '2026-12-12', cloud: 57, temp: -10 }, { date: '2026-12-13', cloud: 4,  temp: -12 },
        { date: '2026-12-14', cloud: 38, temp: -13 }, { date: '2026-12-15', cloud: 100, temp: -8 },
        { date: '2026-12-16', cloud: 0,  temp: -10 }
      ]
    },
    {
      id: 'innermong',
      name: 'Dark Clear Skies / Artesky',
      shortName: 'Inner Mongolia',
      location: 'Ulanqab, Inner Mongolia, China',
      tz: 'Asia/Shanghai',
      tzLabel: 'China time (CST)',
      obsStartH: 19, obsEndH: 5,
      lat: 41.00, lon: 113.13,
      control: 'live', noSetup: true, valueRank: 2,
      priceMain: '£30 / night', priceUnit: '9h Bortle 1 night (€139/mo)',
      perPhoto: '~£15 – £30', perPhotoSub: 'Seestar S50 Pro or 90mm Draco',
      ease: 5, easeText: 'App-driven · Seestar & Dwarflab Draco',
      bortle: 'Bortle 1', clearYr: '240 nights/yr',
      gear: 'Seestar S50 Pro (EQ) & 90mm cooled Dwarflab Draco',
      summary: 'Bortle 1 skies in Inner Mongolia. Control a Seestar S50 Pro or bigger 90mm cooled Dwarflab Draco live.',
      links: [
        { label: 'Dark Clear Skies (UK)', url: 'https://darkclearskies.co.uk', primary: true },
        { label: 'Artesky (EU)', url: 'https://www.artesky.it', primary: false }
      ],
      nights: [
        { date: '2026-12-10', cloud: 48, temp: -18 }, { date: '2026-12-11', cloud: 5,  temp: -16 },
        { date: '2026-12-12', cloud: 85, temp: -9  }, { date: '2026-12-13', cloud: 6,  temp: -18 },
        { date: '2026-12-14', cloud: 82, temp: -17 }, { date: '2026-12-15', cloud: 100, temp: -11 },
        { date: '2026-12-16', cloud: 22, temp: -13 }
      ]
    },
    {
      id: 'skygems',
      name: 'SkyGems Observatories',
      shortName: 'Hakos, Namibia',
      location: 'Hakos, Namibia (+ USA / AU)',
      tz: 'Africa/Windhoek',
      tzLabel: 'Namibia time (CAT)',
      obsStartH: 21, obsEndH: 4,
      lat: -23.24, lon: 16.36,
      control: 'live', noSetup: true, valueRank: 3,
      priceMain: '~€20 / hr', priceUnit: '€20 min · no monthly fee',
      perPhoto: '~£15 – £40', perPhotoSub: 'pay per shutter-second (-40% moon)',
      ease: 3, easeText: 'Medium · pick framing & filters',
      bortle: 'Bortle 1', clearYr: '295 nights/yr',
      gear: 'Tecnosky AG70, Takahashi FSQ-106, CDK17',
      summary: 'Pay strictly while the shutter is open under Namibia’s Bortle 1 Southern skies — best step-up for pro telescope optics.',
      links: [{ label: 'Book on skygems-observatories.com', url: 'https://skygems-observatories.com', primary: true }],
      nights: [
        { date: '2026-12-10', cloud: 60, temp: 19 }, { date: '2026-12-11', cloud: 35, temp: 19 },
        { date: '2026-12-12', cloud: 0,  temp: 18 }, { date: '2026-12-13', cloud: 0,  temp: 16 },
        { date: '2026-12-14', cloud: 0,  temp: 17 }, { date: '2026-12-15', cloud: 4,  temp: 19 },
        { date: '2026-12-16', cloud: 67, temp: 21 }
      ]
    },
    {
      id: 'slooh',
      name: 'Slooh (Canary Islands)',
      shortName: 'Tenerife, Spain',
      location: 'Teide Observatory, Tenerife',
      tz: 'Atlantic/Canary',
      tzLabel: 'Canary time (WET)',
      obsStartH: 20, obsEndH: 6,
      lat: 28.30, lon: -16.51,
      control: 'mission', noSetup: true, valueRank: 4,
      priceMain: '$4.95 / mo', priceUnit: '$49.95/yr · $19.95/mo Advanced',
      perPhoto: '< £0.50', perPhotoSub: 'instant color pic · shared mission',
      ease: 5, easeText: 'Zero editing software needed',
      bortle: 'Bortle 2', clearYr: '290 nights/yr',
      gear: '14"–20" robotic domes (Tenerife & Chile)',
      summary: 'Schedule 5–10 min live missions (shared with other members) and get finished color images with zero software.',
      links: [{ label: 'Visit slooh.com', url: 'https://www.slooh.com', primary: true }],
      nights: [
        { date: '2026-12-10', cloud: 67, temp: 7 }, { date: '2026-12-11', cloud: 14, temp: 6 },
        { date: '2026-12-12', cloud: 83, temp: 4 }, { date: '2026-12-13', cloud: 100, temp: 4 },
        { date: '2026-12-14', cloud: 74, temp: 4 }, { date: '2026-12-15', cloud: 18, temp: 6 },
        { date: '2026-12-16', cloud: 1,  temp: 5 }
      ]
    },
    {
      id: 'telescopelive',
      name: 'Telescope Live',
      shortName: 'Atacama, Chile',
      location: 'El Sauce, Chile (+ Spain & AU)',
      tz: 'America/Santiago',
      tzLabel: 'Chile time (CLT)',
      obsStartH: 22, obsEndH: 5,
      lat: -30.47, lon: -70.76,
      control: 'shared', noSetup: true, valueRank: 4,
      priceMain: '£6 / mo', priceUnit: 'Bronze (5 credits) · shared data',
      perPhoto: '~£1.20', perPhotoSub: 'shared $100k-scope raw frames',
      ease: 4, easeText: 'No telescope ops · edit in free Siril',
      bortle: 'Bortle 1', clearYr: '320 nights/yr',
      gear: 'PlaneWave CDK24, Takahashi FSQ-106ED',
      summary: 'Best raw image depth per pound, but Bronze uses shared pre-captured data (other members get the same frames — your edit, not exclusive capture).',
      links: [{ label: 'Visit telescope.live', url: 'https://telescope.live', primary: true }],
      nights: [
        { date: '2026-12-10', cloud: 74, temp: 16 }, { date: '2026-12-11', cloud: 55, temp: 15 },
        { date: '2026-12-12', cloud: 70, temp: 14 }, { date: '2026-12-13', cloud: 5,  temp: 14 },
        { date: '2026-12-14', cloud: 0,  temp: 18 }, { date: '2026-12-15', cloud: 58, temp: 20 },
        { date: '2026-12-16', cloud: 88, temp: 21 }
      ]
    },
    {
      id: 'itelescope',
      name: 'iTelescope.net',
      shortName: 'New Mexico, USA',
      location: 'Mayhill, New Mexico (+ Spain, AU)',
      tz: 'America/Denver',
      tzLabel: 'New Mexico time (MST)',
      obsStartH: 19, obsEndH: 5,
      lat: 32.90, lon: -105.53,
      control: 'live', noSetup: true, valueRank: 6,
      priceMain: '$39.95 / mo', priceUnit: 'Plan 40 (28 days)',
      perPhoto: '~£25 – £80+', perPhotoSub: 'pro points burn quickly',
      ease: 2, easeText: 'Steeper pro queue interface',
      bortle: 'Bortle 1–2', clearYr: '280 nights/yr',
      gear: 'Research-grade Takahashi & Planewave fleet',
      summary: 'Direct pro control across 4 continents. Very reliable skies in New Mexico, though pricier and steeper learning curve than China smart scopes.',
      links: [{ label: 'Visit itelescope.net', url: 'https://www.itelescope.net', primary: true }],
      nights: [
        { date: '2026-12-10', cloud: 0,  temp: 2  }, { date: '2026-12-11', cloud: 0,  temp: 3 },
        { date: '2026-12-12', cloud: 2,  temp: 2  }, { date: '2026-12-13', cloud: 11, temp: -4 },
        { date: '2026-12-14', cloud: 0,  temp: 1  }, { date: '2026-12-15', cloud: 64, temp: 4 },
        { date: '2026-12-16', cloud: 33, temp: 4  }
      ]
    },
    {
      id: 'starfront',
      name: 'Starfront Observatories',
      shortName: 'Texas, USA',
      location: 'Rockwood, Texas, USA',
      tz: 'America/Chicago',
      tzLabel: 'Texas time (CST)',
      obsStartH: 19, obsEndH: 5,
      lat: 31.49, lon: -99.38,
      control: 'live', noSetup: false, valueRank: 7,
      priceMain: '$99 / mo', priceUnit: '+ $99 setup · ship your own Dwarf',
      perPhoto: 'Unlimited', perPhotoSub: 'your Dwarf mini hosted in Bortle 1',
      ease: 4, easeText: 'Requires shipping your own telescope',
      bortle: 'Bortle 1', clearYr: '240 nights/yr',
      gear: 'Shared "Seestar Bar" for Dwarf mini / Seestar',
      summary: 'Ship and host your actual Dwarf mini under Bortle 1 Texas skies. Fun long-term option, though shipping + $99/mo is pricey vs renting by the night.',
      links: [{ label: 'Visit starfront.space', url: 'https://www.starfront.space', primary: true }],
      nights: [
        { date: '2026-12-10', cloud: 0,  temp: 6  }, { date: '2026-12-11', cloud: 25, temp: 12 },
        { date: '2026-12-12', cloud: 0,  temp: 10 }, { date: '2026-12-13', cloud: 10, temp: 3 },
        { date: '2026-12-14', cloud: 2,  temp: 6  }, { date: '2026-12-15', cloud: 51, temp: 9 },
        { date: '2026-12-16', cloud: 65, temp: 12 }
      ]
    },
    {
      id: 'spain_pro',
      name: 'RoboScopes / OMI Lijiang',
      shortName: 'Spain / Yunnan',
      location: 'Southern Spain & Yunnan, China',
      tz: 'Europe/Madrid',
      tzLabel: 'Spain time (CET)',
      obsStartH: 20, obsEndH: 6,
      lat: 37.38, lon: -2.23,
      control: 'live', noSetup: false, valueRank: 8,
      priceMain: '€500+ / mo', priceUnit: 'Dedicated full-rig monthly lease',
      perPhoto: 'Unlimited', perPhotoSub: 'private pro rig (N.I.N.A. setup)',
      ease: 1, easeText: 'Pro only · full remote desktop setup',
      bortle: 'Bortle 1–2', clearYr: '280 nights/yr',
      gear: 'Dedicated Takahashi FSQ-106 / AG Optical rigs',
      summary: 'Full private observatory leases in Spain and 3,170m Yunnan, China. Requires pro astrophotography software setup.',
      links: [
        { label: 'RoboScopes (Spain)', url: 'https://www.roboscopes.com', primary: true },
        { label: 'OMI Astro (China)', url: 'https://omiastro.com', primary: false }
      ],
      nights: [
        { date: '2026-12-10', cloud: 0,  temp: 10 }, { date: '2026-12-11', cloud: 0,  temp: 11 },
        { date: '2026-12-12', cloud: 0,  temp: 7  }, { date: '2026-12-13', cloud: 0,  temp: 9 },
        { date: '2026-12-14', cloud: 0,  temp: 7  }, { date: '2026-12-15', cloud: 67, temp: 5 },
        { date: '2026-12-16', cloud: 30, temp: 7  }
      ]
    }
  ];

  // Home location: syncs automatically from URL params or isitstarry.com saved place
  const HOME = {
    name: 'London', lat: 51.51, lon: -0.13, tz: null,
    nights: [
      { date: '2026-12-10', cloud: 98, temp: 9 }, { date: '2026-12-11', cloud: 7,  temp: 3 },
      { date: '2026-12-12', cloud: 92, temp: 10 }, { date: '2026-12-13', cloud: 100, temp: 9 },
      { date: '2026-12-14', cloud: 100, temp: 12 }, { date: '2026-12-15', cloud: 100, temp: 9 },
      { date: '2026-12-16', cloud: 83, temp: 9 }
    ]
  };
  try {
    const qp = new URLSearchParams(location.search);
    const qLat = parseFloat(qp.get('lat')), qLon = parseFloat(qp.get('lon'));
    if (isFinite(qLat) && isFinite(qLon) && Math.abs(qLat) <= 90 && Math.abs(qLon) <= 180) {
      HOME.lat = qLat; HOME.lon = qLon;
      if (qp.get('name')) HOME.name = qp.get('name').split(',')[0].trim();
    } else {
      const saved = JSON.parse(localStorage.getItem('starry.place') || 'null');
      if (saved && typeof saved.lat === 'number' && typeof saved.lon === 'number' && saved.name) {
        HOME.name = String(saved.name).split(',')[0].trim();
        HOME.lat = saved.lat; HOME.lon = saved.lon;
      }
    }
  } catch {}

  const homePillName = document.getElementById('home-pill-name');
  if (homePillName) homePillName.textContent = HOME.name;

  // Dual Timezone Converter (Exact IANA observatory local hours <-> Your local hours)
  const pad2 = (n) => String(n).padStart(2, '0');
  const USER_TZ = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
  })();

  function tzOffsetMin(date, tz) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
      }).formatToParts(date);
      const get = (t) => Number(parts.find(p => p.type === t)?.value || 0);
      const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
      return Math.round((asUtc - date.getTime()) / 60000);
    } catch { return 0; }
  }

  function localClockToUtc(isoDate, hour, tz, addDay = 0) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const rough = new Date(Date.UTC(y, m - 1, d + addDay, hour, 0, 0));
    const off1 = tzOffsetMin(rough, tz);
    const est = new Date(rough.getTime() - off1 * 60000);
    const off2 = tzOffsetMin(est, tz);
    return new Date(rough.getTime() - off2 * 60000);
  }

  function fmtClock(date, tz) {
    try {
      return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
    } catch {
      return pad2(date.getUTCHours()) + ':' + pad2(date.getUTCMinutes());
    }
  }

  function tzShortName(date, tz) {
    try {
      const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, timeZoneName: 'short' }).formatToParts(date);
      return p.find(x => x.type === 'timeZoneName')?.value || tz;
    } catch { return 'Local'; }
  }

  function timeOfDayCue(startDate, endDate, tz) {
    const mid = new Date((startDate.getTime() + endDate.getTime()) / 2);
    const h = Number(fmtClock(mid, tz).slice(0, 2));
    if (h >= 6 && h < 12) return 'Morning';
    if (h >= 12 && h < 18) return 'Afternoon';
    if (h >= 18 && h < 22) return 'Evening';
    return 'Overnight';
  }

  function getWindowTimes(o, isoDate) {
    const homeTz = HOME.tz || USER_TZ;
    const startUtc = localClockToUtc(isoDate, o.obsStartH, o.tz, 0);
    const endAdd = o.obsEndH <= o.obsStartH ? 1 : 0;
    const endUtc = localClockToUtc(isoDate, o.obsEndH, o.tz, endAdd);
    const obsRange = `${pad2(o.obsStartH)}:00 – ${pad2(o.obsEndH)}:00`;
    const uStart = fmtClock(startUtc, homeTz);
    const uEnd = fmtClock(endUtc, homeTz);
    const uTz = tzShortName(startUtc, homeTz);
    const cue = timeOfDayCue(startUtc, endUtc, homeTz);
    const userRange = `${uStart} – ${uEnd}`;
    return {
      startUtc, endUtc,
      obsRange, obsZone: o.tzLabel,
      userRange, userZone: `${uTz} (${cue})`,
      bookingMsg: (dayStr) => `Hi, I'd like to rent a telescope at ${o.name} on ${dayStr} from ${obsRange} ${o.tzLabel} (${userRange} ${uTz} my time).`
    };
  }

  const CLEAR_CUTOFF = 25;
  const PREFS = { noSetup: true, myControl: true, budgetOnly: true };

  let dayIdx = 0;
  let selectedId = null;
  let activeView = 'globe';

  function nightOf(o, d = dayIdx) {
    return (o.nights && o.nights[d]) || { date: FALLBACK_DAYS[d] || '2026-12-10', cloud: 50, temp: 10 };
  }
  function isClear(o, d = dayIdx) { return nightOf(o, d).cloud <= CLEAR_CUTOFF; }
  function matchesPrefs(o) {
    if (PREFS.noSetup && !o.noSetup) return false;
    if (PREFS.myControl && o.control !== 'live') return false;
    if (PREFS.budgetOnly && o.valueRank > 4) return false;
    return true;
  }
  function isGreen(o, d = dayIdx) { return isClear(o, d) && matchesPrefs(o); }

  function formatDayShort(iso, idx) {
    if (idx === 0) return 'Tonight';
    return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
  }
  function formatDayDate(iso) {
    return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  }
  function formatFullDay(iso, idx) {
    const base = formatDayDate(iso);
    if (idx === 0) return `Tonight (${base})`;
    return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  }

  /* ---------- Astronomical Moon Phase & Illumination (Meeus Synodic Cycle) ---------- */
  function moonInfo(isoDate) {
    const ms = Date.parse(isoDate + 'T23:00:00Z');
    const jd = ms / 86400000 + 2440587.5;
    const synodic = 29.530588853;
    const phase = (((jd - 2451550.1) / synodic) % 1 + 1) % 1;
    const illum = Math.round(((1 - Math.cos(2 * Math.PI * phase)) / 2) * 100);
    let label = 'New Moon';
    if (phase >= 0.04 && phase < 0.22) label = 'Waxing Crescent';
    else if (phase >= 0.22 && phase < 0.28) label = 'First Quarter';
    else if (phase >= 0.28 && phase < 0.47) label = 'Waxing Gibbous';
    else if (phase >= 0.47 && phase < 0.53) label = 'Full Moon';
    else if (phase >= 0.53 && phase < 0.72) label = 'Waning Gibbous';
    else if (phase >= 0.72 && phase < 0.78) label = 'Last Quarter';
    else if (phase >= 0.78 && phase < 0.96) label = 'Waning Crescent';
    const note = illum <= 20 ? 'Dark sky — great for faint nebulae & galaxies'
      : illum <= 50 ? 'Moderate moon — good for bright clusters & nebulae'
      : 'Bright moon — best for narrowband, Moon or planets';
    return { phase, illum, label, note };
  }

  function greensForDay(d = dayIdx) {
    return OPTIONS.filter(o => isGreen(o, d)).sort((a, b) => a.valueRank - b.valueRank || nightOf(a, d).cloud - nightOf(b, d).cloud);
  }

  function findBestUpcoming() {
    let best = null;
    for (let d = 0; d < 7; d++) {
      const greens = greensForDay(d);
      if (greens.length) {
        const o = greens[0];
        const n = nightOf(o, d);
        const m = moonInfo(n.date);
        const moonPenalty = m.illum * 0.35;
        const score = (10 - o.valueRank) * 20 + (25 - n.cloud) - moonPenalty - d * 2;
        if (!best || score > best.score) best = { o, d, score };
      }
    }
    return best;
  }

  function toIcsUtc(date) {
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  }

  function downloadIcs(o, d) {
    const n = nightOf(o, d);
    const w = getWindowTimes(o, n.date);
    const ymd = n.date.replace(/-/g, '');
    const uid = `isitstarry-remote-${o.id}-${ymd}@isitstarry.com`;
    const stamp = toIcsUtc(new Date());
    const url = o.links[0].url;
    const summary = `Rent remote telescope: ${o.name} (${n.cloud}% cloud)`;
    const desc = [
      `Clear night forecast (${n.cloud}% cloud, ${n.temp}C) at ${o.location}.`,
      `Price: ${o.priceMain} (${o.priceUnit}).`,
      `Observatory local hours: ${w.obsRange} ${w.obsZone}.`,
      `Your local hours: ${w.userRange} ${w.userZone}.`,
      `Book here: ${url}`,
      `Planned via https://isitstarry.com/remote.html`
    ].join('\\n');

    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Is it starry?//Remote Planner//EN',
      'BEGIN:VEVENT',
      `UID:${uid}`, `DTSTAMP:${stamp}`,
      `DTSTART:${toIcsUtc(w.startUtc)}`,
      `DTEND:${toIcsUtc(w.endUtc)}`,
      `SUMMARY:${summary}`, `DESCRIPTION:${desc}`, `LOCATION:${o.location}`, `URL:${url}`,
      'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY',
      `DESCRIPTION:Book ${o.name} before clear window starts (${w.obsRange} ${w.obsZone})`,
      'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rent-${o.id}-${n.date}.ics`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
  }

  /* ---------- Compact Continents + Fibonacci Land Dots ---------- */
  const LAND_POLYS = [
    [[-166,65],[-150,70],[-125,70],[-95,68],[-80,62],[-65,58],[-55,48],[-68,44],[-76,35],[-81,25],[-84,30],[-97,26],[-97,20],[-87,21],[-84,10],[-78,8],[-88,14],[-105,20],[-114,31],[-124,40],[-125,49],[-136,58],[-152,60],[-166,65]],
    [[-52,60],[-42,60],[-20,70],[-22,81],[-50,82],[-65,76],[-54,68],[-52,60]],
    [[-78,9],[-62,10],[-50,0],[-35,-6],[-38,-14],[-41,-22],[-52,-33],[-65,-42],[-68,-54],[-74,-52],[-73,-40],[-71,-30],[-71,-18],[-81,-5],[-78,9]],
    [[-6,50],[1.5,51],[1,53],[-2,58],[-6,58],[-8,54],[-6,50]],
    [[-9,37],[-9,43],[-2,43],[-4,48],[3,51],[8,54],[10,58],[5,61],[15,69],[28,70],[40,66],[42,56],[40,46],[28,41],[23,37],[16,38],[12,44],[5,43],[0,39],[-5,36],[-9,37]],
    [[-17,15],[-13,28],[-6,36],[10,37],[12,33],[25,31],[33,31],[43,12],[51,11],[41,-2],[40,-15],[35,-25],[27,-33],[18,-34],[14,-22],[12,-6],[9,4],[-8,5],[-17,15]],
    [[44,-25],[49,-13],[50,-16],[47,-25],[44,-25]],
    [[27,41],[40,45],[42,65],[70,72],[105,74],[140,71],[170,66],[162,56],[140,54],[135,43],[129,35],[121,39],[122,31],[119,24],[108,21],[109,12],[102,13],[100,6],[104,1],[98,8],[92,21],[87,22],[80,8],[72,21],[67,25],[57,26],[50,30],[59,22],[52,16],[44,13],[36,28],[35,36],[27,41]],
    [[130,31],[136,34],[141,38],[145,44],[140,42],[135,36],[130,31]],
    [[96,5],[105,-6],[115,-8],[120,-8],[115,-3],[108,1],[118,5],[118,-2],[105,-2],[96,5]],
    [[132,-2],[148,-9],[146,-4],[136,-2],[132,-2]],
    [[114,-22],[122,-17],[130,-12],[136,-12],[142,-11],[146,-18],[153,-28],[150,-37],[140,-38],[135,-34],[125,-33],[115,-34],[114,-22]],
    [[167,-46],[172,-41],[178,-37],[174,-36],[171,-43],[167,-46]]
  ];

  function pointInPoly(lon, lat, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi + 1e-9) + xi)) inside = !inside;
    }
    return inside;
  }

  const LAND_DOTS = [];
  const N_FIB = 6800, PHI = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N_FIB; i++) {
    const y = 1 - (i / (N_FIB - 1)) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = PHI * i;
    const x = Math.cos(theta) * rad, z = Math.sin(theta) * rad;
    const lat = Math.asin(y) * 180 / Math.PI;
    const lon = Math.atan2(x, z) * 180 / Math.PI;
    for (let p = 0; p < LAND_POLYS.length; p++) {
      if (pointInPoly(lon, lat, LAND_POLYS[p])) { LAND_DOTS.push({ x, y, z }); break; }
    }
  }

  /* ---------- 3D Rotating Celestial Starfield ---------- */
  const STARS_3D = [];
  let seed = 4219;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 240; i++) {
    const u = rand() * 2 - 1;
    const th = rand() * Math.PI * 2;
    const sr = Math.sqrt(Math.max(0, 1 - u * u));
    const bright = rand() > 0.90;
    STARS_3D.push({
      x: sr * Math.cos(th), y: u, z: sr * Math.sin(th),
      r: bright ? 1.35 + rand() * 0.7 : 0.45 + rand() * 0.75,
      a: bright ? 0.65 + rand() * 0.3 : 0.16 + rand() * 0.34,
      tw: rand() * Math.PI * 2,
      sp: 0.0012 + rand() * 0.0018,
      glint: bright
    });
  }

  /* ---------- Live 3D ISS Orbital Propagator (CelesTrak OMM + Keplerian J2 Fallback) ---------- */
  const DEG = Math.PI / 180;
  const TWO_PI = Math.PI * 2;
  let issElem = null; // parsed live OMM when fetched

  function parseIssOmm(obj) {
    const e = Array.isArray(obj) ? obj[0] : obj;
    if (!e || !e.EPOCH || !e.MEAN_MOTION) return null;
    const epochStr = String(e.EPOCH).trim();
    const epochMs = Date.parse(/[Z+-]\d*:?\d*$/.test(epochStr) ? epochStr : epochStr + 'Z');
    const mm = Number(e.MEAN_MOTION), inc = Number(e.INCLINATION), raan = Number(e.RA_OF_ASC_NODE);
    const argp = Number(e.ARG_OF_PERICENTER), ma = Number(e.MEAN_ANOMALY), ecc = Number(e.ECCENTRICITY) || 0.0005;
    if (![epochMs, mm, inc, raan, argp, ma].every(Number.isFinite) || mm <= 0) return null;
    const n0 = (mm * TWO_PI) / 86400;
    const a = Math.cbrt(398600.4418 / (n0 * n0));
    const iRad = inc * DEG;
    const factor = (1.08262668e-3 * 6378.137 * 6378.137) / (a * a);
    return {
      epochMs, a, ecc, iRad, n0,
      raan0: raan * DEG, argp0: argp * DEG, ma0: ma * DEG,
      raanDot: -1.5 * factor * n0 * Math.cos(iRad),
      argpDot: 0.75 * factor * n0 * (5 * Math.cos(iRad) ** 2 - 1)
    };
  }

  function gmstRad(ms) {
    const jd = ms / 86400000 + 2440587.5;
    const d = jd - 2451545.0;
    return ((280.46061837 + 360.98564736629 * d) % 360) * DEG;
  }

  function getIssLatLon(ms) {
    if (issElem) {
      const dt = (ms - issElem.epochMs) / 1000;
      const raan = issElem.raan0 + issElem.raanDot * dt;
      const argp = issElem.argp0 + issElem.argpDot * dt;
      const M = issElem.ma0 + issElem.n0 * dt;
      const u = argp + M + 2 * issElem.ecc * Math.sin(M);
      const x = Math.cos(raan) * Math.cos(u) - Math.sin(raan) * Math.sin(u) * Math.cos(issElem.iRad);
      const y = Math.sin(raan) * Math.cos(u) + Math.cos(raan) * Math.sin(u) * Math.cos(issElem.iRad);
      const z = Math.sin(u) * Math.sin(issElem.iRad);
      const g = gmstRad(ms);
      const xe = x * Math.cos(g) + y * Math.sin(g);
      const ye = -x * Math.sin(g) + y * Math.cos(g);
      return { lat: Math.asin(Math.max(-1, Math.min(1, z))) / DEG, lon: Math.atan2(ye, xe) / DEG, live: true };
    }
    // Realistic 51.64° inclined 92.9-minute real-time orbit fallback (works offline & in embeds)
    const T = 92.9 * 60 * 1000;
    const phase = ((ms % T) / T) * TWO_PI;
    const inc = 51.64 * DEG;
    const ascNode = (2.15 - ((ms / 86400000) * TWO_PI)) % TWO_PI;
    const lat = Math.asin(Math.sin(inc) * Math.sin(phase)) / DEG;
    const lonEci = Math.atan2(Math.cos(inc) * Math.sin(phase), Math.cos(phase));
    let lon = ((lonEci + ascNode) / DEG + 540) % 360 - 180;
    return { lat, lon, live: false };
  }

  async function fetchIssLive() {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4000);
      const res = await fetch('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON', { signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) return;
      const parsed = parseIssOmm(await res.json());
      if (parsed) {
        issElem = parsed;
        const p = document.getElementById('iss-pill');
        if (p) p.textContent = '◇ ISS LIVE · CELESTRAK';
      }
    } catch { /* seamless fallback orbit already active */ }
  }

  function latLonToXYZ(lat, lon) {
    const la = lat * DEG, lo = lon * DEG, c = Math.cos(la);
    return { x: c * Math.sin(lo), y: Math.sin(la), z: c * Math.cos(lo) };
  }

  let autoSpin = true;
  let rotLon = -113 * DEG;
  let rotLat = 0.34;
  let targetLon = null, targetLat = null;
  let dragging = false, lastX = 0, lastY = 0, downX = 0, downY = 0;
  let hoveredHit = null;

  const canvas = document.getElementById('globe');
  const ctx = canvas.getContext('2d');
  const tip = document.getElementById('tip');
  const isLight = () => document.documentElement.getAttribute('data-theme') === 'light';

  function focusSite(o, stopSpin = false) {
    if (!o) return;
    selectedId = o.id;
    targetLon = -o.lon * DEG;
    targetLat = Math.max(-0.9, Math.min(0.9, o.lat * DEG * 0.82));
    if (stopSpin) { autoSpin = false; updateSpinBtn(); }
    renderCard();
  }

  function selectDay(d, preferSiteId = null) {
    dayIdx = Math.max(0, Math.min(6, d));
    const greens = greensForDay(dayIdx);
    if (preferSiteId && greens.some(g => g.id === preferSiteId)) {
      focusSite(OPTIONS.find(x => x.id === preferSiteId), true);
    } else if (greens.length) {
      focusSite(greens[0], false);
    } else {
      selectedId = null;
      renderCard();
    }
    renderDayStrip();
    renderRecommendation();
    if (activeView === 'month') renderMonth();
    else renderPlanner();
  }

  function renderRecommendation() {
    const el = document.getElementById('rec-bar');
    const homeCloudy = HOME.nights.filter(n => n.cloud > CLEAR_CUTOFF).length;
    const best = findBestUpcoming();
    if (!best) {
      el.className = 'rec-bar';
      el.innerHTML = `<div class="rec-txt"><b>${HOME.name}</b> is cloudy ${homeCloudy}/7 nights. No matching hubs are clear this week under your current toggles — try turning off a filter.</div>`;
      return;
    }
    const n = nightOf(best.o, best.d);
    const m = moonInfo(n.date);
    const w = getWindowTimes(best.o, n.date);
    const dayStr = formatFullDay(n.date, best.d);
    el.className = 'rec-bar has-green';
    el.innerHTML = `
      <div class="rec-txt">
        <span class="rec-kicker">BEST NIGHT TO BOOK THIS WEEK</span>
        <div class="rec-main"><b>${dayStr}</b> · <span>${best.o.name}</span> (${best.o.shortName}) — <span class="g">${n.cloud}% cloud · Moon ${m.illum}% · ${best.o.priceMain}</span></div>
        <div class="rec-sub">${HOME.name} is cloudy ${homeCloudy}/7 nights · Book <b>${w.obsRange} ${w.obsZone}</b> (${w.userRange} ${w.userZone})</div>
      </div>
      <div class="rec-acts">
        <button class="rbtn" id="rec-jump" type="button">Show on Globe</button>
        <button class="rbtn green" id="rec-ics" type="button">+ Calendar Reminder</button>
      </div>
    `;
    document.getElementById('rec-jump').addEventListener('click', () => {
      setView('globe');
      selectDay(best.d, best.o.id);
    });
    document.getElementById('rec-ics').addEventListener('click', () => downloadIcs(best.o, best.d));
  }

  function renderDayStrip() {
    const el = document.getElementById('day-strip');
    const days = HOME.nights.map(n => n.date);
    el.innerHTML = days.map((iso, idx) => {
      const greens = greensForDay(idx);
      const hasG = greens.length > 0;
      const homeClear = HOME.nights[idx] && HOME.nights[idx].cloud <= CLEAR_CUTOFF;
      return `
        <button type="button" class="day-tab ${idx === dayIdx ? 'on' : ''} ${hasG ? 'has-g' : ''}" data-day="${idx}">
          <div class="dt-top">
            <span>${formatDayShort(iso, idx)}</span>
            ${hasG ? `<span class="g-dot"></span>` : `<span class="m-dash">—</span>`}
          </div>
          <div class="dt-date">${formatDayDate(iso)}</div>
          <div class="dt-meta">${hasG ? `${greens.length} clear pick${greens.length > 1 ? 's' : ''}` : homeClear ? `${HOME.name} clear` : 'No clear picks'}</div>
        </button>
      `;
    }).join('');
    el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => selectDay(Number(b.dataset.day))));
  }

  function renderCard() {
    const card = document.getElementById('card');
    const greens = greensForDay(dayIdx);
    const dayIso = HOME.nights[dayIdx]?.date || FALLBACK_DAYS[dayIdx];
    const dayStr = formatFullDay(dayIso, dayIdx);

    if (!greens.length) {
      const nextBest = findBestUpcoming();
      card.className = 'card is-empty';
      card.innerHTML = `
        <div>
          <div class="empty-kicker">${dayStr}</div>
          <h2 class="c-name">No clear matches on this night.</h2>
          <p class="plain-note">Everything matching your toggles is cloudy on ${dayStr}. Muted red dots on the globe show where the other observatories sit.</p>
          ${nextBest ? (() => {
            const nb = nightOf(nextBest.o, nextBest.d);
            const nw = getWindowTimes(nextBest.o, nb.date);
            return `
              <div class="next-box">
                <div class="p-lbl">Next Clear Best Pick</div>
                <div class="next-val">${formatFullDay(nb.date, nextBest.d)} — ${nextBest.o.name}</div>
                <div class="p-sub">${nb.cloud}% cloud · ${nextBest.o.priceMain} · ${nw.obsRange} ${nw.obsZone} (${nw.userRange} your time)</div>
                <button class="link-btn green-btn" id="jump-next-g" type="button" style="margin-top:12px;width:100%;">
                  <span>Jump to ${formatDayShort(nb.date, nextBest.d)} (${nb.cloud}% cloud)</span><span>→</span>
                </button>
              </div>
            `;
          })() : ''}
        </div>
        <div class="stepper">
          <button id="prev-day" type="button">← Prev Night</button>
          <span>${dayStr}</span>
          <button id="next-day" type="button">Next Night →</button>
        </div>
      `;
      const j = document.getElementById('jump-next-g');
      if (j && nextBest) j.addEventListener('click', () => selectDay(nextBest.d, nextBest.o.id));
      document.getElementById('prev-day').addEventListener('click', () => selectDay((dayIdx + 6) % 7));
      document.getElementById('next-day').addEventListener('click', () => selectDay((dayIdx + 1) % 7));
      return;
    }

    const o = greens.find(x => x.id === selectedId) || greens[0];
    selectedId = o.id;
    const idx = greens.findIndex(x => x.id === o.id);
    const isBest = idx === 0;
    const n = nightOf(o, dayIdx);
    const m = moonInfo(n.date);
    const w = getWindowTimes(o, n.date);
    const dotsHtml = Array.from({ length: 5 }, (_, i) => `<i class="${i < o.ease ? 'on' : ''}"></i>`).join('');

    card.className = 'card ' + (isBest ? 'is-green' : 'is-amber');
    card.innerHTML = `
      <div>
        <div class="green-banner">
          <span>${isBest ? '● BEST PICK' : '● GOOD BACKUP PICK'} · ${dayStr}</span>
          <span>${n.cloud}% CLOUD · MOON ${m.illum}% · ${n.temp}°C</span>
        </div>

        <div class="c-head">
          <div class="c-loc">${o.location} · ${o.bortle}</div>
          <h2 class="c-name">${o.name}</h2>
        </div>

        <div class="price-hero">
          <div>
            <div class="p-lbl">Price</div>
            <div class="p-big green">${o.priceMain}</div>
            <div class="p-sub">${o.priceUnit}</div>
          </div>
          <div>
            <div class="p-lbl">Est. Per Photo</div>
            <div class="p-big">${o.perPhoto}</div>
            <div class="p-sub">${o.perPhotoSub}</div>
          </div>
        </div>

        <div class="hours-box">
          <div>
            <div class="p-lbl">Ask Them For (Local)</div>
            <div class="hb-val">${w.obsRange}</div>
            <div class="hb-sub">${w.obsZone}</div>
          </div>
          <div>
            <div class="p-lbl">Your Local Hours</div>
            <div class="hb-val">${w.userRange}</div>
            <div class="hb-sub">${w.userZone}</div>
          </div>
        </div>

        <div class="specs">
          <div class="sp-row"><span class="sp-k">Moon &amp; Sky</span><span class="sp-v">${m.label} (${m.illum}%) · ${m.note}</span></div>
          <div class="sp-row"><span class="sp-k">Control</span><span class="sp-v">${o.control === 'live' ? 'You control it · 100% your photo' : o.control === 'mission' ? 'Shared live mission' : 'Shared data archive (your edit)'}</span></div>
          <div class="sp-row"><span class="sp-k">Ease vs Dwarf mini</span><span class="sp-v"><span class="dots-5">${dotsHtml}</span>${o.easeText}</span></div>
          <div class="sp-row"><span class="sp-k">Telescope</span><span class="sp-v">${o.gear}</span></div>
        </div>

        <p class="plain-note">${o.summary}</p>

        <div class="links">
          <a class="link-btn green-btn" href="${o.links[0].url}" target="_blank" rel="noopener noreferrer">
            <span>${o.links[0].label}</span><span>↗</span>
          </a>
          <button class="link-btn sec" id="btn-copy" type="button">
            <span>Copy Booking Times</span><span>⎘</span>
          </button>
          <button class="link-btn sec" id="btn-ics" type="button">
            <span>+ Calendar</span><span>.ICS</span>
          </button>
        </div>
      </div>

      <div class="stepper">
        <button id="prev-opt" type="button" ${greens.length < 2 ? 'disabled' : ''}>← Prev Pick</button>
        <span>#${idx + 1} of ${greens.length} clear on ${formatDayShort(dayIso, dayIdx)}</span>
        <button id="next-opt" type="button" ${greens.length < 2 ? 'disabled' : ''}>Next Pick →</button>
      </div>
    `;

    document.getElementById('btn-ics').addEventListener('click', () => downloadIcs(o, dayIdx));
    const cpBtn = document.getElementById('btn-copy');
    cpBtn.addEventListener('click', async () => {
      const msg = w.bookingMsg(dayStr);
      try { await navigator.clipboard.writeText(msg); } catch {}
      cpBtn.innerHTML = '<span>Copied!</span><span>✓</span>';
      setTimeout(() => { cpBtn.innerHTML = '<span>Copy Booking Times</span><span>⎘</span>'; }, 1800);
    });
    if (greens.length > 1) {
      document.getElementById('prev-opt').addEventListener('click', () => focusSite(greens[(idx - 1 + greens.length) % greens.length], true));
      document.getElementById('next-opt').addEventListener('click', () => focusSite(greens[(idx + 1) % greens.length], true));
    }
  }

  function renderPlanner() {
    const el = document.getElementById('planner-view');
    const matching = OPTIONS.filter(matchesPrefs).sort((a, b) => a.valueRank - b.valueRank);
    const days = HOME.nights.map(n => n.date);

    if (!matching.length) {
      el.innerHTML = `<div class="empty-plan">No telescopes match your active toggles. Uncheck a filter above to see options.</div>`;
      return;
    }

    const bestIdByDay = days.map((_, di) => {
      const g = greensForDay(di);
      return g.length ? g[0].id : null;
    });

    el.innerHTML = `
      <div class="plan-table-wrap">
        <table class="plan-table">
          <thead>
            <tr>
              <th>Telescope &amp; Local Hours</th>
              ${days.map((iso, i) => {
                const m = moonInfo(iso);
                return `<th class="${i === dayIdx ? 'cur-col' : ''}">${formatDayShort(iso, i)}<br><span>${formatDayDate(iso)} · Moon ${m.illum}%</span></th>`;
              }).join('')}
              <th>Link</th>
            </tr>
          </thead>
          <tbody>
            <tr class="home-row">
              <td><b>${HOME.name} (Home)</b><br><span>Your saved location</span></td>
              ${HOME.nights.map(n => `<td class="${n.cloud <= CLEAR_CUTOFF ? 'home-clear' : 'cloudy-cell'}">${n.cloud <= CLEAR_CUTOFF ? `${n.cloud}%` : '—'}</td>`).join('')}
              <td><a class="t-link" href="./">Home</a></td>
            </tr>
            ${matching.map(o => {
              const w = getWindowTimes(o, days[0] || FALLBACK_DAYS[0]);
              return `
              <tr>
                <td>
                  <b>${o.name}</b><br>
                  <span>${o.priceMain} · ${w.obsRange} ${o.tzLabel.split(' ')[0]} (${w.userRange} yours)</span>
                </td>
                ${o.nights.map((n, di) => {
                  const ok = n.cloud <= CLEAR_CUTOFF;
                  if (!ok) return `<td class="cloudy-cell" title="Cloudy (${n.cloud}%)">—</td>`;
                  const isTop = bestIdByDay[di] === o.id;
                  return `
                    <td class="green-cell ${isTop ? '' : 'is-backup'} ${di === dayIdx && o.id === selectedId ? 'sel' : ''}" data-o="${o.id}" data-d="${di}">
                      <div class="gc-c">${n.cloud}% cloud</div>
                      <div class="gc-s">${isTop ? 'BEST PICK' : 'BACKUP'}</div>
                    </td>
                  `;
                }).join('')}
                <td><a class="t-link" href="${o.links[0].url}" target="_blank" rel="noopener noreferrer">Book ↗</a></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      <div class="plan-hint">Green = <b>BEST PICK</b> for that night. Yellow = <b>BACKUP</b>. Percentages show forecast <b>cloud cover</b> (lower is clearer), with Moon illumination shown in the date header. Click any cell to inspect on the globe.</div>
    `;

    el.querySelectorAll('.green-cell').forEach(td => {
      td.addEventListener('click', () => {
        setView('globe');
        selectDay(Number(td.dataset.d), td.dataset.o);
      });
    });
  }

  /* ---------- 30-Day Whole Month View (7-Day Live Cloud + 30-Day Exact Moon Windows) ---------- */
  function renderMonth() {
    const el = document.getElementById('planner-view');
    const days = HOME.nights.map(n => n.date);
    const startIso = days[0] || FALLBACK_DAYS[0];
    const startDate = new Date(startIso + 'T12:00:00Z');
    const dow = (startDate.getUTCDay() + 6) % 7; // Mon = 0 .. Sun = 6
    const matching = OPTIONS.filter(matchesPrefs).sort((a, b) => a.valueRank - b.valueRank);
    const leadObs = matching[0] || OPTIONS[0];

    const cells = [];
    for (let p = 0; p < dow; p++) cells.push({ pad: true });

    for (let i = 0; i < 30; i++) {
      const dt = new Date(startDate.getTime() + i * 86400000);
      const iso = dt.toISOString().slice(0, 10);
      const m = moonInfo(iso);
      const dateLbl = dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
      if (i < 7) {
        const greens = greensForDay(i);
        const top = greens[0];
        const cls = greens.length ? (top && top.id === leadObs.id ? 'is-green' : 'is-amber') : '';
        const badge = greens.length ? `${nightOf(top, i).cloud}% cloud · ${top.shortName}` : 'Cloudy / skip';
        const note = greens.length ? `${greens.length} clear pick${greens.length > 1 ? 's' : ''} · ${m.label}` : `${HOME.name}: ${HOME.nights[i]?.cloud ?? '—'}% cloud`;
        cells.push({ iso, dateLbl, m, cls, badge, note, dayIndex: i, topObs: top });
      } else {
        const darkMoon = m.illum <= 25;
        cells.push({
          iso, dateLbl, m,
          cls: darkMoon ? 'is-darkmoon' : '',
          badge: darkMoon ? 'Dark-Moon Window' : m.label,
          note: darkMoon ? `Ideal for ${leadObs.name} (${leadObs.clearYr})` : `Moon ${m.illum}% lit · best for bright targets`,
          dayIndex: -1,
          topObs: leadObs
        });
      }
    }

    el.innerHTML = `
      <div class="month-head">
        <div>
          <div class="month-title">Next 30 Nights — Weather + Dark-Moon Windows</div>
          <div class="month-sub">Days 1–7 show live cloud forecasts. Days 8–30 show exact Moon illumination &amp; dashed <b>Dark-Moon Windows</b> (≤ 25% Moon) for planning ahead with ${leadObs.name}.</div>
        </div>
      </div>
      <div class="month-grid">
        ${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => `<div class="m-dow">${d}</div>`).join('')}
        ${cells.map(c => c.pad ? `<div class="m-cell is-pad"></div>` : `
          <button type="button" class="m-cell ${c.cls}" data-di="${c.dayIndex}" data-iso="${c.iso}" data-oid="${c.topObs ? c.topObs.id : leadObs.id}">
            <div class="m-top">
              <span>${c.dateLbl}</span>
              <span class="m-moon">Moon ${c.m.illum}%</span>
            </div>
            <div class="m-badge">${c.badge}</div>
            <div class="m-note">${c.note}</div>
          </button>
        `).join('')}
      </div>
      <div class="plan-hint">Click any highlighted night in the first 7 days to open it on the globe, or click any dashed Dark-Moon night later this month to save a calendar reminder (.ICS).</div>
    `;

    el.querySelectorAll('.m-cell:not(.is-pad)').forEach(btn => {
      btn.addEventListener('click', () => {
        const di = Number(btn.dataset.di);
        const oid = btn.dataset.oid;
        if (di >= 0) {
          setView('globe');
          selectDay(di, oid);
        } else {
          const obs = OPTIONS.find(x => x.id === oid) || leadObs;
          const iso = btn.dataset.iso;
          const w = getWindowTimes(obs, iso);
          const m = moonInfo(iso);
          const ymd = iso.replace(/-/g, '');
          const ics = [
            'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Is it starry?//Month Planner//EN',
            'BEGIN:VEVENT',
            `UID:isitstarry-month-${obs.id}-${ymd}@isitstarry.com`,
            `DTSTAMP:${toIcsUtc(new Date())}`,
            `DTSTART:${toIcsUtc(w.startUtc)}`,
            `DTEND:${toIcsUtc(w.endUtc)}`,
            `SUMMARY:Check remote telescope: ${obs.name} (Moon ${m.illum}%)`,
            `DESCRIPTION:Dark-moon planning reminder (${m.label}, ${m.illum}% lit).\\nCheck live cloud 3-5 days before at https://isitstarry.com/remote.html\\nLocal hours: ${w.obsRange} ${w.obsZone} (${w.userRange} ${w.userZone})`,
            `LOCATION:${obs.location}`, `URL:${obs.links[0].url}`,
            'END:VEVENT', 'END:VCALENDAR'
          ].join('\r\n');
          const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `plan-${obs.id}-${iso}.ics`;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
        }
      });
    });
  }

  /* ---------- 3D Globe + 3D Rotating Starfield + 3-Tier Arcs + Live ISS ---------- */
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const box = canvas.parentElement;
    const rect = box ? box.getBoundingClientRect() : canvas.getBoundingClientRect();
    const w = Math.round(rect.width), h = Math.round(rect.height);
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  if (typeof ResizeObserver === 'function' && canvas.parentElement) {
    new ResizeObserver(resizeCanvas).observe(canvas.parentElement);
  }

  function rotateVec(x, y, z) {
    const cosL = Math.cos(rotLon), sinL = Math.sin(rotLon);
    const cosA = Math.cos(rotLat), sinA = Math.sin(rotLat);
    const x1 = x * cosL + z * sinL;
    const z1 = -x * sinL + z * cosL;
    const y2 = y * cosA - z1 * sinA;
    const z2 = y * sinA + z1 * cosA;
    return { x: x1, y: y2, z: z2 };
  }

  function project(x, y, z, cx, cy, R) {
    const v = rotateVec(x, y, z);
    return { sx: cx + v.x * R, sy: cy - v.y * R, z: v.z };
  }

  let screenHits = [];
  let lastT = performance.now();

  function drawArc(hV, sV, cx, cy, R, lift, style) {
    const STEPS = 32;
    const pts = [];
    for (let s = 0; s <= STEPS; s++) {
      const t = s / STEPS;
      let ax = hV.x * (1 - t) + sV.x * t, ay = hV.y * (1 - t) + sV.y * t, az = hV.z * (1 - t) + sV.z * t;
      const len = Math.hypot(ax, ay, az) || 1;
      const arc = 1 + Math.sin(t * Math.PI) * lift;
      pts.push(project((ax / len) * arc, (ay / len) * arc, (az / len) * arc, cx, cy, R));
    }
    ctx.save();
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.width;
    ctx.globalAlpha = style.alpha;
    if (style.dash) ctx.setLineDash(style.dash);
    if (style.glow) { ctx.shadowColor = style.color; ctx.shadowBlur = style.glow; }
    ctx.beginPath();
    let started = false;
    for (const pt of pts) {
      if (pt.z < 0) { started = false; continue; }
      if (!started) { ctx.moveTo(pt.sx, pt.sy); started = true; }
      else ctx.lineTo(pt.sx, pt.sy);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    // Gentle traveling photon pulse on the #1 best green arc
    if (style.pulsePos != null) {
      const idx = Math.floor(style.pulsePos * STEPS);
      const pt = pts[Math.min(STEPS, Math.max(0, idx))];
      if (pt && pt.z > -0.05) {
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = style.color;
        ctx.beginPath(); ctx.arc(pt.sx, pt.sy, 3.0, 0, TWO_PI); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawGlobe(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    if (targetLon !== null && !dragging) {
      let dLon = targetLon - rotLon;
      while (dLon > Math.PI) dLon -= TWO_PI;
      while (dLon < -Math.PI) dLon += TWO_PI;
      rotLon += dLon * 0.085;
      rotLat += (targetLat - rotLat) * 0.085;
      if (Math.abs(dLon) < 0.004 && Math.abs(targetLat - rotLat) < 0.004) { targetLon = null; targetLat = null; }
    } else if (autoSpin && !dragging) {
      rotLon -= dt * 0.065;
    }

    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) { requestAnimationFrame(drawGlobe); return; }
    ctx.clearRect(0, 0, W, H);

    const light = isLight();
    const cx = W / 2, cy = H / 2 + 6;
    const R = Math.min(W, H) * 0.365;
    const greenHex = light ? '#15803d' : '#34d399';
    const amberHex = light ? '#b45309' : '#f5b942';
    const redHex = light ? '#b91c1c' : '#ef4444';
    const inkHex = light ? '#141310' : '#edebe4';

    /* 1. 3D Starfield rotating in 3D behind the planet! */
    const starR = Math.hypot(W, H) * 0.62;
    ctx.save();
    for (let i = 0; i < STARS_3D.length; i++) {
      const s = STARS_3D[i];
      const rv = rotateVec(s.x, s.y, s.z);
      if (rv.z < -0.15) continue; // front celestial hemisphere
      const sx = cx + rv.x * starR;
      const sy = cy - rv.y * starR;
      if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 4) continue;
      const dC = Math.hypot(sx - cx, sy - cy);
      if (dC < R * 1.01) continue; // occluded behind Earth
      const depthA = rv.z < 0.25 ? Math.max(0.15, (rv.z + 0.15) / 0.4) : 1;
      const tw = 0.72 + 0.28 * Math.sin(now * s.sp + s.tw);
      const alpha = s.a * depthA * tw * (light ? 0.55 : 0.92);
      ctx.fillStyle = inkHex;
      ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.arc(sx, sy, s.r, 0, TWO_PI); ctx.fill();
      if (s.glint && depthA > 0.6) {
        ctx.strokeStyle = inkHex;
        ctx.globalAlpha = alpha * 0.42;
        ctx.lineWidth = 0.6;
        const g = s.r * 3.1;
        ctx.beginPath();
        ctx.moveTo(sx - g, sy); ctx.lineTo(sx + g, sy);
        ctx.moveTo(sx, sy - g); ctx.lineTo(sx, sy + g);
        ctx.stroke();
      }
    }
    ctx.restore();

    /* 2. Monochrome Earth Sphere & Rings */
    ctx.save();
    ctx.strokeStyle = light ? 'rgba(20,19,16,0.06)' : 'rgba(237,235,228,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.13, 0, TWO_PI); ctx.stroke();

    const sphereGrad = ctx.createRadialGradient(cx - R * 0.28, cy - R * 0.28, R * 0.08, cx, cy, R);
    if (light) {
      sphereGrad.addColorStop(0, '#ebe5d8'); sphereGrad.addColorStop(0.72, '#e2dacb'); sphereGrad.addColorStop(1, '#d6cebe');
    } else {
      sphereGrad.addColorStop(0, '#181816'); sphereGrad.addColorStop(0.74, '#0f0f0d'); sphereGrad.addColorStop(1, '#090908');
    }
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TWO_PI); ctx.fillStyle = sphereGrad; ctx.fill();
    ctx.strokeStyle = light ? 'rgba(20,19,16,0.22)' : 'rgba(237,235,228,0.18)';
    ctx.lineWidth = 1; ctx.stroke();

    // Subtle Graticule
    ctx.strokeStyle = light ? 'rgba(20,19,16,0.06)' : 'rgba(237,235,228,0.05)';
    ctx.lineWidth = 0.7;
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath(); let st = false;
      for (let lon = -180; lon <= 180; lon += 10) {
        const v = latLonToXYZ(lat, lon), p = project(v.x, v.y, v.z, cx, cy, R);
        if (p.z > 0) { if (!st) { ctx.moveTo(p.sx, p.sy); st = true; } else ctx.lineTo(p.sx, p.sy); }
        else st = false;
      }
      ctx.stroke();
    }
    for (let lon = -150; lon <= 180; lon += 30) {
      ctx.beginPath(); let st = false;
      for (let lat = -80; lat <= 80; lat += 10) {
        const v = latLonToXYZ(lat, lon), p = project(v.x, v.y, v.z, cx, cy, R);
        if (p.z > 0) { if (!st) { ctx.moveTo(p.sx, p.sy); st = true; } else ctx.lineTo(p.sx, p.sy); }
        else st = false;
      }
      ctx.stroke();
    }

    // Monochrome Land Dots
    ctx.fillStyle = inkHex;
    for (let i = 0; i < LAND_DOTS.length; i++) {
      const d = LAND_DOTS[i], p = project(d.x, d.y, d.z, cx, cy, R);
      if (p.z <= 0.02) continue;
      ctx.globalAlpha = 0.10 + p.z * 0.25;
      ctx.beginPath(); ctx.arc(p.sx, p.sy, 0.9 + p.z * 0.55, 0, TWO_PI); ctx.fill();
    }
    ctx.globalAlpha = 1;

    /* 3. Live 3D ISS Orbital Track & Live Icon (above Earth at 1.075 * R) */
    const nowMs = Date.now();
    const issOrbR = 1.075;
    ctx.save();
    ctx.strokeStyle = light ? 'rgba(20,19,16,0.28)' : 'rgba(237,235,228,0.28)';
    ctx.lineWidth = 0.9;
    ctx.setLineDash([2.5, 4]);
    ctx.beginPath();
    let trackOpen = false;
    for (let m = -45; m <= 45; m += 2.5) {
      const pos = getIssLatLon(nowMs + m * 60000);
      const v = latLonToXYZ(pos.lat, pos.lon);
      const p = project(v.x * issOrbR, v.y * issOrbR, v.z * issOrbR, cx, cy, R);
      const dC = Math.hypot(p.sx - cx, p.sy - cy);
      const visible = p.z > 0 || dC > R * 0.995;
      if (visible) {
        if (!trackOpen) { ctx.moveTo(p.sx, p.sy); trackOpen = true; }
        else ctx.lineTo(p.sx, p.sy);
      } else { trackOpen = false; }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    /* 4. Subtle Home Location Marker */
    const hV = latLonToXYZ(HOME.lat, HOME.lon);
    const hP = project(hV.x, hV.y, hV.z, cx, cy, R);
    if (hP.z > 0.02) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = inkHex;
      ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.arc(hP.sx, hP.sy, 6.2, 0, TWO_PI); ctx.stroke();
      ctx.fillStyle = inkHex;
      ctx.beginPath(); ctx.arc(hP.sx, hP.sy, 2.3, 0, TWO_PI); ctx.fill();
      ctx.font = '500 8.5px "Geist Mono", monospace';
      ctx.fillText(HOME.name.toUpperCase(), hP.sx + 9, hP.sy + 3);
      ctx.restore();
    }

    /* 5. Three-Tier Arcs: Strong Green (#1 Best) + Yellow (#2/#3 Good Backups) */
    const greens = greensForDay(dayIdx);
    const greenIds = new Set(greens.map(g => g.id));
    const pulsePos = (now * 0.00028) % 1;

    // Draw yellow backup arcs first so the strongest green arc always sits cleanly on top
    for (let gi = greens.length - 1; gi >= 0; gi--) {
      const o = greens[gi];
      const sV = latLonToXYZ(o.lat, o.lon);
      const isBest = gi === 0;
      const isSel = o.id === selectedId;
      if (isBest) {
        drawArc(hV, sV, cx, cy, R, 0.22, {
          color: greenHex,
          width: isSel ? 2.5 : 2.1,
          alpha: isSel ? 0.95 : 0.78,
          glow: light ? 0 : 8,
          pulsePos
        });
      } else {
        drawArc(hV, sV, cx, cy, R, 0.17 + gi * 0.02, {
          color: amberHex,
          width: isSel ? 2.0 : 1.35,
          alpha: isSel ? 0.92 : 0.58,
          dash: isSel ? null : [5, 4]
        });
      }
    }

    screenHits = [];

    /* 6. Quiet Muted Red Dots for Cloudy / Unmatched Observatories (unhighlighted) */
    for (const o of OPTIONS) {
      if (greenIds.has(o.id)) continue;
      const v = latLonToXYZ(o.lat, o.lon), p = project(v.x, v.y, v.z, cx, cy, R);
      if (p.z < 0.02) continue;
      const isHov = hoveredHit && hoveredHit.kind === 'obs' && hoveredHit.o.id === o.id;
      screenHits.push({ kind: 'obs', tier: 'red', o, x: p.sx, y: p.sy });
      ctx.save();
      ctx.globalAlpha = isHov ? 0.85 : 0.44 * Math.min(1, p.z * 2.2);
      ctx.fillStyle = redHex;
      ctx.beginPath(); ctx.arc(p.sx, p.sy, isHov ? 4.2 : 3.0, 0, TWO_PI); ctx.fill();
      ctx.restore();
    }

    /* 7. Green (#1 Best) & Yellow (#2/#3 Backups) Observatory Pins */
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.0045);
    const ordered = greens.map((o, rank) => ({ o, rank }))
      .sort((a, b) => ((a.o.id === selectedId || (hoveredHit && hoveredHit.o && hoveredHit.o.id === a.o.id)) ? 1 : 0) -
                      ((b.o.id === selectedId || (hoveredHit && hoveredHit.o && hoveredHit.o.id === b.o.id)) ? 1 : 0));

    for (const { o, rank } of ordered) {
      const v = latLonToXYZ(o.lat, o.lon), p = project(v.x, v.y, v.z, cx, cy, R);
      if (p.z < -0.04) continue;
      const isBest = rank === 0;
      const isSel = o.id === selectedId;
      const isHov = hoveredHit && hoveredHit.kind === 'obs' && hoveredHit.o.id === o.id;
      const pinColor = isBest ? greenHex : amberHex;
      const edgeFade = p.z < 0.15 ? Math.max(0.25, (p.z + 0.04) / 0.19) : 1;
      screenHits.push({ kind: 'obs', tier: isBest ? 'green' : 'amber', o, x: p.sx, y: p.sy });

      ctx.save();
      const gR = (isBest ? 19 : 13) + pulse * (isBest ? 5 : 3);
      const glow = ctx.createRadialGradient(p.sx, p.sy, 2, p.sx, p.sy, gR);
      if (isBest) {
        glow.addColorStop(0, light ? 'rgba(21,128,61,0.40)' : 'rgba(52,211,153,0.52)');
        glow.addColorStop(1, 'rgba(52,211,153,0)');
      } else {
        glow.addColorStop(0, light ? 'rgba(180,83,9,0.30)' : 'rgba(245,185,66,0.38)');
        glow.addColorStop(1, 'rgba(245,185,66,0)');
      }
      ctx.globalAlpha = edgeFade;
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(p.sx, p.sy, gR, 0, TWO_PI); ctx.fill();

      ctx.strokeStyle = pinColor;
      ctx.lineWidth = isSel || isBest ? 1.8 : 1.2;
      ctx.globalAlpha = edgeFade * (isSel ? 0.95 : 0.62 * (1 - pulse * 0.3));
      ctx.beginPath(); ctx.arc(p.sx, p.sy, (isBest ? 11.5 : 8.5) + pulse * (isBest ? 4 : 2.5), 0, TWO_PI); ctx.stroke();

      ctx.globalAlpha = edgeFade;
      ctx.fillStyle = pinColor;
      ctx.beginPath(); ctx.arc(p.sx, p.sy, isBest || isSel || isHov ? 6.2 : 4.8, 0, TWO_PI); ctx.fill();
      ctx.strokeStyle = light ? '#f2ede3' : '#0b0b0a'; ctx.lineWidth = 1.5; ctx.stroke();

      if (isSel || isHov) {
        const lbl = `${o.shortName.toUpperCase()} · ${nightOf(o, dayIdx).cloud}% CLOUD` + (isBest ? ' · BEST' : '');
        ctx.font = '600 10px "Geist Mono", ui-monospace, monospace';
        const tw = ctx.measureText(lbl).width;
        const lx = p.sx + 12, ly = p.sy + 3.5;
        ctx.fillStyle = light ? 'rgba(242,237,227,0.90)' : 'rgba(11,11,10,0.90)';
        ctx.fillRect(lx - 4, ly - 10, tw + 8, 14);
        ctx.fillStyle = pinColor;
        ctx.fillText(lbl, lx, ly);
      }
      ctx.restore();
    }

    /* 8. Live ISS Spacecraft Icon */
    const issNow = getIssLatLon(nowMs);
    const issV = latLonToXYZ(issNow.lat, issNow.lon);
    const issP = project(issV.x * issOrbR, issV.y * issOrbR, issV.z * issOrbR, cx, cy, R);
    const issDC = Math.hypot(issP.sx - cx, issP.sy - cy);
    if (issP.z > 0 || issDC > R * 0.995) {
      screenHits.push({ kind: 'iss', iss: issNow, x: issP.sx, y: issP.sy });
      ctx.save();
      ctx.translate(issP.sx, issP.sy);
      // Tiny solar array crossbars + crisp Swiss diamond
      ctx.strokeStyle = inkHex;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-7.5, -2.2); ctx.lineTo(7.5, 2.2);
      ctx.moveTo(-6.2, -4.4); ctx.lineTo(-4.8, 0.2);
      ctx.moveTo(4.8, -0.2); ctx.lineTo(6.2, 4.4);
      ctx.stroke();
      ctx.fillStyle = light ? '#f2ede3' : '#0b0b0a';
      ctx.beginPath();
      ctx.moveTo(0, -4); ctx.lineTo(4, 0); ctx.lineTo(0, 4); ctx.lineTo(-4, 0); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.font = '600 8.5px "Geist Mono", monospace';
      ctx.fillStyle = inkHex;
      ctx.globalAlpha = 0.85;
      ctx.fillText('ISS', 9, 3);
      ctx.restore();
    }

    ctx.restore();
    requestAnimationFrame(drawGlobe);
  }

  function hitAt(cx, cy) {
    const r = canvas.getBoundingClientRect();
    const x = cx - r.left, y = cy - r.top;
    let best = null, bestD = 20;
    // Prefer green/amber pins and ISS over muted red dots
    for (let i = screenHits.length - 1; i >= 0; i--) {
      const h = screenHits[i];
      const d = Math.hypot(h.x - x, h.y - y);
      if (d < bestD) { bestD = d; best = h; }
    }
    return best;
  }

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; downX = lastX = e.clientX; downY = lastY = e.clientY;
    targetLon = null; targetLat = null;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dragging) {
      rotLon += (e.clientX - lastX) * 0.0075;
      rotLat = Math.max(-1.1, Math.min(1.1, rotLat + (e.clientY - lastY) * 0.0075));
      lastX = e.clientX; lastY = e.clientY; tip.style.opacity = '0'; return;
    }
    const hit = hitAt(e.clientX, e.clientY);
    if (hit) {
      hoveredHit = hit;
      if (hit.kind === 'iss') {
        canvas.style.cursor = 'default';
        const latS = `${Math.abs(hit.iss.lat).toFixed(1)}°${hit.iss.lat >= 0 ? 'N' : 'S'}`;
        const lonS = `${Math.abs(hit.iss.lon).toFixed(1)}°${hit.iss.lon >= 0 ? 'E' : 'W'}`;
        tip.innerHTML = `<b>ISS Live Orbit</b> · ${latS}, ${lonS} · ~420 km`;
      } else if (hit.tier === 'red') {
        canvas.style.cursor = 'default';
        const n = nightOf(hit.o, dayIdx);
        const why = !isClear(hit.o, dayIdx) ? `${n.cloud}% cloud — skipped` : 'Filtered out by your toggles';
        tip.innerHTML = `<b>${hit.o.name}</b> · ${why}`;
      } else {
        canvas.style.cursor = 'pointer';
        const badge = hit.tier === 'green' ? 'Best pick' : 'Good backup';
        tip.innerHTML = `<b>${hit.o.name}</b> · ${badge} · ${hit.o.priceMain} · ${nightOf(hit.o, dayIdx).cloud}% cloud`;
      }
      tip.style.left = hit.x + 'px'; tip.style.top = hit.y + 'px'; tip.style.opacity = '1';
    } else {
      hoveredHit = null; canvas.style.cursor = 'grab'; tip.style.opacity = '0';
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    dragging = false;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) < 6) {
      const hit = hitAt(e.clientX, e.clientY);
      if (hit && hit.kind === 'obs' && hit.tier !== 'red') focusSite(hit.o, true);
    }
  });

  function updateSpinBtn() {
    document.getElementById('btn-spin').textContent = autoSpin ? 'Pause Orbit' : 'Resume Orbit';
  }
  document.getElementById('btn-spin').addEventListener('click', () => { autoSpin = !autoSpin; updateSpinBtn(); });

  function onPrefsChange() {
    const greens = greensForDay(dayIdx);
    if (!greens.length) {
      const b = findBestUpcoming();
      if (b) { selectDay(b.d, b.o.id); return; }
    }
    selectDay(dayIdx);
  }
  document.querySelectorAll('[data-pref]').forEach(btn => {
    const key = btn.dataset.pref;
    btn.classList.toggle('on', !!PREFS[key]);
    btn.setAttribute('aria-pressed', String(!!PREFS[key]));
    btn.addEventListener('click', () => {
      PREFS[key] = !PREFS[key];
      btn.classList.toggle('on', !!PREFS[key]);
      btn.setAttribute('aria-pressed', String(!!PREFS[key]));
      onPrefsChange();
    });
  });

  function setView(v) {
    activeView = v;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    const isSub = v === 'planner' || v === 'month';
    document.getElementById('stage').classList.toggle('hide', isSub);
    document.getElementById('planner-view').classList.toggle('show', isSub);
    if (v === 'month') renderMonth();
    else if (v === 'planner') renderPlanner();
    else resizeCanvas();
  }
  document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => setView(b.dataset.v)));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') selectDay((dayIdx + 1) % 7);
    if (e.key === 'ArrowLeft') selectDay((dayIdx + 6) % 7);
  });

  const thBtn = document.getElementById('btn-theme');
  if (thBtn) {
    const syncTh = () => { thBtn.textContent = isLight() ? 'Dark' : 'Paper'; };
    syncTh();
    thBtn.addEventListener('click', () => {
      const next = isLight() ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('isitstarry.theme', next); } catch {}
      syncTh();
    });
  }

  // Fetch live 7-night Open-Meteo forecasts for Home + all 8 global observatories
  async function fetchLive7Day() {
    try {
      const allPts = [HOME, ...OPTIONS];
      const lats = allPts.map(p => p.lat.toFixed(3)).join(',');
      const lons = allPts.map(p => p.lon.toFixed(3)).join(',');
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&hourly=cloud_cover,temperature_2m&forecast_days=8&timezone=auto`;
      const res = await fetch(url);
      if (!res.ok) return;
      const arr = await res.json();
      const list = Array.isArray(arr) ? arr : [arr];
      list.forEach((d, i) => {
        const h = d.hourly;
        if (!h || !h.time) return;
        if (i === 0 && d.timezone) HOME.tz = d.timezone;
        const dates = [...new Set(h.time.map(t => t.slice(0, 10)))];
        const nights = dates.slice(0, 7).map((dt, di) => {
          const nextDt = dates[di + 1];
          const cs = [], ts = [];
          for (let k = 0; k < h.time.length; k++) {
            const curD = h.time[k].slice(0, 10), hr = parseInt(h.time[k].slice(11, 13), 10);
            if ((curD === dt && hr >= 21) || (curD === nextDt && hr <= 4)) {
              cs.push(h.cloud_cover[k]); ts.push(h.temperature_2m[k]);
            }
          }
          return {
            date: dt,
            cloud: cs.length ? Math.round(cs.reduce((a, b) => a + b, 0) / cs.length) : 50,
            temp: ts.length ? Math.round(ts.reduce((a, b) => a + b, 0) / ts.length) : 10
          };
        });
        if (i === 0) HOME.nights = nights;
        else OPTIONS[i - 1].nights = nights;
      });
      const best = findBestUpcoming();
      if (best && !greensForDay(dayIdx).length) selectDay(best.d, best.o.id);
      else selectDay(dayIdx, selectedId);
    } catch { /* fallback 7-day forecast already populated */ }
  }

  const initialBest = findBestUpcoming();
  selectDay(initialBest ? initialBest.d : 0, initialBest ? initialBest.o.id : null);
  requestAnimationFrame(drawGlobe);
  fetchLive7Day();
  fetchIssLive();
})();
