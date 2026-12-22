// rehab.ts -- g54: rehab, on levels that switch it on in their tuningOverrides ("rehab": { "on": true }; Christmas Number One).
//
// The clinic has a few beds (two). Sending someone is one Band action and a fee up front. They are away this week and
// next and back the week after; a second stay for the same member is a week longer. While they're away they sit out like
// a rest week (the `resting` flag, so gigs and the studio already go ahead without them), but with no rest-week mood gain,
// no scandals, no interviews, tasks or training, and wages still due. There is no early exit.
//
// When they come back their stamina is better and their mood a little lower, and their scandal risk starts at about a
// quarter of normal and climbs back to normal over six weeks (trouble.ts reads who is away and who is fresh out from
// here). How the effect wears off is copied into the save when they come out, so a save never depends on today's numbers.
//
// Numbers come from tuning.json "rehab" (a level can change them in tuningOverrides; difficulty.ts rulesForLevel carries
// them). Nothing here draws a random number. Pure functions only. Other levels never call any of this and nothing is
// written to their saves.

import { scenarioById, scenarioTextById } from '../content/scenarios';
import type { BandMember, GameState, RehabState } from '../state/types';
import type { WeekEvent } from './events';

export interface RehabRules {
  /** a level switches rehab on in its tuningOverrides ("rehab": { "on": true }); off everywhere else */
  on: boolean;
  beds: number;
  /** paid up front */
  fee: number;
  /** Band actions it takes to send someone */
  actions: number;
  /** weeks away on a first stay, and the extra weeks on every stay after it */
  weeks: number;
  extraWeeks: number;
  /** mood on coming back (a small drop) */
  returnMood: number;
  /** the share of normal risk on the first week back, and how many weeks it takes to climb to all of it */
  freshFactor: number;
  freshWeeks: number;
}

/** The rules from a (merged) tuning object. */
export const rehabRulesFrom = (t: { rehab: RehabRules }): RehabRules => t.rehab;

/** True on a level that switches rehab on. */
export const rehabOn = (s: Pick<GameState, 'scenarioId'>): boolean =>
  (scenarioById(s.scenarioId)?.tuningOverrides as { rehab?: { on?: boolean } } | undefined)?.rehab?.on === true;

const NONE: RehabState = { stays: [], been: {}, fresh: {} };
export const rehabOf = (s: Pick<GameState, 'rehab'>): RehabState => s.rehab ?? NONE;

// ---- Who is where ----

export type Stay = RehabState['stays'][number];

/** The bed a member is in this week, or undefined. */
export const stayOf = (s: Pick<GameState, 'rehab' | 'week'>, memberId: string): Stay | undefined =>
  rehabOf(s).stays.find((x) => x.memberId === memberId && x.untilWeek >= s.week);

/** True while a member is in a bed. */
export const isAway = (s: Pick<GameState, 'rehab' | 'week'>, memberId: string): boolean => stayOf(s, memberId) !== undefined;

/** The beds in use this week, soonest to come back first. */
export const occupied = (s: Pick<GameState, 'rehab' | 'week'>): Stay[] =>
  rehabOf(s).stays.filter((x) => x.untilWeek >= s.week).sort((a, b) => a.untilWeek - b.untilWeek);

export const bedsFree = (s: Pick<GameState, 'rehab' | 'week'>, rules: RehabRules): number => Math.max(0, rules.beds - occupied(s).length);

/** The first week a bed is free again (the week after the soonest stay ends), or null if a bed is free now. */
export const nextBedWeek = (s: Pick<GameState, 'rehab' | 'week'>, rules: RehabRules): number | null =>
  bedsFree(s, rules) > 0 ? null : occupied(s)[0].untilWeek + 1;

/** How many stays a member has had. */
export const stayCount = (s: Pick<GameState, 'rehab'>, memberId: string): number => rehabOf(s).been[memberId] ?? 0;

/** How many weeks a stay would be for this member: a second stay is longer. */
export const stayWeeks = (s: Pick<GameState, 'rehab'>, memberId: string, rules: RehabRules): number =>
  rules.weeks + (stayCount(s, memberId) > 0 ? rules.extraWeeks : 0);

/** The week a member would be back if they were sent this week. */
export const backWeekIf = (s: Pick<GameState, 'rehab' | 'week'>, memberId: string, rules: RehabRules): number =>
  s.week + stayWeeks(s, memberId, rules);

// ---- Fresh out ----

/** The week a member who came out is back to normal, or null if they are not fresh out (any more). */
export function freshUntil(s: Pick<GameState, 'rehab' | 'week'>, memberId: string): number | null {
  const f = rehabOf(s).fresh[memberId];
  if (!f || isAway(s, memberId)) return null;
  const done = f.week + f.weeks;
  return s.week < done ? done : null;
}

/** The share of normal risk a member has this week: 1 for anyone who isn't fresh out, else the climb back from freshFactor. */
export function freshFactorOf(s: Pick<GameState, 'rehab' | 'week'>, memberId: string): number {
  const f = rehabOf(s).fresh[memberId];
  if (!f) return 1;
  const gone = Math.max(0, s.week - f.week);
  return gone >= f.weeks ? 1 : f.start + ((1 - f.start) * gone) / f.weeks;
}

// ---- Sending someone ----

export type SendRefusal = 'gameOver' | 'notRehab' | 'noMember' | 'away' | 'resting' | 'busy' | 'bedsFull' | 'noActions' | 'noCash';

/** The reasons that have nothing to do with who is going: the game is over, no bed, no Band action or not enough cash. */
export type OverallRefusal = 'gameOver' | 'notRehab' | 'bedsFull' | 'noActions' | 'noCash';

export interface SendResult { state: GameState; error: SendRefusal | null; /** the first week they are back */ back?: number }

/** What a member is doing this week that keeps them out of the paper ('train', 'interview' or a task id), or null. Same as trouble.ts busyWith. */
const busyThisWeek = (s: GameState, memberId: string): string | null => {
  const busy = s.trouble?.busy;
  return busy && busy.week === s.week ? busy.by[memberId] ?? null : null;
};

/** Whether anyone could be sent at all this week, whoever it is. */
export function overallRefusal(s: GameState, rules: RehabRules | undefined): OverallRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!rules || !rehabOn(s)) return 'notRehab';
  if (bedsFree(s, rules) === 0) return 'bedsFull';
  if (s.actionsLeft.band < rules.actions) return 'noActions';
  if (s.cash < rules.fee) return 'noCash';
  return null;
}

export function sendRefusal(s: GameState, a: { memberId: string }, rules: RehabRules | undefined): SendRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!rules || !rehabOn(s)) return 'notRehab';
  const m = s.band.members.find((x) => x.id === a.memberId);
  if (!m) return 'noMember';
  if (isAway(s, m.id)) return 'away';
  if (m.resting) return 'resting';
  if (busyThisWeek(s, m.id) !== null) return 'busy';
  return overallRefusal(s, rules);
}

/**
 * Sends a member to rehab: the fee and the Band actions are paid now, and they're away from this week until their last
 * week is over. Unchanged (with the reason) if it can't be done.
 */
export function sendToRehab(s: GameState, a: { memberId: string }, rules: RehabRules | undefined): SendResult {
  const error = sendRefusal(s, a, rules);
  if (error) return { state: s, error };
  const r = rules!;
  const weeks = stayWeeks(s, a.memberId, r);
  const cur = rehabOf(s);
  const { [a.memberId]: _fresh, ...stillFresh } = cur.fresh;
  const rehab: RehabState = {
    stays: [...cur.stays, { memberId: a.memberId, fromWeek: s.week, untilWeek: s.week + weeks - 1 }],
    been: { ...cur.been, [a.memberId]: stayCount(s, a.memberId) + 1 },
    fresh: stillFresh,
  };
  const members = s.band.members.map((m) => (m.id === a.memberId ? { ...m, resting: true } : m));
  return {
    state: { ...s, cash: s.cash - r.fee, actionsLeft: { ...s.actionsLeft, band: s.actionsLeft.band - r.actions }, band: { ...s.band, members }, rehab },
    error: null,
    back: s.week + weeks,
  };
}

// ---- The weekly move (step 6) ----

export interface RehabWeekResult {
  /** the members, with everyone still in a bed kept out of next week as well */
  members: BandMember[];
  rehab: RehabState;
  events: WeekEvent[];
}

/** The words key for a member coming back: their own line if the level wrote one, else the plain one. */
function backKey(scenarioId: string, memberId: string): string {
  const own = (scenarioTextById(scenarioId)?.rehab as { out?: Record<string, string> } | undefined)?.out?.[memberId];
  return own ? `rehab.out.${memberId}` : 'rehab.outPlain';
}

/** Does this member's stay end with this week? Step 6 uses it to give them the "back from rehab" mood. */
export const comingBack = (s: Pick<GameState, 'rehab' | 'week'>, memberId: string): boolean =>
  rehabOf(s).stays.some((x) => x.memberId === memberId && x.untilWeek <= s.week);

/**
 * Step 6: anyone whose last week this is comes back (and is fresh out from next week); everyone else still in a bed stays
 * out of next week too. Null on a level without rehab or while nobody has been sent.
 */
export function rehabWeek(state: GameState, members: BandMember[], rules: RehabRules): RehabWeekResult | null {
  const cur = state.rehab;
  if (!cur || cur.stays.length === 0) return null;
  const events: WeekEvent[] = [];
  const stays: Stay[] = [];
  const fresh = { ...cur.fresh };
  let out = members;
  for (const stay of cur.stays) {
    if (!out.some((m) => m.id === stay.memberId)) continue;   // gone from the band; their bed is free
    if (stay.untilWeek <= state.week) {
      fresh[stay.memberId] = { week: state.week + 1, start: rules.freshFactor, weeks: rules.freshWeeks };
      events.push({ type: 'gossip', textKey: backKey(state.scenarioId, stay.memberId), memberId: stay.memberId });
    } else {
      stays.push(stay);
      out = out.map((m) => (m.id === stay.memberId ? { ...m, resting: true } : m));
    }
  }
  return { members: out, rehab: { ...cur, stays, fresh }, events };
}
