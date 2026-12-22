// rehab.test.ts -- g54: Christmas Number One's clinic: two beds, a fee, a stay, and the risk climbing back afterwards.

import { describe, it, expect } from 'vitest';
import { advanceWeek } from '../src/sim/advanceWeek';
import { POLICIES, botWeek, envFor, levelById, startingGame as botStart, weekContextFor } from '../tools/bots';
import { startingGame } from '../src/screens/Band';
import { applyAction } from '../src/state/store';
import { createSaves, memoryBackend } from '../src/state/save';
import { rulesFor, rulesForLevel } from '../src/sim/difficulty';
import { trainMember } from '../src/sim/band';
import { bookInterview, interviewRefusal } from '../src/sim/press';
import { validateRehab, validateTuning } from '../src/content/schema';
import tuning from '../src/content/tuning.json';
import { pendingIntros, unlockInfo } from '../src/components/UnlockCard';
import { newTagsFor } from '../src/screens/LevelSelect';
import { lineupSummary } from '../src/screens/Band';
import {
  backWeekIf, bedsFree, freshFactorOf, freshUntil, isAway, nextBedWeek, occupied, overallRefusal, sendRefusal, sendToRehab, stayWeeks,
  type RehabRules,
} from '../src/sim/rehab';
import { baseRisk, isTroubleScandal, keepBusy, riskOf, riskView, rollTrouble, type TroubleRules } from '../src/sim/trouble';
import type { BandMember, GameState } from '../src/state/types';

const XMAS = 'level-4';
const LEVEL = levelById(XMAS);
const RULES = rulesFor(XMAS, 'normal');
const RR: RehabRules = RULES.rehab!;
const TR: TroubleRules = RULES.trouble!;
const CTX = weekContextFor('normal', LEVEL);
const ENV = envFor(LEVEL, 'normal');

/** A Christmas game in week 5 (the band as the level starts it), with plenty of cash and actions. */
function xmas(seed = 11, over: Partial<GameState> = {}): GameState {
  const s = startingGame(seed, { levelId: XMAS });
  return { ...s, week: 5, cash: 50000, actionsLeft: { ...s.actionsLeft, band: 5, prFixer: 2 }, ...over };
}
const member = (s: GameState, id: string): BandMember => s.band.members.find((m) => m.id === id)!;
const dane = (s: GameState): BandMember => member(s, 'start-0');
const send = (s: GameState, id: string): GameState => {
  const r = sendToRehab(s, { memberId: id }, RR);
  expect(r.error, `sending ${id}`).toBeNull();
  return r.state;
};
/** One whole week, resolved. */
const next = (s: GameState): GameState => advanceWeek(s, CTX).state;

describe('the rules (g54)', () => {
  it('only Christmas Number One has rehab, and the tuning passes the validator', () => {
    expect(validateTuning(tuning)).toEqual([]);
    expect(validateRehab(tuning.rehab)).toEqual([]);
    expect(validateRehab({ ...tuning.rehab, freshFactor: 2 })).not.toEqual([]);
    for (const id of ['first-steps', 'talent-show-winners', 'level-3']) expect(rulesFor(id, 'normal').rehab, id).toBeUndefined();
    // g55: the shared numbers, with the level's own overrides (its fee) on top
    const own = (LEVEL.scenario.tuningOverrides as { rehab: Partial<RehabRules> }).rehab;
    expect(RR).toMatchObject({ ...tuning.rehab, ...own });
    expect(RR).toMatchObject({ beds: 2, actions: 1, weeks: 2, extraWeeks: 1, freshFactor: 0.25, freshWeeks: 6 });
  });

  it('a level can change the numbers in its tuningOverrides', () => {
    // rulesForLevel caches by id, so a made-up id gets its own rules
    const own = { ...LEVEL.scenario, id: 'rehab-test', tuningOverrides: { ...(LEVEL.scenario.tuningOverrides as object), rehab: { on: true, fee: 900, beds: 3 } } };
    expect(rulesForLevel(own as never, LEVEL.text, 'normal').rehab).toMatchObject({ fee: 900, beds: 3, weeks: 2 });
  });

  it('the level shows a "Something new" card and a "New" tag for rehab', () => {
    expect(unlockInfo('rehab')?.name).toBe('Rehab');
    expect(pendingIntros(LEVEL.scenario.unlockedSystems, ['hiring', 'studio', 'label', 'localGigs', 'chart', 'prFixer', 'scandals', 'interviews', 'merch', 'events', 'rival'])).toEqual(['rehab']);
    expect(newTagsFor(XMAS)).toEqual(['Rehab']);
  });
});

describe('sending someone (g54)', () => {
  it('costs the fee and a Band action up front, and puts them in a bed for this week and next', () => {
    const s = xmas();
    const r = sendToRehab(s, { memberId: 'start-0' }, RR);
    expect(r.error).toBeNull();
    expect(r.state.cash).toBe(s.cash - RR.fee);
    expect(r.state.actionsLeft.band).toBe(s.actionsLeft.band - 1);
    expect(dane(r.state).resting).toBe(true);
    expect(r.state.rehab!.stays).toEqual([{ memberId: 'start-0', fromWeek: 5, untilWeek: 6 }]);
    expect(r.back).toBe(7);   // away in weeks 5 and 6, back in week 7
    expect(isAway(r.state, 'start-0')).toBe(true);
    expect(bedsFree(r.state, RR)).toBe(1);
  });

  it('works as a store action, and leaves the input alone', () => {
    const s = xmas();
    const before = JSON.stringify(s);
    const after = applyAction(s, { type: 'sendToRehab', args: { memberId: 'start-0' } });
    expect(JSON.stringify(s)).toBe(before);
    expect(after.rehab!.stays).toHaveLength(1);
    expect(applyAction(after, { type: 'sendToRehab', args: { memberId: 'start-0' } })).toBe(after);   // already away: nothing changes
  });

  it('two beds: with both taken the third has to wait, and the screen can say which week', () => {
    let s = xmas();
    s = send(s, 'start-0');
    s = send(s, 'start-1');
    expect(bedsFree(s, RR)).toBe(0);
    expect(sendRefusal(s, { memberId: 'start-2' }, RR)).toBe('bedsFull');
    expect(overallRefusal(s, RR)).toBe('bedsFull');
    expect(sendToRehab(s, { memberId: 'start-2' }, RR).state).toBe(s);
    expect(nextBedWeek(s, RR)).toBe(7);
    expect(occupied(s).map((x) => x.memberId)).toEqual(['start-0', 'start-1']);
    // one week later the first has gone home, so a bed is free
    const later = { ...next(s) };
    expect(bedsFree(later, RR)).toBe(0);   // both are still in their second week
    expect(bedsFree(next(later), RR)).toBe(2);
  });

  it('not enough cash, or no Band actions', () => {
    expect(sendRefusal(xmas(11, { cash: RR.fee - 1 }), { memberId: 'start-0' }, RR)).toBe('noCash');
    expect(sendRefusal(xmas(11, { cash: RR.fee }), { memberId: 'start-0' }, RR)).toBeNull();
    const none = xmas(11);
    expect(sendRefusal({ ...none, actionsLeft: { ...none.actionsLeft, band: 0 } }, { memberId: 'start-0' }, RR)).toBe('noActions');
    const poor = xmas(11, { cash: 100 });
    expect(sendToRehab(poor, { memberId: 'start-0' }, RR).state).toBe(poor);
  });

  it('someone who is busy this week can\'t go: training, an interview or a task', () => {
    const trained = trainMember(xmas(), { memberId: 'start-0' }, RULES.band).state;
    expect(sendRefusal(trained, { memberId: 'start-0' }, RR)).toBe('busy');
    const interviewed = bookInterview(xmas(), { outletId: 'localRadio', memberId: 'start-1' }).state;
    expect(sendRefusal(interviewed, { memberId: 'start-1' }, RR)).toBe('busy');
    const tasked = keepBusy(xmas(), { memberId: 'start-2', taskId: 'vegShow' }, TR, RULES.band.mood).state;
    expect(sendRefusal(tasked, { memberId: 'start-2' }, RR)).toBe('busy');
    expect(sendToRehab(tasked, { memberId: 'start-2' }, RR).state).toBe(tasked);
    // the others in the same week are fine, and next week the busy ones are free again
    expect(sendRefusal(tasked, { memberId: 'start-0' }, RR)).toBeNull();
    expect(sendRefusal({ ...tasked, week: 6 }, { memberId: 'start-2' }, RR)).toBeNull();
  });

  it('someone already away, or on a rest week, or not in the band, can\'t be sent', () => {
    const s = send(xmas(), 'start-0');
    expect(sendRefusal(s, { memberId: 'start-0' }, RR)).toBe('away');
    expect(sendRefusal(s, { memberId: 'nobody' }, RR)).toBe('noMember');
    const rested = { ...xmas(), band: { ...xmas().band, members: xmas().band.members.map((m) => (m.id === 'start-3' ? { ...m, resting: true } : m)) } };
    expect(sendRefusal(rested, { memberId: 'start-3' }, RR)).toBe('resting');
  });

  it('and they can\'t be trained, given a task or interviewed while away', () => {
    const s = send(xmas(), 'start-0');
    expect(trainMember(s, { memberId: 'start-0' }, RULES.band).error).toBe('resting');
    expect(keepBusy(s, { memberId: 'start-0', taskId: 'vegShow' }, TR, RULES.band.mood).error).toBe('resting');
    expect(interviewRefusal(s, { outletId: 'localRadio', memberId: 'start-0' })).toBe('memberAway');
    expect(bookInterview(s, { outletId: 'localRadio', memberId: 'start-0' }).state).toBe(s);
  });
});

describe('away, then back (g54)', () => {
  it('is away for the right weeks, with no rest-week mood and a better stamina, and comes back a little lower', () => {
    let s = xmas(11, { band: { ...xmas().band, members: xmas().band.members.map((m) => (m.id === 'start-0' ? { ...m, stamina: 40, mood: 70 } : m)) } });
    s = send(s, 'start-0');
    const moodBefore = dane(s).mood;
    // end of week 5: still away in week 6
    const w6 = advanceWeek(s, CTX);
    expect(w6.state.week).toBe(6);
    expect(isAway(w6.state, 'start-0')).toBe(true);
    expect(dane(w6.state).resting).toBe(true);
    expect(dane(w6.state).stamina).toBeGreaterThan(40);
    const reasons5 = w6.summary.events.filter((e) => e.type === 'moodChange' && e.memberId === 'start-0').map((e) => (e as { reasonKey: string }).reasonKey);
    expect(reasons5).not.toContain('band.moodReason.rest');
    expect(reasons5).not.toContain('band.moodReason.rehabBack');
    // end of week 6: back in week 7, and not resting any more
    const w7 = advanceWeek(w6.state, CTX);
    expect(w7.state.week).toBe(7);
    expect(isAway(w7.state, 'start-0')).toBe(false);
    expect(dane(w7.state).resting).toBeUndefined();
    expect(w7.state.rehab!.stays).toEqual([]);
    expect(dane(w7.state).stamina).toBeGreaterThan(dane(w6.state).stamina);
    const back = w7.summary.events.filter((e) => e.type === 'moodChange' && e.memberId === 'start-0');
    expect(back.map((e) => (e as { reasonKey: string }).reasonKey)).toContain('band.moodReason.rehabBack');
    expect(dane(w7.state).mood).toBeLessThan(moodBefore);
    // and the summary says so, in Dane's own words
    const out = w7.summary.events.find((e) => e.type === 'gossip' && e.memberId === 'start-0') as { textKey: string };
    expect(out.textKey).toBe('rehab.out.start-0');
  });

  it('wages are still due while they are away', () => {
    const s = send(xmas(), 'start-0');
    const w = advanceWeek(s, CTX);
    const wage = w.summary.events.find((e) => e.type === 'wage') as { total?: number; paid?: number } | undefined;
    const all = s.band.members.reduce((sum, m) => sum + m.weeklyWage, 0);
    expect(wage).toBeDefined();
    expect(JSON.stringify(wage)).toContain(String(all));
  });

  it('a second stay for the same member is a week longer', () => {
    let s = send(xmas(), 'start-0');
    s = next(next(s));   // week 7
    expect(sendRefusal(s, { memberId: 'start-0' }, RR)).toBeNull();
    expect(stayWeeks(s, 'start-0', RR)).toBe(3);
    expect(backWeekIf(s, 'start-0', RR)).toBe(10);
    const again = send({ ...s, cash: 50000, actionsLeft: { ...s.actionsLeft, band: 5 } }, 'start-0');
    expect(again.rehab!.stays).toEqual([{ memberId: 'start-0', fromWeek: 7, untilWeek: 9 }]);
    expect(again.rehab!.been['start-0']).toBe(2);
    expect(again.rehab!.fresh['start-0']).toBeUndefined();   // no longer fresh out
    // and they really are away for three weeks
    let t = again;
    const away: boolean[] = [];
    for (let i = 0; i < 4; i++) { away.push(isAway(t, 'start-0')); t = next(t); }
    expect(away).toEqual([true, true, true, false]);
    // someone else's first stay is still two weeks
    expect(stayWeeks(s, 'start-1', RR)).toBe(2);
  });

  it('no scandals while away: not for a member with the biggest ego, week after week', () => {
    const loud = (s: GameState): GameState => ({ ...s, band: { ...s.band, members: s.band.members.map((m) => (m.id === 'start-0' ? { ...m, ego: 100, traits: ['party_animal', 'unpredictable'] } : m)) } });
    let away = 0, free = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const s = loud(xmas(seed));
      const sent = send(s, 'start-0');
      expect(riskOf(sent, dane(sent), TR)).toBe(0);
      expect(riskView(sent, dane(sent), TR)).toMatchObject({ level: 'away', blocks: 0 });
      away += rollTrouble(sent, TR).scandals.filter((d) => d.memberId === 'start-0').length;
      free += rollTrouble(s, TR).scandals.filter((d) => d.memberId === 'start-0').length;
      // the second week away too
      const w6 = { ...sent, week: 6 };
      expect(riskOf(w6, dane(w6), TR)).toBe(0);
    }
    expect(away).toBe(0);
    expect(free).toBeGreaterThan(10);
  });

  it('fresh out: risk starts at a quarter and climbs back to normal, week by week, over six weeks', () => {
    const s7 = next(next(send(xmas(), 'start-0')));   // back in week 7
    const full = baseRisk(dane(s7), TR);
    expect(s7.rehab!.fresh['start-0']).toEqual({ week: 7, start: 0.25, weeks: 6 });
    const at = (week: number): number => riskOf({ ...s7, week, bookings: [] }, dane(s7), TR);
    const line = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => at(7 + k));
    expect(line[0]).toBeCloseTo(full * 0.25, 10);
    for (let k = 1; k <= 6; k++) expect(line[k]).toBeGreaterThan(line[k - 1]);
    expect(line[6]).toBeCloseTo(full, 10);
    expect(line[7]).toBeCloseTo(full, 10);
    // the marker says so: the blocks for the lowered risk (by the level's own thresholds), a tape, and the week it is back to normal
    const blocksFor = (chance: number): number => (chance >= TR.troubleFrom ? 3 : chance >= TR.restlessFrom ? 2 : 1);
    expect(riskView({ ...s7, bookings: [] }, dane(s7), TR)).toMatchObject({ blocks: blocksFor(line[0]), chance: line[0], freshUntil: 13 });
    expect(riskView({ ...s7, week: 13, bookings: [] }, dane(s7), TR).freshUntil).toBeNull();
    expect(freshFactorOf({ ...s7, week: 7 }, 'start-0')).toBe(0.25);
    expect(freshFactorOf({ ...s7, week: 10 }, 'start-0')).toBeCloseTo(0.625, 10);
    expect(freshUntil({ ...s7, week: 12 }, 'start-0')).toBe(13);
    expect(freshFactorOf(s7, 'start-1')).toBe(1);   // someone who has never been
  });

  it('the climb back uses the numbers saved when they came out, not today\'s tuning', () => {
    const s7 = next(next(send(xmas(), 'start-0')));
    const changed = { ...s7, rehab: { ...s7.rehab!, fresh: { 'start-0': { week: 7, start: 0.5, weeks: 2 } } } };
    expect(freshFactorOf({ ...changed, week: 8 }, 'start-0')).toBe(0.75);
    expect(freshFactorOf({ ...changed, week: 9 }, 'start-0')).toBe(1);
  });

  it('the lineup summary puts someone away first', () => {
    const s = send(xmas(), 'start-0');
    const views = s.band.members.map((m) => riskView(s, m, TR));
    expect(lineupSummary(views)).toBe('1 away');
    const both = send(s, 'start-1');
    expect(lineupSummary(both.band.members.map((m) => riskView(both, m, TR)))).toBe('2 away');
  });
});

/** The first week a bot has something of this kind booked, found by letting it play (null if it never does). */
function weekWith(seed: number, has: (s: GameState) => boolean): GameState | null {
  let s = botStart(seed, 'normal', LEVEL);
  for (let w = 0; w < 16 && !s.outcome; w++) {
    s = botWeek(s, POLICIES.balanced, ENV);
    if (has(s)) return s;
    s = next(s);
  }
  return null;
}
const hasGig = (s: GameState): boolean => s.bookings.some((b) => b.week === s.week && b.kind === 'gig' && !b.result);
const hasSession = (s: GameState): boolean => s.bookings.some((b) => b.week === s.week && b.kind === 'studio' && (b.takes?.length ?? 0) > 0);
const moodReasons = (events: readonly { type: string }[], id: string): string[] =>
  events.filter((e) => e.type === 'moodChange' && (e as unknown as { memberId: string }).memberId === id).map((e) => (e as unknown as { reasonKey: string }).reasonKey);

describe('a gig and a session with someone missing (g54)', () => {
  it('the gig goes ahead without them, and they get none of its mood', () => {
    let tried = 0;
    for (let seed = 1; seed <= 8 && tried < 3; seed++) {
      const s = weekWith(seed, hasGig);
      if (!s) continue;
      const ready = { ...s, cash: s.cash + 5000, actionsLeft: { ...s.actionsLeft, band: 5 } };
      const who = ready.band.members.find((m) => sendRefusal(ready, { memberId: m.id }, RR) === null)!.id;
      const withBed = send(ready, who);
      const out = advanceWeek(withBed, CTX);
      const review = out.summary.events.find((e) => e.type === 'gigReview') as { review: { standoutMemberId: string } } | undefined;
      expect(review, `seed ${seed}: the gig was played`).toBeDefined();
      expect(review!.review.standoutMemberId).not.toBe(who);
      const reasons = moodReasons(out.summary.events, who);
      expect(reasons).not.toContain('band.moodReason.goodReview');
      expect(reasons).not.toContain('band.moodReason.badReview');
      // on an ordinary week the same member does get the gig's mood
      expect(moodReasons(advanceWeek(ready, CTX).summary.events, who), `seed ${seed}: it reaches them normally`).toContain('band.moodReason.goodReview');
      tried++;
    }
    expect(tried).toBeGreaterThan(0);
  });

  it('a studio session goes ahead without them, and they get none of its mood', () => {
    let tried = 0;
    for (let seed = 1; seed <= 8 && tried < 3; seed++) {
      const s = weekWith(seed, hasSession);
      if (!s) continue;
      const ready = { ...s, cash: s.cash + 5000, actionsLeft: { ...s.actionsLeft, band: 5 } };
      const who = ready.band.members.find((m) => sendRefusal(ready, { memberId: m.id }, RR) === null)!.id;
      const normal = advanceWeek(s, CTX);
      const withBed = advanceWeek(send(ready, who), CTX);
      // the session's mood only reaches people who were there (and it does reach them on an ordinary week)
      const studioMood = (reasons: string[]): string[] => reasons.filter((r) => r.startsWith('band.moodReason.studio'));
      expect(studioMood(moodReasons(normal.summary.events, who)).length, `seed ${seed}: it reaches them normally`).toBeGreaterThan(0);
      expect(studioMood(moodReasons(withBed.summary.events, who))).toEqual([]);
      const others = withBed.summary.events.filter((e) => e.type === 'moodChange' && e.memberId !== who && e.reasonKey.startsWith('band.moodReason.studio'));
      expect(others.length, `seed ${seed}: the rest of the band still recorded`).toBeGreaterThan(0);
      tried++;
    }
    expect(tried).toBeGreaterThan(0);
  });
});

describe('saving and loading mid-stay (g54)', () => {
  it('a save keeps who is in a bed, and the game carries on the same either way', async () => {
    const s = send(xmas(21), 'start-0');
    const saves = createSaves(memoryBackend());
    await saves.save('slot1', s);
    const loaded = await saves.load('slot1');
    expect(loaded.ok).toBe(true);
    const t = (loaded as { state: GameState }).state;
    expect(t.rehab).toEqual(s.rehab);
    expect(isAway(t, 'start-0')).toBe(true);
    expect(JSON.stringify(next(t))).toBe(JSON.stringify(next(s)));
    // and a save from after they came out keeps how the effect is wearing off
    const out = next(next(s));
    await saves.save('slot2', out);
    const again = (await saves.load('slot2')) as { state: GameState };
    expect(again.state.rehab).toEqual(out.rehab);
    expect(freshFactorOf(again.state, 'start-0')).toBe(0.25);
  });

  it('an old save with no rehab loads and plays on', () => {
    const { rehab: _r, ...old } = xmas(3);
    expect(old).not.toHaveProperty('rehab');
    const s = next(old as GameState);
    expect(s.rehab).toBeUndefined();   // nothing is written until someone is sent
  });
});

describe('a whole run (g54)', () => {
  /** Every week, send whoever can go, as fast as the beds allow, and do nothing else: no gigs, no tasks, no songs.
   *  g55: the fee is now big enough that the level's cash runs out after a couple of stays, so the run is topped up
   *  each week to pay for every bed with the level's starting cash left over for wages: the beds, not the money, are
   *  the limit, and scandals still come. */
  function onlyRehab(seed: number): { scandalsLate: number; sent: number; s: GameState } {
    let s = startingGame(seed, { levelId: XMAS });
    const topUp = RR.fee * RR.beds + s.cash;
    let sent = 0;
    let late = 0;
    while (!s.outcome) {
      s = { ...s, cash: Math.max(s.cash, topUp) };
      for (const m of s.band.members) {
        const r = sendToRehab(s, { memberId: m.id }, RR);
        if (!r.error) { s = r.state; sent++; }
      }
      s = next(s);
      // the scandals that broke at the end of that week are in the new week's inbox
      if (s.week >= 10) late += (s.decisions ?? []).filter((d) => isTroubleScandal(d) && d.week === s.week).length;
    }
    return { scandalsLate: late, sent, s };
  }

  it('sending everyone as fast as the beds allow, and nothing else, still leaves scandals later in the level', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = onlyRehab(seed);
      expect(r.sent, `seed ${seed}: it did send people`).toBeGreaterThan(4);
      expect(r.scandalsLate, `seed ${seed}: scandals from week 10 on`).toBeGreaterThan(0);
    }
  });

  it('a bot that books no gigs uses the clinic on this level, and the same seed gives the same run', () => {
    const policy = { ...POLICIES.balanced, gigsPerWeek: 0 };   // with a gig every week nobody gets as far as Trouble
    const run = (seed: number): GameState => {
      let s = botStart(seed, 'normal', LEVEL);
      while (!s.outcome) { s = botWeek(s, policy, ENV); s = advanceWeek(s, CTX).state; }
      return s;
    };
    let used = 0;
    for (const seed of [1, 2, 3, 4]) {
      const a = run(seed);
      if (Object.values(a.rehab?.been ?? {}).some((n) => n > 0)) used++;
      expect(JSON.stringify(run(seed))).toBe(JSON.stringify(a));
    }
    expect(used).toBeGreaterThan(0);
  });
});

// Hashes taken from the code as it stood before g53 (the same ones trouble.test.ts holds): rehab changes nothing on other levels.
describe('the other levels (g54)', () => {
  const hash = (s: string): number => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) % 4294967296; return h; };
  it('First Steps, Talent Show and Siblings end in exactly the same state, with the same scores', () => {
    const out: Record<string, [number, number | undefined]> = {};
    for (const id of ['first-steps', 'talent-show-winners', 'level-3']) for (const bot of ['balanced', 'reckless'] as const) {
      const level = levelById(id);
      const e = envFor(level, 'normal');
      const ctx = weekContextFor('normal', level);
      let s = botStart(4242, 'normal', level);
      while (!s.outcome) { s = botWeek(s, POLICIES[bot], e); s = advanceWeek(s, ctx).state; }
      expect(s.rehab, id).toBeUndefined();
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
});
