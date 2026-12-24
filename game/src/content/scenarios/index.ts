// scenarios/index.ts -- the levels, in campaign order (g19). Everything that differs between levels lives in the
// level's own files: <id>.json (numbers and unlocks) and <id>.en.json (its words).

import firstSteps from './first-steps.json';
import firstStepsText from './first-steps.en.json';
import talentShow from './talent-show.json';
import talentShowText from './talent-show.en.json';
import siblings from './siblings.json';
import siblingsText from './siblings.en.json';
import christmas from './christmas.json';
import christmasText from './christmas.en.json';
import worldTour from './world-tour.json';
import worldTourText from './world-tour.en.json';
import rags from './rags.json';
import ragsText from './rags.en.json';
import type { ScenarioDefinition } from '../schema';

export interface Level {
  scenario: ScenarioDefinition;
  /** The level's own text, shaped like en.json (for example text.scenarios.firstSteps.title). */
  text: Record<string, unknown>;
}

export const LEVELS: readonly Level[] = [
  { scenario: firstSteps as unknown as ScenarioDefinition, text: firstStepsText },
  { scenario: talentShow as unknown as ScenarioDefinition, text: talentShowText },
  { scenario: siblings as unknown as ScenarioDefinition, text: siblingsText },
  { scenario: christmas as unknown as ScenarioDefinition, text: christmasText },
  { scenario: worldTour as unknown as ScenarioDefinition, text: worldTourText },
  { scenario: rags as unknown as ScenarioDefinition, text: ragsText },
];

export const SCENARIOS: readonly ScenarioDefinition[] = LEVELS.map((l) => l.scenario);

/** A level by id, or undefined. */
export const scenarioById = (id: string): ScenarioDefinition | undefined => SCENARIOS.find((s) => s.id === id);

/** The level's text file, or undefined. */
export const scenarioTextById = (id: string): Record<string, unknown> | undefined => LEVELS.find((l) => l.scenario.id === id)?.text;

/** The first level: what an unknown id (an old save, a test game) falls back to. */
export const FIRST_SCENARIO: ScenarioDefinition = SCENARIOS[0];
