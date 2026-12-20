// save.ts -- saving and loading the game: an autosave plus three manual slots.
//
// Storage is IndexedDB, with localStorage as the fallback and plain memory as a last resort (some private
// windows block both). A save is one JSON string holding a small header (name, scenario, week, cash, date)
// and the GameState. The header is what the slot list shows, so the list never has to open a whole game.
//
// Saves carry a schema number. Older saves are migrated up one step at a time; a save from a NEWER
// version of the game is refused, never guessed at.

import { HUBS, SAVE_SCHEMA } from './types';
import type { GameState } from './types';

export const SLOT_IDS = ['auto', 'slot1', 'slot2', 'slot3'] as const;
export type SlotId = (typeof SLOT_IDS)[number];
export const MANUAL_SLOTS: readonly SlotId[] = ['slot1', 'slot2', 'slot3'];

export interface SlotMeta {
  slot: SlotId;
  name: string;
  scenarioId: string;
  week: number;
  cash: number;
  /** ISO date and time of the save */
  savedAt: string;
}

interface SaveFile {
  format: 'rock-manager-save';
  schema: number;
  meta: SlotMeta;
  state: unknown;
}

// ---- Storage backends ----

/** The little bit of storage the saves need. Values are JSON strings. */
export interface KV {
  readonly kind: 'indexeddb' | 'localstorage' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export function memoryBackend(): KV {
  const m = new Map<string, string>();
  return {
    kind: 'memory',
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => { m.set(k, v); },
    delete: async (k) => { m.delete(k); },
  };
}

export function localStorageBackend(storage: Storage, prefix = 'rock-manager:'): KV {
  return {
    kind: 'localstorage',
    get: async (k) => storage.getItem(prefix + k),
    set: async (k, v) => { storage.setItem(prefix + k, v); },
    delete: async (k) => { storage.removeItem(prefix + k); },
  };
}

const IDB_STORE = 'saves';

export async function indexedDbBackend(factory: IDBFactory, dbName = 'rock-manager'): Promise<KV> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = factory.open(dbName, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(IDB_STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB is blocked'));
  });
  const run = <T,>(mode: IDBTransactionMode, make: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, mode);
      const req = make(tx.objectStore(IDB_STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  return {
    kind: 'indexeddb',
    get: async (k) => ((await run('readonly', (s) => s.get(k))) as string | undefined) ?? null,
    set: async (k, v) => { await run('readwrite', (s) => s.put(v, k)); },
    delete: async (k) => { await run('readwrite', (s) => s.delete(k)); },
  };
}

/** IndexedDB if it works, else localStorage if it works, else memory (nothing survives a reload). */
export async function openBackend(env: { indexedDB?: IDBFactory; localStorage?: Storage } = globalThis as never): Promise<KV> {
  try {
    if (env.indexedDB) return await indexedDbBackend(env.indexedDB);
  } catch { /* fall through to localStorage */ }
  try {
    const ls = env.localStorage;
    if (ls) {
      ls.setItem('rock-manager:probe', '1');
      ls.removeItem('rock-manager:probe');
      return localStorageBackend(ls);
    }
  } catch { /* fall through to memory */ }
  return memoryBackend();
}

// ---- Migrations ----

/**
 * Each entry turns a save of schema N (the key) into schema N+1. Add one whenever SAVE_SCHEMA goes up.
 * Never edit an old step: saves in the wild still pass through it.
 */
export const MIGRATIONS: Record<number, (old: any) => any> = {
  // v0 (before the schema number existed) to v1
  0: (old) => {
    const { scenario, money, ...rest } = old;
    const zeroActions: Record<string, number> = {};
    for (const h of HUBS) zeroActions[h] = 0;
    return {
      ...rest,
      saveSchema: 1,
      scenarioId: scenario,
      cash: money,
      band: { style: 'rock', hype: 0, chemistry: 0, members: [], ...(old.band ?? {}) },
      market: old.market ?? { hirePool: [], songCatalogue: [] },
      songs: old.songs ?? [],
      recordings: old.recordings ?? [],
      releases: old.releases ?? [],
      labelDeal: old.labelDeal ?? null,
      bookings: old.bookings ?? [],
      chart: old.chart ?? { thisWeek: [], lastWeek: [] },
      objectives: old.objectives ?? {},
      log: old.log ?? [],
      actionsLeft: old.actionsLeft ?? zeroActions,
    };
  },
  // v1 to v2 (g20): levels. Every older save was made on the only level there was, First Steps.
  1: (old) => ({ ...old, saveSchema: 2, scenarioId: 'first-steps' }),
};

export function migrate(state: any, fromSchema: number): GameState {
  let s = state;
  for (let v = fromSchema; v < SAVE_SCHEMA; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`No migration from save schema ${v}`);
    s = step(s);
  }
  return s as GameState;
}

// ---- Reading and writing ----

export type LoadResult =
  | { ok: true; state: GameState; meta: SlotMeta }
  | { ok: false; code: 'empty' | 'corrupt' | 'future-schema'; schema?: number; message: string };

export interface SlotInfo {
  slot: SlotId;
  /** null for an empty slot */
  meta: SlotMeta | null;
  /** set when the slot holds something that can't be opened */
  problem?: 'corrupt' | 'future-schema';
}

const keyFor = (slot: SlotId): string => `save:${slot}`;

function looksLikeGameState(s: any): s is GameState {
  return !!s && typeof s === 'object'
    && typeof s.week === 'number' && typeof s.cash === 'number' && typeof s.seed === 'number'
    && typeof s.scenarioId === 'string'
    && !!s.band && Array.isArray(s.band.members)
    && Array.isArray(s.songs) && Array.isArray(s.recordings) && Array.isArray(s.releases)
    && !!s.actionsLeft && typeof s.actionsLeft === 'object';
}

function parseFile(text: string): SaveFile | null {
  try {
    const f = JSON.parse(text);
    if (f && f.format === 'rock-manager-save' && typeof f.schema === 'number' && f.meta && 'state' in f) return f as SaveFile;
  } catch { /* not JSON */ }
  return null;
}

export interface SavesOptions {
  /** ISO date-time for the save header. Tests pass a fixed one. */
  now?: () => string;
}

export function createSaves(kv: KV, opts: SavesOptions = {}) {
  const now = opts.now ?? (() => new Date().toISOString());

  async function save(slot: SlotId, state: GameState, name?: string): Promise<SlotMeta> {
    const meta: SlotMeta = {
      slot,
      name: name ?? state.band.name,
      scenarioId: state.scenarioId,
      week: state.week,
      cash: state.cash,
      savedAt: now(),
    };
    const file: SaveFile = { format: 'rock-manager-save', schema: SAVE_SCHEMA, meta, state };
    await kv.set(keyFor(slot), JSON.stringify(file));
    return meta;
  }

  async function load(slot: SlotId): Promise<LoadResult> {
    const text = await kv.get(keyFor(slot));
    if (text === null) return { ok: false, code: 'empty', message: 'There is no save in this slot.' };
    const file = parseFile(text);
    if (!file) return { ok: false, code: 'corrupt', message: 'This save could not be read.' };
    if (file.schema > SAVE_SCHEMA) {
      return {
        ok: false, code: 'future-schema', schema: file.schema,
        message: `This save was made by a newer version of the game (save format ${file.schema}; this version understands up to ${SAVE_SCHEMA}). Update the game to open it.`,
      };
    }
    try {
      const state = migrate(file.state, file.schema);
      if (!looksLikeGameState(state)) throw new Error('shape');
      return { ok: true, state, meta: file.meta };
    } catch {
      return { ok: false, code: 'corrupt', message: 'This save could not be read.' };
    }
  }

  async function list(): Promise<SlotInfo[]> {
    const out: SlotInfo[] = [];
    for (const slot of SLOT_IDS) {
      const text = await kv.get(keyFor(slot));
      const file = text === null ? null : parseFile(text);
      if (text === null) out.push({ slot, meta: null });
      else if (!file) out.push({ slot, meta: null, problem: 'corrupt' });
      else out.push({ slot, meta: file.meta, ...(file.schema > SAVE_SCHEMA ? { problem: 'future-schema' as const } : {}) });
    }
    return out;
  }

  return {
    kind: kv.kind,
    save,
    /** Called after every Advance Week. */
    autosave: (state: GameState): Promise<SlotMeta> => save('auto', state),
    load,
    /** "Continue": open the autosave. */
    continueGame: (): Promise<LoadResult> => load('auto'),
    remove: (slot: SlotId): Promise<void> => kv.delete(keyFor(slot)),
    list,
  };
}

export type Saves = ReturnType<typeof createSaves>;
