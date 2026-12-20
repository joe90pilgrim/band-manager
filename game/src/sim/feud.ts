// feud.ts -- g34: the sibling feud meter (SPEC-gameplay.md section 4.7).
//
// One number, 0 to 100, for how the two siblings feel about each other. It goes up a little every busy week, with
// each studio session, with a gig where one of them gets the credit, with low mood and with stories about them. It
// comes down with quiet weeks, a gift to both in the same week, a chart hit or a great review, and peace talks.
// Four states: Getting on, Bickering (small chemistry penalty), Rows (bigger penalty, wobblier gigs) and On the edge
// (each week a seeded chance one storms off for a week or two). Reaching the top means one leaves for good.
//
// A level switches it on with "feud" in its scenario file; the numbers are tuning.json "feud", which the level's
// tuningOverrides.feud may change. Difficulty scales the starting level and the pushes (g37: tuning.difficulty
// feudStart and feudPush; Normal is 1, so unchanged). Every level without it is untouched. Every draw comes from streamFor.

import tuningJson from '../content/tuning.json';
import { scenarioById } from '../content/scenarios';
import type { BandMember, Difficulty, FeudState, GameState } from '../state/types';
import { intIn, streamFor } from '../state/rng';
import type { WeekEvent } from './events';
import { difficultyOf, mergeTuning } from './difficulty';

export interface FeudStateRule { id: string; from: number; chemistryPenalty: number; gigWobble: number }

export interface FeudRules {
  start: number;
  leaveAt: number;
  /** the four states, lowest first */
  states: FeudStateRule[];
  push: { busyWeek: number; perSession: number; creditGig: number; lowMoodBelow: number; lowMood: number; namedStory: number; namedEvents: string[] };
  pull: { restWeek: number; giftBoth: number; chartHit: number; chartHitTop: number; greatReview: number; greatReviewScore: number; greatReviewStars: number };
  stormOff: { chance: number; minWeeks: number; maxWeeks: number };
  peaceTalks: { actions: number; cost: number; successBase: number; successPerPoint: number; successMin: number; talkedOut: number; walkedOut: number };
}

export interface FeudSetup { rules: FeudRules; members: string[]; newBandKey: string }

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** g37: difficulty's feud multipliers. At 1 (Normal) the rules come back unchanged. */
function scaleFeud(r: FeudRules, start: number, push: number): FeudRules {
  const sc = (n: number, k: number): number => (k === 1 ? n : Math.round(n * k));
  if (start === 1 && push === 1) return r;
  const p = r.push;
  return { ...r, start: sc(r.start, start), push: { ...p, busyWeek: sc(p.busyWeek, push), perSession: sc(p.perSession, push), creditGig: sc(p.creditGig, push), lowMood: sc(p.lowMood, push), namedStory: sc(p.namedStory, push) } };
}

/** The feud for a level on a difficulty, or null when the level hasn't switched it on. */
export function feudSetupFor(scenarioId: string, difficulty: Difficulty = 'normal'): FeudSetup | null {
  const scenario = scenarioById(scenarioId);
  if (!scenario?.feud) return null;
  const merged = mergeTuning(tuningJson as unknown as { feud: FeudRules; difficulty: Record<Difficulty, { feudStart?: number; feudPush?: number }> }, scenario.tuningOverrides ?? {});
  const m = merged.difficulty[difficulty] ?? {};
  const rules = scaleFeud(merged.feud, m.feudStart ?? 1, m.feudPush ?? 1);
  return { rules, members: scenario.feud.members, newBandKey: scenario.feud.newBandKey };
}

/** The feud as it stands: the saved one, or a fresh meter on a level that has one and hasn't saved it yet. */
export function feudOf(s: Pick<GameState, 'scenarioId' | 'feud' | 'difficulty'>, setup: FeudSetup | null = feudSetupFor(s.scenarioId, difficultyOf(s))): FeudState | null {
  if (!setup) return null;
  return s.feud ?? { level: setup.rules.start, members: [...setup.members] };
}

/** Which state (0 to 3) a level is in. */
export function stateIndex(level: number, rules: FeudRules): number {
  let i = 0;
  rules.states.forEach((st, n) => { if (level >= st.from) i = n; });
  return i;
}

export const stateId = (level: number, rules: FeudRules): string => rules.states[stateIndex(level, rules)].id;

/** A feud state written back without any undefined keys (saves never hold undefined). */
function tidy(f: FeudState): FeudState {
  const out = { ...f } as Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out as unknown as FeudState;
}

const setResting = (members: BandMember[], id: string, on: boolean): BandMember[] =>
  members.map((m) => {
    if (m.id !== id) return m;
    if (on) return { ...m, resting: true };
    const { resting: _drop, ...rest } = m;
    return rest;
  });

// ---- The weekly move (step 6) ----

export interface FeudWeekInput {
  /** the state as step 6 found it (its week, seed, bookings and feud) */
  state: GameState;
  /** the members after this week's moods, gossip and walk-outs */
  members: BandMember[];
  /** every event so far this week, step 6's own included */
  events: readonly WeekEvent[];
}

export interface FeudWeekResult {
  members: BandMember[];
  feud: FeudState;
  /** taken off the band's chemistry for the state the meter is now in */
  chemistryPenalty: number;
  events: WeekEvent[];
}

/** How far the meter moves this week, before any clamp. */
export function weeklyDelta(input: FeudWeekInput, feud: FeudState, rules: FeudRules): number {
  const { state, members, events } = input;
  const pair = new Set(feud.members);
  const sibs = members.filter((m) => pair.has(m.id));
  const away = feud.away?.memberId;
  const { push, pull } = rules;
  const sessions = state.bookings.filter((b) => b.kind === 'studio' && b.week === state.week && (b.takes?.length ?? 0) > 0).length;
  const reviews = events.flatMap((e) => (e.type === 'gigReview' ? [e.review] : []));
  const busy = sessions > 0 || reviews.length > 0;
  const rested = sibs.some((m) => m.id !== away && state.band.members.find((x) => x.id === m.id)?.resting === true);

  let d = 0;
  if (busy) d += push.busyWeek;
  if (!busy || rested) d -= pull.restWeek;
  d += sessions * push.perSession;
  for (const r of reviews) {
    if (r.standoutMemberId !== '' && pair.has(r.standoutMemberId)) d += push.creditGig;   // one of them got the review line
    if (r.finalReviewOutOf10 >= pull.greatReviewScore) d -= pull.greatReview;
  }
  for (const e of events) {
    if (e.type === 'magazineReview' && e.stars >= pull.greatReviewStars) d -= pull.greatReview;
    if (e.type === 'chartMove' && e.to !== null && e.to <= pull.chartHitTop && (e.from === null || e.from > pull.chartHitTop)) d -= pull.chartHit;
    if (e.type === 'gossip' && e.memberId !== undefined && pair.has(e.memberId)) d += push.namedStory;
    if (e.type === 'decisionResolved' && push.namedEvents.includes(e.kind)) d += push.namedStory;
  }
  for (const m of sibs) if (m.mood < push.lowMoodBelow) d += push.lowMood;
  if (feud.gifts?.week === state.week && feud.members.every((id) => feud.gifts!.ids.includes(id))) d -= pull.giftBoth;
  return d;
}

/** Step 6: moves the meter and carries out what its state means. Null on a level without a feud. */
export function feudWeek(input: FeudWeekInput): FeudWeekResult | null {
  const setup = feudSetupFor(input.state.scenarioId, difficultyOf(input.state));
  const start = feudOf(input.state, setup);
  if (!setup || !start) return null;
  const { rules } = setup;
  const { state } = input;
  const week = state.week;
  let members = input.members;
  const events: WeekEvent[] = [];
  const nameOf = (id: string): string => members.find((m) => m.id === id)?.name ?? '';

  // Once one has gone, or if either is no longer in the band, the meter stops.
  const sibs = members.filter((m) => start.members.includes(m.id));
  if (start.left || sibs.length < start.members.length) {
    return { members, feud: tidy({ ...start, gifts: undefined }), chemistryPenalty: 0, events };
  }

  const fromIdx = stateIndex(start.level, rules);
  const level = clamp(start.level + weeklyDelta(input, start, rules), 0, rules.leaveAt);
  const toIdx = stateIndex(level, rules);
  let feud: FeudState = { ...start, level, gifts: undefined };
  const base = { from: start.level, to: level, fromState: rules.states[fromIdx].id, toState: rules.states[toIdx].id };

  if (level >= rules.leaveAt) {
    // One leaves for good: the unhappier one, or a seeded pick if they are as fed up as each other.
    const [a, b] = sibs;
    const leaver = a.mood < b.mood ? a : b.mood < a.mood ? b : sibs[intIn(streamFor(state, 'feud-leave'), 0, 1)];
    members = members.filter((m) => m.id !== leaver.id);
    feud = { ...feud, away: undefined, left: { memberId: leaver.id, name: leaver.name, week } };
    events.push({ type: 'feud', kind: 'left', ...base, memberId: leaver.id, name: leaver.name, bandKey: setup.newBandKey });
    events.push({ type: 'memberQuit', memberId: leaver.id, name: leaver.name, reasonKey: 'feud.quitReason' });
    return { members, feud: tidy(feud), chemistryPenalty: rules.states[toIdx].chemistryPenalty, events };
  }

  if (toIdx !== fromIdx) {
    feud.crossedWeek = week;
    events.push({ type: 'feud', kind: 'cross', ...base });
  }

  // Storming off: an away sister misses everything (she sits out like a rest week) until her last week is over.
  if (feud.away) {
    if (feud.away.untilWeek <= week) {
      events.push({ type: 'feud', kind: 'back', ...base, memberId: feud.away.memberId, name: nameOf(feud.away.memberId) });
      feud.away = undefined;
    } else members = setResting(members, feud.away.memberId, true);
  } else if (toIdx === rules.states.length - 1) {
    const r = streamFor(state, 'feud-storm');
    if (r() < rules.stormOff.chance) {
      const who = sibs[intIn(r, 0, sibs.length - 1)];
      const weeks = intIn(r, rules.stormOff.minWeeks, rules.stormOff.maxWeeks);
      feud.away = { memberId: who.id, fromWeek: week + 1, untilWeek: week + weeks };
      members = setResting(members, who.id, true);
      events.push({ type: 'feud', kind: 'stormOff', ...base, memberId: who.id, name: who.name, untilWeek: week + weeks });
    }
  }

  return { members, feud: tidy(feud), chemistryPenalty: rules.states[toIdx].chemistryPenalty, events };
}

/** Step 7: true once a sibling has left for good. */
export const siblingLeft = (s: GameState): boolean => s.feud?.left !== undefined;

// ---- Gigs (step 3) ----

/**
 * The state a gig is played from: at Rows and above each sibling's playing wobbles by a seeded few skill points, up
 * or down. Only used for the performance; nothing here is saved. Unchanged on a level without a feud.
 */
export function gigStateWithFeud(s: GameState, bookingId: string): GameState {
  const setup = feudSetupFor(s.scenarioId, difficultyOf(s));
  const feud = feudOf(s, setup);
  if (!setup || !feud || feud.left) return s;
  const wobble = setup.rules.states[stateIndex(feud.level, setup.rules)].gigWobble;
  if (wobble <= 0) return s;
  const members = s.band.members.map((m) => {
    if (!feud.members.includes(m.id)) return m;
    const d = intIn(streamFor(s, 'feud-wobble', `${bookingId}:${m.id}`), -wobble, wobble);
    if (d < 0) return { ...m, nextGigPenalty: (m.nextGigPenalty ?? 0) - d };
    if (d > 0) return { ...m, nextGigBoost: (m.nextGigBoost ?? 0) + d };
    return m;
  });
  return { ...s, band: { ...s.band, members } };
}

// ---- Player actions ----

export type TalksRefusal = 'noFeud' | 'doneThisWeek' | 'noActions' | 'noCash';

export interface TalksResult {
  state: GameState;
  error: TalksRefusal | null;
  outcome?: 'talkedOut' | 'walkedOut';
  fromState?: string;
  toState?: string;
  /** walked out: who left the room */
  walkerId?: string;
  /** talked out: the sister who had stormed off and is now coming back */
  backId?: string;
}

/** The chance peace talks go well at this level: worse the higher the meter. */
export function talksChance(level: number, rules: FeudRules): number {
  const t = rules.peaceTalks;
  return Math.max(t.successMin, t.successBase - t.successPerPoint * level);
}

/** Peace talks: one Band action and some cash, once a week. A seeded result: they talk it out, or one walks out. */
export function peaceTalks(s: GameState): TalksResult {
  const setup = feudSetupFor(s.scenarioId, difficultyOf(s));
  const feud = feudOf(s, setup);
  if (!setup || !feud || feud.left) return { state: s, error: 'noFeud' };
  const t = setup.rules.peaceTalks;
  if (feud.talksWeek === s.week) return { state: s, error: 'doneThisWeek' };
  if (s.actionsLeft.band < t.actions) return { state: s, error: 'noActions' };
  if (s.cash < t.cost) return { state: s, error: 'noCash' };

  const r = streamFor(s, 'peace-talks');
  const good = r() < talksChance(feud.level, setup.rules);
  const fromState = stateId(feud.level, setup.rules);
  const level = good ? clamp(feud.level - t.talkedOut, 0, setup.rules.leaveAt) : clamp(feud.level + t.walkedOut, 0, setup.rules.leaveAt - 1);
  let next: FeudState = { ...feud, level, talksWeek: s.week, talksFrom: fromState };
  let members = s.band.members;
  let backId: string | undefined;
  let walkerId: string | undefined;
  if (good && next.away) {
    backId = next.away.memberId;
    members = setResting(members, backId, false);
    next = { ...next, away: undefined };
  }
  if (!good) {
    const here = feud.members.filter((id) => id !== feud.away?.memberId && members.some((m) => m.id === id));
    walkerId = here.length > 0 ? here[intIn(r, 0, here.length - 1)] : feud.members[0];
  }
  const state: GameState = {
    ...s,
    cash: s.cash - t.cost,
    actionsLeft: { ...s.actionsLeft, band: s.actionsLeft.band - t.actions },
    band: { ...s.band, members },
    feud: tidy(next),
  };
  return {
    state, error: null, outcome: good ? 'talkedOut' : 'walkedOut', fromState, toState: stateId(level, setup.rules),
    ...(walkerId ? { walkerId } : {}), ...(backId ? { backId } : {}),
  };
}

/** A gift was given: remember it, so a gift to both siblings in the same week calms the feud at week end. */
export function noteGift(s: GameState, memberId: string): GameState {
  const feud = feudOf(s);
  if (!feud || feud.left || !feud.members.includes(memberId)) return s;
  const ids = feud.gifts?.week === s.week ? feud.gifts.ids : [];
  if (ids.includes(memberId)) return s;
  return { ...s, feud: { ...feud, gifts: { week: s.week, ids: [...ids, memberId] } } };
}
