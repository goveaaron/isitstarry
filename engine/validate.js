// Runtime contract validator for Forecast objects (SPEC.md section 1).
// Zero dependencies. Intended for tests, extension, and site consumers.

const VERDICTS = new Set(['perfect', 'nearly', 'promising', 'poor']);
const CONFIDENCES = new Set(['high', 'medium', 'low']);
const SKIES = new Set(['city', 'suburb', 'rural', 'dark']);
const GOOD_FOR = new Set(['deep-sky', 'moon', 'planets', 'wide-field', 'star-trails']);
const TRANSPARENCIES = new Set(['excellent', 'good', 'average', 'poor']);
const DEW_RISKS = new Set(['low', 'moderate', 'high']);
const TARGET_DIRS = new Set(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'Overhead']);
const PASS_DIRS = new Set(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
const AURORA_LEVELS = new Set(['none', 'possible', 'likely']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_24_RE = /^\d{2}:\d{2}$/;
const AMPM_RE = /\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b/i;

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function isRange(v, min, max) {
  return isFiniteNum(v) && v >= min && v <= max;
}

function isIsoDate(v) {
  if (typeof v !== 'string' || !v.includes('T')) return false;
  return Number.isFinite(Date.parse(v));
}

/**
 * Validate a Forecast object against SPEC.md section 1 and engine invariants.
 * Returns `{ valid: boolean, errors: string[] }`.
 */
export function validateForecast(forecast) {
  const errors = [];
  const check = (cond, msg) => {
    if (!cond) errors.push(msg);
  };

  if (!forecast || typeof forecast !== 'object') {
    return { valid: false, errors: ['forecast must be an object'] };
  }

  // location
  const loc = forecast.location;
  if (!loc || typeof loc !== 'object') {
    errors.push('location must be an object');
  } else {
    check(isRange(loc.lat, -90, 90), `location.lat out of range: ${loc.lat}`);
    check(isRange(loc.lon, -180, 180), `location.lon out of range: ${loc.lon}`);
    check(typeof loc.timezone === 'string' && loc.timezone.length > 0, 'location.timezone must be non-empty string');
    check(SKIES.has(loc.sky), `location.sky invalid: ${loc.sky}`);
    if (loc.name !== undefined) {
      check(typeof loc.name === 'string' && loc.name.length > 0, 'location.name must be non-empty string when present');
    }
  }

  check(isIsoDate(forecast.generatedAt), `generatedAt invalid ISO: ${forecast.generatedAt}`);
  const genMs = isIsoDate(forecast.generatedAt) ? Date.parse(forecast.generatedAt) : null;

  // outlook (optional)
  if (forecast.outlook !== undefined) {
    if (!Array.isArray(forecast.outlook)) {
      errors.push('outlook must be an array when present');
    } else {
      forecast.outlook.forEach((item, idx) => {
        check(item && typeof item === 'object', `outlook[${idx}] must be an object`);
        if (item && typeof item === 'object') {
          check(DATE_RE.test(item.from), `outlook[${idx}].from invalid date: ${item.from}`);
          check(DATE_RE.test(item.to), `outlook[${idx}].to invalid date: ${item.to}`);
          check(typeof item.note === 'string' && item.note.length > 0, `outlook[${idx}].note must be non-empty string`);
        }
      });
    }
  }

  // nights
  if (!Array.isArray(forecast.nights) || forecast.nights.length !== 7) {
    errors.push(`nights must be an array of length 7, got ${Array.isArray(forecast.nights) ? forecast.nights.length : typeof forecast.nights}`);
    return { valid: errors.length === 0, errors };
  }

  forecast.nights.forEach((n, i) => {
    const p = `nights[${i}]`;
    if (!n || typeof n !== 'object') {
      errors.push(`${p} must be an object`);
      return;
    }

    check(DATE_RE.test(n.date), `${p}.date invalid: ${n.date}`);
    check(VERDICTS.has(n.verdict), `${p}.verdict invalid: ${n.verdict}`);
    check(Number.isInteger(n.score) && n.score >= 0 && n.score <= 100, `${p}.score invalid: ${n.score}`);
    check(CONFIDENCES.has(n.confidence), `${p}.confidence invalid: ${n.confidence}`);

    if (n.confidence === 'low') {
      check(
        n.verdict !== 'perfect' && n.verdict !== 'nearly',
        `${p} low confidence cannot be ${n.verdict}`
      );
    }

    check(typeof n.headline === 'string' && n.headline.length > 0, `${p}.headline must be non-empty string`);
    check(!AMPM_RE.test(n.headline || ''), `${p}.headline must use 24h clock: "${n.headline}"`);
    check(!(n.headline || '').includes('—'), `${p}.headline must not contain em dash: "${n.headline}"`);
    check(typeof n.summary === 'string' && n.summary.length > 0, `${p}.summary must be non-empty string`);
    check((n.summary || '').length <= 92, `${p}.summary exceeds 92 chars (${(n.summary || '').length}): "${n.summary}"`);
    check(!AMPM_RE.test(n.summary || ''), `${p}.summary must use 24h clock: "${n.summary}"`);
    check(!(n.summary || '').includes('—'), `${p}.summary must not contain em dash: "${n.summary}"`);

    // goodFor
    check(Array.isArray(n.goodFor), `${p}.goodFor must be an array`);
    if (Array.isArray(n.goodFor)) {
      const seen = new Set();
      for (const g of n.goodFor) {
        check(GOOD_FOR.has(g), `${p}.goodFor invalid item: ${g}`);
        check(!seen.has(g), `${p}.goodFor duplicate item: ${g}`);
        seen.add(g);
      }
      if (n.window === null) {
        check(n.goodFor.length === 0, `${p}.goodFor must be empty when window is null`);
      }
    }

    // blockers
    check(Array.isArray(n.blockers), `${p}.blockers must be an array`);
    if (Array.isArray(n.blockers)) {
      for (const b of n.blockers) {
        check(typeof b === 'string' && b.length > 0, `${p}.blockers item must be non-empty string`);
        check(!AMPM_RE.test(b || ''), `${p}.blockers must use 24h clock: "${b}"`);
        check(!(b || '').includes('—'), `${p}.blockers must not contain em dash: "${b}"`);
      }
      if (n.verdict === 'perfect') {
        check(n.blockers.length === 0, `${p}.blockers must be empty when verdict is perfect`);
      }
    }

    // hourly
    check(Array.isArray(n.hourly) && n.hourly.length > 0, `${p}.hourly must be non-empty array`);
    let hourlyStartMs = null;
    let hourlyEndMs = null;
    if (Array.isArray(n.hourly) && n.hourly.length > 0) {
      n.hourly.forEach((h, hi) => {
        const hp = `${p}.hourly[${hi}]`;
        check(isIsoDate(h?.time), `${hp}.time invalid ISO`);
        check(isRange(h?.cloud, 0, 100), `${hp}.cloud invalid: ${h?.cloud}`);
        check(isRange(h?.cloudLow, 0, 100), `${hp}.cloudLow invalid: ${h?.cloudLow}`);
        check(isRange(h?.cloudMid, 0, 100), `${hp}.cloudMid invalid: ${h?.cloudMid}`);
        check(isRange(h?.cloudHigh, 0, 100), `${hp}.cloudHigh invalid: ${h?.cloudHigh}`);
        if (h?.visibility !== undefined) {
          check(h.visibility === null || isRange(h.visibility, 0, 500000), `${hp}.visibility invalid: ${h.visibility}`);
        }
        if (h?.precip !== undefined) {
          check(h.precip === null || isRange(h.precip, 0, 100), `${hp}.precip invalid: ${h.precip}`);
        }
        if (h?.obscured !== undefined) {
          check(typeof h.obscured === 'boolean', `${hp}.obscured must be boolean`);
        }
        check(isRange(h?.sunAlt, -90, 90), `${hp}.sunAlt invalid: ${h?.sunAlt}`);
        check(isRange(h?.moonAlt, -95, 95), `${hp}.moonAlt invalid: ${h?.moonAlt}`);
        check(typeof h?.moonUp === 'boolean', `${hp}.moonUp must be boolean`);
        check(isRange(h?.score, 0, 100), `${hp}.score invalid: ${h?.score}`);
      });
      hourlyStartMs = Date.parse(n.hourly[0].time);
      hourlyEndMs = Date.parse(n.hourly[n.hourly.length - 1].time);
    }

    // window
    if (n.window !== null) {
      check(typeof n.window === 'object', `${p}.window must be null or object`);
      if (n.window && typeof n.window === 'object') {
        check(isIsoDate(n.window.start), `${p}.window.start invalid ISO`);
        check(isIsoDate(n.window.end), `${p}.window.end invalid ISO`);
        if (isIsoDate(n.window.start) && isIsoDate(n.window.end)) {
          const ws = Date.parse(n.window.start);
          const we = Date.parse(n.window.end);
          check(we - ws >= 90 * 60000, `${p}.window shorter than 90 min (${(we - ws) / 60000}m)`);
          if (hourlyStartMs !== null && hourlyEndMs !== null) {
            check(ws >= hourlyStartMs, `${p}.window.start (${n.window.start}) before hourly[0] (${n.hourly[0].time})`);
            check(we <= hourlyEndMs, `${p}.window.end (${n.window.end}) after hourly[last] (${n.hourly[n.hourly.length - 1].time})`);
          }
          if (i === 0 && genMs !== null) {
            check(ws >= genMs, `${p}.window.start (${n.window.start}) is in the past (before generatedAt ${forecast.generatedAt})`);
          }
        }
      }
    } else {
      check(n.verdict === 'poor', `${p} with null window must have verdict 'poor', got '${n.verdict}'`);
    }

    if (n.noData !== undefined) {
      check(typeof n.noData === 'boolean', `${p}.noData must be boolean when present`);
    }
    const isNoData = n.noData === true;

    // factors
    const f = n.factors;
    if (!f || typeof f !== 'object') {
      errors.push(`${p}.factors must be an object`);
    } else {
      // cloud (null allowed only when noData is true)
      check(isNoData ? f.cloud?.low === null : isRange(f.cloud?.low, 0, 100), `${p}.factors.cloud.low invalid`);
      check(isNoData ? f.cloud?.mid === null : isRange(f.cloud?.mid, 0, 100), `${p}.factors.cloud.mid invalid`);
      check(isNoData ? f.cloud?.high === null : isRange(f.cloud?.high, 0, 100), `${p}.factors.cloud.high invalid`);
      check(isNoData ? f.cloud?.total === null : isRange(f.cloud?.total, 0, 100), `${p}.factors.cloud.total invalid`);
      check(isNoData ? f.cloud?.score === null : isRange(f.cloud?.score, 0, 100), `${p}.factors.cloud.score invalid`);

      // moon
      check(isRange(f.moon?.illumination, 0, 1), `${p}.factors.moon.illumination invalid: ${f.moon?.illumination}`);
      check(isRange(f.moon?.phase, 0, 1), `${p}.factors.moon.phase invalid: ${f.moon?.phase}`);
      check(typeof f.moon?.phaseName === 'string' && f.moon.phaseName.length > 0, `${p}.factors.moon.phaseName invalid`);
      check(f.moon?.rise === null || isIsoDate(f.moon?.rise), `${p}.factors.moon.rise invalid`);
      check(f.moon?.set === null || isIsoDate(f.moon?.set), `${p}.factors.moon.set invalid`);
      check(typeof f.moon?.upInWindow === 'boolean', `${p}.factors.moon.upInWindow must be boolean`);
      check(isRange(f.moon?.score, 0, 100), `${p}.factors.moon.score invalid`);
      if (n.verdict === 'perfect') {
        check(
          !f.moon?.upInWindow || f.moon.illumination <= 0.25,
          `${p} verdict is perfect despite bright moon up in window (${f.moon?.illumination})`
        );
      }

      // darkness
      check(f.darkness?.start === null || isIsoDate(f.darkness?.start), `${p}.factors.darkness.start invalid`);
      check(f.darkness?.end === null || isIsoDate(f.darkness?.end), `${p}.factors.darkness.end invalid`);
      if (f.darkness?.sunset !== undefined) {
        check(f.darkness.sunset === null || isIsoDate(f.darkness.sunset), `${p}.factors.darkness.sunset invalid`);
      }
      if (f.darkness?.sunrise !== undefined) {
        check(f.darkness.sunrise === null || isIsoDate(f.darkness.sunrise), `${p}.factors.darkness.sunrise invalid`);
      }
      check(isRange(f.darkness?.hours, 0, 25), `${p}.factors.darkness.hours invalid: ${f.darkness?.hours}`);
      check(typeof f.darkness?.neverFullyDark === 'boolean', `${p}.factors.darkness.neverFullyDark must be boolean`);
      check(isRange(f.darkness?.score, 0, 100), `${p}.factors.darkness.score invalid`);

      // haze (null allowed only when noData is true)
      check(isNoData ? f.haze?.transparency === null : TRANSPARENCIES.has(f.haze?.transparency), `${p}.factors.haze.transparency invalid: ${f.haze?.transparency}`);
      check(isNoData ? f.haze?.humidity === null : isRange(f.haze?.humidity, 0, 100), `${p}.factors.haze.humidity invalid`);
      check(isNoData ? f.haze?.dewRisk === null : DEW_RISKS.has(f.haze?.dewRisk), `${p}.factors.haze.dewRisk invalid: ${f.haze?.dewRisk}`);
      check(isNoData ? f.haze?.score === null : isRange(f.haze?.score, 0, 100), `${p}.factors.haze.score invalid`);

      // wind (null allowed only when noData is true)
      check(isNoData ? f.wind?.speed === null : isRange(f.wind?.speed, 0, 400), `${p}.factors.wind.speed invalid`);
      check(isNoData ? f.wind?.gusts === null : isRange(f.wind?.gusts, 0, 500), `${p}.factors.wind.gusts invalid`);
      check(isNoData ? f.wind?.score === null : isRange(f.wind?.score, 0, 100), `${p}.factors.wind.score invalid`);

      // seeing
      const seeingBothNull = f.seeing?.value === null && f.seeing?.score === null;
      const seeingBothSet =
        Number.isInteger(f.seeing?.value) &&
        f.seeing.value >= 1 &&
        f.seeing.value <= 8 &&
        isRange(f.seeing?.score, 0, 100);
      check(seeingBothNull || seeingBothSet, `${p}.factors.seeing invalid: ${JSON.stringify(f.seeing)}`);

      // temp (null allowed only when noData is true)
      check(isNoData ? f.temp?.min === null : isFiniteNum(f.temp?.min), `${p}.factors.temp.min invalid`);
    }

    // events
    check(Array.isArray(n.events), `${p}.events must be an array`);
    if (Array.isArray(n.events)) {
      n.events.forEach((e, ei) => {
        check(typeof e?.type === 'string' && e.type.length > 0, `${p}.events[${ei}].type invalid`);
        check(typeof e?.name === 'string' && e.name.length > 0, `${p}.events[${ei}].name invalid`);
        check(typeof e?.note === 'string' && e.note.length > 0, `${p}.events[${ei}].note invalid`);
      });
    }

    // targets (additive optional)
    if (n.targets !== undefined) {
      check(Array.isArray(n.targets) && n.targets.length <= 3, `${p}.targets must be an array of at most 3 items`);
      if (Array.isArray(n.targets)) {
        n.targets.forEach((t, ti) => {
          const tp = `${p}.targets[${ti}]`;
          check(typeof t?.name === 'string' && t.name.length > 0, `${tp}.name invalid`);
          check(typeof t?.catalog === 'string' && t.catalog.length > 0, `${tp}.catalog invalid`);
          check(typeof t?.type === 'string' && t.type.length > 0, `${tp}.type invalid`);
          check(typeof t?.peakTime === 'string' && CLOCK_24_RE.test(t.peakTime), `${tp}.peakTime invalid: ${t?.peakTime}`);
          check(isRange(t?.peakAlt, 20, 90), `${tp}.peakAlt must be 20..90, got ${t?.peakAlt}`);
          check(TARGET_DIRS.has(t?.direction), `${tp}.direction invalid: ${t?.direction}`);
          check(typeof t?.note === 'string' && t.note.length > 0, `${tp}.note invalid`);
          check(!AMPM_RE.test(t?.note || ''), `${tp}.note must use 24h clock: "${t?.note}"`);
          check(!(t?.note || '').includes('—'), `${tp}.note must not contain em dash: "${t?.note}"`);
        });
      }
    }

    // aurora (additive optional: object or null)
    if (n.aurora !== undefined && n.aurora !== null) {
      const a = n.aurora;
      check(typeof a === 'object', `${p}.aurora must be an object or null`);
      if (a && typeof a === 'object') {
        check(isRange(a.kpMax, 0, 9), `${p}.aurora.kpMax invalid: ${a.kpMax}`);
        check(isRange(a.threshold, 0, 9), `${p}.aurora.threshold invalid: ${a.threshold}`);
        check(AURORA_LEVELS.has(a.level), `${p}.aurora.level invalid: ${a.level}`);
        check(typeof a.note === 'string' && a.note.length > 0, `${p}.aurora.note invalid`);
        check(!AMPM_RE.test(a.note || ''), `${p}.aurora.note must use 24h clock: "${a.note}"`);
        check(!(a.note || '').includes('—'), `${p}.aurora.note must not contain em dash: "${a.note}"`);
      }
    }

    // passes (additive optional)
    if (n.passes !== undefined) {
      check(Array.isArray(n.passes) && n.passes.length <= 2, `${p}.passes must be an array of at most 2 items`);
      if (Array.isArray(n.passes)) {
        n.passes.forEach((ps, pi) => {
          const pp = `${p}.passes[${pi}]`;
          check(typeof ps?.name === 'string' && ps.name.length > 0, `${pp}.name invalid`);
          check(isIsoDate(ps?.start), `${pp}.start invalid ISO: ${ps?.start}`);
          check(isIsoDate(ps?.peak), `${pp}.peak invalid ISO: ${ps?.peak}`);
          check(isIsoDate(ps?.end), `${pp}.end invalid ISO: ${ps?.end}`);
          check(isRange(ps?.durationMin, 1, 20), `${pp}.durationMin invalid: ${ps?.durationMin}`);
          check(isRange(ps?.maxAlt, 20, 90), `${pp}.maxAlt must be 20..90, got ${ps?.maxAlt}`);
          check(PASS_DIRS.has(ps?.startDir), `${pp}.startDir invalid: ${ps?.startDir}`);
          check(PASS_DIRS.has(ps?.endDir), `${pp}.endDir invalid: ${ps?.endDir}`);
          check(typeof ps?.note === 'string' && ps.note.length > 0, `${pp}.note invalid`);
          check(!AMPM_RE.test(ps?.note || ''), `${pp}.note must use 24h clock: "${ps?.note}"`);
          check(!(ps?.note || '').includes('—'), `${pp}.note must not contain em dash: "${ps?.note}"`);
        });
      }
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Throws an Error listing all validation failures if `forecast` is invalid.
 */
export function assertValidForecast(forecast) {
  const { valid, errors } = validateForecast(forecast);
  if (!valid) {
    throw new Error(`Invalid Forecast (${errors.length} error${errors.length === 1 ? '' : 's'}):\n- ${errors.join('\n- ')}`);
  }
}
