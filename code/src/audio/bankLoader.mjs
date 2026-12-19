// bankLoader.mjs -- fetch, decode, cache and evict the audio one song needs.
//
// The service asks for a song's audio in two steps:
//   prepare(plan)  reads the small bank index files and works out exactly which files the song uses
//                  (no audio is fetched yet), then
//   load(job)      fetches and decodes whatever is not already in the cache.
// retain(keys) then drops every decoded file that the current song (and one preloaded song) does not use,
// so memory holds one or two songs, never a history of them.
//
// Banks are found by their reference, 'rm-drums-rock@1#d7f3f1c822c5': the folder is `<id>-<version>` under baseUrl,
// and the index inside must carry the same reference. A folder that is missing, or holds a different bank, fails
// with a BankError whose message says which (CLAUDE.md rule 4: an unknown bank fails with a clear error).
//
// Plain JavaScript, no imports from the game. Works with a real AudioContext or a fake one in tests.

import { hybridUsed } from '../render/hybridRenderer.mjs';
import { loopsUsed } from '../render/loopRenderer.mjs';

/** code: 'missing' (file or folder not there), 'mismatch' (wrong bank or item), 'decode' (the browser could not decode it). */
export class BankError extends Error {
  constructor(code, message) { super(message); this.name = 'BankError'; this.code = code; }
}

/** 'rm-drums-rock@1#d7f3f1c822c5' -> { id, version, hash, dir: 'rm-drums-rock-1' } */
export function parseRef(ref) {
  const m = /^([\w-]+)@(\d+)#([0-9a-f]{12})$/.exec(typeof ref === 'string' ? ref : '');
  if (!m) throw new BankError('mismatch', `"${ref}" is not a bank reference (expected id@version#hash)`);
  return { id: m[1], version: +m[2], hash: m[3], dir: `${m[1]}-${m[2]}` };
}

/** Every file of the round 3 sound bank this plan can reach: the instruments its style uses for the parts it has. */
export function sampleFilesFor(manifest, plan) {
  const I = manifest.instruments, S = manifest.styles[plan.style] ?? manifest.styles.rock, out = new Set();
  const zones = (name) => { for (const z of I[name]?.zones ?? []) out.add(z.file); };
  for (const kind of new Set(plan.stems.map((s) => s.kind))) {
    if (kind === 'drums') { for (const list of Object.values(I[S.drums]?.map ?? {})) for (const f of list) out.add(f); }
    else if (kind === 'bass') zones('bass');
    else if (kind === 'rhythm' || kind === 'lead') { zones('gtr'); zones('gtr_pm'); }
    else if (kind === 'keys') zones(S.keys);
    else if (kind === 'vocals' || kind === 'backing') {
      for (const arr of Object.values(I.voice?.vowels ?? {})) for (const z of arr) out.add(z.file);
      for (const f of Object.values(I.consonants?.map ?? {})) out.add(f);
    }
  }
  return [...out].filter((f) => manifest.files[f]).sort();
}

const toArrayBuffer = (data) => (data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data);
const decodeWith = (ctx, ab) => new Promise((resolve, reject) => {   // promise and callback forms, as device-test/ does (older Safari)
  const p = ctx.decodeAudioData(ab, resolve, reject);
  if (p && typeof p.then === 'function') p.then(resolve, reject);
});
const sizeOf = (b) => b.length * b.numberOfChannels * 4;

/**
 * @param {object} o
 * @param {() => object} o.getContext   the AudioContext to decode with (asked at decode time, so it can be recreated)
 * @param {(url: string) => Promise<ArrayBuffer|Uint8Array>} o.fetchBytes
 * @param {string} [o.baseUrl]          where the bank folders are served
 * @param {string[]} [o.formats]        formats to try, best first; the first one that decodes becomes the default
 * @param {string} [o.soundDir]         the round 3 sound bank folder to use when a song does not name one
 * @param {number} [o.concurrency]
 */
export function createBankLoader({ getContext, fetchBytes, baseUrl = 'bank/', formats = ['opus', 'mp3'], soundDir = 'rm-proc-1', concurrency = 6 }) {
  const root = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const urlOf = (dir, path) => `${root}${dir}/${path}`;
  const jsons = new Map();      // 'dir/file' -> parsed JSON (small; kept)
  const cache = new Map();      // key -> AudioBuffer (decoded; evicted per song)
  const inflight = new Map();   // key -> Promise<AudioBuffer> (so two callers never decode the same file twice)
  let keep = new Set();         // the keys retain() last allowed; anything else is not stored
  let order = formats.slice();
  let lastLoad = { decoded: 0, reused: 0, bytes: 0, ms: 0 };

  async function fetchJson(dir, file) {
    const k = `${dir}/${file}`;
    if (jsons.has(k)) return jsons.get(k);
    let bytes;
    try { bytes = await fetchBytes(urlOf(dir, file)); } catch (e) { throw new BankError('missing', `Bank file ${k} could not be fetched (${e?.message ?? e})`); }
    let json;
    try { json = JSON.parse(new TextDecoder().decode(bytes)); } catch (e) { throw new BankError('missing', `Bank file ${k} is damaged (${e?.message ?? e})`); }
    jsons.set(k, json);
    return json;
  }

  /** A drum, vocal or loop bank by reference. */
  async function bankIndex(ref) {
    const p = parseRef(ref), json = await fetchJson(p.dir, 'bank.json');
    if (json.ref !== ref) throw new BankError('mismatch', `Bank ${ref} was asked for but folder ${p.dir} holds ${json.ref}`);
    return { json, dir: p.dir };
  }

  /** The round 3 sound bank: by reference when a recording names one, otherwise the one shipped as the default. */
  async function soundIndex(ref) {
    if (!ref) return { json: await fetchJson(soundDir, 'manifest.json'), dir: soundDir };
    const p = parseRef(ref), json = await fetchJson(p.dir, 'manifest.json');
    const got = `${json.bankId}@${json.version}#${String(json.bankHash).slice(0, 12)}`;
    if (got !== ref) throw new BankError('mismatch', `Sound bank ${ref} was asked for but folder ${p.dir} holds ${got}`);
    return { json, dir: p.dir };
  }

  async function decodeEntry(e) {
    let last;
    for (const fmt of order) {
      const f = e.files[fmt];
      if (!f) continue;
      try {
        const buf = await decodeWith(getContext(), toArrayBuffer(await fetchBytes(urlOf(e.dir, f.path))));
        if (fmt !== order[0]) order = [fmt, ...order.filter((x) => x !== fmt)];   // this device wants the other format: stay with it
        return buf;
      } catch (err) { last = err; }
    }
    throw new BankError('decode', `Could not load ${e.key}${last ? ` (${last.message ?? last})` : ''}`);
  }

  function fetchDecoded(e) {
    if (cache.has(e.key)) return Promise.resolve(cache.get(e.key));
    if (inflight.has(e.key)) return inflight.get(e.key);
    const p = decodeEntry(e).then((buf) => { if (keep.has(e.key)) cache.set(e.key, buf); return buf; }).finally(() => inflight.delete(e.key));
    inflight.set(e.key, p);
    return p;
  }

  /** Decode what is missing, up to `concurrency` files at once. Returns Map key -> AudioBuffer for every entry. */
  async function ensure(entries) {
    const t0 = performance.now(), got = new Map(), todo = [];
    let reused = 0;
    for (const e of entries) { if (cache.has(e.key)) { got.set(e.key, cache.get(e.key)); reused++; } else todo.push(e); }
    let next = 0, failed = null;
    const worker = async () => {
      while (next < todo.length && !failed) {
        const e = todo[next++];
        try { got.set(e.key, await fetchDecoded(e)); } catch (err) { failed = failed ?? err; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, worker));
    if (failed) throw failed;
    let bytes = 0; for (const b of got.values()) bytes += sizeOf(b);
    lastLoad = { decoded: todo.length, reused, bytes, ms: performance.now() - t0 };
    return got;
  }

  /**
   * Work out what a plan needs. Returns { keys, entries, assemble(got) }, where assemble builds the object the
   * matching renderer wants. Throws BankError if a bank, a part or a vocal item is not where the plan says.
   * `soundRef` names the round 3 sound bank (a v3 recording names one); without it the default is used.
   */
  async function prepare(plan, soundRef) {
    const entries = [], parts = [];
    const sampleEntries = async () => {
      const { json: manifest, dir } = await soundIndex(soundRef);
      const fids = sampleFilesFor(manifest, plan), mine = fids.map((fid) => ({ key: `${dir}:${fid}`, dir, files: manifest.files[fid] }));
      entries.push(...mine);
      parts.push((got) => ({ sampleBank: { manifest, buffers: Object.fromEntries(fids.map((fid, i) => [fid, got.get(mine[i].key)])), format: order[0], ref: `${manifest.bankId}@${manifest.version}` } }));
    };

    if (plan.engine === 'loop-v1') {
      const { json: bank, dir } = await bankIndex(plan.loopBank);
      const ids = loopsUsed(plan), mine = ids.map((id) => {
        const L = bank.loops.find((x) => x.id === id);
        if (!L) throw new BankError('mismatch', `Loop ${id} is not in bank ${bank.ref}`);
        return { key: `${dir}:${id}`, dir, files: L.files };
      });
      entries.push(...mine);
      parts.push((got) => ({ buffers: Object.fromEntries(ids.map((id, i) => [id, got.get(mine[i].key)])) }));
    } else if (plan.engine === 'hybrid-v1') {
      const d = await bankIndex(plan.drumBank), v = await bankIndex(plan.vocalBank), used = hybridUsed(plan);
      const dm = used.drumParts.map((id) => {
        const P = d.json.parts.find((x) => x.id === id);
        if (!P) throw new BankError('mismatch', `Drum part ${id} is not in bank ${d.json.ref}`);
        return { key: `${d.dir}:${id}`, dir: d.dir, files: P.files, id };
      });
      const vm = used.vocalItems.map(({ id, sh }) => {
        const it = v.json.items.find((x) => x.id === id), f = it && it.files[String(sh)];
        if (!f) throw new BankError('mismatch', `Vocal item ${id} at ${sh} semitones is not in bank ${v.json.ref}`);
        return { key: `${v.dir}:${id}|${sh}`, dir: v.dir, files: f, id: `${id}|${sh}` };
      });
      entries.push(...dm, ...vm);
      parts.push((got) => ({
        drums: d.json, vocals: v.json,
        drumBuffers: Object.fromEntries(dm.map((e) => [e.id, got.get(e.key)])),
        vocalBuffers: Object.fromEntries(vm.map((e) => [e.id, got.get(e.key)])),
      }));
      await sampleEntries();
    } else if (plan.schema === 2) {
      await sampleEntries();   // round 2 and 3 plans: the sample engine plays everything
    } else {
      throw new BankError('mismatch', `No renderer can play a plan with engine "${plan.engine ?? 'none'}" and schema ${plan.schema}`);
    }
    return { keys: entries.map((e) => e.key), entries, assemble: (got) => Object.assign({}, ...parts.map((f) => f(got))) };
  }

  /** Fetch and decode a prepared job. Returns what the renderer needs. */
  async function load(job) { return job.assemble(await ensure(job.entries)); }

  /** Keep only these keys decoded; free everything else. Call before load() so the old song is gone first. */
  function retain(keys) {
    keep = new Set(keys);
    for (const k of [...cache.keys()]) if (!keep.has(k)) cache.delete(k);
  }

  function stats() {
    let bytes = 0; for (const b of cache.values()) bytes += sizeOf(b);
    return { buffers: cache.size, bytes, format: order[0], lastLoad };
  }

  return { prepare, load, retain, stats };
}
