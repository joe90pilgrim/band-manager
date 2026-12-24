// Step 7: update objective progress, then decide whether the run is over.
//
// Win: any objective is met at week end. A win beats a loss in the same week.
// Lose, in this order of blame:
//   - bankrupt: cash below 0 at week end (the slice has no loans)
//   - bandCollapse: below minBandMembers for bandCollapseWeeks weeks running, once the band had formed
//   - siblingLeft (g34): one of the feuding siblings left for good
//   - founderLeft (g58): one of the founders walked out; the level can't be finished without them
//   - tourLoss (g60): the last leg of the tour is over and its accounts aren't above the target
//   - timeout: the last week (turnLimitWeeks) was resolved without a win,
//     or (g60) there aren't enough weeks left for the legs still to go

import type { GameOutcome, GameState, ObjectiveProgress } from '../../state/types';
import type { ObjectiveDef, WeekStep } from '../advanceWeek';
import type { MemberQuitEvent, ObjectiveEvent } from '../events';
import { siblingLeft } from '../feud';
import { computeScore } from '../score';
import { canStillFinish, tourOver, tourTotal, type TourRules } from '../tour';
import { bestVideoPlace } from '../videos';
import { bestSlotPlayed, festivalSlotReached, slotRank } from '../festivals';

/** Releases that peaked at position `target` or better. Each release counts once. */
const hitCount = (state: GameState, target: number): number =>
  state.releases.filter((r) => r.peakChartPos !== null && r.peakChartPos <= target).length;

/** The target number an objective is measured against, for events and progress lines. */
export function objectiveTarget(o: ObjectiveDef, locked: readonly string[] = []): number {
  switch (o.kind) {
    case 'CHART_HITS': return o.count;
    case 'CHART_NUMBER_ONE_BY_WEEK': return 1;
    case 'BAND_INTACT': return (o.memberIds ?? locked).length;
    case 'FESTIVAL_SLOT': return slotRank(o.minSlot) + 1;
    case 'ALL_OF': return o.objectives.length;
    default: return o.target;
  }
}

/** The week after which an objective can no longer be won, or null. A number-one week is its own deadline. */
function deadline(o: ObjectiveDef): number | null {
  const w = o.kind === 'CHART_NUMBER_ONE_BY_WEEK' ? o.week : null;
  return w === null ? (o.byWeek ?? null) : Math.min(w, o.byWeek ?? w);
}

/** True once an objective's week has been resolved without it being done. A done objective is never missed. */
export function isMissed(o: ObjectiveDef, done: (id: string) => boolean, week: number): boolean {
  if (done(o.id)) return false;
  const d = deadline(o);
  if (d !== null && week >= d) return true;
  return o.kind === 'ALL_OF' && o.objectives.some((c) => isMissed(c, done, week));
}

/** The objective about the tour's money, if there is one. */
export const tourGoal = (os: readonly ObjectiveDef[]): Extract<ObjectiveDef, { kind: 'TOUR_PROFIT' }> | undefined => {
  for (const o of os) {
    if (o.kind === 'TOUR_PROFIT') return o;
    const inside = o.kind === 'ALL_OF' ? tourGoal(o.objectives) : undefined;
    if (inside) return inside;
  }
  return undefined;
};

interface MeasureEnv { state: GameState; week: number; turnLimit: number; locked: readonly string[]; stored: Record<string, ObjectiveProgress>; out: Record<string, ObjectiveProgress>; tour?: TourRules }

/**
 * Where the run stands on one objective. CHART_PEAK progress is the best position reached, 0 for none.
 * Done is sticky (once met, stays met), except BAND_INTACT, which is judged live because it is about the end.
 * Children of ALL_OF are written to env.out under their own ids.
 */
function measure(env: MeasureEnv, o: ObjectiveDef, inAll = false): ObjectiveProgress {
  const { state } = env;
  const sticky = (p: ObjectiveProgress): ObjectiveProgress => ({ progress: p.progress, done: p.done || env.stored[o.id]?.done === true });
  switch (o.kind) {
    case 'CASH_TARGET':
      return sticky({ progress: state.cash, done: state.cash >= o.target });
    case 'SALES_TARGET': {
      const best = state.releases.reduce((m, r) => Math.max(m, r.totalSales), 0);
      return sticky({ progress: best, done: best >= o.target });
    }
    case 'CHART_PEAK': {
      const best = state.releases.reduce((m, r) => (r.peakChartPos !== null && (m === 0 || r.peakChartPos < m) ? r.peakChartPos : m), 0);
      return sticky({ progress: best, done: best > 0 && best <= o.target });
    }
    case 'VIDEO_PEAK': {
      const best = bestVideoPlace(state) ?? 0;
      return sticky({ progress: best, done: best > 0 && best <= o.target });
    }
    case 'CHART_HITS': {
      const n = hitCount(state, o.target);
      return sticky({ progress: n, done: n >= o.count });
    }
    case 'CHART_NUMBER_ONE_BY_WEEK': {
      const top = env.week === o.week && state.releases.some((r) => r.currentChartPos === 1);
      return sticky({ progress: top ? 1 : 0, done: top });
    }
    case 'FESTIVAL_SLOT': {
      // progress is the best slot played so far: 0 for none, 1 opening, 2 afternoon, 3 headliner
      const best = bestSlotPlayed(state, o.festivalId);
      return sticky({ progress: best === null ? 0 : best + 1, done: festivalSlotReached(state, o.minSlot, o.festivalId) });
    }
    case 'TOUR_PROFIT': {
      // progress is the tour money so far, which can be below zero; it only counts once every leg has been played
      const total = tourTotal(state);
      return sticky({ progress: total, done: env.tour !== undefined && tourOver(state, env.tour) && total > o.target });
    }
    case 'BAND_INTACT': {
      const ids = o.memberIds ?? env.locked;
      const here = ids.filter((id) => state.band.members.some((m) => m.id === id)).length;
      // On its own it is judged when the level ends; inside ALL_OF it is judged at the moment the others are done.
      const atEnd = inAll || env.week >= env.turnLimit;
      return { progress: here, done: atEnd && here === ids.length };
    }
    case 'ALL_OF': {
      let all = true;
      let n = 0;
      for (const c of o.objectives) {
        const r = measure(env, c, true);
        env.out[c.id] = r;
        if (r.done) n++; else all = false;
      }
      return sticky({ progress: n, done: all });
    }
  }
}

export const checkObjectives: WeekStep = (state, ctx) => {
  const { tuning, scenario } = ctx;
  const week = ctx.start.week;
  const locked = scenario.lockedMemberIds ?? [];
  const tour = ctx.rules?.tour;

  const objectives: Record<string, ObjectiveProgress> = { ...state.objectives };
  const events: ObjectiveEvent[] = [];
  const free = state.freePlay === true;   // g45: free play checks no objectives and has no week limit
  for (const o of free ? [] : scenario.objectives) {
    const env: MeasureEnv = { state, week, turnLimit: scenario.turnLimitWeeks, locked, stored: state.objectives, out: {}, ...(tour ? { tour } : {}) };
    const now = measure(env, o);
    Object.assign(objectives, env.out);
    objectives[o.id] = now;
    events.push({ type: 'objective', objectiveId: o.id, progress: now.progress, target: objectiveTarget(o, locked), done: now.done });
  }

  const size = state.band.members.length;
  const formed = (state.bandCheck?.formed ?? false) || size >= tuning.minBandMembers;
  const weeksShort = formed && size < tuning.minBandMembers ? (state.bandCheck?.weeksShort ?? 0) + 1 : 0;

  const isDone = (id: string) => objectives[id]?.done === true;
  const won = free ? undefined : scenario.objectives.find((o) => objectives[o.id].done);
  // every route to a win has run out of time: the level is lost on time, even before the last week
  const noRoute = !free && scenario.objectives.length > 0 && scenario.objectives.every((o) => isMissed(o, isDone, week));
  // g58: a founder who was in the band when the week began and isn't now
  const founder = ctx.start.band.members.find((m) => m.founder && !state.band.members.some((x) => x.id === m.id));
  const founderQuit = founder && ctx.events.find((e): e is MemberQuitEvent => e.type === 'memberQuit' && e.memberId === founder.id);
  // g60: a tour that has to end in profit: judged when its last leg ends, and lost on time once the legs left can't fit
  const profit = tour && !free ? tourGoal(scenario.objectives) : undefined;
  const tourLost = profit !== undefined && tourOver(state, tour!) && !isDone(profit.id);
  const tourTooLate = profit !== undefined && !canStillFinish(state, tour!, week + 1);
  let outcome: GameOutcome | null = null;
  if (won) outcome = { result: 'won', cause: 'objective', week, objectiveId: won.id };
  else if (state.cash < 0) outcome = { result: 'lost', cause: 'bankrupt', week };
  else if (siblingLeft(state)) outcome = { result: 'lost', cause: 'siblingLeft', week };   // g34
  else if (founder) outcome = { result: 'lost', cause: 'founderLeft', week, left: { memberId: founder.id, name: founder.name, mood: founderQuit?.mood ?? founder.mood } };
  else if (weeksShort >= tuning.bandCollapseWeeks) outcome = { result: 'lost', cause: 'bandCollapse', week };
  else if (tourLost) outcome = { result: 'lost', cause: 'tourLoss', week };
  else if (!free && (week >= scenario.turnLimitWeeks || noRoute || tourTooLate)) outcome = { result: 'lost', cause: 'timeout', week };

  // g44: the score is worked out here, the moment the level ends, and stored on the outcome so nothing later changes it
  // (in free play the score from the first ending is kept as it is)
  const score = outcome && !state.score ? computeScore(state, outcome.result, outcome.week, scenario.turnLimitWeeks, scenario.objectives) : null;

  return {
    state: { ...state, objectives, bandCheck: { formed, weeksShort }, ...(outcome ? { outcome } : {}), ...(score ? { score } : {}) },
    events,
  };
};
