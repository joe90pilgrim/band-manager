// band.test.ts -- g05: hiring, firing, rest, training, gifts, weekly mood, and how a member reaches the music system.

import { describe, it, expect } from 'vitest';
import tuning from '../src/content/tuning.json';
import en from '../src/content/en.json';
import { SCENARIOS, scenarioById, scenarioTextById } from '../src/content/scenarios';
import { rulesForLevel } from '../src/sim/difficulty';
import { bioText, quirkText, quoteText } from '../src/components/MemberCard';
import { newGame } from '../src/state/store';
import type { BandMember, GameState } from '../src/state/types';
import { advanceWeek, type StepContext, type WeekContext } from '../src/sim/advanceWeek';
import type { WeekEvent, GigReviewEvent } from '../src/sim/events';
import {
  BAND_RULES, ROLES, availableMembers, chemistryOf, fireMember, formOffset, generateHirePool, giftMember,
  hireMember, musicTraits, quoteMood, restMember, rustStage, severanceFor, startBand, studioActionsLost, toMusicBand, toMusicMember,
  trainMember, wageFor, type BandRules,
} from '../src/sim/band';
import { makeMoodsAndEvents } from '../src/sim/steps/moodsAndEvents';

const R = BAND_RULES;

/** The real rules with some numbers changed, so a test can isolate one effect. */
function rulesWith(over: { mood?: Partial<BandRules['mood']>; weekly?: Partial<BandRules['band']['weekly']> }): BandRules {
  return { ...R, mood: { ...R.mood, ...over.mood }, band: { ...R.band, weekly: { ...R.band.weekly, ...over.weekly } } };
}

/** Nothing moves a member's mood unless a test asks it to. */
const STILL = rulesWith({ mood: { weeklyDrift: 0, gossipChancePerWeek: 0 }, weekly: { wagesPaidBonus: 0, staminaPerSession: 0 } });

const WEEK: WeekContext = {
  tuning: { actionsPerHub: { band: 2, studio: 2, release: 1, gigs: 2, prFixer: 1 }, overheadsPerWeek: 50, hypeDecayPerWeek: 2, minBandMembers: 3, bandCollapseWeeks: 2 },
  scenario: { turnLimitWeeks: 24, objectives: [{ id: 'top20', kind: 'CHART_PEAK', target: 20 }] },
};

function member(id: string, role: BandMember['role'], over: Partial<BandMember> = {}): BandMember {
  return {
    id, name: `Member ${id}`, role, primaryStyle: 'rock', skill: 50, starQuality: 50, ego: 40, stamina: 70, mood: 60,
    weeklyWage: 100, traits: [], favoriteGift: 'spa-day', ...over,
  };
}

function game(members: BandMember[], over: Partial<GameState> = {}): GameState {
  const base = newGame({ seed: 42, scenarioId: 'first-steps', bandName: 'The Test Pilots', style: 'rock', cash: 5000, actionsPerHub: 2 });
  const s: GameState = { ...base, band: { ...base.band, members, chemistry: chemistryOf(members, R) }, ...over };
  return s;
}

const trio = (over: Partial<BandMember> = {}): BandMember[] => [
  member('a', 'vocals', over), member('b', 'guitar', over), member('c', 'drums', over),
];

const stepCtx = (s: GameState, events: WeekEvent[] = []): StepContext => ({ ...WEEK, start: s, events });
const runMoods = (s: GameState, rules: BandRules = STILL, events: WeekEvent[] = []) => makeMoodsAndEvents(rules)(s, stepCtx(s, events));
const moodOf = (s: GameState, id: string): number => s.band.members.find((m) => m.id === id)!.mood;

const wageEvent = (cashAfter: number): WeekEvent => ({ type: 'wage', wages: 0, loanInterest: 0, overheads: 0, total: 0, cashAfter });
const review = (score: number): GigReviewEvent => ({
  type: 'gigReview', bookingId: 'b1', venueId: 'sticky-anchor',
  review: {
    technicalScore: score, styleFitScore: score, crowdScore: score, reviewCap: 10, finalReviewOutOf10: score, attendance: 50,
    netProfit: 0, hypeDelta: 0, flags: [], standoutMemberId: 'a', weakLinkMemberId: 'b',
  },
});

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); }
  return o;
}

// ---- Wage maths ----

describe('wages', () => {
  it('are the skill band plus a surcharge for every point of ego', () => {
    // the amounts come from tuning.json (g18 rebalanced them); the bands' edges are what this checks
    const [first, second] = R.wages.bySkill;
    const top = R.wages.bySkill[R.wages.bySkill.length - 1];
    expect(first.upToSkill).toBe(25);
    expect(second.upToSkill).toBe(40);
    expect(wageFor(30, 0, R.wages)).toBe(second.weekly);   // skill 26-40 pays the second band
    expect(wageFor(30, 40, R.wages)).toBe(Math.round(second.weekly + 40 * R.wages.egoSurchargePerPoint));   // plus 40 points of ego
    expect(wageFor(100, 0, R.wages)).toBe(top.weekly);
    expect(wageFor(25, 0, R.wages)).toBe(first.weekly);    // the top of a band is still in that band
    expect(wageFor(26, 0, R.wages)).toBe(second.weekly);
  });
  it('rise with skill and with ego', () => {
    expect(wageFor(60, 10, R.wages)).toBeGreaterThan(wageFor(30, 10, R.wages));
    expect(wageFor(60, 80, R.wages)).toBeGreaterThan(wageFor(60, 10, R.wages));
  });
  it('are paid out of the hire pool as the formula says', () => {
    for (const c of generateHirePool(game([]), R, 1)) expect(c.weeklyWage).toBe(wageFor(c.skill, c.ego, R.wages));
  });
});

// ---- Hire pool ----

describe('hire pool', () => {
  it('has six candidates, every role, and no clashing traits', () => {
    const pool = generateHirePool(game([]), R, 1);
    expect(pool).toHaveLength(6);
    expect(new Set(pool.map((c) => c.role))).toEqual(new Set(ROLES));
    expect(new Set(pool.map((c) => c.id)).size).toBe(6);
    expect(new Set(pool.map((c) => c.name)).size).toBe(6);
    for (const c of pool) {
      expect(c.traits.includes('reliable') && c.traits.includes('unpredictable')).toBe(false);
      expect(c.traits.includes('sellout') && c.traits.includes('purist')).toBe(false);
      for (const k of ['skill', 'starQuality', 'ego', 'stamina', 'mood'] as const) { expect(c[k]).toBeGreaterThanOrEqual(0); expect(c[k]).toBeLessThanOrEqual(100); }
      expect(R.gifts.map((g) => g.id)).toContain(c.favoriteGift);
    }
  });
  it('is the same for the same seed and week, and different for another week', () => {
    const s = game([]);
    expect(generateHirePool(s, R, 1)).toEqual(generateHirePool(s, R, 1));
    expect(generateHirePool(s, R, 1)).not.toEqual(generateHirePool(s, R, 5));
    expect(generateHirePool({ ...s, seed: 43 }, R, 1)).not.toEqual(generateHirePool(s, R, 1));
  });
  it('starts a game with the scenario roster and a pool', () => {
    const s = startBand(game([]), { roles: ['vocals', 'guitar', 'drums'], skillRange: [15, 35] }, R);
    expect(s.band.members.map((m) => m.role)).toEqual(['vocals', 'guitar', 'drums']);
    for (const m of s.band.members) { expect(m.skill).toBeGreaterThanOrEqual(15); expect(m.skill).toBeLessThanOrEqual(35); expect(m.primaryStyle).toBe('rock'); }
    expect(s.market.hirePool).toHaveLength(6);
    expect(s.band.chemistry).toBeCloseTo(0.6, 5);
  });
  it('is rolled again every fourth week, and only then', () => {
    const base = startBand(game([]), { roles: ['vocals', 'guitar', 'drums'], skillRange: [15, 35] }, R);
    const at = (week: number) => runMoods({ ...base, week }, R).state.market.hirePool;
    expect(at(3)).toEqual(base.market.hirePool);
    expect(at(4)).not.toEqual(base.market.hirePool);
    expect(at(4)).toHaveLength(6);
    expect(at(4)[0].id).toBe('cand-5-0');
    expect(at(5)).toEqual(base.market.hirePool);
  });
});

describe('fixed starting members (g33)', () => {
  const roster = { roles: ['vocals', 'guitar', 'drums'], skillRange: [15, 35] as [number, number] };
  const fixed = [{ id: 'start-1', name: 'Fixed Person', traits: ['purist', 'betterStudio'], skill: 77 }];
  it('builds a fixed member as listed and leaves the others exactly as they were rolled', () => {
    const plain = startBand(game([]), roster, R);
    const withFixed = startBand(game([]), { ...roster, fixedMembers: fixed }, R);
    const m = withFixed.band.members[1];
    expect([m.id, m.role, m.name, m.skill, m.traits]).toEqual(['start-1', 'guitar', 'Fixed Person', 77, ['purist', 'betterStudio']]);
    expect(m.weeklyWage).toBeGreaterThan(plain.band.members[1].weeklyWage);
    expect(withFixed.band.members[0]).toEqual(plain.band.members[0]);
    expect(withFixed.band.members[2]).toEqual(plain.band.members[2]);
  });
  it('is unchanged for a level that has none', () => {
    expect(startBand(game([]), { ...roster, fixedMembers: [] }, R)).toEqual(startBand(game([]), roster, R));
  });
  it('g52: sets ego and star quality when the level names them, and keeps the rolled ones when it does not', () => {
    const plain = startBand(game([]), { ...roster, fixedMembers: fixed }, R).band.members[1];
    const named = startBand(game([]), { ...roster, fixedMembers: [{ ...fixed[0], ego: 91, starQuality: 88 }] }, R);
    const m = named.band.members[1];
    expect([m.ego, m.starQuality]).toEqual([91, 88]);
    // the wage follows the ego that was set
    expect(m.weeklyWage).toBeGreaterThan(plain.weeklyWage);
    // one without the new fields is exactly as before (ego and star quality from the roll)
    const rolled = startBand(game([]), roster, R).band.members[1];
    expect([plain.ego, plain.starQuality]).toEqual([rolled.ego, rolled.starQuality]);
    // naming only one leaves the other alone
    const onlyEgo = startBand(game([]), { ...roster, fixedMembers: [{ ...fixed[0], ego: 91 }] }, R).band.members[1];
    expect([onlyEgo.ego, onlyEgo.starQuality]).toEqual([91, rolled.starQuality]);
    // and nobody else moves
    expect(named.band.members[0]).toEqual(startBand(game([]), roster, R).band.members[0]);
  });
  it('lets a level name the exact lines, and keeps the member unlocked', () => {
    const s = startBand(game([]), { ...roster, fixedMembers: [{ ...fixed[0], bio: 'b1', quirk: 'q1', quote: 'x1' }] }, R);
    expect([s.band.members[1].bio, s.band.members[1].quirk, s.band.members[1].quote]).toEqual(['b1', 'q1', 'x1']);
    expect(s.band.members[1].locked).toBeUndefined();
  });
  it('g58: sets a best, stamina and founder when the level names them, and adds nothing when it does not', () => {
    const plain = startBand(game([]), { ...roster, fixedMembers: fixed }, R).band.members[1];
    expect('peakSkill' in plain || 'founder' in plain).toBe(false);
    const m = startBand(game([]), { ...roster, fixedMembers: [{ ...fixed[0], stamina: 44, peakSkill: 90, founder: true }] }, R).band.members[1];
    expect(m).toEqual({ ...plain, stamina: 44, peakSkill: 90, founder: true });
  });
});

describe('founders and rust (g58)', () => {
  const sure = rulesWith({ mood: { walkoutChanceBelowLow: 1, weeklyDrift: 0, gossipChancePerWeek: 0 }, weekly: { wagesPaidBonus: 0, missedRehearsalChance: 0 } });
  const team = (mood: number) => game([
    { ...member('a', 'vocals', { mood }), founder: true }, member('b', 'guitar'), member('c', 'drums'), member('d', 'bass'),
  ]);
  it('a founder can\'t be fired; the others can', () => {
    const s = team(60);
    expect(fireMember(s, { memberId: 'a' }, R)).toMatchObject({ error: 'founder', state: s });
    expect(fireMember(s, { memberId: 'b' }, R).error).toBeNull();
    expect((en.band.refusal as Record<string, string>).founder).toBeTruthy();
  });
  it('but a founder can walk out, and the event carries their mood', () => {
    const out = runMoods(team(5), sure);
    expect(out.state.band.members.map((m) => m.id)).toEqual(['b', 'c', 'd']);
    const quit = out.events.find((e) => e.type === 'memberQuit');
    expect(quit).toMatchObject({ memberId: 'a' });
    expect(quit && 'mood' in quit && quit.mood! < sure.mood.lowMood).toBe(true);
  });
  it('rust goes from very rusty, to halfway back, to back to their best', () => {
    const at = (skill: number) => rustStage({ skill, peakSkill: 80 }, { halfwayFrom: 0.5 });
    expect([at(20), at(39), at(40), at(79), at(80), at(85)]).toEqual(['veryRusty', 'veryRusty', 'halfway', 'halfway', 'best', 'best']);
    expect(rustStage({ skill: 20 }, { halfwayFrom: 0.5 })).toBeNull();
  });
});

// ---- Hire and fire ----

describe('hire', () => {
  const s0 = startBand(game([]), { roles: ['vocals', 'guitar', 'drums'], skillRange: [15, 35] }, R);
  const open = s0.market.hirePool.find((c) => !s0.band.members.some((m) => m.role === c.role))!;

  it('adds the candidate, takes the signing fee and clears them from the pool', () => {
    const out = hireMember(deepFreeze(structuredClone(s0)), { candidateId: open.id }, R);
    expect(out.error).toBeNull();
    expect(out.state.band.members).toHaveLength(4);
    expect(out.state.cash).toBe(s0.cash - R.wages.hireFee);
    expect(out.state.market.hirePool.some((c) => c.id === open.id)).toBe(false);
    expect(out.state.band.chemistry).toBeCloseTo(chemistryOf(out.state.band.members, R), 5);
  });
  it('refuses a second member on the same role', () => {
    const dupe = { ...open, id: 'dupe', role: 'drums' as const };
    const s = { ...s0, market: { ...s0.market, hirePool: [...s0.market.hirePool, dupe] } };
    const out = hireMember(s, { candidateId: 'dupe' }, R);
    expect(out.error).toBe('roleTaken');
    expect(out.state).toBe(s);
  });
  it('refuses a sixth member, a missing candidate and an empty wallet', () => {
    const full = game(ROLES.map((r, i) => member(`f${i}`, r)), { market: { hirePool: [open], songCatalogue: [] } });
    expect(hireMember(full, { candidateId: open.id }, R).error).toBe('bandFull');
    expect(hireMember(s0, { candidateId: 'nobody' }, R).error).toBe('noCandidate');
    expect(hireMember({ ...s0, cash: R.wages.hireFee - 1 }, { candidateId: open.id }, R).error).toBe('noCash');
  });
});

describe('fire', () => {
  it('pays one week of wages and removes them', () => {
    const s = game([...trio(), member('d', 'bass', { weeklyWage: 130 })]);
    const out = fireMember(deepFreeze(structuredClone(s)), { memberId: 'd' }, R);
    expect(out.error).toBeNull();
    expect(out.state.cash).toBe(5000 - 130);
    expect(out.state.band.members.map((m) => m.id)).toEqual(['a', 'b', 'c']);
    expect(severanceFor(s.band.members[3], R)).toBe(130);
  });
  it('will not take the band below three, or fire someone you cannot afford', () => {
    expect(fireMember(game(trio()), { memberId: 'a' }, R).error).toBe('tooFewMembers');
    expect(fireMember({ ...game([...trio(), member('d', 'bass')]), cash: 10 }, { memberId: 'd' }, R).error).toBe('noCash');
    expect(fireMember(game(trio()), { memberId: 'zzz' }, R).error).toBe('noSuchMember');
  });
});

// ---- Rest, training, gifts ----

describe('rest', () => {
  it('uses an action and marks them as sitting out', () => {
    const s = game(trio());
    const out = restMember(deepFreeze(structuredClone(s)), { memberId: 'a' }, R);
    expect(out.error).toBeNull();
    expect(out.state.actionsLeft.band).toBe(1);
    expect(out.state.band.members[0].resting).toBe(true);
    expect(availableMembers(out.state).map((m) => m.id)).toEqual(['b', 'c']);
    expect(restMember(out.state, { memberId: 'a' }, R).error).toBe('resting');
    expect(restMember({ ...s, actionsLeft: { ...s.actionsLeft, band: 0 } }, { memberId: 'a' }, R).error).toBe('noActions');
  });
  it('gives mood and stamina when the week ends, then they are back', () => {
    const rested = restMember(game(trio({ mood: 40, stamina: 50 })), { memberId: 'a' }, R).state;
    const { state } = runMoods(rested);
    const a = state.band.members[0];
    expect(a.mood).toBe(40 + R.mood.restWeekGain);
    expect(a.stamina).toBe(50 + R.band.rest.staminaGain);
    expect('resting' in a).toBe(false);
    expect(state.band.members[1].mood).toBe(40);   // the others just carry on
  });
});

describe('a sibling who stormed off (g34)', () => {
  it('sits out gigs and the studio, is still paid, and gets no rest-week mood', () => {
    const members = [member('start-0', 'vocals', { mood: 40 }), member('start-1', 'guitar', { mood: 40, resting: true }), member('c', 'drums', { mood: 40 })];
    const s = game(members, { scenarioId: 'level-3', feud: { level: 85, members: ['start-0', 'start-1'], away: { memberId: 'start-1', fromWeek: 1, untilWeek: 2 } } });
    expect(availableMembers(s).map((m) => m.id)).toEqual(['start-0', 'c']);
    expect(toMusicBand(s, 'live', R).members.find((m) => m.id === 'start-1')!.active).toBe(false);
    expect(restMember(s, { memberId: 'start-1' }, R).error).toBe('resting');
    const { state } = runMoods(s);
    expect(moodOf(state, 'start-1')).toBe(40);
    expect(state.band.members.find((m) => m.id === 'start-1')!.resting).toBe(true);   // still away next week
  });
});

describe('training', () => {
  it('adds one to three skill, costs cash, an action and mood', () => {
    const s = game(trio());
    const out = trainMember(deepFreeze(structuredClone(s)), { memberId: 'a' }, R);
    const t = R.band.training;
    expect(out.error).toBeNull();
    expect(out.gain).toBeGreaterThanOrEqual(1);
    expect(out.gain).toBeLessThanOrEqual(3);
    expect(out.state.band.members[0].skill).toBe(50 + out.gain!);
    expect(out.state.band.members[0].mood).toBe(60 - t.moodDrop);
    expect(out.state.cash).toBe(5000 - t.cost);
    expect(out.state.actionsLeft.band).toBe(1);
  });
  it('covers the whole 1-3 range and is the same for the same state', () => {
    const gains = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) gains.add(trainMember({ ...game(trio()), seed }, { memberId: 'a' }, R).gain!);
    expect([...gains].sort()).toEqual([1, 2, 3]);
    expect(trainMember(game(trio()), { memberId: 'a' }, R)).toEqual(trainMember(game(trio()), { memberId: 'a' }, R));
  });
  it('never goes past 100 skill or below 0 mood', () => {
    const out = trainMember(game(trio({ skill: 99, mood: 3 })), { memberId: 'a' }, R);
    expect(out.state.band.members[0].skill).toBe(100);
    expect(out.state.band.members[0].mood).toBe(0);
  });
  it('is refused with no cash, no actions, or while resting', () => {
    expect(trainMember({ ...game(trio()), cash: 5 }, { memberId: 'a' }, R).error).toBe('noCash');
    const s = game(trio());
    expect(trainMember({ ...s, actionsLeft: { ...s.actionsLeft, band: 0 } }, { memberId: 'a' }, R).error).toBe('noActions');
    expect(trainMember(restMember(s, { memberId: 'a' }, R).state, { memberId: 'a' }, R).error).toBe('resting');
  });
});

describe('g71: quicker training on Rags to Riches', () => {
  const rulesOf = (id: string, difficulty: 'easy' | 'normal' | 'hard') => rulesForLevel(scenarioById(id)!, scenarioTextById(id)!, difficulty).band;
  const difficulties = ['easy', 'normal', 'hard'] as const;

  it.each(difficulties)('gains four to seven, and only the gain changes (%s)', (difficulty) => {
    const rags = rulesOf('level-6', difficulty);
    expect(rags.band.training).toEqual({ ...tuning.band.training, skillMin: 4, skillMax: 7 });
    expect({ ...rags.band, training: null }).toEqual({ ...R.band, training: null });
    const gains = new Set<number>();
    for (let seed = 1; seed <= 80; seed++) {
      const out = trainMember({ ...game(trio({ skill: 20 })), seed }, { memberId: 'a' }, rags);
      // The result slip is filled with this gain, so it has to be what the member really went up by.
      expect(out.state.band.members[0].skill).toBe(20 + out.gain!);
      gains.add(out.gain!);
    }
    expect([...gains].sort()).toEqual([4, 5, 6, 7]);
  });

  it('leaves every other level on the shared numbers', () => {
    const others = SCENARIOS.filter((s) => s.id !== 'level-6');
    expect(others).toHaveLength(5);
    for (const s of others) for (const difficulty of difficulties) {
      expect(rulesOf(s.id, difficulty).band.training).toEqual(tuning.band.training);
    }
  });
});

describe('gifts', () => {
  const s = game(trio({ mood: 40 }));
  const spa = R.gifts.find((g) => g.id === 'spa-day')!;
  const cat = R.gifts.find((g) => g.id === 'cat-calendar')!;
  const lager = R.gifts.find((g) => g.id === 'crate-of-lager')!;

  it('give a big boost when it is their favourite and a small one when it is not', () => {
    const right = giftMember(deepFreeze(structuredClone(s)), { memberId: 'a', giftId: 'spa-day' }, R);
    const wrong = giftMember(s, { memberId: 'a', giftId: 'vintage-pedal' }, R);
    expect(right.reaction).toBe('loved');
    expect(right.state.band.members[0].mood).toBe(40 + spa.moodGain * spa.favouriteBonus);
    expect(right.state.cash).toBe(5000 - spa.cost);
    expect(right.state.actionsLeft.band).toBe(1);
    expect(wrong.reaction).not.toBe('loved');
    const wrongGain = wrong.state.band.members[0].mood - 40;
    expect(wrongGain).toBeGreaterThan(0);
    expect(wrongGain).toBeLessThan(right.state.band.members[0].mood - 40);
  });
  it('tell a small present from an insulting one', () => {
    expect(giftMember(s, { memberId: 'a', giftId: 'cat-calendar' }, R).reaction).toBe('meh');
    expect(cat.moodGain * R.band.gift.wrongGiftMultiplier).toBeLessThan(R.band.gift.likedFromGain);
  });
  it('make alcohol raise mood now and cost skill at the next gig only', () => {
    const out = giftMember(s, { memberId: 'a', giftId: 'crate-of-lager' }, R);
    const a = out.state.band.members[0];
    expect(a.mood).toBeGreaterThan(40);
    expect(a.nextGigPenalty).toBe(lager.liveReliabilityPenalty);
    expect(toMusicMember(a, 'live', R.band.form).skill).toBe(50 + formOffset(a.mood, R.band.form) - lager.liveReliabilityPenalty);
    expect(toMusicMember(a, 'studio', R.band.form).skill).toBe(50 + formOffset(a.mood, R.band.form));
    // once a gig has been played the penalty is gone
    const after = runMoods(out.state, STILL, [review(5)]).state.band.members[0];
    expect('nextGigPenalty' in after).toBe(false);
    // and with no gig it stays for the next one
    expect(runMoods(out.state, STILL).state.band.members[0].nextGigPenalty).toBe(lager.liveReliabilityPenalty);
  });
  it('are refused for a missing gift, no cash or no actions', () => {
    expect(giftMember(s, { memberId: 'a', giftId: 'nothing' }, R).error).toBe('noSuchGift');
    expect(giftMember({ ...s, cash: 1 }, { memberId: 'a', giftId: 'spa-day' }, R).error).toBe('noCash');
    expect(giftMember({ ...s, actionsLeft: { ...s.actionsLeft, band: 0 } }, { memberId: 'a', giftId: 'spa-day' }, R).error).toBe('noActions');
  });
});

// ---- Weekly mood ----

describe('weekly mood', () => {
  it('rises when wages are paid and falls when they are not', () => {
    const paid = rulesWith({ mood: { weeklyDrift: 0, gossipChancePerWeek: 0 }, weekly: { wagesPaidBonus: 3 } });
    const s = game(trio());
    expect(moodOf(runMoods(s, paid, [wageEvent(100)]).state, 'a')).toBe(63);
    expect(moodOf(runMoods(s, paid, [wageEvent(-1)]).state, 'a')).toBe(60 - R.mood.unpaidWagePenalty);
  });
  it('rises with good reviews and chart climbs, and falls with bad reviews', () => {
    const s = game(trio());
    expect(moodOf(runMoods(s, STILL, [review(8)]).state, 'a')).toBe(60 + R.mood.goodReviewBonus);
    expect(moodOf(runMoods(s, STILL, [{ type: 'chartMove', releaseId: 'r', title: 'T', from: 30, to: 12 }]).state, 'a')).toBe(60 + R.mood.chartClimbBonus);
    expect(moodOf(runMoods(s, STILL, [{ type: 'chartMove', releaseId: 'r', title: 'T', from: 12, to: 30 }]).state, 'a')).toBe(60);
    expect(moodOf(runMoods(s, STILL, [review(3)]).state, 'a')).toBeLessThan(60);
    expect(moodOf(runMoods(s, STILL, [review(5.5)]).state, 'a')).toBe(60);   // a so-so night changes nothing
  });
  it('hits a big ego harder after a bad review', () => {
    const s = game([member('a', 'vocals', { ego: 10 }), member('b', 'guitar', { ego: 60 }), member('c', 'drums', { ego: 40 })]);
    const out = runMoods(s, STILL, [review(2)]).state;
    expect(moodOf(out, 'b')).toBeLessThan(moodOf(out, 'c'));
    expect(moodOf(out, 'c')).toBeLessThan(moodOf(out, 'a'));
  });
  it('falls for two members both above 70 ego, and only for them', () => {
    const s = game([member('a', 'vocals', { ego: 90 }), member('b', 'guitar', { ego: 80 }), member('c', 'drums', { ego: 40 })]);
    const out = runMoods(s).state;
    expect(moodOf(out, 'a')).toBe(60 - R.mood.egoClashMoodPenalty);
    expect(moodOf(out, 'b')).toBe(60 - R.mood.egoClashMoodPenalty);
    expect(moodOf(out, 'c')).toBe(60);
    const lone = game([member('a', 'vocals', { ego: 90 }), member('b', 'guitar', { ego: 70 }), member('c', 'drums', { ego: 40 })]);
    expect(moodOf(runMoods(lone).state, 'a')).toBe(60);    // 70 is not above 70
  });
  it('falls for a worn-out member who worked this week', () => {
    const s = game(trio({ stamina: 20 }), { bookings: [{ id: 'g1', week: 1, kind: 'gig', venueId: 'sticky-anchor' }] });
    const rules = rulesWith({ mood: { weeklyDrift: 0, gossipChancePerWeek: 0 }, weekly: { wagesPaidBonus: 0 } });
    const out = runMoods(s, rules).state;
    expect(moodOf(out, 'a')).toBe(60 - R.band.weekly.overworkPenalty);
    expect(out.band.members[0].stamina).toBe(20 + R.band.weekly.staminaRecoverPerWeek - R.band.weekly.staminaPerSession);
  });
  it('drifts back towards the starting mood and never leaves 0-100', () => {
    const rules = rulesWith({ mood: { gossipChancePerWeek: 0 }, weekly: { wagesPaidBonus: 0 } });
    expect(moodOf(runMoods(game(trio({ mood: 80 })), rules).state, 'a')).toBe(80 - R.mood.weeklyDrift);
    expect(moodOf(runMoods(game(trio({ mood: 30 })), rules).state, 'a')).toBe(30 + R.mood.weeklyDrift);
    const big = runMoods(game(trio({ mood: 99 })), rulesWith({ mood: { weeklyDrift: 0, gossipChancePerWeek: 0 }, weekly: { wagesPaidBonus: 50 } })).state;
    expect(moodOf(big, 'a')).toBe(100);
  });
  it('reports a change with the biggest reason', () => {
    const { events } = runMoods(game(trio()), STILL, [review(9), wageEvent(-5)]);
    const e = events.find((x) => x.type === 'moodChange' && x.memberId === 'a');
    expect(e).toMatchObject({ type: 'moodChange', from: 60, reasonKey: 'band.moodReason.wagesMissed' });
  });
  it('is the same every time for the same state', () => {
    const s = game(trio());
    expect(runMoods(s, R, [review(8)])).toEqual(runMoods(s, R, [review(8)]));
  });
});

// ---- Quitting ----

describe('quitting', () => {
  const sure = rulesWith({ mood: { walkoutChanceBelowLow: 1, weeklyDrift: 0, gossipChancePerWeek: 0 }, weekly: { wagesPaidBonus: 0, missedRehearsalChance: 0 } });
  const band = (moods: [number, number, number, number]) =>
    game([member('a', 'vocals', { mood: moods[0] }), member('b', 'guitar', { mood: moods[1] }), member('c', 'drums', { mood: moods[2] }), member('d', 'bass', { mood: moods[3] })]);

  it('happens only below 25 mood, even when the chance is certain', () => {
    const out = runMoods(band([24, 25, 60, 100]), sure);
    expect(out.state.band.members.map((m) => m.id)).toEqual(['b', 'c', 'd']);
    expect(out.events.filter((e) => e.type === 'memberQuit')).toEqual([
      { type: 'memberQuit', memberId: 'a', name: 'Member a', reasonKey: 'band.event.quitLowMood' },
    ]);
  });
  it('never happens with a happy band, over many seeds', () => {
    const odds = rulesWith({ mood: { walkoutChanceBelowLow: 1, weeklyDrift: 0 }, weekly: { wagesPaidBonus: 0 } });
    for (let seed = 1; seed <= 60; seed++) {
      const out = runMoods({ ...band([25, 40, 60, 100]), seed }, odds);
      expect(out.events.some((e) => e.type === 'memberQuit'), `seed ${seed}`).toBe(false);
    }
  });
  it('is a chance, not a certainty, at the real odds', () => {
    let quits = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const out = runMoods({ ...band([10, 60, 60, 60]), seed }, rulesWith({ mood: { gossipChancePerWeek: 0 } }));
      if (out.events.some((e) => e.type === 'memberQuit')) quits++;
    }
    expect(quits).toBeGreaterThan(20);
    expect(quits).toBeLessThan(110);
  });
  it('can miss a rehearsal instead, which costs one Studio action', () => {
    const rules = rulesWith({ mood: { walkoutChanceBelowLow: 0, weeklyDrift: 0, gossipChancePerWeek: 0 }, weekly: { wagesPaidBonus: 0, missedRehearsalChance: 1 } });
    const out = runMoods(band([10, 60, 60, 60]), rules);
    expect(out.state.band.members[0].missedRehearsal).toBe(true);
    expect(studioActionsLost(out.state)).toBe(1);
    expect(studioActionsLost(band([10, 60, 60, 60]))).toBe(0);
    // a happier week clears it
    const better = { ...out.state, band: { ...out.state.band, members: out.state.band.members.map((m) => ({ ...m, mood: 60 })) } };
    expect(studioActionsLost(runMoods(better, rules).state)).toBe(0);
  });
});

// ---- Chemistry and gossip ----

describe('chemistry', () => {
  it('is average mood minus a penalty per ego clash', () => {
    expect(chemistryOf(trio({ mood: 60 }), R)).toBeCloseTo(0.6, 5);
    const clash = [member('a', 'vocals', { ego: 90 }), member('b', 'guitar', { ego: 80 }), member('c', 'drums', { ego: 40 })];
    expect(chemistryOf(clash, R)).toBeCloseTo(0.6 - R.band.weekly.chemistryClashPenalty, 5);
    expect(chemistryOf([], R)).toBe(0);
    expect(chemistryOf(trio({ mood: 100 }), R, 0.5)).toBe(1);
  });
  it('goes to band.chemistry at the end of the week', () => {
    const s = game([member('a', 'vocals', { mood: 80 }), member('b', 'guitar', { mood: 40 }), member('c', 'drums', { mood: 60 })]);
    expect(runMoods(s).state.band.chemistry).toBeCloseTo(0.6, 5);
  });
  it('is nudged by chemistry gossip', () => {
    const only = (kind: 'chemistry' | 'mood' | 'ego') => ({ ...rulesWith({ mood: { gossipChancePerWeek: 1, weeklyDrift: 0 }, weekly: { wagesPaidBonus: 0 } }), gossip: R.gossip.filter((g) => g.kind === kind) });
    const out = runMoods(game(trio()), only('chemistry'));
    expect(out.events.filter((e) => e.type === 'gossip')).toHaveLength(1);
    expect(out.state.band.chemistry).not.toBeCloseTo(0.6, 5);
    const mood = runMoods(game(trio()), only('mood')).state;
    expect(mood.band.members.some((m) => m.mood !== 60)).toBe(true);
  });
});

// ---- Mood and skill reach the music system ----

describe('music members', () => {
  const form = R.band.form;

  it('moves skill by mood: +8 at the top, -8 at the bottom, nothing at 50', () => {
    expect(formOffset(100, form)).toBe(8);
    expect(formOffset(0, form)).toBe(-8);
    expect(formOffset(50, form)).toBe(0);
    expect(formOffset(75, form)).toBe(4);
    expect(formOffset(500, form)).toBe(8);
  });
  it('carries skill and mood through to the music Member', () => {
    expect(toMusicMember(member('a', 'bass', { skill: 60, mood: 100 }), 'live', form)).toMatchObject({ id: 'a', role: 'bass', skill: 68, active: true });
    expect(toMusicMember(member('a', 'bass', { skill: 60, mood: 0 }), 'studio', form).skill).toBe(52);
    expect(toMusicMember(member('a', 'bass', { skill: 98, mood: 100 }), 'live', form).skill).toBe(100);
    expect(toMusicMember(member('a', 'bass', { skill: 3, mood: 0 }), 'live', form).skill).toBe(0);
  });
  it('passes the music traits and keeps the game-only ones out', () => {
    expect(musicTraits(['reliable', 'party_animal', 'betterLive', 'purist'])).toEqual(['reliable', 'betterLive']);
    expect(musicTraits(['better_live', 'better_recording_artist', 'unpredictable'])).toEqual(['betterLive', 'betterStudio', 'unpredictable']);
    expect(toMusicMember(member('a', 'bass', { traits: ['sellout', 'betterStudio'] }), 'studio', form).traits).toEqual(['betterStudio']);
  });
  it('leaves a member who is resting out of the music', () => {
    const s = restMember(game(trio()), { memberId: 'a' }, R).state;
    const b = toMusicBand(s, 'live', R);
    expect(b.members.find((m) => m.id === 'a')!.active).toBe(false);
    expect(b.members.filter((m) => m.active).map((m) => m.id)).toEqual(['b', 'c']);
    expect(b.style).toBe('rock');
    expect(b.chemistry).toBe(s.band.chemistry);
  });
});

// ---- The whole week ----

describe('in the week resolver', () => {
  it('runs the real step for ten weeks, keeping every number sensible and the state plain', () => {
    let s = startBand(game([]), { roles: ['vocals', 'guitar', 'drums'], skillRange: [15, 35] }, R);
    for (let i = 0; i < 10; i++) {
      s = { ...s, cash: Math.max(s.cash, 1000) };
      s = advanceWeek(s, WEEK).state;
      for (const m of s.band.members) {
        for (const k of ['skill', 'ego', 'stamina', 'mood'] as const) { expect(m[k]).toBeGreaterThanOrEqual(0); expect(m[k]).toBeLessThanOrEqual(100); }
      }
      expect(s.band.chemistry).toBeGreaterThanOrEqual(0);
      expect(s.band.chemistry).toBeLessThanOrEqual(1);
    }
    expect(s.week).toBe(11);
    expect(JSON.parse(JSON.stringify(s))).toStrictEqual(s);
  });
  it('does not touch the old state', () => {
    const s = deepFreeze(startBand(game([]), { roles: ['vocals', 'guitar', 'drums'], skillRange: [15, 35] }, R));
    expect(() => advanceWeek(s, WEEK)).not.toThrow();
  });
  it('is the same on every run', () => {
    const s = startBand(game([]), { roles: ['vocals', 'guitar', 'drums'], skillRange: [15, 35] }, R);
    expect(advanceWeek(s, WEEK)).toEqual(advanceWeek(s, WEEK));
  });
});

// ---- g17: personality ----

describe('personality', () => {
  const lines = R.personality!;
  const tagOf = (list: { id: string; tag: string }[], id: string | undefined) => list.find((l) => l.id === id)?.tag;
  /** Every member of every hire pool for 20 seeds and 12 weeks, plus the starting bands. */
  const everyone = (): BandMember[] => {
    const out: BandMember[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const s = { ...game([]), seed };
      out.push(...startBand(s, { roles: ['vocals', 'guitar', 'drums'], skillRange: [15, 35] }, R).band.members);
      for (let week = 1; week <= 12; week++) out.push(...generateHirePool(s, R, week));
    }
    return out;
  };

  it('gives every new and starting member a bio, quirk and quote that fit their traits, or their role if they have none', () => {
    const all = everyone();
    expect(all.length).toBeGreaterThan(1000);
    for (const m of all) {
      for (const [list, id] of [[lines.bios, m.bio], [lines.quirks, m.quirk], [lines.quotes, m.quote]] as const) {
        const tag = tagOf(list, id);
        expect(tag, `${m.id} ${id}`).toBeDefined();
        if (m.traits.length > 0) expect(m.traits, `${m.id} ${id}`).toContain(tag);
        else expect([m.role, 'any'], `${m.id} ${id}`).toContain(tag);
      }
    }
    // and the writing gets used: most bios turn up somewhere
    expect(new Set(all.map((m) => m.bio)).size).toBeGreaterThan(lines.bios.length * 0.8);
  });
  it('does not move any other roll: without the writing, the pool and band are exactly what they were', () => {
    const plain: BandRules = { ...R };
    delete plain.personality;
    const strip = (m: BandMember) => { const { bio: _b, quirk: _q, quote: _o, ...rest } = m; return rest; };
    const s = game([]);
    expect(generateHirePool(s, R, 3).map(strip)).toEqual(generateHirePool(s, plain, 3));
    const roster = { roles: ['vocals', 'guitar', 'drums'], skillRange: [15, 35] as [number, number] };
    expect(startBand(s, roster, R).band.members.map(strip)).toEqual(startBand(s, roster, plain).band.members);
    expect(generateHirePool(s, plain, 3)[0]).not.toHaveProperty('bio');
  });
  it('picks the same writing for the same seed every time', () => {
    expect(generateHirePool(game([]), R, 2)).toEqual(generateHirePool(game([]), R, 2));
  });
  it('picks the quote version by mood', () => {
    const p = R.band.personality;
    expect(quoteMood(p.quoteHappyFrom, p)).toBe('happy');
    expect(quoteMood(p.quoteHappyFrom - 1, p)).toBe('neutral');
    expect(quoteMood(p.quoteFedUpBelow, p)).toBe('neutral');
    expect(quoteMood(p.quoteFedUpBelow - 1, p)).toBe('fedUp');
    const m = member('a', 'vocals', { quote: lines.quotes[0].id });
    const q = en.members.quotes[0];
    expect(quoteText({ ...m, mood: 95 })).toContain(q.happy);
    expect(quoteText({ ...m, mood: 55 })).toContain(q.neutral);
    expect(quoteText({ ...m, mood: 10 })).toContain(q.fedUp);
  });
  it('leaves an old-save member without the new keys working, with nothing to show', () => {
    const old = member('a', 'vocals', { traits: ['perfectionist'] });
    expect(quoteText(old)).toBeUndefined();
    expect(bioText(old)).toBeUndefined();
    expect(quirkText(old)).toBeUndefined();
    expect(() => runMoods(game([old, member('b', 'guitar'), member('c', 'drums')]), R)).not.toThrow();
  });
});

describe('trait gossip', () => {
  const chatty = rulesWith({ mood: { gossipChancePerWeek: 1 } });
  const band = () => game([
    member('a', 'vocals', { traits: ['party_animal'] }),
    member('b', 'guitar', { traits: ['perfectionist'] }),
    member('c', 'drums'),
  ]);
  const traitOf = (key: string) => R.gossip.find((g) => `gossip.${g.id}` === key)?.trait;

  it('favours lines that fit the member, over 50 seeded weeks', () => {
    const told: { who: string; trait: string | undefined }[] = [];
    for (let week = 1; week <= 50; week++) {
      for (const e of runMoods({ ...band(), week }, chatty).events) {
        if (e.type === 'gossip' && e.textKey.startsWith('gossip.')) told.push({ who: e.memberId!, trait: traitOf(e.textKey) });
      }
    }
    expect(told).toHaveLength(50);
    const aboutTraited = told.filter((t) => t.who !== 'c');
    const matched = aboutTraited.filter((t) => t.trait !== undefined);
    // a trait story only ever goes to someone with that trait, and never to the member with no traits
    for (const t of matched) expect(t.trait).toBe(t.who === 'a' ? 'party_animal' : 'perfectionist');
    expect(told.filter((t) => t.who === 'c' && t.trait !== undefined)).toEqual([]);
    // most stories about a member with a trait are about that trait (the chance is 0.6)
    expect(matched.length / aboutTraited.length).toBeGreaterThan(0.4);
  });
  it('tells a band with no traits only the 25 generic stories, exactly as before', () => {
    for (let week = 1; week <= 30; week++) {
      for (const e of runMoods({ ...game(trio()), week }, chatty).events) if (e.type === 'gossip') expect(traitOf(e.textKey)).toBeUndefined();
    }
  });
});

describe('party animals', () => {
  const pa = R.band.partyAnimal;
  const party = (over: Partial<BandMember> = {}) => game([member('a', 'vocals', { traits: ['party_animal'], ...over }), member('b', 'guitar'), member('c', 'drums')]);

  it('lose stamina faster than everyone else', () => {
    const out = runMoods(party({ stamina: 50 }), STILL).state;
    expect(out.band.members[0].stamina).toBe(50 + R.band.weekly.staminaRecoverPerWeek - pa.staminaPerWeek);
    expect(out.band.members[1].stamina).toBe(70 + R.band.weekly.staminaRecoverPerWeek);
  });
  it('are now and then buzzing, which helps at the next gig only, and lasts one week', () => {
    let buzzes = 0;
    let first: GameState | null = null;
    for (let seed = 1; seed <= 300; seed++) {
      const out = runMoods({ ...party(), seed }, STILL);
      const a = out.state.band.members[0];
      if (a.nextGigBoost) {
        buzzes++;
        first ??= out.state;
        expect(a.nextGigBoost).toBe(pa.gigBoost);
        expect(out.events).toContainEqual({ type: 'gossip', textKey: 'band.event.partyBuzz', memberId: 'a' });
      }
      expect(out.state.band.members.slice(1).some((m) => 'nextGigBoost' in m)).toBe(false);
    }
    // a small chance: about 12 in 100
    expect(buzzes).toBeGreaterThan(300 * pa.gigBoostChance * 0.5);
    expect(buzzes).toBeLessThan(300 * pa.gigBoostChance * 1.6);
    const a = first!.band.members[0];
    expect(toMusicMember(a, 'live', R.band.form).skill).toBe(50 + formOffset(a.mood, R.band.form) + pa.gigBoost);
    expect(toMusicMember(a, 'studio', R.band.form).skill).toBe(50 + formOffset(a.mood, R.band.form));
    // a week later it is gone, unless they had another big night
    const next = runMoods({ ...first!, week: first!.week + 1 }, { ...STILL, band: { ...STILL.band, partyAnimal: { ...pa, gigBoostChance: 0 } } }).state;
    expect('nextGigBoost' in next.band.members[0]).toBe(false);
  });
  it('do not buzz while resting', () => {
    for (let seed = 1; seed <= 100; seed++) {
      expect(runMoods({ ...party({ resting: true }), seed }, STILL).state.band.members[0].nextGigBoost).toBeUndefined();
    }
  });
});

describe('tuning', () => {
  it('has the band section the rules need', () => {
    expect(tuning.band.hire.poolSize).toBe(6);
    expect(tuning.band.hire.refreshWeeks).toBe(4);
    expect(tuning.band.minMembers).toBe(3);
    expect(tuning.band.maxMembers).toBe(5);
    expect(tuning.band.form.maxOffset).toBe(8);
    expect(tuning.mood.lowMood).toBe(25);
  });
});

// ---- g27: a locked member ----

describe('a locked member (g27)', () => {
  const sure = rulesWith({
    mood: { walkoutChanceBelowLow: 1, weeklyDrift: 0, gossipChancePerWeek: 0, sulkMoodPenalty: 3, sulkChemistryPenalty: 0.03 },
    weekly: { wagesPaidBonus: 0, missedRehearsalChance: 0 },
  });
  const team = (lockedMood: number) => game([
    member('a', 'vocals', { mood: lockedMood, locked: true }), member('b', 'guitar'), member('c', 'drums'), member('d', 'bass'),
  ]);

  it('cannot be fired, and the state does not change', () => {
    const s = { ...team(60), actionsLeft: { ...team(60).actionsLeft, band: 2 }, cash: 5000 };
    const out = fireMember(s, { memberId: 'a' }, R);
    expect(out.error).toBe('locked');
    expect(out.state).toBe(s);
    expect(fireMember(s, { memberId: 'b' }, R).error).toBeNull();
    expect((en.band.refusal as Record<string, string>).locked).toBeTruthy();
  });
  it('never walks out, even when the walkout chance is certain', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const out = runMoods({ ...team(5), seed }, sure);
      expect(out.events.some((e) => e.type === 'memberQuit'), `seed ${seed}`).toBe(false);
      expect(out.state.band.members.map((m) => m.id)).toContain('a');
    }
  });
  it('sulks at low mood: less mood, less chemistry, and a story', () => {
    const calm = runMoods(team(60), sure);
    const out = runMoods(team(10), sure);
    expect(moodOf(out.state, 'a')).toBe(7);
    expect(out.events).toContainEqual({ type: 'gossip', textKey: 'band.event.lockedSulk', memberId: 'a' });
    const sameMoods = chemistryOf(out.state.band.members, sure);
    expect(out.state.band.chemistry).toBeCloseTo(sameMoods - 0.03, 3);
    expect(calm.events.some((e) => e.type === 'gossip')).toBe(false);
  });
  it('picks the level\'s own sulk lines when it has them', () => {
    const own = { ...sure, band: { ...sure.band, lockedSulkLines: ['band.event.tsSulk1', 'band.event.tsSulk2'] } };
    const out = runMoods(team(10), own);
    const g = out.events.find((e) => e.type === 'gossip');
    expect(['band.event.tsSulk1', 'band.event.tsSulk2']).toContain(g && g.type === 'gossip' ? g.textKey : '');
  });
  it('a sulk below low mood does nothing to an ordinary member who is fine', () => {
    const out = runMoods(team(60), sure);
    expect(moodOf(out.state, 'a')).toBe(60);
  });
  it('startBand marks only the named starting members', () => {
    const s = startBand(game([]), { roles: ['vocals', 'guitar', 'bass', 'drums'], skillRange: [10, 30], lockedMembers: ['start-0'] }, R);
    expect(s.band.members.map((m) => m.locked)).toEqual([true, undefined, undefined, undefined]);
    const plain = startBand(game([]), { roles: ['vocals', 'guitar'], skillRange: [10, 30], lockedMembers: [] }, R);
    expect(plain.band.members.some((m) => 'locked' in m)).toBe(false);
  });
});

// ---- g43: big-label blues ----

describe('big-label blues (g43)', () => {
  const deal = (labelId: string, signedWeek: number) => ({ labelId, signedWeek, advance: 1000, royaltyRate: 0.2, weeksLeft: 10, releasesAllowed: 1, releasesUsed: 0 });
  const members = () => [member('a', 'vocals'), member('b', 'guitar', { traits: ['purist'] }), member('c', 'drums', { traits: ['sellout'] })];
  it('drains mood each week by label tier: none for indie, more for a major; purists double, sellouts none', () => {
    const indie = runMoods(game(members(), { labelDeal: deal('rustbucket', 1) })).state;
    expect(['a', 'b', 'c'].map((id) => moodOf(indie, id))).toEqual([60, 60, 60]);
    const mid = runMoods(game(members(), { labelDeal: deal('voltage', 1) })).state;
    expect(['a', 'b', 'c'].map((id) => moodOf(mid, id))).toEqual([59, 58, 60]);
    const major = runMoods(game(members(), { labelDeal: deal('megacorp', 1) })).state;
    expect(['a', 'b', 'c'].map((id) => moodOf(major, id))).toEqual([58, 56, 60]);
    expect(moodOf(runMoods(game(members())).state, 'a')).toBe(60);   // unsigned: nothing
  });
  it('says so the first week, and when it tips someone into unhappy', () => {
    const s = game(members(), { labelDeal: deal('megacorp', 1) });
    const first = runMoods({ ...s, week: 1 }).events;
    expect(first).toContainEqual({ type: 'gossip', textKey: 'band.event.labelBluesStart' });
    const later = runMoods({ ...s, week: 3 }).events;
    expect(later.some((e) => e.type === 'gossip' && e.textKey === 'band.event.labelBluesStart')).toBe(false);
    const edge = game([member('a', 'vocals', { mood: R.mood.lowMood + 1 })], { week: 3, labelDeal: deal('megacorp', 1) });
    expect(runMoods(edge).events).toContainEqual({ type: 'gossip', textKey: 'band.event.labelBluesUnhappy', memberId: 'a' });
  });
});

describe('g64: a band that starts with nobody', () => {
  const empty = () => startBand(game([]), { roles: [], skillRange: [10, 30] }, R);

  it('starts empty, with a hire market', () => {
    const s = empty();
    expect(s.band.members).toEqual([]);
    expect(s.band.chemistry).toBe(0);
    expect(s.market.hirePool.length).toBeGreaterThan(0);
  });

  it('takes its first member', () => {
    const s = empty();
    const cand = s.market.hirePool[0];
    const r = hireMember(s, { candidateId: cand.id }, R);
    expect(r.error).toBeNull();
    expect(r.state.band.members.map((m) => m.id)).toEqual([cand.id]);
    expect(r.state.band.chemistry).toBeGreaterThan(0);
  });
});
