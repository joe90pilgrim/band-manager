import { describe, it, expect } from 'vitest';
import { bestScore, createCampaign, emptyProgress, hasStarted, isUnlocked, withWin } from '../src/state/campaign';
import { createSaves, memoryBackend, migrate } from '../src/state/save';
import { newGame } from '../src/state/store';
import { SAVE_SCHEMA } from '../src/state/types';
import type { GameState } from '../src/state/types';

const ORDER = ['first-steps', 'level-2', 'level-3'];

const won = (scenarioId: string, week: number, peaks: (number | null)[]): GameState => ({
  ...newGame({ seed: 1, scenarioId, bandName: 'X', style: 'rock', cash: 0, actionsPerHub: 0 }),
  releases: peaks.map((p, i) => ({ id: `r${i}`, peakChartPos: p }) as never),
  outcome: { result: 'won', cause: 'objective', week },
});

describe('campaign progress', () => {
  it('opens only the first level at the start', () => {
    const p = emptyProgress();
    expect(ORDER.map((id) => isUnlocked(ORDER, p, id))).toEqual([true, false, false]);
  });

  it('unlocks the next level after a win', async () => {
    const c = createCampaign(memoryBackend());
    const p = await c.recordWin(won('first-steps', 14, [9, 6, null]));
    expect(p.won['first-steps']).toEqual({ weeks: 14, peak: 6 });
    expect(ORDER.map((id) => isUnlocked(ORDER, p, id))).toEqual([true, true, false]);
  });

  it('does not unlock anything after a loss', async () => {
    const c = createCampaign(memoryBackend());
    const lost = { ...won('first-steps', 24, []), outcome: { result: 'lost' as const, cause: 'timeout' as const, week: 24 } };
    expect((await c.recordWin(lost)).won).toEqual({});
  });

  it('keeps the best result when a level is won again', () => {
    let p = withWin(emptyProgress(), won('first-steps', 14, [6]));
    p = withWin(p, won('first-steps', 18, [3]));
    expect(p.won['first-steps']).toEqual({ weeks: 14, peak: 3 });
  });

  it('records nothing in debug mode: the app skips recordWin, so progress is untouched', async () => {
    // Debug is a switch in App.tsx that never calls recordWin; the stored progress stays empty.
    const c = createCampaign(memoryBackend());
    expect(await c.load()).toEqual(emptyProgress());
  });

  it('survives a reload (same storage, new campaign object) and stays out of the save slots', async () => {
    const kv = memoryBackend();
    await createCampaign(kv).recordWin(won('first-steps', 14, [6]));
    await createCampaign(kv).markIntroduced('merch');
    const again = await createCampaign(kv).load();
    expect(again.won['first-steps']).toEqual({ weeks: 14, peak: 6 });
    expect(again.introduced).toEqual(['merch']);
    expect((await createSaves(kv).list()).every((s) => s.meta === null)).toBe(true);
  });

  it('copes with unreadable stored progress', async () => {
    const kv = memoryBackend();
    await kv.set('campaign', '{nope');
    expect(await createCampaign(kv).load()).toEqual(emptyProgress());
  });
});

describe('schema 1 saves', () => {
  it('migrate to schema 2 as First Steps', () => {
    const old = { ...newGame({ seed: 1, scenarioId: 'whatever', bandName: 'X', style: 'rock', cash: 0, actionsPerHub: 0 }), saveSchema: 1 };
    const s = migrate(old, 1);
    expect(s.scenarioId).toBe('first-steps');
    expect(s.saveSchema).toBe(SAVE_SCHEMA);
  });

  it('load from a slot as First Steps', async () => {
    const kv = memoryBackend();
    const saves = createSaves(kv);
    const s = newGame({ seed: 1, scenarioId: 'scenario-1', bandName: 'X', style: 'rock', cash: 0, actionsPerHub: 0 });
    await kv.set('save:slot1', JSON.stringify({ format: 'rock-manager-save', schema: 1, meta: { slot: 'slot1' }, state: { ...s, saveSchema: 1 } }));
    const r = await saves.load('slot1');
    expect(r.ok && r.state.scenarioId).toBe('first-steps');
  });
});

// g44: personal bests per level and per difficulty
const scored = (scenarioId: string, difficulty: 'easy' | 'normal' | 'hard', score: number, result: 'won' | 'lost' = 'won'): GameState => ({
  ...newGame({ seed: 1, scenarioId, bandName: 'X', style: 'rock', cash: 0, actionsPerHub: 0 }),
  difficulty,
  outcome: { result, cause: result === 'won' ? 'objective' : 'timeout', week: 10 },
  score: { total: score, breakdown: { weeks: 0, chart: 0, cash: 0, margin: 0, multiplier: 1 } },
});

describe('personal bests', () => {
  it('keeps the best score for each level and each difficulty separately', async () => {
    const c = createCampaign(memoryBackend());
    await c.recordRun(scored('first-steps', 'normal', 900));
    await c.recordRun(scored('first-steps', 'hard', 1500));
    await c.recordRun(scored('level-2', 'normal', 700));
    const p = await c.recordRun(scored('first-steps', 'normal', 600));
    expect(p.progress.bests).toEqual({ 'first-steps': { normal: 900, hard: 1500 }, 'level-2': { normal: 700 } });
    expect(bestScore(p.progress, 'first-steps', 'easy')).toBeNull();
  });

  it('says when a run is a new best, and not when it only ties or falls short', async () => {
    const c = createCampaign(memoryBackend());
    expect((await c.recordRun(scored('first-steps', 'normal', 900))).newBest).toBe(true);
    expect((await c.recordRun(scored('first-steps', 'normal', 900))).newBest).toBe(false);
    expect((await c.recordRun(scored('first-steps', 'normal', 1200))).newBest).toBe(true);
    expect((await c.recordRun(scored('first-steps', 'easy', 100))).newBest).toBe(true);
  });

  it('counts a loss as a best when there is nothing better, but never over a better score', async () => {
    const c = createCampaign(memoryBackend());
    const first = await c.recordRun(scored('first-steps', 'normal', 300, 'lost'));
    expect(first.progress.bests?.['first-steps']?.normal).toBe(300);
    expect(first.progress.won).toEqual({});
    expect((await c.recordRun(scored('first-steps', 'normal', 900))).progress.bests?.['first-steps']?.normal).toBe(900);
    expect((await c.recordRun(scored('first-steps', 'normal', 300, 'lost'))).progress.bests?.['first-steps']?.normal).toBe(900);
  });

  it('survives a reload, and older progress with no bests still loads', async () => {
    const kv = memoryBackend();
    await createCampaign(kv).recordRun(scored('first-steps', 'normal', 900));
    expect(bestScore(await createCampaign(kv).load(), 'first-steps', 'normal')).toBe(900);
    await kv.set('campaign', JSON.stringify({ version: 1, won: {}, introduced: [] }));
    expect(bestScore(await createCampaign(kv).load(), 'first-steps', 'normal')).toBeNull();
  });

  it('debug mode records nothing: the app skips recordRun, so the stored bests stay empty', async () => {
    const c = createCampaign(memoryBackend());
    expect((await c.load()).bests).toBeUndefined();
  });
});

// g45: the title says New game only until the player has started a game
describe('has the player started a game', () => {
  it('is false for fresh progress and true once a game is started, a level won or a score kept', async () => {
    expect(hasStarted(emptyProgress())).toBe(false);
    const c = createCampaign(memoryBackend());
    expect(hasStarted(await c.load())).toBe(false);
    expect(hasStarted(await c.markStarted())).toBe(true);
    expect(hasStarted(await c.load())).toBe(true);
    expect(hasStarted(withWin(emptyProgress(), won('first-steps', 10, [3])))).toBe(true);
    expect(hasStarted({ ...emptyProgress(), bests: { 'first-steps': { normal: 10 } } })).toBe(true);
  });
});
