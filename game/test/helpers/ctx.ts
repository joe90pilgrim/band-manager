import tuning from '../../src/content/tuning.json';
import scenario from '../../src/content/scenarios/first-steps.json';
import { tuningFor, difficultyOf, rulesFor, type Tunable } from '../../src/sim/difficulty';
import type { WeekContext, WeekTuning } from '../../src/sim/advanceWeek';
import type { GameState } from '../../src/state/types';

export const ctxFor = (s: GameState): WeekContext => ({
  tuning: tuningFor(tuning as Tunable & typeof tuning, difficultyOf(s)).week as WeekTuning,
  scenario: { turnLimitWeeks: scenario.turnLimitWeeks, objectives: scenario.objectives as never },
  rules: rulesFor(s.scenarioId, difficultyOf(s)),
});
