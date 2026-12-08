// Curated celestial target catalog and nightly top-3 target ranker.
// Pure ES module, zero dependencies. Works for eyes, binoculars, camera, or any telescope.

import {
  getPlanetPosition,
  getMoonPosition,
  formatShortLocalTime
} from './astro.js';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const DAY_MS = 86400000;
const J2000_DAYS = 10957.5;

const COMPASS_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/**
 * Map altitude & azimuth (degrees, 0=N, 90=E) to 8-point compass or 'Overhead' (>= 80 deg).
 */
export function azimuthToDirection(azimuthDeg, altitudeDeg = 0) {
  if (altitudeDeg >= 80) return 'Overhead';
  const norm = ((azimuthDeg % 360) + 360) % 360;
  return COMPASS_8[Math.round(norm / 45) % 8];
}

/**
 * Exact horizontal coordinates (altitude, azimuth in degrees) for a J2000 equatorial target
 * (raHours: 0..24, decDeg: -90..90) at a given Date and observer lat/lon (degrees, East positive).
 */
export function getEquatorialPosition(raHours, decDeg, date, lat, lon) {
  const d = date.getTime() / DAY_MS - J2000_DAYS;
  const lst = (280.16 + 360.9856235 * d + lon) * RAD;
  const ra = raHours * 15 * RAD;
  const dec = decDeg * RAD;
  const phi = lat * RAD;
  const H = lst - ra;

  const sinAlt =
    Math.sin(phi) * Math.sin(dec) +
    Math.cos(phi) * Math.cos(dec) * Math.cos(H);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * DEG;

  const azRad = Math.atan2(
    Math.sin(H) * Math.cos(dec),
    Math.cos(H) * Math.sin(phi) * Math.cos(dec) - Math.sin(dec) * Math.cos(phi)
  );
  const az = ((azRad * DEG + 180) % 360 + 360) % 360;
  return { altitude: alt, azimuth: az };
}

/**
 * Curated catalog of 28 iconic real celestial targets across Northern & Southern hemispheres
 * and all four seasons. Coordinates are J2000 (RA in decimal hours, Dec in decimal degrees).
 */
export const TARGET_CATALOG = [
  // Northern / equatorial winter & autumn icons
  {
    name: 'Orion Nebula',
    catalog: 'M42',
    type: 'nebula',
    ra: 5.5881,
    dec: -5.3911,
    mag: 4.0,
    brightFriendly: true,
    iconWeight: 100,
    note: 'Bright stellar nursery in Orion\'s sword, easy in binoculars or any telescope.'
  },
  {
    name: 'Andromeda Galaxy',
    catalog: 'M31',
    type: 'galaxy',
    ra: 0.7123,
    dec: 41.2689,
    mag: 3.4,
    brightFriendly: false,
    iconWeight: 98,
    note: 'Nearest major spiral galaxy, visible as a soft glow under dark skies.'
  },
  {
    name: 'Pleiades',
    catalog: 'M45',
    type: 'cluster',
    ra: 3.7903,
    dec: 24.1167,
    mag: 1.6,
    brightFriendly: true,
    iconWeight: 96,
    note: 'Seven Sisters open cluster, dazzling to the naked eye and in binoculars.'
  },
  {
    name: 'Double Cluster',
    catalog: 'NGC 869',
    type: 'cluster',
    ra: 2.3167,
    dec: 57.1333,
    mag: 3.7,
    brightFriendly: true,
    iconWeight: 82,
    note: 'Twin rich star clusters in Perseus, a classic wide-field binocular sight.'
  },
  {
    name: 'Rosette Nebula',
    catalog: 'NGC 2244',
    type: 'nebula',
    ra: 6.5322,
    dec: 4.9483,
    mag: 4.8,
    brightFriendly: false,
    iconWeight: 78,
    note: 'Star cluster framed by a glowing winter nebula, rewarding for long exposures.'
  },
  // Spring highlights
  {
    name: 'Beehive Cluster',
    catalog: 'M44',
    type: 'cluster',
    ra: 8.6733,
    dec: 19.6700,
    mag: 3.7,
    brightFriendly: true,
    iconWeight: 84,
    note: 'Sprawling swarm of bright stars in Cancer, best in binoculars or low power.'
  },
  {
    name: 'Bode\'s Galaxy',
    catalog: 'M81',
    type: 'galaxy',
    ra: 9.9259,
    dec: 69.0653,
    mag: 6.9,
    brightFriendly: false,
    iconWeight: 80,
    note: 'Bright spiral galaxy paired with Cigar Galaxy M82 in Ursa Major.'
  },
  {
    name: 'Leo Triplet',
    catalog: 'M66',
    type: 'galaxy',
    ra: 11.3375,
    dec: 12.9914,
    mag: 8.9,
    brightFriendly: false,
    iconWeight: 72,
    note: 'Tight trio of spring spiral galaxies framed together in a single field.'
  },
  {
    name: 'Sombrero Galaxy',
    catalog: 'M104',
    type: 'galaxy',
    ra: 12.6665,
    dec: -11.6231,
    mag: 8.0,
    brightFriendly: false,
    iconWeight: 76,
    note: 'Edge-on spiral galaxy sliced by a dramatic dark dust lane.'
  },
  {
    name: 'Whirlpool Galaxy',
    catalog: 'M51',
    type: 'galaxy',
    ra: 13.4979,
    dec: 47.1953,
    mag: 8.4,
    brightFriendly: false,
    iconWeight: 85,
    note: 'Face-on spiral galaxy interacting with its companion under dark skies.'
  },
  {
    name: 'Pinwheel Galaxy',
    catalog: 'M101',
    type: 'galaxy',
    ra: 14.0535,
    dec: 54.3489,
    mag: 7.9,
    brightFriendly: false,
    iconWeight: 74,
    note: 'Large face-on spiral galaxy in Ursa Major, best on moonless nights.'
  },
  // Summer highlights
  {
    name: 'Hercules Cluster',
    catalog: 'M13',
    type: 'cluster',
    ra: 16.6949,
    dec: 36.4613,
    mag: 5.8,
    brightFriendly: true,
    iconWeight: 88,
    note: 'Packed ball of hundreds of thousands of ancient stars, great in any scope.'
  },
  {
    name: 'Milky Way Core',
    catalog: 'Sagittarius',
    type: 'milky-way',
    ra: 17.7611,
    dec: -29.0078,
    mag: 2.0,
    brightFriendly: false,
    iconWeight: 97,
    note: 'Richest band of our galaxy, unforgettable to the naked eye from dark skies.'
  },
  {
    name: 'Lagoon Nebula',
    catalog: 'M8',
    type: 'nebula',
    ra: 18.0633,
    dec: -24.3833,
    mag: 6.0,
    brightFriendly: false,
    iconWeight: 90,
    note: 'Luminous summer nebula and star cluster in the heart of Sagittarius.'
  },
  {
    name: 'Trifid Nebula',
    catalog: 'M20',
    type: 'nebula',
    ra: 18.0433,
    dec: -23.0333,
    mag: 6.3,
    brightFriendly: false,
    iconWeight: 82,
    note: 'Red-and-blue nebula split by dark dust lanes, just north of the Lagoon.'
  },
  {
    name: 'Eagle Nebula',
    catalog: 'M16',
    type: 'nebula',
    ra: 18.3133,
    dec: -13.8067,
    mag: 6.0,
    brightFriendly: false,
    iconWeight: 84,
    note: 'Home of the Pillars of Creation, a showcase target for deep-sky cameras.'
  },
  {
    name: 'Vega',
    catalog: 'Alpha Lyrae',
    type: 'star',
    ra: 18.6156,
    dec: 38.7837,
    mag: 0.0,
    brightFriendly: true,
    iconWeight: 62,
    note: 'Brilliant blue-white summer beacon anchoring the Summer Triangle.'
  },
  {
    name: 'Ring Nebula',
    catalog: 'M57',
    type: 'nebula',
    ra: 18.8931,
    dec: 33.0292,
    mag: 8.8,
    brightFriendly: true,
    iconWeight: 79,
    note: 'Compact glowing smoke ring in Lyra that cuts through moderate light pollution.'
  },
  {
    name: 'Dumbbell Nebula',
    catalog: 'M27',
    type: 'nebula',
    ra: 19.9934,
    dec: 22.7211,
    mag: 7.5,
    brightFriendly: true,
    iconWeight: 83,
    note: 'Large, bright planetary nebula shaped like an hourglass in Vulpecula.'
  },
  {
    name: 'North America Nebula',
    catalog: 'NGC 7000',
    type: 'nebula',
    ra: 20.9800,
    dec: 44.3300,
    mag: 4.0,
    brightFriendly: false,
    iconWeight: 84,
    note: 'Vast glowing cloud beside Deneb, ideal for wide-field astrophotography.'
  },
  // Southern Hemisphere icons
  {
    name: 'Carina Nebula',
    catalog: 'NGC 3372',
    type: 'nebula',
    ra: 10.7514,
    dec: -59.8667,
    mag: 1.0,
    brightFriendly: true,
    iconWeight: 100,
    note: 'Immense southern nebula glowing brightly even to the naked eye.'
  },
  {
    name: 'Omega Centauri',
    catalog: 'NGC 5139',
    type: 'cluster',
    ra: 13.4465,
    dec: -47.4794,
    mag: 3.9,
    brightFriendly: true,
    iconWeight: 98,
    note: 'Largest globular cluster in the sky, millions of stars packed in one view.'
  },
  {
    name: 'Large Magellanic Cloud',
    catalog: 'LMC',
    type: 'galaxy',
    ra: 5.3929,
    dec: -69.7561,
    mag: 0.9,
    brightFriendly: false,
    iconWeight: 97,
    note: 'Satellite galaxy of the Milky Way, rich with nebulae and star clusters.'
  },
  {
    name: '47 Tucanae',
    catalog: 'NGC 104',
    type: 'cluster',
    ra: 0.4015,
    dec: -72.0813,
    mag: 4.1,
    brightFriendly: true,
    iconWeight: 92,
    note: 'Blazing southern globular cluster with a tight, sparkling core.'
  },
  {
    name: 'Jewel Box',
    catalog: 'NGC 4755',
    type: 'cluster',
    ra: 12.8942,
    dec: -60.3667,
    mag: 4.2,
    brightFriendly: true,
    iconWeight: 88,
    note: 'Colourful gem-like star cluster tucked beside the Southern Cross.'
  },
  {
    name: 'Tarantula Nebula',
    catalog: 'NGC 2070',
    type: 'nebula',
    ra: 5.6442,
    dec: -69.1000,
    mag: 5.0,
    brightFriendly: false,
    iconWeight: 90,
    note: 'Giant starburst nebula inside the Large Magellanic Cloud.'
  },
  {
    name: 'Centaurus A',
    catalog: 'NGC 5128',
    type: 'galaxy',
    ra: 13.4243,
    dec: -43.0191,
    mag: 6.8,
    brightFriendly: false,
    iconWeight: 82,
    note: 'Bright active galaxy bisected by a bold dark dust lane.'
  },
  {
    name: 'Small Magellanic Cloud',
    catalog: 'SMC',
    type: 'galaxy',
    ra: 0.8780,
    dec: -72.8286,
    mag: 2.7,
    brightFriendly: false,
    iconWeight: 84,
    note: 'Dwarf companion galaxy glowing softly in the southern sky near 47 Tucanae.'
  }
];

const PLANET_META = {
  Jupiter: {
    catalog: 'Planet',
    type: 'planet',
    iconWeight: 96,
    note: 'Dazzlingly bright planet; binoculars reveal its four largest moons.'
  },
  Saturn: {
    catalog: 'Planet',
    type: 'planet',
    iconWeight: 94,
    note: 'Golden ringed planet, a showstopper through any backyard telescope.'
  },
  Venus: {
    catalog: 'Planet',
    type: 'planet',
    iconWeight: 88,
    note: 'Brilliantly bright evening or morning star, unmistakable to the eye.'
  },
  Mars: {
    catalog: 'Planet',
    type: 'planet',
    iconWeight: 86,
    note: 'Rust-red planet easy to spot by eye and trace across the constellations.'
  }
};

function findPeakInSpan(posFn, startMs, endMs) {
  const stepMs = 20 * 60 * 1000;
  let peakAlt = -90;
  let peakAz = 0;
  let peakMs = startMs;

  for (let t = startMs; t <= endMs; t += stepMs) {
    const pos = posFn(new Date(t));
    if (pos.altitude > peakAlt) {
      peakAlt = pos.altitude;
      peakAz = pos.azimuth;
      peakMs = t;
    }
  }
  // Always include endMs
  const endPos = posFn(new Date(endMs));
  if (endPos.altitude > peakAlt) {
    peakAlt = endPos.altitude;
    peakAz = endPos.azimuth;
    peakMs = endMs;
  }

  // Refine peak within ±20 min in 5-min steps
  const refStart = Math.max(startMs, peakMs - stepMs);
  const refEnd = Math.min(endMs, peakMs + stepMs);
  for (let t = refStart; t <= refEnd; t += 5 * 60 * 1000) {
    const pos = posFn(new Date(t));
    if (pos.altitude > peakAlt) {
      peakAlt = pos.altitude;
      peakAz = pos.azimuth;
      peakMs = t;
    }
  }

  return { peakAlt, peakAz, peakMs };
}

/**
 * Compute top 3 general-purpose celestial targets for a night.
 * Excludes targets below 20 deg peak altitude; returns [] on polar day (no dark hours).
 */
export function getNightTargets({
  lat,
  lon,
  timezone = 'UTC',
  sky = 'suburb',
  window: windowObj = null,
  darkStart = null,
  darkEnd = null,
  minSunAlt = -18,
  moon = null,
  moonUpInWindow = false
}) {
  // Determine search span: prefer best window, else dark hours
  let startMs = null;
  let endMs = null;

  if (windowObj && windowObj.start && windowObj.end) {
    startMs = Date.parse(windowObj.start);
    endMs = Date.parse(windowObj.end);
  } else if (darkStart && darkEnd) {
    startMs = darkStart instanceof Date ? darkStart.getTime() : Date.parse(darkStart);
    endMs = darkEnd instanceof Date ? darkEnd.getTime() : Date.parse(darkEnd);
  }

  // Polar day or no valid dark span -> []
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || minSunAlt > -6) {
    return [];
  }

  const moonIllum = moon?.illumination ?? 0;
  const brightMoon = moonUpInWindow && moonIllum >= 0.45;
  const brightSky = sky === 'city' || brightMoon;

  const candidates = [];

  // 1. Curated deep-sky + star catalog
  for (const item of TARGET_CATALOG) {
    const { peakAlt, peakAz, peakMs } = findPeakInSpan(
      (d) => getEquatorialPosition(item.ra, item.dec, d, lat, lon),
      startMs,
      endMs
    );
    if (peakAlt < 20) continue;

    // Altitude bonus: 20 deg -> 0, 65+ deg -> 24
    const altScore = Math.min(24, ((peakAlt - 20) / 45) * 24);
    let rank = item.iconWeight + altScore;

    if (brightSky) {
      if (item.brightFriendly) {
        rank += 14;
      } else {
        // Faint diffuse galaxies, nebulae, and Milky Way Core suffer under bright moon/city skies
        rank -= 24;
      }
    } else {
      // Dark, moonless skies: showcase deep-sky icons over plain stars
      if (item.type === 'nebula' || item.type === 'galaxy' || item.type === 'milky-way') {
        rank += 10;
      } else if (item.type === 'star') {
        rank -= 12;
      }
    }

    candidates.push({
      rank,
      name: item.name,
      catalog: item.catalog,
      type: item.type,
      peakTime: formatShortLocalTime(new Date(peakMs), timezone),
      peakAlt: Math.round(peakAlt),
      direction: azimuthToDirection(peakAz, peakAlt),
      note: item.note
    });
  }

  // 2. Dynamic bright planets (Venus, Mars, Jupiter, Saturn)
  for (const planetName of ['Jupiter', 'Saturn', 'Venus', 'Mars']) {
    const { peakAlt, peakAz, peakMs } = findPeakInSpan(
      (d) => getPlanetPosition(planetName, d, lat, lon),
      startMs,
      endMs
    );
    if (peakAlt < 20) continue;

    const meta = PLANET_META[planetName];
    const altScore = Math.min(22, ((peakAlt - 20) / 45) * 22);
    let rank = meta.iconWeight + altScore;
    if (brightSky) {
      rank += 26;
    } else {
      // Keep well-placed planets competitive without crowding out all deep-sky targets
      rank += 4;
    }

    candidates.push({
      rank,
      name: planetName,
      catalog: meta.catalog,
      type: meta.type,
      peakTime: formatShortLocalTime(new Date(peakMs), timezone),
      peakAlt: Math.round(peakAlt),
      direction: azimuthToDirection(peakAz, peakAlt),
      note: meta.note
    });
  }

  // 3. Dynamic Moon entry when nicely lit (8%–85%) and well above horizon (>= 20 deg)
  if (moonIllum >= 0.08 && moonIllum <= 0.85) {
    const { peakAlt, peakAz, peakMs } = findPeakInSpan(
      (d) => getMoonPosition(d, lat, lon),
      startMs,
      endMs
    );
    if (peakAlt >= 20) {
      const pct = Math.round(moonIllum * 100);
      const phaseLabel = moon?.phaseName || 'Moon';
      const altScore = Math.min(20, ((peakAlt - 20) / 45) * 20);
      // Best crater relief near crescent/quarter phases (20%–65%)
      const reliefBonus = moonIllum >= 0.2 && moonIllum <= 0.65 ? 8 : 0;
      let rank = 86 + altScore + reliefBonus + (brightSky ? 24 : -6);

      candidates.push({
        rank,
        name: 'Moon',
        catalog: `${pct}% ${phaseLabel}`,
        type: 'moon',
        peakTime: formatShortLocalTime(new Date(peakMs), timezone),
        peakAlt: Math.round(peakAlt),
        direction: azimuthToDirection(peakAz, peakAlt),
        note: 'Crisp crater shadows along the terminator, rewarding with binoculars or any scope.'
      });
    }
  }

  candidates.sort((a, b) => b.rank - a.rank);

  // Pick top 3 with light diversity on dark moonless skies (at most 1 planet unless < 2 deep-sky options)
  const picked = [];
  let planetCount = 0;
  const maxPlanets = brightSky ? 2 : 1;

  for (const c of candidates) {
    if (picked.length >= 3) break;
    if (c.type === 'planet' && planetCount >= maxPlanets) continue;
    picked.push(c);
    if (c.type === 'planet') planetCount++;
  }

  // If fewer than 3 picked due to planet cap, fill remaining slots
  if (picked.length < 3) {
    const pickedNames = new Set(picked.map((p) => p.name));
    for (const c of candidates) {
      if (picked.length >= 3) break;
      if (pickedNames.has(c.name)) continue;
      picked.push(c);
      pickedNames.add(c.name);
    }
  }

  return picked.map(({ rank: _rank, ...rest }) => rest);
}
