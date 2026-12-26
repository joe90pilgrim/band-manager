// tour.ts -- g60: tours that take the band away for weeks, on levels that switch them on ("tour": { "on": true } in their
// tuningOverrides, with the legs in the level's file; Final World Tour).
//
// The legs go in a fixed order. Booking one takes a Live action and the travel money up front, and picks when to set off,
// the size of room and one or two shows a week. The next leg can be booked once the band is home, or in the last week of
// the one before (going straight on). While they're away there's no studio, lessons, rest or home gigs.
//
// A show is an ordinary gig booking (marked `tour`) at one of the leg's venues, so sim/gigs.ts plays and reviews it. What is
// different: a show reviewed under `refund.from` gives back a share of its ticket money; travel tires everybody a bit more
// each week; and anybody who ends a week too tired may put their back out and miss the rest of the leg.
//
// The tour's accounts are worked out from the shows played plus what each leg has cost, so nothing is counted twice.
// Only tour money is in them: no royalties, singles, lessons or home gigs.
//
// g72: a level with `stopAnywhere` doesn't ask for the whole tour (Rags to Riches): each leg only has to fit in on its own,
// the player can stop after any of them, and nothing about the level depends on it. `minMembers` is the smallest band that can go.
//
// Numbers come from tuning.json "tour" and the level's legs, words from the level's text file. Every draw comes from
// streamFor. Pure functions only. A level without a tour never gets anything written to its saves.

import type { BandMember, Booking, GameState, TourLeg, TourRoomId, Venue } from '../state/types';
import { streamFor } from '../state/rng';
import { staminaAfterWeek, type BandRules } from './band';
import { lessTired, soundSkill, travelOff, type CrewRules } from './crew';
import { attendanceFor, leadSong, moneyFor, type GigRules, type GigVenue, type Headline } from './gigs';
import type { TourMoneyEvent, WeekEvent } from './events';

// ---- Rules (tuning.json "tour", plus the level's legs) ----

export type TravelBand = 'low' | 'medium' | 'high' | 'highest';

export interface TourRoom {
  id: TourRoomId;
  capacity: number;
  demand: number;
  /** what the promoter pays whatever happens on the night */
  fee: number;
  /** the band's share of the ticket money */
  split: number;
  /** the average skill a room like this wants */
  needs: number;
}

/** One place on a leg. `hop` is how they got there from the stop before; `skip` from the one before that, at one show a week. */
export interface TourStop { city: string; venue: string; /** 0 is Monday */ day: number; hop: string; skip: string }

/** A leg as the level's file has it: numbers only. Its words are under tour.legs in the level's text file. */
export interface TourLegNumbers {
  id: string;
  weeks: number;
  travel: TravelBand;
  /** the travel money, paid when it's booked */
  cost: number;
  /** extra stamina every member loses each week away */
  tired: number;
  /** the night of each show, two a week in order (0 is Monday); one show a week plays the first of each pair */
  days: number[];
  openness: number;
  crowdStyleWeights: Venue['crowdStyleWeights'];
}

export interface TourLegDef extends Omit<TourLegNumbers, 'days'> { name: string; stops: TourStop[] }

export interface TourTuning {
  on: boolean;
  /** Live actions a booking takes */
  actions: number;
  /** how many weeks ahead they can set off (next week is always the earliest) */
  aheadWeeks: number;
  /** shows a week the player can choose from */
  paces: number[];
  /** g72: the player does as many legs as they like: each one has to fit before the level ends, not all the ones after it too */
  stopAnywhere: boolean;
  /** g72: a band smaller than this can't book a leg */
  minMembers: number;
  rooms: TourRoom[];
  /** this far above what a room wants, it's easy for them */
  easyFrom: number;
  /** no refunds at a review of `from`, all the ticket money at `all` or below, and evenly in between */
  refund: { from: number; all: number };
  /** ending a week away under `below` stamina is a `chance` of putting their back out */
  back: { below: number; chance: number };
  /** a pulled show: the fee, the hype it costs, and the stamina a night off gives on top of not playing */
  pull: { fee: number; hype: number; stamina: number };
  /** the words for tiredness: Fine from here, Tired from here, Very tired below that */
  tiredFrom: { fine: number; tired: number };
  /** score: pounds of profit above the target for each point */
  poundsPerPoint: number;
}

export interface TourRules extends TourTuning {
  legs: TourLegDef[];
  /** the last week of the level: every leg has to be over by the end of it */
  lastWeek: number;
  /** g61: the crew, on a level that switches them on: nobody sets off without at least one */
  crew?: CrewRules;
}

/** What sim/gigs.ts needs to play a tour show. */
export interface TourGigRules { venues: GigVenue[]; refund: TourTuning['refund']; headlines: Headline[] }

interface LegWords { name: string; stops: Partial<Omit<TourStop, 'day'>>[] }
/** The tour part of a level's text file. */
export interface TourWords { legs: Record<string, LegWords>; reports: Headline[] }

export function tourRulesFrom(t: { tour: TourTuning }, legs: readonly TourLegNumbers[], words: TourWords, lastWeek: number): TourRules {
  return {
    ...t.tour, lastWeek,
    legs: legs.map(({ days, ...leg }) => {
      const w = words.legs[leg.id];
      return { ...leg, name: w?.name ?? leg.id, stops: days.map((day, i) => ({ city: '', venue: '', hop: '', skip: '', ...w?.stops[i], day })) };
    }),
  };
}

export const tourVenueId = (legId: string, stop: number, room: TourRoomId): string => `tour:${legId}:${stop}:${room}`;

/** Every venue the tour could play: each stop at each size. `pay` is the difficulty's gig pay, for the promoter's fee. */
export function tourGigRules(rules: TourRules, words: TourWords, pay = 1): TourGigRules {
  return {
    refund: rules.refund, headlines: words.reports,
    venues: rules.legs.flatMap((leg) => leg.stops.flatMap((stop, i) => rules.rooms.map((r): GigVenue => ({
      id: tourVenueId(leg.id, i, r.id), name: stop.venue, blurb: '', tier: r.id, capacity: r.capacity, demand: r.demand,
      baseFee: Math.round(r.fee * pay), ticketSplit: r.split, openness: leg.openness, crowdStyleWeights: leg.crowdStyleWeights,
    })))),
  };
}

export const legDefById = (rules: TourRules, id: string): TourLegDef | undefined => rules.legs.find((l) => l.id === id);

// ---- Where the tour stands (these read only the state, so any part of the game can ask) ----

type Dated = Pick<GameState, 'tour' | 'week'>;

/** The last week they're away on a leg. */
export const legEnd = (l: Pick<TourLeg, 'start' | 'weeks'>): number => l.start + l.weeks - 1;

const covers = (l: Pick<TourLeg, 'start' | 'weeks'>, week: number): boolean => l.start <= week && week <= legEnd(l);

/** The leg they're away on in `week` (this week if left out), if any. */
export const awayLeg = (s: Dated, week: number = s.week): TourLeg | undefined => s.tour?.legs.find((l) => covers(l, week));

export const isOnTour = (s: Dated, week: number = s.week): boolean => awayLeg(s, week) !== undefined;

/** The first week they're home again, counting a leg booked straight after this one. Null when they're home now. */
export function homeWeek(s: Dated): number | null {
  if (!isOnTour(s)) return null;
  let week = s.week;
  while (isOnTour(s, week)) week++;
  return week;
}

/** The latest leg booked, if it hasn't finished: they're away on it, or it's still to come. */
export const openLeg = (s: Pick<GameState, 'tour'>): TourLeg | undefined => {
  const last = s.tour?.legs[s.tour.legs.length - 1];
  return last && !last.done ? last : undefined;
};

/** Whether a member is missing the rest of the leg they're on. */
export const backIsOut = (s: Dated, memberId: string): boolean => awayLeg(s)?.out?.includes(memberId) === true;

// ---- What's left to fit in ----

/** The next leg to book, or undefined once all of them are booked. */
export const nextLeg = (s: Pick<GameState, 'tour'>, rules: TourRules): TourLegDef | undefined => rules.legs[s.tour?.legs.length ?? 0];

export const legsDone = (s: Pick<GameState, 'tour'>): number => (s.tour?.legs ?? []).filter((l) => l.done).length;

/** Every leg has been played. */
export const tourOver = (s: Pick<GameState, 'tour'>, rules: TourRules): boolean => legsDone(s) >= rules.legs.length;

/** Weeks away still to be booked. */
export const weeksToBook = (s: Pick<GameState, 'tour'>, rules: TourRules): number =>
  rules.legs.slice(s.tour?.legs.length ?? 0).reduce((n, l) => n + l.weeks, 0);

/** The last week the next leg can set off: with every leg after it going straight on or, where they can stop anywhere (g72), just to be home in time. No limit in free play. */
export const latestStart = (s: Pick<GameState, 'tour' | 'freePlay'>, rules: TourRules): number =>
  s.freePlay ? Infinity : rules.lastWeek - (rules.stopAnywhere ? nextLeg(s, rules)?.weeks ?? 0 : weeksToBook(s, rules)) + 1;

/** The soonest the next leg could set off, asked in `week`: next week, or the week after the leg that is booked. */
export function soonestStart(s: Pick<GameState, 'tour'>, week: number): number {
  const open = openLeg(s);
  return Math.max(week + 1, open ? legEnd(open) + 1 : 0);
}

/** Whether the legs left can still be finished in time, asked at the start of `week`. */
export const canStillFinish = (s: Pick<GameState, 'tour' | 'freePlay'>, rules: TourRules, week: number): boolean =>
  weeksToBook(s, rules) === 0 || soonestStart(s, week) <= latestStart(s, rules);

/** The weeks the player can pick to set off in. */
export function startWeeks(s: GameState, rules: TourRules): number[] {
  const from = soonestStart(s, s.week);
  return Array.from({ length: Math.max(0, s.week + rules.aheadWeeks - from + 1) }, (_, i) => from + i);
}

// ---- The shows ----

export interface TourDate {
  stop: number;
  week: number;
  def: TourStop;
  /** how they got here from the last show ('' for the first) */
  travel: string;
  /** the gig, unless it was pulled */
  booking?: Booking;
  pulled?: { fee: number };
}

/** The stops a leg plays at a pace, and the week of each. */
export function legStops(def: Pick<TourLegDef, 'stops' | 'weeks'>, start: number, pace: number): { stop: number; week: number }[] {
  return def.stops.flatMap((_, stop) => (stop % 2 < pace && stop < def.weeks * 2 ? [{ stop, week: start + Math.floor(stop / 2) }] : []));
}

/** Every date on a booked leg, in order. */
export function legDates(s: GameState, leg: TourLeg, rules: TourRules): TourDate[] {
  const def = legDefById(rules, leg.id);
  if (!def) return [];
  return legStops(def, leg.start, leg.pace).map(({ stop, week }, i) => {
    const booking = s.bookings.find((b) => b.tour?.leg === leg.id && b.tour.stop === stop);
    const pulled = leg.pulled?.find((p) => p.stop === stop);
    return {
      stop, week, def: def.stops[stop], travel: i === 0 ? '' : leg.pace === 1 ? def.stops[stop].skip : def.stops[stop].hop,
      ...(booking ? { booking } : {}), ...(pulled ? { pulled: { fee: pulled.fee } } : {}),
    };
  });
}

/** The city a tour booking is in. */
export const cityOf = (rules: TourRules, b: Pick<Booking, 'tour'>): string => (b.tour ? legDefById(rules, b.tour.leg)?.stops[b.tour.stop]?.city ?? '' : '');

/** The share of the ticket money a show gives back: none at `from` out of 10, all of it at `all` or below. */
export function refundShare(score: number, r: TourTuning['refund']): number {
  if (score >= r.from) return 0;
  if (score <= r.all) return 1;
  return (r.from - score) / (r.from - r.all);
}

// ---- The accounts ----

export interface TourAccounts {
  /** the promoter's fee and the ticket money, less the night's costs */
  tickets: number;
  merch: number;
  refunds: number;
  travel: number;
  /** the band's wages, and the crew's (g61) */
  wages: number;
  crew: number;
  pulled: number;
  total: number;
  shows: number;
}

const NO_MONEY: TourAccounts = { tickets: 0, merch: 0, refunds: 0, travel: 0, wages: 0, crew: 0, pulled: 0, total: 0, shows: 0 };

/** One leg's money, line by line. Costs are positive numbers; `total` takes them off. */
export function legAccounts(s: Pick<GameState, 'bookings'>, leg: TourLeg): TourAccounts {
  const a = { ...NO_MONEY, travel: leg.travel, wages: leg.wages, crew: leg.crewWages ?? 0, pulled: (leg.pulled ?? []).reduce((n, p) => n + p.fee, 0) };
  for (const b of s.bookings) {
    if (b.tour?.leg !== leg.id || !b.result) continue;
    a.shows++;
    a.tickets += (b.result.fee ?? 0) + (b.result.ticketIncome ?? 0) - (b.result.costs ?? 0);
    a.merch += b.result.merch ?? 0;
    a.refunds += b.result.refund ?? 0;
  }
  a.total = a.tickets + a.merch - a.refunds - a.travel - a.wages - a.crew - a.pulled;
  return a;
}

/** The whole tour's money so far, line by line. */
export function tourAccounts(s: Pick<GameState, 'bookings' | 'tour'>): TourAccounts {
  const out = { ...NO_MONEY };
  for (const leg of s.tour?.legs ?? []) {
    const a = legAccounts(s, leg);
    for (const k of Object.keys(out) as (keyof TourAccounts)[]) out[k] += a[k];
  }
  return out;
}

export const tourTotal = (s: Pick<GameState, 'bookings' | 'tour'>): number => tourAccounts(s).total;

// ---- Tiredness ----

/** How a member will be on the last night: their stamina now and then, and whether they're already out for this leg. */
export interface TiredRow { memberId: string; from: number; to: number; out: boolean }

/** Extra stamina each member loses in a week away on this leg. */
export const travelTired = (def: Pick<TourLegDef, 'tired'>): number => def.tired;

/** g61: a week's stamina with a `share` of the week's tiredness saved (the tour manager, in weeks away). Rest is as ever. */
export function tourStamina(m: Parameters<typeof staminaAfterWeek>[0], w: Parameters<typeof staminaAfterWeek>[1], rules: BandRules, share: number): number {
  const plain = staminaAfterWeek(m, w, rules);
  if (share <= 0 || w.resting) return plain;
  // measured from full, so hitting the floor doesn't hide any of the week's loss
  const loss = 100 - staminaAfterWeek({ ...m, stamina: 100 }, w, rules);
  return loss <= 0 ? plain : Math.max(0, m.stamina - Math.round(loss * (1 - share)));
}

/**
 * Where everyone's stamina ends up after the last week of a leg, playing the weeks through with the same sum the week step
 * uses. Give a leg that isn't booked yet, or leave it out for the one they're on. It counts what's booked now: anything
 * done later (a rest, a lesson, a pulled show) changes it.
 */
export function tiredForecast(s: GameState, rules: { tour: TourRules; band: BandRules }, plan?: { start: number; pace: number }): TiredRow[] {
  const def = plan ? nextLeg(s, rules.tour) : undefined;
  const end = plan && def ? plan.start + def.weeks - 1 : legEnd(awayLeg(s) ?? openLeg(s) ?? { start: s.week, weeks: 0 });
  return s.band.members.map((m) => {
    const out = backIsOut(s, m.id);
    let stamina = m.stamina;
    for (let week = s.week; week <= end; week++) {
      const planned = plan && def && covers({ start: plan.start, weeks: def.weeks }, week);
      const away = awayLeg(s, week);
      const on = planned ? def : away ? legDefById(rules.tour, away.id) : undefined;
      if (away?.out?.includes(m.id)) continue;
      const sessions = s.bookings.filter((b) => b.week === week).length + (planned ? plan.pace : 0);
      stamina = tourStamina({ ...m, stamina }, { resting: week === s.week && !!m.resting, sessions, extra: on ? travelTired(on) : 0 }, rules.band, on ? lessTired(s, rules.tour.crew) : 0);
    }
    return { memberId: m.id, from: m.stamina, to: stamina, out };
  });
}

export type TiredWord = 'fine' | 'tired' | 'veryTired' | 'doneIn';
export const tiredWord = (stamina: number, t: Pick<TourTuning, 'back' | 'tiredFrom'>): TiredWord =>
  stamina < t.back.below ? 'doneIn' : stamina >= t.tiredFrom.fine ? 'fine' : stamina >= t.tiredFrom.tired ? 'tired' : 'veryTired';

// ---- The forecast on the booking screen ----

export type RoomFit = 'easy' | 'just' | 'no';

/** The band's average skill, as the rooms judge it. */
export const bandSkill = (s: GameState): number =>
  s.band.members.length === 0 ? 0 : s.band.members.reduce((n, m) => n + m.skill, 0) / s.band.members.length;

export const roomFit = (skill: number, room: Pick<TourRoom, 'needs'>, t: Pick<TourTuning, 'easyFrom'>): RoomFit =>
  skill < room.needs ? 'no' : skill >= room.needs + t.easyFrom ? 'easy' : 'just';

/** The average skill the rooms will hear on tour: the band's own, plus what a sound engineer adds (g61). */
export const tourSkill = (s: GameState, rules: Pick<TourRules, 'crew'>): number => {
  const bonus = soundSkill(s, rules.crew);
  return s.band.members.length === 0 ? 0 : s.band.members.reduce((n, m) => n + Math.min(100, m.skill + bonus), 0) / s.band.members.length;
};

/** The travel money for a leg, less what a roadie saves (g61). */
export const travelCost = (s: Pick<GameState, 'crew'>, def: Pick<TourLegDef, 'cost'>, rules: Pick<TourRules, 'crew'>): number =>
  def.cost - Math.round(def.cost * travelOff(s, rules.crew));

export interface RoomForecast { room: TourRoom; fit: RoomFit; /** a night's money at today's hype, before merch and refunds: the likeliest, and the worst and best crowds */ night: number; low: number; high: number }

export function roomForecasts(s: GameState, rules: { tour: TourRules; gigs: GigRules }): RoomForecast[] {
  const def = nextLeg(s, rules.tour);
  if (!def) return [];
  return rules.tour.rooms.map((room) => {
    const venue = rules.gigs.tour!.venues.find((v) => v.id === tourVenueId(def.id, 0, room.id))!;
    const price = rules.gigs.tiers[room.id].fairPrice;
    const take = (luck: number): number => moneyFor(attendanceFor(s.band.hype, venue, price, luck, rules.gigs), price, 0, venue, rules.gigs).net;
    return { room, fit: roomFit(tourSkill(s, rules.tour), room, rules.tour), night: take(0), low: take(-1), high: take(1) };
  });
}

// ---- Booking a leg ----

export interface LegPlan { start: number; room: TourRoomId; pace: number }

export type LegRefusal =
  | 'gameOver' | 'notTour' | 'allBooked' | 'legBooked' | 'fewMembers' | 'noCrew' | 'badWeek' | 'tooLate' | 'badRoom' | 'badPace' | 'clash' | 'noSong' | 'noActions' | 'noCash';

/** Home gigs booked in the weeks the next leg would take. They have to be cancelled first. */
export function legClashes(s: GameState, start: number, rules: TourRules): Booking[] {
  const def = nextLeg(s, rules);
  return def ? s.bookings.filter((b) => b.kind === 'gig' && !b.tour && !b.result && covers({ start, weeks: def.weeks }, b.week)) : [];
}

/** Why the next leg can't be booked at all this week, whatever the plan; null if it can. */
export function legClosed(s: GameState, rules: TourRules | undefined): 'gameOver' | 'notTour' | 'allBooked' | 'legBooked' | 'fewMembers' | 'tooLate' | null {
  if (s.outcome) return 'gameOver';
  if (!rules?.on) return 'notTour';
  if (!nextLeg(s, rules)) return 'allBooked';
  // one at a time: the next can only be booked once they're home, or in the last week of the one before
  const open = openLeg(s);
  if (open && legEnd(open) !== s.week) return 'legBooked';
  if (s.band.members.length < rules.minMembers) return 'fewMembers';   // g72
  // g72: with legs that stand alone, running out of time for one just means no more touring
  return rules.stopAnywhere && soonestStart(s, s.week) > latestStart(s, rules) ? 'tooLate' : null;
}

/** Why this plan can't be booked, or null. */
export function legRefusal(s: GameState, a: LegPlan, rules: TourRules | undefined): LegRefusal | null {
  const closed = legClosed(s, rules);
  if (closed) return closed;
  const r = rules!;
  const def = nextLeg(s, r)!;
  if (r.crew && !s.crew?.length) return 'noCrew';   // g61: nobody sets off without one
  if (!startWeeks(s, r).includes(a.start)) return 'badWeek';
  if (a.start > latestStart(s, r)) return 'tooLate';
  if (!r.rooms.some((x) => x.id === a.room)) return 'badRoom';
  if (!r.paces.includes(a.pace)) return 'badPace';
  if (legClashes(s, a.start, r).length > 0) return 'clash';
  if (!leadSong(s)) return 'noSong';
  if (s.actionsLeft.gigs < r.actions) return 'noActions';
  return s.cash < travelCost(s, def, r) ? 'noCash' : null;
}

/** Books the next leg: the travel money and the Live action go now, and its shows go in the diary. Unchanged (with the reason) if it can't be done. */
export function bookLeg(s: GameState, a: LegPlan, rules: { tour?: TourRules; gigs: GigRules }): { state: GameState; error: LegRefusal | null } {
  const error = legRefusal(s, a, rules.tour);
  if (error) return { state: s, error };
  const def = nextLeg(s, rules.tour!)!;
  const travel = travelCost(s, def, rules.tour!);
  const leg: TourLeg = { id: def.id, start: a.start, weeks: def.weeks, room: a.room, pace: a.pace, travel, paidWeek: s.week, wages: 0 };
  const shows = legStops(def, a.start, a.pace).map(({ stop, week }): Booking => ({
    id: `tour-${def.id}-${stop}`, week, kind: 'gig', venueId: tourVenueId(def.id, stop, a.room),
    price: rules.gigs.tiers[a.room].fairPrice, tour: { leg: def.id, stop },
  }));
  return {
    state: {
      ...s, cash: s.cash - travel, bookings: [...s.bookings, ...shows], tour: { legs: [...(s.tour?.legs ?? []), leg] },
      actionsLeft: { ...s.actionsLeft, gigs: s.actionsLeft.gigs - rules.tour!.actions },
    },
    error: null,
  };
}

// ---- Pulling a show ----

export type PullRefusal = 'gameOver' | 'notTour' | 'noShow' | 'notAway' | 'noCash';

/** Why this show can't be pulled, or null. Only shows still to come, on the leg they're away on. */
export function pullRefusal(s: GameState, a: { bookingId: string }, rules: TourRules | undefined): PullRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!rules?.on) return 'notTour';
  const b = s.bookings.find((x) => x.id === a.bookingId && x.tour);
  if (!b || b.result || b.week < s.week) return 'noShow';
  if (awayLeg(s)?.id !== b.tour!.leg) return 'notAway';
  return s.cash < rules.pull.fee ? 'noCash' : null;
}

/** What a pulled show gives each member back, next to playing it: the night they don't play (easier with a tour manager) and a proper rest on top. */
export const pullStamina = (s: Pick<GameState, 'crew'>, rules: { tour: TourRules; band: BandRules }): number =>
  Math.round(rules.band.band.weekly.staminaPerSession * (1 - lessTired(s, rules.tour.crew))) + rules.tour.pull.stamina;

/** Cancels a show: the fee and some hype go, and everybody still standing gets a night off. */
export function pullShow(s: GameState, a: { bookingId: string }, rules: TourRules | undefined): { state: GameState; error: PullRefusal | null } {
  const error = pullRefusal(s, a, rules);
  if (error) return { state: s, error };
  const { fee, hype, stamina } = rules!.pull;
  const b = s.bookings.find((x) => x.id === a.bookingId)!;
  const members = s.band.members.map((m) => (backIsOut(s, m.id) ? m : { ...m, stamina: Math.min(100, m.stamina + stamina) }));
  const legs = s.tour!.legs.map((l) => (l.id === b.tour!.leg ? { ...l, pulled: [...(l.pulled ?? []), { stop: b.tour!.stop, fee }] } : l));
  return {
    state: { ...s, cash: s.cash - fee, bookings: s.bookings.filter((x) => x !== b), band: { ...s.band, members, hype: Math.max(0, s.band.hype - hype) }, tour: { legs } },
    error: null,
  };
}

// ---- The weekly moves ----

const patchLeg = (s: GameState, id: string, over: Partial<TourLeg>): GameState =>
  ({ ...s, tour: { legs: s.tour!.legs.map((l) => (l.id === id ? { ...l, ...over } : l)) } });

/** Step 1: the wages in a week away, the band's and the crew's, go in the tour's books (the cash has already been paid). */
export function chargeWages(s: GameState, wages: number, crew = 0): GameState {
  const leg = awayLeg(s);
  return leg ? patchLeg(s, leg.id, { wages: leg.wages + wages, ...(crew > 0 ? { crewWages: (leg.crewWages ?? 0) + crew } : {}) }) : s;
}

/** Step 3: after the last show of a leg, it's done and its money is added up. */
export function finishLeg(s: GameState, rules: TourRules): { state: GameState; events: WeekEvent[] } {
  const leg = awayLeg(s);
  if (!leg || leg.done || legEnd(leg) !== s.week) return { state: s, events: [] };
  const state = patchLeg(s, leg.id, { done: true });
  const dates = legDates(state, leg, rules);
  const event: TourMoneyEvent = {
    type: 'tourMoney', legId: leg.id, accounts: legAccounts(state, leg), tourTotal: tourTotal(state), start: leg.start, weeks: leg.weeks,
    ...(leg.paidWeek !== undefined ? { paidWeek: leg.paidWeek } : {}),
    refunds: dates.flatMap((d) => (d.booking?.result?.refund ? [{ stop: d.stop, score: d.booking.result.finalReviewOutOf10, amount: d.booking.result.refund }] : [])),
    pulled: dates.filter((d) => d.pulled).map((d) => d.stop),
  };
  return { state, events: [event] };
}

/** The flag the events deck looks at, so some stories only happen on tour. */
export const ON_TOUR_FLAG = 'onTour';

/**
 * Step 6, once the week's stamina is known: anybody left too tired, with weeks of the leg still to go, may put their back
 * out. Everyone who has sits out next week too, until the leg ends. The deck's "on tour" flag is set for next week.
 */
export function tourWeek(s: GameState, members: readonly BandMember[], rules: TourRules): { state: GameState; members: BandMember[]; events: WeekEvent[] } {
  const events: WeekEvent[] = [];
  let state = s;
  let out = [...members];
  const leg = awayLeg(s);
  if (leg && legEnd(leg) > s.week) {
    const ids = [...(leg.out ?? [])];
    for (const m of members) {
      if (ids.includes(m.id) || m.stamina >= rules.back.below) continue;
      if (streamFor(s, 'tour-back', m.id)() >= rules.back.chance) continue;
      ids.push(m.id);
      const misses = s.bookings.filter((b) => b.tour?.leg === leg.id && b.week > s.week).length;
      events.push({ type: 'backOut', memberId: m.id, legId: leg.id, homeWeek: legEnd(leg) + 1, misses });
    }
    if (ids.length > (leg.out?.length ?? 0)) state = patchLeg(state, leg.id, { out: ids });
    if (ids.length > 0) out = out.map((m) => (ids.includes(m.id) ? { ...m, resting: true } : m));
  }
  const next = isOnTour(s, s.week + 1);
  if ((s.decisionFlags?.[ON_TOUR_FLAG] ?? false) !== next) state = { ...state, decisionFlags: { ...(state.decisionFlags ?? {}), [ON_TOUR_FLAG]: next } };
  return { state, members: out, events };
}
