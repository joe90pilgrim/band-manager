// score.ts -- a level's score (ticket g44). One number made of four parts, then a difficulty multiplier.
//
//   weeks to spare (wins only) + best chart place + cash at the end (capped) + objectives beaten by a margin
//
// g53: on a level with trouble (which can only be won in its last week) the first part counts clean weeks instead,
// win or lose: weeks with nobody in the paper, at trouble.cleanWeekPoints each.
//
// A loss still scores: no weeks to spare, and the rest is cut by tuning.score.lossFactor.
// The numbers all live in tuning.json (score). Pure: no clock, no randomness. checkObjectives calls this once,
// when the level ends, and stores the result on the outcome, so nothing later can change it.

import tuningJson from '../content/tuning.json';
import type { Difficulty, GameScore, GameState } from '../state/types';
import type { ObjectiveDef } from './advanceWeek';
import { rulesForState } from './difficulty';
import { tourOver, tourTotal } from './tour';
import { bestVideoPlace } from './videos';

export interface ScoreTuning {
  /** points for each week left when the level was won */
  weeksSpare: number;
  /** how many chart places count; a number one is worth (chartPlaces) places, a number 40 one place */
  chartPlaces: number;
  perChartPlace: number;
  /** one point for every this many pounds left at the end, never below zero */
  cashPerPoint: number;
  /** the most points cash can add */
  cashCap: number;
  /** points for each chart place a chart objective was beaten by (Top 10 when Top 20 was asked) */
  marginPerPlace: number;
  /** points for each extra hit beyond a "count" of hits */
  marginPerExtraHit: number;
  /** points for each whole 10% a sales target was beaten by */
  marginPerTenPercentSales: number;
  /** the most points the margins can add */
  marginCap: number;
  /** the share of the non-week parts a lost level keeps */
  lossFactor: number;
  difficulty: Record<Difficulty, number>;
}

export const scoreTuning = (): ScoreTuning => (tuningJson as unknown as { score: ScoreTuning }).score;

/** The best (lowest) chart place any release reached, or null. */
const bestPlace = (s: GameState): number | null =>
  s.releases.reduce<number | null>((m, r) => (r.peakChartPos !== null && (m === null || r.peakChartPos < m) ? r.peakChartPos : m), null);

/** Points for one objective beaten by more than it asked. Objectives that aren't about a number score nothing. */
function marginOf(o: ObjectiveDef, s: GameState, t: ScoreTuning): number {
  switch (o.kind) {
    case 'CHART_PEAK': {
      const best = bestPlace(s);
      return best !== null && best < o.target ? (o.target - best) * t.marginPerPlace : 0;
    }
    case 'VIDEO_PEAK': {
      const best = bestVideoPlace(s);
      return best !== null && best < o.target ? (o.target - best) * t.marginPerPlace : 0;
    }
    case 'CHART_HITS': {
      const hits = s.releases.filter((r) => r.peakChartPos !== null && r.peakChartPos <= o.target).length;
      return hits > o.count ? (hits - o.count) * t.marginPerExtraHit : 0;
    }
    case 'SALES_TARGET': {
      const best = s.releases.reduce((m, r) => Math.max(m, r.totalSales), 0);
      return best > o.target ? Math.floor(((best - o.target) * 10) / o.target) * t.marginPerTenPercentSales : 0;
    }
    case 'TOUR_PROFIT': {
      // g60: a point for every so many pounds the finished tour made above the target
      const tour = rulesForState(s).tour;
      return tour && tourOver(s, tour) ? Math.floor(Math.max(0, tourTotal(s) - o.target) / tour.poundsPerPoint) : 0;
    }
    case 'ALL_OF':
      return o.objectives.reduce((n, c) => n + marginOf(c, s, t), 0);
    default:
      return 0;
  }
}

/** g67: false when every objective asks for a number one, so there's nothing to beat and the score screen leaves the row out. */
export const hasMargin = (os: readonly ObjectiveDef[]): boolean =>
  os.some((o) => (o.kind === 'ALL_OF' ? hasMargin(o.objectives) : !((o.kind === 'CHART_PEAK' || o.kind === 'VIDEO_PEAK') && o.target <= 1)));

/**
 * The score for a level that has just ended.
 * @param week the week it ended in
 * @param turnLimitWeeks the level's last week
 */
export function computeScore(
  state: GameState,
  result: 'won' | 'lost',
  week: number,
  turnLimitWeeks: number,
  objectives: readonly ObjectiveDef[],
  t: ScoreTuning = scoreTuning(),
): GameScore {
  const won = result === 'won';
  const trouble = rulesForState(state).trouble;
  const clean = trouble ? state.trouble?.cleanWeeks ?? 0 : null;
  const weeks = clean !== null ? clean * trouble!.cleanWeekPoints : won ? Math.max(0, turnLimitWeeks - week) * t.weeksSpare : 0;
  const place = bestPlace(state);
  const chart = place === null ? 0 : Math.max(0, t.chartPlaces + 1 - place) * t.perChartPlace;
  const cash = Math.min(t.cashCap, Math.max(0, Math.floor(state.cash / t.cashPerPoint)));
  const margin = Math.min(t.marginCap, objectives.reduce((n, o) => n + marginOf(o, state, t), 0));
  const kept = won ? 1 : t.lossFactor;
  const multiplier = t.difficulty[state.difficulty ?? 'normal'];
  const score = Math.round((weeks + (chart + cash + margin) * kept) * multiplier);
  const breakdown: GameScore['breakdown'] = { weeks, chart: Math.round(chart * kept), cash: Math.round(cash * kept), margin: Math.round(margin * kept), multiplier };
  if (clean !== null) breakdown.cleanWeeks = clean;
  return { total: score, breakdown };
}
