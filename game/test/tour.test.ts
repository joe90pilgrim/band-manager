// tour.test.ts -- g60: the tour on Final World Tour; g72: and the one on Rags to Riches, which can be stopped after any leg. The tests check the rules; the numbers they need are made up here or
// read from the rules, never copied from tuning.json.

import { describe, it, expect } from 'vitest';
import { objectiveLines } from '../src/components/objectives';
import { startingGame } from '../src/screens/Band';
import { buildCards } from '../src/screens/WeekSummary';
import tuning from '../src/content/tuning.json';
import level from '../src/content/scenarios/world-tour.json';
import text from '../src/content/scenarios/world-tour.en.json';
import rags from '../src/content/scenarios/rags.json';
import ragsText from '../src/content/scenarios/rags.en.json';
import { validateScenario, validateTour, validateTourText } from '../src/content/schema';
import { advanceWeek, type WeekContext } from '../src/sim/advanceWeek';
import { availableMembers, giftMember, restMember, trainMember } from '../src/sim/band';
import { rulesFor } from '../src/sim/difficulty';
import type { WeekEvent } from '../src/sim/events';
import { bookGig, bookRefusal, cancelGig, playGig } from '../src/sim/gigs';
import { bookLesson } from '../src/sim/lessons';
import { bookSession } from '../src/sim/studio';
import {
  awayLeg, bookLeg, canStillFinish, homeWeek, isOnTour, latestStart, legAccounts, legClosed, legDates, legsDone, legEnd, legRefusal, nextLeg, pullRefusal, pullShow,
  refundShare, roomForecasts, roomFit, startWeeks, tiredForecast, tourAccounts, tourOver, tourTotal, tourVenueId, weeksToBook,
  type LegPlan, type TourRules,
} from '../src/sim/tour';
import { applyAction } from '../src/state/store';
import { createSaves, memoryBackend } from '../src/state/save';
import type { BandMember, GameState, TourLeg } from '../src/state/types';
import { POLICIES, botWeek, envFor, levelById, playRun, weekContextFor } from '../tools/bots';

const LEVEL = 'level-5';
const withCrew = weekContextFor('normal', levelById(LEVEL));
const real = rulesFor(LEVEL, 'normal');
// g61: these are the tour's own rules, so the crew is left out here (test/crew.test.ts has it)
const TOUR: TourRules = { ...real.tour!, crew: undefined };
const base: WeekContext = { ...withCrew, rules: { ...withCrew.rules!, tour: TOUR, crew: undefined } };
/** the level's tour, with whatever a test needs changed */
const ctxWith = (tour: Partial<TourRules>, over: object = {}): WeekContext =>
  ({ ...base, rules: { ...base.rules!, tour: { ...base.rules!.tour!, ...tour }, ...over } });
/** nobody puts their back out unless a test asks */
const ctx = ctxWith({ back: { ...TOUR.back, chance: 0 } });
const GIGS = real.gigs;
const both = { tour: TOUR, gigs: GIGS };

const start = (over: Partial<GameState> = {}): GameState => ({ ...startingGame(7, { levelId: LEVEL }), cash: 200000, ...over });
const plan = (over: Partial<LegPlan> = {}): LegPlan => ({ start: 2, room: 'club', pace: 2, ...over });
const booked = (s: GameState = start(), over: Partial<LegPlan> = {}): GameState => {
  const r = bookLeg(s, plan({ start: s.week + 1, ...over }), both);
  expect(r.error).toBeNull();
  return r.state;
};
const of = <T extends WeekEvent['type']>(events: readonly WeekEvent[], type: T) => events.filter((e): e is Extract<WeekEvent, { type: T }> => e.type === type);
/** plays weeks, keeping everybody content so only the tour matters */
const play = (s: GameState, weeks: number, c: WeekContext = ctx): { s: GameState; events: WeekEvent[] } => {
  const events: WeekEvent[] = [];
  for (let i = 0; i < weeks && !s.outcome; i++) {
    const r = advanceWeek({ ...s, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, mood: 75 })) } }, c);
    s = r.state;
    events.push(...r.summary.events);
  }
  return { s, events };
};
/** away on the first leg, in its first week */
const away = (over: Partial<LegPlan> = {}, s: GameState = start()): GameState => play(booked(s, over), 1).s;
/** every leg but the last \`left\` already played, and home */
const legsPlayed = (n: number, lastWeek: number): TourLeg[] =>
  TOUR.legs.slice(0, n).map((l, i) => ({ id: l.id, start: lastWeek - n + 1 + i, weeks: 1, room: 'club', pace: 1, travel: 0, wages: 0, done: true }));

describe('booking a leg', () => {
  it('takes the travel money and a Live action, and puts the shows in the diary', () => {
    const s = start();
    const next = booked(s, { start: 4, room: 'theatre' });
    const def = TOUR.legs[0];
    expect(s.cash - next.cash).toBe(def.cost);
    expect(s.actionsLeft.gigs - next.actionsLeft.gigs).toBe(TOUR.actions);
    expect(next.tour!.legs).toEqual([{ id: def.id, start: 4, weeks: def.weeks, room: 'theatre', pace: 2, travel: def.cost, paidWeek: s.week, wages: 0 }]);
    expect(nextLeg(next, TOUR)!.id).toBe(TOUR.legs[1].id);
  });
  it.each([1, 2])('lands %i show(s) in each week of the leg, at the size asked for', (pace) => {
    for (let i = 0; i < TOUR.legs.length; i++) {
      const def = TOUR.legs[i];
      const s = booked(start({ week: 10, tour: i > 0 ? { legs: legsPlayed(i, 9) } : undefined }), { start: 12, pace });
      const shows = s.bookings.filter((b) => b.tour?.leg === def.id);
      for (let w = 0; w < def.weeks; w++) expect(shows.filter((b) => b.week === 12 + w).length, `${def.id} week ${w}`).toBe(pace);
      expect(shows.length).toBe(def.weeks * pace);
      for (const b of shows) expect(b.venueId).toBe(tourVenueId(def.id, b.tour!.stop, 'club'));
      const dates = legDates(s, s.tour!.legs[i], TOUR);
      // the travel lines join the places they really go between
      expect(dates.map((d) => d.travel)).toEqual(dates.map((d, k) => (k === 0 ? '' : pace === 1 ? def.stops[d.stop].skip : def.stops[d.stop].hop)));
      for (const d of dates.slice(1)) expect(d.travel, `${def.id} ${d.def.city}`).not.toBe('');
    }
  });
  it('says why it can\'t', () => {
    const s = start();
    const why = (x: GameState, over: Partial<LegPlan> = {}) => legRefusal(x, plan(over), TOUR);
    expect(why(s)).toBeNull();
    expect(why({ ...s, outcome: { result: 'lost', cause: 'timeout', week: 1 } })).toBe('gameOver');
    expect(legRefusal(s, plan(), undefined)).toBe('notTour');
    expect(why({ ...s, tour: { legs: legsPlayed(4, 1) } })).toBe('allBooked');
    expect(why(booked(s), { start: 5 })).toBe('legBooked');
    expect(why(s, { start: 1 })).toBe('badWeek');
    expect(why(s, { start: 1 + TOUR.aheadWeeks })).toBeNull();
    expect(why(s, { start: 2 + TOUR.aheadWeeks })).toBe('badWeek');
    expect(why(s, { room: 'stadium' as never })).toBe('badRoom');
    expect(why(s, { pace: 3 })).toBe('badPace');
    expect(why({ ...s, songs: [], recordings: [] })).toBe('noSong');
    expect(why({ ...s, actionsLeft: { ...s.actionsLeft, gigs: TOUR.actions - 1 } })).toBe('noActions');
    expect(why({ ...s, cash: TOUR.legs[0].cost - 1 })).toBe('noCash');
    const late = latestStart(s, TOUR);
    expect(why({ ...s, week: late - 1 }, { start: late })).toBeNull();
    expect(why({ ...s, week: late - 1 }, { start: late + 1 })).toBe('tooLate');
    // a refused booking changes nothing
    expect(bookLeg({ ...s, cash: 0 }, plan(), both).state.tour).toBeUndefined();
  });
  it('home gigs in those weeks have to be cancelled first, and then it books', () => {
    const at = GIGS.venues[0].id;
    let s = bookGig(start(), { venueId: at, week: 3, price: 5 }, GIGS).state;
    const gig = s.bookings[0];
    expect(legRefusal(s, plan({ start: 2 }), TOUR)).toBe('clash');
    expect(legRefusal(s, plan({ start: 4 }), TOUR)).toBeNull();
    const cash = s.cash;
    s = cancelGig(s, { bookingId: gig.id });
    expect([s.bookings.length, s.cash]).toEqual([0, cash]);
    expect(legRefusal(s, plan({ start: 2 }), TOUR)).toBeNull();
    const b = booked(s);
    expect(cancelGig(b, { bookingId: b.bookings[0].id }), 'a tour show is pulled, not cancelled').toBe(b);
  });
  it('the next leg can go straight on, booked in the last week of the one before', () => {
    let s = away();
    expect(legRefusal(s, plan({ start: 4 }), TOUR)).toBe('legBooked');
    s = play(s, 1).s;
    expect([s.week, legEnd(awayLeg(s)!)]).toEqual([3, 3]);
    s = booked(s);
    expect(s.tour!.legs[1].start).toBe(4);
    expect(homeWeek(s)).toBe(4 + TOUR.legs[1].weeks);
    expect(isOnTour(play(s, 1).s)).toBe(true);
  });
  it('the forecast for a night falls between its worst and best crowds, and bigger rooms want better bands', () => {
    for (const f of roomForecasts(start(), both)) { expect(f.low).toBeLessThanOrEqual(f.night); expect(f.high).toBeGreaterThanOrEqual(f.night); }
    const needs = TOUR.rooms.map((r) => r.needs);
    expect([...needs].sort((a, b) => a - b)).toEqual(needs);
    const [club] = TOUR.rooms;
    expect([roomFit(club.needs - 1, club, TOUR), roomFit(club.needs, club, TOUR), roomFit(club.needs + TOUR.easyFrom, club, TOUR)]).toEqual(['no', 'just', 'easy']);
  });
});

describe('while they\'re away', () => {
  const s = away();
  const m = s.band.members[0];
  it('there\'s no rest, training, lesson, recording or home gig', () => {
    expect(isOnTour(s)).toBe(true);
    expect(restMember(s, { memberId: m.id }, real.band).error).toBe('onTour');
    expect(trainMember(s, { memberId: m.id }, real.band).error).toBe('onTour');
    expect(bookLesson(s, { memberId: m.id, teacherId: real.lessons!.teachers[0].id }, real.lessons).error).toBe('onTour');
    expect(bookSession(s, { songId: s.songs[0].id, tier: 'garage' }, undefined, real.band).error).toBe('onTour');
    expect(bookGig(s, { venueId: GIGS.venues[0].id, week: s.week, price: 5 }, GIGS).error).toBe('onTour');
    // not even one for the week they're home, until they are
    expect(bookRefusal(s, { venueId: GIGS.venues[0].id, week: homeWeek(s)!, price: 5 }, GIGS)).toBe('onTour');
  });
  it('a leg still to come keeps its own weeks clear, and no others', () => {
    const later = booked(start(), { start: 3 });
    const why = (week: number) => bookRefusal(later, { venueId: GIGS.venues[0].id, week, price: 5 }, GIGS);
    expect([why(1), why(2), why(3)]).toEqual([null, null, 'onTour']);
  });
  it('a gift still works, and so does everything once they\'re home', () => {
    expect(giftMember(s, { memberId: m.id, giftId: real.band.gifts[0].id }, real.band).error).toBeNull();
    const home = play(s, TOUR.legs[0].weeks).s;
    expect(isOnTour(home)).toBe(false);
    expect(restMember(home, { memberId: m.id }, real.band).error).toBeNull();
    expect(bookRefusal(home, { venueId: GIGS.venues[0].id, week: home.week, price: 5 }, GIGS)).toBeNull();
  });
  it('a gig at a tour venue can\'t be booked from the gig list', () => {
    expect(bookRefusal(start(), { venueId: tourVenueId(TOUR.legs[0].id, 0, 'club'), week: 1, price: 5 }, GIGS)).toBe('unknownVenue');
  });
  it('the deck knows, for exactly the weeks they\'re away', () => {
    let g = booked(start(), { start: 3 });
    const seen: boolean[] = [];
    for (let i = 0; i < 5; i++) { seen.push(g.decisionFlags?.onTour === true); g = play(g, 1).s; }
    expect(seen).toEqual([false, false, true, true, false]);
  });
});

describe('refunds', () => {
  const rule = { from: 5, all: 1 };
  it.each([[1, 1], [0.3, 1], [3, 0.5], [5, 0], [8, 0]])('a show reviewed %d gives back %d of the ticket money', (score, share) => {
    expect(refundShare(score, rule)).toBe(share);
  });
  it('comes off a tour show\'s ticket money, never the fee, and never happens at home', () => {
    const s = { ...away({ room: 'theatre' }), week: 2 };
    const bad = { ...s, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, skill: 5 })) } };
    const show = bad.bookings.find((b) => b.tour)!;
    const r = playGig(bad, show, GIGS)!.result;
    expect(r.finalReviewOutOf10).toBeLessThan(rule.from);
    expect(r.refund).toBe(Math.round(r.ticketIncome! * refundShare(r.finalReviewOutOf10, TOUR.refund)));
    expect(r.netProfit).toBe(r.fee! + r.ticketIncome! + r.merch! - r.costs! - r.refund!);
    const { tour: _, ...atHome } = show;
    expect(playGig(bad, atHome, GIGS)!.result.refund).toBeUndefined();
    expect(text.tour.reports.map((h) => h.id)).toContain(r.headlineId);
  });
});

describe('tiredness', () => {
  it.each([1, 2])('ends up just where the booking screen said, at %i show(s) a week', (pace) => {
    const s = start({ week: 5 });
    const said = tiredForecast(s, { tour: TOUR, band: real.band }, { start: 7, pace });
    let g = booked(s, { start: 7, pace });
    expect(tiredForecast(g, { tour: TOUR, band: real.band })).toEqual(said);
    g = play(g, legEnd(g.tour!.legs[0]) - s.week + 1).s;
    for (const r of said) expect(g.band.members.find((m) => m.id === r.memberId)!.stamina, r.memberId).toBe(r.to);
  });
  it('further away is harder work', () => {
    const at = (i: number) => tiredForecast(start({ tour: i > 0 ? { legs: legsPlayed(i, 0) } : undefined }), { tour: { ...TOUR, legs: TOUR.legs.map((l) => ({ ...l, weeks: 1 })) }, band: real.band }, { start: 2, pace: 1 })[0].to;
    expect(at(3)).toBeLessThan(at(0));
  });
});

describe('a bad back', () => {
  const sure = ctxWith({ back: { below: 101, chance: 1 } });
  const never = ctxWith({ back: { below: 0, chance: 1 } });
  it('only goes below the line, on tour, with weeks of the leg still to go', () => {
    expect(of(play(booked(), 5, never).events, 'backOut')).toEqual([]);
    const all = play(booked(), 5, sure).events;
    // once each, at the end of the first week away, and not in the last one
    expect(of(all, 'backOut').map((e) => e.memberId).sort()).toEqual(start().band.members.map((m) => m.id).sort());
    expect(of(play(start(), 3, sure).events, 'backOut')).toEqual([]);
  });
  it('misses the rest of the leg, doesn\'t get worse, and is fine when they\'re home', () => {
    const s = away();
    const [first] = s.band.members;
    const worn = { ...s, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, stamina: m.id === first.id ? 5 : 90 })) } };
    const c = ctxWith({ back: { below: 15, chance: 1 } });
    const a = play(worn, 1, c);
    expect(of(a.events, 'backOut')).toEqual([expect.objectContaining({ memberId: first.id, homeWeek: legEnd(s.tour!.legs[0]) + 1, misses: 2 })]);
    expect(a.s.tour!.legs[0].out).toEqual([first.id]);
    expect(availableMembers(a.s).map((m) => m.id)).not.toContain(first.id);
    const at = a.s.band.members[0].stamina;
    const b = play(a.s, 1, c);
    expect(b.s.band.members[0].stamina).toBe(at);
    expect(isOnTour(b.s)).toBe(false);
    expect(availableMembers(b.s).map((m) => m.id)).toContain(first.id);
  });
  it('is the same every time', () => {
    const c = ctxWith({ back: { below: 101, chance: 0.5 } });
    const run = () => of(play(booked(), 4, c).events, 'backOut');
    expect(run()).toEqual(run());
  });
});

describe('pulling a show', () => {
  it('costs the fee and some hype, takes it off the diary, and gives everybody a night off', () => {
    const s = away();
    const show = s.bookings.find((b) => b.week === 3)!;
    const r = pullShow(s, { bookingId: show.id }, TOUR);
    expect(r.error).toBeNull();
    expect(s.cash - r.state.cash).toBe(TOUR.pull.fee);
    expect(r.state.band.hype).toBe(Math.max(0, s.band.hype - TOUR.pull.hype));
    expect(r.state.bookings).not.toContain(show);
    expect(r.state.tour!.legs[0].pulled).toEqual([{ stop: show.tour!.stop, fee: TOUR.pull.fee }]);
    const end = (x: GameState) => tiredForecast(x, { tour: TOUR, band: real.band }).map((m) => m.to);
    end(r.state).forEach((to, i) => expect(to).toBeGreaterThan(end(s)[i]));
    expect(end(play(r.state, 2).s)).toEqual(end(r.state));
  });
  it('says why it can\'t', () => {
    const s = away();
    const show = s.bookings.find((b) => b.tour)!;
    const why = (x: GameState, bookingId = show.id) => pullRefusal(x, { bookingId }, TOUR);
    expect(why(s)).toBeNull();
    expect(why({ ...s, outcome: { result: 'lost', cause: 'timeout', week: 2 } })).toBe('gameOver');
    expect(pullRefusal(s, { bookingId: show.id }, undefined)).toBe('notTour');
    expect(why(s, 'nothing')).toBe('noShow');
    expect(why(play(s, 1).s)).toBe('noShow');
    expect(why(booked())).toBe('notAway');
    expect(why({ ...s, cash: TOUR.pull.fee - 1 })).toBe('noCash');
  });
});

describe('the accounts', () => {
  it('add up line by line, and match what the cash did', () => {
    const s = away({ room: 'theatre' });
    const pulled = pullShow(s, { bookingId: s.bookings[3].id }, TOUR).state;
    const { s: home, events } = play(pulled, 2);
    const a = legAccounts(home, home.tour!.legs[0]);
    const shows = home.bookings.filter((b) => b.tour).map((b) => b.result!);
    const sum = (f: (r: (typeof shows)[number]) => number | undefined) => shows.reduce((n, r) => n + (f(r) ?? 0), 0);
    const wages = s.band.members.reduce((n, m) => n + m.weeklyWage, 0);
    expect(a.shows).toBe(3);
    expect(a.tickets).toBe(sum((r) => r.fee) + sum((r) => r.ticketIncome) - sum((r) => r.costs));
    expect(a.merch).toBe(sum((r) => r.merch));
    expect(a.refunds).toBe(sum((r) => r.refund));
    expect(a.travel).toBe(TOUR.legs[0].cost);
    expect(a.pulled).toBe(TOUR.pull.fee);
    expect(a.wages).toBe(wages * TOUR.legs[0].weeks);
    expect(a.total).toBe(a.tickets + a.merch - a.refunds - a.travel - a.pulled - a.wages);
    expect(of(events, 'tourMoney')).toEqual([expect.objectContaining({ legId: TOUR.legs[0].id, accounts: a, tourTotal: a.total })]);
  });
  it('count nothing from home, and every leg together makes the tour', () => {
    const s = start();
    const gig = bookGig(s, { venueId: GIGS.venues[0].id, week: 1, price: 5 }, GIGS).state;
    expect(tourTotal(play(gig, 1).s)).toBe(0);
    const two = play(booked(play(away(), 2).s), 3).s;
    expect(two.tour!.legs.length).toBe(2);
    expect(tourAccounts(two).total).toBe(two.tour!.legs.reduce((n, l) => n + legAccounts(two, l).total, 0));
  });
});

describe('the end of the tour', () => {
  const last = TOUR.legs.length - 1;
  /** the last leg about to be booked, with the tour \`money\` up or down so far */
  const nearly = (money: number, week = 12): GameState => {
    const legs = legsPlayed(last, week - 1);
    legs[0].travel = -money;
    return start({ week, tour: { legs } });
  };
  it('won in the week the last leg ends, with the tour in profit', () => {
    const s = nearly(1e6);
    const { s: end } = play(booked(s), 1 + TOUR.legs[last].weeks);
    expect(tourOver(end, TOUR)).toBe(true);
    expect(end.outcome).toMatchObject({ result: 'won', cause: 'objective', week: 12 + TOUR.legs[last].weeks });
    expect(end.objectives['tour-profit']).toEqual({ progress: tourTotal(end), done: true });
  });
  it('lost there and then if it ends at a loss, whatever is in the bank', () => {
    const { s: end } = play(booked(nearly(-1e6)), 1 + TOUR.legs[last].weeks);
    expect(end.cash).toBeGreaterThan(0);
    expect(end.outcome).toMatchObject({ result: 'lost', cause: 'tourLoss', week: 12 + TOUR.legs[last].weeks });
  });
  it('is not decided while there are legs to play', () => {
    expect(play(nearly(1e6), 2).s.outcome).toBeUndefined();
    expect(play(nearly(-1e6), 2).s.outcome).toBeUndefined();
  });
  it('lost on time in the first week the legs left can\'t fit, and not before', () => {
    const s = start({ week: latestStart(start(), TOUR) - 1 });
    // still time to book for next week, so this week is fine if they do
    expect(canStillFinish(s, TOUR, s.week)).toBe(true);
    expect(play(booked(s), 1).s.outcome).toBeUndefined();
    expect(play(s, 1).s.outcome).toMatchObject({ result: 'lost', cause: 'timeout', week: s.week });
    expect(play({ ...s, week: s.week - 1 }, 1).s.outcome).toBeUndefined();
  });
  it('going round with no breaks finishes in the level\'s last week', () => {
    let s = start({ week: latestStart(start(), TOUR) - 1, band: { ...start().band, hype: 90 } });
    s = { ...s, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, skill: 90, stamina: 100 })) } };
    while (!s.outcome) {
      if (legRefusal(s, plan({ start: s.week + 1 }), TOUR) === null) { expect(startWeeks(s, TOUR)[0]).toBe(s.week + 1); s = booked(s, { room: 'theatre' }); }
      s = play({ ...s, cash: 200000, actionsLeft: { ...s.actionsLeft, gigs: 2 } }, 1).s;
    }
    expect(weeksToBook(s, TOUR)).toBe(0);
    expect(s.outcome).toMatchObject({ result: 'won', week: level.turnLimitWeeks });
  });
});

describe('saving', () => {
  it('mid-leg gives the same game back, which plays on the same', async () => {
    const a = away();
    const s = pullShow(a, { bookingId: a.bookings[3].id }, TOUR).state;
    const saves = createSaves(memoryBackend());
    await saves.save('slot1', s);
    const got = await saves.load('slot1');
    const loaded = (got as { state: GameState }).state;
    expect(loaded).toEqual(s);
    expect(play(loaded, 3).s).toEqual(play(s, 3).s);
  });
});

describe('a tour they can stop anywhere (g72, Rags to Riches)', () => {
  const RAGS = 'level-6';
  const LAST = rags.turnLimitWeeks;
  const own = rulesFor(RAGS, 'normal');
  const tour = own.tour!;
  const lvl = weekContextFor('normal', levelById(RAGS));
  /** the level as it is, with nobody putting their back out */
  const calm: WeekContext = { ...lvl, rules: { ...lvl.rules!, tour: { ...tour, back: { ...tour.back, chance: 0 } } } };
  const JOBS = ['vocals', 'guitar', 'bass', 'drums', 'keys'] as const;
  const person = (role: (typeof JOBS)[number]): BandMember => ({
    id: `m-${role}`, name: `Test ${role}`, role, primaryStyle: 'rock', skill: 60, starQuality: 40, ego: 20, stamina: 95, mood: 70, weeklyWage: 50, traits: [], favoriteGift: 'x',
  });
  /** a band of `size` with one of World Tour's songs, and money */
  const band = (over: Partial<GameState> = {}, size = 4): GameState => {
    const s = startingGame(7, { levelId: RAGS });
    const { songs, songInfo, recordings, recordingInfo } = start();
    return { ...s, cash: 200000, songs, songInfo, recordings, recordingInfo, band: { ...s.band, hype: 30, members: JOBS.slice(0, size).map(person) }, ...over } as GameState;
  };
  const why = (s: GameState, over: Partial<LegPlan> = {}) => legRefusal(s, plan({ start: s.week + 1, ...over }), tour);
  const go = (s: GameState, over: Partial<LegPlan> = {}): GameState => {
    const r = bookLeg(s, plan({ start: s.week + 1, ...over }), { tour, gigs: own.gigs });
    expect(r.error).toBeNull();
    return r.state;
  };
  const on = (s: GameState, weeks: number) => play(s, weeks, calm);
  /** the first `n` legs played, home at the start of `week` */
  const done = (n: number, week: number): Pick<GameState, 'week' | 'tour'> => ({ week, tour: { legs: legsPlayed(n, week - 1) } });
  const longest = (n: number) => tour.legs.slice(0, n).reduce((w, l) => w + l.weeks, 0);

  it.each([0, 1, 2, 3, 4])('%i leg(s) and no more, and the level carries on to its last week', (legs) => {
    let s = band();
    for (let i = 0; i < legs; i++) s = on(go(s), 1 + tour.legs[i].weeks).s;
    expect([legsDone(s), s.week, s.outcome]).toEqual([legs, 1 + legs + longest(legs), undefined]);
    expect(isOnTour(s)).toBe(false);
    if (legs === 0) expect(s.tour).toBeUndefined();
    // at home everything's open again, and with all four done there's nothing more to book
    expect(restMember(s, { memberId: s.band.members[0].id }, own.band).error).toBeNull();
    expect(why(s)).toBe(legs === 4 ? 'allBooked' : null);
    const end = on({ ...s, week: LAST }, 1).s;
    expect(end.outcome).toMatchObject({ result: 'lost', cause: 'timeout', week: LAST });
  });
  it('a leg can be booked when the later ones no longer fit, up to the last week it fits itself', () => {
    for (let i = 0; i < tour.legs.length; i++) {
      const last = LAST - tour.legs[i].weeks + 1;
      const s = band(done(i, last - 1));
      expect(latestStart(s, tour), tour.legs[i].id).toBe(last);
      expect(why(s, { start: last }), tour.legs[i].id).toBeNull();
      expect(why(s, { start: last + 1 }), tour.legs[i].id).toBe('tooLate');
      expect(legEnd(go(s).tour!.legs[i])).toBe(LAST);
      // a week later there's no week it could go in
      expect(legClosed({ ...s, week: last }, tour), tour.legs[i].id).toBe('tooLate');
    }
    // the first leg on its own goes far later than all four would
    expect(latestStart(band(), tour)).toBeGreaterThan(latestStart(band(), { ...tour, stopAnywhere: false }));
    // no limit in free play
    expect(latestStart({ ...band(), freePlay: true }, tour)).toBe(Infinity);
  });
  it('running out of time for a leg doesn\'t end the level, and one that ends in the last week is played out', () => {
    expect(on(band({ week: LAST - 1 }), 1).s.outcome).toBeUndefined();
    expect(on(band(done(2, LAST - 1)), 1).s.outcome).toBeUndefined();
    const s = on(go(band({ week: LAST - 2 })), 3).s;
    expect(legsDone(s)).toBe(1);
    expect(s.outcome).toMatchObject({ cause: 'timeout', week: LAST });
  });
  it('a tour that loses money only costs money', () => {
    const s = on({ ...go(band()), cash: 5e6 }, 1).s;
    const dear = { ...s, tour: { legs: [{ ...s.tour!.legs[0], travel: 1e6 }] } };
    const { s: home, events } = on(dear, 2);
    expect(of(events, 'tourMoney')[0].tourTotal).toBeLessThan(0);
    expect(home.outcome).toBeUndefined();
    // nor does losing money on all four
    let all = band(done(3, 12));
    all.tour!.legs[0].travel = 1e6;
    all = on(go(all), 1 + tour.legs[3].weeks).s;
    expect([tourOver(all, tour), tourTotal(all) < 0, all.outcome]).toEqual([true, true, undefined]);
    // and a profit doesn't win it
    const rich = band(done(3, 12));
    rich.tour!.legs[0].travel = -1e6;
    expect(on(go(rich), 1 + tour.legs[3].weeks).s.outcome).toBeUndefined();
  });
  it('running out of cash on the road still ends the game', () => {
    const s = on(go(band()), 1).s;
    expect(on({ ...s, cash: -1e6 }, 1).s.outcome).toMatchObject({ result: 'lost', cause: 'bankrupt', week: s.week });
  });
  it('needs a band of three to book, at home or going straight on', () => {
    for (const n of [1, 2]) { expect(why(band({}, n)), `${n}`).toBe('fewMembers'); expect(legClosed(band({}, n), tour)).toBe('fewMembers'); }
    expect(why(band({}, 3))).toBeNull();
    const lastWeek = on(go(band({}, 3)), 2).s;
    expect(why(lastWeek)).toBeNull();
    expect(why({ ...lastWeek, band: { ...lastWeek.band, members: lastWeek.band.members.slice(1) } })).toBe('fewMembers');
    expect(bookLeg(band({}, 2), plan(), { tour, gigs: own.gigs }).state.tour).toBeUndefined();
  });
  it('needs no crew, and shuts the studio, training, rest and home gigs while they\'re away', () => {
    expect(own.crew).toBeUndefined();
    const s = on(go(band()), 1).s;
    const m = s.band.members[0];
    const at = own.gigs.venues[0].id;
    expect(restMember(s, { memberId: m.id }, own.band).error).toBe('onTour');
    expect(trainMember(s, { memberId: m.id }, own.band).error).toBe('onTour');
    expect(bookSession(s, { songId: s.songs[0].id, tier: 'garage' }, undefined, own.band).error).toBe('onTour');
    expect(bookRefusal(s, { venueId: at, week: s.week, price: 5 }, own.gigs)).toBe('onTour');
    expect(of(on(s, 1).events, 'gigReview').length).toBe(2);
  });
  it('saves mid-leg, with somebody waiting for them to come home, and plays on the same', async () => {
    const away = { ...on(go(band()), 1).s, adverts: { running: [], applicants: [], seen: [], joining: [person('keys')] } };
    const saves = createSaves(memoryBackend());
    await saves.save('slot1', away);
    const loaded = ((await saves.load('slot1')) as { state: GameState }).state;
    expect(loaded).toEqual(away);
    const next = on(loaded, 3).s;
    expect(next).toEqual(on(away, 3).s);
    expect(next.band.members.map((m) => m.role)).toEqual(['vocals', 'guitar', 'bass', 'drums', 'keys']);
  });
  it('has the same legs as World Tour, words of its own, and no way to lose on the money', () => {
    expect(rags.tour.legs.map((l) => [l.id, l.weeks])).toEqual(level.tour.legs.map((l) => [l.id, l.weeks]));
    expect(validateScenario(rags)).toEqual([]);
    expect('tourLoss' in rags.loseKeys).toBe(false);
    expect(validateTour({ ...tuning.tour, stopAnywhere: undefined }).length).toBe(1);
    expect(validateTourText(ragsText.tour)).toEqual([]);
    for (const role of JOBS) expect(ragsText.tour.backs[role], role).toBeTruthy();
    const used = [...text.tour.reports.map((r) => r.text), ...text.tour.refundQuotes];
    for (const line of [...ragsText.tour.reports.map((r) => r.text), ...ragsText.tour.refundQuotes]) expect(used).not.toContain(line);
    expect(JSON.stringify(ragsText.tour)).not.toMatch(/farewell/i);
  });
  it('the bots can go for one leg, for more, or not at all', () => {
    const env = envFor(levelById(RAGS), 'normal');
    /** legs played by the end, with money and rest never the reason not to go */
    const legs = (bot: 'balanced' | 'oneLeg' | 'everyLeg'): number => {
      let s = band();
      while (!s.outcome) {
        s = { ...s, cash: 200000, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, stamina: 95, mood: 75 })) } };
        s = advanceWeek(botWeek(s, POLICIES[bot], env), calm).state;
      }
      return legsDone(s);
    };
    expect(legs('balanced')).toBe(0);
    expect(legs('oneLeg')).toBe(1);
    expect(legs('everyLeg')).toBeGreaterThan(1);
    // and one plays the real level through
    expect(playRun('oneLeg', 1, 'normal', RAGS).tour!.legs).toBeLessThanOrEqual(1);
  });
});

describe('elsewhere', () => {
  it('the store books, pulls and cancels', () => {
    const s = applyAction(start({ crew: ['manager'] }), { type: 'bookLeg', args: plan() });
    expect(s.tour!.legs.length).toBe(1);
    const on = play(s, 1).s;
    expect(applyAction(on, { type: 'pullShow', args: { bookingId: on.bookings[0].id } }).tour!.legs[0].pulled!.length).toBe(1);
  });
  it('no other level has a tour, or writes anything about one', () => {
    for (const id of ['first-steps', 'level-2', 'level-3', 'level-4']) {
      const r = rulesFor(id, 'normal');
      expect([r.tour, r.gigs.tour], id).toEqual([undefined, undefined]);
      expect(legRefusal(startingGame(3, { levelId: id }), plan(), r.tour)).toBe('notTour');
    }
  });
  it('the bots book the legs themselves', () => {
    for (const bot of ['balanced', 'cautious'] as const) expect(['objective', 'tourLoss', 'founderLeft', 'bankrupt'], bot).toContain(playRun(bot, 3, 'normal', LEVEL).cause);
  });
  it('the numbers and words are checked', () => {
    expect(validateTour(tuning.tour)).toEqual([]);
    expect(validateTour({ ...tuning.tour, refund: { from: 1, all: 5 } }).length).toBe(1);
    expect(validateTour({ ...tuning.tour, rooms: [] }).length).toBe(1);
    expect(validateTourText(text.tour)).toEqual([]);
    expect(validateTourText({ ...text.tour, reports: text.tour.reports.filter((r) => r.band !== 'poor') }).length).toBe(1);
    expect(validateScenario({ ...level, loseKeys: { ...level.loseKeys, tourLoss: undefined } })).toEqual([expect.stringContaining('loseKeys.tourLoss')]);
    for (const leg of level.tour.legs) expect((text.tour.legs as Record<string, { stops: unknown[] }>)[leg.id].stops.length, leg.id).toBe(leg.days.length);
    for (const m of start().band.members) expect((text.tour.backs as Record<string, unknown>)[m.id], m.id).toBeTruthy();
  });
});

describe('what the player is told', () => {
  it('opens the week review with the tour money once a leg ends, and only then', () => {
    const s = away({ pace: 1 });
    const cards = (before: GameState) => {
      const r = advanceWeek(before, ctx);
      return buildCards(r.summary, before, r.state).map((c) => c.id);
    };
    expect(cards(s)).not.toContain('tour');
    expect(cards({ ...s, week: legEnd(s.tour!.legs[0]) })[0]).toBe('tour');
  });
  it('has a card for a bad back', () => {
    const sure = ctxWith({ back: { ...TOUR.back, below: 101, chance: 1 } });
    const s = away();
    const r = advanceWeek(s, sure);
    expect(of(r.summary.events, 'backOut').length).toBeGreaterThan(0);
    expect(buildCards(r.summary, s, r.state).map((c) => c.id)).toContain('backs');
  });
  it('counts legs and tour money on the brief, not the bank balance', () => {
    const goal = { id: 'tour-profit', kind: 'TOUR_PROFIT', target: 0 } as unknown as Parameters<typeof objectiveLines>[1];
    const s = start({ tour: { legs: legsPlayed(2, 9) }, bookings: [] });
    expect(objectiveLines(s, goal)!.long).toBe(`2 of ${TOUR.legs.length} legs done, £0 so far`);
  });
});
