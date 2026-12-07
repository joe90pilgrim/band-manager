import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  newGame, applyActions, createStore, advanceWeek, spendAction, canSpendAction,
  type ActionCall,
} from '../src/state/store';
import { gameStream, streamFor } from '../src/state/rng';
import { HUBS, SAVE_SCHEMA } from '../src/state/types';
import type { BandMember } from '../src/state/types';

const START = {
  scenarioId: 'scenario-1', bandName: 'The Test Pilots', style: 'rock' as const,
  cash: 1000, actionsPerHub: 2,
};
const ADV = { hypeWobble: 3, actionsPerHub: 2 };

const member = (id: string, role: BandMember['role'], wage: number): BandMember => ({
  id, name: `Member ${id}`, role, primaryStyle: 'rock', skill: 50, starQuality: 40, ego: 30,
  stamina: 70, mood: 60, weeklyWage: wage, traits: ['reliable'], favoriteGift: 'coffee',
});

const tenWeeks = (): ActionCall[] => {
  const calls: ActionCall[] = [
    { type: 'addMember', args: { member: member('m1', 'guitar', 20) } },
    { type: 'addMember', args: { member: member('m2', 'drums', 15) } },
    { type: 'setBandName', args: { name: 'The Loud Pilots' } },
  ];
  for (let i = 0; i < 10; i++) {
    calls.push({ type: 'spendAction', args: { hub: 'gigs' } });
    calls.push({ type: 'adjustCash', args: { delta: 50 } });
    calls.push({ type: 'advanceWeek', args: ADV });
  }
  return calls;
};

describe('state', () => {
  it('starts as a plain, complete GameState', () => {
    const s = newGame({ ...START, seed: 7 });
    expect(s.saveSchema).toBe(SAVE_SCHEMA);
    expect(s.week).toBe(1);
    expect(s.cash).toBe(1000);
    expect(s.labelDeal).toBeNull();
    for (const h of HUBS) expect(s.actionsLeft[h]).toBe(2);
  });

  it('survives a JSON round trip unchanged', () => {
    const s = applyActions(newGame({ ...START, seed: 7 }), tenWeeks());
    expect(JSON.parse(JSON.stringify(s))).toStrictEqual(s);
  });

  it('actions are pure: the old state is never changed', () => {
    const s0 = newGame({ ...START, seed: 7 });
    const frozen = JSON.stringify(s0);
    advanceWeek(s0, ADV);
    spendAction(s0, { hub: 'band' });
    expect(JSON.stringify(s0)).toBe(frozen);
  });

  it('gives identical state after 10 weeks from the same seed and actions', () => {
    const a = applyActions(newGame({ ...START, seed: 12345 }), tenWeeks());
    const b = applyActions(newGame({ ...START, seed: 12345 }), tenWeeks());
    expect(a.week).toBe(11);
    expect(a.log).toHaveLength(10);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('gives a different game from a different seed', () => {
    const a = applyActions(newGame({ ...START, seed: 1 }), tenWeeks());
    const b = applyActions(newGame({ ...START, seed: 2 }), tenWeeks());
    expect(a.log.map((e) => e.hypeDelta)).not.toEqual(b.log.map((e) => e.hypeDelta));
  });

  it('spends actions and stops at zero', () => {
    let s = newGame({ ...START, seed: 7 });
    s = spendAction(s, { hub: 'studio' });
    s = spendAction(s, { hub: 'studio' });
    expect(s.actionsLeft.studio).toBe(0);
    expect(canSpendAction(s, 'studio')).toBe(false);
    expect(spendAction(s, { hub: 'studio' })).toBe(s);
    expect(s.actionsLeft.band).toBe(2);
  });

  it('advancing the week pays wages, refills actions and rolls the chart', () => {
    let s = newGame({ ...START, seed: 7 });
    s = applyActions(s, [
      { type: 'addMember', args: { member: member('m1', 'bass', 20) } },
      { type: 'spendAction', args: { hub: 'gigs' } },
      { type: 'advanceWeek', args: { hypeWobble: 0, actionsPerHub: 2 } },
    ]);
    expect(s.week).toBe(2);
    expect(s.cash).toBe(980);
    expect(s.actionsLeft.gigs).toBe(2);
    expect(s.log[0]).toMatchObject({ week: 1, cashBefore: 1000, cashAfter: 980, wagesPaid: 20, hypeDelta: 0 });
  });

  it('keeps hype between 0 and 100', () => {
    let s = newGame({ ...START, seed: 7 });
    for (let i = 0; i < 40; i++) s = advanceWeek(s, { hypeWobble: 50, actionsPerHub: 1 });
    expect(s.band.hype).toBeGreaterThanOrEqual(0);
    expect(s.band.hype).toBeLessThanOrEqual(100);
  });
});

describe('store', () => {
  it('dispatches, notifies subscribers and stops after unsubscribe', () => {
    const store = createStore(newGame({ ...START, seed: 7 }));
    const seen: number[] = [];
    const off = store.subscribe((s) => seen.push(s.cash));
    store.dispatch({ type: 'adjustCash', args: { delta: 5 } });
    off();
    store.dispatch({ type: 'adjustCash', args: { delta: 5 } });
    expect(seen).toEqual([1005]);
    expect(store.get().cash).toBe(1010);
  });

  it('calls onWeekAdvanced only when the week moves on', () => {
    const weeks: number[] = [];
    const store = createStore(newGame({ ...START, seed: 7 }), { onWeekAdvanced: (s) => weeks.push(s.week) });
    store.dispatch({ type: 'adjustCash', args: { delta: 5 } });
    store.dispatch({ type: 'advanceWeek', args: ADV });
    store.dispatch({ type: 'advanceWeek', args: ADV });
    expect(weeks).toEqual([2, 3]);
  });

  it('does not notify when an action changes nothing', () => {
    const store = createStore(newGame({ ...START, seed: 7 }));
    for (let i = 0; i < 2; i++) store.dispatch({ type: 'spendAction', args: { hub: 'band' } });
    let calls = 0;
    store.subscribe(() => { calls++; });
    store.dispatch({ type: 'spendAction', args: { hub: 'band' } });
    expect(calls).toBe(0);
  });
});

describe('randomness', () => {
  it('streams repeat for the same inputs and differ for any changed input', () => {
    const draw = (seed: number, week: number, purpose: string, id: string | number) =>
      gameStream(seed, week, purpose, id)();
    expect(draw(1, 2, 'x', 3)).toBe(draw(1, 2, 'x', 3));
    const base = draw(1, 2, 'x', 3);
    for (const other of [draw(9, 2, 'x', 3), draw(1, 9, 'x', 3), draw(1, 2, 'y', 3), draw(1, 2, 'x', 9)]) {
      expect(other).not.toBe(base);
    }
  });

  it('streamFor reads seed and week from the state', () => {
    const s = { seed: 5, week: 3 };
    expect(streamFor(s, 'p', 1)()).toBe(gameStream(5, 3, 'p', 1)());
  });
});

// ---- The guard: the built-in random function must never appear in game/src/state or game/src/sim ----

const BANNED = /Math\s*(?:\.\s*random|\[\s*['"`]random['"`]\s*\])/;
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const usesBuiltInRandom = (src: string): boolean => BANNED.test(stripComments(src));

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx|mts|js|jsx)$/.test(name) && !/\.test\./.test(name) ? [p] : [];
  });
}

describe('the no-built-in-random guard', () => {
  it('catches the banned call in its usual spellings', () => {
    expect(usesBuiltInRandom('const x = Math.random();')).toBe(true);
    expect(usesBuiltInRandom('const x = Math . random ();')).toBe(true);
    expect(usesBuiltInRandom("const f = Math['random'];")).toBe(true);
  });

  it('ignores comments and unrelated code', () => {
    expect(usesBuiltInRandom('// never call Math.random here')).toBe(false);
    expect(usesBuiltInRandom('/* Math.random */ const x = 1;')).toBe(false);
    expect(usesBuiltInRandom('const x = Math.floor(r() * 3);')).toBe(false);
  });

  it('finds none in game/src/state or game/src/sim', () => {
    const root = join(process.cwd(), 'src');   // vitest runs from game/
    const files = [...sourceFiles(join(root, 'state')), ...sourceFiles(join(root, 'sim'))];
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter((f) => usesBuiltInRandom(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
