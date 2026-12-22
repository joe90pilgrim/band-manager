// gigs.ts -- venues, the style badge, booking a gig and playing it (SPEC-gameplay.md section 4.4).
//
// Booking uses a Gigs action, a date and a ticket price. The night itself is played when the week step
// reaches it: the lead song is performed live by the band as it is that week (livePerformance), the
// plan's stats go to reviewGig, and the money, hype and review all come from that one result. There is
// no audio at gigs; the music system is still the source of every number, so the review matches what the
// song would have sounded like.
//
// Everything here is pure: (state, args, rules) in, new state (or a refusal) out. Numbers come from
// tuning.json (venues and gigRules) and words from en.json, through GigRules. Every draw comes from
// state/rng.ts. From the music system this uses livePerformance, reviewGig and styleFit (read-only).

import { livePerformance } from '@music/gen/songs.mts';
import { reviewGig, styleFit, type Venue as MusicVenue } from '@music/gen/review.mts';
import type { MemberReport, SongRecord } from '@music/gen/types.mts';
import tuningJson from '../content/tuning.json';
import enJson from '../content/en.json';
import type { Booking, GameState, GenreStyle, GigReviewResult, Venue } from '../state/types';
import { gameStream } from '../state/rng';
import { gigSales } from './merch';
import { BAND_RULES, availableMembers, toMusicBand, type BandRules } from './band';
import { festivalVenueById, venueForBooking } from './festivals';
import { seasonIn } from './calendar';
import { isOnTour, refundShare, type TourGigRules } from './tour';

export type VenueTier = Venue['tier'];

/** A venue as the game shows it: the numbers from tuning.json and the name and blurb from en.json. */
export interface GigVenue extends Venue {
  blurb: string;
  /** g36: a festival slot swings the hype by this much more (or less) than the tier alone does */
  hypeMult?: number;
}

// ---- Rules (tuning.json + en.json) ----

export interface GigTierTuning { fairPrice: number; costs: number; merchPerHead: number; hypeScale: number }

export interface Headline { id: string; band?: string; flag?: string; text: string }

export interface GigRules {
  venues: GigVenue[];
  /** the tiers the player can book (the slice opens pubs and clubs) */
  openTiers: VenueTier[];
  actionCost: number;
  bookAheadWeeks: number;
  maxPerWeek: number;
  price: { min: number; max: number; step: number };
  tiers: Record<VenueTier, GigTierTuning>;
  attendance: { minFill: number; fillPerRatio: number; priceSensitivity: number; maxPriceBoost: number; wobble: number };
  /** floor: the flat merch a night sells per head. stock (g29): true on a level with merch, where gigs sell from the ordered stock instead */
  merch: { floor: number; stock?: boolean };
  review: { fameMax: number };
  hype: { neutralScore: number; perPoint: number; min: number; max: number; soldOutFrom: number; soldOutBonus: number };
  badge: { greatFitBelow: number; clashFrom: number };
  headlines: Headline[];
  scoreBands: { id: string; max: number }[];
  flagChance: number;
  /** g60: on a level with a tour: the venues its legs play, and what a bad show gives back. The gig list never offers them. */
  tour?: TourGigRules;
}

interface TuningShape {
  venues: Omit<Venue, 'name'>[];
  gigRules: Omit<GigRules, 'venues' | 'headlines' | 'scoreBands' | 'flagChance'>;
  reviews: { bands: { id: string; max: number }[]; flagChance: number };
}
interface EnShape {
  venues: { id: string; name: string; blurb: string }[];
  reviewHeadlines: Headline[];
}

export function gigRulesFrom(t: TuningShape, e: EnShape): GigRules {
  const venues = t.venues.map((v) => {
    const words = e.venues.find((w) => w.id === v.id);
    return { ...v, name: words?.name ?? v.id, blurb: words?.blurb ?? '' };
  });
  return { ...t.gigRules, venues, headlines: e.reviewHeadlines, scoreBands: t.reviews.bands, flagChance: t.reviews.flagChance };
}

export const GIG_RULES: GigRules = gigRulesFrom(tuningJson as unknown as TuningShape, enJson as unknown as EnShape);

// ---- Small helpers ----

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** The game's venue as the music system's review wants it. */
export function toMusicVenue(v: Pick<Venue, 'id' | 'name' | 'crowdStyleWeights' | 'openness'>): MusicVenue {
  return { id: v.id, name: v.name, crowd: v.crowdStyleWeights, openness: v.openness };
}

/** A venue by id. A festival (id "festival:<id>", g36) is found by its name only; its slot is on the booking. */
export const venueById = (rules: GigRules, id: string): GigVenue | undefined => rules.venues.find((v) => v.id === id) ?? rules.tour?.venues.find((v) => v.id === id) ?? festivalVenueById(id);

/** g52: the venues to list in `week`: all of them, less any seasonal venue that has closed for good. One that hasn't opened yet stays listed (it says when). */
export const listedVenues = (week: number, rules: GigRules = GIG_RULES): GigVenue[] => openVenues(rules).filter((v) => !(v.toWeek !== undefined && v.toWeek < week));

/** The venues the player can book right now. */
export const openVenues = (rules: GigRules = GIG_RULES): GigVenue[] => rules.venues.filter((v) => rules.openTiers.includes(v.tier));

// ---- The lead song ----

export interface Lead {
  song: SongRecord;
  /** the recording it came from, when the band has recorded one */
  recordingId?: string;
}

/**
 * The set's lead song: the band's best recording (by hit potential, the earliest on a tie), or with no
 * recordings the song with the best hook. Null when the band has no songs at all.
 */
export function leadSong(s: GameState): Lead | null {
  let best: { rec: string; song: SongRecord; hit: number } | null = null;
  for (const rec of s.recordings) {
    const info = s.recordingInfo?.[rec.id];
    const song = s.songs.find((x) => x.id === (info?.songId ?? rec.songId));
    if (!info || !song) continue;
    if (!best || info.hitPotential > best.hit) best = { rec: rec.id, song, hit: info.hitPotential };
  }
  if (best) return { song: best.song, recordingId: best.rec };

  let pick: { song: SongRecord; hook: number } | null = null;
  for (const song of s.songs) {
    const hook = s.songInfo?.[song.id]?.hookPotential ?? 0;
    if (!pick || hook > pick.hook) pick = { song, hook };
  }
  return pick ? { song: pick.song } : null;
}

// ---- The style badge ----

export type StyleBadge = 'greatFit' | 'risky' | 'clash';

/**
 * Great Fit, Risky or Style Clash for a style at a venue. It uses the mismatch reviewGig will use, and
 * the same two lines reviewGig raises its styleMismatch and styleClash flags at.
 */
export function styleBadge(style: GenreStyle, venue: GigVenue, rules: GigRules = GIG_RULES): { badge: StyleBadge; mismatch: number } {
  const { mismatch } = styleFit(style, toMusicVenue(venue));
  const badge: StyleBadge = mismatch >= rules.badge.clashFrom ? 'clash' : mismatch >= rules.badge.greatFitBelow ? 'risky' : 'greatFit';
  return { badge, mismatch };
}

// ---- Money ----

/** How many people turn up with the crowd's luck set to `wobble` (-1 to 1 of the allowed swing). */
export function attendanceFor(hype: number, venue: GigVenue, price: number, wobble: number, rules: GigRules = GIG_RULES): number {
  const a = rules.attendance;
  const tier = rules.tiers[venue.tier];
  const ratio = hype / 100 / Math.max(0.05, venue.demand);   // how far the band's standing is past what the room expects
  const fill = clamp(a.minFill + a.fillPerRatio * ratio, 0, 1);
  const priceFactor = clamp(1 - (a.priceSensitivity * (price - tier.fairPrice)) / tier.fairPrice, 0, a.maxPriceBoost);
  return clamp(Math.round(venue.capacity * fill * priceFactor * (1 + wobble * a.wobble)), 0, venue.capacity);
}

/** What the night pays: the venue's fee, the band's share of the door, and merch, less the night's costs. */
export function moneyFor(attendance: number, price: number, score: number, venue: GigVenue, rules: GigRules = GIG_RULES) {
  const tier = rules.tiers[venue.tier];
  const fee = venue.baseFee;
  const ticketIncome = Math.round(attendance * price * venue.ticketSplit);
  // g29: with a merch table the night sells from stock (playGig works it out), so the forecast counts none
  const merch = rules.merch.stock ? 0 : Math.round(attendance * tier.merchPerHead * (rules.merch.floor + (1 - rules.merch.floor) * (clamp(score, 0, 10) / 10)));
  const costs = tier.costs;
  return { fee, ticketIncome, merch, costs, net: fee + ticketIncome + merch - costs };
}

export interface GigForecast {
  /** null when the band has no song to play yet */
  songId: string | null;
  badge: StyleBadge;
  mismatch: number;
  attendance: { low: number; expected: number; high: number };
  payout: { low: number; high: number };
}

/** What the player is shown before booking: the badge, the crowd to expect and the payout range. */
export function forecast(s: GameState, venue: GigVenue, price: number, rules: GigRules = GIG_RULES): GigForecast {
  const lead = leadSong(s);
  const style = lead?.song.style ?? s.band.style;
  const { badge, mismatch } = styleBadge(style, venue, rules);
  const hype = s.band.hype;
  const low = attendanceFor(hype, venue, price, -1, rules);
  const high = attendanceFor(hype, venue, price, 1, rules);
  return {
    songId: lead?.song.id ?? null, badge, mismatch,
    attendance: { low, expected: attendanceFor(hype, venue, price, 0, rules), high },
    // the worst night sells least and plays worst (merch at its floor); the best sells most and plays perfectly
    payout: { low: moneyFor(low, price, 0, venue, rules).net, high: moneyFor(high, price, 10, venue, rules).net },
  };
}

// ---- Booking ----

export type GigRefusal =
  | 'noActions' | 'unknownVenue' | 'closedVenue' | 'noSong' | 'noBand' | 'badDate' | 'weekFull' | 'badPrice'
  /** g52: a seasonal venue, before its first week or after its last */
  | 'notOpenYet' | 'seasonOver'
  /** g60: they're away on tour now, or will be that week */
  | 'onTour';

export interface GigResult {
  state: GameState;
  error: GigRefusal | null;
}

const gigsOn = (s: GameState, week: number): Booking[] => s.bookings.filter((b) => b.kind === 'gig' && b.week === week);

/** Why booking wouldn't work, or null. Cheap: nothing is played. */
export function bookRefusal(s: GameState, a: { venueId: string; week?: number; price: number }, rules: GigRules = GIG_RULES): GigRefusal | null {
  const venue = venueById(rules, a.venueId);
  if (!venue || rules.tour?.venues.includes(venue)) return 'unknownVenue';
  if (!rules.openTiers.includes(venue.tier)) return 'closedVenue';
  const week = a.week ?? s.week;
  if (!Number.isInteger(week) || week < s.week || week > s.week + rules.bookAheadWeeks) return 'badDate';
  if (isOnTour(s) || isOnTour(s, week)) return 'onTour';
  const season = seasonIn(venue, week);
  if (season === 'early') return 'notOpenYet';
  if (season === 'over') return 'seasonOver';
  if (!Number.isFinite(a.price) || a.price < rules.price.min || a.price > rules.price.max) return 'badPrice';
  if (s.actionsLeft.gigs < rules.actionCost) return 'noActions';
  if (!leadSong(s)) return 'noSong';
  if (availableMembers(s).length === 0) return 'noBand';
  if (gigsOn(s, week).length >= rules.maxPerWeek || gigsOn(s, week).some((b) => b.festival)) return 'weekFull';   // g36: a festival week is booked solid
  return null;
}

/** Book a gig. Uses a Gigs action. Nothing is paid now: the night settles when the week step plays it. */
export function bookGig(s: GameState, a: { venueId: string; week?: number; price: number }, rules: GigRules = GIG_RULES): GigResult {
  const why = bookRefusal(s, a, rules);
  if (why) return { state: s, error: why };
  const week = a.week ?? s.week;
  const price = Math.round(a.price / rules.price.step) * rules.price.step;
  const id = `gig-w${week}-${gigsOn(s, week).length + 1}`;
  const booking: Booking = { id, week, kind: 'gig', venueId: a.venueId, price };
  return {
    state: { ...s, bookings: [...s.bookings, booking], actionsLeft: { ...s.actionsLeft, gigs: s.actionsLeft.gigs - rules.actionCost } },
    error: null,
  };
}

/** g60: cancels a home gig that hasn't been played: free, and the Live action isn't given back. Festival slots and tour shows can't be cancelled here. */
export function cancelGig(s: GameState, a: { bookingId: string }): GameState {
  const b = s.bookings.find((x) => x.id === a.bookingId);
  if (s.outcome || !b || b.kind !== 'gig' || b.result || b.festival || b.tour) return s;
  return { ...s, bookings: s.bookings.filter((x) => x !== b) };
}

/** Gigs booked for a week that haven't been played yet, in the order they were booked. */
export const upcomingGigs = (s: GameState): Booking[] => s.bookings.filter((b) => b.kind === 'gig' && b.week >= s.week && !b.result);

/** Gigs already played, newest first. */
export const playedGigs = (s: GameState): Booking[] =>
  s.bookings.filter((b) => b.kind === 'gig' && b.result).reverse();

// ---- Playing the night ----

const FLAG_ORDER: readonly [string, string][] = [
  ['styleClash', 'style_clash'], ['sloppy', 'sloppy'], ['capped', 'capped'], ['greatNight', 'greatNight'], ['tight', 'tight'],
];

/** The headline for a night: sometimes about a flag the night raised, otherwise about the score band. */
export function pickHeadline(rules: GigRules, score: number, flags: readonly string[], r: () => number): string {
  const wanted = FLAG_ORDER.filter(([musicFlag]) => flags.includes(musicFlag)).map(([, id]) => id);
  const byFlag = rules.headlines.filter((h) => h.flag && wanted.includes(h.flag));
  const draw = r();
  const pick = r();
  if (byFlag.length > 0 && draw < rules.flagChance) return byFlag[Math.floor(pick * byFlag.length)].id;
  const band = rules.scoreBands.find((b) => score <= b.max) ?? rules.scoreBands[rules.scoreBands.length - 1];
  const byBand = rules.headlines.filter((h) => h.band === band.id);
  return byBand.length > 0 ? byBand[Math.floor(pick * byBand.length)].id : '';
}

/**
 * Plays one booked gig as the band is now, without changing the state. Null when there is nobody to
 * play it or nothing to play. The same state and booking always give the same result.
 */
export function playGig(
  s: GameState, booking: Booking, rules: GigRules = GIG_RULES, bandRules: BandRules = BAND_RULES,
): { result: GigReviewResult; net: number; hypeAfter: number; merchUnits: number } | null {
  const venue = (booking.festival ? venueForBooking(s, booking) : undefined) ?? venueById(rules, booking.venueId ?? '');
  const lead = leadSong(s);
  if (!venue || !lead || availableMembers(s).length === 0) return null;
  const price = booking.price ?? rules.tiers[venue.tier].fairPrice;

  const band = toMusicBand(s, 'live', bandRules);
  const plan = livePerformance(lead.song, band, { id: booking.id, demand: venue.demand, venue: venue.id });
  const review = reviewGig({
    plan: { style: lead.song.style, stats: (plan as { stats: Record<string, MemberReport> }).stats },
    venue: toMusicVenue(venue),
    fame: (s.band.hype / 100) * rules.review.fameMax,
  });

  const luck = gameStream(s.seed, booking.week, 'gig-crowd', booking.id)() * 2 - 1;
  const attendance = attendanceFor(s.band.hype, venue, price, luck, rules);
  const flat = moneyFor(attendance, price, review.finalReviewOutOf10, venue, rules);
  // g29: on a merch level the night sells out of the stock: no stock, no merch money
  const sold = rules.merch.stock ? gigSales(s, attendance, review.finalReviewOutOf10) : { units: 0, revenue: flat.merch };
  // g60: a bad tour show gives some of its ticket money back
  const refund = booking.tour && rules.tour ? Math.round(flat.ticketIncome * refundShare(review.finalReviewOutOf10, rules.tour.refund)) : 0;
  const m = { ...flat, merch: sold.revenue, net: flat.net + sold.revenue - flat.merch - refund };

  const h = rules.hype;
  const soldOut = venue.capacity > 0 && attendance >= venue.capacity * h.soldOutFrom;
  const swing = (review.finalReviewOutOf10 - h.neutralScore) * h.perPoint * rules.tiers[venue.tier].hypeScale * (venue.hypeMult ?? 1) + (soldOut ? h.soldOutBonus : 0);
  const hypeDelta = Math.round(clamp(swing, h.min, h.max));
  const hypeAfter = clamp(s.band.hype + hypeDelta, 0, 100);

  const headlineId = pickHeadline(booking.tour && rules.tour ? { ...rules, headlines: rules.tour.headlines } : rules, review.finalReviewOutOf10, review.flags, gameStream(s.seed, booking.week, 'gig-headline', booking.id));
  const result: GigReviewResult = {
    technicalScore: review.technicalScore, styleFitScore: review.styleFitScore, crowdScore: review.crowdScore,
    reviewCap: review.reviewCap, finalReviewOutOf10: review.finalReviewOutOf10,
    attendance, netProfit: m.net, hypeDelta: hypeAfter - s.band.hype, flags: [...review.flags],
    standoutMemberId: review.standout ?? '', weakLinkMemberId: review.weakLink ?? '',
    songId: lead.song.id, price, fee: m.fee, ticketIncome: m.ticketIncome, merch: m.merch, costs: m.costs, headlineId,
    ...(refund > 0 ? { refund } : {}),
  };
  return { result, net: m.net, hypeAfter, merchUnits: sold.units };
}
