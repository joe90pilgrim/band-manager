// catalogue.test.ts -- g58: the old hits a level can start with (there and playable in week 1), what they pay and what
// moves the lift; the founders on level 5; saving and loading it; and every earlier level untouched.

import { describe, it, expect } from 'vitest';
import en from '../src/content/en.json';
import worldTour from '../src/content/scenarios/world-tour.json';
import { startingGame, rustSummary } from '../src/screens/Band';
import { rulesFor, rulesForState } from '../src/sim/difficulty';
import { advanceWeek, type WeekContext } from '../src/sim/advanceWeek';
import { makeSalesAndChart } from '../src/sim/steps/salesAndChart';
import { catalogueOf, nextCatalogue, royaltiesTotal, royaltyFor, type LiftTuning } from '../src/sim/catalogue';
import { fireMember } from '../src/sim/band';
import { bookGig } from '../src/sim/gigs';
import { canKeepPlaying } from '../src/state/store';
import { createSaves, memoryBackend } from '../src/state/save';
import { fmt, money } from '../src/components/MemberCard';
import type { GameState } from '../src/state/types';
import type { GigReviewEvent, RoyaltiesEvent, WeekEvent } from '../src/sim/events';
import { POLICIES, botWeek, envFor, levelById, startingGame as botStart, weekContextFor } from '../tools/bots';

const LEVEL = 'level-5';
const level = levelById(LEVEL);
const ctx: WeekContext = weekContextFor('normal', level);
const start = (seed = 7): GameState => startingGame(seed, { levelId: LEVEL });
const rules = rulesFor(LEVEL, 'normal');
const old = rules.catalogue!;
const royaltiesIn = (events: readonly WeekEvent[]) => events.filter((e): e is RoyaltiesEvent => e.type === 'royalties');
/** made-up numbers, so these tests are about the rules */
const LIFT: LiftTuning = { goodReviewFrom: 6, liftPerGoodReview: 0.2, maxLift: 1.5, slipPerWeek: 0.05 };

describe('the old hits', () => {
  it('are all in the band\'s songs in week 1, as their own, with the level\'s titles', () => {
    const s = start();
    expect(s.week).toBe(1);
    expect(s.songs.length).toBe(worldTour.backCatalogue.length);
    for (const h of old.hits) {
      const song = s.songs.find((x) => x.id === h.id)!;
      expect(song.title, h.id).toBe(h.title);
      expect(h.title, h.id).not.toBe(h.id);
      expect(s.songInfo?.[h.id], h.id).toMatchObject({ source: 'original', hookPotential: h.hook });
    }
    expect(s.recordings).toEqual([]);
    expect(catalogueOf(s)).toEqual({ lift: 1, lastLift: 1 });
  });
  it('can be played live in week 1, with nothing recorded', () => {
    const s = start();
    const booked = bookGig(s, { venueId: worldTour.venues[0].id, price: 5 }, rulesForState(s).gigs);
    expect(booked.error).toBeNull();
    const gigs = advanceWeek(booked.state, ctx).summary.events.filter((e): e is GigReviewEvent => e.type === 'gigReview');
    expect(gigs.length).toBe(1);
    expect(gigs[0].review.finalReviewOutOf10).toBeGreaterThan(0);
  });
  it('are only on the level that lists them', () => {
    for (const id of ['first-steps', 'talent-show-winners', 'level-3', 'level-4']) {
      expect(rulesFor(id, 'normal').catalogue, id).toBeUndefined();
      const s = startingGame(7, { levelId: id });
      expect('catalogue' in s, id).toBe(false);
      expect(royaltiesIn(advanceWeek(s, weekContextFor('normal', levelById(id))).summary.events), id).toEqual([]);
    }
  });
});

describe('what they pay', () => {
  it('is each song\'s royalty times the lift, every week, in one line of the week review', () => {
    const s = start();
    const { state, summary } = advanceWeek(s, ctx);
    const paid = royaltiesIn(summary.events);
    expect(paid).toEqual([{ type: 'royalties', total: old.hits.reduce((n, h) => n + h.royalty, 0), lift: 1 }]);
    expect(royaltiesIn(advanceWeek(state, ctx).summary.events).length).toBe(1);
    expect(fmt(en.frame.summary.oldHitsLine, { money: money(paid[0].total), lift: paid[0].lift })).not.toContain('{');
  });
  it('goes into the cash, and at a higher lift every song pays more', () => {
    const s = { ...start(), catalogue: { lift: 2, lastLift: 2 } };
    const sales = makeSalesAndChart();
    const step = { ...ctx, start: s, events: [] };
    const withHits = sales(s, step);
    const without = sales(s, { ...step, rules: { ...ctx.rules!, catalogue: undefined } });
    const [paid] = royaltiesIn(withHits.events);
    expect(withHits.state.cash - without.state.cash).toBe(paid.total);
    expect(paid.total).toBe(royaltiesTotal(old, paid.lift));
    for (const h of old.hits) expect(royaltyFor(h, 2)).toBeGreaterThan(royaltyFor(h, 1));
  });
  it('covers most of the band\'s wages at a lift of 1, and no more than the wages', () => {
    const wages = start().band.members.reduce((n, m) => n + m.weeklyWage, 0);
    const total = royaltiesTotal(old, 1);
    expect(total).toBeLessThanOrEqual(wages);
    expect(total).toBeGreaterThan(wages * 0.75);
  });
});

describe('the lift', () => {
  const at = (lift: number) => ({ lift, lastLift: lift });
  it('goes up after a good tour review, and remembers the show', () => {
    expect(nextCatalogue(at(1), [{ place: 'Rotterdam', score: 7.4 }], 9, LIFT))
      .toEqual({ lift: 1.2, lastLift: 1, liftedBy: { place: 'Rotterdam', score: 7.4, week: 9 } });
    const two = nextCatalogue(at(1), [{ place: 'Rotterdam', score: 7.4 }, { place: 'Hull', score: 8 }], 9, LIFT);
    expect([two.lift, two.liftedBy?.place]).toEqual([1.4, 'Hull']);
  });
  it('slips back slowly otherwise, never below 1, and never goes past the top', () => {
    expect(nextCatalogue(at(1.2), [{ place: 'Hull', score: 5.9 }], 9, LIFT)).toEqual({ lift: 1.15, lastLift: 1.2 });
    expect(nextCatalogue(at(1.02), [], 9, LIFT).lift).toBe(1);
    expect(nextCatalogue(at(1), [], 9, LIFT).lift).toBe(1);
    expect(nextCatalogue(at(1.4), [{ place: 'Hull', score: 9 }], 9, LIFT).lift).toBe(1.5);
    expect(old.lift.slipPerWeek).toBeLessThan(old.lift.liftPerGoodReview);
  });
  it('is moved by a tour show in the week, and never by a gig at home', () => {
    const s = start();
    const gig = (tourPlace?: string): WeekEvent => ({ type: 'gigReview', venueId: 'v', review: { finalReviewOutOf10: 10 }, ...(tourPlace ? { tourPlace } : {}) }) as unknown as WeekEvent;
    const run = (e: WeekEvent) => makeSalesAndChart()(s, { ...ctx, start: s, events: [e] }).state.catalogue!;
    expect(run(gig()).lift).toBe(1);
    expect(run(gig('Rotterdam')).lift).toBeGreaterThan(1);
  });
});

describe('the founders', () => {
  /** everybody certain to leave below low mood, except nobody else is low */
  const sureCtx: WeekContext = { ...ctx, rules: { ...ctx.rules!, band: { ...rules.band, mood: { ...rules.band.mood, walkoutChanceBelowLow: 1 } } } };
  const upset = (s: GameState, id: string): GameState => ({
    ...s, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, mood: m.id === id ? 1 : 80 })) },
  });
  it('can\'t be fired', () => {
    const s = start();
    for (const m of s.band.members) {
      const out = fireMember(s, { memberId: m.id }, rules.band);
      expect([out.error, out.state === s], m.name).toEqual(['founder', true]);
    }
  });
  it.each(['start-0', 'start-1', 'start-2', 'start-3'])('%s walking out ends the level that week, saying who', (id) => {
    const s = upset({ ...start(), week: 5 }, id);
    const who = s.band.members.find((m) => m.id === id)!;
    const { state } = advanceWeek(s, sureCtx);
    expect(state.outcome).toMatchObject({ result: 'lost', cause: 'founderLeft', week: 5, left: { memberId: id, name: who.name } });
    expect(state.outcome!.left!.mood).toBeLessThan(rules.band.mood.lowMood);
    expect(canKeepPlaying(state)).toBe(false);
  });
  it('all have to be there when the tour ends in profit', () => {   // g60: the tour itself is in tour.test.ts
    const done = (s: GameState): GameState => ({
      ...s, week: 20,
      tour: { legs: rules.tour!.legs.map((l, i) => ({ id: l.id, start: 10 + i, weeks: 1, room: 'club', pace: 1, travel: 0, wages: 0, done: true })) },
      bookings: [{ id: 'x', week: 10, kind: 'gig', venueId: 'x', tour: { leg: rules.tour!.legs[0].id, stop: 0 }, result: { ticketIncome: 5000 } as never }],
    });
    expect(advanceWeek(done(start()), ctx).state.outcome).toMatchObject({ result: 'won', week: 20 });
    expect(advanceWeek(upset(done(start()), 'start-1'), sureCtx).state.outcome).toMatchObject({ result: 'lost', cause: 'founderLeft' });
  });
  it('are counted by how many are still rusty', () => {
    const m = start().band.members;
    expect(rustSummary(m, 0.5)).toBe('All four rusty');
    expect(rustSummary(m.map((x, i) => (i < 2 ? { ...x, skill: x.peakSkill! } : x)), 0.5)).toBe('2 rusty');
    expect(rustSummary(m.map((x) => ({ ...x, skill: x.peakSkill! })), 0.5)).toBe(en.band.rust.summaryNone);
  });
});

describe('saving and loading', () => {
  it('brings back the songs, the lift and the founders, and the next week is the same', async () => {
    const s: GameState = { ...advanceWeek(start(), ctx).state, catalogue: { lift: 1.2, lastLift: 1.1, liftedBy: { place: 'Rotterdam', score: 7.4, week: 1 } } };
    const saves = createSaves(memoryBackend());
    await saves.save('slot1', s, 'Tour');
    const back = await saves.load('slot1');
    if (!back.ok) throw new Error(back.message);
    expect(back.state).toEqual(s);
    expect(advanceWeek(back.state, ctx).state).toEqual(advanceWeek(s, ctx).state);
  });
});

// Taken on main before g58, with the bots at seed 12345: [weeks played, a hash of the whole state at the end]. A ticket
// that means to change an earlier level's rules or numbers updates that level's lines here.
describe('the earlier levels end exactly as they did', () => {
  const BEFORE: Record<string, [number, number]> = {
    'first-steps|idle': [24, 1747341330], 'first-steps|balanced': [22, 75437140],
    'talent-show-winners|idle': [15, 1520525778], 'talent-show-winners|balanced': [16, 977620455],
    'level-3|idle': [8, 790122288], 'level-3|balanced': [10, 737757685],
    'level-4|idle': [17, 239848139], 'level-4|balanced': [20, 4041377571],
  };
  const hash = (x: string): number => { let h = 5381; for (let i = 0; i < x.length; i++) h = (h * 33 + x.charCodeAt(i)) % 4294967296; return h; };
  it.each(Object.keys(BEFORE))('%s', (key) => {
    const [id, bot] = key.split('|');
    const lv = levelById(id);
    const c = weekContextFor('normal', lv);
    let s = botStart(12345, 'normal', lv);
    let weeks = 0;
    while (!s.outcome && weeks < 30) {
      if (bot === 'balanced') s = botWeek(s, POLICIES.balanced, envFor(lv, 'normal'));
      s = advanceWeek(s, c).state;
      weeks++;
    }
    expect([weeks, hash(JSON.stringify(s))]).toEqual(BEFORE[key]);
  });
});
