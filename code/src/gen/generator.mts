// generator.mts -- generator v2 entry point. FROZEN once released: any change to the
// output of generatePlan() for an existing input needs a new generator version
// (copy this folder to v3, bump GENERATOR_VERSION). The golden test enforces this.

import { clamp, round, stream, walk } from './rng.mjs';
import { compose, idealPart, stemKind } from './compose.mjs';
import { perform, profile, perfSeedParts, type Profile } from './perform.mjs';
import { STEPS_PER_BAR, STEM_KINDS, STYLES } from './styles.mjs';
import type { Band, PerformanceContext, Plan, Stem, StyleId } from './types.mjs';

export const GENERATOR_VERSION = 2;
export const PLAN_SCHEMA = 2;

export interface SongInput { seed: number; style: StyleId }

const DEFAULT_CTX: PerformanceContext = { kind: 'studio', id: 'default' };

export function generatePlan(song: SongInput, band: Band, ctx: PerformanceContext = DEFAULT_CTX): Plan {
  const c = compose(song.seed, song.style);
  const st = STYLES[song.style];
  const members = band.members.filter((m) => m.active !== false);
  const total = c.bars * STEPS_PER_BAR;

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
    const kind = stemKind(m.role, idx);
    const ideal = idealPart(kind, c, m);
    const { events, report } = perform(ideal, m, {
      songSeed: song.seed, ctx, kind, bars: c.bars, stepDur: c.stepDur, swing: st.swing, cohesion, shared, prof: profs.get(m.id)!,
    });
    stats[m.id] = report;
    const k = STEM_KINDS[kind];
    const fl = (m.flair ?? 50) / 100;
    stems.push({
      id: m.id, kind, role: m.role, entry: k.entry, pan: k.pan,
      drive: round(kind === 'rhythm' ? clamp(st.dist + fl * 0.1, 0, 1) : kind === 'bass' ? st.dist * 0.35 : kind === 'lead' ? st.dist * 0.6 : 0, 3),
      events,
    });
  }

  return {
    schema: PLAN_SCHEMA, generator: GENERATOR_VERSION, seed: song.seed, style: song.style,
    bpm: c.bpm, root: c.root, scale: st.scale, stepDur: c.stepDur, swing: st.swing,
    bars: c.bars, endStep: c.endStep, sections: c.sections, cohesion: round(cohesion, 3),
    context: { ...ctx }, stems, stats,
  };
}

/** Song length in seconds, including a 2 s ring-out on the final chord. */
export const planSeconds = (p: Pick<Plan, 'bars' | 'stepDur'>): number => p.bars * STEPS_PER_BAR * p.stepDur + 2;
