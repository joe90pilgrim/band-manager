// feud.test.ts -- g34: the sibling feud meter. What pushes it up and brings it down, what each state does, storming off
// and coming back, leaving for good, peace talks, and First Steps / Talent Show playing exactly as before.

import { withoutScore } from './helpers/score';
import { describe, it, expect } from 'vitest';
import tuning from '../src/content/tuning.json';
import siblings from '../src/content/scenarios/siblings.json';
import { newGame, applyAction } from '../src/state/store';
import { startingGame } from '../src/screens/Band';
import { advanceWeek, type StepContext } from '../src/sim/advanceWeek';
import { checkObjectives } from '../src/sim/steps/checkObjectives';
import { makeMoodsAndEvents } from '../src/sim/steps/moodsAndEvents';
import { BAND_RULES, chemistryOf, type BandRules } from '../src/sim/band';
import {
  feudOf, feudSetupFor, feudWeek, gigStateWithFeud, noteGift, peaceTalks, stateIndex, talksChance, weeklyDelta, type FeudRules,
} from '../src/sim/feud';
import { validateFeud, validateScenario } from '../src/content/schema';
import type { WeekEvent } from '../src/sim/events';
import type { BandMember, Booking, FeudState, GameState, GigReviewResult } from '../src/state/types';
import { ctxFor } from './helpers/ctx';

const RULES = feudSetupFor('level-3')!.rules;   // the Siblings level's own numbers (g37)
const { push, pull } = RULES;

const member = (id: string, role: BandMember['role'], over: Partial<BandMember> = {}): BandMember => ({
  id, name: `Member ${id}`, role, primaryStyle: 'rock', skill: 60, starQuality: 50, ego: 40, stamina: 70, mood: 60,
  weeklyWage: 100, traits: [], favoriteGift: 'spa-day', ...over,
});

const band = (over: Partial<BandMember> = {}): BandMember[] => [
  member('start-0', 'vocals', over), member('start-1', 'guitar', over), member('start-2', 'drums'), member('start-3', 'bass'),
];

function game(feud: Partial<FeudState> | null = {}, over: Partial<GameState> = {}, members = band()): GameState {
  const base = newGame({ seed: 34, scenarioId: 'level-3', bandName: 'The Murphys', style: 'rock', cash: 3000, actionsPerHub: 2 });
  return {
    ...base, week: 6, band: { ...base.band, members, hype: 40, chemistry: 0.5 },
    ...(feud ? { feud: { level: 50, members: ['start-0', 'start-1'], ...feud } } : {}),
    ...over,
  };
}

const gig = (over: Partial<GigReviewResult> = {}): WeekEvent => ({
  type: 'gigReview', bookingId: 'g1', venueId: 'union-bar',
  review: {
    technicalScore: 6, styleFitScore: 6, crowdScore: 6, reviewCap: 10, finalReviewOutOf10: 6, attendance: 50,
    netProfit: 0, hypeDelta: 0, flags: [], standoutMemberId: '', weakLinkMemberId: '', ...over,
  },
});
const session = (week: number): Booking => ({ id: `s${week}`, week, kind: 'studio', songId: 'x', studioTier: 'garage', takes: [{ takeId: 't', record: {} as never, technicalScore: 5 }] });

/** The meter's move for a week, from a state and the week's events. */
const delta = (s: GameState, events: WeekEvent[] = [], members = s.band.members): number =>
  weeklyDelta({ state: s, members, events }, feudOf(s)!, feudSetupFor('level-3')!.rules);

describe('switched on only where a level asks', () => {
  it('First Steps and Talent Show have no feud; Siblings has one for the two leads', () => {
    expect(feudSetupFor('first-steps')).toBeNull();
    expect(feudSetupFor('talent-show-winners')).toBeNull();
    expect(feudSetupFor('level-3')?.members).toEqual(['start-0', 'start-1']);
    expect(feudSetupFor('level-3')?.rules.push.namedEvents).toEqual(['event_sibJumper', 'event_sibCreditRow']);   // the level's override
    expect(feudOf(game(null))).toEqual({ level: RULES.start, members: ['start-0', 'start-1'] });
  });
  it('tuning and the level file pass their checks', () => {
    expect(validateFeud(tuning.feud)).toEqual([]);
    expect(validateFeud({ ...tuning.feud, states: [] })).not.toEqual([]);
    expect(validateScenario(siblings)).toEqual([]);
    expect(validateScenario({ ...siblings, loseKeys: { ...siblings.loseKeys, siblingLeft: undefined } })).toEqual([expect.stringContaining('loseKeys.siblingLeft')]);
  });
  it('the step leaves a level without a feud alone', () => {
    const s = game(null, { scenarioId: 'first-steps' });
    expect(feudWeek({ state: s, members: s.band.members, events: [] })).toBeNull();
    expect(noteGift(s, 'start-0')).toBe(s);
    expect(peaceTalks(s).error).toBe('noFeud');
    expect(gigStateWithFeud(s, 'g1')).toBe(s);
  });
});

describe('what pushes it up', () => {
  it('a quiet week brings it down; a busy one pushes it up', () => {
    expect(delta(game())).toBe(-pull.restWeek);
    expect(delta(game(), [gig()])).toBe(push.busyWeek);
  });
  it('each studio session', () => {
    expect(delta(game({}, { bookings: [session(6), session(6), session(5)] }))).toBe(push.busyWeek + 2 * push.perSession);
  });
  it('a gig where one of them gets the credit', () => {
    expect(delta(game(), [gig({ standoutMemberId: 'start-1' })])).toBe(push.busyWeek + push.creditGig);
    expect(delta(game(), [gig({ standoutMemberId: 'start-2' })])).toBe(push.busyWeek);   // someone else stood out
  });
  it('low mood in either sibling', () => {
    const low = band({ mood: push.lowMoodBelow - 1 });
    expect(delta(game(), [], low)).toBe(-pull.restWeek + 2 * push.lowMood);
  });
  it('stories and events that name them', () => {
    expect(delta(game(), [{ type: 'gossip', textKey: 'gossip.x', memberId: 'start-0' }])).toBe(-pull.restWeek + push.namedStory);
    expect(delta(game(), [{ type: 'gossip', textKey: 'gossip.x', memberId: 'start-3' }])).toBe(-pull.restWeek);
    const ev = (kind: string): WeekEvent => ({ type: 'decisionResolved', decisionId: 'd', kind, choice: 'laugh', defaulted: false });
    expect(delta(game(), [ev('event_sibJumper')])).toBe(-pull.restWeek + push.namedStory);
    expect(delta(game(), [ev('event_vanBroke')])).toBe(-pull.restWeek);
  });
});

describe('what brings it down', () => {
  it('a sibling on a rest week, even in a busy week', () => {
    const s = game({}, { band: { ...game().band, members: band().map((m) => (m.id === 'start-0' ? { ...m, resting: true } : m)) } });
    expect(delta(s, [gig()])).toBe(push.busyWeek - pull.restWeek);
  });
  it('a gift to both in the same week, and not to one', () => {
    const one = noteGift(game(), 'start-0');
    expect(delta(one)).toBe(-pull.restWeek);
    const both = noteGift(one, 'start-1');
    expect(both.feud!.gifts).toEqual({ week: 6, ids: ['start-0', 'start-1'] });
    expect(delta(both)).toBe(-pull.restWeek - pull.giftBoth);
    expect(delta(noteGift({ ...one, week: 7 }, 'start-1'))).toBe(-pull.restWeek);   // last week's gift doesn't count
    expect(noteGift(both, 'start-2')).toBe(both);   // not a sibling
  });
  it('a chart hit or a great review', () => {
    expect(delta(game(), [{ type: 'chartMove', releaseId: 'r', title: 'T', from: 14, to: pull.chartHitTop }])).toBe(-pull.restWeek - pull.chartHit);
    expect(delta(game(), [{ type: 'chartMove', releaseId: 'r', title: 'T', from: 4, to: 3 }])).toBe(-pull.restWeek);   // already a hit
    expect(delta(game(), [gig({ finalReviewOutOf10: pull.greatReviewScore })])).toBe(push.busyWeek - pull.greatReview);
    const mag: WeekEvent = { type: 'magazineReview', releaseId: 'r', title: 'T', magazineId: 'm', stars: pull.greatReviewStars, score: 8, lineId: 'l', hypeDelta: 0 };
    expect(delta(game(), [mag])).toBe(-pull.restWeek - pull.greatReview);
  });
});

describe('the four states', () => {
  it('sit at 0, 40, 60 and 80', () => {
    expect([0, 39, 40, 59, 60, 79, 80, 99].map((n) => stateIndex(n, RULES))).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });
  it('cost chemistry from Bickering on, more the worse it gets', () => {
    const still: BandRules = { ...BAND_RULES, mood: { ...BAND_RULES.mood, weeklyDrift: 0, gossipChancePerWeek: 0 } };
    const step = makeMoodsAndEvents(still);
    const ctx = (s: GameState): StepContext => ({ ...ctxFor(s), start: s, events: [] });
    const chem = (level: number) => { const s = game({ level }); return step(s, ctx(s)).state.band.chemistry; };
    const plain = (() => { const s = game({ level: 10 }); return chemistryOf(step(s, ctx(s)).state.band.members, still); })();
    expect(chem(10)).toBeCloseTo(plain, 10);
    expect(chem(50)).toBeCloseTo(plain - RULES.states[1].chemistryPenalty, 10);
    expect(chem(70)).toBeCloseTo(plain - RULES.states[2].chemistryPenalty, 10);
    expect(RULES.states[1].chemistryPenalty).toBeLessThan(RULES.states[2].chemistryPenalty);
  });
  it('make gigs wobble at Rows and above, the same way every time', () => {
    expect(gigStateWithFeud(game({ level: 50 }), 'g1')).toEqual(game({ level: 50 }));
    let moved = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = game({ level: 65 }, { seed });
      const out = gigStateWithFeud(s, 'g1');
      expect(gigStateWithFeud(s, 'g1')).toEqual(out);
      for (const m of out.band.members) {
        const d = (m.nextGigBoost ?? 0) - (m.nextGigPenalty ?? 0);
        expect(Math.abs(d)).toBeLessThanOrEqual(RULES.states[2].gigWobble);
        if (!m.id.startsWith('start-0') && !m.id.startsWith('start-1')) expect(d).toBe(0);
        if (d !== 0) moved++;
      }
      expect(out.feud).toEqual(s.feud);
    }
    expect(moved).toBeGreaterThan(10);
  });
  it('the week names a crossing into a new state', () => {
    const s = game({ level: 58 });
    const out = feudWeek({ state: s, members: s.band.members, events: [gig()] })!;
    expect(out.feud.level).toBe(58 + push.busyWeek);
    expect(out.feud.crossedWeek).toBe(6);
    expect(out.events).toEqual([{ type: 'feud', kind: 'cross', from: 58, to: 58 + push.busyWeek, fromState: 'bickering', toState: 'rows' }]);
  });
});

describe('On the edge: storming off and coming back', () => {
  function stormy(): { s: GameState; out: NonNullable<ReturnType<typeof feudWeek>> } {
    for (let seed = 1; seed < 200; seed++) {
      const s = game({ level: 90 }, { seed });
      const out = feudWeek({ state: s, members: s.band.members, events: [] })!;
      if (out.feud.away) return { s, out };
    }
    throw new Error('nobody stormed off in 200 seeds');
  }
  it('is a seeded chance, not a certainty', () => {
    let n = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const s = game({ level: 90 }, { seed });
      if (feudWeek({ state: s, members: s.band.members, events: [] })!.feud.away) n++;
    }
    expect(n / 400).toBeGreaterThan(RULES.stormOff.chance - 0.08);
    expect(n / 400).toBeLessThan(RULES.stormOff.chance + 0.08);
    const calm = game({ level: 75 });
    expect(feudWeek({ state: calm, members: calm.band.members, events: [] })!.feud.away).toBeUndefined();
  });
  it('she misses everything for one or two weeks, and is still paid', () => {
    const { s, out } = stormy();
    const away = out.feud.away!;
    expect(away.untilWeek - s.week).toBeGreaterThanOrEqual(RULES.stormOff.minWeeks);
    expect(away.untilWeek - s.week).toBeLessThanOrEqual(RULES.stormOff.maxWeeks);
    const who = out.members.find((m) => m.id === away.memberId)!;
    expect(who.resting).toBe(true);   // sits out gigs and the studio, like a rest week
    expect(out.members).toHaveLength(4);   // still in the band, so still on the wage bill
    expect(out.events.find((e) => e.type === 'feud' && e.kind === 'stormOff')).toMatchObject({ memberId: away.memberId, untilWeek: away.untilWeek });
    // the same state always gives the same storm
    expect(feudWeek({ state: s, members: s.band.members, events: [] })).toEqual(out);
  });
  it('stays away until her last week is over, then comes back', () => {
    const away = { memberId: 'start-1', fromWeek: 6, untilWeek: 7 };
    const mid = game({ level: 85, away }, { week: 6 });
    const during = feudWeek({ state: mid, members: band(), events: [] })!;
    expect(during.feud.away).toEqual(away);
    expect(during.members.find((m) => m.id === 'start-1')!.resting).toBe(true);
    const last = game({ level: 85, away }, { week: 7 });
    const back = feudWeek({ state: last, members: band(), events: [] })!;
    expect(back.feud.away).toBeUndefined();
    expect('resting' in back.members.find((m) => m.id === 'start-1')!).toBe(false);
    expect(back.events.some((e) => e.type === 'feud' && e.kind === 'back' && e.memberId === 'start-1')).toBe(true);
  });
  it('an away sister gets no rest-week mood for it', () => {
    const away = { memberId: 'start-1', fromWeek: 6, untilWeek: 7 };
    const still: BandRules = { ...BAND_RULES, mood: { ...BAND_RULES.mood, weeklyDrift: 0, gossipChancePerWeek: 0 }, band: { ...BAND_RULES.band, weekly: { ...BAND_RULES.band.weekly, wagesPaidBonus: 0 } } };
    const s = game({ level: 85, away }, {}, band().map((m) => (m.id === 'start-1' || m.id === 'start-3' ? { ...m, resting: true } : m)));
    const out = makeMoodsAndEvents(still)(s, { ...ctxFor(s), start: s, events: [] }).state;
    expect(out.band.members.find((m) => m.id === 'start-1')!.mood).toBe(60);
    expect(out.band.members.find((m) => m.id === 'start-3')!.mood).toBe(60 + still.mood.restWeekGain);
  });
});

describe('leaving for good', () => {
  it('the unhappier one leaves at 100, and the level is lost', () => {
    const members = band().map((m) => (m.id === 'start-1' ? { ...m, mood: 20 } : m));
    const s = game({ level: 98 }, {}, members);
    const out = feudWeek({ state: s, members, events: [gig({ standoutMemberId: 'start-0' })] })!;
    expect(out.feud.level).toBe(100);
    expect(out.feud.left).toEqual({ memberId: 'start-1', name: 'Member start-1', week: 6 });
    expect(out.members.map((m) => m.id)).toEqual(['start-0', 'start-2', 'start-3']);
    expect(out.events.map((e) => e.type)).toEqual(['feud', 'memberQuit']);
    expect(out.events[0]).toMatchObject({ kind: 'left', bandKey: 'scenarios.siblings.feudNewBand' });

    const after = { ...s, band: { ...s.band, members: out.members }, feud: out.feud };
    const ctx = ctxFor(after);
    const checked = checkObjectives(after, { ...ctx, start: s, events: [] }).state;
    expect(checked.outcome).toEqual({ result: 'lost', cause: 'siblingLeft', week: 6 });
  });
  it('the meter stops once one has gone', () => {
    const s = game({ level: 100, left: { memberId: 'start-1', name: 'N', week: 5 } }, {}, band().filter((m) => m.id !== 'start-1'));
    const out = feudWeek({ state: s, members: s.band.members, events: [gig()] })!;
    expect(out.feud.level).toBe(100);
    expect(out.events).toEqual([]);
  });
});

describe('peace talks', () => {
  it('cost one Band action and the fee, once a week', () => {
    const s = game({ level: 50 });
    const r = peaceTalks(s);
    expect(r.error).toBeNull();
    expect(r.state.actionsLeft.band).toBe(s.actionsLeft.band - RULES.peaceTalks.actions);
    expect(r.state.cash).toBe(s.cash - RULES.peaceTalks.cost);
    expect(r.state.feud!.talksWeek).toBe(6);
    expect(r.state.feud!.talksFrom).toBe('bickering');
    expect(peaceTalks(r.state).error).toBe('doneThisWeek');
    expect(peaceTalks({ ...r.state, week: 7 }).error).toBeNull();
    expect(peaceTalks({ ...s, cash: 10 }).error).toBe('noCash');
    expect(peaceTalks({ ...s, actionsLeft: { ...s.actionsLeft, band: 0 } }).error).toBe('noActions');
  });
  it('talk it out or walk out, the same way every time for the same seed', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = game({ level: 70 }, { seed });
      const a = peaceTalks(s);
      expect(peaceTalks(s)).toEqual(a);
      seen.add(a.outcome!);
      const level = a.state.feud!.level;
      if (a.outcome === 'talkedOut') expect(level).toBe(70 - RULES.peaceTalks.talkedOut);
      else { expect(level).toBe(70 + RULES.peaceTalks.walkedOut); expect(['start-0', 'start-1']).toContain(a.walkerId); }
    }
    expect([...seen].sort()).toEqual(['talkedOut', 'walkedOut']);
    // through the store's action registry too
    const s = game({ level: 70 });
    expect(applyAction(s, { type: 'peaceTalks', args: {} })).toEqual(peaceTalks(s).state);
  });
  it('have worse odds the higher the meter', () => {
    expect(talksChance(10, RULES)).toBeGreaterThan(talksChance(50, RULES));
    expect(talksChance(50, RULES)).toBeGreaterThan(talksChance(90, RULES));
    expect(talksChance(100, RULES)).toBeGreaterThanOrEqual(RULES.peaceTalks.successMin);
    const wins = (level: number) => Array.from({ length: 300 }, (_, i) => peaceTalks(game({ level }, { seed: i + 1 })).outcome).filter((o) => o === 'talkedOut').length;
    expect(wins(10)).toBeGreaterThan(wins(90));
  });
  it('talked out brings a sister who stormed off back early', () => {
    for (let seed = 1; seed < 100; seed++) {
      const away = { memberId: 'start-1', fromWeek: 6, untilWeek: 8 };
      const s = game({ level: 85, away }, { seed }, band().map((m) => (m.id === 'start-1' ? { ...m, resting: true } : m)));
      const r = peaceTalks(s);
      if (r.outcome !== 'talkedOut') { expect(r.state.feud!.away).toEqual(away); continue; }
      expect(r.backId).toBe('start-1');
      expect(r.state.feud!.away).toBeUndefined();
      expect('resting' in r.state.band.members.find((m) => m.id === 'start-1')!).toBe(false);
      return;
    }
    throw new Error('talks never went well');
  });
});

describe('a whole Siblings run', () => {
  it('saves a feud and repeats exactly with the same seed', () => {
    const run = () => {
      let s = startingGame(4242, { name: 'X', levelId: 'level-3' });
      for (let w = 0; w < 8 && !s.outcome; w++) s = advanceWeek(s, ctxFor(s)).state;
      return s;
    };
    const a = run();
    expect(a.feud?.members).toEqual(['start-0', 'start-1']);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    expect(run()).toEqual(a);
  });
});

const hash = (s: string): number => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) % 4294967296; return h; };

describe('First Steps and Talent Show play as they did before the feud (hashes from before g34)', () => {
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
      expect({ w, hash: hash(JSON.stringify(withoutScore(s))) }).toEqual({ w: weeks, hash: h });
    });
  }
});
