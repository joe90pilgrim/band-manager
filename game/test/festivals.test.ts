// festivals.test.ts -- g36: festivals. Applying, the deadline, the answer at each slot and a no, the festival gig itself,
// the last-minute fill-in, the FESTIVAL_SLOT objective (done and missed), and the other levels playing exactly as before.

import { describe, it, expect } from 'vitest';
import tuning from '../src/content/tuning.json';
import en from '../src/content/en.json';
import siblings from '../src/content/scenarios/siblings.json';
import siblingsText from '../src/content/scenarios/siblings.en.json';
import { newGame } from '../src/state/store';
import type { BandMember, GameState } from '../src/state/types';
import { advanceWeek, type ObjectiveDef, type WeekContext } from '../src/sim/advanceWeek';
import { BAND_RULES, chemistryOf } from '../src/sim/band';
import { STUDIO_RULES, licenseSong } from '../src/sim/studio';
import { answerDecision } from '../src/sim/decisions';
import { bookRefusal, playedGigs } from '../src/sim/gigs';
import {
  FESTIVAL_RULES, SLOT_IDS, acceptFillIns, anyChance, answerFestivals, answerFor, applicationFor, applyRefusal, applyToFestival, chanceWord,
  festivalBooking, festivalDef, festivalDefs, festivalScore, festivalSlotReached, festivalStatus, festivalVenue, lookParts, rollFillIn,
  seasonWeeks, slotChance, withdrawFestival, type FestivalDef,
} from '../src/sim/festivals';
import { applyAction } from '../src/state/store';
import { checkObjectives } from '../src/sim/steps/checkObjectives';
import { runSteps } from '../src/sim/advanceWeek';
import { validateFestivals, validateScenario, validateScenarioText, validateDecisionTemplates, validateDecisionText } from '../src/content/schema';
import { ctxFor } from './helpers/ctx';

const MUD = festivalDef({ scenarioId: 'level-3' }, 'mudbath')!;
const PIER = festivalDef({ scenarioId: 'level-3' }, 'pier-pressure')!;

const member = (id: string, role: BandMember['role']): BandMember => ({
  id, name: `Member ${id}`, role, primaryStyle: 'rock', skill: 60, starQuality: 50, ego: 40, stamina: 70, mood: 60, weeklyWage: 100, traits: [], favoriteGift: 'spa-day',
});

/** A Siblings game with a playable band and one catalogue song, in the given week. */
function game(week = 4, over: Partial<GameState> = {}, level = 'level-3'): GameState {
  const members = [member('start-0', 'vocals'), member('start-1', 'guitar'), member('b', 'bass'), member('d', 'drums')];
  const base = newGame({ seed: 36, scenarioId: level, bandName: 'The Murphys', style: 'rock', cash: 8000, actionsPerHub: 2 });
  const withBand: GameState = { ...base, week, band: { ...base.band, members, chemistry: chemistryOf(members, BAND_RULES), hype: 45 }, ...over };
  const entry = STUDIO_RULES.catalogue.find((c) => c.style === 'rock')!;
  const owned = licenseSong(withBand, { songId: entry.id });
  expect(owned.error).toBeNull();
  return owned.state;
}

const ctx = (s: GameState, objectives: ObjectiveDef[] = [{ id: 'cash', kind: 'CASH_TARGET', target: 10_000_000 }]): WeekContext =>
  ({ ...ctxFor(s), scenario: { turnLimitWeeks: 20, objectives } });

const apply = (s: GameState, id: string, slot: 'opening' | 'afternoon' | 'headliner'): GameState => {
  const r = applyToFestival(s, { festivalId: id, slot });
  expect(r.error).toBeNull();
  return r.state;
};

describe('switched on only where a level asks', () => {
  it('Siblings lists three festivals; First Steps and Talent Show list none', () => {
    expect(festivalDefs({ scenarioId: 'level-3' }).map((d) => d.id)).toEqual(['mudbath', 'pier-pressure', 'bramley-fields']);
    expect(festivalDefs({ scenarioId: 'first-steps' })).toEqual([]);
    expect(festivalDefs({ scenarioId: 'talent-show-winners' })).toEqual([]);
    expect(seasonWeeks({ scenarioId: 'level-3' })).toEqual({ from: 11, to: 15 });
    expect(seasonWeeks({ scenarioId: 'first-steps' })).toBeNull();
  });
  it('tuning, the level file and the fill-in words pass their checks', () => {
    expect(validateFestivals(tuning.festivals)).toEqual([]);
    expect(validateFestivals({ ...tuning.festivals, slots: [] })).not.toEqual([]);
    expect(validateScenario(siblings)).toEqual([]);
    expect(validateScenarioText(siblingsText)).toEqual([]);
    const bad = { ...siblings, festivals: [{ ...siblings.festivals[0], bars: { opening: 50, afternoon: 40, headliner: 30 } }] };
    expect(validateScenario(bad)).not.toEqual([]);
    const flat = { ...siblings, objectives: [{ id: 'x', kind: 'FESTIVAL_SLOT', minSlot: 'huge' }] };
    expect(validateScenario(flat)).not.toEqual([]);
    expect(validateDecisionTemplates(tuning.decisions)).toEqual([]);
    expect(validateDecisionText(en.decisions.kinds, { festivalFillIn: (tuning.decisions as Record<string, unknown>).festivalFillIn })).toEqual([]);
  });
  it('every festival has its words, in order, and its looks add up', () => {
    for (const d of festivalDefs({ scenarioId: 'level-3' })) {
      for (const k of [d.nameKey, d.placeKey, d.yesKey, d.noKey]) expect(typeof (siblingsText.scenarios.siblings as Record<string, string>)[k.split('.').pop()!], k).toBe('string');
      expect(d.closes).toBeLessThan(d.answers);
      expect(d.answers).toBeLessThan(d.week);
      expect(d.looks.buzz.weight + d.looks.chart.weight + d.looks.reviews.weight).toBeCloseTo(1, 5);
    }
  });
  it('a level without festivals is left completely alone', () => {
    const s = game(6, {}, 'first-steps');
    expect(applyRefusal(s, { festivalId: 'mudbath', slot: 'opening' })).toBe('unknownFestival');
    expect(answerFestivals({ ...s, week: 8 }).state).toEqual({ ...s, week: 8 });
    expect(rollFillIn({ ...s, week: 9 })).toBeNull();
    for (const level of ['first-steps', 'talent-show-winners']) {
      let a = game(1, {}, level);
      let b = game(1, {}, level);
      for (let i = 0; i < 10; i++) { a = advanceWeek(a, ctx(a)).state; b = advanceWeek(b, ctx(b)).state; }
      expect(a).toEqual(b);
      expect(a.festivals).toBeUndefined();
      expect(a.bookings.some((x) => x.festival)).toBe(false);
    }
  });
});

describe('applying', () => {
  it('uses one Live action and records the slot and the week', () => {
    const s = game(4);
    const next = apply(s, 'mudbath', 'afternoon');
    expect(next.actionsLeft.gigs).toBe(s.actionsLeft.gigs - FESTIVAL_RULES.actionCost);
    expect(next.festivals?.applications).toEqual([{ id: 'mudbath', slot: 'afternoon', week: 4 }]);
    expect(festivalStatus(next, MUD)).toBe('waiting');
    expect(s.festivals).toBeUndefined();   // the old state is untouched
  });
  it('through the store action too', () => {
    const next = applyAction(game(4), { type: 'applyToFestival', args: { festivalId: 'mudbath', slot: 'opening' } });
    expect(applicationFor(next, 'mudbath')?.slot).toBe('opening');
    expect(applyAction(next, { type: 'applyToFestival', args: { festivalId: 'mudbath', slot: 'opening' } })).toBe(next);
  });
  it('is refused after the deadline, twice, with no actions, with no song or for something unknown', () => {
    const s = game(MUD.closes);
    expect(applyRefusal(s, { festivalId: 'mudbath', slot: 'opening' })).toBeNull();
    const late = { ...s, week: MUD.closes + 1 };
    expect(applyRefusal(late, { festivalId: 'mudbath', slot: 'opening' })).toBe('closed');
    expect(festivalStatus(late, MUD)).toBe('closed');
    expect(applyToFestival(late, { festivalId: 'mudbath', slot: 'opening' })).toEqual({ state: late, error: 'closed' });
    expect(applyRefusal(apply(s, 'mudbath', 'opening'), { festivalId: 'mudbath', slot: 'afternoon' })).toBe('alreadyApplied');
    expect(applyRefusal({ ...s, actionsLeft: { ...s.actionsLeft, gigs: 0 } }, { festivalId: 'mudbath', slot: 'opening' })).toBe('noActions');
    expect(applyRefusal({ ...s, songs: [] }, { festivalId: 'mudbath', slot: 'opening' })).toBe('noSong');
    expect(applyRefusal(s, { festivalId: 'nowhere', slot: 'opening' })).toBe('unknownFestival');
    expect(applyRefusal(s, { festivalId: 'mudbath', slot: 'stage' as never })).toBe('unknownSlot');
    expect(applyRefusal({ ...s, outcome: { result: 'lost', cause: 'timeout', week: 4 } }, { festivalId: 'mudbath', slot: 'opening' })).toBe('gameOver');
  });
  it('can be withdrawn before the answer; the action comes back the same week only', () => {
    const s = game(4);
    const done = apply(s, 'mudbath', 'opening');
    expect(withdrawFestival(done, { festivalId: 'mudbath' })).toEqual(s);
    const later = { ...done, week: 5, actionsLeft: { ...done.actionsLeft, gigs: 2 } };
    const out = withdrawFestival(later, { festivalId: 'mudbath' });
    expect(out.festivals).toBeUndefined();
    expect(out.actionsLeft.gigs).toBe(2);
    expect(withdrawFestival(s, { festivalId: 'mudbath' })).toBe(s);
  });
});

describe('the score and the chances', () => {
  it('weights buzz, best chart place and average review, each capped at "there"', () => {
    const s = game(4, { band: { ...game(4).band, hype: 40 } });
    expect(lookParts(s, MUD).map((p) => [p.key, p.met])).toEqual([['buzz', true], ['chart', false], ['reviews', false]]);
    expect(festivalScore(s, MUD)).toBeCloseTo(100 * 0.5, 5);   // buzz is there (0.5), nothing else yet
    const charted = { ...s, releases: [{ id: 'r', recordingIds: [], type: 'single', title: 'x', labelId: '', coverAppeal: 50, releaseWeek: 1, totalSales: 0, weeklySales: 0, peakChartPos: 30, currentChartPos: 30, hype: 0 } as GameState['releases'][number]] };
    expect(festivalScore(charted, MUD)).toBeCloseTo(100 * (0.5 + 0.1), 5);
    expect(festivalScore({ ...s, band: { ...s.band, hype: 100 } }, MUD)).toBeCloseTo(50, 5);   // buzz past "there" gives no extra
  });
  it('a higher slot is a longer shot, and the words follow the chance', () => {
    for (const score of [20, 45, 60, 80]) {
      const c = SLOT_IDS.map((id) => slotChance(score, PIER, id));
      expect(c[0]).toBeGreaterThanOrEqual(c[1]);
      expect(c[1]).toBeGreaterThanOrEqual(c[2]);
    }
    expect(chanceWord(1)).toBe('likely');
    expect(chanceWord(0)).toBe('none');
    expect(anyChance(0, MUD, 'headliner')).toBe(0);
  });
});

describe('the answer', () => {
  const at = (score: number) => (ask: 'opening' | 'afternoon' | 'headliner', luck = 0) => answerFor(MUD, ask, score, luck);

  it('offers the best slot the band clears, never higher than the one asked for', () => {
    expect(at(MUD.bars.opening)('opening')).toEqual({ slot: 'opening' });
    expect(at(MUD.bars.afternoon)('afternoon')).toEqual({ slot: 'afternoon' });
    expect(at(MUD.bars.headliner)('headliner')).toEqual({ slot: 'headliner' });
    expect(at(95)('opening')).toEqual({ slot: 'opening' });         // good enough for the headline, asked for the opening
    expect(at(MUD.bars.headliner - FESTIVAL_RULES.reach + 2)('headliner')).toEqual({ slot: 'afternoon' });   // asked high, within reach: gets what it clears
  });
  it('turns the band down when it is not good enough, or when it asked for far too much', () => {
    expect(at(MUD.bars.opening - 1)('opening')).toEqual({ slot: null, reason: 'low' });
    expect(at(MUD.bars.opening)('headliner')).toEqual({ slot: null, reason: 'cheek' });   // the headline bar is 40 points up
    expect(at(MUD.bars.headliner - FESTIVAL_RULES.reach)('headliner')).toEqual({ slot: 'afternoon' });   // just inside the reach
  });
  it('luck moves the score a little, and no further than the tuning allows', () => {
    const edge = MUD.bars.afternoon - FESTIVAL_RULES.luck;
    expect(at(edge)('afternoon', 1).slot).toBe('afternoon');
    expect(at(edge - 0.5)('afternoon', 1).slot).toBe('opening');
    expect(at(MUD.bars.afternoon)('afternoon', -1).slot).toBe('opening');
  });

  it('arrives the week before the decision date, books the festival week and says so in the summary', () => {
    const asked = apply(game(5), 'mudbath', 'opening');
    expect(answerFestivals({ ...asked, week: MUD.answers - 2 }).state).toEqual({ ...asked, week: MUD.answers - 2 });   // too early
    const out = answerFestivals({ ...asked, week: MUD.answers - 1 });
    const app = applicationFor(out.state, 'mudbath')!;
    expect(app.answer).toMatchObject({ week: MUD.answers });
    if (app.answer!.slot) {
      expect(festivalBooking(out.state, 'mudbath')).toMatchObject({ week: MUD.week, kind: 'gig', venueId: 'festival:mudbath', festival: { id: 'mudbath', slot: app.answer!.slot } });
      expect(out.events).toEqual([{ type: 'gossip', textKey: MUD.yesKey }]);
      expect(festivalStatus(out.state, MUD)).toBe('accepted');
    } else {
      expect(festivalBooking(out.state, 'mudbath')).toBeUndefined();
      expect(out.events).toEqual([{ type: 'gossip', textKey: MUD.noKey }]);
      expect(festivalStatus(out.state, MUD)).toBe('declined');
    }
    expect(answerFestivals({ ...out.state, week: MUD.answers }).events).toEqual([]);   // answered once
  });
  it('is the same for the same seed, and runs through Advance Week', () => {
    const s = { ...apply(game(4, { band: { ...game(4).band, hype: 90 } }), 'mudbath', 'opening'), week: MUD.answers - 1 };
    const a = advanceWeek(s, ctx(s));
    expect(advanceWeek(s, ctx(s)).state).toEqual(a.state);
    expect(applicationFor(a.state, 'mudbath')?.answer?.slot).toBe('opening');   // with hype 90 the score is past the opening bar even with bad luck
    expect(a.summary.events).toContainEqual({ type: 'gossip', textKey: MUD.yesKey });
    expect(a.state.bookings.find((b) => b.festival)).toMatchObject({ week: MUD.week });
  });
});

describe('the festival gig', () => {
  const accepted = (slot: 'opening' | 'afternoon' | 'headliner', over: Partial<GameState> = {}): GameState => {
    const s = game(MUD.week, over);
    const venue = festivalVenue('mudbath', slot, 'level-3')!;
    return { ...s, bookings: [{ id: 'festival-mudbath', week: MUD.week, kind: 'gig', venueId: venue.id, price: 40, festival: { id: 'mudbath', slot } }] };
  };

  it('is a festival tier venue, with the slot setting the fee and the crowd', () => {
    const [o, a, h] = SLOT_IDS.map((id) => festivalVenue('mudbath', id, 'level-3')!);
    expect([o.tier, a.tier, h.tier]).toEqual(['festival', 'festival', 'festival']);
    expect(o.name).toBe('Mudbath');
    expect(o.baseFee).toBeLessThan(a.baseFee);
    expect(a.baseFee).toBeLessThan(h.baseFee);
    expect(o.capacity).toBeLessThan(a.capacity);
    expect(a.capacity).toBeLessThan(h.capacity);
    expect(festivalVenue('nowhere')).toBeUndefined();
  });
  it('is played in its week with the existing gig maths, and pays the slot fee', () => {
    for (const slot of SLOT_IDS) {
      const s = accepted(slot);
      const { state, summary } = advanceWeek(s, ctx(s));
      const played = playedGigs(state)[0];
      expect(played.result).toBeDefined();
      expect(played.result!.fee).toBe(FESTIVAL_RULES.slots.find((x) => x.id === slot)!.fee);
      expect(summary.events.some((e) => e.type === 'gigReview' && e.venueId === 'festival:mudbath')).toBe(true);
      expect(festivalStatus(state, MUD)).toBe('played');
    }
  });
  it('a better slot means a bigger crowd, a bigger fee and a bigger swing in the hype', () => {
    const run = (slot: 'opening' | 'headliner') => { const s = accepted(slot); return playedGigs(advanceWeek(s, ctx(s)).state)[0].result!; };
    const lo = run('opening');
    const hi = run('headliner');
    expect(hi.attendance).toBeGreaterThan(lo.attendance);
    expect(hi.fee!).toBeGreaterThan(lo.fee!);
    expect(Math.abs(hi.hypeDelta ?? 0)).toBeGreaterThanOrEqual(Math.abs(lo.hypeDelta ?? 0));
  });
  it('books its week solid: nothing else can be booked that week', () => {
    const s = { ...accepted('afternoon'), week: MUD.week - 1 };
    expect(bookRefusal(s, { venueId: 'union-bar', week: MUD.week, price: 5 }, undefined)).toBeDefined();
    // the same booking is fine in the week before
    const before = game(MUD.week - 1);
    expect(bookRefusal(before, { venueId: 'union-bar', week: MUD.week, price: 5 }, undefined)).not.toBe('weekFull');
  });
});

describe('a last-minute fill-in', () => {
  const free = (seed: number, week = MUD.week - 2): GameState => ({ ...game(week), seed });
  const firstSeed = (): number => {
    for (let seed = 1; seed < 400; seed++) if (rollFillIn(free(seed))) return seed;
    throw new Error('no seed gives a fill-in');
  };

  it('arrives as a decision two weeks before a festival the band is not in, and not otherwise', () => {
    const seed = firstSeed();
    const out = rollFillIn(free(seed))!;
    expect(out.decisions).toHaveLength(1);
    expect(out.decisions![0]).toMatchObject({ kind: 'festivalFillIn', answerBy: MUD.week - 1, defaultChoice: 'decline', vars: { festivalId: 'mudbath', festival: 'Mudbath', week: MUD.week } });
    expect(rollFillIn(free(seed))).toEqual(out);                                    // same seed, same answer
    expect(rollFillIn(out)).toBeNull();                                             // one at a time
    expect(rollFillIn(free(seed, MUD.week - 3))).toBeNull();                         // not two weeks away
    expect(rollFillIn({ ...free(seed), bookings: [{ id: 'g', week: MUD.week, kind: 'gig', venueId: 'union-bar' }] })).toBeNull();   // the band is busy
    const alreadyIn = { ...free(seed), bookings: [{ id: 'festival-mudbath', week: MUD.week, kind: 'gig' as const, venueId: 'festival:mudbath', festival: { id: 'mudbath', slot: 'opening' as const } }] };
    expect(rollFillIn(alreadyIn)).toBeNull();
    expect(rollFillIn({ ...free(seed), songs: [] })).toBeNull();
  });
  it('saying yes books the opening slot as a fill-in; saying no (or nothing) leaves the week free', () => {
    const seed = firstSeed();
    const asked = { ...rollFillIn(free(seed))!, week: MUD.week - 1 };
    const yes = acceptFillIns(answerDecision(asked, { id: 'festivalFillIn-mudbath', choice: 'accept' }).state);
    expect(festivalBooking(yes, 'mudbath')).toMatchObject({ week: MUD.week, festival: { slot: 'opening', fillIn: true } });
    expect(festivalBooking(acceptFillIns(answerDecision(asked, { id: 'festivalFillIn-mudbath', choice: 'decline' }).state), 'mudbath')).toBeUndefined();
    expect(festivalBooking(acceptFillIns(asked), 'mudbath')).toBeUndefined();
    expect(acceptFillIns({ ...asked, week: MUD.week - 2 })).toEqual({ ...asked, week: MUD.week - 2 });
  });
  it('runs through Advance Week: yes books it, and the decision is gone', () => {
    const seed = firstSeed();
    const asked = { ...rollFillIn(free(seed))!, week: MUD.week - 1 };
    const yes = answerDecision(asked, { id: 'festivalFillIn-mudbath', choice: 'accept' }).state;
    const { state } = advanceWeek(yes, ctx(yes));
    expect(festivalBooking(state, 'mudbath')).toMatchObject({ festival: { fillIn: true } });
    expect((state.decisions ?? []).filter((d) => d.kind === 'festivalFillIn')).toHaveLength(0);
  });
});

describe('the FESTIVAL_SLOT objective', () => {
  const obj: ObjectiveDef[] = [{ id: 'fest', kind: 'FESTIVAL_SLOT', minSlot: 'afternoon', byWeek: 13 }];
  const played = (slot: 'opening' | 'afternoon' | 'headliner', id = 'mudbath'): GameState['bookings'][number] => ({
    id: `festival-${id}`, week: 11, kind: 'gig', venueId: `festival:${id}`, festival: { id, slot },
    result: { finalReviewOutOf10: 6 } as never,
  });
  const check = (s: GameState, o = obj) => runSteps(s, ctx(s, o), [{ run: checkObjectives }]).state;

  it('is done once a festival has been played at that slot or better', () => {
    expect(check({ ...game(11), bookings: [played('afternoon')] }).outcome).toMatchObject({ result: 'won', objectiveId: 'fest' });
    expect(check({ ...game(11), bookings: [played('headliner')] }).outcome).toMatchObject({ result: 'won' });
    expect(festivalSlotReached({ ...game(11), bookings: [played('opening')] }, 'opening')).toBe(true);
  });
  it('is not done by a lower slot, an unplayed slot or another festival when one is named', () => {
    expect(check({ ...game(11), bookings: [played('opening')] }).outcome).toBeUndefined();
    const unplayed = { ...played('headliner'), result: undefined };
    expect(check({ ...game(11), bookings: [unplayed] }).outcome).toBeUndefined();
    const named: ObjectiveDef[] = [{ id: 'fest', kind: 'FESTIVAL_SLOT', minSlot: 'opening', festivalId: 'bramley-fields' }];
    expect(check({ ...game(11), bookings: [played('headliner')] }, named).outcome).toBeUndefined();
    expect(check({ ...game(11), bookings: [played('opening', 'bramley-fields')] }, named).outcome).toMatchObject({ result: 'won' });
  });
  it('is missed once its week passes without it, and reports its progress as the best slot played', () => {
    const missed = check({ ...game(13), bookings: [played('opening')] });
    expect(missed.outcome).toEqual({ result: 'lost', cause: 'timeout', week: 13 });
    const r = runSteps({ ...game(11), bookings: [played('opening')] }, ctx(game(11), obj), [{ run: checkObjectives }]);
    expect(r.summary.events).toContainEqual({ type: 'objective', objectiveId: 'fest', progress: 1, target: 2, done: false });
  });
  it('Siblings has it inside its win', () => {
    const win = siblings.objectives[0] as unknown as { objectives: { kind: string; minSlot?: string }[] };
    expect(win.objectives.map((o) => o.kind)).toContain('FESTIVAL_SLOT');
  });
});

describe('festival definitions are data', () => {
  it('can be looked up and typed', () => {
    const d: FestivalDef = PIER;
    expect(d.bars.opening).toBeLessThan(d.bars.headliner);
    expect(festivalDef({ scenarioId: 'level-3' }, 'nowhere')).toBeUndefined();
  });
});
