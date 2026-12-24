// store.ts -- the game state, the actions that change it, and a tiny store that holds the current state.
//
// Every action is a pure function (state, args) => state. It never changes its input and never reads
// the clock or any global. Numbers that tune the game (starting cash, actions per hub, how big the
// weekly hype wobble is) come in as arguments, from tuning.json or the scenario, never from here.

import { signal, type ReadonlySignal } from '@preact/signals';
import { HUBS, SAVE_SCHEMA } from './types';
import type { BandMember, BandRole, FestivalSlotId, GameState, Hub, PromoKind, RecordingRecord, SongRecord, GenreStyle, TourRoomId } from './types';
import { intIn, streamFor } from './rng';
import { bookPromo as bookPromoRules } from '../sim/promo';
import { answerDecision as answerDecisionRules } from '../sim/decisions';
import { liftLegacyPromo } from '../sim/labels';
import { bookInterview as bookInterviewRules } from '../sim/press';
import { orderMerch as orderMerchRules } from '../sim/merch';
import { peaceTalks as peaceTalksRules } from '../sim/feud';
import { applyToFestival as applyToFestivalRules, withdrawFestival as withdrawFestivalRules } from '../sim/festivals';
import { keepBusy as keepBusyRules } from '../sim/trouble';
import { sendToRehab as sendToRehabRules } from '../sim/rehab';
import { bookLesson as bookLessonRules } from '../sim/lessons';
import { cancelGig as cancelGigRules } from '../sim/gigs';
import { bookLeg as bookLegRules, pullShow as pullShowRules } from '../sim/tour';
import { hireCrew as hireCrewRules, letCrewGo as letCrewGoRules, type CrewJob } from '../sim/crew';
import { placeAdvert as placeAdvertRules, takeOn as takeOnRules, turnDown as turnDownRules } from '../sim/adverts';
import { changeLook as changeLookRules, imageOf, type LookChoice } from '../sim/image';
import { makeVideo as makeVideoRules, type VideoOrder } from '../sim/videos';
import { rulesForState } from '../sim/difficulty';

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

function filledActions(n: number): Record<Hub, number> {
  const out = {} as Record<Hub, number>;
  for (const h of HUBS) out[h] = n;
  return out;
}

// ---- Starting a game ----

export interface NewGameArgs {
  seed: number;
  scenarioId: string;
  bandName: string;
  style: GenreStyle;
  cash: number;
  actionsPerHub: number;
}

export function newGame(a: NewGameArgs): GameState {
  return {
    saveSchema: SAVE_SCHEMA,
    scenarioId: a.scenarioId,
    week: 1,
    cash: a.cash,
    seed: a.seed,
    band: { name: a.bandName, style: a.style, members: [], hype: 0, chemistry: 0 },
    market: { hirePool: [], songCatalogue: [] },
    songs: [],
    recordings: [],
    releases: [],
    labelDeal: null,
    bookings: [],
    chart: { thisWeek: [], lastWeek: [] },
    objectives: {},
    log: [],
    actionsLeft: filledActions(a.actionsPerHub),
    letters: [{ id: a.scenarioId, read: false }],   // g46: the level's welcome letter, unread
  };
}

// ---- Actions ----

export function setBandName(s: GameState, a: { name: string }): GameState {
  return { ...s, band: { ...s.band, name: a.name } };
}

export function addMember(s: GameState, a: { member: BandMember }): GameState {
  return { ...s, band: { ...s.band, members: [...s.band.members, a.member] } };
}

export function addSong(s: GameState, a: { song: SongRecord }): GameState {
  return { ...s, songs: [...s.songs, a.song] };
}

export function addRecording(s: GameState, a: { recording: RecordingRecord }): GameState {
  return { ...s, recordings: [...s.recordings, a.recording] };
}

export function adjustCash(s: GameState, a: { delta: number }): GameState {
  return { ...s, cash: s.cash + a.delta };
}

/** Uses one action at a hub. With none left it returns the state unchanged (see canSpendAction). */
export function spendAction(s: GameState, a: { hub: Hub }): GameState {
  if (!canSpendAction(s, a.hub)) return s;
  return { ...s, actionsLeft: { ...s.actionsLeft, [a.hub]: s.actionsLeft[a.hub] - 1 } };
}

export const canSpendAction = (s: GameState, hub: Hub): boolean => s.actionsLeft[hub] > 0;

/** g15: pays for a promo (a video or a local radio session) for a self-released single. Unchanged if it can't be booked. */
export function bookPromo(s: GameState, a: { kind: PromoKind; releaseId: string }): GameState {
  return bookPromoRules(s, a).state;
}

/** g22: answers a decision in the inbox. Free, and can be changed until the week ends. Unchanged if it can't be. */
export function answerDecision(s: GameState, a: { id: string; choice: string }): GameState {
  return answerDecisionRules(s, a).state;
}

/** g46: marks a welcome letter as read. Unchanged if there is no such unread letter. */
export function readLetter(s: GameState, a: { id: string }): GameState {
  if (!(s.letters ?? []).some((l) => l.id === a.id && !l.read)) return s;
  return { ...s, letters: (s.letters ?? []).map((l) => (l.id === a.id ? { ...l, read: true } : l)) };
}

/** g28: books an interview with an outlet for one member. Free; uses a Press action. Unchanged if it can't be booked. */
export function bookInterview(s: GameState, a: { outletId: string; memberId: string }): GameState {
  return bookInterviewRules(s, a).state;
}

/** g29: orders merch (a range and a size): pays up front, uses a Live action, writes off what was left. Unchanged if it can't be ordered. */
export function orderMerch(s: GameState, a: { rangeId: string; size: number }): GameState {
  return orderMerchRules(s, a).state;
}

/** g34: peace talks between the feuding siblings: one Band action and some cash, once a week. Unchanged if they can't be held. */
export function peaceTalks(s: GameState, _a: Record<string, never> = {}): GameState {
  return peaceTalksRules(s).state;
}

/** g36: applies to a festival for a slot: one Live action. Unchanged if it can't be done (closed, already applied, no actions). */
export function applyToFestival(s: GameState, a: { festivalId: string; slot: FestivalSlotId }): GameState {
  return applyToFestivalRules(s, a).state;
}

/** g36: takes an application back before it is answered; the Live action comes back if it was spent this week. */
export function withdrawFestival(s: GameState, a: { festivalId: string }): GameState {
  return withdrawFestivalRules(s, a);
}

/** g53: one task for one member this week, on a level with trouble: a Band action and the task's price. Unchanged if it can't be booked. */
export function keepBusy(s: GameState, a: { memberId: string; taskId: string }): GameState {
  const rules = rulesForState(s);
  return keepBusyRules(s, a, rules.trouble, rules.band.mood).state;
}

/** g54: sends a member to rehab on a level with it: a Band action and the fee up front, and a bed. Unchanged if it can't be done. */
export function sendToRehab(s: GameState, a: { memberId: string }): GameState {
  return sendToRehabRules(s, a, rulesForState(s).rehab).state;
}

/** g59: books one member a lesson for this week, on a level with them: a Band action and the teacher's price. Unchanged if it can't be done. */
export function bookLesson(s: GameState, a: { memberId: string; teacherId: string }): GameState {
  return bookLessonRules(s, a, rulesForState(s).lessons).state;
}

/** g60: books the tour's next leg: a Live action and the travel money. Unchanged if it can't be done. */
export function bookLeg(s: GameState, a: { start: number; room: TourRoomId; pace: number }): GameState {
  return bookLegRules(s, a, rulesForState(s)).state;
}

/** g60: pulls a tour show that hasn't been played: a fee and some hype, and everybody gets a night off. Unchanged if it can't be done. */
export function pullShow(s: GameState, a: { bookingId: string }): GameState {
  return pullShowRules(s, a, rulesForState(s).tour).state;
}

/** g61: hires one of the tour crew: a Band action. Unchanged if it can't be done. */
export function hireCrew(s: GameState, a: { job: CrewJob }): GameState {
  return hireCrewRules(s, a, rulesForState(s).crew).state;
}

/** g61: lets one of the crew go: free, but not once a leg is booked. Unchanged if it can't be done. */
export function letCrewGo(s: GameState, a: { job: CrewJob }): GameState {
  return letCrewGoRules(s, a, rulesForState(s).crew).state;
}

/** g65: advertises one job in one place, on a level that hires by advert: a Band action and the price. Unchanged if it can't be done. */
export function placeAdvert(s: GameState, a: { role: BandRole; placeId: string }): GameState {
  return placeAdvertRules(s, a, rulesForState(s).adverts).state;
}

/** g65: takes on somebody who wrote in: free, and at once. Unchanged if it can't be done. */
export function takeOn(s: GameState, a: { applicantId: string }): GameState {
  return takeOnRules(s, a, rulesForState(s).band).state;
}

/** g65: turns down somebody who wrote in. Unchanged if they aren't there. */
export function turnDown(s: GameState, a: { applicantId: string }): GameState {
  return turnDownRules(s, a).state;
}

/** g66: a new look, from a stylist or done yourself: a Band action and the price. Unchanged if it can't be done. */
export function changeLook(s: GameState, a: LookChoice): GameState {
  return changeLookRules(s, a, rulesForState(s).image).state;
}

/** g67: pays for a single's video, on a level with HmmTv: a Release action and the price. It keeps today's Image. Unchanged if it can't be done. */
export function makeVideo(s: GameState, a: VideoOrder): GameState {
  const rules = rulesForState(s);
  return makeVideoRules(s, a, rules.videos, rules.image ? imageOf(s, rules.image) : 0).state;
}

/** g60: cancels a home gig that hasn't been played. Free. Unchanged if it can't be done. */
export function cancelGig(s: GameState, a: { bookingId: string }): GameState {
  return cancelGigRules(s, a);
}

/** g45: true when the level ended in a win or by running out of time. Going bust or the band splitting leaves nothing to play with. */
export const canKeepPlaying = (s: GameState): boolean =>
  !s.freePlay && !!s.outcome && (s.outcome.result === 'won' || s.outcome.cause === 'timeout');

/** g45: carries on after the level ended, with no objectives and no week limit. The score stays locked. Unchanged if it isn't allowed. */
export function keepPlaying(s: GameState, _a: Record<string, never> = {}): GameState {
  if (!canKeepPlaying(s)) return s;
  const { outcome: _outcome, ...rest } = s;
  return { ...rest, freePlay: true };
}

export interface AdvanceWeekArgs {
  /** the weekly hype wobble is a whole number from -hypeWobble to +hypeWobble (0 for none) */
  hypeWobble: number;
  actionsPerHub: number;
}

/**
 * Ends the week: pays the wages, nudges hype by a seeded amount, rolls the chart on, refills the
 * actions and writes the week into the log. This is the plain skeleton; the week resolver (g03)
 * grows it, and every draw it adds must come from streamFor.
 */
export function advanceWeek(s: GameState, a: AdvanceWeekArgs): GameState {
  const wages = s.band.members.reduce((sum, m) => sum + m.weeklyWage, 0);
  const wobble = intIn(streamFor(s, 'hype-wobble'), -a.hypeWobble, a.hypeWobble);
  const hype = clamp(s.band.hype + wobble, 0, 100);
  const cash = s.cash - wages;
  return {
    ...s,
    week: s.week + 1,
    cash,
    band: { ...s.band, hype },
    chart: { thisWeek: s.chart.thisWeek, lastWeek: s.chart.thisWeek },
    actionsLeft: filledActions(a.actionsPerHub),
    log: [
      ...s.log,
      { week: s.week, cashBefore: s.cash, cashAfter: cash, wagesPaid: wages, hypeDelta: hype - s.band.hype, notes: [] },
    ],
  };
}

// ---- Registry, so an action list can be plain data (tests, bots, replays) ----

export const ACTIONS = {
  setBandName,
  addMember,
  addSong,
  addRecording,
  adjustCash,
  spendAction,
  bookPromo,
  answerDecision,
  readLetter,
  bookInterview,
  orderMerch,
  peaceTalks,
  applyToFestival,
  withdrawFestival,
  keepBusy,
  sendToRehab,
  bookLesson,
  bookLeg,
  pullShow,
  hireCrew,
  letCrewGo,
  placeAdvert,
  takeOn,
  turnDown,
  changeLook,
  makeVideo,
  cancelGig,
  keepPlaying,
  advanceWeek,
} as const;

export type ActionName = keyof typeof ACTIONS;

export type ActionCall = {
  [K in ActionName]: { type: K; args: Parameters<(typeof ACTIONS)[K]>[1] };
}[ActionName];

export function applyAction(s: GameState, call: ActionCall): GameState {
  const fn = ACTIONS[call.type] as (s: GameState, a: unknown) => GameState;
  return fn(s, call.args);
}

export const applyActions = (s: GameState, calls: readonly ActionCall[]): GameState =>
  calls.reduce(applyAction, s);

// ---- The store ----

/** What the last action did, for the result slip. UI state only: never saved, never read by the sim. */
export interface LastResult {
  /** counts up, so a second action replaces the first and restarts the slip's timer */
  id: number;
  verb: string;
  detail: string;
  /** present only where the action can be undone this week */
  undo?: () => void;
}

export interface Store {
  /** The last action's result, or null. */
  readonly result: ReadonlySignal<LastResult | null>;
  /** Shows a result slip. Replaces any slip already showing. */
  announce(r: { verb: string; detail: string; undo?: () => void }): void;
  /** Hides the slip, but only if it is still the one with this id (so a late timer can't hide a newer slip). */
  dismissResult(id?: number): void;
  /** The state as a Preact signal, so components that read `.value` re-render on change. */
  readonly state: ReadonlySignal<GameState>;
  get(): GameState;
  /** Calls fn whenever the state changes. Returns the unsubscribe function. */
  subscribe(fn: (s: GameState) => void): () => void;
  dispatch(call: ActionCall): GameState;
  /** Swap the whole state, for load and new game. Does not count as an Advance Week. */
  replace(s: GameState): void;
}

export interface StoreOptions {
  /** Called after every dispatch that moved the week on. The app hooks autosave in here. */
  onWeekAdvanced?: (s: GameState) => void;
}

export function createStore(initial: GameState, opts: StoreOptions = {}): Store {
  const state = signal(liftLegacyPromo(initial));   // g22: an old save's pending promo goes into the inbox
  const result = signal<LastResult | null>(null);
  let slips = 0;
  return {
    state,
    result,
    announce(r) { result.value = { ...r, id: ++slips }; },
    dismissResult(id) { if (id === undefined || result.peek()?.id === id) result.value = null; },
    get: () => state.peek(),
    subscribe(fn) {
      let first = true;   // a signal calls back at once with the current value; callers only want changes
      return state.subscribe((s) => {
        if (first) { first = false; return; }
        fn(s);
      });
    },
    dispatch(call) {
      const before = state.peek();
      const after = applyAction(before, call);
      if (after !== before) {
        state.value = after;
        if (after.week !== before.week) opts.onWeekAdvanced?.(after);
      }
      return after;
    },
    replace(s) {
      result.value = null;   // a loaded or new game starts with no slip
      state.value = liftLegacyPromo(s);
    },
  };
}
