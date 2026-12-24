import { describe, it, expect } from 'vitest';
import { performance } from 'node:perf_hooks';
import { newGame, addMember } from '../src/state/store';
import type { BandMember, GameState, Release } from '../src/state/types';
import {
  advanceWeek, runSteps, STEP_ORDER, WEEK_STEPS,
  type ObjectiveDef, type WeekContext, type WeekStep,
} from '../src/sim/advanceWeek';
import { objectiveLines, type ObjectiveShape } from '../src/components/objectives';
import { checkObjectives } from '../src/sim/steps/checkObjectives';
import { validateScenario } from '../src/content/schema';
import { levelById, weekContextFor, startingGame as botGame } from '../tools/bots';
import { createSaves, memoryBackend } from '../src/state/save';
import firstSteps from '../src/content/scenarios/first-steps.json';

// Test numbers only. The real ones come from content/tuning.json and the scenario (g04, tuned in g11).
const CTX: WeekContext = {
  tuning: {
    actionsPerHub: { band: 2, studio: 1, release: 1, gigs: 1, prFixer: 0 },
    overheadsPerWeek: 10,
    hypeDecayPerWeek: 2,
    minBandMembers: 3,
    bandCollapseWeeks: 2,
  },
  scenario: { turnLimitWeeks: 24, objectives: [{ id: 'top10', kind: 'CHART_PEAK', target: 10 }] },
};

const member = (id: string, wage: number): BandMember => ({
  id, name: `Member ${id}`, role: 'guitar', primaryStyle: 'rock', skill: 50, starQuality: 40, ego: 30,
  stamina: 70, mood: 60, weeklyWage: wage, traits: [], favoriteGift: 'coffee',
});

const release = (id: string, peak: number | null, sales = 0): Release => ({
  id, recordingIds: [], type: 'single', title: `Song ${id}`, labelId: 'l1', coverAppeal: 50, releaseWeek: 1,
  totalSales: sales, weeklySales: 0, peakChartPos: peak, currentChartPos: peak, hype: 0,
});

function game(cash = 5000, members = 3): GameState {
  let s = newGame({ seed: 42, scenarioId: 'scenario-1', bandName: 'The Test Pilots', style: 'rock', cash, actionsPerHub: 0 });
  for (let i = 0; i < members; i++) s = addMember(s, { member: member(`m${i}`, 20) });
  return { ...s, band: { ...s.band, hype: 30 } };
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

describe('step order', () => {
  it('is the fixed order from the spec', () => {
    expect(STEP_ORDER).toEqual([
      'payUpkeep', 'runStudioSessions', 'runGigs', 'mediaAndHype',
      'salesAndChart', 'moodsAndEvents', 'checkObjectives', 'endWeek',
    ]);
    expect(WEEK_STEPS.map((s) => s.id)).toEqual([...STEP_ORDER]);
  });

  it('runs each step once, in order, on the state the one before left', () => {
    const calls: string[] = [];
    const seen: number[] = [];
    const spy = (id: string): WeekStep => (state, ctx) => {
      calls.push(id);
      seen.push(state.cash);
      expect(ctx.start.cash).toBe(5000);   // every step also sees where the week began
      return { state: { ...state, cash: state.cash + 1 }, events: [{ type: 'gossip', textKey: id }] };
    };
    const { state, summary } = runSteps(game(), CTX, STEP_ORDER.map((id) => ({ run: spy(id) })));
    expect(calls).toEqual([...STEP_ORDER]);
    expect(seen).toEqual([5000, 5001, 5002, 5003, 5004, 5005, 5006, 5007]);
    expect(state.cash).toBe(5008);
    expect(summary.events.map((e) => (e.type === 'gossip' ? e.textKey : ''))).toEqual([...STEP_ORDER]);
  });

  it('pays upkeep before it checks for bankruptcy, and ends the week last', () => {
    const { state, summary } = advanceWeek(game(), CTX);
    expect(summary.events[0]).toEqual({ type: 'wage', wages: 60, loanInterest: 0, overheads: 10, total: 70, cashAfter: 4930 });
    // step 6 is real now (g05), so each member's mood change shows up too; this test is about the order
    expect(summary.events.map((e) => e.type).filter((t) => t !== 'moodChange')).toEqual(['wage', 'hypeChange', 'objective']);
    expect(state.cash).toBe(4930);
    expect(state.band.hype).toBe(28);
    expect(state.week).toBe(2);
    expect(state.actionsLeft).toEqual(CTX.tuning.actionsPerHub);
    expect(state.log).toEqual([{ week: 1, cashBefore: 5000, cashAfter: 4930, wagesPaid: 60, hypeDelta: -2, notes: [] }]);
    expect(summary).toMatchObject({ week: 1, cashBefore: 5000, cashAfter: 4930, outcome: null });
  });
});

describe('determinism', () => {
  it('gives the same result for the same state, and never changes its input', () => {
    const s = deepFreeze(game());
    const a = advanceWeek(s, CTX);
    const b = advanceWeek(s, CTX);
    expect(a).toEqual(b);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);   // the result is plain, saveable data
  });

  it('gives the same 24-week run twice', () => {
    const run = () => {
      let s = game(100000);
      const summaries = [];
      while (!s.outcome) {
        const out = advanceWeek(s, CTX);
        s = out.state;
        summaries.push(out.summary);
      }
      return { s, summaries };
    };
    expect(run()).toEqual(run());
  });
});

describe('losing', () => {
  it('goes bankrupt when cash ends the week below 0', () => {
    const { state, summary } = advanceWeek(game(50), CTX);   // upkeep is 70
    expect(state.cash).toBe(-20);
    expect(state.outcome).toEqual({ result: 'lost', cause: 'bankrupt', week: 1 });
    expect(summary.outcome).toEqual(state.outcome);
  });

  it('runs out of time once the last week is resolved without a win', () => {
    let s = game(100000);
    for (let w = 1; w < 24; w++) {
      s = advanceWeek(s, CTX).state;
      expect(s.outcome).toBeUndefined();
    }
    s = advanceWeek(s, CTX).state;
    expect(s.outcome).toEqual({ result: 'lost', cause: 'timeout', week: 24 });
  });

  it('g58: a founder who has gone by the end of the week loses the level at once, but running out of money comes first', () => {
    const s = game();
    const start = { ...s, band: { ...s.band, members: s.band.members.map((m, i) => (i === 0 ? { ...m, founder: true, mood: 4 } : m)) } };
    const after = (id: string, cash = 5000) => ({ ...start, cash, band: { ...start.band, members: start.band.members.filter((m) => m.id !== id) } });
    const outcome = (x: GameState) => checkObjectives(x, { ...CTX, start, events: [] }).state.outcome;
    expect(outcome(after('m0'))).toEqual({ result: 'lost', cause: 'founderLeft', week: 1, left: { memberId: 'm0', name: 'Member m0', mood: 4 } });
    expect(outcome(after('m1'))).toBeUndefined();
    expect(outcome(after('m0', -100000))?.cause).toBe('bankrupt');
  });

  it('collapses after 2 weeks running below 3 members', () => {
    let s = advanceWeek(game(), CTX).state;   // formed with 3
    s = { ...s, band: { ...s.band, members: s.band.members.slice(0, 2) } };
    s = advanceWeek(s, CTX).state;
    expect(s.outcome).toBeUndefined();
    expect(s.bandCheck).toEqual({ formed: true, weeksShort: 1 });
    s = advanceWeek(s, CTX).state;
    expect(s.outcome).toEqual({ result: 'lost', cause: 'bandCollapse', week: 3 });
  });

  it('resets the count when the band is back to full size', () => {
    let s = advanceWeek(game(), CTX).state;
    const three = s.band.members;
    s = advanceWeek({ ...s, band: { ...s.band, members: three.slice(0, 2) } }, CTX).state;
    s = advanceWeek({ ...s, band: { ...s.band, members: three } }, CTX).state;
    expect(s.bandCheck).toEqual({ formed: true, weeksShort: 0 });
    s = advanceWeek({ ...s, band: { ...s.band, members: three.slice(0, 2) } }, CTX).state;
    expect(s.outcome).toBeUndefined();
  });

  it('does not count a band that is still being put together', () => {
    let s = game(5000, 0);
    for (let w = 0; w < 5; w++) s = advanceWeek(s, CTX).state;
    expect(s.outcome).toBeUndefined();
    expect(s.bandCheck).toEqual({ formed: false, weeksShort: 0 });
  });
});

describe('winning', () => {
  it('wins when a stubbed run reaches the chart objective', () => {
    let s = game();
    for (let w = 0; w < 3; w++) s = advanceWeek(s, CTX).state;
    expect(s.objectives.top10).toEqual({ progress: 0, done: false });

    // stand-in for g07/g09: a single has charted at 14, then 7
    s = { ...s, releases: [release('r1', 14)] };
    s = advanceWeek(s, CTX).state;
    expect(s.objectives.top10).toEqual({ progress: 14, done: false });
    expect(s.outcome).toBeUndefined();

    s = { ...s, releases: [release('r1', 7)] };
    const { state, summary } = advanceWeek(s, CTX);
    expect(state.outcome).toEqual({ result: 'won', cause: 'objective', week: 5, objectiveId: 'top10' });
    expect(summary.events).toContainEqual({ type: 'objective', objectiveId: 'top10', progress: 7, target: 10, done: true });
  });

  it('a win beats bankruptcy in the same week', () => {
    const s = { ...game(50), releases: [release('r1', 1)] };
    expect(advanceWeek(s, CTX).state.outcome).toMatchObject({ result: 'won' });
  });

  it('measures cash and sales objectives too', () => {
    const ctx: WeekContext = {
      ...CTX,
      scenario: { turnLimitWeeks: 24, objectives: [{ id: 'cash', kind: 'CASH_TARGET', target: 10000 }, { id: 'sales', kind: 'SALES_TARGET', target: 500 }] },
    };
    expect(advanceWeek({ ...game(), releases: [release('r1', null, 499)] }, ctx).state.outcome).toBeUndefined();
    expect(advanceWeek({ ...game(), releases: [release('r1', null, 500)] }, ctx).state.outcome).toMatchObject({ objectiveId: 'sales' });
    expect(advanceWeek(game(10070), ctx).state.outcome).toMatchObject({ objectiveId: 'cash' });
  });

  it('takes no more weeks once the game is over', () => {
    const over = advanceWeek(game(50), CTX).state;
    const again = advanceWeek(over, CTX);
    expect(again.state).toBe(over);
    expect(again.summary.events).toEqual([]);
  });
});

describe('speed', () => {
  it('resolves 52 weeks in under 50 ms', () => {
    const ctx: WeekContext = { ...CTX, scenario: { ...CTX.scenario, turnLimitWeeks: 52 } };
    advanceWeek(game(), ctx);   // warm up
    // g56: a busy machine can stall any one run, so play the same 52 weeks five times and judge the fastest. A slow sim
    // is slow every time; a stall from elsewhere only hits some of the runs.
    let ms = Infinity;
    for (let run = 0; run < 5; run++) {
      let s = game(1_000_000);
      const t0 = performance.now();
      for (let w = 0; w < 52; w++) s = advanceWeek(s, ctx).state;
      ms = Math.min(ms, performance.now() - t0);
      expect(s.week).toBe(53);
      expect(s.outcome).toMatchObject({ cause: 'timeout', week: 52 });
    }
    console.log(`52 weeks resolved in ${ms.toFixed(2)} ms (fastest of 5)`);
    expect(ms).toBeLessThan(50);
  });
});

// ---- g23: new objective types ----

const withObjectives = (objectives: ObjectiveDef[], extra: Partial<WeekContext['scenario']> = {}): WeekContext => ({
  ...CTX, scenario: { turnLimitWeeks: 24, objectives, ...extra },
});
const at = (week: number, s: GameState): GameState => ({ ...s, week });
const rel = (id: string, peak: number | null, current: number | null = peak): Release => ({ ...release(id, peak), currentChartPos: current });

describe('CHART_HITS', () => {
  const ctx = withObjectives([{ id: 'two', kind: 'CHART_HITS', count: 2, target: 10, byWeek: 6 }]);
  it('is done when enough different releases peaked high enough', () => {
    const { state } = advanceWeek(at(4, { ...game(), releases: [rel('a', 8), rel('b', 10)] }), ctx);
    expect(state.outcome).toMatchObject({ result: 'won', objectiveId: 'two' });
  });
  it('is not done with too few, or with hits that missed the target', () => {
    const { state, summary } = advanceWeek(at(4, { ...game(), releases: [rel('a', 8), rel('b', 11)] }), ctx);
    expect(state.outcome).toBeUndefined();
    expect(summary.events).toContainEqual({ type: 'objective', objectiveId: 'two', progress: 1, target: 2, done: false });
  });
  it('loses on time when its week passes, even before the last week', () => {
    const { state } = advanceWeek(at(6, { ...game(), releases: [rel('a', 8)] }), ctx);
    expect(state.outcome).toEqual({ result: 'lost', cause: 'timeout', week: 6 });
  });
  it('a hit on its last week still counts', () => {
    expect(advanceWeek(at(6, { ...game(), releases: [rel('a', 8), rel('b', 1)] }), ctx).state.outcome).toMatchObject({ result: 'won' });
  });
});

describe('FESTIVAL_SLOT (g36)', () => {
  const o: ObjectiveShape = { id: 'fest', kind: 'FESTIVAL_SLOT', minSlot: 'afternoon', byWeek: 13 };
  const played = (slot: 'opening' | 'afternoon'): GameState['bookings'] => [{ id: 'f', week: 11, kind: 'gig', venueId: 'festival:mudbath', festival: { id: 'mudbath', slot }, result: {} as never }];
  it('reads as not yet, then done, then missed', () => {
    expect(objectiveLines({ ...at(9, game()) }, o)?.long).toBe('Not played one yet');
    expect(objectiveLines({ ...at(12, game()), bookings: played('afternoon') }, o)).toMatchObject({ short: 'Done', long: 'Played a festival' });
    expect(objectiveLines({ ...at(14, game()), bookings: played('opening') }, o)?.short).toBe('Missed');
  });
  it('is judged by the week step, and is a valid objective', () => {
    const ctx = withObjectives([{ id: 'fest', kind: 'FESTIVAL_SLOT', minSlot: 'opening' }]);
    expect(advanceWeek(at(11, { ...game(), bookings: played('opening') }), ctx).state.outcome).toMatchObject({ result: 'won', objectiveId: 'fest' });
    expect(validateScenario({ ...firstSteps, objectives: [{ id: 'fest', kind: 'FESTIVAL_SLOT', minSlot: 'headliner' }] })).toEqual([]);
  });
});

// the full week re-works the chart from sales, so these test the objectives step on its own
const checkOnly = (s: GameState, c: WeekContext) => runSteps(s, c, [{ run: checkObjectives }]);

describe('TOUR_PROFIT (g60)', () => {
  const tourCtx = weekContextFor('normal', levelById('level-5'));
  const legs = (travel: number) => tourCtx.rules!.tour!.legs.map((l, i) => ({ id: l.id, start: i + 1, weeks: 1, room: 'club' as const, pace: 1, travel, wages: 0, done: true as const }));
  const judge = (travel: number, target: number) => {
    const s = { ...newGame({ seed: 1, scenarioId: 'level-5', bandName: 'X', style: 'rock', cash: 1000, actionsPerHub: 0 }), week: 10, tour: { legs: legs(travel) } };
    const scenario = { ...tourCtx.scenario, lockedMemberIds: [], objectives: [{ id: 'tp', kind: 'TOUR_PROFIT', target }] as ObjectiveDef[] };
    return checkObjectives(s, { ...tourCtx, scenario, start: s, events: [] }).state;
  };
  it('has to end above the target: right on it is not enough', () => {
    expect(judge(-1, 0).outcome).toMatchObject({ result: 'won' });
    expect(judge(0, 0).outcome).toMatchObject({ result: 'lost', cause: 'tourLoss' });
    expect(judge(-100, 400).outcome).toMatchObject({ cause: 'tourLoss' });
    expect(judge(-101, 400).outcome).toMatchObject({ result: 'won' });
    expect(judge(-101, 400).objectives.tp).toEqual({ progress: 404, done: true });
  });
});

describe('CHART_NUMBER_ONE_BY_WEEK', () => {
  const ctx = withObjectives([{ id: 'xmas', kind: 'CHART_NUMBER_ONE_BY_WEEK', week: 12 }]);
  it('is done when a release is number 1 in that week', () => {
    expect(checkOnly(at(12, { ...game(), releases: [rel('a', 1)] }), ctx).state.outcome).toMatchObject({ result: 'won', objectiveId: 'xmas' });
  });
  it('is not done in another week, or when it is number 2 that week', () => {
    expect(checkOnly(at(11, { ...game(), releases: [rel('a', 1)] }), ctx).state.outcome).toBeUndefined();
    expect(checkOnly(at(12, { ...game(), releases: [rel('a', 1, 2)] }), ctx).state.outcome).toMatchObject({ cause: 'timeout', week: 12 });
  });
  it('is lost once its week passes with no number 1', () => {
    const s = checkOnly(at(12, { ...game(), releases: [rel('a', 3)] }), ctx).state;
    expect(s.outcome).toEqual({ result: 'lost', cause: 'timeout', week: 12 });
  });
  it('only that week counts: number 1 earlier does not win', () => {
    expect(checkOnly(at(5, { ...game(), releases: [rel('a', 1)] }), ctx).state.outcome).toBeUndefined();
  });
});

describe('BAND_INTACT', () => {
  const ctx = withObjectives([{ id: 'together', kind: 'BAND_INTACT', memberIds: ['m0', 'm1'] }]);
  it('is done at the end if the listed members are all still in', () => {
    expect(advanceWeek(at(24, game()), ctx).state.outcome).toMatchObject({ result: 'won', objectiveId: 'together' });
  });
  it('is not done before the end', () => {
    expect(advanceWeek(at(10, game()), ctx).state.outcome).toBeUndefined();
  });
  it('is lost if a listed member has gone by the end', () => {
    const s = game();
    const gone = { ...s, band: { ...s.band, members: s.band.members.filter((m) => m.id !== 'm1') } };
    expect(advanceWeek(at(24, gone), ctx).state.outcome).toEqual({ result: 'lost', cause: 'timeout', week: 24 });
  });
  it('checks the locked members when memberIds is left out', () => {
    const c = withObjectives([{ id: 'together', kind: 'BAND_INTACT' }], { lockedMemberIds: ['m2'] });
    expect(advanceWeek(at(24, game()), c).state.outcome).toMatchObject({ result: 'won' });
    expect(advanceWeek(at(24, game(5000, 2)), c).state.outcome).toMatchObject({ result: 'lost' });
  });
});

describe('ALL_OF', () => {
  const ctx = withObjectives([{
    id: 'both', kind: 'ALL_OF',
    objectives: [{ id: 'hit', kind: 'CHART_PEAK', target: 10 }, { id: 'together', kind: 'BAND_INTACT', memberIds: ['m0'] }],
  }]);
  it('is done only when every part is done', () => {
    expect(advanceWeek(at(3, { ...game(), releases: [rel('a', 5)] }), ctx).state.outcome).toMatchObject({ result: 'won', objectiveId: 'both' });
  });
  it('is not done with a part missing, and shows the parts as they stand', () => {
    const { state } = advanceWeek(at(3, game()), ctx);
    expect(state.outcome).toBeUndefined();
    expect(state.objectives.both).toEqual({ progress: 1, done: false });
    expect(state.objectives.hit.done).toBe(false);
  });
  it('is not done when the band part fails at the moment the rest is done', () => {
    const s = { ...game(), releases: [rel('a', 5)] };
    const gone = { ...s, band: { ...s.band, members: s.band.members.filter((m) => m.id !== 'm0') } };
    expect(advanceWeek(at(3, gone), ctx).state.outcome).toBeUndefined();
  });
  it('is missed when one part misses its week', () => {
    const c = withObjectives([{
      id: 'both', kind: 'ALL_OF',
      objectives: [{ id: 'hit', kind: 'CHART_PEAK', target: 10, byWeek: 5 }, { id: 'cash', kind: 'CASH_TARGET', target: 1 }],
    }]);
    expect(advanceWeek(at(5, game()), c).state.outcome).toEqual({ result: 'lost', cause: 'timeout', week: 5 });
  });
});

describe('byWeek', () => {
  const ctx = withObjectives([{ id: 'top10', kind: 'CHART_PEAK', target: 10, byWeek: 8 }, { id: 'cash', kind: 'CASH_TARGET', target: 1_000_000 }]);
  it('does not end the run while another route is still open', () => {
    expect(advanceWeek(at(8, game()), ctx).state.outcome).toBeUndefined();
  });
  it('loses on time when every route has missed its week', () => {
    const c = withObjectives([{ id: 'top10', kind: 'CHART_PEAK', target: 10, byWeek: 8 }]);
    expect(advanceWeek(at(8, game()), c).state.outcome).toEqual({ result: 'lost', cause: 'timeout', week: 8 });
    expect(advanceWeek(at(7, game()), c).state.outcome).toBeUndefined();
  });
  it('is done in time when met on its week', () => {
    const c = withObjectives([{ id: 'top10', kind: 'CHART_PEAK', target: 10, byWeek: 8 }]);
    expect(advanceWeek(at(8, { ...game(), releases: [rel('a', 4)] }), c).state.outcome).toMatchObject({ result: 'won' });
  });
});

describe('objective display lines', () => {
  const s = at(5, { ...game(), releases: [rel('a', 4), rel('b', 20)] });
  it('says how far each kind has got', () => {
    const hits: ObjectiveShape = { id: 'h', kind: 'CHART_HITS', count: 2, target: 10 };
    expect(objectiveLines(s, hits)).toEqual({ short: '1 of 2', long: '1 of 2 hits' });
    const xmas: ObjectiveShape = { id: 'x', kind: 'CHART_NUMBER_ONE_BY_WEEK', week: 12 };
    expect(objectiveLines(s, xmas)?.long).toBe('Week 12: not there yet');
    expect(objectiveLines(at(13, s), xmas)).toEqual({ short: 'Missed', long: 'Missed it' });
    const band: ObjectiveShape = { id: 'b', kind: 'BAND_INTACT', memberIds: ['m0', 'm1', 'zz'] };
    expect(objectiveLines(s, band)?.long).toBe('2 of 3 still in the band');
    const all: ObjectiveShape = { id: 'a', kind: 'ALL_OF', objectives: [hits, band] };
    expect(objectiveLines(s, all)?.short).toBe('0 of 2');
    expect(objectiveLines(s, { id: 'c', kind: 'CASH_TARGET', target: 5 })).toBeNull();
  });
});

describe('scenario validator, new kinds', () => {
  const base = JSON.parse(JSON.stringify(firstSteps));
  const problems = (objectives: unknown) => validateScenario({ ...base, objectives });
  it('accepts every new kind', () => {
    expect(problems([
      { id: 'a', kind: 'CHART_HITS', count: 2, target: 10, byWeek: 12 },
      { id: 'b', kind: 'CHART_NUMBER_ONE_BY_WEEK', week: 12 },
      { id: 'c', kind: 'ALL_OF', objectives: [{ id: 'd', kind: 'BAND_INTACT' }, { id: 'e', kind: 'CASH_TARGET', target: 5 }] },
    ])).toEqual([]);
  });
  it('rejects broken ones in plain words', () => {
    expect(problems([{ id: 'a', kind: 'CHART_HITS', target: 10 }])[0]).toContain('objectives[0].count');
    expect(problems([{ id: 'a', kind: 'ALL_OF', objectives: [] }])[0]).toContain('objectives[0].objectives');
    expect(problems([{ id: 'a', kind: 'NOPE' }])[0]).toContain('unknown kind');
  });
});

// ---- g27: the fame drain ----

describe('fame drain (g27)', () => {
  const withRamp = (from?: number, per?: number): WeekContext => ({
    ...CTX, tuning: { ...CTX.tuning, ...(from === undefined ? {} : { hypeDrainRampFromWeek: from }), ...(per === undefined ? {} : { hypeDrainRampPerWeek: per }) },
  });
  /** hype after each of `weeks` weeks, starting at week 1 with 90 hype */
  function run(ctx: WeekContext, weeks: number) {
    let s: GameState = { ...game(), band: { ...game().band, hype: 90 } };
    const hype: number[] = [];
    const texts: string[] = [];
    for (let i = 0; i < weeks; i++) {
      const out = advanceWeek(s, ctx);
      s = out.state;
      hype.push(s.band.hype);
      for (const e of out.summary.events) if (e.type === 'gossip') texts.push(e.textKey);
    }
    return { hype, texts };
  }

  it('starts on the ramp week and grows by one step each week, on top of the normal decay', () => {
    const { hype } = run(withRamp(3, 1), 5);
    // normal decay 2 a week; the drain adds 1, 2, 3 from week 3
    expect(hype).toEqual([88, 86, 83, 79, 74]);
  });
  it('says so once, in the first drain week only', () => {
    const { texts } = run(withRamp(3, 1), 6);
    expect(texts.filter((t) => t === 'band.event.hypeDrainStarts')).toHaveLength(1);
  });
  it('is off when the settings are missing or zero, and then matches a game that never had them', () => {
    const base = run(CTX, 6).hype;
    expect(run(withRamp(0, 0), 6).hype).toEqual(base);
    expect(run(withRamp(3), 6).hype).toEqual(base);
    expect(run(withRamp(undefined, 1), 6).hype).toEqual(base);
    expect(run(withRamp(0, 0), 6).texts).toEqual(run(CTX, 6).texts);
  });
  it('is off in First Steps and on in Talent Show, in the shipped data', async () => {
    const { default: tuning } = await import('../src/content/tuning.json');
    const ts = (await import('../src/content/scenarios/talent-show.json')).default as { tuningOverrides: { week: Record<string, number> }; startingRoster: { lockedMembers: string[] } };
    expect(tuning.week.hypeDrainRampPerWeek).toBe(0);
    expect(firstSteps.startingRoster.lockedMembers).toEqual([]);
    expect(JSON.stringify((firstSteps as { tuningOverrides?: unknown }).tuningOverrides ?? {})).not.toContain('hypeDrain');
    expect(ts.tuningOverrides.week.hypeDrainRampPerWeek).toBeGreaterThan(0);
    expect(ts.startingRoster.lockedMembers).toEqual(['start-0']);
  });
});

describe('g64: weeks with nobody in the band', () => {
  const level = levelById('level-6');
  const start = () => botGame(2001, 'normal', level);
  const run = (s: GameState, weeks: number) => {
    for (let i = 0; i < weeks && !s.outcome; i++) s = advanceWeek(s, weekContextFor('normal', level)).state;
    return s;
  };

  it('runs ten weeks: only the overheads go out', () => {
    const before = start();
    const s = run(before, 10);
    expect(s.week).toBe(before.week + 10);
    expect(s.outcome).toBeFalsy();
    expect(s.band.members).toEqual([]);
    expect(s.cash).toBe(before.cash - 10 * weekContextFor('normal', level).tuning.overheadsPerWeek);
    // no backstage events or gossip with nobody to be about; the rival can still make noise, and it goes to the inbox
    expect((s.decisions ?? []).filter((d) => !d.kind.startsWith('rivalStunt'))).toEqual([]);
  });

  it('ends in a loss that is not a collapsed band, since there was never one', () => {
    const s = run(start(), level.scenario.turnLimitWeeks + 1);
    expect(s.outcome?.result).toBe('lost');
    expect(['bankrupt', 'timeout']).toContain(s.outcome?.cause);
  });

  it('saves and loads an empty band', async () => {
    const saves = createSaves(memoryBackend());
    const s = run(start(), 2);
    await saves.save('auto', s);
    const back = await saves.load('auto');
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.state.band.members).toEqual([]);
    expect(run(back.state, 1)).toEqual(run(s, 1));
  });
});
