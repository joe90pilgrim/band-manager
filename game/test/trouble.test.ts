// trouble.test.ts -- g53: Christmas Number One's scandals that hurt, and keeping egos busy.

import { describe, it, expect } from 'vitest';
import { advanceWeek } from '../src/sim/advanceWeek';
import { POLICIES, botWeek, envFor, levelById, startingGame as botStart, weekContextFor } from '../tools/bots';
import { startingGame } from '../src/screens/Band';
import { applyAction } from '../src/state/store';
import { createSaves, memoryBackend } from '../src/state/save';
import { applyDecision, answerDecision } from '../src/sim/decisions';
import { rulesFor, rulesForState } from '../src/sim/difficulty';
import { restMember, trainMember } from '../src/sim/band';
import { bookInterview } from '../src/sim/press';
import { validateTuning } from '../src/content/schema';
import tuning from '../src/content/tuning.json';
import {
  SAY_NOTHING, baseRisk, busyWith, doingOf, ignoreCost, isTroubleScandal, keepBusy, keepBusyRefusal, riskOf, riskView, rollTrouble,
  type TroubleRules,
} from '../src/sim/trouble';
import { sendToRehab } from '../src/sim/rehab';
import type { BandMember, Booking, GameState } from '../src/state/types';

const XMAS = 'level-4';
const R: TroubleRules = rulesFor(XMAS, 'normal').trouble!;
const MOOD = rulesFor(XMAS, 'normal').band.mood;

const hash = (s: string): number => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) % 4294967296; return h; };

/** A Christmas game in week 5 (the band as the level starts it), with plenty of cash and actions. */
function xmas(seed = 11, over: Partial<GameState> = {}): GameState {
  const s = startingGame(seed, { levelId: XMAS });
  return { ...s, week: 5, cash: 50000, actionsLeft: { ...s.actionsLeft, band: 5, prFixer: 2 }, ...over };
}
const gig = (week: number): Booking => ({ id: `gig-${week}`, week, kind: 'gig', venueId: 'teatime-telly', price: 10 }) as Booking;
const studio = (week: number): Booking => ({ id: `st-${week}`, week, kind: 'studio', songId: 'x' }) as Booking;
const dane = (s: GameState): BandMember => s.band.members.find((m) => m.id === 'start-0')!;
const member = (s: GameState, id: string): BandMember => s.band.members.find((m) => m.id === id)!;
const ctx = () => weekContextFor('normal', levelById(XMAS));
const scandalsIn = (s: GameState): number => (s.decisions ?? []).filter((d) => isTroubleScandal(d) && d.week === s.week + 1).length;

/** A whole run by a bot, from the game as the bots start it (as the pre-g53 hashes were taken). */
function endState(levelId: string, bot: 'balanced' | 'reckless', seed: number): GameState {
  const level = levelById(levelId);
  const e = envFor(level, 'normal');
  const ctx = weekContextFor('normal', level);
  let s = botStart(seed, 'normal', level);
  while (!s.outcome) { s = botWeek(s, POLICIES[bot], e); s = advanceWeek(s, ctx).state; }
  return s;
}

describe('the rules (g53)', () => {
  it('only Christmas Number One has trouble, and the tuning passes the validator', () => {
    expect(validateTuning(tuning)).toEqual([]);
    expect(rulesFor('first-steps', 'normal').trouble).toBeUndefined();
    expect(rulesFor('talent-show-winners', 'normal').trouble).toBeUndefined();
    expect(rulesFor('level-3', 'normal').trouble).toBeUndefined();
    expect(R.scandals).toHaveLength(8);
    expect(R.tasks).toHaveLength(4);
  });

  it('a member’s own chance goes up with ego and for party animals and the unpredictable', () => {
    const m = (ego: number, traits: string[] = []) => ({ ego, traits });
    expect(baseRisk(m(90), R)).toBeGreaterThan(baseRisk(m(60), R));
    expect(baseRisk(m(80, ['party_animal']), R)).toBeGreaterThan(baseRisk(m(80), R));
    expect(baseRisk(m(80, ['unpredictable']), R)).toBeGreaterThan(baseRisk(m(80), R));
    expect(baseRisk(m(100, ['party_animal', 'unpredictable']), R)).toBeLessThanOrEqual(R.maxChance);
  });
});

describe('the risk table (g53)', () => {
  const full = (s: GameState) => baseRisk(dane(s), R);

  it('nothing booked: the full chance', () => {
    const s = xmas();
    expect(riskOf(s, dane(s), R)).toBe(full(s));
    expect(riskView(s, dane(s), R).doing.kind).toBe('idle');
  });
  it('a rest week is not a task: the full chance', () => {
    const s = restMember(xmas(), { memberId: 'start-0' }, rulesForState(xmas()).band).state;
    expect(riskOf(s, dane(s), R)).toBe(full(s));
    expect(riskView(s, dane(s), R).doing.kind).toBe('rest');
  });
  it('the band played a gig: half', () => {
    const s = xmas(11, { bookings: [gig(5)] });
    expect(riskOf(s, dane(s), R)).toBeCloseTo(full(s) * R.halfFactor, 10);
    expect(riskOf({ ...s, week: 6 }, dane(s), R)).toBe(full(s));   // last week's gig counts for nothing
  });
  it('the band recorded: half', () => {
    const s = xmas(11, { bookings: [studio(5)] });
    expect(riskOf(s, dane(s), R)).toBeCloseTo(full(s) * R.halfFactor, 10);
  });
  it('training: none', () => {
    const s = trainMember(xmas(), { memberId: 'start-0' }, rulesForState(xmas()).band).state;
    expect(busyWith(s, 'start-0')).toBe('train');
    expect(riskOf(s, dane(s), R)).toBe(0);
  });
  it('an interview: none', () => {
    const s = bookInterview(xmas(), { outletId: 'localRadio', memberId: 'start-0' }).state;
    expect(busyWith(s, 'start-0')).toBe('interview');
    expect(riskOf(s, dane(s), R)).toBe(0);
  });
  it('a task: none, even with a gig to play', () => {
    const s = keepBusy(xmas(11, { bookings: [gig(5)] }), { memberId: 'start-0', taskId: 'vegShow' }, R, MOOD).state;
    expect(riskOf(s, dane(s), R)).toBe(0);
    expect(riskView(s, dane(s), R)).toMatchObject({ level: 'busy', blocks: 0 });
  });
  it('busy only lasts the week', () => {
    const s = keepBusy(xmas(), { memberId: 'start-0', taskId: 'vegShow' }, R, MOOD).state;
    expect(busyWith({ ...s, week: 6 }, 'start-0')).toBeNull();
  });
});

describe('the marker (g53)', () => {
  it('is worked out from the same number the roll uses, and moves as soon as something is booked', () => {
    let s = xmas(3, { bookings: [gig(5)] });
    for (const m of s.band.members) {
      const v = riskView(s, m, R);
      expect(v.chance).toBe(riskOf(s, m, R));
      expect(v.level).toBe(v.chance >= R.troubleFrom ? 'trouble' : v.chance >= R.restlessFrom ? 'restless' : 'behaving');
      expect(v.blocks).toBe({ trouble: 3, restless: 2, behaving: 1 }[v.level as 'trouble']);
    }
    const before = riskView(s, dane(s), R).level;
    s = applyAction(s, { type: 'keepBusy', args: { memberId: 'start-0', taskId: 'fete' } });
    expect(before).not.toBe('busy');
    expect(riskView(s, dane(s), R).level).toBe('busy');
  });

  it('never lies: a busy member is never in the paper, and Behaving breaks less often than Trouble', () => {
    let busyHits = 0, behaving = 0, behavingHits = 0, trouble = 0, troubleHits = 0;
    for (let seed = 1; seed <= 300; seed++) {
      let s = xmas(seed);
      s = keepBusy(s, { memberId: 'start-0', taskId: 'vegShow' }, R, MOOD).state;
      const views = new Map(s.band.members.map((m) => [m.id, riskView(s, m, R)]));
      const rolled = rollTrouble(s, { ...R, maxPerWeek: 5 }).scandals;
      for (const [id, v] of views) {
        const hit = rolled.some((d) => d.memberId === id);
        if (v.level === 'busy' && hit) busyHits++;
        if (v.level === 'behaving') { behaving++; if (hit) behavingHits++; }
        if (v.level === 'trouble') { trouble++; if (hit) troubleHits++; }
      }
      // a gig halves everyone: some drop to Behaving
      s = xmas(seed, { bookings: [gig(5)], band: { ...s.band, members: s.band.members.map((m) => ({ ...m, ego: 60 })) } });
      for (const m of s.band.members) {
        const v = riskView(s, m, R);
        const hit = rollTrouble(s, { ...R, maxPerWeek: 5 }).scandals.some((d) => d.memberId === m.id);
        if (v.level === 'behaving') { behaving++; if (hit) behavingHits++; }
      }
    }
    expect(busyHits).toBe(0);
    expect(behaving).toBeGreaterThan(100);
    expect(behavingHits / behaving).toBeLessThan(troubleHits / trouble);
  });
});

describe('how many (g53)', () => {
  it('at most two a week, however bad things are', () => {
    let two = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const s = xmas(seed);
      const wild = { ...s, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, ego: 100, traits: ['party_animal', 'unpredictable'] })) } };
      const n = rollTrouble(wild, R).scandals.length;
      expect(n).toBeLessThanOrEqual(R.maxPerWeek);
      if (n === 2) two++;
    }
    expect(two).toBeGreaterThan(100);
  });

  it('an untouched band gets at least one in about nine weeks out of ten', () => {
    let weeks = 0, hit = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (let week = 1; week <= 20; week++) {
        const s = xmas(seed, { week });
        weeks++;
        if (rollTrouble(s, R).scandals.length > 0) hit++;
      }
    }
    expect(hit / weeks).toBeGreaterThan(0.82);
    expect(hit / weeks).toBeLessThan(0.97);
  });

  it('a week with nobody in the paper is a clean week; one with a scandal isn’t', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = xmas(seed);
      const r = rollTrouble(s, R);
      expect(r.state.trouble!.cleanWeeks).toBe(r.scandals.length === 0 ? 1 : 0);
      expect(scandalsIn(r.state)).toBe(r.scandals.length);
    }
    // everybody busy: clean for certain
    let s = xmas(5);
    for (const m of s.band.members) s = keepBusy({ ...s, actionsLeft: { ...s.actionsLeft, band: 5 } }, { memberId: m.id, taskId: 'vegShow' }, R, MOOD).state;
    expect(rollTrouble(s, R)).toMatchObject({ scandals: [], state: { trouble: { cleanWeeks: 1 } } });
  });

  it('each scandal is about the member who broke it, arrives next week and is answered that week', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = rollTrouble(xmas(seed), R);
      const kinds = r.scandals.map((d) => d.kind);
      expect(new Set(kinds).size).toBe(kinds.length);
      for (const d of r.scandals) {
        expect(d).toMatchObject({ week: 6, answerBy: 6, defaultChoice: SAY_NOTHING });
        const m = r.state.band.members.find((x) => x.id === d.memberId)!;
        expect(d.vars?.name).toBe(m.name);
      }
    }
  });
});

describe('tasks (g53)', () => {
  it('each task: one Band action, its price, and its hype and mood, straight away', () => {
    for (const t of R.tasks) {
      const s = xmas();
      const r = keepBusy(s, { memberId: 'start-0', taskId: t.id }, R, MOOD);
      expect(r.error).toBeNull();
      expect(r.state.cash).toBe(s.cash - t.cost);
      expect(r.state.actionsLeft.band).toBe(s.actionsLeft.band - R.taskActions);
      expect(r.state.band.hype).toBe(Math.min(100, Math.max(0, s.band.hype + t.hype)));
      expect(dane(r.state).mood).toBe(Math.min(MOOD.max, Math.max(MOOD.min, dane(s).mood + t.mood)));
      expect(busyWith(r.state, 'start-0')).toBe(t.id);
    }
  });
  it('there is a real choice: one is free, and none is free of a side effect', () => {
    expect(R.tasks.some((t) => t.cost === 0)).toBe(true);
    for (const t of R.tasks) expect(t.cost > 0 || t.mood < 0).toBe(true);
  });
  it('one a week each; refused without actions, cash, on a rest week, or on another level', () => {
    const s = xmas();
    const once = keepBusy(s, { memberId: 'start-0', taskId: 'fete' }, R, MOOD).state;
    expect(keepBusyRefusal(once, { memberId: 'start-0', taskId: 'vegShow' }, R)).toBe('busy');
    expect(keepBusyRefusal({ ...s, actionsLeft: { ...s.actionsLeft, band: 0 } }, { memberId: 'start-0', taskId: 'vegShow' }, R)).toBe('noActions');
    expect(keepBusyRefusal({ ...s, cash: 100 }, { memberId: 'start-0', taskId: 'retreat' }, R)).toBe('noCash');
    expect(keepBusyRefusal({ ...s, cash: 0 }, { memberId: 'start-0', taskId: 'vegShow' }, R)).toBeNull();
    const rested = restMember(s, { memberId: 'start-0' }, rulesForState(s).band).state;
    expect(keepBusyRefusal(rested, { memberId: 'start-0', taskId: 'vegShow' }, R)).toBe('resting');
    expect(keepBusyRefusal(s, { memberId: 'nobody', taskId: 'vegShow' }, R)).toBe('noMember');
    expect(keepBusyRefusal(s, { memberId: 'start-0', taskId: 'nothing' }, R)).toBe('noTask');
    const other = startingGame(11, { levelId: 'level-3' });
    expect(keepBusyRefusal(other, { memberId: other.band.members[0].id, taskId: 'vegShow' }, R)).toBe('notTrouble');
    expect(applyAction(other, { type: 'keepBusy', args: { memberId: other.band.members[0].id, taskId: 'vegShow' } })).toBe(other);
  });
  it('training and interviews on other levels write nothing new to the save', () => {
    const other = { ...startingGame(11, { levelId: 'talent-show-winners' }), cash: 9000 };
    const id = other.band.members[0].id;
    expect(trainMember(other, { memberId: id }, rulesForState(other).band).state.trouble).toBeUndefined();
    expect(bookInterview({ ...other, actionsLeft: { ...other.actionsLeft, prFixer: 1 } }, { outletId: 'localRadio', memberId: id }).state.trouble).toBeUndefined();
  });
});

describe('the scandal choices (g53)', () => {
  const first = (seed: number): { s: GameState; d: NonNullable<GameState['decisions']>[number] } => {
    for (let k = seed; k < seed + 50; k++) {
      const r = rollTrouble(xmas(k), R);
      if (r.scandals.length > 0) return { s: { ...r.state, week: 6, band: { ...r.state.band, hype: 60 } }, d: r.scandals[0] };
    }
    throw new Error('no scandal');
  };

  it('say nothing (the default): hype down 8', () => {
    const { s, d } = first(1);
    expect(applyDecision(s, d, SAY_NOTHING).state.band.hype).toBe(60 + R.choices.sayNothing.hype);
    expect(ignoreCost([d])).toBe(R.choices.sayNothing.hype);
  });
  it('apologise: a smaller dent, and their mood drops', () => {
    const { s, d } = first(1);
    const after = applyDecision(s, d, 'apologise').state;
    const who = (x: GameState) => x.band.members.find((m) => m.id === d.memberId)!;
    expect(after.band.hype).toBe(60 + R.choices.apologise.hype);
    expect(who(after).mood).toBe(Math.max(MOOD.min, who(s).mood + R.choices.apologise.mood));
  });
  it('pay to bury it: costs a lot, and sometimes it comes out anyway', () => {
    let leaked = 0, kept = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { s, d } = first(seed * 7);
      const after = applyDecision(s, d, 'bury').state;
      expect(after.cash).toBe(s.cash + R.choices.bury.cash);
      if (after.band.hype === 60 + R.choices.bury.leakHype) leaked++;
      else { expect(after.band.hype).toBe(60); kept++; }
    }
    expect(leaked).toBeGreaterThan(0);
    expect(kept).toBeGreaterThan(leaked);
  });
  it('no choice raises hype', () => {
    const { s, d } = first(1);
    for (const c of d.choices) {
      for (let k = 0; k < 10; k++) expect(applyDecision({ ...s, seed: s.seed + k }, d, c.id).state.band.hype).toBeLessThanOrEqual(60);
    }
  });
  it('unanswered by the end of the week, it is said nothing; an answer can be changed until then', () => {
    const { s, d } = first(3);
    const answered = answerDecision(s, { id: d.id, choice: 'apologise' });
    expect(answered.error).toBeNull();
    expect(answerDecision(answered.state, { id: d.id, choice: 'bury' }).error).toBeNull();
  });
});

describe('a whole run (g53)', () => {
  it('the same seed gives the same run', () => {
    const a = endState(XMAS, 'balanced', 77);
    const b = endState(XMAS, 'balanced', 77);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.trouble).toBeDefined();
    expect(a.score?.breakdown.cleanWeeks).toBe(a.trouble!.cleanWeeks);
  });

  it('the bots keep egos busy on this level', () => {
    const level = levelById(XMAS);
    const e = envFor(level, 'normal');
    let s = startingGame(9, { levelId: XMAS });
    s = botWeek(s, POLICIES.balanced, e);
    expect(Object.keys(s.trouble?.busy?.by ?? {}).length).toBeGreaterThan(0);
  });

  // Hashes taken from the code as it stood before g53 (same seeds, same bots).
  it('First Steps, Talent Show and Siblings end exactly as before, with the same scores', () => {
    const out: Record<string, [number, number | undefined]> = {};
    for (const id of ['first-steps', 'talent-show-winners', 'level-3']) for (const bot of ['balanced', 'reckless'] as const) {
      const s = endState(id, bot, 4242);
      expect(s.trouble, id).toBeUndefined();
      out[`${id} ${bot}`] = [hash(JSON.stringify(s)), s.score?.total];
    }
    expect(out).toEqual({
      'first-steps balanced': [3351381235, 280],
      'first-steps reckless': [3721898883, 2017],
      'talent-show-winners balanced': [544216675, 425],
      'talent-show-winners reckless': [157314239, 1700],
      'level-3 balanced': [2829832072, 1830],
      'level-3 reckless': [4252648894, 1930],
    });
  });

  it('an old save from g52 (no trouble yet) loads and plays on', async () => {
    const level = levelById(XMAS);
    const e = envFor(level, 'normal');
    const ctx = weekContextFor('normal', level);
    let s = startingGame(21, { levelId: XMAS });
    for (let w = 0; w < 6; w++) { s = botWeek(s, POLICIES.balanced, e); s = advanceWeek(s, ctx).state; }
    const { trouble: _new, ...old } = s;
    const saves = createSaves(memoryBackend());
    await saves.save('slot1', old as GameState);
    const loaded = await saves.load('slot1');
    expect(loaded.ok).toBe(true);
    let t = (loaded as { state: GameState }).state;
    expect(t.trouble).toBeUndefined();
    while (!t.outcome) { t = botWeek(t, POLICIES.balanced, e); t = advanceWeek(t, ctx).state; }
    expect(t.outcome.week).toBe(20);
    expect(t.trouble!.cleanWeeks).toBeGreaterThanOrEqual(0);
  });
});

describe('rehab and the marker (g54)', () => {
  const RR = rulesFor(XMAS, 'normal').rehab!;
  it('someone in a bed is Away: no risk, no roll, and the marker says so', () => {
    const s = sendToRehab(xmas(), { memberId: 'start-0' }, RR).state;
    expect(doingOf(s, dane(s))).toEqual({ kind: 'away' });
    expect(riskOf(s, dane(s), R)).toBe(0);
    expect(riskView(s, dane(s), R)).toMatchObject({ level: 'away', blocks: 0, freshUntil: null });
    expect(riskView(s, member(s, 'start-1'), R).level).not.toBe('away');
  });
  it('someone fresh out has a quarter of the chance, the same for a gig or nothing booked, and busy still beats it', () => {
    const out = advanceWeek(advanceWeek(sendToRehab(xmas(), { memberId: 'start-0' }, RR).state, ctx()).state, ctx()).state;   // back in week 7
    const full = baseRisk(dane(out), R);
    expect(riskOf(out, dane(out), R)).toBeCloseTo(full * 0.25, 10);
    expect(riskOf({ ...out, bookings: [gig(7)] }, dane(out), R)).toBeCloseTo(full * 0.25 * R.halfFactor, 10);
    const busy = keepBusy(out, { memberId: 'start-0', taskId: 'vegShow' }, R, MOOD).state;
    expect(riskOf(busy, dane(busy), R)).toBe(0);
    expect(riskView(busy, dane(busy), R)).toMatchObject({ level: 'busy', freshUntil: 13 });
  });
});
