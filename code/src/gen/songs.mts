// songs.mts -- song and recording records, and the registry of frozen generators.
//
// The game stores records, never generator code. To play a song, look up the generator
// the song was made with and run it. Old generators are never edited, only added to.

import { composePlan as composeV1 } from './v1/bandMusic.mjs';
import { generatePlan, planSeconds } from './generator.mjs';
import { GENERATOR_VERSION_3, generatePlan3 } from './v3/generator3.mjs';
import { sha256 } from './sha256.mjs';
import { GENERATOR_VERSION_4, generatePlan4, planSeconds4 } from './v4/generator4.mjs';
import { DEFAULT_LOOP_BANK } from './v4/bankIndex4.mjs';
import type { LoopPlan } from './v4/types4.mjs';
import { GENERATOR_VERSION_5, generatePlan5, planSeconds5 } from './v5/generator5.mjs';
import { DEFAULT_VOCAL_BANK, defaultDrumBank } from './v5/compose5.mjs';
import type { Plan5 } from './v5/types5.mjs';
import { STYLES } from './styles.mjs';
import type { Band, MixLevels, PerformanceContext, Plan, RecordingRecord, SongRecord, StyleId } from './types.mjs';

/** A plan from any generator version. v1 plans have `version: 1` and no sections. */
export type AnyPlan = Plan | LoopPlan | Plan5 | (Record<string, unknown> & { version: 1; bars: number; stepDur: number; stems: Plan['stems'] });

interface GeneratorEntry { generate: (song: { seed: number; style: StyleId; loopBank?: string; drumBank?: string; vocalBank?: string }, band: Band, ctx: PerformanceContext) => AnyPlan }

export const GENERATORS: Record<number, GeneratorEntry> = {
  // v1: round 1 spike, frozen. One 8-bar loop, no gig or context support.
  1: { generate: (song, band) => composeV1({ ...band, style: song.style }, { seed: song.seed }) as AnyPlan },
  2: { generate: (song, band, ctx) => generatePlan(song, band, ctx) },
  // v3: round 3. Songs <= 60 s, genre idioms, independent wordless vocals.
  3: { generate: (song, band, ctx) => generatePlan3(song, band, ctx) },
  // v4: round 4, engine 'loop-v1'. Arrangements of real loops from a versioned loop bank.
  4: { generate: (song, band, ctx) => generatePlan4(song, band, ctx) },
  // v5: round 4 hybrid, engine 'hybrid-v1'. Round 3 band playing notes, over real drums and real vocals from versioned banks.
  5: { generate: (song, band, ctx) => generatePlan5(song, band, ctx) },
};
/** The loop engine. Becomes CURRENT_GENERATOR once Joe signs round 4 off by ear. */
export const LOOP_GENERATOR = GENERATOR_VERSION_4;
/** The hybrid engine (real drums and vocals). Becomes CURRENT_GENERATOR once Joe signs it off by ear. */
export const HYBRID_GENERATOR = GENERATOR_VERSION_5;
export const CURRENT_GENERATOR = GENERATOR_VERSION_3;

export function regenerate(song: Pick<SongRecord, 'seed' | 'style' | 'generatorVersion' | 'loopBank' | 'drumBank' | 'vocalBank'>, band: Band, ctx: PerformanceContext): AnyPlan {
  const g = GENERATORS[song.generatorVersion];
  if (!g) throw new Error(`Song needs generator v${song.generatorVersion}, which this build does not include`);
  return g.generate(song, band, ctx);
}

/** The reference band used to fingerprint a composition: everyone, perfect skill, no traits. */
export function referenceBand(style: StyleId): Band {
  const roles: Array<[string, Band['members'][number]['role']]> = [['drums1', 'drums'], ['bass1', 'bass'], ['gtr1', 'guitar'], ['keys1', 'keys'], ['vox1', 'vocals'], ['gtr2', 'guitar'], ['vox2', 'vocals']];
  return { style, chemistry: 1, members: roles.map(([id, role]) => ({ id, role, skill: 100, flair: 50 })) };
}

/** Hash of what makes the song this song: tempo, key, structure and every ideal note. */
export function fingerprint(plan: AnyPlan): string {
  if ((plan as Plan5).generator === GENERATOR_VERSION_5) return (plan as Plan5).compositionHash;   // v5: hashed from the ideal composition, so it never depends on the band
  if ((plan as LoopPlan).schema === 4) {
    const q = plan as LoopPlan;   // the arrangement: bank, tempo, structure and every beat's loop and source beat
    return sha256(JSON.stringify({ bank: q.loopBank, rate: q.rate, sections: q.sections, stems: q.stems.map((s) => [s.role, s.slices.map((x) => [x.i, x.l, x.s, x.h ?? 0])]) }));
  }
  const p = plan as Plan;
  const core = {
    bpm: p.bpm, root: p.root, bars: p.bars, sections: p.sections ?? null,
    stems: p.stems.map((s) => [s.kind, s.events.map((e) => [e.s, e.n ?? e.drum, e.d ?? 0])]),
  };
  return sha256(JSON.stringify(core));
}

export function createSong(opts: { id: string; title: string; seed: number; style: StyleId; generatorVersion?: number; loopBank?: string; drumBank?: string; vocalBank?: string }): SongRecord {
  const generatorVersion = opts.generatorVersion ?? CURRENT_GENERATOR;
  if (!STYLES[opts.style]) throw new Error('Unknown style ' + opts.style);
  if (generatorVersion === GENERATOR_VERSION_5) {
    const drumBank = opts.drumBank ?? defaultDrumBank(opts.style), vocalBank = opts.vocalBank ?? DEFAULT_VOCAL_BANK;
    const ref5 = generatePlan5({ seed: opts.seed >>> 0, style: opts.style, drumBank, vocalBank }, referenceBand(opts.style), { kind: 'studio', id: 'fingerprint' });
    return {
      recordSchema: 1, id: opts.id, title: opts.title, seed: opts.seed >>> 0, style: opts.style, generatorVersion, drumBank, vocalBank,
      bars: ref5.bars, bpm: ref5.bpm, durationSec: Math.round(planSeconds5(ref5)),
      structure: ref5.sections.map((s) => s.type[0].toUpperCase() + s.bars).join(' '), fingerprint: fingerprint(ref5),
    };
  }
  if (generatorVersion === GENERATOR_VERSION_4) {
    const loopBank = opts.loopBank ?? DEFAULT_LOOP_BANK;
    const ref4 = generatePlan4({ seed: opts.seed >>> 0, style: opts.style, loopBank }, referenceBand(opts.style), { kind: 'studio', id: 'fingerprint' });
    return {
      recordSchema: 1, id: opts.id, title: opts.title, seed: opts.seed >>> 0, style: opts.style, generatorVersion, loopBank,
      bars: ref4.bars, bpm: ref4.bpm, durationSec: Math.round(planSeconds4(ref4)),
      structure: ref4.sections.map((s) => s.type[0].toUpperCase() + s.bars).join(' '), fingerprint: fingerprint(ref4),
    };
  }
  const ref = regenerate({ seed: opts.seed, style: opts.style, generatorVersion }, referenceBand(opts.style), { kind: 'studio', id: 'fingerprint' }) as Plan;
  return {
    recordSchema: 1, id: opts.id, title: opts.title, seed: opts.seed >>> 0, style: opts.style, generatorVersion,
    bars: ref.bars, bpm: ref.bpm, durationSec: Math.round(planSeconds(ref)),
    structure: ref.sections ? ref.sections.map((s) => s.type[0].toUpperCase() + s.bars).join(' ') : 'loop8',
    fingerprint: fingerprint(ref),
  };
}

/** Check a stored song still regenerates as the same composition. */
export function verifySong(song: SongRecord): boolean {
  const ref = regenerate(song, referenceBand(song.style), { kind: 'studio', id: 'fingerprint' });
  return fingerprint(ref) === song.fingerprint;
}

const FADER_KEYS = ['drums', 'bass', 'guitar', 'keys', 'vocals'] as const;
/** Clamp each fader to -12..+12 dB, snap to 0.5 dB, drop anything unknown, and keep a fixed key order. Zero offsets are kept as given. */
export function normaliseMixLevels(m: MixLevels | undefined): MixLevels | undefined {
  if (!m) return undefined;
  const out: MixLevels = {};
  for (const k of FADER_KEYS) { const v = m[k]; if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(Math.min(12, Math.max(-12, v)) / 0.5) * 0.5; }
  return Object.keys(out).length ? out : undefined;
}
export const mixHashOf = (m: MixLevels): string => sha256(JSON.stringify(FADER_KEYS.map((k) => m[k] ?? null)));

export function createRecording(song: SongRecord, lineup: Band, takeId: string, soundBank?: string, extra: { mixLevels?: MixLevels } = {}): { record: RecordingRecord; plan: AnyPlan } {
  if (song.loopBank) soundBank = undefined;   // v4: the loop bank is part of the song, recorded below
  const context: PerformanceContext = { kind: 'studio', id: takeId };
  const snap: Band = JSON.parse(JSON.stringify({ ...lineup, style: song.style }));
  const plan = regenerate(song, snap, context);
  const mixLevels = normaliseMixLevels(extra.mixLevels);
  return {
    plan,
    record: { recordSchema: 1, id: `${song.id}:${takeId}`, songId: song.id, generatorVersion: song.generatorVersion, context, lineup: snap, planHash: sha256(JSON.stringify(plan)), ...(soundBank ? { soundBank } : {}), ...(song.loopBank ? { loopBank: song.loopBank } : {}), ...(song.drumBank ? { drumBank: song.drumBank } : {}), ...(song.vocalBank ? { vocalBank: song.vocalBank } : {}), ...(mixLevels ? { mixLevels, mixHash: mixHashOf(mixLevels) } : {}) },
  };
}

/** Replays a recording. Throws if the regenerated plan no longer matches what was recorded. */
export function playRecording(song: SongRecord, rec: RecordingRecord): AnyPlan {
  // a recording names its own banks; an unknown one fails with a clear error when the plan is built
  const plan = regenerate({ ...song, ...(rec.drumBank ? { drumBank: rec.drumBank } : {}), ...(rec.vocalBank ? { vocalBank: rec.vocalBank } : {}) }, rec.lineup, rec.context);
  if (sha256(JSON.stringify(plan)) !== rec.planHash) throw new Error(`Recording ${rec.id} no longer regenerates identically`);
  if (rec.mixLevels && rec.mixHash !== mixHashOf(rec.mixLevels)) throw new Error(`Recording ${rec.id} has mix levels that do not match their hash`);
  return plan;
}

export function livePerformance(song: SongRecord, band: Band, gig: { id: string; demand: number; venue?: string }): AnyPlan {
  return regenerate(song, { ...band, style: song.style }, { kind: 'live', id: gig.id, demand: gig.demand, ...(gig.venue ? { venue: gig.venue } : {}) } as PerformanceContext);
}

// ---- round 3: sample banks -----------------------------------------------------------
/** A recording's bank reference: 'bankId@version#first-12-of-bankHash'. */
export function bankRef(m: { bankId: string; version: number; bankHash: string }): string { return `${m.bankId}@${m.version}#${m.bankHash.slice(0, 12)}`; }
export function parseBankRef(ref: string): { bankId: string; version: number; hash: string } | null {
  const m = /^([\w-]+)@(\d+)#([0-9a-f]{12})$/.exec(ref);
  return m ? { bankId: m[1], version: +m[2], hash: m[3] } : null;
}
/** Which of the banks shipped in this build can play a recording exactly? null = none (fall back and flag it). */
export function resolveBank<T extends { bankId: string; version: number; bankHash: string }>(ref: string | undefined, available: T[]): T | null {
  if (!ref) return null;
  const p = parseBankRef(ref);
  return (p && available.find((b) => b.bankId === p.bankId && b.version === p.version && b.bankHash.startsWith(p.hash))) || null;
}
