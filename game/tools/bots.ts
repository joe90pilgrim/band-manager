// bots.ts -- scripted players for the balance sweep (ticket g11).
//
// A bot plays Scenario 1 through the same pure sim functions the screens call (sim/band, sim/studio,
// sim/labels, sim/release, sim/gigs) and the same Advance Week resolver. It never changes the rules and
// never reaches into the state behind the sim's back: anything it does, a player could do with taps.
//
// All four bots share one decision engine. What makes them different is their Policy: which studio they
// use, which gigs they book and at what price, who they hire, which label they sign with, and whether
// they look after the band. The engine is deterministic: the same seed always gives the same run.

import tuning from '../src/content/tuning.json';
import scenario from '../src/content/scenarios/first-steps.json';
import { newGame } from '../src/state/store';
import { rulesFor, rulesForState, tuningFor, startingCashFor, type Tunable } from '../src/sim/difficulty';
import type { BandMember, BandRole, Difficulty, GameState, GenreStyle, StudioTier } from '../src/state/types';
import { advanceWeek, type ObjectiveDef, type WeekContext, type WeekTuning } from '../src/sim/advanceWeek';
import { BAND_RULES, giftMember, hireMember, restMember, startBand, trainMember, type ActionResult } from '../src/sim/band';
import {
  STUDIO_RULES, bestTake, bookSession, hitPotential, licenseSong, masterSession, openSession, originalHook,
  startOriginal, studioActionsAvailable, type StudioResult,
} from '../src/sim/studio';
import { openOffers, pitchRecording, respondPromo, signOffer, type LabelResult } from '../src/sim/labels';
import { isSelfRelease, releasePhase, scheduleRelease, weekOnSale } from '../src/sim/release';
import { bookPromo, promoCost, type PromoResult } from '../src/sim/promo';
import { attendanceFor, bookGig, leadSong, moneyFor, openVenues, styleBadge, type GigResult, type GigVenue } from '../src/sim/gigs';

// ---- The game as the app starts it ----

/** The Advance Week context, built exactly as App.tsx builds it. */
export const weekContextFor = (difficulty: Difficulty = 'normal'): WeekContext => ({
  tuning: tuningFor(tuning as Tunable & typeof tuning, difficulty).week as WeekTuning,
  scenario: { turnLimitWeeks: scenario.turnLimitWeeks, objectives: scenario.objectives as ObjectiveDef[] },
  rules: rulesFor(difficulty),
});
export const WEEK_CONTEXT: WeekContext = weekContextFor('normal');

/**
 * A fresh Scenario 1 game, as screens/Band.tsx startingGame makes it (that file is a screen, so it can't be
 * loaded in Node). The band name is left out: it comes from its own stream and changes nothing else.
 */
export function startingGame(seed: number, difficulty: Difficulty = 'normal'): GameState {
  const base = newGame({ seed, scenarioId: scenario.id, bandName: 'Bot Band', style: 'rock', cash: startingCashFor(tuning, difficulty, scenario.startingCash), actionsPerHub: 0 });
  const roster = { roles: scenario.startingRoster.roles, skillRange: scenario.startingRoster.skillRange as [number, number] };
  const started = startBand({ ...base, actionsLeft: { ...tuning.week.actionsPerHub } }, roster, rulesFor(difficulty).band);
  return difficulty === 'normal' ? started : { ...started, difficulty };
}

// ---- Policies ----

export type BotId = 'balanced' | 'cautious' | 'reckless' | 'idle';

export interface Policy {
  /** does nothing at all */
  idle?: boolean;
  /** hire until the band is this big (never past the band's maximum) */
  bandSize: number;
  /** who to hire from the market */
  hirePick: 'cheapest' | 'bestValue' | 'bigEgo';
  /** never hire anyone whose weekly wage is above this */
  maxWage: number;
  /** never hire anyone with a bigger ego than this (ego clashes sour the whole band) */
  maxEgo: number;
  studio: StudioTier;
  /** buy catalogue songs: never, when one beats a band original, or the most expensive one going */
  licence: 'never' | 'whenBetter' | 'priciest';
  /** go to the labels before releasing, and which offer to take */
  label: 'never' | 'preferMid' | 'biggestAdvance';
  /** venue tiers this bot books */
  gigTiers: GigVenue['tier'][];
  /** clubs only once hype is at least this */
  clubsFromHype: number;
  /** venue choice: the best style badge and then the best expected takings, or simply the biggest room */
  venuePick: 'bestFit' | 'biggest';
  /** ticket price as a multiple of the tier's fair price */
  priceFactor: number;
  gigsPerWeek: number;
  /** cash kept back, in weeks of wages and overheads, before paying for the studio or a song */
  reserveWeeks: number;
  /** rest, gifts and training */
  care: boolean;
  /** pay for training when cash is above this (care bots only) */
  trainAbove: number;
  /** g15: promo for its own self-released singles, with a spare Release action: none, local radio, radio or a
   *  YouTube video when the band is fed up (a video cheers them up), or always the video */
  promo: 'none' | 'radio' | 'radioOrVideo' | 'video';
  /** g14: a label's promo stunt: always go along with it, or turn it down when the band is already unhappy */
  labelPromo: 'accept' | 'unlessUnhappy';
}

export const POLICIES: Record<BotId, Policy> = {
  cautious: {
    bandSize: 3, hirePick: 'cheapest', maxWage: 140, maxEgo: 100, studio: 'garage', licence: 'never', label: 'never',
    gigTiers: ['pub'], clubsFromHype: Infinity, venuePick: 'bestFit', priceFactor: 1, gigsPerWeek: 2, reserveWeeks: 6, care: true, trainAbove: Infinity,
    promo: 'radio', labelPromo: 'unlessUnhappy',
  },
  balanced: {
    bandSize: 4, hirePick: 'bestValue', maxWage: 180, maxEgo: 60, studio: 'indie', licence: 'whenBetter', label: 'preferMid',
    gigTiers: ['pub', 'club'], clubsFromHype: 15, venuePick: 'bestFit', priceFactor: 1, gigsPerWeek: 2, reserveWeeks: 3, care: true, trainAbove: 3500,
    promo: 'radioOrVideo', labelPromo: 'unlessUnhappy',
  },
  reckless: {
    bandSize: 5, hirePick: 'bigEgo', maxWage: Infinity, maxEgo: 100, studio: 'pro', licence: 'priciest', label: 'biggestAdvance',
    gigTiers: ['club'], clubsFromHype: 0, venuePick: 'biggest', priceFactor: 1.6, gigsPerWeek: 2, reserveWeeks: 0, care: false, trainAbove: Infinity,
    promo: 'video', labelPromo: 'accept',
  },
  idle: {
    idle: true,
    bandSize: 0, hirePick: 'cheapest', maxWage: 0, maxEgo: 0, studio: 'garage', licence: 'never', label: 'never',
    gigTiers: [], clubsFromHype: Infinity, venuePick: 'bestFit', priceFactor: 1, gigsPerWeek: 0, reserveWeeks: 0, care: false, trainAbove: Infinity,
    promo: 'none', labelPromo: 'accept',
  },
};

export const BOT_IDS: BotId[] = ['balanced', 'cautious', 'reckless', 'idle'];

// ---- Small helpers ----

type Result = ActionResult | StudioResult | LabelResult | GigResult | PromoResult;
/** Keep the new state if the action worked; a refused action changes nothing. */
const take = (s: GameState, r: Result): GameState => (r.error ? s : r.state);

const upkeep = (s: GameState): number =>
  s.band.members.reduce((sum, m) => sum + m.weeklyWage, 0) + tuning.week.overheadsPerWeek;

const canSpend = (s: GameState, p: Policy, cost: number): boolean => s.cash - cost >= upkeep(s) * p.reserveWeeks;

const weeksLeft = (s: GameState): number => scenario.turnLimitWeeks - s.week + 1;

/** Song ids that already have a mastered recording. */
const recordedSongs = (s: GameState): Set<string> => new Set(Object.values(s.recordingInfo ?? {}).map((i) => i.songId));

/** The band's average mood. */
const bandMood = (s: GameState): number =>
  s.band.members.length === 0 ? 0 : s.band.members.reduce((sum, m) => sum + m.mood, 0) / s.band.members.length;

/** A rough hit potential for a song before it is recorded, assuming an average take. g16: the room's producer adds hook points. */
function guessHit(s: GameState, hook: number, songStyle: GenreStyle, tier: StudioTier): number {
  const technical = Math.min(6, STUDIO_RULES.tiers[tier].fidelityCap);
  const t = STUDIO_RULES.tiers[tier];
  const production = Math.min(t.fidelityCap, STUDIO_RULES.production.takeWeight * technical + STUDIO_RULES.production.tierWeight * t.fidelityCap + t.polish);
  return hitPotential({ hook: hook + t.hookBonus, technical, production, songStyle, bandStyle: s.band.style });
}

// ---- Band: hiring and care ----

function hire(s: GameState, p: Policy): GameState {
  const want = Math.max(p.bandSize, BAND_RULES.band.minMembers);
  let state = s;
  while (state.band.members.length < Math.min(want, BAND_RULES.band.maxMembers)) {
    const taken = new Set<BandRole>(state.band.members.map((m) => m.role));
    // below the minimum the band is collapsing, so anyone will do
    const desperate = state.band.members.length < BAND_RULES.band.minMembers;
    const pool = state.market.hirePool.filter((c) => !taken.has(c.role) && (desperate || (c.weeklyWage <= p.maxWage && c.ego <= p.maxEgo)));
    // after a hire, the wages still have to leave enough to live on for the cautious ones
    const affordable = pool.filter((c) => p.reserveWeeks === 0 || state.cash - BAND_RULES.wages.hireFee >= (upkeep(state) + c.weeklyWage) * p.reserveWeeks);
    if (affordable.length === 0) break;
    const score = (c: BandMember): number =>
      p.hirePick === 'cheapest' ? -c.weeklyWage
        : p.hirePick === 'bigEgo' ? c.ego + c.starQuality
          : (c.skill + c.starQuality / 2) / c.weeklyWage;
    const pick = affordable.reduce((best, c) => (score(c) > score(best) ? c : best));
    const next = take(state, hireMember(state, { candidateId: pick.id }, rulesForState(state).band));
    if (next === state) break;
    state = next;
  }
  return state;
}

function care(s: GameState, p: Policy): GameState {
  if (!p.care) return s;
  let state = s;
  // the most worn-out first: a rest week brings mood and stamina back
  const tired = [...state.band.members]
    .filter((m) => m.stamina < 35 || m.mood < 40)
    .sort((a, b) => a.mood + a.stamina - (b.mood + b.stamina));
  for (const m of tired) {
    if (state.actionsLeft.band < 1) break;
    // never rest so many that the gigs can't go ahead
    if (state.band.members.filter((x) => x.resting).length >= 1) break;
    state = take(state, restMember(state, { memberId: m.id }, rulesForState(state).band));
  }
  // a favourite gift for anyone still low, when it is cheap enough
  for (const m of state.band.members) {
    if (state.actionsLeft.band < 1 || m.resting || m.mood >= 45) continue;
    const gift = BAND_RULES.gifts.find((g) => g.id === m.favoriteGift);
    if (!gift || gift.cost > 120 || !canSpend(state, p, gift.cost)) continue;
    state = take(state, giftMember(state, { memberId: m.id, giftId: gift.id }, rulesForState(state).band));
  }
  // spare cash and a spare action: train the weakest happy member
  if (state.cash > p.trainAbove && state.actionsLeft.band > 0) {
    const happy = state.band.members.filter((m) => !m.resting && m.mood >= 55 && m.stamina >= 50);
    if (happy.length > 0) {
      const weakest = happy.reduce((a, b) => (b.skill < a.skill ? b : a));
      state = take(state, trainMember(state, { memberId: weakest.id }, rulesForState(state).band));
    }
  }
  return state;
}

// ---- Studio: songs and recording ----

/** Is a new single needed soon? Nothing out, nothing waiting, and the last one is past its best. */
function wantsNewSingle(s: GameState): boolean {
  if (weeksLeft(s) < 3) return false;
  const unreleased = s.recordings.some((r) => !s.releases.some((x) => x.recordingIds.includes(r.id)));
  if (unreleased) return false;
  return s.releases.every((r) => releasePhase(r, s.week) === 'ended' || (releasePhase(r, s.week) === 'live' && weekOnSale(r, s.week) >= 3));
}

function songs(s: GameState, p: Policy): GameState {
  let state = s;
  const recorded = recordedSongs(state);
  const fresh = state.songs.filter((x) => !recorded.has(x.id));

  // buy a song when there is nothing new to record
  if (fresh.length === 0 && p.licence !== 'never') {
    const owned = new Set(state.songs.map((x) => x.id));
    const choices = STUDIO_RULES.catalogue.filter((c) => !owned.has(c.id));
    const ownHook = originalHook(state.band.members, state.band.style, 0);
    const ownGuess = guessHit(state, ownHook, state.band.style, p.studio);
    let pick = null as (typeof choices)[number] | null;
    if (p.licence === 'priciest') {
      pick = choices.reduce<typeof pick>((best, c) => (!best || c.fee > best.fee ? c : best), null);
    } else {
      // with no songs at all there is nothing to gig with, so any good song beats waiting for an original
      const bar = state.songs.length === 0 ? 0 : ownGuess + 3;
      // only songs in the band's own style: anything else plays badly at gigs
      for (const c of choices.filter((x) => x.style === state.band.style)) {
        const g = guessHit(state, c.hookPotential, c.style, p.studio);
        if (g > bar && (!pick || g > guessHit(state, pick.hookPotential, pick.style, p.studio))) pick = c;
      }
    }
    if (pick && canSpend(state, p, pick.fee + STUDIO_RULES.tiers[p.studio].price)) {
      state = take(state, licenseSong(state, { songId: pick.id }));
    }
  }

  // record the best unrecorded song when a new single is wanted
  const price = STUDIO_RULES.tiers[p.studio].price;
  if (wantsNewSingle(state) && !openSession(state) && studioActionsAvailable(state) > 0 && canSpend(state, p, price)) {
    const nowRecorded = recordedSongs(state);
    const candidates = state.songs.filter((x) => !nowRecorded.has(x.id));
    if (candidates.length > 0) {
      const best = candidates.reduce((a, b) =>
        (state.songInfo?.[b.id]?.hookPotential ?? 0) > (state.songInfo?.[a.id]?.hookPotential ?? 0) ? b : a);
      const booked = take(state, bookSession(state, { songId: best.id, tier: p.studio }));
      if (booked !== state) {
        state = booked;
        const session = openSession(state)!;
        state = take(state, masterSession(state, { bookingId: session.id, takeId: bestTake(session.takes!)!.takeId }));
      }
    }
  }

  // keep writing: originals are free, they only take a Studio action
  if ((state.writing?.length ?? 0) === 0 && studioActionsAvailable(state) > 0) {
    state = take(state, startOriginal(state));
  }
  return state;
}

// ---- Release: labels and singles ----

function release(s: GameState, p: Policy): GameState {
  let state = s;
  // g14: the label's promo stunt this week (no answer counts as doing it)
  if (state.promo && p.labelPromo === 'unlessUnhappy' && bandMood(state) < 45) {
    state = take(state, respondPromo(state, { choice: 'refuse' }));
  }
  if (weeksLeft(state) < 2) return state;

  // sign an offer that came back from last week's pitch
  const offers = openOffers(state);
  if (offers.length > 0 && !state.labelDeal) {
    const mid = offers.find((o) => tuning.labels[o.labelId as 'voltage']?.tier === 'mid');
    const biggest = offers.reduce((a, b) => (b.advanceCash > a.advanceCash ? b : a));
    const pick = p.label === 'preferMid' ? mid ?? biggest : biggest;
    state = take(state, signOffer(state, { offerId: pick.id }));
  }

  // the newest unreleased recording, if a single is wanted now
  const busy = state.releases.some((r) => releasePhase(r, state.week) === 'scheduled'
    || (releasePhase(r, state.week) === 'live' && weekOnSale(r, state.week) < 3));
  if (busy) return state;
  const waiting = state.recordings.filter((r) => !state.releases.some((x) => x.recordingIds.includes(r.id)));
  if (waiting.length === 0) return state;
  const rec = waiting.reduce((a, b) => ((state.recordingInfo?.[b.id]?.hitPotential ?? 0) > (state.recordingInfo?.[a.id]?.hitPotential ?? 0) ? b : a));

  const pitched = (state.pitches ?? []).some((x) => x.recordingId === rec.id)
    || (state.offers ?? []).some((x) => x.recordingId === rec.id)
    || (state.rejections ?? []).some((x) => x.recordingId === rec.id);
  if (p.label !== 'never' && !state.labelDeal && !pitched && weeksLeft(state) >= 4) {
    return take(state, pitchRecording(state, { recordingId: rec.id }));
  }
  if ((state.pitches ?? []).some((x) => x.recordingId === rec.id)) return state;   // still waiting for answers
  // signed for it, or no offer worth taking: out it goes (a self-release if there is no deal for it)
  return take(state, scheduleRelease(state, { recordingId: rec.id, leadWeeks: 1 }));
}

// ---- Promo for self-released singles (g15) ----

function promo(s: GameState, p: Policy): GameState {
  if (p.promo === 'none' || s.actionsLeft.release < 1) return s;
  // the newest self-release still on sale (or about to be)
  const singles = s.releases.filter((r) => isSelfRelease(r) && releasePhase(r, s.week) !== 'ended');
  if (singles.length === 0) return s;
  const single = singles.reduce((a, b) => (b.releaseWeek > a.releaseWeek ? b : a));
  const kind = p.promo === 'video' || (p.promo === 'radioOrVideo' && bandMood(s) < 50) ? 'youtube' : 'radio';
  if (!canSpend(s, p, promoCost(kind))) return s;
  return take(s, bookPromo(s, { kind, releaseId: single.id }));
}

// ---- Gigs ----

function gigs(s: GameState, p: Policy): GameState {
  let state = s;
  const G = rulesForState(state).gigs;   // g13a: venue fees as the level sets them
  const lead = leadSong(state);
  if (!lead) return state;
  const playing = state.band.members.filter((m) => !m.resting);
  if (playing.length < 2) return state;
  // a care bot plays one gig, not two, when the band is running on empty
  const worn = p.care && playing.some((m) => m.stamina < 40);
  const want = worn ? Math.min(1, p.gigsPerWeek) : p.gigsPerWeek;

  // clubs are a tougher room: a careful player waits until the band has some following
  const venues = openVenues(G).filter((v) => p.gigTiers.includes(v.tier) && (v.tier !== 'club' || state.band.hype >= p.clubsFromHype));
  const priceAt = (v: GigVenue): number => Math.round(G.tiers[v.tier].fairPrice * p.priceFactor);
  const takings = (v: GigVenue): number => {
    const price = priceAt(v);
    return moneyFor(attendanceFor(state.band.hype, v, price, 0, G), price, 6, v, G).net;
  };
  const BADGE_ORDER = { greatFit: 0, risky: 1, clash: 2 } as const;
  const badge = (v: GigVenue): number => BADGE_ORDER[styleBadge(lead.song.style, v, G).badge];
  const ranked = [...venues]
    .filter((v) => p.venuePick === 'biggest' || badge(v) < BADGE_ORDER.clash)
    .sort((a, b) =>
      p.venuePick === 'biggest' ? b.capacity - a.capacity
        : badge(a) - badge(b) || takings(b) - takings(a));

  for (let i = 0, booked = 0; i < ranked.length && booked < want; i++) {
    const v = ranked[i];
    if (p.care && takings(v) < 0) continue;
    const next = take(state, bookGig(state, { venueId: v.id, week: state.week, price: priceAt(v) }, G));
    if (next !== state) { state = next; booked++; }
  }
  return state;
}

// ---- One week, and one whole run ----

/** Everything a bot does in one week, before it presses Advance Week. */
export function botWeek(s: GameState, p: Policy): GameState {
  if (p.idle) return s;
  let state = hire(s, p);
  state = care(state, p);
  state = songs(state, p);
  state = release(state, p);
  state = promo(state, p);
  state = gigs(state, p);
  return state;
}

export interface RunResult {
  seed: number;
  won: boolean;
  cause: string;
  /** the week the run ended */
  endWeek: number;
  /** best chart position any single reached, null if none charted */
  peak: number | null;
  finalCash: number;
  /** the first week a single was in the Top 20, null if never */
  firstTop20: number | null;
  singles: number;
  /** g18: weeks played, and how many ended with less cash than they started (the week summary's money card) */
  weeks: number;
  redWeeks: number;
  /** the longest run of weeks in a row in the red */
  longestRed: number;
  /** weeks played before a single first reached the Top 20 (all of them if none did), and how many were in the red */
  weeksBeforeTop20: number;
  redWeeksBeforeTop20: number;
  /** the money card for week 4: gigs and sales less wages and overheads (null if the run ended sooner) */
  week4Net: number | null;
}

export function playRun(bot: BotId, seed: number, difficulty: Difficulty = 'normal'): RunResult {
  const p = POLICIES[bot];
  const ctx = weekContextFor(difficulty);
  let s = startingGame(seed, difficulty);
  let firstTop20: number | null = null;
  let weeks = 0, redWeeks = 0, longestRed = 0, run = 0, weeksBeforeTop20 = 0, redWeeksBeforeTop20 = 0;
  let week4Net: number | null = null;
  while (!s.outcome) {
    s = botWeek(s, p);
    const week = s.week;
    const { state, summary } = advanceWeek(s, ctx);
    s = state;
    const net = summary.cashAfter - summary.cashBefore;
    const red = net < 0;
    weeks++;
    if (red) { redWeeks++; run++; longestRed = Math.max(longestRed, run); } else run = 0;
    if (firstTop20 === null) { weeksBeforeTop20++; if (red) redWeeksBeforeTop20++; }
    if (week === 4) week4Net = net;
    if (firstTop20 === null && s.releases.some((r) => r.currentChartPos !== null && r.currentChartPos <= tuning.chart.top20)) firstTop20 = week;
  }
  const peaks = s.releases.map((r) => r.peakChartPos).filter((x): x is number => x !== null);
  return {
    seed,
    won: s.outcome.result === 'won',
    cause: s.outcome.cause,
    endWeek: s.outcome.week,
    peak: peaks.length > 0 ? Math.min(...peaks) : null,
    finalCash: Math.round(s.cash),
    firstTop20,
    singles: s.releases.length,
    weeks, redWeeks, longestRed, weeksBeforeTop20, redWeeksBeforeTop20, week4Net,
  };
}
