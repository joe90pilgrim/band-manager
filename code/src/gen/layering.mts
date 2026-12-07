// layering.mts -- shared by generator and renderer: intensity -> per-stem gain.
// Works for v1 plans (no sections) and v2 plans.

import { smoothstep } from './rng.mjs';
import { LAYER_WIDTH, STEPS_PER_BAR } from './styles.mjs';
import type { Plan, PlanEvent, Stem } from './types.mjs';

export type IntensityMode = { mode: 'section' } | { mode: 'manual'; value: number };

type AnyPlan = { stems: Array<Pick<Stem, 'id' | 'entry' | 'gain'> & { events: PlanEvent[] }>; bars: number; sections?: Plan['sections'] };

/** Fade amount per stem (0 to 1; v1 plans also multiply by their stored gain). */
export function layerGains(plan: AnyPlan, intensity: number, width = LAYER_WIDTH): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of plan.stems) out[s.id] = +((s.gain ?? 1) * smoothstep(s.entry, s.entry + width, intensity)).toFixed(4);
  return out;
}

/** Intensity at a given bar under a mode. v1 plans have no sections, so they use 1. */
export function intensityAtBar(plan: AnyPlan, bar: number, m: IntensityMode): number {
  if (m.mode === 'manual') return m.value;
  const sec = plan.sections?.find((s) => bar >= s.start && bar < s.start + s.bars);
  return sec ? sec.intensity : 1;
}

/** Events grouped by step, for the scheduler. */
export function indexByStep<S extends { events: PlanEvent[] }>(plan: { bars: number; stems: S[] }): Array<Array<[S, PlanEvent]>> {
  const total = plan.bars * STEPS_PER_BAR;
  const by: Array<Array<[S, PlanEvent]>> = Array.from({ length: total }, () => []);
  for (const s of plan.stems) for (const e of s.events) by[e.s]?.push([s, e]);
  return by;
}
