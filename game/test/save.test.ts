import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory as FakeIDBFactory } from 'fake-indexeddb';
import {
  createSaves, memoryBackend, localStorageBackend, indexedDbBackend, openBackend, migrate,
  SLOT_IDS, MANUAL_SLOTS, type KV, type SlotId,
} from '../src/state/save';
import { newGame, applyActions, advanceWeek, createStore, type ActionCall } from '../src/state/store';
import { gameStream } from '../src/state/rng';
import { difficultyOf } from '../src/sim/difficulty';
import { advanceWeek as advanceWeekSim } from '../src/sim/advanceWeek';
import { ctxFor } from './helpers/ctx';
import { SAVE_SCHEMA, HUBS } from '../src/state/types';
import type { BandMember, GameState, Release, ChartEntry, Booking } from '../src/state/types';
import type { SongRecord, RecordingRecord } from '@music/gen/types.mts';

const FIXED_NOW = '2026-12-07T10:00:00.000Z';
const ADV = { hypeWobble: 3, actionsPerHub: 2 };

// ---- Fixtures ----

const member = (id: string, role: BandMember['role']): BandMember => ({
  id, name: `Member ${id}`, role, primaryStyle: 'rock', skill: 55, starQuality: 40, ego: 30,
  stamina: 70, mood: 60, weeklyWage: 20, traits: ['reliable', 'betterLive'], favoriteGift: 'coffee',
});

const hex = (seed: number, n: number): string => {
  const r = gameStream(seed, 0, 'hex');
  let s = '';
  for (let i = 0; i < n; i++) s += '0123456789abcdef'[Math.floor(r() * 16)];
  return s;
};

const song = (i: number): SongRecord => ({
  recordSchema: 1, id: `song-${i}`, title: `Song Number ${i}`, seed: 1000 + i, style: 'rock',
  generatorVersion: 4, bars: 64, bpm: 140, durationSec: 58,
  structure: 'intro verse pre chorus verse pre chorus bridge solo chorus outro',
  fingerprint: hex(i, 64), loopBank: 'loops@1#abcdef123456',
});

const recording = (i: number): RecordingRecord => ({
  recordSchema: 1, id: `rec-${i}`, songId: `song-${i}`, generatorVersion: 4,
  context: { kind: 'studio', id: `take-${i}` },
  lineup: {
    style: 'rock', chemistry: 0.7,
    members: (['vocals', 'guitar', 'bass', 'drums', 'keys'] as const).map((role, k) => ({
      id: `m${k}`, role, skill: 55, flair: 40, traits: ['reliable', 'betterLive'],
    })),
  },
  planHash: hex(100 + i, 64), soundBank: 'rm-proc@1#b0825313e1c5', loopBank: 'loops@1#abcdef123456',
});

const release = (i: number): Release => ({
  id: `rel-${i}`, recordingIds: [`rec-${i}`], type: 'single', title: `Single ${i}`, labelId: 'label-1',
  coverAppeal: 60, releaseWeek: i + 2, totalSales: 1234 * i, weeklySales: 321, peakChartPos: 12, currentChartPos: 18, hype: 40,
  // g42: half have a life curve and their weekly sales, half are like an older save's (a fixed last week)
  ...(i % 2 === 0 ? { curve: 'grower' as const, salesByWeek: [120, 180, 210] } : { lastWeek: i + 9 }),
});

const chartEntry = (i: number): ChartEntry => ({
  releaseId: `npc-${i}`, title: `Chart Hit Number ${i}`, position: i + 1, weeklySales: 9000 - i * 100,
});

const booking = (i: number): Booking => i % 2
  ? { id: `bk-${i}`, week: i + 1, kind: 'studio', songId: `song-${i % 12}`, studioTier: 'indie' }
  : {
    id: `bk-${i}`, week: i + 1, kind: 'gig', venueId: `venue-${i % 6}`,
    result: {
      technicalScore: 6.5, styleFitScore: 7.2, crowdScore: 6.8, reviewCap: 8, finalReviewOutOf10: 6.9,
      attendance: 240, netProfit: 310, hypeDelta: 2, flags: ['tight'], standoutMemberId: 'm1', weakLinkMemberId: 'm3',
    },
  };

function baseGame(seed = 99): GameState {
  return newGame({ seed, scenarioId: 'scenario-1', bandName: 'The Test Pilots', style: 'rock', cash: 1000, actionsPerHub: 2 });
}

/** A busy 24-week game: a full band, a full market, a full chart, lots of music. Records only, no audio. */
function bigGame(): GameState {
  let s = baseGame();
  const calls: ActionCall[] = [];
  (['vocals', 'guitar', 'bass', 'drums', 'keys'] as const).forEach((role, k) => calls.push({ type: 'addMember', args: { member: member(`m${k}`, role) } }));
  for (let i = 0; i < 12; i++) {
    calls.push({ type: 'addSong', args: { song: song(i) } });
    calls.push({ type: 'addRecording', args: { recording: recording(i) } });
  }
  for (let w = 0; w < 23; w++) calls.push({ type: 'advanceWeek', args: ADV });
  s = applyActions(s, calls);
  return {
    ...s,
    market: {
      hirePool: Array.from({ length: 15 }, (_, i) => member(`pool-${i}`, 'guitar')),
      songCatalogue: Array.from({ length: 20 }, (_, i) => song(50 + i)),
    },
    releases: Array.from({ length: 8 }, (_, i) => release(i)),
    labelDeal: { labelId: 'label-1', signedWeek: 6, advance: 5000, royaltyRate: 0.15, weeksLeft: 30 },
    bookings: Array.from({ length: 48 }, (_, i) => booking(i)),
    chart: { thisWeek: Array.from({ length: 40 }, (_, i) => chartEntry(i)), lastWeek: Array.from({ length: 40 }, (_, i) => chartEntry(i + 1)) },
    objectives: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`obj-${i}`, { progress: i * 10, done: i < 3 }])),
  };
}

// A real IndexedDB implementation for Node, a fresh one each time.
const fakeIdb = (): IDBFactory => new FakeIDBFactory();

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

// ---- Every backend must behave the same ----

const backends: Array<[string, () => Promise<KV>]> = [
  ['memory', async () => memoryBackend()],
  ['localStorage', async () => { localStorage.clear(); return localStorageBackend(localStorage); }],
  ['IndexedDB', () => indexedDbBackend(fakeIdb())],
];

describe.each(backends)('saves on %s', (_name, make) => {
  let kv: KV;
  let saves: ReturnType<typeof createSaves>;
  beforeEach(async () => {
    kv = await make();
    saves = createSaves(kv, { now: () => FIXED_NOW });
  });

  it('saves and loads a game in every slot, identical after the round trip', async () => {
    const state = bigGame();
    for (const slot of SLOT_IDS) {
      await saves.save(slot, state, `Slot ${slot}`);
      const r = await saves.load(slot);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.state).toStrictEqual(state);
    }
  });

  it('keeps the difficulty through a save, and loads a save with none as normal', async () => {
    const hard = { ...bigGame(), difficulty: 'hard' as const };
    await saves.save('slot1', hard, 'Hard one');
    const a = await saves.load('slot1');
    expect(a.ok && a.state.difficulty).toBe('hard');
    await saves.save('slot2', bigGame(), 'Old one');
    const b = await saves.load('slot2');
    expect(b.ok && b.state.difficulty).toBeUndefined();
    expect(b.ok && difficultyOf(b.state)).toBe('normal');
  });

  it('g22: keeps waiting decisions, and an older save with a pending label promo still loads and plays', async () => {
    const withDecision: GameState = {
      ...bigGame(),
      decisions: [{ id: 'd1', kind: 'labelPromo', week: 3, answerBy: 3, choices: [{ id: 'accept', effects: [{ kind: 'hype', amount: 2 }] }, { id: 'refuse', effects: [] }], defaultChoice: 'accept', answer: 'refuse' }],
      decisionFlags: { leanedIn: true },
    };
    await saves.save('slot1', withDecision, 'Decisions');
    const a = await saves.load('slot1');
    expect(a.ok && a.state).toStrictEqual(withDecision);

    const old: GameState = { ...bigGame(), promo: { labelId: 'megacorp', stuntIndex: 1, hype: 3 } };
    await saves.save('slot2', old, 'Old promo');
    const b = await saves.load('slot2');
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    const loaded = createStore(b.state).get();
    expect(loaded.promo).toBeUndefined();
    expect(loaded.decisions?.[0]).toMatchObject({ kind: 'labelPromo', answerBy: old.week, vars: { labelId: 'megacorp', stuntIndex: 1, hype: 3 } });
    const out = advanceWeekSim(b.state, ctxFor(b.state));
    expect(out.summary.events).toContainEqual({ type: 'labelPromo', labelId: 'megacorp', stuntIndex: 1, hype: 3 });
  });

  it('keeps slots apart and lists name, scenario, week, cash and date', async () => {
    const a = baseGame(1);
    const b = advanceWeek(baseGame(2), ADV);
    await saves.save('slot1', a, 'First');
    await saves.save('slot2', b, 'Second');
    const list = await saves.list();
    expect(list.map((i) => i.slot)).toEqual([...SLOT_IDS]);
    expect(list.find((i) => i.slot === 'slot1')!.meta).toEqual({
      slot: 'slot1', name: 'First', scenarioId: 'scenario-1', week: 1, cash: 1000, savedAt: FIXED_NOW,
    });
    expect(list.find((i) => i.slot === 'slot2')!.meta).toMatchObject({ name: 'Second', week: 2 });
    expect(list.find((i) => i.slot === 'slot3')!.meta).toBeNull();
    const r1 = await saves.load('slot1');
    expect(r1.ok && r1.state.week).toBe(1);
  });

  it('overwrites a slot and deletes one', async () => {
    await saves.save('slot1', baseGame(1));
    await saves.save('slot1', advanceWeek(baseGame(1), ADV));
    const r = await saves.load('slot1');
    expect(r.ok && r.state.week).toBe(2);
    await saves.remove('slot1');
    const gone = await saves.load('slot1');
    expect(gone).toMatchObject({ ok: false, code: 'empty' });
  });

  it('continues from the autosave', async () => {
    expect(await saves.continueGame()).toMatchObject({ ok: false, code: 'empty' });
    await saves.autosave(advanceWeek(baseGame(3), ADV));
    const r = await saves.continueGame();
    expect(r.ok && r.state.week).toBe(2);
    expect(r.ok && r.meta.slot).toBe('auto');
  });

  it('autosaves after every Advance Week when the store is wired to it', async () => {
    const store = createStore(baseGame(4), { onWeekAdvanced: (s) => { void saves.autosave(s); } });
    store.dispatch({ type: 'adjustCash', args: { delta: 10 } });
    await tick();
    expect(await saves.continueGame()).toMatchObject({ ok: false, code: 'empty' });
    store.dispatch({ type: 'advanceWeek', args: ADV });
    await tick();
    const r = await saves.continueGame();
    expect(r.ok && r.state.week).toBe(2);
    store.dispatch({ type: 'advanceWeek', args: ADV });
    await tick();
    const r2 = await saves.continueGame();
    expect(r2.ok && r2.state.week).toBe(3);
  });

  it('refuses a save from a newer version, with a message', async () => {
    await kv.set('save:slot1', JSON.stringify({
      format: 'rock-manager-save', schema: SAVE_SCHEMA + 1,
      meta: { slot: 'slot1', name: 'From the future', scenarioId: 's', week: 3, cash: 1, savedAt: FIXED_NOW },
      state: { anything: true },
    }));
    const r = await saves.load('slot1');
    expect(r).toMatchObject({ ok: false, code: 'future-schema', schema: SAVE_SCHEMA + 1 });
    if (!r.ok) expect(r.message).toMatch(/newer version/);
    const info = (await saves.list()).find((i) => i.slot === 'slot1')!;
    expect(info.problem).toBe('future-schema');
    expect(info.meta?.name).toBe('From the future');
  });

  it('reports damaged saves instead of crashing', async () => {
    await kv.set('save:slot1', '{not json');
    await kv.set('save:slot2', JSON.stringify({ format: 'rock-manager-save', schema: SAVE_SCHEMA, meta: {}, state: { week: 'x' } }));
    await kv.set('save:slot3', JSON.stringify({ hello: 'world' }));
    for (const slot of MANUAL_SLOTS) expect(await saves.load(slot)).toMatchObject({ ok: false, code: 'corrupt' });
    // The list only reads headers, so it flags unreadable files (slots 1 and 3); a bad state body (slot 2) shows on load.
    expect((await saves.list()).filter((i) => i.problem === 'corrupt').map((i) => i.slot)).toEqual(['slot1', 'slot3']);
  });

  it('loads a v0 save by migrating it to v1', async () => {
    // What a save looked like before the schema number existed.
    const v0 = {
      scenario: 'scenario-1', week: 7, money: 4321, seed: 55,
      band: { name: 'Old Timers', members: [member('m1', 'guitar')] },
      songs: [song(1)], recordings: [], releases: [],
      actionsLeft: Object.fromEntries(HUBS.map((h) => [h, 1])),
    };
    await kv.set('save:slot1', JSON.stringify({
      format: 'rock-manager-save', schema: 0,
      meta: { slot: 'slot1', name: 'Old save', scenarioId: 'scenario-1', week: 7, cash: 4321, savedAt: '2026-01-01T00:00:00.000Z' },
      state: v0,
    }));
    const r = await saves.load('slot1');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = r.state;
    expect(s.saveSchema).toBe(SAVE_SCHEMA);
    expect(s).toMatchObject({ scenarioId: 'first-steps', cash: 4321, week: 7, seed: 55, labelDeal: null });
    expect(s).not.toHaveProperty('money');
    expect(s).not.toHaveProperty('scenario');
    expect(s.band).toMatchObject({ name: 'Old Timers', style: 'rock', hype: 0, chemistry: 0 });
    expect(s.band.members).toHaveLength(1);
    expect(s.songs).toHaveLength(1);
    expect(s.chart).toEqual({ thisWeek: [], lastWeek: [] });
    expect(s.market).toEqual({ hirePool: [], songCatalogue: [] });
    expect(s.actionsLeft.gigs).toBe(1);
    // and the migrated game plays on
    expect(advanceWeek(s, ADV).week).toBe(8);
  });
});

describe('save size', () => {
  it('keeps a busy 24-week save under 200 KB, music as records only', async () => {
    const state = bigGame();
    expect(state.week).toBe(24);
    const kv = memoryBackend();
    await createSaves(kv, { now: () => FIXED_NOW }).autosave(state);
    const bytes = new TextEncoder().encode((await kv.get('save:auto'))!).length;
    console.info(`24-week save: ${bytes} bytes (${(bytes / 1024).toFixed(1)} KB)`);
    expect(bytes).toBeLessThan(200 * 1024);
    const text = JSON.stringify(state);
    expect(text).not.toMatch(/planGzB64|base64|"audio/i);
  });
});

describe('migrate', () => {
  it('leaves a current-schema state alone and refuses a gap in the chain', () => {
    const s = baseGame();
    expect(migrate(s, SAVE_SCHEMA)).toBe(s);
    expect(() => migrate({}, -1)).toThrow(/No migration/);
  });
});

describe('openBackend', () => {
  const ls = (): Storage => { localStorage.clear(); return localStorage; };

  it('prefers IndexedDB', async () => {
    expect((await openBackend({ indexedDB: fakeIdb(), localStorage: ls() })).kind).toBe('indexeddb');
  });

  it('falls back to localStorage when IndexedDB is missing or fails to open', async () => {
    expect((await openBackend({ localStorage: ls() })).kind).toBe('localstorage');
    const broken = { open: () => { const r: any = {}; setTimeout(() => r.onerror?.(), 0); return r; } } as unknown as IDBFactory;
    expect((await openBackend({ indexedDB: broken, localStorage: ls() })).kind).toBe('localstorage');
  });

  it('falls back to memory when nothing can store', async () => {
    expect((await openBackend({})).kind).toBe('memory');
    const locked = { setItem: () => { throw new Error('blocked'); }, removeItem() { /* nothing */ } } as unknown as Storage;
    expect((await openBackend({ localStorage: locked })).kind).toBe('memory');
  });
});

// slot ids are part of the saved-game contract, so pin them
describe('slots', () => {
  it('are the autosave plus three manual slots', () => {
    expect([...SLOT_IDS]).toEqual(['auto', 'slot1', 'slot2', 'slot3'] satisfies SlotId[]);
    expect(MANUAL_SLOTS).toHaveLength(3);
  });
});

// ---- g43: an older save keeps its one-release deal ----

describe('g43: older label deals', () => {
  it('a deal saved without release counts loads and still covers one release', async () => {
    const { dealReleasesLeft, dealReleasesAllowed } = await import('../src/sim/labels');
    const saves = createSaves(memoryBackend(), { now: () => FIXED_NOW });
    const old: GameState = { ...bigGame(), releases: [], labelDeal: { labelId: 'voltage', signedWeek: 1, advance: 500, royaltyRate: 0.2, weeksLeft: 5, recordingId: 'rec-x' } };
    await saves.save('slot1', old, 'Old deal');
    const b = await saves.load('slot1');
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(b.state.labelDeal?.releasesAllowed).toBeUndefined();
    expect(dealReleasesAllowed(b.state.labelDeal!)).toBe(1);
    expect(dealReleasesLeft(b.state)).toBe(1);
  });
});
