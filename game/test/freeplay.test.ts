// freeplay.test.ts -- g45: keep playing after a win or a timeout, with no week limit and the score locked.

import { describe, it, expect } from 'vitest';
import { applyAction, canKeepPlaying, keepPlaying, newGame } from '../src/state/store';
import { advanceWeek } from '../src/sim/advanceWeek';
import { createSaves, memoryBackend } from '../src/state/save';
import type { GameOutcome, GameState } from '../src/state/types';
import { ctxFor } from './helpers/ctx';

const base = (over: Partial<GameState> = {}): GameState =>
  ({ ...newGame({ seed: 45, scenarioId: 'first-steps', bandName: 'X', style: 'rock', cash: 5000, actionsPerHub: 0 }), ...over });
const SCORE = { total: 1234, breakdown: { weeks: 100, chart: 200, cash: 300, margin: 0, multiplier: 1 } };
const ended = (outcome: GameOutcome, over: Partial<GameState> = {}): GameState => base({ outcome, score: SCORE, week: outcome.week + 1, ...over });
const won = ended({ result: 'won', cause: 'objective', week: 18, objectiveId: 'top20' });
const timedOut = ended({ result: 'lost', cause: 'timeout', week: 24 });

describe('keep playing', () => {
  it('is offered after a win and after running out of time', () => {
    expect(canKeepPlaying(won)).toBe(true);
    expect(canKeepPlaying(timedOut)).toBe(true);
    const free = keepPlaying(won);
    expect(free.freePlay).toBe(true);
    expect(free.outcome).toBeUndefined();
    expect(keepPlaying(timedOut).freePlay).toBe(true);
    expect(applyAction(won, { type: 'keepPlaying', args: {} }).freePlay).toBe(true);
  });

  it('is refused after going bust, the band splitting or a sibling leaving, and while still playing', () => {
    for (const cause of ['bankrupt', 'bandCollapse', 'siblingLeft'] as const) {
      const s = ended({ result: 'lost', cause, week: 9 });
      expect(canKeepPlaying(s)).toBe(false);
      expect(keepPlaying(s)).toBe(s);
    }
    const playing = base();
    expect(keepPlaying(playing)).toBe(playing);
  });

  it('keeps the score exactly as it was', () => {
    expect(keepPlaying(won).score).toEqual(SCORE);
  });
});

describe('free play', () => {
  it('has no week limit and no objectives: carries on past the last week even with the goal met', () => {
    let s = keepPlaying(ended({ result: 'lost', cause: 'timeout', week: 24 }, { releases: [{ id: 'r', peakChartPos: 1, totalSales: 99999 } as never] }));
    for (let i = 0; i < 4; i++) {
      s = advanceWeek(s, ctxFor(s)).state;
      expect(s.outcome).toBeUndefined();
    }
    expect(s.week).toBeGreaterThan(28);
    expect(s.freePlay).toBe(true);
    expect(s.score).toEqual(SCORE);
  });

  it('still ends the game when the money runs out, and the score does not change', () => {
    const s0 = keepPlaying(won);
    const { state } = advanceWeek({ ...s0, cash: -500 }, ctxFor(s0));
    expect(state.outcome).toMatchObject({ result: 'lost', cause: 'bankrupt' });
    expect(state.score).toEqual(SCORE);
    expect(canKeepPlaying(state)).toBe(false);
  });

  it('saves and loads back into free play', async () => {
    const saves = createSaves(memoryBackend());
    const free = keepPlaying(won);
    await saves.autosave(free);
    const r = await saves.continueGame();
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.freePlay).toBe(true);
      expect(r.state.outcome).toBeUndefined();
      expect(r.state.score).toEqual(SCORE);
    }
  });
});
