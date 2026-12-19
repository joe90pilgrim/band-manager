// AudioPreviewService.mts -- the one door between the game and the music system (CLAUDE.md rule 6).
//
// The game calls only what this file exports: playSongPreview, playRecording, preload, unloadAll, stopPreview,
// onStatus, unlock. It never touches Web Audio, banks or generators. Audio never blocks the UI or a turn:
// every call returns at once or returns a promise, and every failure becomes a status, never an exception.
//
// What happens when you ask for a song:
//   1. The song's own generator makes the plan (v5: round 3 band over real drums and vocals; v4: real loops;
//      v2/v3: the round 3 sample engine on its own).
//   2. bankLoader.mjs reads the bank indexes, works out which files the plan uses, and decodes only those.
//      The previous song's files are dropped first, so memory holds one song (two, if one is preloaded).
//   3. If a bank is missing, does not match, or will not decode, the same performance is replayed on the
//      round 3 sample engine instead, with a `fallback` status, so play is never blocked.
//   4. The matching renderer (hybridRenderer / loopRenderer / sampler, none of them changed) is scheduled
//      into one per-preview output node. Stopping fades that node over 80 ms and then disconnects it.
//
// Written so Node can run it as it is (type stripping) and so a fake AudioContext can drive it in tests:
// everything outside the file arrives through `config`.

import type { Band, MixLevels, PerformanceContext, RecordingRecord, SongRecord } from '../gen/types.mts';
import type { AnyPlan } from '../gen/songs.mts';
// The compiled generators. (The game's Vite build maps this path to the TypeScript sources.)
// @ts-ignore
import * as GenRuntime from '../../dist/gen/index.mjs';
// The renderers are plain JavaScript and stay as they are; what is used from them is typed by hand below.
// @ts-ignore
import * as HybridRuntime from '../render/hybridRenderer.mjs';
// @ts-ignore
import * as LoopRuntime from '../render/loopRenderer.mjs';
// @ts-ignore
import * as SamplerRuntime from '../render/sampler.mjs';
// @ts-ignore
import * as MixRuntime from '../render/mixDefaults.mjs';
// @ts-ignore
import { createBankLoader, BankError } from './bankLoader.mjs';

// ---- Public types ----------------------------------------------------------------------------------

export type AudioStatus = 'loading' | 'ready' | 'playing' | 'fallback' | 'error';

export interface StudioPreviewContext {
  kind: 'studio';
  /** Reserved: the tiers do not change the sound yet (open question in ticket m5). */
  studioTier?: 'garage' | 'indie' | 'pro';
  /** The player's faders, in dB around the genre's default mix. */
  mixLevels?: MixLevels;
  /** Same take id, same performance. Without one the preview is the take called 'preview'. */
  takeId?: string;
}
export interface LivePreviewContext { kind: 'live'; gigId: string; venueId?: string; demand: number }
export type PreviewContext = StudioPreviewContext | LivePreviewContext;

export interface PreviewOptions {
  /** Longest the preview may play, in seconds. The sound fades out at the cap. */
  maxSeconds?: number;
  /** playRecording only: faders to use instead of the ones saved on the recording. */
  mixLevels?: MixLevels;
}

export interface PreviewHandle {
  /** Stops with an 80 ms fade. Safe to call twice. */
  stop(): void;
  /** Settles when the preview finishes, is stopped, or is replaced by another one. */
  ended: Promise<void>;
  /** Seconds of sound this preview will make (capped by maxSeconds). */
  durationSec: number;
  plan: AnyPlan;
  /** sha-256 of the plan JSON: the same value a recording stores as planHash. */
  readonly planHash: string;
  /** True when the backup sound is playing instead of the song's own engine. */
  fallback: boolean;
  /** Why the backup sound was used, or why nothing played. */
  reason?: string;
  /** Played with the plan, banks and mix it was recorded or composed with. False after a fallback. */
  exact: boolean;
  /** Which renderer is playing: 'hybrid-v1', 'loop-v1', 'sample-v3', or 'none' if nothing could play. */
  engine: 'hybrid-v1' | 'loop-v1' | 'sample-v3' | 'none';
  /** The faders in use. */
  mixLevels?: MixLevels;
  /** Move the faders while it plays. Not offered by the loop engine. */
  setMixLevels?(levels: MixLevels): void;
}

export type StatusListener = (status: AudioStatus, detail?: string) => void;

export interface AudioPreviewConfig {
  /** Where the bank folders are served. Default 'bank/' (relative to the page). */
  bankUrl?: string;
  /** Sound formats to try, best first. Default opus then mp3; whichever decodes first becomes the default. */
  formats?: Array<'opus' | 'mp3'>;
  /** Folder of the round 3 sound bank used when a song does not name one. Default 'rm-proc-1'. */
  soundBankDir?: string;
  /** Fetch one file. Default: fetch(url) and read the bytes. */
  fetchBytes?: (url: string) => Promise<ArrayBuffer | Uint8Array>;
  /** Make the audio context. Default: new AudioContext(). */
  createContext?: () => AudioContext;
  /** Finds a song from its id, so playRecording(recording) works without being handed the song. */
  getSong?: (songId: string) => SongRecord | undefined;
  /** iOS: play even when the silent switch is on, since the player asked for sound. Default true. */
  ignoreSilentSwitch?: boolean;
  /** Timers, replaceable in tests. */
  timers?: {
    setInterval(fn: () => void, ms: number): unknown; clearInterval(id: unknown): void;
    setTimeout(fn: () => void, ms: number): unknown; clearTimeout(id: unknown): void;
  };
  /** Where visibilitychange comes from. Default: the page's document. null = ignore page visibility. */
  document?: { visibilityState: string; addEventListener(type: string, fn: () => void): void } | null;
  /** Where audioSession lives. Default: the page's navigator. null = none. */
  navigator?: unknown;
}

export interface AudioPreviewService {
  playSongPreview(band: Band, song: SongRecord, context: PreviewContext, opts?: PreviewOptions): Promise<PreviewHandle>;
  playRecording(song: SongRecord, recording: RecordingRecord, opts?: PreviewOptions): Promise<PreviewHandle>;
  playRecording(recording: RecordingRecord, song?: SongRecord, opts?: PreviewOptions): Promise<PreviewHandle>;
  /** Decode a song's audio ahead of time. Never throws and never reports a status. */
  preload(song?: SongRecord, band?: Band): Promise<void>;
  /** Stop and drop every decoded file. */
  unloadAll(): void;
  /** Stop whatever is playing (or loading), with the 80 ms fade. */
  stopPreview(): void;
  /** Call from the first tap. Safe to call again. */
  unlock(): void;
  /** Returns the unsubscribe function. */
  onStatus(cb: StatusListener): () => void;
  currentStatus(): AudioStatus;
  /** What is decoded right now, for tests and the memory check. */
  stats(): { buffers: number; bytes: number; format: string; lastLoad: { decoded: number; reused: number; bytes: number; ms: number }; status: AudioStatus };
}

// ---- What is used from the renderers and the generators ---------------------------------------------

type Gen = typeof import('../gen/index.mts');
const G = GenRuntime as unknown as Gen;

interface Param { value: number; setValueAtTime(v: number, t: number): unknown; setTargetAtTime(v: number, t: number, tc: number): unknown; cancelScheduledValues(t: number): unknown; linearRampToValueAtTime(v: number, t: number): unknown }
interface Bus { out: { gain: Param } }
interface SampleEngine {
  master: AudioNode;
  buildBuses(plan: unknown): Record<string, Bus>;
  scheduleStep(plan: unknown, index: unknown, buses: Record<string, Bus>, step: number, t0: number): void;
  setLayers(plan: unknown, buses: Record<string, Bus>, x: number, when: number): void;
  applyLayers(plan: unknown, buses: Record<string, Bus>, x: number, when: number): void;
}
interface Scheduled { sources: AudioScheduledSourceNode[]; end: number }
const R = {
  createSampleEngine: (SamplerRuntime as { createSampleEngine(ctx: unknown, bank: unknown): SampleEngine }).createSampleEngine,
  scheduleSlices: (HybridRuntime as { scheduleSlices(ctx: unknown, plan: unknown, loaded: unknown, dest: AudioNode, opts: object): Scheduled }).scheduleSlices,
  schedulePlan: (LoopRuntime as { schedulePlan(ctx: unknown, plan: unknown, buffers: unknown, opts: object): Scheduled }).schedulePlan,
  resolveLevels: (MixRuntime as { resolveLevels(style: string, mix?: MixLevels): Record<string, number> }).resolveLevels,
  snapOffset: (MixRuntime as { snapOffset(db: unknown): number }).snapOffset,
};

// ---- Small helpers -----------------------------------------------------------------------------------

const FADE_SEC = 0.08;        // the fade when one preview replaces another, or is stopped
const START_DELAY = 0.15;     // seconds between "scheduled" and the first sound
const LOOKAHEAD = 0.4;        // how far ahead the note scheduler works
const TICK_MS = 25;
const TAIL_SEC = 1.0;         // room for the reverb to die away after the last hit
const STEPS_PER_BAR = 16;

const dbToGain = (db: number): number => Math.pow(10, db / 20);
const describe = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const isRecording = (x: unknown): x is RecordingRecord => !!x && typeof x === 'object' && 'songId' in x && 'planHash' in x;
const isSong = (x: unknown): x is SongRecord => !!x && typeof x === 'object' && 'seed' in x && 'generatorVersion' in x;

function deferred(): { promise: Promise<void>; resolve(): void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => { resolve = r; });
  return { promise, resolve };
}

/** The faders as offsets in dB, snapped as the mix code snaps them. */
const offset = (m: MixLevels | undefined, k: keyof MixLevels): number => R.snapOffset(m?.[k] ?? 0);

/** Part levels for the sample engine playing every part itself (the round 3 sound, with no genre defaults). */
const sampleLevels = (m?: MixLevels): Record<string, number> => ({
  drums: offset(m, 'drums'), bass: offset(m, 'bass'), rhythm: offset(m, 'guitar'), lead: offset(m, 'guitar'),
  keys: offset(m, 'keys'), vocals: offset(m, 'vocals'), backing: offset(m, 'vocals'),
});

/**
 * Put part levels on the sample engine's buses in a way that can change while the song plays. Same idea as
 * trimBuses in hybridRenderer.mjs (the trim sits in front of both the dry path and the reverb send, because the
 * engine sets the bus gain itself), but it remembers what the engine scheduled so a fader move can redo it.
 */
function liveTrim(ctx: AudioContext, buses: Record<string, Bus>, plan: { stems: Array<{ id: string; kind: string }> }, levels: Record<string, number>) {
  interface Ev { kind: 'set' | 'target'; v: number; t: number; tc: number }
  const trims: Array<{ kind: string; set(db: number): void }> = [];
  for (const s of plan.stems) {
    const bus = buses[s.id], real = bus.out.gain, events: Ev[] = [];
    let k = dbToGain(levels[s.kind] ?? 0);
    const gain = {
      setValueAtTime: (v: number, t: number) => { events.push({ kind: 'set', v, t, tc: 0 }); real.setValueAtTime(v * k, t); },
      setTargetAtTime: (v: number, t: number, tc: number) => { events.push({ kind: 'target', v, t, tc }); real.setTargetAtTime(v * k, t, tc); },
      cancelScheduledValues: (t: number) => { for (let i = events.length - 1; i >= 0; i--) if (events[i].t >= t) events.splice(i, 1); real.cancelScheduledValues(t); },
    };
    (bus as { out: unknown }).out = { gain, node: bus.out };
    trims.push({
      kind: s.kind,
      set(db: number) {
        const k2 = dbToGain(db), now = ctx.currentTime, cur = real.value;
        real.cancelScheduledValues(now);
        real.setValueAtTime(cur * (k2 / k), now);   // hold where it is now, at the new trim
        const lastPast = [...events].reverse().find((e) => e.t <= now);
        if (lastPast && lastPast.kind === 'target' && now < lastPast.t + 5 * lastPast.tc) real.setTargetAtTime(lastPast.v * k2, now, lastPast.tc);   // still gliding to its level
        for (const e of events) {
          if (e.t <= now) continue;
          if (e.kind === 'set') real.setValueAtTime(e.v * k2, e.t); else real.setTargetAtTime(e.v * k2, e.t, e.tc);
        }
        k = k2;
      },
    });
  }
  return trims;
}

// ---- One playing preview ---------------------------------------------------------------------------

interface PlayingEnd { reason: 'finished' | 'stopped' | 'superseded' | 'error' }
interface Session {
  stop(reason: PlayingEnd['reason']): void;
  durationSec: number;
  setMixLevels?(levels: MixLevels): void;
}

type Timers = NonNullable<AudioPreviewConfig['timers']>;

/** Schedule a plan on the right renderer and start the clock that feeds and ends it. */
function playPlan(ctx: AudioContext, plan: AnyPlan & Record<string, any>, assets: any, o: { mix?: MixLevels; maxSeconds: number; timers: Timers; onEnd(reason: PlayingEnd['reason'], detail?: string): void }): Session & { engine: PreviewHandle['engine'] } {
  const { timers } = o;
  const when = ctx.currentTime + START_DELAY;
  const sink = ctx.createGain();   // everything this preview makes goes through here: one fade, one disconnect
  sink.connect(ctx.destination);
  const oscillators: AudioScheduledSourceNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  let feed: (now: number) => void = () => {};
  let setMix: ((levels: MixLevels) => void) | undefined;
  let engineName: PreviewHandle['engine'];
  let musicalSec: number, endAt: number;

  // The sample engine builds its own master chain on ctx.destination. Give it the sink instead, and note the
  // oscillators it starts (the clean amp's chorus) so they can be stopped with the preview.
  const forEngine = new Proxy(ctx, {
    get(target, key) {
      if (key === 'destination') return sink;
      const v = (target as any)[key];
      if (key === 'createOscillator') return () => { const n = v.call(target); oscillators.push(n); return n; };
      return typeof v === 'function' ? v.bind(target) : v;
    },
  }) as AudioContext;

  /** Notes (and, for the round 3 sound, everything) through the sample engine, fed a little ahead of the clock. */
  const noteSong = (levels: Record<string, number>, toMix: (m?: MixLevels) => Record<string, number>) => {
    const engine = R.createSampleEngine(forEngine, assets.sampleBank);
    const index = G.indexByStep(plan as any), buses = engine.buildBuses(plan), trims = liveTrim(ctx, buses, plan as any, levels);
    const total = plan.bars * STEPS_PER_BAR;
    let last: number | null = null;
    for (let st = 0; st < total; st += STEPS_PER_BAR) {   // section dynamics, scheduled for the whole song up front (as in the offline render)
      const x = G.intensityAtBar(plan as any, st / STEPS_PER_BAR, { mode: 'section' });
      if (x === last) continue;
      if (last === null) engine.setLayers(plan, buses, x, 0);
      else engine.applyLayers(plan, buses, x, Math.max(ctx.currentTime, when + st * plan.stepDur - 0.15));
      last = x;
    }
    let step = 0;
    const prev = feed;
    feed = (now) => {
      prev(now);
      while (step < total && when + step * plan.stepDur < now + LOOKAHEAD) { engine.scheduleStep(plan, index, buses, step, when); step++; }
    };
    return { engine, trims, toMix };
  };

  if (plan.engine === 'hybrid-v1') {
    engineName = 'hybrid-v1';
    musicalSec = G.planSeconds5(plan as any);
    const base = noteSong(R.resolveLevels(plan.style, o.mix), (m) => R.resolveLevels(plan.style, m));
    const defaults = R.resolveLevels(plan.style);   // genre defaults; the player's offsets ride on the two group gains below
    const groups: Partial<Record<'drums' | 'vocals', GainNode>> = {};
    const place = (group: 'drums' | 'vocals', only: string[]) => {
      const g = ctx.createGain();
      g.gain.value = dbToGain(offset(o.mix, group));
      g.connect(base.engine.master);
      groups[group] = g;
      const s = R.scheduleSlices(ctx, plan, assets, g, { when, levels: defaults, only });
      sources.push(...s.sources);
      endAtSlices = Math.max(endAtSlices, s.end);
    };
    let endAtSlices = when;
    if (plan.drums) place('drums', [plan.drums.id]);
    if (plan.vocals.length) place('vocals', plan.vocals.map((v: { id: string }) => v.id));
    endAt = Math.max(endAtSlices, when + musicalSec) + TAIL_SEC;
    setMix = (levels) => {
      const lv = base.toMix(levels), now = ctx.currentTime;
      for (const t of base.trims) t.set(lv[t.kind] ?? 0);
      for (const k of ['drums', 'vocals'] as const) {
        const g = groups[k];
        if (g) { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(dbToGain(offset(levels, k)), now, 0.02); }
      }
    };
  } else if (plan.engine === 'loop-v1') {
    engineName = 'loop-v1';
    musicalSec = G.planSeconds4(plan as any);
    const s = R.schedulePlan(ctx, plan, assets.buffers, { when, destination: sink, mix: { drums: offset(o.mix, 'drums'), bass: offset(o.mix, 'bass'), guitar: offset(o.mix, 'guitar') } });
    sources.push(...s.sources);
    endAt = s.end;
  } else {
    engineName = 'sample-v3';
    musicalSec = plan.generator === 3 ? G.planSeconds3(plan as any) : G.planSeconds(plan as any);
    const base = noteSong(sampleLevels(o.mix), sampleLevels);
    endAt = when + musicalSec + TAIL_SEC;
    setMix = (levels) => { const lv = base.toMix(levels); for (const t of base.trims) t.set(lv[t.kind] ?? 0); };
  }

  const durationSec = Math.min(o.maxSeconds, musicalSec);
  let closed = false;
  let timer: unknown = null;

  const end = (fade: number, reason: PlayingEnd['reason'], detail?: string) => {
    if (closed) return;
    closed = true;
    timers.clearInterval(timer);
    if (fade > 0) {
      const t = ctx.currentTime;
      sink.gain.cancelScheduledValues(t); sink.gain.setValueAtTime(sink.gain.value, t); sink.gain.linearRampToValueAtTime(0, t + fade);
    }
    timers.setTimeout(() => {   // after the fade: stop what is left and cut the whole preview off the output
      for (const s of sources) { try { s.stop(); } catch { /* not started, or already done */ } }
      for (const n of oscillators) { try { n.stop(); } catch { /* already stopped */ } }
      try { sink.disconnect(); } catch { /* already gone */ }
    }, fade * 1000 + 60);
    o.onEnd(reason, detail);
  };

  const tick = () => {
    if (closed) return;
    const now = ctx.currentTime;
    try { feed(now); } catch (e) { end(FADE_SEC, 'error', describe(e)); return; }
    if (now - when >= o.maxSeconds) end(FADE_SEC, 'finished');
    else if (now >= endAt) end(0, 'finished');
  };
  tick();
  if (!closed) timer = timers.setInterval(tick, TICK_MS);

  return { engine: engineName, durationSec, stop: (reason) => end(reason === 'finished' ? 0 : FADE_SEC, reason), ...(setMix ? { setMixLevels: setMix } : {}) };
}

// ---- The service ---------------------------------------------------------------------------------------

interface Source {
  song: SongRecord;
  /** The performance the song's own generator makes. */
  primary(): AnyPlan;
  /** The same performance on the round 3 sound, if the primary one cannot play. */
  fallback(): AnyPlan;
  /** The round 3 sound bank a v3 recording was made with, if it names one. */
  soundBank?: string;
  mix?: MixLevels;
}

export function createAudioPreviewService(config: AudioPreviewConfig = {}): AudioPreviewService {
  const timers: Timers = config.timers ?? {
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms), clearInterval: (id) => globalThis.clearInterval(id as number),
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: (id) => globalThis.clearTimeout(id as number),
  };
  const doc = config.document === undefined ? (globalThis as any).document ?? null : config.document;
  const nav = config.navigator === undefined ? (globalThis as any).navigator ?? null : config.navigator;
  const fetchBytes = config.fetchBytes ?? (async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.arrayBuffer();
  });
  const makeContext = config.createContext ?? ((): AudioContext => new ((globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext)());

  let ctx: AudioContext | null = null;
  const loader = createBankLoader({ getContext: () => ensureContext(), fetchBytes, baseUrl: config.bankUrl ?? 'bank/', formats: config.formats, soundDir: config.soundBankDir });

  let token = 0;                       // bumped by every start and every stop, so a late load knows it lost
  let current: { id: number; session: Session } | null = null;
  let status: AudioStatus = 'ready';
  let keepCurrent = new Set<string>(), keepPreload = new Set<string>();
  let pausedByUs = false, unlocked = false, hooked = false;
  const listeners = new Set<StatusListener>();

  function setStatus(s: AudioStatus, detail?: string): void {
    status = s;
    for (const cb of [...listeners]) { try { cb(s, detail); } catch { /* a listener's problem is not ours */ } }
  }

  // ---- context, unlock, page visibility ----

  function ensureContext(): AudioContext {
    if (ctx && ctx.state !== 'closed') return ctx;
    ctx = makeContext();
    if (!hooked && doc) { hooked = true; doc.addEventListener('visibilitychange', onVisibility); }
    return ctx;
  }

  function applyAudioSession(): void {
    try {
      const s = nav && (nav as any).audioSession;
      if (s && config.ignoreSilentSwitch !== false && s.type !== 'playback') s.type = 'playback';   // as device-test/ does: the silent switch must not mute a preview the player asked for
    } catch { /* not every iOS has it */ }
  }

  function onVisibility(): void {
    const c = ctx;
    if (!c) return;
    if (doc && doc.visibilityState === 'hidden') {
      if (current) { pausedByUs = true; void Promise.resolve(c.suspend()).catch(() => {}); }   // time stops with the audio clock, so the song waits where it was
    } else if (pausedByUs || ((current || unlocked) && c.state !== 'running')) {
      pausedByUs = false;
      void Promise.resolve(c.resume()).catch(() => {});
    }
  }

  function unlock(): void {
    try {
      const c = ensureContext();
      applyAudioSession();
      if (c.state !== 'running') void Promise.resolve(c.resume()).catch(() => {});
      const b = c.createBufferSource();   // one silent sample from inside the tap wakes the audio session on iOS
      b.buffer = c.createBuffer(1, 1, c.sampleRate);
      b.connect(c.destination);
      b.start(0);
      unlocked = true;
    } catch { /* no sound on this device; the game carries on */ }
  }

  async function ensureRunning(c: AudioContext): Promise<void> {
    if (c.state === 'running') return;
    let wait: unknown;
    try {
      await Promise.race([
        Promise.resolve(c.resume()),
        new Promise<void>((r) => { wait = timers.setTimeout(r, 1200); }),
      ]);
    } catch { /* still silent: the song is scheduled anyway and starts when the browser lets it */ }
    timers.clearTimeout(wait);
  }

  // ---- starting, stopping ----

  function stopCurrent(reason: PlayingEnd['reason']): void {
    if (current) current.session.stop(reason);
  }

  async function start(src: Source, opts: PreviewOptions): Promise<PreviewHandle> {
    const mine = ++token;
    stopCurrent('superseded');
    setStatus('loading');
    const maxSeconds = opts.maxSeconds ?? Infinity;
    const ended = deferred();
    const lost = (plan?: AnyPlan): PreviewHandle => { ended.resolve(); return silent(plan, 'Replaced by another preview'); };
    const silent = (plan: AnyPlan | undefined, reason: string): PreviewHandle => ({
      stop() {}, ended: ended.promise, durationSec: 0, plan: plan ?? ({} as AnyPlan), get planHash() { return ''; },
      fallback: false, exact: false, engine: 'none', reason, mixLevels: src.mix,
    });
    const fail = (reason: string, plan?: AnyPlan): PreviewHandle => { setStatus('error', reason); ended.resolve(); return silent(plan, reason); };

    // 1-2. the plan and its audio; if that cannot be had, the same performance on the round 3 sound
    const attempt = async (make: () => AnyPlan, soundRef?: string) => {
      const plan = make();
      const job = await loader.prepare(plan, soundRef);
      keepCurrent = new Set<string>(job.keys);
      loader.retain([...keepCurrent, ...keepPreload]);   // the old song goes before the new one is decoded
      ensureContext();
      return { plan, assets: await loader.load(job) };
    };
    let got: { plan: AnyPlan; assets: unknown } | null = null, why: string | undefined;
    try { got = await attempt(src.primary, src.soundBank); } catch (e) { why = describe(e); }
    if (mine !== token) return lost(got?.plan);
    if (!got) {
      try { got = await attempt(src.fallback); } catch (e) { return mine !== token ? lost() : fail(`${why}. The backup sound could not be loaded either: ${describe(e)}`); }
      if (mine !== token) return lost(got.plan);
    }
    const usedFallback = why !== undefined;

    // 3. play
    const c = ensureContext();
    applyAudioSession();
    await ensureRunning(c);
    if (mine !== token) return lost(got.plan);
    let session: Session & { engine: PreviewHandle['engine'] };
    const over: { reason?: PlayingEnd['reason']; detail?: string } = {};   // filled in if the song ends before play() returns
    try {
      session = playPlan(c, got.plan as any, got.assets, {
        mix: src.mix, maxSeconds, timers,
        onEnd: (reason, detail) => {
          over.reason = reason; over.detail = detail;
          if (current && current.id === mine) current = null;
          if (reason === 'error') setStatus('error', detail);
          else if (reason !== 'superseded') setStatus('ready');
          ended.resolve();
        },
      });
    } catch (e) { return fail(`The song could not be started: ${describe(e)}`, got.plan); }
    if (over.reason === 'error') return silent(got.plan, over.detail ?? 'The song stopped with an error');
    if (!over.reason) current = { id: mine, session };
    if (usedFallback) setStatus('fallback', why);
    setStatus('playing');

    const plan = got.plan;
    const handle: PreviewHandle = {
      stop: () => session.stop('stopped'),
      ended: ended.promise, durationSec: session.durationSec, plan,
      get planHash() { return G.sha256(JSON.stringify(plan)); },
      fallback: usedFallback, exact: !usedFallback, engine: session.engine, mixLevels: src.mix,
      ...(usedFallback ? { reason: why } : {}),
      ...(session.setMixLevels ? { setMixLevels: (levels: MixLevels) => { src.mix = levels; handle.mixLevels = levels; session.setMixLevels!(levels); } } : {}),
    };
    return handle;
  }

  /** A song's own generator, and the round 3 generator as the backup for songs the sample engine can still play. */
  const backupGeneration = (song: SongRecord): number => (song.generatorVersion === 2 || song.generatorVersion === 3 ? song.generatorVersion : 3);

  function playSongPreview(band: Band, song: SongRecord, context: PreviewContext, opts: PreviewOptions = {}): Promise<PreviewHandle> {
    const perf: PerformanceContext = context.kind === 'studio'
      ? { kind: 'studio', id: context.takeId ?? 'preview' }
      : ({ kind: 'live', id: context.gigId, demand: context.demand, ...(context.venueId ? { venue: context.venueId } : {}) } as PerformanceContext);
    const lineup: Band = { ...band, style: song.style };
    return start({
      song,
      primary: () => G.regenerate(song, lineup, perf),
      fallback: () => G.regenerate({ seed: song.seed, style: song.style, generatorVersion: backupGeneration(song) }, lineup, perf),
      mix: opts.mixLevels ?? (context.kind === 'studio' ? context.mixLevels : undefined),
    }, opts);
  }

  function playRecording(a: SongRecord | RecordingRecord, b?: RecordingRecord | SongRecord | PreviewOptions, c?: PreviewOptions): Promise<PreviewHandle> {
    let song: SongRecord | undefined, rec: RecordingRecord | undefined, opts: PreviewOptions | undefined;
    if (isRecording(a)) { rec = a; if (isSong(b)) { song = b; opts = c; } else { opts = b as PreviewOptions | undefined; song = config.getSong?.(a.songId); } }
    else { song = a; rec = b as RecordingRecord | undefined; opts = c; }
    if (!song || !rec) {
      const msg = !rec ? 'playRecording needs a recording' : `playRecording needs the song ${rec.songId}: pass it in, or give the service a getSong`;
      const oops = (): AnyPlan => { throw new Error(msg); };
      return start({ song: song ?? ({ generatorVersion: 3 } as SongRecord), primary: oops, fallback: oops }, opts ?? {});
    }
    const s = song, r = rec;
    return start({
      song: s,
      primary: () => G.playRecording(s, r),   // regenerates and checks the plan hash and the mix hash; throws if either drifted
      fallback: () => G.regenerate({ seed: s.seed, style: s.style, generatorVersion: backupGeneration(s) }, r.lineup, r.context),
      soundBank: r.soundBank,
      mix: opts?.mixLevels ?? r.mixLevels,
    }, opts ?? {});
  }

  async function preload(song?: SongRecord, band?: Band): Promise<void> {
    if (!song) return;
    try {
      const lineup: Band = { ...(band ?? G.referenceBand(song.style)), style: song.style };
      const plan = G.regenerate(song, lineup, { kind: 'studio', id: 'preload' });
      const job = await loader.prepare(plan);
      keepPreload = new Set<string>(job.keys);
      loader.retain([...keepCurrent, ...keepPreload]);
      ensureContext();
      await loader.load(job);
    } catch { /* if something is wrong with this song it shows when it is played */ }
  }

  function stopPreview(): void {
    token++;
    if (current) current.session.stop('stopped');
    else if (status === 'loading') setStatus('ready');
  }

  function unloadAll(): void {
    stopPreview();
    keepCurrent = new Set(); keepPreload = new Set();
    loader.retain([]);
  }

  return {
    playSongPreview, playRecording: playRecording as AudioPreviewService['playRecording'], preload, unloadAll, stopPreview, unlock,
    onStatus(cb) { listeners.add(cb); return () => { listeners.delete(cb); }; },
    currentStatus: () => status,
    stats: () => ({ ...loader.stats(), status }),
  };
}

// ---- The game's one instance ---------------------------------------------------------------------------

let shared: AudioPreviewService | null = null;
const svc = (): AudioPreviewService => (shared ??= createAudioPreviewService());

/** Optional: replace the shared service's settings (bank folder, song lookup, ...). Call once, before the first sound. */
export function configure(config: AudioPreviewConfig): void { shared = createAudioPreviewService(config); }

export const playSongPreview: AudioPreviewService['playSongPreview'] = (...a) => svc().playSongPreview(...a);
export const playRecording: AudioPreviewService['playRecording'] = ((...a: unknown[]) => (svc().playRecording as (...x: unknown[]) => Promise<PreviewHandle>)(...a)) as AudioPreviewService['playRecording'];
export const preload: AudioPreviewService['preload'] = (...a) => svc().preload(...a);
export const unloadAll: AudioPreviewService['unloadAll'] = () => svc().unloadAll();
export const stopPreview: AudioPreviewService['stopPreview'] = () => svc().stopPreview();
export const unlock: AudioPreviewService['unlock'] = () => svc().unlock();
export const onStatus: AudioPreviewService['onStatus'] = (cb) => svc().onStatus(cb);
export const currentStatus: AudioPreviewService['currentStatus'] = () => svc().currentStatus();
export const stats: AudioPreviewService['stats'] = () => svc().stats();

export { BankError };
