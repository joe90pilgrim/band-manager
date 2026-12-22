// gigs.test.ts -- g08: the style badge against reviewGig, booking, attendance and money, a weak band against
// a strong one at a demanding venue, replays, the pop-band-at-metal-festival anchor, and the gigs step of
// Advance Week.

import { describe, it, expect } from 'vitest';
import { reviewGig, VENUES as MUSIC_VENUES } from '@music/gen/review.mts';
import type { StyleId } from '@music/gen/types.mts';
import { newGame } from '../src/state/store';
import type { BandMember, GameState } from '../src/state/types';
import { advanceWeek, type WeekContext } from '../src/sim/advanceWeek';
import { BAND_RULES, chemistryOf } from '../src/sim/band';
import { STUDIO_RULES, licenseSong } from '../src/sim/studio';
import {
  GIG_RULES as R, attendanceFor, bookGig, bookRefusal, cancelGig, forecast, leadSong, listedVenues, moneyFor, openVenues, pickHeadline, playGig,
  playedGigs, styleBadge, toMusicVenue, upcomingGigs, venueById, type GigRules, type GigVenue,
} from '../src/sim/gigs';
import { makeRunGigs } from '../src/sim/steps/runGigs';
import { rulesFor } from '../src/sim/difficulty';
import en from '../src/content/en.json';
import tuning from '../src/content/tuning.json';

const WEEK: WeekContext = {
  tuning: { actionsPerHub: { band: 2, studio: 2, release: 1, gigs: 2, prFixer: 1 }, overheadsPerWeek: 50, hypeDecayPerWeek: 2, minBandMembers: 3, bandCollapseWeeks: 2 },
  scenario: { turnLimitWeeks: 24, objectives: [{ id: 'cash', kind: 'CASH_TARGET', target: 10_000_000 }] },
};

const STYLES: StyleId[] = ['punk', 'rock', 'metal', 'pop', 'indie'];

function member(id: string, role: BandMember['role'], over: Partial<BandMember> = {}): BandMember {
  return {
    id, name: `Member ${id}`, role, primaryStyle: 'rock', skill: 50, starQuality: 50, ego: 40, stamina: 70, mood: 50,
    weeklyWage: 100, traits: [], favoriteGift: 'spa-day', ...over,
  };
}

const lineup = (skill: number, style: StyleId = 'rock'): BandMember[] => [
  member('v', 'vocals', { skill, primaryStyle: style }),
  member('g', 'guitar', { skill, primaryStyle: style }),
  member('b', 'bass', { skill, primaryStyle: style }),
  member('d', 'drums', { skill, primaryStyle: style }),
];

/** A game with a band of the given skill that owns one catalogue song of the given style. */
function game(skill = 60, songStyle: StyleId = 'rock', over: Partial<GameState> = {}): GameState {
  const members = lineup(skill, songStyle);
  const base = newGame({ seed: 42, scenarioId: 'first-steps', bandName: 'The Test Pilots', style: songStyle, cash: 5000, actionsPerHub: 2 });
  const withBand: GameState = { ...base, band: { ...base.band, members, chemistry: chemistryOf(members, BAND_RULES), hype: 20 }, ...over };
  const entry = STUDIO_RULES.catalogue.find((c) => c.style === songStyle)!;
  const owned = licenseSong(withBand, { songId: entry.id });
  expect(owned.error).toBeNull();
  return owned.state;
}

const venue = (id: string): GigVenue => R.venues.find((v) => v.id === id)!;
const PUB = 'dog-and-bucket';

describe('the venues', () => {
  it('opens pubs and clubs for the slice, and every venue has its words', () => {
    expect(openVenues(R).every((v) => v.tier === 'pub' || v.tier === 'club')).toBe(true);
    expect(openVenues(R).length).toBeGreaterThanOrEqual(6);
    for (const v of R.venues) { expect(v.name).not.toBe(v.id); expect(v.blurb.length).toBeGreaterThan(0); }
  });

  it('turns a game venue into the music system\'s venue shape', () => {
    const v = venue('cellar-door');
    expect(toMusicVenue(v)).toEqual({ id: 'cellar-door', name: v.name, crowd: v.crowdStyleWeights, openness: v.openness });
  });
});

describe('the style badge', () => {
  it('matches the reviewGig mismatch bands for every venue and style', () => {
    let seen = { greatFit: 0, risky: 0, clash: 0 };
    for (const v of R.venues) {
      for (const style of STYLES) {
        const { badge, mismatch } = styleBadge(style, v, R);
        const review = reviewGig({ plan: { style, stats: {} }, venue: toMusicVenue(v) });
        expect(mismatch).toBeCloseTo(review.mismatch, 2);
        expect(review.flags.includes('styleClash')).toBe(badge === 'clash');
        expect(review.flags.includes('styleMismatch')).toBe(badge === 'risky');
        expect(review.flags.includes('styleClash') || review.flags.includes('styleMismatch')).toBe(badge !== 'greatFit');
        seen = { ...seen, [badge]: seen[badge] + 1 };
      }
    }
    // the content has all three kinds of night in it
    expect(seen.greatFit).toBeGreaterThan(0);
    expect(seen.risky).toBeGreaterThan(0);
    expect(seen.clash).toBeGreaterThan(0);
  });

  it('judges the style of the song that will be played, falling back to the band\'s style', () => {
    const s = game(60, 'pop');
    expect(forecast(s, venue('tin-roof'), 9, R).badge).toBe(styleBadge('pop', venue('tin-roof'), R).badge);
    const none = { ...s, songs: [], songInfo: {}, recordings: [], recordingInfo: {} };
    expect(forecast(none, venue('tin-roof'), 9, R).songId).toBeNull();
    expect(forecast(none, venue('tin-roof'), 9, R).badge).toBe(styleBadge(none.band.style, venue('tin-roof'), R).badge);
  });
});

describe('attendance and money', () => {
  it('grows with hype, shrinks with price and never passes the capacity', () => {
    const v = venue('cellar-door');
    expect(attendanceFor(60, v, 9, 0, R)).toBeGreaterThan(attendanceFor(10, v, 9, 0, R));
    expect(attendanceFor(30, v, 20, 0, R)).toBeLessThan(attendanceFor(30, v, 5, 0, R));
    expect(attendanceFor(100, v, 0, 1, R)).toBe(v.capacity);
    expect(attendanceFor(0, v, 40, -1, R)).toBeGreaterThanOrEqual(0);
  });

  it('a bigger room draws more people at the same standing', () => {
    expect(attendanceFor(40, venue('tin-roof'), 9, 0, R)).toBeGreaterThan(attendanceFor(40, venue('sticky-anchor'), 5, 0, R));
  });

  it('pays the fee and the band\'s share of the door, plus merch, less the night\'s costs', () => {
    const v = venue(PUB);
    const m = moneyFor(60, 5, 10, v, R);
    expect(m.fee).toBe(v.baseFee);
    expect(m.ticketIncome).toBe(Math.round(60 * 5 * v.ticketSplit));
    expect(m.merch).toBe(Math.round(60 * R.tiers.pub.merchPerHead));
    expect(m.net).toBe(m.fee + m.ticketIncome + m.merch - R.tiers.pub.costs);
    expect(moneyFor(60, 5, 0, v, R).merch).toBeLessThan(m.merch);
  });
});

describe('booking', () => {
  it('uses a Gigs action and records the date, venue and price', () => {
    const s = game();
    const res = bookGig(s, { venueId: PUB, price: 6 }, R);
    expect(res.error).toBeNull();
    expect(res.state.actionsLeft.gigs).toBe(s.actionsLeft.gigs - 1);
    expect(res.state.cash).toBe(s.cash);   // nothing is paid until the night is played
    expect(upcomingGigs(res.state)).toEqual([{ id: 'gig-w1-1', week: 1, kind: 'gig', venueId: PUB, price: 6 }]);
  });

  it('can book a few weeks ahead, but not further, nor in the past', () => {
    let s = game();
    s = { ...s, week: 5 };
    expect(bookGig(s, { venueId: PUB, price: 5, week: 7 }, R).error).toBeNull();
    expect(bookRefusal(s, { venueId: PUB, price: 5, week: 4 }, R)).toBe('badDate');
    expect(bookRefusal(s, { venueId: PUB, price: 5, week: 5 + R.bookAheadWeeks + 1 }, R)).toBe('badDate');
  });

  it('says why it can\'t', () => {
    const s = game();
    expect(bookRefusal(s, { venueId: 'nowhere', price: 5 }, R)).toBe('unknownVenue');
    expect(bookRefusal(s, { venueId: 'grand-parade', price: 5 }, R)).toBe('closedVenue');   // theatres are not open in the slice
    expect(bookRefusal(s, { venueId: PUB, price: 500 }, R)).toBe('badPrice');
    expect(bookRefusal(s, { venueId: PUB, price: Number.NaN }, R)).toBe('badPrice');
    expect(bookRefusal({ ...s, actionsLeft: { ...s.actionsLeft, gigs: 0 } }, { venueId: PUB, price: 5 }, R)).toBe('noActions');
    expect(bookRefusal({ ...s, songs: [], songInfo: {} }, { venueId: PUB, price: 5 }, R)).toBe('noSong');
    const resting = { ...s, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, resting: true })) } };
    expect(bookRefusal(resting, { venueId: PUB, price: 5 }, R)).toBe('noBand');
    const full = bookGig(bookGig(s, { venueId: PUB, price: 5 }, R).state, { venueId: PUB, price: 5 }, R).state;
    expect(bookRefusal({ ...full, actionsLeft: { ...full.actionsLeft, gigs: 5 } }, { venueId: PUB, price: 5 }, R)).toBe('weekFull');
    // a refusal leaves the state alone
    const refused = bookGig(s, { venueId: 'nowhere', price: 5 }, R);
    expect(refused.state).toBe(s);
  });

  it('leads with the best recording, else the song with the best hook', () => {
    const s = game(60, 'rock');
    expect(leadSong(s)!.recordingId).toBeUndefined();
    expect(leadSong(s)!.song.style).toBe('rock');
    expect(leadSong({ ...s, songs: [], songInfo: {} })).toBeNull();
  });
});

describe('cancelling a gig (g60)', () => {
  it('takes it off the diary for nothing, and only before it is played', () => {
    const s = bookGig(game(), { venueId: PUB, week: 1, price: 5 }).state;
    const b = s.bookings[0];
    const off = cancelGig(s, { bookingId: b.id });
    expect(off).toEqual({ ...s, bookings: [] });
    const played = { ...s, bookings: [{ ...b, result: { finalReviewOutOf10: 5 } as never }] };
    expect(cancelGig(played, { bookingId: b.id })).toBe(played);
    expect(cancelGig(s, { bookingId: 'nothing' })).toBe(s);
  });
});

describe('forecast', () => {
  it('shows a payout range that the night\'s real payout falls inside', () => {
    for (const id of ['sticky-anchor', PUB, 'cellar-door', 'tin-roof']) {
      for (const price of [3, 6, 12]) {
        const s0 = game(60, 'rock');
        const f = forecast(s0, venue(id), price, R);
        expect(f.payout.low).toBeLessThanOrEqual(f.payout.high);
        expect(f.attendance.low).toBeLessThanOrEqual(f.attendance.expected);
        expect(f.attendance.expected).toBeLessThanOrEqual(f.attendance.high);
        const booked = bookGig(s0, { venueId: id, price }, R);
        const played = playGig(booked.state, booked.state.bookings[0], R)!;
        expect(played.net).toBeGreaterThanOrEqual(f.payout.low);
        expect(played.net).toBeLessThanOrEqual(f.payout.high);
        expect(played.result.attendance).toBeGreaterThanOrEqual(f.attendance.low);
        expect(played.result.attendance).toBeLessThanOrEqual(f.attendance.high);
      }
    }
  });
});

/** A venue as demanding as the spec's arenas, but with a crowd that suits a rock band, so only playing matters. */
const DEMANDING: GigRules = { ...R, venues: [{ ...venue('last-orders'), id: 'demanding', demand: 0.9 }, ...R.venues] };

function playAt(skill: number, rules: GigRules, venueId: string, songStyle: StyleId = 'rock') {
  const s = game(skill, songStyle);
  const booked = bookGig(s, { venueId, price: 5 }, rules);
  expect(booked.error).toBeNull();
  return playGig(booked.state, booked.state.bookings[0], rules)!;
}

describe('playing the night', () => {
  it('a skill-35 band scores at least 4 points lower than a skill-90 band at demand 0.9', () => {
    const weak = playAt(35, DEMANDING, 'demanding');
    const strong = playAt(90, DEMANDING, 'demanding');
    expect(strong.result.finalReviewOutOf10 - weak.result.finalReviewOutOf10).toBeGreaterThanOrEqual(4);
    expect(strong.result.technicalScore).toBeGreaterThan(weak.result.technicalScore);
  });

  it('replays the same gig with an identical review', () => {
    const s = game(60, 'rock');
    const booked = bookGig(s, { venueId: 'cellar-door', price: 7 }, R).state;
    const a = playGig(booked, booked.bookings[0], R)!;
    const b = playGig(booked, booked.bookings[0], R)!;
    expect(b).toEqual(a);
    const again = playGig(JSON.parse(JSON.stringify(booked)) as GameState, booked.bookings[0], R)!;   // after a save and load
    expect(again).toEqual(a);
  });

  it('a different gig on a different night is a different performance', () => {
    const s = game(60, 'rock');
    const one = bookGig(s, { venueId: PUB, price: 5 }, R).state;
    const two = bookGig(one, { venueId: PUB, price: 5 }, R).state;
    const a = playGig(two, two.bookings[0], R)!;
    const b = playGig(two, two.bookings[1], R)!;
    expect(a.result).not.toEqual(b.result);
  });

  it('puts the maths and the words on the result', () => {
    const played = playAt(70, R, 'cellar-door');
    const r = played.result;
    expect(r.technicalScore).toBeGreaterThanOrEqual(0);
    expect(r.finalReviewOutOf10).toBeLessThanOrEqual(r.reviewCap);
    expect(r.netProfit).toBe(r.fee! + r.ticketIncome! + r.merch! - r.costs!);
    expect(played.net).toBe(r.netProfit);
    expect(en.reviewHeadlines.some((h) => h.id === r.headlineId)).toBe(true);
    expect(r.songId).toBeTruthy();
  });

  it('a clash caps the review below what a home crowd gives the same band', () => {
    const home = playAt(90, R, 'last-orders', 'rock');
    const clash = playAt(90, R, 'pressed-flower', 'metal');   // an indie club hearing metal
    expect(clash.result.reviewCap).toBeLessThan(home.result.reviewCap);
    expect(clash.result.flags).toContain('styleClash');
  });

  it('a hangover costs skill at the gig', () => {
    const s = game(70, 'rock');
    const sore = { ...s, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, nextGigPenalty: 25 })) } };
    const a = bookGig(s, { venueId: PUB, price: 5 }, R).state;
    const b = bookGig(sore, { venueId: PUB, price: 5 }, R).state;
    expect(playGig(b, b.bookings[0], R)!.result.technicalScore).toBeLessThanOrEqual(playGig(a, a.bookings[0], R)!.result.technicalScore);
  });

  it('a gig nobody can play is called off', () => {
    const s = game();
    const booked = bookGig(s, { venueId: PUB, price: 5 }, R).state;
    const resting = { ...booked, band: { ...booked.band, members: booked.band.members.map((m) => ({ ...m, resting: true })) } };
    expect(playGig(resting, resting.bookings[0], R)).toBeNull();
    const out = makeRunGigs(R)(resting, { ...WEEK, start: resting, events: [] });
    expect(out.events).toEqual([]);
    expect(out.state.cash).toBe(resting.cash);
  });
});

describe('the metal festival anchor', () => {
  /** The stretch tier: a festival whose crowd is the music system's own Metal festival. */
  const metalFest = MUSIC_VENUES.find((v) => v.id === 'metalFest')!;
  const STRETCH: GigRules = {
    ...R,
    openTiers: [...R.openTiers, 'festival'],
    venues: [
      ...R.venues,
      {
        id: metalFest.id, name: metalFest.name, blurb: '', tier: 'festival', capacity: 40000, demand: 0.2, baseFee: 5000,
        ticketSplit: 0.7, crowdStyleWeights: metalFest.crowd, openness: metalFest.openness,
      },
    ],
  };

  it('is closed until the stretch tier is enabled', () => {
    const s = game(100, 'pop');
    expect(bookRefusal(s, { venueId: 'metalFest', price: 20 }, R)).toBe('unknownVenue');
    expect(bookRefusal(s, { venueId: 'metalFest', price: 20 }, { ...R, venues: STRETCH.venues })).toBe('closedVenue');
    expect(bookRefusal(s, { venueId: 'metalFest', price: 20 }, STRETCH)).toBeNull();
  });

  it('caps a flawless pop band at 8.0 with a style clash', () => {
    const s = game(100, 'pop');
    const booked = bookGig(s, { venueId: 'metalFest', price: 20 }, STRETCH);
    expect(booked.error).toBeNull();
    const played = playGig(booked.state, booked.state.bookings[0], STRETCH)!;
    expect(played.result.technicalScore).toBeGreaterThanOrEqual(9);
    expect(played.result.reviewCap).toBe(8);
    expect(played.result.finalReviewOutOf10).toBe(8);
    expect(played.result.flags).toContain('styleClash');
    expect(forecast(booked.state, STRETCH.venues.find((v) => v.id === 'metalFest')!, 20, STRETCH).badge).toBe('clash');
  });
});

describe('headlines', () => {
  it('picks a line from the right score band, or about a flag the night raised', () => {
    for (let i = 0; i < 30; i++) {
      let n = i / 30;
      const id = pickHeadline(R, 2, [], () => n);
      expect(R.headlines.find((h) => h.id === id)?.band).toBe('bomb');
      n = 0;
      const flagged = pickHeadline(R, 8, ['styleClash'], () => 0);
      expect(R.headlines.find((h) => h.id === flagged)?.flag).toBe('style_clash');
    }
    expect(R.headlines.find((h) => h.id === pickHeadline(R, 9.5, [], () => 0.5))?.band).toBe('legend');
    // a flag the content has no lines for falls back to the band
    expect(R.headlines.find((h) => h.id === pickHeadline(R, 6, ['nerves'], () => 0))?.band).toBe('decent');
  });
});

describe('Advance Week', () => {
  it('g13a: a gig pays the venue fee the level sets, and the Gigs tab forecast agrees', () => {
    const s = game(70, 'rock', {});
    const pay = (level: 'easy' | 'normal' | 'hard') => {
      const rules = rulesFor('first-steps', level).gigs;
      const booked = bookGig(s, { venueId: 'cellar-door', price: 7 }, rules).state;
      const ctx: WeekContext = level === 'normal' ? WEEK : { ...WEEK, rules: rulesFor('first-steps', level) };
      const { state } = advanceWeek(booked, ctx);
      const fee = venueById(rules, 'cellar-door')!.baseFee;
      return { net: state.cash - booked.cash, fee, forecastFee: forecast(s, venueById(rules, 'cellar-door')!, 7, rules) };
    };
    const easy = pay('easy');
    const normal = pay('normal');
    const hard = pay('hard');
    const base = venueById(R, 'cellar-door')!.baseFee;
    expect(normal.fee).toBe(base);
    expect(easy.fee).toBe(Math.round(base * tuning.difficulty.easy.gigPay));
    expect(hard.fee).toBe(Math.round(base * tuning.difficulty.hard.gigPay));
    // the same night, so the cash differs by exactly the fee
    expect(easy.net - normal.net).toBe(easy.fee - normal.fee);
    expect(hard.net - normal.net).toBe(hard.fee - normal.fee);
    expect(easy.forecastFee).not.toEqual(normal.forecastFee);
  });

  it('plays this week\'s gig: cash, hype, the report, the events and moods', () => {
    const s = game(70, 'rock', {});
    const booked = bookGig(s, { venueId: 'cellar-door', price: 7 }, R).state;
    const expected = playGig(booked, booked.bookings[0], R)!;
    const { state, summary } = advanceWeek(booked, WEEK);

    const played = playedGigs(state);
    expect(played).toHaveLength(1);
    expect(played[0].result).toEqual(expected.result);

    const review = summary.events.find((e) => e.type === 'gigReview');
    expect(review).toMatchObject({ type: 'gigReview', bookingId: 'gig-w1-1', venueId: 'cellar-door' });
    const wages = booked.band.members.reduce((sum, m) => sum + m.weeklyWage, 0);
    expect(state.cash).toBe(booked.cash - wages - WEEK.tuning.overheadsPerWeek + expected.net);

    const hype = summary.events.filter((e) => e.type === 'hypeChange');
    const gigHype = hype.find((e) => e.type === 'hypeChange' && e.reason === 'gig');
    if (expected.result.hypeDelta !== 0) expect(gigHype).toMatchObject({ from: booked.band.hype, to: expected.hypeAfter });
    // after the gig, the weekly decay
    expect(state.band.hype).toBe(Math.max(0, expected.hypeAfter - WEEK.tuning.hypeDecayPerWeek));
    // the hangover is over
    expect(state.band.members.every((m) => !m.nextGigPenalty)).toBe(true);
  });

  it('does not play a gig booked for a later week, and plays it when its week comes', () => {
    const s = game(70, 'rock');
    const booked = bookGig(s, { venueId: PUB, price: 5, week: 2 }, R).state;
    const first = advanceWeek(booked, WEEK);
    expect(first.summary.events.some((e) => e.type === 'gigReview')).toBe(false);
    expect(upcomingGigs(first.state)).toHaveLength(1);
    const second = advanceWeek(first.state, WEEK);
    expect(second.summary.events.some((e) => e.type === 'gigReview')).toBe(true);
    expect(upcomingGigs(second.state)).toHaveLength(0);
    // a played gig is never played twice
    expect(playedGigs(advanceWeek(second.state, WEEK).state)).toHaveLength(1);
  });

  it('is the same on every run, and a state with no gigs is untouched by the step', () => {
    const s = game(70, 'rock');
    const booked = bookGig(s, { venueId: 'tin-roof', price: 9 }, R).state;
    expect(advanceWeek(booked, WEEK)).toEqual(advanceWeek(JSON.parse(JSON.stringify(booked)) as GameState, WEEK));
    const idle = makeRunGigs(R)(s, { ...WEEK, start: s, events: [] });
    expect(idle.state).toBe(s);
    expect(idle.events).toEqual([]);
  });

  it('a good night lifts the band\'s mood and a bad one drops it', () => {
    const good = playAt(95, R, 'last-orders');
    const bad = playAt(5, R, 'cellar-door', 'pop');
    expect(good.result.finalReviewOutOf10).toBeGreaterThan(bad.result.finalReviewOutOf10);
    const run = (skill: number, venueId: string, style: StyleId) => {
      const booked = bookGig(game(skill, style), { venueId, price: 5 }, R).state;
      return advanceWeek(booked, WEEK);
    };
    const before = (st: GameState) => st.band.members.reduce((sum, m) => sum + m.mood, 0);
    const goodWeek = run(95, 'last-orders', 'rock');
    const badWeek = run(5, 'cellar-door', 'pop');
    expect(before(goodWeek.state)).toBeGreaterThan(before(badWeek.state));
  });
});

describe('merch on a level with a merch table (g29)', () => {
  it('moneyFor keeps the flat per-head merch unless the level sells from stock', () => {
    const v = venue(PUB);
    const flat = moneyFor(200, 5, 6, v, R);
    expect(flat.merch).toBeGreaterThan(0);
    const stocked = moneyFor(200, 5, 6, v, { ...R, merch: { ...R.merch, stock: true } });
    expect(stocked.merch).toBe(0);
    expect(stocked.net).toBe(flat.net - flat.merch);
  });
});

// ---- g52: seasonal venues ----

describe('seasonal venues (g52)', () => {
  const XR = rulesFor('level-4', 'normal').gigs;
  const at = (week: number): GameState => ({ ...game(60, 'rock'), week });
  const try_ = (id: string, now: number, week: number) => bookRefusal(at(now), { venueId: id, price: 8, week }, XR);

  it('lists seasonal venues with their weeks, and leaves every other level\'s venues without any', () => {
    const bonfire = XR.venues.find((v) => v.id === 'bonfire-night')!;
    expect([bonfire.fromWeek, bonfire.toWeek]).toEqual([13, 13]);
    expect(XR.venues.filter((v) => v.fromWeek === undefined && v.toWeek === undefined).length).toBeGreaterThanOrEqual(2);
    for (const v of R.venues) expect(v.fromWeek === undefined && v.toWeek === undefined, v.id).toBe(true);
  });

  it('refuses a venue before its season, says when it opens, and then lets it be booked', () => {
    expect(try_('bonfire-night', 11, 12)).toBe('notOpenYet');
    expect(try_('bonfire-night', 11, 13)).toBeNull();
    expect(bookGig(at(11), { venueId: 'bonfire-night', price: 8, week: 13 }, XR).error).toBeNull();
    expect(bookGig(at(11), { venueId: 'bonfire-night', price: 8, week: 12 }, XR).error).toBe('notOpenYet');
  });

  it('is open through the whole of a multi-week season, and shut after it', () => {
    expect([16, 17, 18].map((w) => try_('shopping-grotto', 16, w))).toEqual(['notOpenYet', null, null]);
    expect(try_('shopping-grotto', 19, 19)).toBeNull();
    expect(try_('shopping-grotto', 20, 20)).toBe('seasonOver');
    expect(try_('lights-switch-on', 16, 17)).toBe('seasonOver');
  });

  it('hides a venue once its season is over, but keeps one that has not opened yet on the list', () => {
    const ids = (week: number) => listedVenues(week, XR).map((v) => v.id);
    expect(ids(1)).toContain('bonfire-night');
    expect(ids(13)).toContain('bonfire-night');
    expect(ids(14)).not.toContain('bonfire-night');
    expect(ids(14)).toContain('lights-switch-on');
    expect(ids(17)).not.toContain('lights-switch-on');
    expect(ids(19)).toContain('shopping-grotto');
    expect(ids(20)).not.toContain('shopping-grotto');
    expect(ids(1)).toContain('teatime-telly');
    expect(ids(20)).toContain('teatime-telly');
  });

  it('always has something to book on every week of the run', () => {
    for (let w = 1; w <= 20; w++) {
      const open = XR.venues.filter((v) => openVenues(XR).includes(v) && try_(v.id, w, w) === null);
      expect(open.length, `week ${w}`).toBeGreaterThanOrEqual(3);
    }
  });
});
