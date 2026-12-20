// merch.test.ts -- g29: ordering stock, gigs selling out of it, the online shop, write-off on reorder, and First Steps unchanged.

import { describe, it, expect } from 'vitest';
import { newGame } from '../src/state/store';
import { applyAction } from '../src/state/store';
import type { BandMember, GameState, Booking } from '../src/state/types';
import { BAND_RULES, chemistryOf } from '../src/sim/band';
import { STUDIO_RULES, licenseSong } from '../src/sim/studio';
import { GIG_RULES, moneyFor, playGig } from '../src/sim/gigs';
import { MERCH_RULES as R, gigSales, onlineSales, orderCost, orderMerch, orderRefusal, rangeById, stockLeft, weeklyGuess } from '../src/sim/merch';
import { makeRunGigs } from '../src/sim/steps/runGigs';
import { salesAndChart } from '../src/sim/steps/salesAndChart';
import { rulesFor } from '../src/sim/difficulty';
import { advanceWeek } from '../src/sim/advanceWeek';
import { ctxFor } from './helpers/ctx';
import { scenarioById } from '../src/content/scenarios';
import en from '../src/content/en.json';

function member(id: string, role: BandMember['role']): BandMember {
  return {
    id, name: `Member ${id}`, role, primaryStyle: 'pop', skill: 50, starQuality: 50, ego: 40, stamina: 70, mood: 50,
    weeklyWage: 100, traits: [], favoriteGift: 'spa-day',
  };
}

function game(scenarioId: string, hype = 70): GameState {
  const members = [member('v', 'vocals'), member('g', 'guitar'), member('b', 'bass'), member('d', 'drums')];
  const base = newGame({ seed: 42, scenarioId, bandName: 'The Test Pilots', style: 'pop', cash: 10_000, actionsPerHub: 2 });
  const s: GameState = { ...base, band: { ...base.band, members, chemistry: chemistryOf(members, BAND_RULES), hype } };
  const entry = STUDIO_RULES.catalogue.find((c) => c.style === 'pop')!;
  return licenseSong(s, { songId: entry.id }).state;
}

const TS = 'talent-show-winners';
const rulesTS = rulesFor(TS, 'normal');
const booking: Booking = { id: 'gig-w1-1', week: 1, kind: 'gig', venueId: 'sunnyside-ballroom', price: 9 };
const FS_PUB: Booking = { id: 'gig-w1-1', week: 1, kind: 'gig', venueId: 'dog-and-bucket', price: 5 };
const withStock = (s: GameState, stock: number, rangeId = 'shirt'): GameState => ({
  ...s, merch: { rangeId, ordered: Math.max(stock, 250), stock, sold: 0, earned: 0, orderedWeek: 1 },
});

describe('the merch table (g29)', () => {
  it('is on for Talent Show and not for First Steps', () => {
    expect(scenarioById(TS)!.unlockedSystems).toContain('merch');
    expect(scenarioById('first-steps')!.unlockedSystems).not.toContain('merch');
    expect(rulesTS.gigs.merch.stock).toBe(true);
    expect(rulesFor('first-steps', 'normal').gigs.merch.stock).toBeFalsy();
  });

  it('has three ranges and four sizes, and every range has its words', () => {
    expect(R.ranges).toHaveLength(3);
    expect(R.sizes).toEqual([100, 250, 500, 1000]);
    for (const r of R.ranges) {
      const words = (en.merch.ranges as Record<string, { tier: string; item: string; line: string }>)[r.id];
      expect(words.item.length).toBeGreaterThan(0);
      expect(r.price).toBeGreaterThan(r.cost);
    }
  });
});

describe('ordering', () => {
  it('pays for it all up front, uses a Live action and puts the stock on the shelf', () => {
    const s = game(TS);
    const r = orderMerch(s, { rangeId: 'shirt', size: 250 });
    expect(r.error).toBeNull();
    expect(r.state.cash).toBe(s.cash - 250 * rangeById('shirt')!.cost);
    expect(r.state.actionsLeft.gigs).toBe(s.actionsLeft.gigs - 1);
    expect(r.state.merch).toMatchObject({ rangeId: 'shirt', ordered: 250, stock: 250, sold: 0, earned: 0 });
  });

  it('is refused where merch is locked, for odd sizes or ranges, with no action or no cash', () => {
    expect(orderRefusal(game('first-steps'), { rangeId: 'shirt', size: 250 })).toBe('locked');
    const s = game(TS);
    expect(orderRefusal(s, { rangeId: 'nope', size: 250 })).toBe('noRange');
    expect(orderRefusal(s, { rangeId: 'shirt', size: 123 })).toBe('badSize');
    expect(orderRefusal({ ...s, actionsLeft: { ...s.actionsLeft, gigs: 0 } }, { rangeId: 'shirt', size: 250 })).toBe('noActions');
    expect(orderRefusal({ ...s, cash: orderCost(rangeById('boxset')!, 1000) - 1 }, { rangeId: 'boxset', size: 1000 })).toBe('noCash');
    expect(orderMerch({ ...s, cash: 10 }, { rangeId: 'shirt', size: 250 }).state.merch).toBeUndefined();
  });

  it('goes through the store as an action', () => {
    const s = game(TS);
    expect(applyAction(s, { type: 'orderMerch', args: { rangeId: 'tat', size: 100 } }).merch?.stock).toBe(100);
  });

  it('writes off what was left when a new order replaces it, with no refund', () => {
    const first = orderMerch(game(TS), { rangeId: 'tat', size: 500 }).state;
    const left = { ...first, merch: { ...first.merch!, stock: 312, sold: 188, earned: 1128 } };
    const second = orderMerch(left, { rangeId: 'shirt', size: 100 });
    expect(second.error).toBeNull();
    expect(second.state.merch).toMatchObject({ rangeId: 'shirt', ordered: 100, stock: 100, sold: 0, earned: 0 });
    expect(second.state.cash).toBe(left.cash - 100 * rangeById('shirt')!.cost);
  });
});

describe('gig sales', () => {
  it('no stock means no merch income, and the same night with stock earns it', () => {
    const s = game(TS);
    const dry = playGig(s, booking, rulesTS.gigs, rulesTS.band)!;
    expect(dry.result.merch).toBe(0);
    expect(dry.merchUnits).toBe(0);
    const stocked = playGig(withStock(s, 500), booking, rulesTS.gigs, rulesTS.band)!;
    expect(stocked.result.merch).toBeGreaterThan(0);
    expect(stocked.net).toBe(dry.net + stocked.result.merch!);
    expect(stocked.result.merch).toBe(stocked.merchUnits * rangeById('shirt')!.price);
  });

  it('comes out of the stock, and the stock runs out', () => {
    const s = { ...withStock(game(TS), 5), bookings: [booking] };
    const out = makeRunGigs(rulesTS.gigs, rulesTS.band)(s, { ...ctxFor(s), start: s, events: [] });
    expect(out.state.merch).toMatchObject({ stock: 0, sold: 5, earned: 5 * rangeById('shirt')!.price });
    const again = { ...out.state, bookings: [{ ...booking, id: 'gig-w1-2' }] };
    const next = makeRunGigs(rulesTS.gigs, rulesTS.band)(again, { ...ctxFor(again), start: again, events: [] });
    expect(next.state.bookings[0].result?.merch).toBe(0);
    expect(stockLeft(next.state)).toBe(0);
  });

  it('never sells more than is left, and sells less when hype has faded', () => {
    const hot = withStock(game(TS, 90), 1000);
    const cold = withStock(game(TS, 20), 1000);
    expect(gigSales(hot, 400, 6).units).toBeGreaterThan(gigSales(cold, 400, 6).units);
    expect(gigSales(withStock(game(TS, 90), 3), 400, 6).units).toBe(3);
    expect(gigSales(hot, 400, 9).units).toBeGreaterThan(gigSales(hot, 400, 1).units);
  });
});

describe('the online shop', () => {
  it('sells a little each week from hype alone, adds the cash and takes it off the shelf', () => {
    const s = withStock(game(TS, 70), 200);
    const out = salesAndChart(s, { ...ctxFor(s), start: s, events: [] });
    const expected = onlineSales(s);
    expect(expected.units).toBeGreaterThan(0);
    expect(out.state.cash).toBe(s.cash + expected.revenue);
    expect(out.state.merch?.stock).toBe(200 - expected.units);
    expect(out.events.find((e) => e.type === 'merchSale')).toMatchObject({ units: expected.units, revenue: expected.revenue });
  });

  it('sells nothing with no stock, and less as hype falls', () => {
    const s = game(TS, 70);
    expect(onlineSales(s).units).toBe(0);
    expect(salesAndChart(s, { ...ctxFor(s), start: s, events: [] }).events.some((e) => e.type === 'merchSale')).toBe(false);
    expect(onlineSales(withStock(game(TS, 90), 500)).units).toBeGreaterThan(onlineSales(withStock(game(TS, 30), 500)).units);
    expect(weeklyGuess(withStock(game(TS, 90), 500))).toBeGreaterThan(weeklyGuess(withStock(game(TS, 30), 500)));
  });

  it('a whole Advance Week sells merch and ends with a merchSale in the summary', () => {
    const s = withStock(game(TS, 70), 200);
    const { state, summary } = advanceWeek(s, ctxFor(s));
    expect(summary.events.some((e) => e.type === 'merchSale')).toBe(true);
    expect(state.merch!.stock).toBeLessThan(200);
  });
});

describe('First Steps is unchanged', () => {
  it('still takes its flat merch per head, with or without a merch field', () => {
    const s = game('first-steps');
    const rules = rulesFor('first-steps', 'normal');
    const played = playGig(s, FS_PUB, rules.gigs, rules.band)!;
    const flat = moneyFor(played.result.attendance, FS_PUB.price!, played.result.finalReviewOutOf10, rules.gigs.venues.find((v) => v.id === FS_PUB.venueId)!, rules.gigs);
    expect(GIG_RULES.merch.stock).toBeFalsy();
    expect(played.result.merch).toBeGreaterThan(0);
    expect(played.merchUnits).toBe(0);
    expect(played.result.merch).toBe(flat.merch);
    // a stray stock in an old or odd save changes nothing on this level
    const stray = playGig(withStock(s, 500), FS_PUB, rules.gigs, rules.band)!;
    expect(stray.result.merch).toBe(played.result.merch);
  });
});
