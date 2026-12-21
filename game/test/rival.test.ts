// rival.test.ts -- g35: the rival band. The head-to-head, stunts (seeded, one at a time), the rival's release leaning
// towards the band's, a leaving sibling becoming the rival, and First Steps / Talent Show playing exactly as before.

import { withoutScore } from './helpers/score';
import { describe, it, expect } from 'vitest';
import tuning from '../src/content/tuning.json';
import en from '../src/content/en.json';
import siblings from '../src/content/scenarios/siblings.json';
import siblingsText from '../src/content/scenarios/siblings.en.json';
import { newGame } from '../src/state/store';
import { startingGame } from '../src/screens/Band';
import { advanceWeek } from '../src/sim/advanceWeek';
import { answerDecision, applyDecision, createDecision } from '../src/sim/decisions';
import { CHART_RULES, buildChart, rivalActName, rivalBonus, rivalSingles, rivalUnits, type ChartRules } from '../src/sim/chart';
import { rulesFor } from '../src/sim/difficulty';
import {
  STUNT_KINDS, isRivalStunt, rivalBattle, rivalOf, rivalSetupFor, rivalView, rivalWords, rivalryIndex, rollRivalStunt, swingFor, type RivalRules,
} from '../src/sim/rival';
import { validateDecisionTemplates, validateDecisionText, validateRival, validateScenario } from '../src/content/schema';
import type { BandMember, ChartEntry, GameState, Release } from '../src/state/types';
import { ctxFor } from './helpers/ctx';

const RULES = tuning.rival as unknown as RivalRules;
const ACT = 'rival-11';

const release = (id: string, week: number): Release => ({
  id, recordingIds: [], type: 'single', title: `Single ${id}`, labelId: '', coverAppeal: 50, releaseWeek: week, totalSales: 0,
  weeklySales: 0, peakChartPos: null, currentChartPos: null, hype: 50,
});

const member = (id: string, role: BandMember['role']): BandMember => ({
  id, name: `Member ${id}`, role, primaryStyle: 'rock', skill: 60, starQuality: 50, ego: 40, stamina: 70, mood: 60, weeklyWage: 100, traits: [], favoriteGift: 'spa-day',
});

function game(over: Partial<GameState> = {}, seed = 35): GameState {
  const base = newGame({ seed, scenarioId: 'level-3', bandName: 'The Murphys', style: 'rock', cash: 3000, actionsPerHub: 2 });
  const members = [member('start-0', 'vocals'), member('start-1', 'guitar'), member('start-2', 'drums')];
  return { ...base, week: 6, band: { ...base.band, members, hype: 40 }, releases: [release('r1', 5)], ...over };
}

const entry = (releaseId: string, position: number, status?: ChartEntry['status']): ChartEntry =>
  ({ releaseId, title: releaseId, position, weeklySales: 100, ...(status ? { status } : {}) });

describe('switched on only where a level asks', () => {
  it('First Steps and Talent Show have no rival; Siblings names one', () => {
    expect(rivalSetupFor('first-steps')).toBeNull();
    expect(rivalSetupFor('talent-show-winners')).toBeNull();
    expect(rivalSetupFor('level-3')?.actId).toBe(ACT);
    expect(rulesFor('first-steps', 'normal').chart).toStrictEqual(CHART_RULES);
    expect(rulesFor('talent-show-winners', 'normal').chart.rivalAct).toBeUndefined();
    expect(rulesFor('level-3', 'normal').chart.rivalAct).toMatchObject({ id: ACT, name: 'The Static Lemons', leftName: 'Damp Spring' });
  });
  it('tuning, the level file and the stunt words pass their checks', () => {
    expect(validateRival(tuning.rival)).toEqual([]);
    expect(validateRival({ ...tuning.rival, states: [] })).not.toEqual([]);
    expect(validateScenario(siblings)).toEqual([]);
    expect(validateScenario({ ...siblings, rival: { actId: 'x' } })).not.toEqual([]);
    expect(validateDecisionTemplates(tuning.decisions)).toEqual([]);
    expect(validateDecisionText(en.decisions.kinds, Object.fromEntries(STUNT_KINDS.map((k) => [k, (tuning.decisions as Record<string, unknown>)[k]])))).toEqual([]);
  });
  it('the flagged act is a real chart act and the level has words for it', () => {
    expect(tuning.rivals.some((r) => r.id === ACT)).toBe(true);
    const s = game();
    expect(rivalWords(s, rivalSetupFor('level-3')!)).toMatchObject({ name: 'The Static Lemons', singer: 'Dazz', single: 'Kiss Me in Croydon', fromFeud: false });
    expect(siblingsText.scenarios.siblings.rivalBlurb).toBeTruthy();
  });
  it('a level without a rival is left completely alone', () => {
    const s = game({ scenarioId: 'first-steps' });
    expect(rivalOf(s)).toBeNull();
    expect(rollRivalStunt({ ...s, week: 10 })).toBeNull();
    const b = rivalBattle(s, [entry('r1', 3), entry(`${ACT}-w1`, 5)]);
    expect(b.state).toBe(s);
    expect(b.events).toEqual([]);
    expect(rivalView(s)).toBeNull();
  });
});

describe('head to head', () => {
  it('the higher single wins the week, and the record is counted', () => {
    let s = game();
    const win = rivalBattle(s, [entry('r1', 3), entry(`${ACT}-w2`, 7)]);
    expect(win.state.rival).toMatchObject({ wins: 1, losses: 0, run: 0 });
    expect(win.events).toContainEqual(expect.objectContaining({ type: 'rival', won: true, mine: 3, theirs: 7, wins: 1, losses: 0 }));
    s = win.state;
    const lose = rivalBattle(s, [entry('r1', 9), entry(`${ACT}-w2`, 4)]);
    expect(lose.state.rival).toMatchObject({ wins: 1, losses: 1, run: 1 });
    // their best single counts when they have two out
    const two = rivalBattle(s, [entry('r1', 5), entry(`${ACT}-w2`, 8), entry(`${ACT}-w4`, 2)]);
    expect(two.state.rival).toMatchObject({ wins: 1, losses: 1 });
  });
  it('a week without both singles in the chart is not a battle', () => {
    const s = game();
    expect(rivalBattle(s, [entry('r1', 3)]).state).toBe(s);
    expect(rivalBattle(s, [entry(`${ACT}-w2`, 3)]).events).toEqual([]);
    const b = rivalBattle({ ...s, rival: { actId: ACT, level: 0, wins: 1, losses: 2, run: 2 } }, [entry(`${ACT}-w2`, 3)]);
    expect(b.state.rival).toMatchObject({ wins: 1, losses: 2, run: 0 });   // the run of lost weeks is broken
  });
  it('a win gives hype and mood; the swing grows with the rivalry', () => {
    const calm = rivalBattle(game(), [entry('r1', 3), entry(`${ACT}-w2`, 7)]).state;
    expect(calm.band.hype).toBe(40 + RULES.win.hype);
    expect(calm.band.members.every((m, i) => m.mood === Math.min(100, game().band.members[i].mood + RULES.win.mood))).toBe(true);
    const hot = rivalBattle(game({ rival: { actId: ACT, level: 6, wins: 0, losses: 0, run: 0 } }), [entry('r1', 3), entry(`${ACT}-w2`, 7)]).state;
    expect(hot.band.hype - 40).toBeGreaterThan(calm.band.hype - 40);
    expect(swingFor(6, RULES)).toBeGreaterThan(swingFor(0, RULES));
  });
  it('a run of lost weeks hurts mood; losing once only costs a little hype', () => {
    const start = game();
    const lose = (s: GameState) => rivalBattle(s, [entry('r1', 9), entry(`${ACT}-w2`, 4)]);
    let s = start;
    const moods: number[] = [];
    for (let i = 0; i < RULES.lossRun.weeks; i++) { s = lose(s).state; moods.push(s.band.members[0].mood); }
    expect(moods[0]).toBe(start.band.members[0].mood);
    expect(moods[RULES.lossRun.weeks - 1]).toBe(start.band.members[0].mood - RULES.lossRun.mood);
    expect(s.rival?.run).toBe(RULES.lossRun.weeks);
    expect(s.band.hype).toBe(40 - RULES.lose.hype * RULES.lossRun.weeks);
  });
  it('both putting out a new single in the same week is a clash and raises the rivalry', () => {
    const b = rivalBattle(game(), [entry('r1', 5, 'new'), entry(`${ACT}-w6`, 6, 'new')]);
    expect(b.state.rival?.level).toBe(RULES.clashRivalry);
    expect(b.events).toContainEqual(expect.objectContaining({ type: 'rival', clash: true }));
    expect(rivalBattle(game(), [entry('r1', 5), entry(`${ACT}-w6`, 6, 'new')]).state.rival?.level).toBe(0);
  });
});

describe('stunts', () => {
  const week = (w: number, over: Partial<GameState> = {}) => ({ ...game(over), week: w });
  /** the first week from the start that a stunt arrives, for a seed */
  const firstStunt = (seed: number) => {
    for (let w = RULES.from; w < RULES.from + 40; w++) {
      const out = rollRivalStunt({ ...game({}, seed), week: w });
      if (out) return { w, out };
    }
    throw new Error('no stunt in 40 weeks');
  };

  it('repeat exactly with the same seed, and differ with another', () => {
    const a = firstStunt(35);
    expect(firstStunt(35)).toEqual(a);
    const weeks = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => firstStunt(seed).out.decisions![0].kind + firstStunt(seed).w);
    expect(new Set(weeks).size).toBeGreaterThan(1);
  });
  it('arrive in the inbox for next week as one of the six, with the rival and its singer named', () => {
    const { w, out } = firstStunt(35);
    const d = out.decisions!.find(isRivalStunt)!;
    expect(STUNT_KINDS).toContain(d.kind);
    expect(d.week).toBe(w + 1);
    expect(d.vars).toEqual({ band: 'The Static Lemons', singer: 'Dazz' });
    expect(d.choices).toHaveLength(3);
    expect(out.rival?.lastStunt).toBe(w);
    const words = en.decisions.kinds as unknown as Record<string, { quote: string; quoteBy: string }>;
    for (const k of STUNT_KINDS) { expect(words[k].quote.length).toBeGreaterThan(10); expect(words[k].quoteBy).toContain('{singer}'); }
  });
  it('wait until the first stunt week, keep their distance and never stack up', () => {
    for (let w = 1; w < RULES.from; w++) expect(rollRivalStunt(week(w))).toBeNull();
    const { w, out } = firstStunt(35);
    for (let x = w + 1; x < w + RULES.everyWeeks; x++) expect(rollRivalStunt({ ...out, week: x })).toBeNull();
    // one still waiting for an answer: none more
    const waiting = { ...out, rival: { ...out.rival!, lastStunt: 0 } };
    expect(rollRivalStunt({ ...waiting, week: w + 20 })).toBeNull();
  });
  it('need a release for the same-week stunt and a label for the lunch one', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const out = rollRivalStunt({ ...game({ releases: [], labelDeal: null }, seed), week: RULES.from + 1 });
      const d = out?.decisions?.find(isRivalStunt);
      if (d) seen.add(d.kind);
    }
    expect(seen.has('rivalStunt3')).toBe(false);
    expect(seen.has('rivalStunt5')).toBe(false);
    expect(seen.size).toBeGreaterThan(2);
  });
  it('a hotter rivalry makes bigger buzz swings in the numbers the stunt carries', () => {
    const mild = createDecision({ week: 5 }, { kind: 'rivalStunt2', id: 'x', params: { buzz: 3, bigBuzz: 6, dent: -3 } });
    const hot = createDecision({ week: 5 }, { kind: 'rivalStunt2', id: 'x', params: { buzz: Math.round(3 * swingFor(6, RULES)), bigBuzz: 6, dent: -3 } });
    const hype = (d: typeof mild) => (d.choices.find((c) => c.id === 'hitBack')!.effects[0] as { amount: number }).amount;
    expect(hype(hot)).toBeGreaterThan(hype(mild));
    expect(rivalryIndex(0, RULES)).toBe(0);
    expect(rivalryIndex(RULES.states[3].from, RULES)).toBe(3);
  });
  it('a spat raises the rivalry; kindness cools it; it stays in range', () => {
    const { out } = firstStunt(35);
    const mk = (kind: string) => createDecision({ week: 6 }, { kind, id: `t-${kind}`, params: { buzz: 3, bigBuzz: 6, dent: -3 }, vars: { band: 'X', singer: 'Y' } });
    const feud = applyDecision({ ...out, rival: { ...out.rival!, level: 2 } }, mk('rivalStunt1'), 'publicFeud').state;
    expect(feud.rival?.level).toBe(4);
    const kind = applyDecision({ ...out, rival: { ...out.rival!, level: 2 } }, mk('rivalStunt6'), 'killWithKindness').state;
    expect(kind.rival?.level).toBe(1);
    expect(applyDecision({ ...out, rival: { ...out.rival!, level: 0 } }, mk('rivalStunt6'), 'killWithKindness').state.rival?.level).toBe(0);
    expect(applyDecision({ ...out, rival: { ...out.rival!, level: RULES.maxRivalry } }, mk('rivalStunt1'), 'publicFeud').state.rival?.level).toBe(RULES.maxRivalry);
  });
  it('can be answered like any decision', () => {
    const { out } = firstStunt(35);
    const d = out.decisions!.find(isRivalStunt)!;
    expect(answerDecision(out, { id: d.id, choice: d.defaultChoice }).error).toBeNull();
  });
});

describe("the rival's release leans towards the band's", () => {
  const rules: ChartRules = rulesFor('level-3', 'normal').chart;
  const WEEKS = Array.from({ length: 80 }, (_, i) => i + 1);
  const count = (clash: readonly number[]) => WEEKS.filter((w) => rivalSingles(9, w, rules, clash).some((x) => x.rivalId === ACT && x.releaseWeek === w)).length;

  it('puts a single out more often in the weeks the band does, and no more often otherwise', () => {
    const base = count([]);
    const leaning = count(WEEKS);
    expect(leaning).toBeGreaterThan(base);
    expect(leaning).toBeLessThanOrEqual(WEEKS.length);
    // weeks the band does not release in are drawn as before
    expect(count([1, 2, 3]) - base).toBeLessThanOrEqual(3);
  });
  it('leaves every other act untouched', () => {
    const others = (clash: readonly number[]) => rivalSingles(9, 50, rules, clash).filter((x) => x.rivalId !== ACT).map((x) => x.id);
    expect(others(WEEKS)).toEqual(others([]));
    expect(rivalSingles(9, 50, rules)).toEqual(rivalSingles(9, 50, rules, []));
  });
  it('buildChart reads the band releases', () => {
    const s = game({ releases: [release('r1', 6)] });
    const plain = buildChart({ ...s, releases: [] }, [], rules).filter((e) => e.releaseId.startsWith(ACT));
    expect(plain.length).toBeLessThanOrEqual(rivalSingles(s.seed, 6, rules, [6]).filter((x) => x.rivalId === ACT).length);
  });
  it('has a little more hype at the start, fading to nothing', () => {
    expect(rivalBonus(rules, ACT, 1)).toBeGreaterThan(rivalBonus(rules, ACT, 6));
    expect(rivalBonus(rules, ACT, tuning.rival.act.bonusWeeks)).toBe(0);
    expect(rivalBonus(rules, ACT, 30)).toBe(0);
    expect(rivalBonus(rules, 'rival-01', 1)).toBe(0);
    const single = rivalSingles(9, 4, rules).find((x) => x.rivalId === ACT) ?? { id: `${ACT}-w4`, rivalId: ACT, name: 'x', releaseWeek: 4, lastWeek: 12, quality: 1, curve: 'grower' as const };
    const noBonus = { ...rules, rivalAct: { ...rules.rivalAct!, popularityBonus: 0 } };
    expect(rivalUnits(9, 4, single, rules)).toBeGreaterThan(rivalUnits(9, 4, single, noBonus));
  });
  it('the chart shows the level\'s own name for the act', () => {
    const s = game({ week: 8 });
    const rows = buildChart(s, [], rules);
    const lemons = rows.filter((e) => e.releaseId.startsWith(ACT));
    for (const e of lemons) expect(e.title).toBe('The Static Lemons');
    expect(rivalActName(s, rules)).toBe('The Static Lemons');
  });
});

describe('a sibling who leaves becomes the rival', () => {
  const left = (s: GameState): GameState => ({ ...s, feud: { level: 100, members: ['start-0', 'start-1'], left: { memberId: 'start-0', name: 'Leah Murphy', week: 5 } } });
  it('their new band is the rival, with them as the singer, and the rivalry is at least what the split leaves', () => {
    const s = left(game());
    const words = rivalWords(s, rivalSetupFor('level-3')!);
    expect(words).toMatchObject({ name: 'Damp Spring', singer: 'Leah Murphy', fromFeud: true });
    expect(rivalOf(s)?.level).toBe(RULES.leaverRivalry);
    expect(rivalOf(game())?.level).toBe(0);
    expect(rivalOf({ ...s, rival: { actId: ACT, level: RULES.maxRivalry, wins: 0, losses: 0, run: 0 } })?.level).toBe(RULES.maxRivalry);
  });
  it('the chart row and the stunts use the new band', () => {
    const s = left({ ...game(), week: 9 });
    const rules = rulesFor('level-3', 'normal').chart;
    expect(rivalActName(s, rules)).toBe('Damp Spring');
    for (const e of buildChart(s, [], rules).filter((x) => x.releaseId.startsWith(ACT))) expect(e.title).toBe('Damp Spring');
    for (let w = 9; w < 60; w++) {
      const out = rollRivalStunt({ ...s, week: w, rival: undefined });
      if (out) { expect(out.decisions!.find(isRivalStunt)!.vars).toEqual({ band: 'Damp Spring', singer: 'Leah Murphy' }); return; }
    }
    throw new Error('no stunt');
  });
});

describe('a whole Siblings run', () => {
  const run = () => {
    let s = startingGame(4242, { name: 'X', levelId: 'level-3' });
    for (let w = 0; w < 12 && !s.outcome; w++) s = advanceWeek(s, ctxFor(s)).state;
    return s;
  };
  it('repeats exactly with the same seed, saves cleanly and has had stunts', () => {
    const a = run();
    expect(run()).toEqual(a);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    expect(a.rival?.lastStunt).toBeDefined();
  });
});

const hash = (s: string): number => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) % 4294967296; return h; };

describe('First Steps and Talent Show play as they did before the rival (hashes from before g34)', () => {
  // g42: re-taken once, because the rival chart now follows life curves (the weeks played are unchanged)
  const FINAL: [string, number, number, number][] = [
    ['first-steps', 12345, 24, 788188638], ['first-steps', 777, 24, 3707296568],
    ['talent-show-winners', 12345, 15, 3548982054], ['talent-show-winners', 777, 24, 3335974146],
  ];
  for (const [levelId, seed, weeks, h] of FINAL) {
    it(`${levelId} seed ${seed}`, () => {
      let s = startingGame(seed, { name: 'X', levelId });
      let w = 0;
      while (!s.outcome && w < 30) { s = advanceWeek(s, ctxFor(s)).state; w++; }
      expect('rival' in s).toBe(false);
      expect({ w, hash: hash(JSON.stringify(withoutScore(s))) }).toEqual({ w: weeks, hash: h });
    });
  }
});
