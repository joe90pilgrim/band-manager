// generator4.mts -- generator v4 / engine "loop-v1". FROZEN once released.
//
// Song (arrangement) from compose4, then the PERFORMANCE: each member plays their loop part
// beat by beat with tonight's timing, tuning and missed beats. Reuses the frozen v2 skill,
// trait and gig-pressure model (perform.mts `profile` and `rates`) unchanged, so a member
// means the same thing in every generator. Then the TONE: how the room and the desk sound.

import { clamp, gauss, lerp, round, stream, walk } from '../rng.mjs';
import { perfSeedParts, profile, rates, type Profile } from '../perform.mjs';
import type { Band, Member, MemberReport, StyleId } from '../types.mjs';
import { compose4, PART_ROLES, RING4, type PartRole } from './compose4.mjs';
import { DEFAULT_LOOP_BANK } from './bankIndex4.mjs';
import type { LoopPlan, LoopStem, PerformanceContext4, Slice, Tone } from './types4.mjs';

export const GENERATOR_VERSION_4 = 4;
export const ENGINE_4 = 'loop-v1';

/** How the loop performance reads the shared skill model. Documented in the spec. */
export const LOOP_PERF = {
  jitter: 0.5,        // x rates().jitter: per-beat timing scatter
  drift: 0.02,        // personal drift (s) at zero cohesion and zero skill
  flex: [0.012, 0.002] as [number, number],   // shared band push/drag (s), low to high cohesion
  missBeat: 0.5,      // x rates().fumble: chance a beat is missed (bass, guitar)
  studioMiss: 0.25,   // studio misses are mostly punched in again
  flub: 0.4,          // x rates().fumble: drummer loses the place and repeats a beat
  tune: 0.4,          // x rates().detune: slow tuning wander (cents), bass and guitar
  tuneJitter: 0.15,   // x rates().detune: beat-to-beat pitch scatter
  studioTune: 0.5,    // studio tuning is checked between takes
  slipSec: 0.03,      // a beat this far off the band counts as an audible slip
  slipCents: 20,      // ...or this far out of tune
  liveDynDb: [2.5, 0.3] as [number, number],  // bar-to-bar level wobble live, low to high skill
};

/** The sound of each venue (live only). Sloppy bands add mud and harshness on top. */
export const VENUE_TONE: Record<string, { room: number; mud: number; harsh: number }> = {
  pub: { room: 0.22, mud: 3, harsh: 1 },
  rockClub: { room: 0.28, mud: 2, harsh: 2 },
  indieVenue: { room: 0.25, mud: 1.5, harsh: 1 },
  punkSquat: { room: 0.18, mud: 3.5, harsh: 4 },
  metalClub: { room: 0.3, mud: 2, harsh: 3 },
  metalFest: { room: 0.12, mud: 1, harsh: 2.5 },
  popArena: { room: 0.4, mud: 0.5, harsh: 0.5 },
};
const DEFAULT_TONE = { room: 0.25, mud: 2, harsh: 2 };

const PART_OF: Record<Member['role'], PartRole | null> = { drums: 'drums', bass: 'bass', guitar: 'guitar', keys: null, vocals: null };

export function generatePlan4(song: { seed: number; style: StyleId; loopBank?: string }, band: Band, ctx: PerformanceContext4 = { kind: 'studio', id: 'default' }): LoopPlan {
  const ref = song.loopBank ?? DEFAULT_LOOP_BANK;
  const c = compose4(song.seed, ref);
  if (song.style !== c.bank.genre) throw new Error(`Loop bank ${ref} only plays ${c.bank.genre}; song is ${song.style}`);
  const bpb = c.bank.beatsPerBar, total = c.bars * bpb, beatSec = 60 / c.bpm;
  const studio = ctx.kind === 'studio';
  const base = perfSeedParts(song.seed, ctx);

  // who plays which part: the first active member of each role (keys and vocals have no loops in this bank)
  const players: Array<[PartRole, Member]> = [];
  for (const role of PART_ROLES) {
    const m = band.members.find((x) => x.active !== false && PART_OF[x.role] === role);
    if (m && c.parts[role]) players.push([role, m]);
  }
  const profs = new Map<string, Profile>(players.map(([, m]) => [m.id, profile(m, song.seed, ctx)]));
  const eff = players.map(([, m]) => profs.get(m.id)!.effective);
  const mean = eff.reduce((a, b) => a + b, 0) / Math.max(1, eff.length);
  const min = eff.length ? Math.min(...eff) : 0;
  const cohesion = clamp(0.5 * mean + 0.3 * min + 0.2 * (band.chemistry ?? 0.5), 0, 1);
  const shared = walk(stream(...base, 'v4flex'), total, lerp(LOOP_PERF.flex[0], LOOP_PERF.flex[1], cohesion));

  const stems: LoopStem[] = [];
  const stats: Record<string, MemberReport> = {};
  for (const [role, m] of players) {
    const prof = profs.get(m.id)!;
    const rBar = stream(...base, m.id, 'v4bars'), rBeat = stream(...base, m.id, 'v4beats'), rWob = stream(...base, m.id, 'v4wobble');
    const personal = walk(stream(...base, m.id, 'v4drift'), total, LOOP_PERF.drift * (1 - cohesion) * (1 - prof.effective));
    const pitched = role !== 'drums';
    const tuneAmp = rates(prof.effective, studio).detune * LOOP_PERF.tune * (studio ? LOOP_PERF.studioTune : 1);
    const tune = pitched ? walk(stream(...base, m.id, 'v4tune'), total, tuneAmp) : null;
    const barRates = Array.from({ length: c.bars }, () => rates(clamp(prof.effective - prof.wobble * Math.abs(gauss(rWob)), 0, 1), studio));
    const dropped = new Set<number>();
    if (pitched) for (let b = 1; b < c.bars - 1; b++) if (rBar() < barRates[b].dropBar) dropped.add(b);
    const barDb = Array.from({ length: c.bars }, () => (studio ? 0 : round(gauss(rBar) * lerp(LOOP_PERF.liveDynDb[0], LOOP_PERF.liveDynDb[1], prof.effective), 2)));

    const report: MemberReport = { ideal: 0, played: 0, dropped: 0, wrong: 0, droppedBars: [...dropped], effectiveSkill: round(prof.effective * 100, 1), pressure: round(prof.pressure, 3), form: round(prof.form * 100, 1), traits: prof.traits };
    const slices: Slice[] = [];
    let prevSrc = -1;
    for (const ideal of c.parts[role]!) {
      const s: Slice = { ...ideal };
      const bar = Math.floor(s.i / bpb), rt = barRates[bar];
      report.ideal++;
      const ending = s.h !== undefined;
      if (!ending && (dropped.has(bar) || (pitched && rBeat() < rt.fumble * LOOP_PERF.missBeat * (studio ? LOOP_PERF.studioMiss : 1)))) {
        s.m = 1; report.dropped++; slices.push(s); prevSrc = -1; continue;
      }
      if (!ending && !pitched && prevSrc >= 0 && rBeat() < rt.fumble * LOOP_PERF.flub) { s.p = prevSrc; s.x = 1; }   // drummer loses the place and repeats a beat
      const off = clamp(shared[s.i] + personal[s.i] + gauss(rBeat) * rt.jitter * LOOP_PERF.jitter, -0.06, 0.06);
      s.off = round(off, 4);
      if (tune) s.det = round(clamp(tune[s.i] + gauss(rBeat) * rt.detune * LOOP_PERF.tuneJitter, -60, 60), 1);
      if (Math.abs(off - shared[s.i]) > LOOP_PERF.slipSec || Math.abs(s.det ?? 0) > LOOP_PERF.slipCents) s.x = 1;
      if (s.x) report.wrong++;
      report.played++;
      prevSrc = s.p ?? s.s;
      slices.push(s);
    }
    stems.push({ id: m.id, role, slices, barDb });
    stats[m.id] = report;
  }

  const sloppy = 1 - mean;
  const vt = ctx.venue ? VENUE_TONE[ctx.venue] ?? DEFAULT_TONE : DEFAULT_TONE;
  const tone: Tone = studio
    ? { context: 'studio', venue: null, room: 0.06, mud: 0, harsh: 0, glue: 0.6 }
    : { context: 'live', venue: ctx.venue ?? null, room: round(vt.room, 3), mud: round(vt.mud + 3 * sloppy, 2), harsh: round(vt.harsh + 3 * sloppy, 2), glue: 0.2 };

  return {
    schema: 4, generator: GENERATOR_VERSION_4, engine: ENGINE_4, loopBank: c.bank.ref, seed: song.seed, style: song.style,
    bankBpm: c.bank.bpm, rate: c.rate, bpm: c.bpm, beatsPerBar: bpb, bars: c.bars, ring: RING4,
    sections: c.sections, arrangement: c.arrangement, context: { ...ctx }, tone, stems, stats,
  };
}

/** Song length in seconds: every bar plus the ring-out of the final hit. */
export const planSeconds4 = (p: Pick<LoopPlan, 'bars' | 'bpm' | 'beatsPerBar' | 'ring'>): number => (p.bars * p.beatsPerBar * 60) / p.bpm + p.ring;
