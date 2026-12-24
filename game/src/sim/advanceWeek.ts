// advanceWeek.ts -- the Advance Week resolver. Pure: same state and context in, same state and summary out.
// No DOM, no audio, no storage, no clock, and every random draw comes from state/rng.ts streamFor.
//
// The week runs as a fixed list of steps (SPEC-gameplay.md section 3). Each step lives in steps/ and is a
// plug-in: g05-g09 replace the stubs with real rules but never change the order.

import type { FestivalSlotId, GameState, Hub } from '../state/types';
import type { WeekEvent, WeekSummary } from './events';
import type { LevelRules } from './difficulty';
import { payUpkeep } from './steps/payUpkeep';
import { runStudioSessions } from './steps/runStudioSessions';
import { runGigs } from './steps/runGigs';
import { mediaAndHype } from './steps/mediaAndHype';
import { salesAndChart } from './steps/salesAndChart';
import { moodsAndEvents } from './steps/moodsAndEvents';
import { checkObjectives } from './steps/checkObjectives';
import { endWeek } from './steps/endWeek';

// ---- What the resolver is given ----

/** Gameplay numbers for the week. They come from content/tuning.json (g04), never from code. */
export interface WeekTuning {
  /** actions each hub gets back at the start of a week */
  actionsPerHub: Record<Hub, number>;
  /** fixed running costs paid every week */
  overheadsPerWeek: number;
  /** hype lost every week, before anything props it up */
  hypeDecayPerWeek: number;
  /** g14: after this many weeks with no gig, release or promo, hype starts to cool (missing = never) */
  hypeDecayAfterIdleWeeks?: number;
  /** g14: hype lost each week once the band has gone quiet that long */
  hypeIdleDecayPerWeek?: number;
  /** g27: from this week the weekly hype decay grows by hypeDrainRampPerWeek more each week (missing = never) */
  hypeDrainRampFromWeek?: number;
  hypeDrainRampPerWeek?: number;
  /** g28: from this week a scandal may break now and then (missing = never) */
  scandalsFromWeek?: number;
  /** a band smaller than this is "collapsing" */
  minBandMembers: number;
  /** this many weeks running below minBandMembers loses the game */
  bandCollapseWeeks: number;
}

/** Any objective may carry byWeek: if that week passes with it not done, it can no longer be won. */
interface ObjectiveBase { id: string; byWeek?: number }

/** One measurable win condition (SPEC-gameplay.md section 2.1). Each kind arrives with its feature. */
export type ObjectiveDef =
  | (ObjectiveBase & { kind: 'CASH_TARGET'; target: number })    // cash at week end, at least target
  | (ObjectiveBase & { kind: 'SALES_TARGET'; target: number })   // one release's total sales, at least target
  | (ObjectiveBase & { kind: 'CHART_PEAK'; target: number })     // a release peaks at position target or better
  | (ObjectiveBase & { kind: 'VIDEO_PEAK'; target: number })     // g67: a video reaches position target or better on HmmTv
  | (ObjectiveBase & { kind: 'CHART_HITS'; count: number; target: number })   // count different releases each peak at target or better
  | (ObjectiveBase & { kind: 'CHART_NUMBER_ONE_BY_WEEK'; week: number })      // a release is number 1 in week `week`, and only then
  | (ObjectiveBase & { kind: 'FESTIVAL_SLOT'; minSlot: FestivalSlotId; festivalId?: string })   // g36: play a festival at this slot or better (at one festival, if named)
  | (ObjectiveBase & { kind: 'TOUR_PROFIT'; target: number })   // g60: every leg of the tour played, and its accounts above target at the end
  | (ObjectiveBase & { kind: 'BAND_INTACT'; memberIds?: string[] })           // these members (default: the locked ones) are all still in the band at the end
  | (ObjectiveBase & { kind: 'ALL_OF'; objectives: ObjectiveDef[] });         // every one of these is done

/** The parts of a scenario the resolver needs. g04's scenario data maps onto this. */
export interface ScenarioRules {
  /** the last week that can be played; resolving it without a win loses on time */
  turnLimitWeeks: number;
  objectives: ObjectiveDef[];
  /** the level's locked members: BAND_INTACT with no memberIds checks these */
  lockedMemberIds?: string[];
}

export interface WeekContext {
  tuning: WeekTuning;
  scenario: ScenarioRules;
  /** g13a: the level's band, gig and chart rules (rulesFor in difficulty.ts). Left out, the steps use Normal's. */
  rules?: Partial<LevelRules>;
}

/** What each step sees: the week's context, the state as the week began, and the events so far. */
export interface StepContext extends WeekContext {
  start: GameState;
  events: readonly WeekEvent[];
}

export interface StepResult {
  state: GameState;
  events: WeekEvent[];
}

export type WeekStep = (state: GameState, ctx: StepContext) => StepResult;

// ---- The fixed order ----

export const STEP_ORDER = [
  'payUpkeep',          // 1. wages, loan interest, overheads
  'runStudioSessions',  // 2. booked studio sessions
  'runGigs',            // 3. booked gigs
  'mediaAndHype',       // 4. media and hype decay
  'salesAndChart',      // 5. sales, then the chart
  'moodsAndEvents',     // 6. member moods and backstage events
  'checkObjectives',    // 7. objectives, win and loss
  'endWeek',            // 8. reset actions, write the log, next week
] as const;

export type StepId = (typeof STEP_ORDER)[number];

export const WEEK_STEPS: readonly { id: StepId; run: WeekStep }[] = [
  { id: 'payUpkeep', run: payUpkeep },
  { id: 'runStudioSessions', run: runStudioSessions },
  { id: 'runGigs', run: runGigs },
  { id: 'mediaAndHype', run: mediaAndHype },
  { id: 'salesAndChart', run: salesAndChart },
  { id: 'moodsAndEvents', run: moodsAndEvents },
  { id: 'checkObjectives', run: checkObjectives },
  { id: 'endWeek', run: endWeek },
];

// ---- The resolver ----

/** Runs the given steps in order, each on the state the one before it left. */
export function runSteps(start: GameState, ctx: WeekContext, steps: readonly { run: WeekStep }[]): { state: GameState; summary: WeekSummary } {
  let state = start;
  const events: WeekEvent[] = [];
  for (const step of steps) {
    const out = step.run(state, { ...ctx, start, events: [...events] });
    state = out.state;
    events.push(...out.events);
  }
  return {
    state,
    summary: { week: start.week, cashBefore: start.cash, cashAfter: state.cash, events, outcome: state.outcome ?? null },
  };
}

/**
 * Advance Week. Resolves the week the state is on and returns the next week's state plus the summary.
 * A finished game (one with an outcome) is returned unchanged, with an empty summary.
 */
export function advanceWeek(state: GameState, ctx: WeekContext): { state: GameState; summary: WeekSummary } {
  if (state.outcome) {
    return { state, summary: { week: state.week, cashBefore: state.cash, cashAfter: state.cash, events: [], outcome: state.outcome } };
  }
  return runSteps(state, ctx, WEEK_STEPS);
}
