// chart.test.ts -- g09: the Top 40, what a single sells, the money, and the magazine reviews.

import { describe, it, expect } from 'vitest';
import en from '../src/content/en.json';
import tuning from '../src/content/tuning.json';
import christmas from '../src/content/scenarios/christmas.json';
import { newGame } from '../src/state/store';
import type { BandMember, GameState, GenreStyle, Release, RecordingInfo } from '../src/state/types';
import { advanceWeek, type WeekContext } from '../src/sim/advanceWeek';
import type { SaleEvent, WeekEvent } from '../src/sim/events';
import {
  CHART_RULES as C, buildChart, decayCurve, gigMomentum, labelMarketing, movement, playerUnits, radioAirplay, rivalSingles,
  rivalUnits, curveFactor, curvePeak, staleBuzz, chooseCurve, chooseRivalCurve, tailedOff, type ChartRules,
} from '../src/sim/chart';
import { makeSalesAndChart } from '../src/sim/steps/salesAndChart';
import { scheduleRelease } from '../src/sim/release';
import type { ChartCurve } from '../src/state/types';
import {
  MAGAZINE_RULES as M, attitudeScore, hypeFromStars, publishReviews, reviewScore, starsFor,
} from '../src/sim/magazines';
import { LABEL_RULES } from '../src/sim/labels';
import { rulesFor } from '../src/sim/difficulty';

const WEEK: WeekContext = {
  tuning: { actionsPerHub: { band: 2, studio: 2, release: 1, gigs: 2, prFixer: 1 }, overheadsPerWeek: 50, hypeDecayPerWeek: 2, minBandMembers: 3, bandCollapseWeeks: 2 },
  scenario: { turnLimitWeeks: 400, objectives: [{ id: 'cash', kind: 'CASH_TARGET', target: 1e12 }] },
};

const member = (id: string, star = 50): BandMember => ({
  id, name: `Member ${id}`, role: 'guitar', primaryStyle: 'rock', skill: 60, starQuality: star, ego: 40, stamina: 70, mood: 60,
  weeklyWage: 0, traits: [], favoriteGift: 'coffee',
});

interface Setup {
  seed: number;
  hit: number;
  hype: number;
  /** a label id from tuning, or null for a self-release */
  label: string | null;
  style?: GenreStyle;
  technical?: number;
  production?: number;
  releaseWeek?: number;
  life?: number;
  /** g42: a life curve; without one the single is like an older save's (fixed life, old decay) */
  curve?: ChartCurve;
  cash?: number;
}

/** A band with one single already scheduled; no studio needed, so a seed sweep stays fast. */
function withSingle(a: Setup): GameState {
  const base = newGame({ seed: a.seed, scenarioId: 'first-steps', bandName: 'The Test Pilots', style: 'rock', cash: a.cash ?? 1000, actionsPerHub: 0 });
  const info: RecordingInfo = {
    recordingId: 'rec-1', songId: 'song-1', bookingId: 'b1', studioTier: 'indie', week: 1, takeId: 't1',
    technicalScore: a.technical ?? 6, productionScore: a.production ?? 6, hitPotential: a.hit, styleTag: a.style ?? 'rock', mixLevels: {},
  };
  const support = a.label ? LABEL_RULES.labels[a.label].marketingSupport : tuning.labels.selfRelease.marketingSupport;
  const rate = a.label ? LABEL_RULES.labels[a.label].royaltyRate : 1;
  const releaseWeek = a.releaseWeek ?? 2;
  const release: Release = {
    id: 'release-1', recordingIds: ['rec-1'], type: 'single', title: 'Test Single', labelId: a.label ?? 'self', coverAppeal: 0,
    releaseWeek, totalSales: 0, weeklySales: 0, peakChartPos: null, currentChartPos: null, hype: 0,
    royaltyRate: rate, marketingSupport: support,
    ...(a.curve ? { curve: a.curve } : { lastWeek: releaseWeek + (a.life ?? 8) - 1 }),
  };
  return {
    ...base,
    band: { ...base.band, members: [member('a'), member('b'), member('c')], hype: a.hype },
    recordingInfo: { 'rec-1': info },
    releases: [release],
  };
}

/** Runs weeks until the given one has been resolved; returns every state and the events of each week. */
function play(s0: GameState, weeks: number): { states: GameState[]; events: WeekEvent[][] } {
  const states = [s0];
  const events: WeekEvent[][] = [];
  let s = s0;
  for (let i = 0; i < weeks; i++) {
    const out = advanceWeek(s, WEEK);
    s = out.state;
    states.push(s);
    events.push(out.summary.events);
  }
  return { states, events };
}

const peakOf = (s: GameState): number | null => s.releases[0].peakChartPos;

// ---- The chart itself ----

describe('the chart', () => {
  it('is deterministic: the same seed and actions give the same Top 40 every week', () => {
    const a = play(withSingle({ seed: 7, hit: 70, hype: 40, label: 'voltage' }), 12);
    const b = play(withSingle({ seed: 7, hit: 70, hype: 40, label: 'voltage' }), 12);
    expect(b.states.map((s) => s.chart)).toEqual(a.states.map((s) => s.chart));
    expect(JSON.stringify(b.states[12])).toBe(JSON.stringify(a.states[12]));
    const other = play(withSingle({ seed: 8, hit: 70, hype: 40, label: 'voltage' }), 12);
    expect(other.states[5].chart.thisWeek).not.toEqual(a.states[5].chart.thisWeek);
  });

  it('a rival single is the same however you get to the week', () => {
    expect(rivalSingles(11, 30)).toEqual(rivalSingles(11, 30));
    // singles out before week 30 and still on sale in it are the same whichever week you ask from (g42: lives run up to maxWeeksOnSale)
    const here = rivalSingles(11, 30).filter((x) => x.releaseWeek <= 29);
    const before = rivalSingles(11, 29).filter((x) => x.releaseWeek >= 30 - C.maxWeeksOnSale + 1 && x.lastWeek >= 30);
    expect(here.map((x) => x.id).sort()).toEqual(before.map((x) => x.id).sort());
  });

  it('is full from the first week, with 40 rows, best first, and 30 rival acts to draw from', () => {
    expect(C.rivals).toHaveLength(30);
    const { states } = play(withSingle({ seed: 3, hit: 50, hype: 20, label: null }), 1);
    const chart = states[1].chart;
    expect(chart.thisWeek).toHaveLength(40);
    expect(chart.thisWeek.map((e) => e.position)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    const units = chart.thisWeek.map((e) => e.weeklySales);
    expect(units).toEqual([...units].sort((x, y) => y - x));
    expect(chart.lastWeek.length).toBeGreaterThan(0);
  });

  it('puts the band single on the chart with its peak, and rolls last week along', () => {
    const { states } = play(withSingle({ seed: 5, hit: 85, hype: 60, label: 'voltage' }), 6);
    const first = states[1].releases[0];               // week 1: not out yet
    expect(first.currentChartPos).toBeNull();
    const out = states[2].releases[0];                 // week 2 resolved: on sale
    expect(out.currentChartPos).not.toBeNull();
    expect(out.peakChartPos).toBe(out.currentChartPos);
    for (let i = 3; i <= 6; i++) {
      expect(states[i].chart.lastWeek).toEqual(states[i - 1].chart.thisWeek);
      const r = states[i].releases[0];
      if (r.currentChartPos !== null) expect(r.peakChartPos).toBeLessThanOrEqual(r.currentChartPos);
    }
  });

  it('marks a new entry, then shows moves from last week', () => {
    const { states } = play(withSingle({ seed: 5, hit: 85, hype: 60, label: 'voltage' }), 4);
    const entry = states[2].chart.thisWeek.find((e) => e.releaseId === 'release-1');
    expect(entry?.status).toBe('new');
    const next = states[3].chart.thisWeek.find((e) => e.releaseId === 'release-1');
    if (next) {
      expect(next.status).toBeUndefined();
      expect(['up', 'down', 'same']).toContain(movement(next, states[3].chart.lastWeek));
    }
    expect(movement(entry!, states[2].chart.lastWeek)).toBeNull();
  });

  it('calls a single that drops out and comes back a re-entry', () => {
    const s = withSingle({ seed: 2, hit: 85, hype: 60, label: 'voltage' });
    const week3 = { ...s, week: 5, releases: [{ ...s.releases[0], releaseWeek: 4, peakChartPos: 12, currentChartPos: null, lastWeek: 11 }] };
    const chart = buildChart(week3, [], C);
    expect(chart.find((e) => e.releaseId === 'release-1')?.status).toBe('reentry');
  });

  it('a single ends its run: no sales and no chart place after its last week', () => {
    const { states } = play(withSingle({ seed: 5, hit: 85, hype: 60, label: 'voltage', life: 6 }), 10);
    const r = states[10].releases[0];                  // week 9 resolved; the run was weeks 2-7
    expect(r.currentChartPos).toBeNull();
    expect(r.weeklySales).toBe(0);
    expect(r.totalSales).toBe(states[8].releases[0].totalSales);
  });

  it('shows the pieces of the formula: decay, marketing, radio and gig momentum', () => {
    expect(decayCurve(C, 0)).toBe(1);
    expect(decayCurve(C, 2)).toBeCloseTo(0.85 * 0.85, 12);
    expect(labelMarketing(C, 0)).toBe(1);
    expect(labelMarketing(C, 12)).toBeCloseTo(1 + 12 * C.labelMarketingPerPoint, 12);   // 1.48 at g18's 0.04 a point
    expect(radioAirplay(null)).toBe(0);
    expect(radioAirplay(1)).toBeGreaterThan(radioAirplay(20));
    expect(radioAirplay(20)).toBeGreaterThan(radioAirplay(40));
    expect(radioAirplay(40)).toBeGreaterThan(0);

    const s = withSingle({ seed: 1, hit: 60, hype: 30, label: null });
    expect(gigMomentum(s)).toBe(0);
    const gig = (id: string, week: number, score: number) => ({
      id, week, kind: 'gig' as const, result: { finalReviewOutOf10: score } as never,
    });
    const played = { ...s, week: 6, bookings: [gig('g1', 3, 8), gig('g2', 4, 9), gig('g3', 5, 7), gig('old', 1, 10), gig('bad', 2, 2)] };
    // the last three within six weeks: 7, 9 and 8, so 2 + 4 + 3 points over a 5 night, a third of 25 each
    expect(gigMomentum(played)).toBeCloseTo((25 * 9) / 3, 10);
  });

  it('more hype, a better recording and a label each sell more', () => {
    const at = (a: Partial<Setup>) => playerUnits({ ...withSingle({ seed: 4, hit: 50, hype: 30, label: null, ...a }), week: 2 }, withSingle({ seed: 4, hit: 50, hype: 30, label: null, ...a }).releases[0]);
    expect(at({ hype: 60 })).toBeGreaterThan(at({}));
    expect(at({ hit: 80 })).toBeGreaterThan(at({}));
    expect(at({ label: 'megacorp' })).toBeGreaterThan(at({}));
  });

  it('g42: rival singles follow the curves too, so growers climb before they fall', () => {
    const singles = rivalSingles(9, 30).filter((x) => x.curve === 'grower' && x.lastWeek - x.releaseWeek >= 6);
    expect(singles.length).toBeGreaterThan(0);
    for (const single of singles) {
      const at = (age: number) => rivalUnits(9, single.releaseWeek + age, single);
      expect(at(2)).toBeGreaterThan(at(0));   // climbing
      expect(at(6)).toBeLessThan(at(2));      // and falling
    }
  });
});

// ---- The sweeps ----

describe('seed sweeps', () => {
  const SEEDS = 200;
  const WEEKS = 12;
  const sweep = (a: Omit<Setup, 'seed'>) => {
    let top20 = 0, charted = 0;
    const peaks: number[] = [];
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { states } = play(withSingle({ seed, ...a }), WEEKS);
      const peak = peakOf(states[WEEKS]);
      if (peak !== null) { charted += 1; peaks.push(peak); }
      if (peak !== null && peak <= C.top20) top20 += 1;
    }
    peaks.sort((x, y) => x - y);
    return { top20: top20 / SEEDS, charted: charted / SEEDS, medianPeak: peaks[Math.floor(peaks.length / 2)] ?? null, best: peaks[0] ?? null };
  };

  // g18: sales per hype point came down (12 to 8), so 'strong' now means hype 60 (73.5% of seeds); at hype 50 it is 23.5%
  it('a strong release (hit 80, mid label, hype 60) peaks in the Top 20 in over 60% of 200 seeds', () => {
    const r = sweep({ hit: 80, hype: 60, label: 'voltage' });
    expect(r.top20).toBeGreaterThan(0.6);
  });

  it('a weak release (hit 30, no label, hype 10) almost never charts', () => {
    const r = sweep({ hit: 30, hype: 10, label: null });
    expect(r.charted).toBeLessThan(0.05);
  });
});

// ---- Money ----

describe('money', () => {
  const sales = (events: WeekEvent[]): SaleEvent[] => events.filter((e): e is SaleEvent => e.type === 'sale');

  it('adds up week by week: cash moves by the paid royalty less the week\'s costs', () => {
    const s0 = withSingle({ seed: 6, hit: 80, hype: 50, label: null, cash: 5000 });
    const { states, events } = play(s0, 12);
    let total = 0;
    for (let i = 0; i < 12; i++) {
      const wage = events[i].find((e) => e.type === 'wage');
      const costs = wage && wage.type === 'wage' ? wage.total : 0;
      const paid = sales(events[i]).reduce((sum, e) => sum + (e.paid ?? 0), 0);
      expect(states[i + 1].cash - states[i].cash).toBeCloseTo(paid - costs, 6);
      for (const e of sales(events[i])) {
        expect(e.revenue).toBeCloseTo(e.copies * C.pricePerUnit, 6);
        expect(e.share).toBeCloseTo(e.revenue, 6);     // a self-release keeps everything
        expect(e.paid).toBeCloseTo(e.revenue, 6);
        total += e.copies;
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(states[12].releases[0].totalSales).toBe(total);
  });

  it('recoups the advance first: nothing reaches the band until it is paid back', () => {
    const advance = 800;
    const s0 = withSingle({ seed: 6, hit: 80, hype: 50, label: 'voltage', cash: 5000 });
    const signed: GameState = {
      ...s0,
      labelDeal: { labelId: 'voltage', signedWeek: 1, advance, royaltyRate: 0.2, weeksLeft: 12, recordingId: 'rec-1', marketingSupport: 5, recouped: 0 },
    };
    const { states, events } = play(signed, 12);
    let recouped = 0, paidOut = 0, share = 0;
    for (let i = 0; i < 12; i++) {
      for (const e of sales(events[i])) {
        expect(e.share).toBeCloseTo(e.revenue * 0.2, 6);
        expect(e.recouped! + e.paid!).toBeCloseTo(e.share!, 6);
        if (recouped < advance - 1e-6) expect(e.paid! + e.recouped!).toBeCloseTo(e.share!, 6);
        if (recouped + 1e-6 < advance) expect(e.paid! === 0 || recouped + e.recouped! >= advance - 1e-6).toBe(true);
        recouped += e.recouped!; paidOut += e.paid!; share += e.share!;
      }
      expect(states[i + 1].labelDeal?.recouped ?? recouped).toBeCloseTo(Math.min(recouped, advance), 6);
    }
    expect(recouped).toBeLessThanOrEqual(advance + 1e-6);
    expect(share).toBeCloseTo(recouped + paidOut, 6);
  });
});

// ---- Magazines ----

describe('magazine reviews', () => {
  const qm = M.magazines.find((m) => m.id === 'queue')!;
  const nme = M.magazines.find((m) => m.id === 'en-em-y')!;
  const input = (style: GenreStyle) => ({ technical: 6, production: 6, hitPotential: 60, style, hype: 50, members: [member('a'), member('b')] });

  it('every score from 0 to 10 gives a rating from 1 to 5, and the rating never falls as the score rises', () => {
    let last = 0;
    for (let i = 0; i <= 100; i++) {
      const stars = starsFor(i / 10, M.starThresholds);
      expect(stars).toBeGreaterThanOrEqual(1);
      expect(stars).toBeLessThanOrEqual(5);
      expect(stars).toBeGreaterThanOrEqual(last);
      last = stars;
    }
    expect(starsFor(0, M.starThresholds)).toBe(1);
    expect(starsFor(10, M.starThresholds)).toBe(5);
    for (const mag of M.magazines) for (const hit of [0, 50, 100]) for (const t of [0, 5, 10]) {
      const score = reviewScore(mag, { ...input('rock'), technical: t, production: t, hitPotential: hit });
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(10);
      expect(starsFor(score, M.starThresholds)).toBeGreaterThanOrEqual(1);
    }
  });

  it('The En-em-y rates a punk or indie single above a pop one of equal quality; Queue does the opposite', () => {
    expect(reviewScore(nme, input('punk'))).toBeGreaterThan(reviewScore(nme, input('pop')));
    expect(reviewScore(nme, input('indie'))).toBeGreaterThan(reviewScore(nme, input('pop')));
    expect(reviewScore(qm, input('pop'))).toBeGreaterThan(reviewScore(qm, input('punk')));
    expect(reviewScore(qm, input('pop'))).toBeGreaterThan(reviewScore(qm, input('indie')) - 1e-9);
    // and it is enough to move a rating when the song sits on a line
    let flipped = false;
    for (let hit = 0; hit <= 100; hit += 1) {
      const a = { ...input('punk'), hitPotential: hit }, b = { ...input('pop'), hitPotential: hit };
      if (starsFor(reviewScore(nme, a), M.starThresholds) > starsFor(reviewScore(nme, b), M.starThresholds)) flipped = true;
    }
    expect(flipped).toBe(true);
  });

  it('uses the recording\'s technical and production scores and hit potential, and The En-em-y also attitude', () => {
    expect(reviewScore(qm, { ...input('rock'), technical: 9 })).toBeGreaterThan(reviewScore(qm, { ...input('rock'), technical: 3 }));
    expect(reviewScore(qm, { ...input('rock'), production: 9 })).toBeGreaterThan(reviewScore(qm, { ...input('rock'), production: 3 }));
    expect(reviewScore(qm, { ...input('rock'), hitPotential: 90 })).toBeGreaterThan(reviewScore(qm, { ...input('rock'), hitPotential: 30 }));
    expect(reviewScore(nme, { ...input('rock'), hype: 90 })).toBeGreaterThan(reviewScore(nme, { ...input('rock'), hype: 10 }));
    expect(reviewScore(qm, { ...input('rock'), hype: 90 })).toBe(reviewScore(qm, { ...input('rock'), hype: 10 }));
    expect(attitudeScore(50, [{ starQuality: 90 }])).toBeGreaterThan(attitudeScore(50, [{ starQuality: 10 }]));
  });

  it('stars move hype: three is level, and one star costs hype', () => {
    expect(hypeFromStars(qm, 3)).toBe(0);
    expect(hypeFromStars(qm, 5)).toBe(2 * qm.hypePerStar);
    expect(hypeFromStars(nme, 1)).toBe(-2 * nme.hypePerStar);
  });

  it('come out reviewDelayWeeks after release, once each, and are the same for a seed', () => {
    const play1 = () => play(withSingle({ seed: 21, hit: 70, hype: 40, label: 'voltage' }), 6);
    const a = play1(), b = play1();
    expect(b.states[6].releases[0].reviews).toEqual(a.states[6].releases[0].reviews);
    const reviews = (i: number) => a.events[i].filter((e) => e.type === 'magazineReview');
    // released in week 2: The En-em-y a week later (week 3), Queue two weeks later (week 4)
    expect(reviews(0)).toHaveLength(0);
    expect(reviews(1)).toHaveLength(0);
    expect(reviews(2).map((e) => e.type === 'magazineReview' && e.magazineId)).toEqual(['en-em-y']);
    expect(reviews(3).map((e) => e.type === 'magazineReview' && e.magazineId)).toEqual(['queue']);
    expect(reviews(4)).toHaveLength(0);
    expect(a.states[6].releases[0].reviews).toHaveLength(2);
  });

  it('their hype change reaches the band and the sales', () => {
    const s = withSingle({ seed: 21, hit: 70, hype: 40, label: 'voltage' });
    const week = { ...s, week: 3 };
    const out = publishReviews(week);
    const delta = out.events.filter((e) => e.type === 'magazineReview').reduce((sum, e) => sum + (e.type === 'magazineReview' ? e.hypeDelta : 0), 0);
    expect(out.state.band.hype).toBe(Math.min(100, Math.max(0, 40 + delta)));
    expect(out.state.releases[0].reviews).toHaveLength(1);
    // a panned single sells less than a praised one
    const sold = (stars: number) => playerUnits({ ...week, band: { ...week.band, hype: 40 } }, { ...week.releases[0], reviews: [{ magazineId: 'queue', week: 3, score: 5, stars, lineId: '' }] });
    expect(sold(5)).toBeGreaterThan(sold(1));
  });

  it('every line used exists in en.json, for that magazine and rating', () => {
    const ids = new Set(en.songReviews.map((l) => l.id));
    for (let seed = 1; seed <= 60; seed++) for (const style of ['rock', 'pop', 'punk', 'indie', 'metal'] as const) {
      const hit = (seed * 13) % 101;
      const s = { ...withSingle({ seed, hit, hype: (seed * 7) % 100, label: null, style, technical: (seed % 11), production: ((seed * 3) % 11) }), week: 6 };
      for (const e of publishReviews(s).events) {
        if (e.type !== 'magazineReview') continue;
        expect(ids.has(e.lineId), e.lineId).toBe(true);
        const line = en.songReviews.find((l) => l.id === e.lineId)!;
        expect(line.magazine).toBe(e.magazineId);
        expect(line.rating).toBe(e.stars);
        expect(e.stars).toBeGreaterThanOrEqual(1);
        expect(e.stars).toBeLessThanOrEqual(5);
      }
    }
  });
});

describe('difficulty (g13a)', () => {
  it('a single sells the units per hype point the level sets; Normal is unchanged', () => {
    const s = withSingle({ seed: 7, hit: 60, hype: 40, label: null, releaseWeek: 1 });
    const copies = (ctx: WeekContext): number =>
      advanceWeek(s, ctx).summary.events.filter((e): e is SaleEvent => e.type === 'sale').reduce((n, e) => n + e.copies, 0);
    const normal = copies(WEEK);
    expect(copies({ ...WEEK, rules: rulesFor('first-steps', 'normal') })).toBe(normal);
    expect(rulesFor('first-steps', 'easy').chart.unitsPerHypePoint).toBe(Math.round(tuning.chart.unitsPerHypePoint * tuning.difficulty.easy.salesUnits));
    expect(rulesFor('first-steps', 'hard').chart.unitsPerHypePoint).toBe(Math.round(tuning.chart.unitsPerHypePoint * tuning.difficulty.hard.salesUnits));
    expect(copies({ ...WEEK, rules: rulesFor('first-steps', 'easy') })).toBeGreaterThan(normal);
    expect(copies({ ...WEEK, rules: rulesFor('first-steps', 'hard') })).toBeLessThan(normal);
  });
});

// ---- g42: life curves ----

describe('g42: life curves', () => {
  const flat: ChartRules = { ...C, playerWobble: 0 };

  it('each shape gives its weekly multipliers, then the tail multiplied in each week', () => {
    for (const curve of ['grower', 'bigLaunch', 'sleeper'] as const) {
      const { weeks, tailPerWeek } = C.curves[curve];
      weeks.forEach((m, age) => expect(curveFactor(C, curve, age)).toBe(m));
      const last = weeks[weeks.length - 1];
      expect(curveFactor(C, curve, weeks.length)).toBe(last * tailPerWeek);
      expect(curveFactor(C, curve, weeks.length + 1)).toBe(last * tailPerWeek * tailPerWeek);
    }
    // the shapes: a grower peaks in week 3, a big launch in week 1, a sleeper late and hangs on
    expect(curvePeak(C, 'grower')).toBe(2);
    expect(curvePeak(C, 'bigLaunch')).toBe(0);
    expect(curvePeak(C, 'sleeper')).toBeGreaterThan(curvePeak(C, 'grower'));
    expect(C.curves.sleeper.tailPerWeek).toBeGreaterThan(C.curves.bigLaunch.tailPerWeek);
  });

  it('picks the shape from hype and marketing, with a seeded small chance of a sleeper, the same every time', () => {
    const cc = C.curveChoice;
    expect(chooseCurve(C, cc.bigLaunchHype, 0, 0)).toBe('bigLaunch');
    expect(chooseCurve(C, 0, cc.bigLaunchMarketing, 0)).toBe('bigLaunch');
    expect(chooseCurve(C, 0, 0, cc.sleeperChance / 2)).toBe('sleeper');
    expect(chooseCurve(C, 0, 0, cc.sleeperChance)).toBe('grower');
    expect(chooseRivalCurve(C, cc.rivalBigLaunchFrom, 1, 0.99)).toBe('bigLaunch');
    expect(chooseRivalCurve(C, 30, 1, 0.99)).toBe('grower');

    const s = { ...withSingle({ seed: 1, hit: 60, hype: 10, label: null }), releases: [], actionsLeft: { band: 0, studio: 0, release: 1, gigs: 0, prFixer: 0 } };
    const curves = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) {
      const a = scheduleRelease({ ...s, seed }, { recordingId: 'rec-1', leadWeeks: 1 }).state.releases[0];
      const b = scheduleRelease({ ...s, seed }, { recordingId: 'rec-1', leadWeeks: 1 }).state.releases[0];
      expect(b.curve).toBe(a.curve);
      expect(a.lastWeek).toBeUndefined();   // no fixed window
      curves.add(a.curve!);
    }
    expect([...curves].sort()).toEqual(['grower', 'sleeper']);
  });

  it('buzz goes stale: the same single at the same point on a flat curve sells less each week it gets older', () => {
    expect(staleBuzz(C, 0)).toBe(1);
    expect(staleBuzz(C, 3)).toBe(C.staleBuzzPerWeek * C.staleBuzzPerWeek * C.staleBuzzPerWeek);
    const rules: ChartRules = { ...flat, curves: { ...C.curves, grower: { weeks: [1], tailPerWeek: 1 } } };
    const s = withSingle({ seed: 2, hit: 70, hype: 60, label: null, curve: 'grower' });
    const at = (week: number) => playerUnits({ ...s, week }, s.releases[0], rules);
    expect(at(2)).toBeGreaterThan(at(6));
    expect(at(6) / at(2)).toBeCloseTo(staleBuzz(C, 4), 2);
  });

  it('a single on a curve stays on sale until its sales tail off, records them, and says so', () => {
    const { states, events } = play(withSingle({ seed: 5, hit: 60, hype: 30, label: null, curve: 'grower' }), 20);
    const end = events.findIndex((ev) => ev.some((e) => e.type === 'releaseEnded'));
    expect(end).toBeGreaterThan(0);
    const r = states[end + 1].releases[0];
    expect(r.lastWeek).toBe(states[end].week);
    const sales = r.salesByWeek!;
    expect(sales).toHaveLength(r.lastWeek! - r.releaseWeek + 1);
    expect(sales.reduce((a, b) => a + b, 0)).toBe(r.totalSales);
    expect(sales[sales.length - 1]).toBeLessThan(C.endBelowUnits);
    expect(sales.length - 1).toBeGreaterThanOrEqual(curvePeak(C, 'grower'));
    // and it sells nothing after
    expect(states[end + 2].releases[0].weeklySales).toBe(0);
    expect(states[end + 2].releases[0].salesByWeek).toEqual(sales);
  });

  it('a single that never tails off still ends at the safety cap', () => {
    expect(tailedOff(C, 'sleeper', C.maxWeeksOnSale - 1, 1e9)).toBe(true);
    expect(tailedOff(C, 'sleeper', C.maxWeeksOnSale - 2, 1e9)).toBe(false);
    const rules: ChartRules = { ...C, endBelowUnits: 0 };
    let s = withSingle({ seed: 3, hit: 90, hype: 80, label: null, curve: 'sleeper' });
    const step = makeSalesAndChart(rules);
    for (let week = 2; week < 2 + C.maxWeeksOnSale + 2; week++) s = step({ ...s, week }, { ...WEEK, start: s, events: [] }).state;
    expect(s.releases[0].lastWeek).toBe(2 + C.maxWeeksOnSale - 1);
    expect(s.releases[0].salesByWeek).toHaveLength(C.maxWeeksOnSale);
  });

  it('an older save\'s single (no curve) keeps its last week and the old decay', () => {
    const s0 = withSingle({ seed: 4, hit: 70, hype: 40, label: null, life: 7 });
    const rel = s0.releases[0];
    expect(playerUnits({ ...s0, week: 4 }, rel, flat) / playerUnits({ ...s0, week: 4 }, { ...rel, curve: undefined }, flat)).toBe(1);
    const { states, events } = play(s0, 12);
    const ended = events.flatMap((ev, i) => ev.some((e) => e.type === 'releaseEnded') ? [states[i].week] : []);
    expect(ended).toEqual([rel.lastWeek]);
    expect(states[12].releases[0].lastWeek).toBe(rel.lastWeek);
    expect(states[12].releases[0].curve).toBeUndefined();
    expect(decayCurve(C, 2)).toBeCloseTo(0.85 * 0.85, 12);
  });
});

// ---- g52: the favourite's Christmas single ----

describe('g52: the favourite\'s Christmas single', () => {
  const XR = rulesFor('level-4', 'normal').chart;
  const act = XR.rivalAct!;
  const xmas = act.christmasSingle!;
  const favourite = (seed: number, week: number) => rivalSingles(seed, week, XR).filter((r) => r.rivalId === act.id && r.releaseWeek === xmas.week);

  it('is set on the level\'s rival, and only there', () => {
    expect(xmas).toEqual(christmas.rival.christmasSingle);   // g55: its strength is the level's tuning
    expect(xmas.week).toBe(19);
    expect(rulesFor('level-3', 'normal').chart.rivalAct?.christmasSingle).toBeUndefined();
  });
  it('comes out in the right week, at the strength set, for 50 seeds', () => {
    for (let seed = 1; seed <= 50; seed++) {
      expect(favourite(seed, xmas.week - 1), `seed ${seed} before`).toEqual([]);
      const out = favourite(seed, xmas.week);
      expect(out.length, `seed ${seed}`).toBe(1);
      expect([out[0].releaseWeek, out[0].quality, out[0].popularity]).toEqual([xmas.week, xmas.quality, xmas.popularity]);
      expect(favourite(seed, 20).length, `seed ${seed} week 20`).toBe(1);   // still on sale in Christmas week
    }
  });
  it('sells at the strength set, not the act\'s everyday one', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const single = favourite(seed, 19)[0];
      const units = rivalUnits(seed, 19, single, XR);
      const steady = xmas.popularity * XR.rivalUnitsPerPopularity * xmas.quality * curveFactor(XR, single.curve, 0);
      expect(units).toBeGreaterThanOrEqual(Math.round(steady * (1 - XR.rivalWobble)));
      expect(units).toBeLessThanOrEqual(Math.round(steady * (1 + XR.rivalWobble)));
    }
  });
  it('leaves every other level\'s rival singles exactly as they were', () => {
    const plain = rulesFor('level-3', 'normal').chart;
    for (let seed = 1; seed <= 20; seed++) for (let w = 1; w <= 24; w++) {
      for (const r of rivalSingles(seed, w, plain)) expect(r.popularity).toBeUndefined();
    }
  });
});
