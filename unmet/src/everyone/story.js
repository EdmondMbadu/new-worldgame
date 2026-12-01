// The reasoning behind Everyone, as pure functions over Unmet's data snapshot.
// No DOM, no network: tested directly in Node (unmet/test/everyone.test.mjs).
//
// Every number this returns comes from the World Bank snapshot or from plain
// arithmetic on it. Nothing here estimates, models or invents a figure.
import { assess, summarize, peers, world, populationAt, readings, shortfall, goalShortfall } from '../model.js';
import { needById, PACE_WINDOW, HORIZON } from '../needs.js';

/** Who a need's share is counted over, in words. */
export const BASE_WORDS = {
  population: { one: 'person', many: 'people' },
  births: { one: 'birth', many: 'births' },
  infants: { one: 'infant', many: 'infants' },
  pupils: { one: 'primary-age child', many: 'primary-age children' },
  adults: { one: 'adult', many: 'adults' },
  children: { one: 'child', many: 'children' },
};

/**
 * The share of people (or births, infants…) who lack the need, 0..1.
 * For child survival, the share of children who die before age five.
 */
export function shareLacking(need, value) {
  if (value == null) return null;
  if (need.kind === 'access') return Math.max(0, Math.min(1, (100 - value) / 100));
  if (need.kind === 'lack') return Math.max(0, Math.min(1, value / 100));
  return Math.max(0, Math.min(1, value / 1000));
}

/** How far the gap is from the goal, 0..1, the same scale Unmet colours its map with. */
function gapScale(need, a) {
  const scale = need.kind === 'rate' ? 120 : 80;
  return Math.min(1, 0.12 + (0.88 * (a.short - goalShortfall(need))) / scale);
}
/** A gap that is growing or standing still matters more than one that is closing fast. */
const TREND = { backwards: 1.35, flat: 1.25, century: 1.2, few: 1.05 };
function urgency(a, thisYear) {
  if (a.state === 'stuck') return TREND[a.reason] || 1.1;
  return 0.85 + 0.3 * Math.min(1, Math.max(0, (a.arrival - thisYear) / 75));
}

/**
 * The needs in one country, worst first. `open` is every unmet need that is
 * measured, ranked by how far it is from everyone and whether it is closing.
 */
export function ranked(data, id, thisYear) {
  const s = summarize(data, id, thisYear);
  const open = s.list
    .filter((a) => a.state === 'closing' || a.state === 'stuck')
    .map((a) => ({ ...a, score: gapScale(needById[a.need], a) * urgency(a, thisYear) }))
    .sort((x, y) => y.score - x.score || (y.people || 0) - (x.people || 0));
  return { open, met: s.list.filter((a) => a.state === 'met'), none: s.list.filter((a) => a.state === 'none'), known: s.known, measured: s.measured };
}

/** People lacking the need in a given year, where the need is counted over the whole population. */
function lackingAt(data, need, id, year, value) {
  if (need.base !== 'population') return null;
  const pop = populationAt(data, id, year);
  if (pop == null) return null;
  const short = shortfall(need, value);
  return short > goalShortfall(need) ? Math.round((pop * short) / 100) : 0;
}

/** Everything the "feel it" step says about one need in one country. */
export function feel(data, needId, id, thisYear) {
  const need = needById[needId];
  const a = assess(data, needId, id, thisYear);
  const share = shareLacking(need, a.value);
  const per = need.kind === 'rate' ? 1000 : 100;
  const perCount = share == null ? null : Math.round(share * per);

  // Then and now: the head-count at the start of the pace window and at the latest reading.
  let then = null;
  if (a.people != null) {
    const pts = readings(data, needId, id).filter(([y]) => y >= a.year - PACE_WINDOW && y < a.year);
    if (pts.length) {
      const [y0, v0] = pts[0];
      const p0 = lackingAt(data, need, id, y0, v0);
      if (p0 != null) then = { year: y0, people: p0, value: v0, delta: a.people - p0 };
    }
  }

  const w = world(data, needId, thisYear);
  let countries = 0;
  for (const other of Object.keys(data.countries)) {
    const x = assess(data, needId, other, thisYear);
    if (x.state === 'closing' || x.state === 'stuck') countries++;
  }
  return {
    need, a, share, per, perCount, then,
    world: w && w.people ? { people: w.people, value: w.value, year: w.year, arrival: w.arrival, state: w.state } : null,
    countries,
    peers: peers(data, needId, id, 3),
  };
}

/** The share lacking in every country, for lighting the map. */
export function darkness(data, needId, ids, thisYear) {
  const need = needById[needId];
  return ids.map((id) => {
    if (!id) return null;
    const a = assess(data, needId, id, thisYear);
    if (a.state === 'none') return null;
    if (a.state === 'met') return 0;
    return shareLacking(need, a.value);
  });
}

/**
 * The preferred state: everyone has the need by `target`. What that asks for,
 * against the pace of the last ten years.
 */
export function future(a, target, thisYear) {
  const need = needById[a.need];
  const remaining = Math.max(0, a.short - goalShortfall(need)); // points (or deaths per 1,000) still to close
  const years = Math.max(1, target - Math.max(a.year, thisYear - 1));
  const needed = remaining / years; // points a year
  const pace = a.pace == null ? null : a.pace; // points a year now; negative = going backwards
  const times = pace != null && pace > 0.01 ? needed / pace : null;
  const left = Math.max(1, target - thisYear);
  const perYear = a.people != null ? a.people / left : null;
  const goalValue = need.kind === 'access' ? need.goal : need.goal;
  return {
    target, remaining, years, needed, pace, times,
    perYear, perDay: perYear != null ? perYear / 365 : null,
    goalValue, from: a.value, fromYear: a.year,
    arrival: a.arrival, reason: a.reason, state: a.state,
    beatsPace: a.state === 'closing' && a.arrival <= target,
  };
}

/** The earliest and latest target years the slider allows. */
export const targetRange = (thisYear) => [thisYear + 2, HORIZON];
