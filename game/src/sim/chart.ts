// chart.ts -- the weekly Top 40 and what a single sells (SPEC-gameplay.md 4.6, singles only).
//
// Weekly units for any single, the band's or a rival's:
//   baseAppeal x labelMarketing x (pressHype + radioAirplay + gigMomentum) x stale buzz x life curve
// g42: each single follows one of a few life curves (grower, bigLaunch, sleeper), chosen once at release: it
// builds up, peaks and tails off, and it stays on sale until its weekly sales tail off below endBelowUnits.
// Singles from older saves have no curve: they keep the old flat decay and their fixed last week.
// The band's singles take baseAppeal from the recording's hit potential. The 30 rival acts take it from
// their base popularity and put out singles on seeded schedules. A rival's single is worked out from the
// seed and the week alone (nothing is stored), so the chart is the same on every device and the same
// whichever way you get to a week.
//
// Money: units x price is the revenue. The band keeps its royalty rate of that, and while the label's
// advance is unpaid that share pays it back first (labels.ts payRoyalty). Wages, the studio and gigs are
// already taken off by their own steps, and endWeek logs the cash for the summary.
//
// Pure, like the rest of sim/. The decay is a product, never a power, so the maths is exact everywhere.

import tuningJson from '../content/tuning.json';
import enJson from '../content/en.json';
import type { ChartEntry, ChartCurve, GameState, GenreStyle, Release } from '../state/types';
import { gameStream } from '../state/rng';
import { releasePhase, weekOnSale } from './release';

// ---- Rules (tuning.json + en.json) ----

export interface Rival {
  id: string;
  name: string;
  style: GenreStyle;
  basePopularity: number;
}

/**
 * g35: the one rival act a level has flagged as the player's rival band. It has a little more hype than most at the
 * start (popularityBonus, fading to nothing over bonusWeeks), leans towards putting a single out in a week when the
 * band does (clashChance, instead of the usual rivalReleaseChance), and takes a new name if a sibling leaves to start
 * a band of their own (leftName). Absent on every level that has no rival.
 */
export interface RivalActRule {
  id: string;
  name: string;
  leftName?: string;
  popularityBonus: number;
  bonusWeeks: number;
  clashChance: number;
  /** g52: a single that always comes out in `week`, with this popularity and quality, whatever the dice say */
  christmasSingle?: { week: number; popularity: number; quality: number };
}

/** g42: a life curve: a multiplier for each of its first weeks on sale, then tailPerWeek multiplied in each week after. */
export interface CurveShape {
  weeks: number[];
  tailPerWeek: number;
}

/** g42: how a single's curve is picked. Player singles: from hype and label marketing; rivals: from popularity x quality. */
export interface CurveChoice {
  bigLaunchHype: number;
  bigLaunchMarketing: number;
  sleeperChance: number;
  rivalBigLaunchFrom: number;
  rivalSleeperChance: number;
}

export interface ChartRules {
  size: number;
  /** the old flat decay, kept only for singles from saves made before g42 */
  decayPerWeek: number;
  curves: Record<ChartCurve, CurveShape>;
  curveChoice: CurveChoice;
  /** hype, airplay and gig momentum count for this much less each week a single gets older */
  staleBuzzPerWeek: number;
  /** a single comes off sale once, past its peak, a week's sales fall below this */
  endBelowUnits: number;
  /** the same for rival singles, which sell far more than a new band's, so they drop off sooner */
  rivalEndBelowUnits: number;
  /** and never lasts longer than this many weeks */
  maxWeeksOnSale: number;
  unitsPerHypePoint: number;
  gigMomentumUnits: number;
  gigNeutralScore: number;
  gigMomentumGigs: number;
  gigMomentumWeeks: number;
  labelMarketingPerPoint: number;
  radioUnitsAtNumberOne: number;
  reviewUnitsPerStar: number;
  playerWobble: number;
  rivalWobble: number;
  rivalUnitsPerPopularity: number;
  rivalReleaseChance: number;
  rivalQualityMin: number;
  rivalQualityMax: number;
  top20: number;
  pricePerUnit: number;
  rivals: Rival[];
  rivalAct?: RivalActRule;
}

interface TuningShape {
  chart: Omit<ChartRules, 'rivals'>;
  rivals: { id: string; style: GenreStyle; basePopularity: number }[];
}
interface EnShape {
  rivals: { id: string; name: string }[];
}

export function chartRulesFrom(t: TuningShape, e: EnShape): ChartRules {
  return {
    ...t.chart,
    rivals: t.rivals.map((r) => ({ id: r.id, style: r.style, basePopularity: r.basePopularity, name: e.rivals.find((x) => x.id === r.id)?.name ?? r.id })),
  };
}

export const CHART_RULES: ChartRules = chartRulesFrom(tuningJson as unknown as TuningShape, enJson as unknown as EnShape);

// ---- The pieces of the formula ----

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** The decay after `age` weeks on sale (0 in the first week): decayPerWeek multiplied in once a week. */
export function decayCurve(rules: Pick<ChartRules, 'decayPerWeek'>, age: number): number {
  let d = 1;
  for (let i = 0; i < age; i++) d *= rules.decayPerWeek;
  return d;
}

/** g42: a curve's multiplier after `age` weeks on sale (0 in the first week). Lookups and products only. */
export function curveFactor(rules: Pick<ChartRules, 'curves'>, curve: ChartCurve, age: number): number {
  const c = rules.curves[curve];
  if (age < c.weeks.length) return c.weeks[age];
  let d = c.weeks[c.weeks.length - 1];
  for (let i = c.weeks.length - 1; i < age; i++) d *= c.tailPerWeek;
  return d;
}

/** g42: the week (0-based age) a curve peaks; a single can't tail off the shelves before it. */
export function curvePeak(rules: Pick<ChartRules, 'curves'>, curve: ChartCurve): number {
  const w = rules.curves[curve].weeks;
  let best = 0;
  for (let i = 1; i < w.length; i++) if (w[i] > w[best]) best = i;
  return best;
}

/** g42: how much of the buzz still counts after `age` weeks on sale: staleBuzzPerWeek multiplied in once a week. */
export function staleBuzz(rules: Pick<ChartRules, 'staleBuzzPerWeek'>, age: number): number {
  let d = 1;
  for (let i = 0; i < age; i++) d *= rules.staleBuzzPerWeek;
  return d;
}

/** g42: the band's single's curve, chosen once when it is scheduled. A big push launches big; otherwise a seeded small chance of a sleeper. */
export function chooseCurve(rules: Pick<ChartRules, 'curveChoice'>, hype: number, marketing: number, roll: number): ChartCurve {
  const c = rules.curveChoice;
  if (hype >= c.bigLaunchHype || marketing >= c.bigLaunchMarketing) return 'bigLaunch';
  return roll < c.sleeperChance ? 'sleeper' : 'grower';
}

/** g42: a rival single's curve, from the act's popularity and how good the single is. */
export function chooseRivalCurve(rules: Pick<ChartRules, 'curveChoice'>, popularity: number, quality: number, roll: number): ChartCurve {
  const c = rules.curveChoice;
  if (popularity * quality >= c.rivalBigLaunchFrom) return 'bigLaunch';
  return roll < c.rivalSleeperChance ? 'sleeper' : 'grower';
}

/** g42: true once a single on a curve should come off sale: past its peak and selling under endBelowUnits, or at the safety cap. */
export function tailedOff(rules: Pick<ChartRules, 'curves' | 'endBelowUnits' | 'maxWeeksOnSale'>, curve: ChartCurve, age: number, units: number): boolean {
  if (age + 1 >= rules.maxWeeksOnSale) return true;
  return age >= curvePeak(rules, curve) && units < rules.endBelowUnits;
}

/** 0-1, from the recording's hit potential. */
export const baseAppeal = (hitPotential: number): number => clamp(hitPotential, 0, 100) / 100;

/** 1 with no label behind it, a little more for each point of marketing support. */
export const labelMarketing = (rules: Pick<ChartRules, 'labelMarketingPerPoint'>, support: number): number =>
  1 + Math.max(0, support) * rules.labelMarketingPerPoint;

/** Units from the band's buzz, from its hype and what the magazines said about this single. */
export function pressHype(s: GameState, r: Release, rules: ChartRules = CHART_RULES): number {
  const stars = (r.reviews ?? []).reduce((sum, x) => sum + (x.stars - 3), 0);
  return Math.max(0, s.band.hype * rules.unitsPerHypePoint + stars * rules.reviewUnitsPerStar);
}

/** Units from radio: the higher the single was last week, the more it is played. Nothing if it wasn't charting. */
export function radioAirplay(lastPosition: number | null, rules: ChartRules = CHART_RULES): number {
  if (lastPosition === null) return 0;
  return rules.radioUnitsAtNumberOne * ((rules.size + 1 - clamp(lastPosition, 1, rules.size)) / rules.size);
}

/** g15: extra airplay units from a local radio session, for the few weeks it lasts. */
export function radioBoostUnits(s: GameState, r: Release): number {
  const b = r.radioBoost;
  return b && s.week >= b.fromWeek && s.week <= b.untilWeek ? b.units : 0;
}

/** g67: extra units from the single's video, in a week it is on HmmTv (videos.ts works them out just before the sales). */
export function videoBoostUnits(s: GameState, r: Release): number {
  const b = s.videos?.made.find((v) => v.releaseId === r.id)?.boost;
  return b && b.week === s.week ? b.units : 0;
}

/** Units from the last few gig reviews: every point a night scored over "an ordinary night" counts, for a while. */
export function gigMomentum(s: GameState, rules: ChartRules = CHART_RULES): number {
  const recent = s.bookings
    .filter((b) => b.kind === 'gig' && b.result && b.week <= s.week && b.week > s.week - rules.gigMomentumWeeks)
    .sort((a, b) => b.week - a.week)
    .slice(0, rules.gigMomentumGigs);
  let over = 0;
  for (const b of recent) over += Math.max(0, b.result!.finalReviewOutOf10 - rules.gigNeutralScore);
  return (rules.gigMomentumUnits * over) / rules.gigMomentumGigs;
}

// ---- The band's single ----

/** Copies the single sells this week (0 when it isn't on sale). */
export function playerUnits(s: GameState, r: Release, rules: ChartRules = CHART_RULES): number {
  if (releasePhase(r, s.week) !== 'live') return 0;
  const info = s.recordingInfo?.[r.recordingIds[0]];
  if (!info) return 0;
  const wobble = 1 + rules.playerWobble * (gameStream(s.seed, s.week, 'sales', r.id)() * 2 - 1);
  const age = weekOnSale(r, s.week) - 1;
  const buzz = pressHype(s, r, rules) + radioAirplay(r.currentChartPos, rules) + radioBoostUnits(s, r) + videoBoostUnits(s, r) + gigMomentum(s, rules);
  // g42: a single on a curve rises and falls, and its buzz goes stale; an older save's single keeps the old decay
  const shape = r.curve ? staleBuzz(rules, age) * curveFactor(rules, r.curve, age) : decayCurve(rules, age);
  const units = baseAppeal(info.hitPotential) * labelMarketing(rules, r.marketingSupport ?? 0) * buzz * shape * wobble;
  return Math.max(0, Math.round(units));
}

// ---- The rivals ----

export interface RivalSingle {
  id: string;
  rivalId: string;
  name: string;
  releaseWeek: number;
  lastWeek: number;
  /** how good this one is compared with the act's usual, between rivalQualityMin and rivalQualityMax */
  quality: number;
  /** g42: its life curve */
  curve: ChartCurve;
  /** g52: the act's own popularity for this one single (the Christmas single); otherwise its base popularity plus any bonus counts */
  popularity?: number;
}

/** g42: a rival single's units before the week's wobble. */
function rivalSteady(rules: ChartRules, popularity: number, quality: number, curve: ChartCurve, age: number): number {
  return popularity * rules.rivalUnitsPerPopularity * quality * curveFactor(rules, curve, age);
}

/** g42: how many weeks a rival single lasts: until its steady sales tail off, or the safety cap. */
export function rivalLife(rules: ChartRules, popularity: number, quality: number, curve: ChartCurve): number {
  let age = 0;
  const ends = { ...rules, endBelowUnits: rules.rivalEndBelowUnits };
  while (!tailedOff(ends, curve, age, rivalSteady(rules, popularity, quality, curve, age))) age++;
  return age + 1;
}

/**
 * Every rival single on sale in `week`. Each rival, each week, may put one out (a seeded draw per rival and
 * week); the draw also fixes how good it is and how long it lasts. Weeks before the game began are drawn
 * the same way, so the first chart is already full.
 */
export function rivalSingles(seed: number, week: number, rules: ChartRules = CHART_RULES, clashWeeks: readonly number[] = []): RivalSingle[] {
  const out: RivalSingle[] = [];
  const act = rules.rivalAct;
  for (let w = week - rules.maxWeeksOnSale + 1; w <= week; w++) {
    for (const rival of rules.rivals) {
      const r = gameStream(seed, w, 'rival-single', rival.id);
      // g52: the favourite's Christmas single: out in its week without a roll, as strong as the level says
      const xmas = act && act.id === rival.id && act.christmasSingle?.week === w ? act.christmasSingle : undefined;
      if (xmas) {
        const curve = chooseRivalCurve(rules, xmas.popularity, xmas.quality, 1);
        const life = rivalLife(rules, xmas.popularity, xmas.quality, curve);
        if (w + life - 1 >= week) out.push({ id: `${rival.id}-w${w}`, rivalId: rival.id, name: act!.name, releaseWeek: w, lastWeek: w + life - 1, quality: xmas.quality, curve, popularity: xmas.popularity });
        continue;
      }
      // g35: the level's rival band leans towards putting a single out in a week the band does (the same draw, a higher bar)
      const chance = act && act.id === rival.id && clashWeeks.includes(w) && act.clashChance > rules.rivalReleaseChance ? act.clashChance : rules.rivalReleaseChance;
      if (r() >= chance) continue;
      const quality = rules.rivalQualityMin + (rules.rivalQualityMax - rules.rivalQualityMin) * r();
      const curve = chooseRivalCurve(rules, rival.basePopularity, quality, r());
      const life = rivalLife(rules, rival.basePopularity, quality, curve);
      if (w + life - 1 < week) continue;
      out.push({ id: `${rival.id}-w${w}`, rivalId: rival.id, name: act && act.id === rival.id ? act.name : rival.name, releaseWeek: w, lastWeek: w + life - 1, quality, curve });
    }
  }
  return out;
}

/** g35: the extra popularity the level's rival band has in `week`: full at the start, none after bonusWeeks. */
export function rivalBonus(rules: Pick<ChartRules, 'rivalAct'>, rivalId: string, week: number): number {
  const act = rules.rivalAct;
  if (!act || act.id !== rivalId) return 0;
  return (act.popularityBonus * clamp(act.bonusWeeks - week, 0, act.bonusWeeks)) / act.bonusWeeks;
}

/** g35: the rival band's name on the chart: its own, or the new band a leaving sibling started. */
export function rivalActName(s: Pick<GameState, 'feud'>, rules: Pick<ChartRules, 'rivalAct'>): string | null {
  const act = rules.rivalAct;
  if (!act) return null;
  return s.feud?.left && act.leftName ? act.leftName : act.name;
}

/** Copies a rival single sells in `week`: the same formula, with the act's popularity as its appeal. */
export function rivalUnits(seed: number, week: number, single: RivalSingle, rules: ChartRules = CHART_RULES): number {
  const rival = rules.rivals.find((x) => x.id === single.rivalId);
  if (!rival) return 0;
  const wobble = 1 + rules.rivalWobble * (gameStream(seed, week, 'rival-sales', single.id)() * 2 - 1);
  const units = rivalSteady(rules, single.popularity ?? rival.basePopularity + rivalBonus(rules, rival.id, week), single.quality, single.curve, week - single.releaseWeek) * wobble;
  return Math.max(0, Math.round(units));
}

// ---- The chart ----

/** One row of the chart before it is ranked. */
interface Contender {
  releaseId: string;
  title: string;
  units: number;
  /** a rival's first week on sale; the band's singles work this out from their history */
  fresh: boolean;
  /** true once a single has charted before (so coming back is a re-entry, not new) */
  charted: boolean;
}

/** Ranks the Top 40 for `s.week` against last week's chart. Singles of the band with no sales aren't ranked. */
export function buildChart(s: GameState, last: readonly ChartEntry[], rules: ChartRules = CHART_RULES): ChartEntry[] {
  const lot: Contender[] = [];
  const clashWeeks = rules.rivalAct ? s.releases.map((r) => r.releaseWeek) : [];
  for (const single of rivalSingles(s.seed, s.week, rules, clashWeeks)) {
    const units = rivalUnits(s.seed, s.week, single, rules);
    const title = rules.rivalAct && single.rivalId === rules.rivalAct.id ? rivalActName(s, rules) ?? single.name : single.name;
    if (units > 0) lot.push({ releaseId: single.id, title, units, fresh: single.releaseWeek === s.week, charted: single.releaseWeek < s.week });
  }
  for (const r of s.releases) {
    const units = playerUnits(s, r, rules);
    if (units > 0) lot.push({ releaseId: r.id, title: r.title, units, fresh: r.peakChartPos === null, charted: r.peakChartPos !== null });
  }
  // most copies first; a tie goes to the id that sorts first, so the order never depends on the list's order
  lot.sort((a, b) => b.units - a.units || (a.releaseId < b.releaseId ? -1 : a.releaseId > b.releaseId ? 1 : 0));

  const wasIn = new Set(last.map((e) => e.releaseId));
  return lot.slice(0, rules.size).map((c, i): ChartEntry => {
    const entry: ChartEntry = { releaseId: c.releaseId, title: c.title, position: i + 1, weeklySales: c.units };
    if (!wasIn.has(c.releaseId)) entry.status = c.fresh ? 'new' : 'reentry';
    return entry;
  });
}

/** The chart as it stood the week before the game's first chart, with only the rivals in it. */
export function rivalsOnlyChart(s: GameState, rules: ChartRules = CHART_RULES): ChartEntry[] {
  return buildChart({ ...s, week: s.week - 1, releases: [] }, [], rules).map(({ status: _status, ...e }) => e);
}

/** Where a release sits in a chart, or null. */
export const positionIn = (chart: readonly ChartEntry[], releaseId: string): number | null =>
  chart.find((e) => e.releaseId === releaseId)?.position ?? null;

/** How a row moved since last week, for the arrows: up, down, level, or null for a new or returning entry. */
export function movement(entry: ChartEntry, last: readonly ChartEntry[]): 'up' | 'down' | 'same' | null {
  const before = positionIn(last, entry.releaseId);
  if (before === null) return null;
  return entry.position < before ? 'up' : entry.position > before ? 'down' : 'same';
}
