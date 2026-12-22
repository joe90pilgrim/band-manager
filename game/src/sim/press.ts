// press.ts -- the Press tab's rules (g28): interviews and small scandals.
//
// Interviews: pick an outlet and which member goes. Booking is free and uses one Press action. The result is
// rolled when the week ends (step 4, media and hype) from a seeded stream and goes in the week summary. How it
// goes depends on the member's star quality and mood: good (hype up), flat, disaster (hype and mood down) or,
// rarely, viral (big hype). A member with the `unpredictable` trait widens the spread: more disasters and more
// viral moments, fewer ordinary ones.
//
// Scandals: a seeded weekly chance, higher with party animals in the band and with high hype, switched on by a
// level (week tuning scandalsFromWeek). Each arrives as a decision card in the g22 inbox: deny it, spin it or lean in.
//
// Pure functions only: (state, args) in, new state out. Every draw comes from state/rng.ts. Numbers come from
// tuning.json "press" and the decision templates; words from en.json.

import tuningJson from '../content/tuning.json';
import enJson from '../content/en.json';
import type { BandMember, Decision, GameState, InterviewBooking } from '../state/types';
import { intIn, streamFor } from '../state/rng';
import type { InterviewEvent, WeekEvent } from './events';
import { BAND_RULES } from './band';
import { DECISION_TEMPLATES, createDecision } from './decisions';
import { markBusy } from './trouble';
import { isAway } from './rehab';

// ---- Rules (tuning.json + en.json) ----

export type InterviewOutcome = InterviewEvent['outcome'];
export const INTERVIEW_OUTCOMES: readonly InterviewOutcome[] = ['good', 'flat', 'disaster', 'viral'];

export interface OutletRules {
  id: string;
  /** the base chance of a disaster, at the worst star quality */
  risk: number;
  /** the base chance of going viral, at the best star quality */
  viral: number;
  good: [number, number];
  viralHype: [number, number];
  disaster: [number, number];
  goodMood: number;
  disasterMood: number;
  /** weeks the outlet rests after an interview (g41); missing means none */
  restWeeks?: number;
}

export interface PressRules {
  starWeight: number;
  moodWeight: number;
  goodFloor: number;
  goodSlope: number;
  unpredictableSpread: number;
  outlets: OutletRules[];
  scandal: { baseChance: number; perPartyAnimal: number; hypeFrom: number; perHypePoint: number; maxChance: number };
  /** how many result lines en.json has for each outcome */
  lineCount: Record<InterviewOutcome, number>;
}

type TuningShape = { press: Omit<PressRules, 'lineCount'> };
type EnShape = { press: { outcomes: Record<InterviewOutcome, string[]> } };

export function pressRulesFrom(t: TuningShape, e: EnShape): PressRules {
  const o = e.press.outcomes;
  return { ...t.press, lineCount: { good: o.good.length, flat: o.flat.length, disaster: o.disaster.length, viral: o.viral.length } };
}

export const PRESS_RULES: PressRules = pressRulesFrom(tuningJson as unknown as TuningShape, enJson as unknown as EnShape);

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

export const UNPREDICTABLE = 'unpredictable';
export const PARTY_ANIMAL = 'party_animal';

/** Interviews paid for (booked) this week and not yet carried out. */
export const queuedInterviews = (s: GameState): InterviewBooking[] => s.pressQueue ?? [];

// ---- Odds ----

export interface InterviewOdds { good: number; flat: number; disaster: number; viral: number }

/** How good a member is in front of a microphone: star quality and mood, 0 to 1. */
export const qualityOf = (m: Pick<BandMember, 'starQuality' | 'mood'>, rules: PressRules = PRESS_RULES): number =>
  clamp((m.starQuality * rules.starWeight + m.mood * rules.moodWeight) / 100, 0, 1);

/** The chance of each outcome. They add up to 1. */
export function oddsFor(outlet: OutletRules, member: Pick<BandMember, 'starQuality' | 'mood' | 'traits'>, rules: PressRules = PRESS_RULES): InterviewOdds {
  const q = qualityOf(member, rules);
  const spread = member.traits.includes(UNPREDICTABLE) ? rules.unpredictableSpread : 1;
  let disaster = outlet.risk * (1 - q) * spread;
  let viral = outlet.viral * q * spread;
  const wild = disaster + viral;
  if (wild > 0.9) { disaster = (disaster * 0.9) / wild; viral = (viral * 0.9) / wild; }
  const rest = 1 - disaster - viral;
  const good = rest * clamp(rules.goodFloor + rules.goodSlope * q, 0, 1);
  return { good, flat: rest - good, disaster, viral };
}

/** The outcome for a roll from 0 up to (not including) 1: disaster first, then viral, good and flat. */
export function outcomeFor(roll: number, odds: InterviewOdds): InterviewOutcome {
  if (roll < odds.disaster) return 'disaster';
  if (roll < odds.disaster + odds.viral) return 'viral';
  if (roll < odds.disaster + odds.viral + odds.good) return 'good';
  return 'flat';
}

export const outletById = (id: string, rules: PressRules = PRESS_RULES): OutletRules | undefined => rules.outlets.find((o) => o.id === id);

// ---- Booking ----

/** The week an outlet is free again, or null if it is free now. */
export function restingUntil(s: GameState, outletId: string): number | null {
  const until = s.pressRestUntil?.[outletId];
  return until !== undefined && s.week < until ? until : null;
}

export type InterviewRefusal = 'gameOver' | 'noOutlet' | 'noMember' | 'noActions' | 'memberBusy' | 'memberAway' | 'outletResting';

export interface InterviewResult { state: GameState; error: InterviewRefusal | null }

export function interviewRefusal(s: GameState, a: { outletId: string; memberId: string }, rules: PressRules = PRESS_RULES): InterviewRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!outletById(a.outletId, rules)) return 'noOutlet';
  if (!s.band.members.some((m) => m.id === a.memberId)) return 'noMember';
  if (queuedInterviews(s).some((b) => b.memberId === a.memberId)) return 'memberBusy';
  if (isAway(s, a.memberId)) return 'memberAway';   // g54: nobody gives interviews from a rehab bed
  if (s.actionsLeft.prFixer < 1) return 'noActions';
  if (restingUntil(s, a.outletId) !== null) return 'outletResting';
  return null;
}

/** Books an interview: free, and it uses one Press action. It is carried out when the week ends. g53: on a level with trouble it keeps the member busy this week. */
export function bookInterview(s: GameState, a: { outletId: string; memberId: string }, rules: PressRules = PRESS_RULES): InterviewResult {
  const error = interviewRefusal(s, a, rules);
  if (error) return { state: s, error };
  const booking: InterviewBooking = { id: `interview-${s.week}-${queuedInterviews(s).length + 1}`, outletId: a.outletId, memberId: a.memberId, week: s.week };
  const rest = outletById(a.outletId, rules)?.restWeeks ?? 0;
  return {
    state: markBusy({
      ...s, actionsLeft: { ...s.actionsLeft, prFixer: s.actionsLeft.prFixer - 1 }, pressQueue: [...queuedInterviews(s), booking],
      ...(rest > 0 ? { pressRestUntil: { ...(s.pressRestUntil ?? {}), [a.outletId]: s.week + rest } } : {}),
    }, a.memberId, 'interview'),
    error: null,
  };
}

// ---- Carrying them out (step 4) ----

/**
 * End of week: every booked interview is carried out. Hype moves by the outcome (kept between 0 and 100), the
 * member's mood moves with it, and the queue is emptied. The draws come from streamFor(s, 'interview', booking id).
 */
export function resolveInterviews(s: GameState, rules: PressRules = PRESS_RULES): { state: GameState; events: WeekEvent[]; active: boolean } {
  const queue = queuedInterviews(s);
  if (queue.length === 0) return { state: s, events: [], active: false };
  let state: GameState = s;
  const events: WeekEvent[] = [];
  for (const b of queue) {
    const outlet = outletById(b.outletId, rules);
    const member = state.band.members.find((m) => m.id === b.memberId);
    if (!outlet || !member) continue;   // they left the band, or the outlet is gone: nothing to report
    const r = streamFor(s, 'interview', b.id);
    const outcome = outcomeFor(r(), oddsFor(outlet, member, rules));
    const range = outcome === 'good' ? outlet.good : outcome === 'viral' ? outlet.viralHype : outcome === 'disaster' ? outlet.disaster : null;
    const hype = range ? intIn(r, range[0], range[1]) : 0;
    const lineIndex = intIn(r, 0, Math.max(0, rules.lineCount[outcome] - 1));
    const mood = outcome === 'disaster' ? outlet.disasterMood : outcome === 'flat' ? 0 : outlet.goodMood;

    const from = state.band.hype;
    const to = clamp(from + hype, 0, 100);
    if (to !== from) {
      state = { ...state, band: { ...state.band, hype: to } };
      events.push({ type: 'hypeChange', from, to, reason: 'press' });
    }
    if (mood !== 0) {
      const now = clamp(member.mood + mood, BAND_RULES.mood.min, BAND_RULES.mood.max);
      if (now !== member.mood) {
        state = { ...state, band: { ...state.band, members: state.band.members.map((m) => (m.id === member.id ? { ...m, mood: now } : m)) } };
        events.push({ type: 'moodChange', memberId: member.id, from: member.mood, to: now, reasonKey: 'band.moodReason.interview' });
      }
    }
    events.push({ type: 'interview', outletId: b.outletId, memberId: b.memberId, outcome, hype: to - from, lineIndex });
  }
  const { pressQueue: _done, ...rest } = state;
  return { state: rest, events, active: true };
}

// ---- Scandals ----

/** The decision kinds that are scandals, in the order tuning.json lists them. */
export const SCANDAL_KINDS: readonly string[] = Object.keys(DECISION_TEMPLATES).filter((k) => k.startsWith('scandal'));

export const isScandal = (d: Pick<Decision, 'kind'>): boolean => d.kind.startsWith('scandal');

/** The chance a scandal breaks this week: a base chance, plus each party animal, plus hype above the line. */
export function scandalChance(s: GameState, rules: PressRules = PRESS_RULES): number {
  const c = rules.scandal;
  const party = s.band.members.filter((m) => m.traits.includes(PARTY_ANIMAL)).length;
  const over = Math.max(0, s.band.hype - c.hypeFrom);
  return clamp(c.baseChance + party * c.perPartyAnimal + over * c.perHypePoint, 0, c.maxChance);
}

/**
 * Maybe a scandal breaks this week. It goes to the inbox for next week (one at a time: none while another waits
 * unanswered). `from` is the level's scandalsFromWeek; without it, never. Draws come from streamFor(s, 'scandal').
 */
export function rollScandal(s: GameState, from: number | undefined, rules: PressRules = PRESS_RULES): Decision | null {
  if (from === undefined || s.week < from || SCANDAL_KINDS.length === 0 || s.band.members.length === 0) return null;
  if ((s.decisions ?? []).some(isScandal)) return null;
  const r = streamFor(s, 'scandal', s.week);
  if (r() >= scandalChance(s, rules)) return null;
  const kind = SCANDAL_KINDS[intIn(r, 0, SCANDAL_KINDS.length - 1)];
  // a party animal is the one in the papers if there is one
  const party = s.band.members.filter((m) => m.traits.includes(PARTY_ANIMAL));
  const pool = party.length > 0 ? party : s.band.members;
  const member = pool[intIn(r, 0, pool.length - 1)];
  return createDecision({ week: s.week + 1 }, { kind, id: `scandal-${s.week}`, memberId: member.id, vars: { name: member.name } });
}
