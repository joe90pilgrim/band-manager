// g19: First Steps must play exactly as it did before levels drove the settings.
// The hashes were taken from the code as it stood before g19 (same seed, no player choices).
import { withoutScore } from './helpers/score';
import { describe, it, expect } from 'vitest';
import { startingGame } from '../src/screens/Band';
import { advanceWeek } from '../src/sim/advanceWeek';
import { rulesFor, rulesForLevel, mergeTuning } from '../src/sim/difficulty';
import { visibleTabs } from '../src/app/TabBar';
import { scenarioById } from '../src/content/scenarios';
import { validateScenario, validateScenarioText } from '../src/content/schema';
import { BAND_RULES } from '../src/sim/band';
import { GIG_RULES } from '../src/sim/gigs';
import { CHART_RULES } from '../src/sim/chart';
import tuning from '../src/content/tuning.json';
import level from './fixtures/test-level.json';
import levelText from './fixtures/test-level.en.json';
import { ctxFor } from './helpers/ctx';
import type { Difficulty, GameState } from '../src/state/types';
import type { ScenarioDefinition } from '../src/content/schema';

const hash = (s: string): number => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) % 4294967296; return h; };

function run(difficulty: Difficulty): { weeks: number; hash: number } {
  let s: GameState = startingGame(12345, { name: 'The Fixed Seeds', difficulty });
  let weeks = 0;
  while (!s.outcome && weeks < 24) { s = advanceWeek(s, ctxFor(s)).state; weeks++; }
  // g20 raised the save schema from 1 to 2; that is bookkeeping, not play, so the hash is taken as schema 1.
  return { weeks, hash: hash(JSON.stringify({ ...withoutScore(s), saveSchema: 1 })) };
}

// g42: hashes re-taken once, because the rival chart now follows life curves (the weeks played are unchanged).
describe('First Steps, fixed seed, no player choices', () => {
  it('normal ends the same as before g19', () => expect(run('normal')).toEqual({ weeks: 24, hash: 1707293322 }));
  it('hard ends the same as before g19', () => expect(run('hard')).toEqual({ weeks: 19, hash: 3637532742 }));
  it('Normal rules are the import-time defaults', () => {
    expect(rulesFor('first-steps', 'normal').band).toStrictEqual(BAND_RULES);
    expect(rulesFor('first-steps', 'normal').gigs).toStrictEqual(GIG_RULES);
    expect(rulesFor('first-steps', 'normal').chart).toStrictEqual(CHART_RULES);
  });
  it('shows no PR Fixer tab', () => expect(visibleTabs(scenarioById('first-steps')!.unlockedSystems).map((t) => t.id)).toEqual(['band', 'studio', 'release', 'gigs']));
});

describe('a test level with its own venues, an override and an extra unlock', () => {
  const lvl = level as unknown as ScenarioDefinition;
  it('passes the validators', () => {
    expect(validateScenario(lvl)).toEqual([]);
    expect(validateScenarioText(levelText)).toEqual([]);
  });
  it('gets its own venue list, with its own venue named from its text file', () => {
    const v = rulesForLevel(lvl, levelText, 'normal').gigs.venues;
    expect(v.map((x) => x.id)).toEqual([tuning.venues[1].id, tuning.venues[2].id, 'test-barn']);
    expect(v[2].name).toBe('The Test Barn');
  });
  it('applies the override first, then the difficulty', () => {
    expect(rulesForLevel(lvl, levelText, 'normal').chart.unitsPerHypePoint).toBe(7);
    expect(rulesForLevel(lvl, levelText, 'hard').chart.unitsPerHypePoint).toBe(Math.round(7 * tuning.difficulty.hard.salesUnits));
    expect(rulesForLevel(lvl, levelText, 'hard').gigs.venues[0].baseFee).toBe(Math.round(tuning.venues[1].baseFee * tuning.difficulty.hard.gigPay));
  });
  it('keeps the cache, keyed by level and difficulty', () => {
    expect(rulesForLevel(lvl, levelText, 'easy')).toBe(rulesForLevel(lvl, levelText, 'easy'));
    expect(rulesForLevel(lvl, levelText, 'easy')).not.toBe(rulesForLevel(lvl, levelText, 'hard'));
  });
  it('shows the PR Fixer tab', () => expect(visibleTabs(lvl.unlockedSystems).map((t) => t.id)).toContain('prFixer'));
  it('merges objects and replaces arrays, leaving the input alone', () => {
    const merged = mergeTuning({ a: { b: 1, c: 2 }, l: [1, 2] }, { a: { b: 9 }, l: [3] });
    expect(merged).toEqual({ a: { b: 9, c: 2 }, l: [3] });
    expect(mergeTuning(tuning, lvl.tuningOverrides).week.overheadsPerWeek).toBe(99);
    expect(tuning.week.overheadsPerWeek).toBe(30);
  });
});

// g52: calendars, seasonal venues, the Christmas single and the new fixed-member fields must leave the earlier levels alone.
// The hashes were taken from the code as it stood before g52 (same seed, no player choices).
describe('the earlier levels, fixed seed, no player choices (g52)', () => {
  const runLevel = (levelId: string): { weeks: number; hash: number } => {
    let s: GameState = startingGame(4242, { name: 'X', levelId });
    let weeks = 0;
    while (!s.outcome && weeks < 30) { s = advanceWeek(s, ctxFor(s)).state; weeks++; }
    return { weeks, hash: hash(JSON.stringify(withoutScore(s))) };
  };
  it('First Steps ends in the same state', () => expect(runLevel('first-steps')).toEqual({ weeks: 16, hash: 3570660748 }));
  it('Talent Show Winners ends in the same state', () => expect(runLevel('talent-show-winners')).toEqual({ weeks: 22, hash: 326233934 }));
  it('Sibling Squabbles ends in the same state', () => expect(runLevel('level-3')).toEqual({ weeks: 6, hash: 2719362015 }));
});
