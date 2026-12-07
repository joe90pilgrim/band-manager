// preview.ts -- the game's one door to sound (CLAUDE.md rule 6). Screens call only what this file exports.
//
// STAND-IN UNTIL m6. The real AudioPreviewService (code/src/audio/AudioPreviewService.mts) doesn't exist
// yet, so this file implements the same interface with the round 2/3 synth renderer and always reports
// `fallback`, which makes the Studio show its "Demo sound" chip. When m6 lands, the body of this file
// becomes a thin re-export of @music/audio/AudioPreviewService and the screens don't change.
//
// Interface (m6): playSongPreview(band, song, context, opts?) -> { stop(), ended, durationSec, plan },
// playRecording, preload, unloadAll, onStatus, unlock. Two small additions m6 should take on:
//   - a studio context may carry `takeId`, so auditioning a take plays exactly that take;
//   - playRecording takes the song as well as the recording, because a recording names only its song id.
//
// Never blocks: everything heavy is loaded on demand, and every failure becomes an `error` status.

import type { Band as MusicBand, Plan, RecordingRecord, SongRecord } from '@music/gen/types.mts';
import { regenerate, playRecording as replayPlan, type AnyPlan } from '@music/gen/songs.mts';
import { MIX_STEMS, type MixLevels, type MixStem, type StudioTier } from '../state/types';

export type AudioStatus = 'loading' | 'ready' | 'playing' | 'fallback' | 'error';

export interface StudioPreviewContext { kind: 'studio'; studioTier: StudioTier; mixLevels?: MixLevels; takeId?: string }
export interface LivePreviewContext { kind: 'live'; gigId: string; venueId: string; demand: number }
export type PreviewContext = StudioPreviewContext | LivePreviewContext;

export interface PreviewOptions {
  /** longest the preview may play, in seconds (the Studio passes 60) */
  maxSeconds?: number;
}

export interface PreviewHandle {
  stop(): void;
  /** settles when the preview finishes or is stopped */
  ended: Promise<void>;
  durationSec: number;
  plan: AnyPlan;
  /** Move the faders while it plays (stand-in extra; m6 should offer the same). */
  setMixLevels?(levels: MixLevels): void;
}

// ---- Status ----

const listeners = new Set<(s: AudioStatus) => void>();
let lastStatus: AudioStatus = 'ready';

function report(s: AudioStatus): void {
  lastStatus = s;
  for (const cb of listeners) { try { cb(s); } catch { /* a listener's problem is not ours */ } }
}

/** Calls cb on every status change. Returns the unsubscribe function. */
export function onStatus(cb: (s: AudioStatus) => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export const currentStatus = (): AudioStatus => lastStatus;

// ---- The audio context and the first tap ----

let ctx: AudioContext | null = null;

/**
 * Call from the first tap (inside the click handler, before any await): browsers, and iOS above all,
 * only let sound start from a user gesture. Safe to call again.
 */
export function unlock(): void {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      document.addEventListener('visibilitychange', () => {
        if (!ctx) return;
        if (document.hidden) void ctx.suspend().catch(() => {});
        else void ctx.resume().catch(() => {});
      });
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    // iOS: one silent sample from inside the gesture wakes the audio session (as device-test/ does)
    const b = ctx.createBufferSource();
    b.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    b.connect(ctx.destination);
    b.start(0);
  } catch { /* no sound on this device; the game carries on */ }
}

// ---- The renderer, loaded on demand ----

type SynthModule = typeof import('@music/render/synth.mjs');
let synth: Promise<SynthModule> | null = null;
const loadSynth = (): Promise<SynthModule> => (synth ??= import('@music/render/synth.mjs'));

/** Warm up whatever a song needs, so the first Play is quick. Never throws. */
export async function preload(_song?: SongRecord): Promise<void> {
  try { await loadSynth(); } catch { /* reported when something tries to play */ }
}

/** Stop anything playing and drop what's cached. */
export function unloadAll(): void {
  current?.stop();
  current = null;
}

// ---- Mix: five group faders between the renderer's stems and its master ----

const GROUP: Record<string, MixStem> = { drums: 'drums', bass: 'bass', rhythm: 'guitar', lead: 'guitar', keys: 'keys', vocals: 'vocals', backing: 'vocals' };
const dbToGain = (db: number): number => Math.pow(10, db / 20);
const FADE_SEC = 0.08;

interface Playing { stop(): void }
let current: Playing | null = null;
let token = 0;

const planSeconds = (p: AnyPlan): number => {
  const q = p as Plan & { endStep?: number };
  return ((q.endStep ?? q.bars * 16) * q.stepDur) || 0;
};

async function start(makePlan: () => AnyPlan, mixLevels: MixLevels | undefined, opts: PreviewOptions): Promise<PreviewHandle> {
  const mine = ++token;
  current?.stop();
  current = null;
  report('loading');

  let resolveEnded!: () => void;
  const ended = new Promise<void>((r) => { resolveEnded = r; });
  const fail = (plan: AnyPlan): PreviewHandle => { report('error'); resolveEnded(); return { stop() {}, ended, durationSec: 0, plan }; };

  let plan: AnyPlan;
  try { plan = makePlan(); } catch { return fail({} as AnyPlan); }
  const maxSec = opts.maxSeconds ?? 60;
  const durationSec = Math.min(maxSec, planSeconds(plan));

  let mod: SynthModule;
  try { mod = await loadSynth(); } catch { return fail(plan); }
  if (mine !== token) { resolveEnded(); return { stop() {}, ended, durationSec, plan }; }   // a newer play won
  if (!ctx) unlock();
  const ac = ctx;
  if (!ac || (plan as { schema?: number }).schema === 4) return fail(plan);   // the synth can't play loop plans
  if (ac.state !== 'running') { try { await ac.resume(); } catch { /* reported below if silent */ } }

  try {
    let master: GainNode | null = null;
    const groups = {} as Record<MixStem, GainNode>;
    const player = new mod.LivePlayer(ac, undefined, (c) => {
      const e = mod.createEngine(c);
      master = e.master;
      for (const k of MIX_STEMS) {
        const g = c.createGain() as GainNode;
        g.gain.value = dbToGain(mixLevels?.[k] ?? 0);
        g.connect(e.master);
        groups[k] = g;
      }
      const build = e.buildBuses.bind(e);
      e.buildBuses = (p) => {
        const buses = build(p);
        for (const bus of Object.values(buses)) {
          bus.out.disconnect();
          bus.out.connect(groups[GROUP[bus.kind] ?? 'vocals']);
        }
        return buses;
      };
      return e;
    });

    let stopped = false;
    const stop = (): void => {
      if (stopped) return;
      stopped = true;
      clearTimeout(cap);
      player.stop();
      const now = ac.currentTime;
      for (const g of Object.values(groups)) { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, FADE_SEC / 3); }
      setTimeout(() => { try { (master as GainNode | null)?.disconnect(); } catch { /* already gone */ } }, FADE_SEC * 1000 + 200);
      if (current === playing) current = null;
      report('ready');
      resolveEnded();
    };
    const playing: Playing = { stop };
    const cap = setTimeout(stop, maxSec * 1000);
    player.loop = false;
    player.onend = stop;
    player.start(plan);
    current = playing;
    report('fallback');   // the stand-in is always the fallback sound
    report('playing');
    const setMixLevels = (levels: MixLevels): void => {
      if (stopped) return;
      const now = ac.currentTime;
      for (const k of MIX_STEMS) groups[k]?.gain.setTargetAtTime(dbToGain(levels[k] ?? 0), now, 0.03);
    };
    return { stop, ended, durationSec, plan, setMixLevels };
  } catch {
    return fail(plan);
  }
}

/**
 * Play up to 60 s of a song as this band would play it in this context. In the studio, pass the take id to
 * hear exactly that take (the band should be the take's frozen lineup) and the mix to hear the faders.
 */
export function playSongPreview(band: MusicBand, song: SongRecord, context: PreviewContext, opts: PreviewOptions = {}): Promise<PreviewHandle> {
  const perf = context.kind === 'studio'
    ? { kind: 'studio' as const, id: context.takeId ?? 'preview' }
    : { kind: 'live' as const, id: context.gigId, demand: context.demand };
  return start(() => regenerate(song, { ...band, style: song.style }, perf), context.kind === 'studio' ? context.mixLevels : undefined, opts);
}

/** Replay a recording exactly (it throws inside, and reports `error`, if it no longer regenerates identically). */
export function playRecording(song: SongRecord, recording: RecordingRecord, opts: PreviewOptions & { mixLevels?: MixLevels } = {}): Promise<PreviewHandle> {
  return start(() => replayPlan(song, recording), opts.mixLevels, opts);
}

/** Stop whatever is playing, with a short fade. */
export function stopPreview(): void {
  current?.stop();
  current = null;
}
