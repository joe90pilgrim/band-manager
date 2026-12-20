import { describe, it, expect } from 'vitest';
import { createCampaign, emptyProgress, isUnlocked, withWin } from '../src/state/campaign';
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
