import { describe, it, expect } from 'vitest';
import { newGame } from '../src/state/store';
import type { Difficulty, GameState, Release } from '../src/state/types';
import { advanceWeek, runSteps, type ObjectiveDef, type WeekContext } from '../src/sim/advanceWeek';
import { checkObjectives } from '../src/sim/steps/checkObjectives';
import { rulesFor } from '../src/sim/difficulty';
import { computeScore, scoreTuning, type ScoreTuning } from '../src/sim/score';
import { validateTuning } from '../src/content/schema';
import tuning from '../src/content/tuning.json';

// Round test numbers, so each part can be checked by hand.
const T: ScoreTuning = {
  weeksSpare: 100, chartPlaces: 40, perChartPlace: 10, cashPerPoint: 10, cashCap: 500,
  marginPerPlace: 50, marginPerExtraHit: 200, marginPerTenPercentSales: 25, marginCap: 400, lossFactor: 0.5,
  difficulty: { easy: 0.8, normal: 1, hard: 1.3 },
};
const rel = (id: string, peak: number | null, sales = 0): Release => ({ id, peakChartPos: peak, totalSales: sales }) as unknown as Release;
const game = (over: Partial<GameState> = {}, difficulty?: Difficulty): GameState =>
  ({ ...newGame({ seed: 1, scenarioId: 'first-steps', bandName: 'X', style: 'rock', cash: 0, actionsPerHub: 0 }), ...(difficulty ? { difficulty } : {}), ...over });
const top20: ObjectiveDef[] = [{ id: 'top20', kind: 'CHART_PEAK', target: 20 }];
const score = (s: GameState, result: 'won' | 'lost', week: number, objs: ObjectiveDef[] = top20) => computeScore(s, result, week, 24, objs, T);

describe('score parts', () => {
  it('weeks to spare: points for each week left on a win', () => {
    expect(score(game(), 'won', 20).breakdown.weeks).toBe(400);
    expect(score(game(), 'won', 24).breakdown.weeks).toBe(0);
  });
  it('best chart place: more for a higher place, nothing for no chart', () => {
    expect(score(game({ releases: [rel('a', 1)] }), 'won', 24).breakdown.chart).toBe(400);
    expect(score(game({ releases: [rel('a', 10), rel('b', 3)] }), 'won', 24).breakdown.chart).toBe(380);
    expect(score(game(), 'won', 24).breakdown.chart).toBe(0);
  });
  it('cash: one point per cashPerPoint, capped, and never below zero', () => {
    expect(score(game({ cash: 1234 }), 'won', 24).breakdown.cash).toBe(123);
    expect(score(game({ cash: 1_000_000 }), 'won', 24).breakdown.cash).toBe(500);
    expect(score(game({ cash: -50 }), 'won', 24).breakdown.cash).toBe(0);
  });
  it('margin: beating a chart target by places, extra hits and sales', () => {
    expect(score(game({ releases: [rel('a', 10)] }), 'won', 24).breakdown.margin).toBe(500 > 400 ? 400 : 500);   // 10 places x 50, capped at 400
    expect(score(game({ releases: [rel('a', 17)] }), 'won', 24).breakdown.margin).toBe(150);
    expect(score(game({ releases: [rel('a', 20)] }), 'won', 24).breakdown.margin).toBe(0);
    const hits: ObjectiveDef[] = [{ id: 'h', kind: 'CHART_HITS', count: 2, target: 10 }];
    expect(score(game({ releases: [rel('a', 5), rel('b', 8), rel('c', 9)] }), 'won', 24, hits).breakdown.margin).toBe(200);
    const sales: ObjectiveDef[] = [{ id: 's', kind: 'SALES_TARGET', target: 1000 }];
    expect(score(game({ releases: [rel('a', null, 1350)] }), 'won', 24, sales).breakdown.margin).toBe(75);
    expect(score(game({ releases: [rel('a', null, 1000)] }), 'won', 24, sales).breakdown.margin).toBe(0);
  });
  it('adds the parts up', () => {
    const s = game({ cash: 1000, releases: [rel('a', 17)] });
    expect(score(s, 'won', 22).total).toBe(200 + (240 + 100 + 150));
  });
});

describe('the tour (g60)', () => {
  const tour = rulesFor('level-5', 'normal').tour!;
  const legs = (n: number, travel: number) => tour.legs.slice(0, n).map((l, i) => ({ id: l.id, start: i + 1, weeks: 1, room: 'club' as const, pace: 1, travel, wages: 0, done: true as const }));
  const goal: ObjectiveDef[] = [{ id: 'both', kind: 'ALL_OF', objectives: [{ id: 'p', kind: 'TOUR_PROFIT', target: 0 }] }];
  const margin = (n: number, travel: number) => score(game({ scenarioId: 'level-5', tour: { legs: legs(n, travel) } }), 'won', 24, goal).breakdown.margin;
  it('gives points for profit above the target, once every leg is played, and none for a loss', () => {
    const per = tour.poundsPerPoint;
    expect(margin(4, -per * 5)).toBe(20);
    expect(margin(4, -per * 1000)).toBe(400);   // capped like any other margin
    expect(margin(4, per)).toBe(0);
    expect(margin(3, -per * 5)).toBe(0);
  });
});

describe('difficulty and losing', () => {
  const s = (d?: Difficulty) => game({ cash: 1000, releases: [rel('a', 17)] }, d);
  it('multiplies by difficulty', () => {
    const normal = score(s("normal"), "won", 22).total;
    expect(score(s(), 'won', 22).total).toBe(normal);
    expect(score(s('easy'), 'won', 22).total).toBe(Math.round(normal * 0.8));
    expect(score(s('hard'), 'won', 22).total).toBe(Math.round(normal * 1.3));
  });
  it('a loss scores, but less than the same run as a win', () => {
    const win = score(s(), 'won', 22);
    const loss = score(s(), 'lost', 22);
    expect(loss.total).toBeGreaterThan(0);
    expect(loss.total).toBeLessThan(win.total);
    expect(loss.breakdown.weeks).toBe(0);
    expect(loss.total).toBe((240 + 100 + 150) / 2);
  });
});

describe('the real tuning', () => {
  it('passes the schema check', () => expect(validateTuning(tuning)).toEqual([]));
  it('keeps Normal at 1', () => expect(scoreTuning().difficulty.normal).toBe(1));
});

describe('locked when the level ends', () => {
  const ctx: WeekContext = {
    tuning: { actionsPerHub: { band: 2, studio: 1, release: 1, gigs: 1, prFixer: 0 }, overheadsPerWeek: 10, hypeDecayPerWeek: 2, minBandMembers: 3, bandCollapseWeeks: 2 },
    scenario: { turnLimitWeeks: 24, objectives: [{ id: 'top10', kind: 'CHART_PEAK', target: 10 }] },
  };
  const finish = (s: GameState) => runSteps(s, ctx, [{ run: checkObjectives }]).state;
  it('is stored on the outcome when the level is won, with its breakdown', () => {
    const won = finish({ ...game({ cash: 500, releases: [rel('a', 4)] }), week: 20 });
    expect(won.outcome?.result).toBe('won');
    expect(won.score?.total).toBeGreaterThan(0);
    const b = won.score!.breakdown;
    expect(b.weeks).toBe((24 - 20) * scoreTuning().weeksSpare);
  });
  it('is stored on a loss too, and lower than the win', () => {
    const lost = finish({ ...game({ cash: 500, releases: [rel('a', 15)] }), week: 24 });
    expect(lost.outcome).toMatchObject({ result: 'lost', cause: 'timeout' });
    const won = finish({ ...game({ cash: 500, releases: [rel('a', 4)] }), week: 20 });
    expect(lost.score!.total).toBeGreaterThan(0);
    expect(lost.score!.total).toBeLessThan(won.score!.total);
  });
  it('never changes afterwards: more weeks, cash and chart do nothing', () => {
    const won = finish({ ...game({ cash: 500, releases: [rel('a', 4)] }), week: 20 });
    const later = advanceWeek({ ...won, cash: 99999, releases: [rel('a', 1)] }, ctx).state;
    expect(later.outcome).toEqual(won.outcome);
    expect(later.score).toEqual(won.score);
  });
});

describe('clean weeks (g53)', () => {
  const xmas = (over: Partial<GameState> = {}): GameState =>
    ({ ...newGame({ seed: 1, scenarioId: 'level-4', bandName: 'X', style: 'pop', cash: 0, actionsPerHub: 0 }), ...over });
  const points = (tuning as unknown as { trouble: { cleanWeekPoints: number } }).trouble.cleanWeekPoints;
  const xscore = (s: GameState, result: 'won' | 'lost') => computeScore(s, result, 20, 20, [], T);

  it('on a level with trouble, the weeks part counts clean weeks, win or lose', () => {
    const s = xmas({ trouble: { cleanWeeks: 7 }, releases: [rel('a', 1)] });
    expect(xscore(s, 'won').breakdown).toMatchObject({ weeks: 7 * points, cleanWeeks: 7 });
    expect(xscore(s, 'lost').breakdown).toMatchObject({ weeks: 7 * points, cleanWeeks: 7 });
    expect(xscore(s, 'won').total).toBe(7 * points + 400);
  });
  it('no clean weeks yet (an old save) counts as none', () => {
    expect(xscore(xmas(), 'won').breakdown).toMatchObject({ weeks: 0, cleanWeeks: 0 });
  });
  it('every other level scores exactly as before', () => {
    const b = score(game({ trouble: { cleanWeeks: 9 } }), 'won', 20).breakdown;
    expect(b.weeks).toBe(400);
    expect(b.cleanWeeks).toBeUndefined();
  });
});
