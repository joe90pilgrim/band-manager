// generator3.mts -- generator v3 entry point. FROZEN once released (see SPEC section 8).
// Reuses the v2 performance layer and trait registry unchanged (they are frozen too).

import { clamp, round, stream, walk } from '../rng.mjs';
import { perform, profile, perfSeedParts, type Profile } from '../perform.mjs';
import type { Band, PerformanceContext, Plan, PlanEvent, Stem, StyleId } from '../types.mjs';
import { compose3, idealPart3, stemKind3 } from './compose3.mjs';
import { RING_SECONDS, STEM_ENTRY3, STEPS, STYLES3 } from './styles3.mjs';

export const GENERATOR_VERSION_3 = 3;

export function generatePlan3(song: { seed: number; style: StyleId }, band: Band, ctx: PerformanceContext = { kind: 'studio', id: 'default' }): Plan {
  const c = compose3(song.seed, song.style);
  const st = STYLES3[song.style];
  const members = band.members.filter((m) => m.active !== false);
  const total = c.bars * STEPS;
  const profs = new Map<string, Profile>(members.map((m) => [m.id, profile(m, song.seed, ctx)]));
  const eff = members.map((m) => profs.get(m.id)!.effective * 100);
  const mean = eff.reduce((a, b) => a + b, 0) / Math.max(1, eff.length);
  const min = eff.length ? Math.min(...eff) : 0;
  const cohesion = clamp((0.5 * mean + 0.3 * min) / 100 + 0.2 * (band.chemistry ?? 0.5), 0, 1);
  const shared = walk(stream(...perfSeedParts(song.seed, ctx), 'flex'), total, 0.004);
  const count: Record<string, number> = {};
  const stems: Stem[] = [];
  const stats: Plan['stats'] = {};
  for (const m of members) {
    const idx = (count[m.role] = (count[m.role] ?? 0) + 1) - 1;
    const kind = stemKind3(m.role, idx);
    const ideal = idealPart3(kind, c, m) as unknown as PlanEvent[];
    const { events, report } = perform(ideal, m, { songSeed: song.seed, ctx, kind, bars: c.bars, stepDur: c.stepDur, swing: st.swing, cohesion, shared, prof: profs.get(m.id)! });
    // indie singers sit a touch behind the beat (style feel, not a mistake)
    if ((kind === 'vocals' || kind === 'backing') && st.voice.behind) for (const e of events) e.off = round((e.off ?? 0) + st.voice.behind, 5);
    stats[m.id] = report;
    const k = STEM_ENTRY3[kind];
    stems.push({ id: m.id, kind, role: m.role, entry: k.entry, pan: k.pan, drive: round(kind === 'rhythm' ? st.drive : kind === 'lead' ? Math.max(0.3, st.drive) : kind === 'bass' ? st.drive * 0.3 : 0, 3), events });
  }
  return {
    schema: 2, generator: GENERATOR_VERSION_3, seed: song.seed, style: song.style, bpm: c.bpm, root: c.root, scale: st.mode,
    stepDur: c.stepDur, swing: st.swing, bars: c.bars, endStep: c.endStep, sections: c.sections, cohesion: round(cohesion, 3),
    context: { ...ctx }, stems, stats,
  };
}
export const planSeconds3 = (p: Pick<Plan, 'bars' | 'stepDur'>): number => p.bars * STEPS * p.stepDur + RING_SECONDS;
