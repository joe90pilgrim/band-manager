// festivals.ts -- g36: festivals (SPEC-gameplay.md section 4.4, "festivals").
//
// A level lists its festivals: when each happens, when applications close, when it answers, what it looks for (a
// weighting of buzz, best chart place and average gig review) and the bar for each of its three slots (opening act,
// afternoon, headliner). The player applies for a slot with one Live action. On the answer date the festival scores the
// band, adds a little seeded luck and offers the best slot the band clears (never higher than the one asked for), or turns
// the band down: for being not good enough, or for asking for far more than the band is (the "reach").
// An accepted festival books its week automatically as a gig at a `festival` tier venue; nothing else can be booked
// that week. The slot sets the fee, the crowd and how hard the night swings the hype (tuning.json "festivals").
// Now and then an act drops out, and the festival asks the band to fill in at the opening slot: that arrives as a decision.
//
// A level switches it on with "festivals" in its scenario file; the numbers are tuning.json "festivals". Every level
// without it is untouched, and nothing is drawn there. Every draw comes from streamFor. Pure, like the rest of sim/.

import tuningJson from '../content/tuning.json';
import { LEVELS, scenarioById } from '../content/scenarios';
import type { Booking, Decision, FestivalApplication, FestivalSlotId, GameState } from '../state/types';
import { streamFor } from '../state/rng';
import type { GigVenue } from './gigs';
import type { WeekEvent } from './events';
import { addDecision, createDecision, isDue } from './decisions';
import { levelWord } from './rival';
import { availableMembers } from './band';

// ---- Rules (tuning.json "festivals") and a level's festivals ----

export interface FestivalSlotRules { id: FestivalSlotId; fee: number; crowd: number; hype: number }

export interface FestivalRules {
  actionCost: number;
  /** the festival's luck: the score moves by up to this many points, either way (0 to 100 scale) */
  luck: number;
  /** a slot asked for this many points above the (lucky) score is a cheek: turned down */
  reach: number;
  slots: FestivalSlotRules[];
  venue: { capacity: number; demand: number; ticketSplit: number; openness: number; crowdStyleWeights: GigVenue['crowdStyleWeights'] };
  fillIn: { chance: number; leadWeeks: number; slot: FestivalSlotId };
  /** words for a chance, best first: `from` is the lowest chance that gets the word */
  chances: { id: string; from: number }[];
}

export const FESTIVAL_RULES: FestivalRules = (tuningJson as unknown as { festivals: FestivalRules }).festivals;

export const SLOT_IDS: readonly FestivalSlotId[] = FESTIVAL_RULES.slots.map((s) => s.id);

/** 0 for opening, 1 for afternoon, 2 for headliner. */
export const slotRank = (id: FestivalSlotId): number => SLOT_IDS.indexOf(id);

export type LookKey = 'buzz' | 'chart' | 'reviews';
export const LOOK_KEYS: readonly LookKey[] = ['buzz', 'chart', 'reviews'];

/** One festival as a level's scenario file lists it. The keys point at the level's text file. */
export interface FestivalDef {
  id: string;
  nameKey: string;
  placeKey: string;
  yesKey: string;
  noKey: string;
  /** the week it happens, the last week applications are taken, and the week it answers */
  week: number;
  closes: number;
  answers: number;
  /** what it looks for: a weight each (they add up to 1) and the figure that counts as "there" (hype, a chart place, a review out of 10) */
  looks: Record<LookKey, { weight: number; want: number }>;
  /** the score (0 to 100) each slot needs */
  bars: Record<FestivalSlotId, number>;
}

/** The festivals a level lists, in the order it lists them. Empty on a level without any. */
export const festivalDefs = (s: Pick<GameState, 'scenarioId'>): readonly FestivalDef[] => scenarioById(s.scenarioId)?.festivals ?? [];

export const festivalOn = (s: Pick<GameState, 'scenarioId'>): boolean => festivalDefs(s).length > 0;

export const festivalDef = (s: Pick<GameState, 'scenarioId'>, id: string): FestivalDef | undefined => festivalDefs(s).find((d) => d.id === id);

const slotRules = (id: FestivalSlotId): FestivalSlotRules => FESTIVAL_RULES.slots.find((x) => x.id === id) ?? FESTIVAL_RULES.slots[0];

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** A festival's name, place and answers in the level's own words. */
export function festivalWords(s: Pick<GameState, 'scenarioId'>, d: FestivalDef): { name: string; place: string; yes: string; no: string } {
  const w = (k: string): string => levelWord(s.scenarioId, k);
  return { name: w(d.nameKey), place: w(d.placeKey), yes: d.yesKey, no: d.noKey };
}

// ---- The band's score ----

export interface LookPart {
  key: LookKey;
  weight: number;
  want: number;
  /** the band's figure: hype, best chart place (null for none) or average review out of 10 (null for no gigs yet) */
  value: number | null;
  /** how far towards "there": 0 to 1 */
  frac: number;
  met: boolean;
}

const CHART_SIZE = 40;

/** The band's best (lowest) chart place so far, or null. */
export function bestPlace(s: GameState): number | null {
  return s.releases.reduce<number | null>((m, r) => (r.peakChartPos !== null && (m === null || r.peakChartPos < m) ? r.peakChartPos : m), null);
}

/** The average review out of 10 over every gig played, or null before the first. */
export function averageReview(s: GameState): number | null {
  const played = s.bookings.filter((b) => b.kind === 'gig' && b.result);
  if (played.length === 0) return null;
  return played.reduce((sum, b) => sum + b.result!.finalReviewOutOf10, 0) / played.length;
}

/** The three things a festival looks for, with where the band stands on each. */
export function lookParts(s: GameState, d: FestivalDef): LookPart[] {
  const place = bestPlace(s);
  const review = averageReview(s);
  const buzz = s.band.hype;
  return LOOK_KEYS.map((key) => {
    const { weight, want } = d.looks[key];
    let value: number | null;
    let frac: number;
    if (key === 'buzz') { value = buzz; frac = want > 0 ? buzz / want : 1; }
    else if (key === 'chart') {
      value = place;
      frac = place === null ? 0 : place <= want ? 1 : (CHART_SIZE + 1 - place) / (CHART_SIZE + 1 - want);
    } else { value = review; frac = review === null ? 0 : want > 0 ? review / want : 1; }
    frac = clamp(frac, 0, 1);
    return { key, weight, want, value, frac, met: frac >= 1 };
  });
}

/** The festival's score for the band, 0 to 100: each look's progress towards "there", weighted. */
export const festivalScore = (s: GameState, d: FestivalDef): number =>
  100 * lookParts(s, d).reduce((sum, p) => sum + p.weight * p.frac, 0);

// ---- Chances (shown before applying) ----

/** The chance the score plus luck reaches a number, with luck spread evenly over plus or minus `luck`. */
function reaches(score: number, target: number, luck = FESTIVAL_RULES.luck): number {
  if (luck <= 0) return score >= target ? 1 : 0;
  return clamp((score + luck - target) / (2 * luck), 0, 1);
}

/** The chance of getting the slot asked for (or, if the band is good enough, a higher one gets capped to it). */
export const slotChance = (score: number, d: FestivalDef, ask: FestivalSlotId): number => reaches(score, d.bars[ask]);

/** The chance of an answer that isn't a no when asking for a slot: the band clears the lowest slot and isn't cheeky. */
export const anyChance = (score: number, d: FestivalDef, ask: FestivalSlotId): number =>
  reaches(score, Math.max(d.bars[SLOT_IDS[0]], d.bars[ask] - FESTIVAL_RULES.reach));

/** The word for a chance: likely, good, fair, slim or none. */
export function chanceWord(p: number): string {
  return (FESTIVAL_RULES.chances.find((c) => p >= c.from) ?? FESTIVAL_RULES.chances[FESTIVAL_RULES.chances.length - 1]).id;
}

// ---- Where each festival stands ----

export type FestivalStatus = 'open' | 'closed' | 'waiting' | 'accepted' | 'declined' | 'played';

export const applicationFor = (s: GameState, id: string): FestivalApplication | undefined => s.festivals?.applications.find((a) => a.id === id);

/** The booking a festival has made for the band (an accepted slot or a fill-in), if any. */
export const festivalBooking = (s: GameState, id: string): Booking | undefined => s.bookings.find((b) => b.festival?.id === id);

export function festivalStatus(s: GameState, d: FestivalDef): FestivalStatus {
  const booking = festivalBooking(s, d.id);
  if (booking?.result) return 'played';
  if (booking) return 'accepted';
  const app = applicationFor(s, d.id);
  if (app) return app.answer === undefined ? 'waiting' : app.answer.slot === null ? 'declined' : 'accepted';
  return s.week > d.closes ? 'closed' : 'open';
}

/** The festival bookings still to be played, for the plan strip. */
export const upcomingFestivals = (s: GameState): Booking[] => s.bookings.filter((b) => b.festival && !b.result && b.week >= s.week);

/** Festivals in: accepted, or played. */
export const festivalsIn = (s: GameState): number => festivalDefs(s).filter((d) => ['accepted', 'played'].includes(festivalStatus(s, d))).length;

/** The first and last festival weeks, for "Season wk 10-16". Null on a level without festivals. */
export function seasonWeeks(s: Pick<GameState, 'scenarioId'>): { from: number; to: number } | null {
  const defs = festivalDefs(s);
  if (defs.length === 0) return null;
  return { from: Math.min(...defs.map((d) => d.week)), to: Math.max(...defs.map((d) => d.week)) };
}

// ---- The venue ----

/** The venue a festival slot is played at: festival tier, with the slot setting the fee and the crowd. */
export function festivalVenue(id: string, slot?: FestivalSlotId, scenarioId?: string): GigVenue | undefined {
  const level = scenarioId
    ? LEVELS.find((l) => l.scenario.id === scenarioId && l.scenario.festivals?.some((d) => d.id === id))
    : LEVELS.find((l) => l.scenario.festivals?.some((d) => d.id === id));
  const def = level?.scenario.festivals?.find((d) => d.id === id);
  if (!level || !def) return undefined;
  const v = FESTIVAL_RULES.venue;
  const sl = slotRules(slot ?? SLOT_IDS[0]);
  return {
    id: `festival:${id}`, name: levelWord(level.scenario.id, def.nameKey), blurb: '', tier: 'festival',
    capacity: Math.round(v.capacity * sl.crowd), demand: v.demand, baseFee: sl.fee, ticketSplit: v.ticketSplit,
    crowdStyleWeights: v.crowdStyleWeights, openness: v.openness, hypeMult: sl.hype,
  };
}

/** The venue for a venue id of the form "festival:<id>", or undefined for any other id. */
export const festivalVenueById = (venueId: string): GigVenue | undefined =>
  venueId.startsWith('festival:') ? festivalVenue(venueId.slice('festival:'.length)) : undefined;

/** The venue a festival booking is played at, slot and all. */
export const venueForBooking = (s: Pick<GameState, 'scenarioId'>, b: Booking): GigVenue | undefined =>
  b.festival ? festivalVenue(b.festival.id, b.festival.slot, s.scenarioId) : undefined;

const festivalBook = (s: GameState, d: FestivalDef, slot: FestivalSlotId, fillIn: boolean): GameState => {
  if (festivalBooking(s, d.id)) return s;
  const price = (tuningJson as unknown as { gigRules: { tiers: { festival: { fairPrice: number } } } }).gigRules.tiers.festival.fairPrice;
  const booking: Booking = { id: `festival-${d.id}`, week: d.week, kind: 'gig', venueId: `festival:${d.id}`, price, festival: { id: d.id, slot, ...(fillIn ? { fillIn: true } : {}) } };
  return { ...s, bookings: [...s.bookings, booking] };
};

// ---- Applying ----

export type FestivalRefusal = 'gameOver' | 'unknownFestival' | 'unknownSlot' | 'closed' | 'alreadyApplied' | 'noActions' | 'noSong' | 'noBand';

export interface FestivalResult { state: GameState; error: FestivalRefusal | null }

/** Why applying wouldn't work, or null. Cheap: nothing is changed. */
export function applyRefusal(s: GameState, a: { festivalId: string; slot: FestivalSlotId }): FestivalRefusal | null {
  if (s.outcome) return 'gameOver';
  const d = festivalDef(s, a.festivalId);
  if (!d) return 'unknownFestival';
  if (!SLOT_IDS.includes(a.slot)) return 'unknownSlot';
  if (applicationFor(s, d.id) || festivalBooking(s, d.id)) return 'alreadyApplied';
  if (s.week > d.closes) return 'closed';
  if (s.actionsLeft.gigs < FESTIVAL_RULES.actionCost) return 'noActions';
  if (s.songs.length === 0) return 'noSong';
  if (availableMembers(s).length === 0) return 'noBand';
  return null;
}

/** Apply for a slot. Uses a Live (gigs) action. The answer comes on the festival's decision date. */
export function applyToFestival(s: GameState, a: { festivalId: string; slot: FestivalSlotId }): FestivalResult {
  const why = applyRefusal(s, a);
  if (why) return { state: s, error: why };
  const app: FestivalApplication = { id: a.festivalId, slot: a.slot, week: s.week };
  return {
    state: {
      ...s,
      festivals: { applications: [...(s.festivals?.applications ?? []), app] },
      actionsLeft: { ...s.actionsLeft, gigs: s.actionsLeft.gigs - FESTIVAL_RULES.actionCost },
    },
    error: null,
  };
}

/** Take an application back before it is answered. The action comes back if it was spent this week. Unchanged otherwise. */
export function withdrawFestival(s: GameState, a: { festivalId: string }): GameState {
  const app = applicationFor(s, a.festivalId);
  if (s.outcome || !app || app.answer !== undefined) return s;
  const applications = s.festivals!.applications.filter((x) => x.id !== a.festivalId);
  const refund = app.week === s.week ? FESTIVAL_RULES.actionCost : 0;
  const { festivals: _old, ...rest } = s;
  return { ...rest, ...(applications.length > 0 ? { festivals: { applications } } : {}), actionsLeft: { ...s.actionsLeft, gigs: s.actionsLeft.gigs + refund } };
}

// ---- The answer (step 4) ----

/** What a festival makes of an application at a score and a luck draw (-1 to 1 of the allowed swing). */
export function answerFor(d: FestivalDef, ask: FestivalSlotId, score: number, luck: number): { slot: FestivalSlotId | null; reason?: 'low' | 'cheek' } {
  const eff = score + luck * FESTIVAL_RULES.luck;
  if (eff < d.bars[SLOT_IDS[0]]) return { slot: null, reason: 'low' };
  if (d.bars[ask] - eff > FESTIVAL_RULES.reach) return { slot: null, reason: 'cheek' };
  const cleared = SLOT_IDS.filter((id) => slotRank(id) <= slotRank(ask) && eff >= d.bars[id]);
  return { slot: cleared[cleared.length - 1] };
}

/**
 * Answers every application whose festival answers next week (or sooner, for one that went in late), so the answer is
 * there to read when that week begins. An accepted slot books the festival week. Nothing is drawn with nothing to answer.
 */
export function answerFestivals(s: GameState): { state: GameState; events: WeekEvent[] } {
  const apps = s.festivals?.applications ?? [];
  const events: WeekEvent[] = [];
  let state = s;
  for (const app of apps) {
    const d = festivalDef(s, app.id);
    if (!d || app.answer !== undefined || s.week + 1 < d.answers) continue;
    const luck = streamFor(s, 'festival-answer', d.id)() * 2 - 1;
    const got = answerFor(d, app.slot, festivalScore(s, d), luck);
    const answer = { week: s.week + 1, ...got };
    state = { ...state, festivals: { applications: state.festivals!.applications.map((x) => (x.id === app.id ? { ...x, answer } : x)) } };
    if (got.slot) state = festivalBook(state, d, got.slot, false);
    events.push({ type: 'gossip', textKey: got.slot ? d.yesKey : d.noKey });
  }
  return { state, events };
}

// ---- A last-minute fill-in (step 4) ----

export const FILL_IN_KIND = 'festivalFillIn';

const gigsOn = (s: GameState, week: number): number => s.bookings.filter((b) => b.kind === 'gig' && b.week === week).length;

/**
 * Maybe an act drops out of a festival the band isn't in: the festival asks the band to fill in at the opening slot,
 * and it arrives in the inbox for next week. The festival must be two weeks away with the band free that week. One at
 * a time. Null when nothing happens (and nothing is drawn on a level without festivals).
 */
export function rollFillIn(s: GameState): GameState | null {
  const defs = festivalDefs(s);
  if (defs.length === 0 || s.songs.length === 0 || availableMembers(s).length === 0) return null;
  if ((s.decisions ?? []).some((d) => d.kind === FILL_IN_KIND)) return null;
  const week = s.week + FESTIVAL_RULES.fillIn.leadWeeks;
  const d = defs.find((x) => x.week === week && !festivalBooking(s, x.id) && (!applicationFor(s, x.id) || applicationFor(s, x.id)!.answer?.slot === null));
  if (!d || gigsOn(s, week) > 0) return null;
  if (streamFor(s, 'festival-fillin', d.id)() >= FESTIVAL_RULES.fillIn.chance) return null;
  const decision = createDecision({ week: s.week + 1 }, {
    kind: FILL_IN_KIND, id: `${FILL_IN_KIND}-${d.id}`,
    vars: { festival: festivalWords(s, d).name, week: d.week, festivalId: d.id },
  });
  return addDecision(s, decision);
}

/** Fill-ins that are due this week and were said yes to (or defaulted to it) book the festival. Call before the decisions are carried out. */
export function acceptFillIns(s: GameState): GameState {
  let state = s;
  for (const dec of s.decisions ?? []) {
    if (dec.kind !== FILL_IN_KIND || !isDue(s, dec) || (dec.answer ?? dec.defaultChoice) !== 'accept') continue;
    const d = festivalDef(s, String(dec.vars?.festivalId ?? ''));
    if (d && gigsOn(state, d.week) === 0) state = festivalBook(state, d, FESTIVAL_RULES.fillIn.slot, true);
  }
  return state;
}

export const isFillIn = (d: Pick<Decision, 'kind'>): boolean => d.kind === FILL_IN_KIND;

// ---- The objective ----

/** The best slot rank (0 to 2) the band has played at a festival (any, or one festival), or null if it hasn't played one. */
export function bestSlotPlayed(s: GameState, festivalId?: string): number | null {
  let best: number | null = null;
  for (const b of s.bookings) {
    if (!b.festival || !b.result || (festivalId !== undefined && b.festival.id !== festivalId)) continue;
    const r = slotRank(b.festival.slot);
    if (best === null || r > best) best = r;
  }
  return best;
}

/** True once the band has played a festival at this slot or better. */
export const festivalSlotReached = (s: GameState, minSlot: FestivalSlotId, festivalId?: string): boolean => {
  const best = bestSlotPlayed(s, festivalId);
  return best !== null && best >= slotRank(minSlot);
};
