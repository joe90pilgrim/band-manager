// generator5.mts -- generator v5 / engine "hybrid-v1". FROZEN once released.
//
// The song comes from compose5. The PERFORMANCE then splits in two:
//  - bass, guitars and keys play their notes through v3's own per-note performance (perform.mts);
//  - drums and vocals play slices and placed phrases with v4's per-beat model (timing offset,
//    missed beats, lost place), driven by the same profile() so a member means the same thing in
//    every generator.
// Then the TONE: how the room and the desk sound (same venues as v4).

import { clamp, gauss, lerp, round, stream, walk } from '../rng.mjs';
import { perfSeedParts, perform, profile, rates, type Profile } from '../perform.mjs';
import { sha256 } from '../sha256.mjs';
import type { Band, Member, MemberReport, PlanEvent, Stem, StemKind, StyleId } from '../types.mjs';
import { stemKind3 } from '../v3/compose3.mjs';
import { STEM_ENTRY3, STEPS, STYLES3 } from '../v3/styles3.mjs';
import { LOOP_PERF, VENUE_TONE } from '../v4/generator4.mjs';
import type { PerformanceContext4, Slice, Tone } from '../v4/types4.mjs';
import { NOTE_KINDS, RING5, compose5, defaultDrumBank, DEFAULT_VOCAL_BANK, type NoteKind } from './compose5.mjs';
import type { DrumStem5, Plan5, VocalHit, VocalStem5 } from './types5.mjs';

export const GENERATOR_VERSION_5 = 5;
export const ENGINE_5 = 'hybrid-v1';
const DEFAULT_TONE = { room: 0.25, mud: 2, harsh: 2 };

export function generatePlan5(song: { seed: number; style: StyleId; drumBank?: string; vocalBank?: string }, band: Band, ctx: PerformanceContext4 = { kind: 'studio', id: 'default' }): Plan5 {
  const drumRef = song.drumBank ?? defaultDrumBank(song.style), vocalRef = song.vocalBank ?? DEFAULT_VOCAL_BANK;
  const c = compose5(song.seed, song.style, drumRef, vocalRef);
  const st = STYLES3[song.style];
  const studio = ctx.kind === 'studio';
  const base = perfSeedParts(song.seed, ctx);
  const total = c.bars * STEPS;

  // ---- who plays what: the first active member of each role (a second guitarist plays lead, a second singer the backing)
  const active = band.members.filter((m) => m.active !== false);
  const count: Record<string, number> = {};
  const seats: Array<{ m: Member; part: NoteKind | 'drums' | 'sing' | 'harmony' }> = [];
  for (const m of active) {
    const idx = (count[m.role] = (count[m.role] ?? 0) + 1) - 1;
    if (m.role === 'drums') { if (idx === 0) seats.push({ m, part: 'drums' }); }
    else if (m.role === 'vocals') { if (idx < 2) seats.push({ m, part: idx === 0 ? 'sing' : 'harmony' }); }
    else { const kind = stemKind3(m.role, idx); if ((NOTE_KINDS as readonly string[]).includes(kind)) seats.push({ m, part: kind as NoteKind }); }
  }
  const profs = new Map<string, Profile>(seats.map(({ m }) => [m.id, profile(m, song.seed, ctx)]));
  const eff = seats.map(({ m }) => profs.get(m.id)!.effective * 100);
  const mean = eff.reduce((a, b) => a + b, 0) / Math.max(1, eff.length);
  const min = eff.length ? Math.min(...eff) : 0;
  const cohesion = clamp((0.5 * mean + 0.3 * min) / 100 + 0.2 * (band.chemistry ?? 0.5), 0, 1);
  const shared = walk(stream(...base, 'flex'), total, 0.004);
  const stats: Record<string, MemberReport> = {};
  const stems: Stem[] = [];
  let drums: DrumStem5 | null = null;
  const vocals: VocalStem5[] = [];

  for (const { m, part } of seats) {
    const prof = profs.get(m.id)!;
    if (part === 'drums') {
      const r = performSlices(c.drums, m, prof, { base, studio, bars: c.bars, shared, cohesion, pitched: false });
      drums = { id: m.id, slices: r.out, barDb: r.barDb }; stats[m.id] = r.report;
    } else if (part === 'sing' || part === 'harmony') {
      const ideal = part === 'harmony' ? c.vocals.backing : c.vocals.lead;
      if (!ideal.length) continue;
      const r = performHits(ideal, m, prof, { base, studio, bars: c.bars, shared, cohesion });
      vocals.push({ id: m.id, role: part === 'harmony' ? 'backing' : 'lead', voice: (part === 'harmony' ? c.vocals.backingVoice : c.vocals.leadVoice)!, hits: r.out, barDb: r.barDb }); stats[m.id] = r.report;
    } else {
      const kind = part as NoteKind;
      const { events, report } = perform(c.notes[kind] as unknown as PlanEvent[], m, { songSeed: song.seed, ctx, kind: kind as StemKind, bars: c.bars, stepDur: c.stepDur, swing: c.swing, cohesion, shared, prof });
      stats[m.id] = report;
      const k = STEM_ENTRY3[kind];
      stems.push({ id: m.id, kind, role: m.role, entry: k.entry, pan: k.pan, drive: round(kind === 'rhythm' ? st.drive : kind === 'lead' ? Math.max(0.3, st.drive) : kind === 'bass' ? st.drive * 0.3 : 0, 3), events });
    }
  }

  const sloppy = 1 - mean / 100;
  const vt = ctx.venue ? VENUE_TONE[ctx.venue] ?? DEFAULT_TONE : DEFAULT_TONE;
  const tone: Tone = studio
    ? { context: 'studio', venue: null, room: 0.06, mud: 0, harsh: 0, glue: 0.6 }
    : { context: 'live', venue: ctx.venue ?? null, room: round(vt.room, 3), mud: round(vt.mud + 3 * sloppy, 2), harsh: round(vt.harsh + 3 * sloppy, 2), glue: 0.2 };

  // what makes this song this song: tempo, key, structure, every ideal note, beat and vocal placement. Never the band.
  const compositionHash = sha256(JSON.stringify({
    drums: c.drumBank.ref, vocals: c.vocalBank.ref, bpm: c.bpm, root: c.root, bars: c.bars, sections: c.sections,
    notes: NOTE_KINDS.map((k) => [k, c.notes[k].map((e) => [e.s, e.n ?? 0, e.d ?? 0])]),
    drumSlices: c.drums.map((x) => [x.i, x.l, x.s, x.h ?? 0]),
    lead: c.vocals.lead.map((h) => [h.i, h.l, h.sh]), backing: c.vocals.backing.map((h) => [h.i, h.l, h.sh]),
  }));

  return {
    schema: 2, generator: GENERATOR_VERSION_5, engine: ENGINE_5, drumBank: c.drumBank.ref, vocalBank: c.vocalBank.ref,
    seed: song.seed, style: song.style, bpm: c.bpm, bankBpm: c.drumBank.bpm, rate: c.rate, beatsPerBar: 4,
    root: c.root, scale: c.scale, stepDur: round(c.stepDur, 6), swing: c.swing, bars: c.bars, endStep: c.endStep, ring: RING5, trimmedBars: c.trimmedBars,
    sections: c.sections, cohesion: round(cohesion, 3), vocalPlan: c.vocals.plan, context: { ...ctx }, tone,
    stems, drums, vocals, compositionHash, stats,
  };
}

/** Song length in seconds: every bar plus the ring-out of the final hit. */
export const planSeconds5 = (p: Pick<Plan5, 'bars' | 'bpm' | 'ring'>): number => (p.bars * 240) / p.bpm + p.ring;

interface PerfEnv { base: Array<string | number>; studio: boolean; bars: number; shared: number[]; cohesion: number }

/** Per-bar level and rates shared by the slice and hit models. */
function barModel(m: Member, prof: Profile, env: PerfEnv, pitched: boolean) {
  const rBar = stream(...env.base, m.id, 'v5bars'), rWob = stream(...env.base, m.id, 'v5wobble');
  const barRates = Array.from({ length: env.bars }, () => rates(clamp(prof.effective - prof.wobble * Math.abs(gauss(rWob)), 0, 1), env.studio));
  const dropped = new Set<number>();
  if (pitched) for (let b = 1; b < env.bars - 1; b++) if (rBar() < barRates[b].dropBar) dropped.add(b);
  const barDb = Array.from({ length: env.bars }, () => (env.studio ? 0 : round(gauss(rBar) * lerp(LOOP_PERF.liveDynDb[0], LOOP_PERF.liveDynDb[1], prof.effective), 2)));
  const report: MemberReport = { ideal: 0, played: 0, dropped: 0, wrong: 0, droppedBars: [...dropped], effectiveSkill: round(prof.effective * 100, 1), pressure: round(prof.pressure, 3), form: round(prof.form * 100, 1), traits: prof.traits };
  return { barRates, dropped, barDb, report };
}

/** The drummer: v4's per-beat model. A drummer never misses a beat, but loses the place and repeats one. */
function performSlices(ideal: Slice[], m: Member, prof: Profile, env: PerfEnv & { pitched: false }) {
  const { barRates, barDb, report } = barModel(m, prof, env, false);
  const rBeat = stream(...env.base, m.id, 'v5beats');
  const personal = walk(stream(...env.base, m.id, 'v5drift'), env.bars * 4, LOOP_PERF.drift * (1 - env.cohesion) * (1 - prof.effective));
  const out: Slice[] = [];
  let prevSrc = -1;
  for (const ideal1 of ideal) {
    const s: Slice = { ...ideal1 };
    const rt = barRates[Math.floor(s.i / 4)];
    report.ideal++;
    if (s.h === undefined && prevSrc >= 0 && rBeat() < rt.fumble * LOOP_PERF.flub) { s.p = prevSrc; s.x = 1; }
    const sh = env.shared[s.i * 4];
    const off = clamp(sh + personal[s.i] + gauss(rBeat) * rt.jitter * LOOP_PERF.jitter, -0.06, 0.06);
    s.off = round(off, 4);
    if (Math.abs(off - sh) > LOOP_PERF.slipSec) s.x = 1;
    if (s.x) report.wrong++;
    report.played++;
    prevSrc = s.p ?? s.s;
    out.push(s);
  }
  return { out, barDb, report };
}

/** A singer: v4's per-beat model on placed phrases and chops. Pitched, so tuning wanders, bars can drop out and hits can be missed. */
function performHits(ideal: VocalHit[], m: Member, prof: Profile, env: PerfEnv) {
  const { barRates, dropped, barDb, report } = barModel(m, prof, env, true);
  const rBeat = stream(...env.base, m.id, 'v5beats');
  const personal = walk(stream(...env.base, m.id, 'v5drift'), env.bars * 4, LOOP_PERF.drift * (1 - env.cohesion) * (1 - prof.effective));
  const tuneAmp = rates(prof.effective, env.studio).detune * LOOP_PERF.tune * (env.studio ? LOOP_PERF.studioTune : 1);
  const tune = walk(stream(...env.base, m.id, 'v5tune'), env.bars * 4, tuneAmp);
  const out: VocalHit[] = [];
  let prev: string | null = null;
  for (const ideal1 of ideal) {
    const h: VocalHit = { ...ideal1 };
    const beat = Math.floor(h.i), bar = Math.floor(beat / 4), rt = barRates[bar];
    report.ideal++;
    if (dropped.has(bar) || rBeat() < rt.fumble * LOOP_PERF.missBeat * (env.studio ? LOOP_PERF.studioMiss : 1)) { h.m = 1; report.dropped++; out.push(h); continue; }
    if (prev !== null && rBeat() < rt.fumble * LOOP_PERF.flub) { h.p = prev; h.x = 1; }   // sings the last phrase again
    const sh = env.shared[beat * 4];
    const off = clamp(sh + personal[beat] + gauss(rBeat) * rt.jitter * LOOP_PERF.jitter, -0.06, 0.06);
    h.off = round(off, 4);
    h.det = round(clamp(tune[beat] + gauss(rBeat) * rt.detune * LOOP_PERF.tuneJitter, -60, 60), 1);
    if (Math.abs(off - sh) > LOOP_PERF.slipSec || Math.abs(h.det) > LOOP_PERF.slipCents) h.x = 1;
    if (h.x) report.wrong++;
    report.played++;
    prev = h.p ?? h.l;
    out.push(h);
  }
  return { out, barDb, report };
}
