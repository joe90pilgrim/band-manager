// Step 7: update objective progress, then decide whether the run is over.
//
// Win: any objective is met at week end. A win beats a loss in the same week.
// Lose, in this order of blame:
//   - bankrupt: cash below 0 at week end (the slice has no loans)
//   - bandCollapse: below minBandMembers for bandCollapseWeeks weeks running, once the band had formed
//   - timeout: the last week (turnLimitWeeks) was resolved without a win

import type { GameOutcome, GameState, ObjectiveProgress } from '../../state/types';
import type { ObjectiveDef, WeekStep } from '../advanceWeek';
import type { ObjectiveEvent } from '../events';

/** Where the run stands on one objective. CHART_PEAK progress is the best position reached, 0 for none. */
function measure(state: GameState, o: ObjectiveDef): ObjectiveProgress {
  switch (o.kind) {
    case 'CASH_TARGET':
      return { progress: state.cash, done: state.cash >= o.target };
    case 'SALES_TARGET': {
      const best = state.releases.reduce((m, r) => Math.max(m, r.totalSales), 0);
      return { progress: best, done: best >= o.target };
    }
    case 'CHART_PEAK': {
      const best = state.releases.reduce((m, r) => (r.peakChartPos !== null && (m === 0 || r.peakChartPos < m) ? r.peakChartPos : m), 0);
      return { progress: best, done: best > 0 && best <= o.target };
    }
  }
}

export const checkObjectives: WeekStep = (state, ctx) => {
  const { tuning, scenario } = ctx;
  const week = ctx.start.week;

  const objectives: Record<string, ObjectiveProgress> = { ...state.objectives };
  const events: ObjectiveEvent[] = [];
  for (const o of scenario.objectives) {
    const now = measure(state, o);
    const done = now.done || objectives[o.id]?.done === true;   // once met, stays met
    objectives[o.id] = { progress: now.progress, done };
    events.push({ type: 'objective', objectiveId: o.id, progress: now.progress, target: o.target, done });
  }

  const size = state.band.members.length;
  const formed = (state.bandCheck?.formed ?? false) || size >= tuning.minBandMembers;
  const weeksShort = formed && size < tuning.minBandMembers ? (state.bandCheck?.weeksShort ?? 0) + 1 : 0;

  const won = scenario.objectives.find((o) => objectives[o.id].done);
  let outcome: GameOutcome | null = null;
  if (won) outcome = { result: 'won', cause: 'objective', week, objectiveId: won.id };
  else if (state.cash < 0) outcome = { result: 'lost', cause: 'bankrupt', week };
  else if (weeksShort >= tuning.bandCollapseWeeks) outcome = { result: 'lost', cause: 'bandCollapse', week };
  else if (week >= scenario.turnLimitWeeks) outcome = { result: 'lost', cause: 'timeout', week };

  return {
    state: { ...state, objectives, bandCheck: { formed, weeksShort }, ...(outcome ? { outcome } : {}) },
    events,
  };
};
