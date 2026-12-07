// perform.mts -- PERFORMANCE: how well each member plays the composition tonight.
//
// Inputs: member skill and traits, context (live or studio), gig demand.
// Randomness comes from streams keyed by (song seed, context kind, context id, member id),
// so the same gig replays identically and a different gig differs.

import { clamp, gauss, lerp, round, stream, walk, type Rng } from './rng.mjs';
import { combineTraits } from './traits.mjs';
import { STEPS_PER_BAR } from './styles.mjs';
import type { Member, MemberReport, PerformanceContext, PlanEvent, StemKind } from './types.mjs';

/** Tuning constants for the gig pressure model. Documented in the spec. */
export const PRESSURE = {
  meanDrop: 0.35,     // skill lost per unit of pressure, every night
  spread: 0.6,        // night-to-night spread per unit of pressure
  upside: 0.3,        // good nights are this fraction of the size of bad nights
  wobble: 0.5,        // extra bar-to-bar dips per unit of pressure
  studioTakes: 3,     // studio keeps the best of N takes
  bandShare: 0.6,     // how much of tonight's form is shared by the whole band
  ownShare: 0.8,      // how much is personal
  studioErrors: 0.5,  // studio error rates are scaled by this
  studioJitter: 0.7,  // studio timing slop is scaled by this
};

export interface Profile {
  ability: number;    // 0-1 after traits
  pressure: number;   // 0-1
  form: number;       // 0-1 skill units, signed
  effective: number;  // 0-1
  wobble: number;
  traits: string[];
}

export function perfSeedParts(songSeed: number, ctx: PerformanceContext): Array<string | number> {
  return [songSeed, ctx.kind, ctx.id];
}

/** Effective skill for this member at this performance. Pure; no events. */
export function profile(m: Member, songSeed: number, ctx: PerformanceContext): Profile {
  const t = combineTraits(m.traits, ctx.kind);
  const ability = clamp(m.skill + t.skillDelta, 0, 100) / 100;
  const demand = ctx.kind === 'live' ? clamp(ctx.demand ?? 0, 0, 1) : 0;
  const pressure = Math.max(0, demand - ability) * t.pressureMult;
  const spread = (t.baseSpread + PRESSURE.spread * pressure) * t.spreadMult;
  // Tonight's form: part shared by the whole band (a good or bad night for everyone),
  // part personal. Weights keep the overall spread at 1 (0.6^2 + 0.8^2 = 1).
  const rb = stream(...perfSeedParts(songSeed, ctx), 'bandForm');
  const rf = stream(...perfSeedParts(songSeed, ctx), m.id, 'form');
  const takes = ctx.kind === 'studio' ? PRESSURE.studioTakes : 1;   // studio keeps each member's best take
  let z = -Infinity;
  for (let k = 0; k < takes; k++) z = Math.max(z, PRESSURE.bandShare * gauss(rb) + PRESSURE.ownShare * gauss(rf));
  const form = z < 0 ? z * spread : z * spread * PRESSURE.upside * t.upsideMult;
  const effective = clamp(ability - PRESSURE.meanDrop * pressure + form, 0, 1);
  const wobble = PRESSURE.wobble * pressure * t.spreadMult;
  return { ability, pressure, form, effective, wobble, traits: t.applied };
}

/** Error rates for a given skill (0-1). Only + - * so results are identical on every engine. */
export function rates(sk: number, studio: boolean) {
  const q = 1 - sk;
  const e = studio ? PRESSURE.studioErrors : 1;
  return {
    jitter: lerp(0.028, 0.002, sk) * (studio ? PRESSURE.studioJitter : 1),
    wrong: 0.12 * q * (0.4 + 0.6 * q) * e,
    fumble: 0.1 * q * e,
    dropBar: 0.14 * Math.max(0, 1 - 1.6 * sk) * e,
    velVar: lerp(0.22, 0.05, sk),
    detune: lerp(45, 3, sk),
  };
}

export interface PerformInput {
  songSeed: number;
  ctx: PerformanceContext;
  kind: StemKind;
  bars: number;
  stepDur: number;
  swing: number;
  cohesion: number;
  shared: number[];
  prof: Profile;
}

export function perform(ideal: PlanEvent[], m: Member, c: PerformInput): { events: PlanEvent[]; report: MemberReport } {
  const base = perfSeedParts(c.songSeed, c.ctx);
  const rEv: Rng = stream(...base, m.id, 'events');
  const rBar = stream(...base, m.id, 'bars');
  const rWob = stream(...base, m.id, 'wobble');
  const studio = c.ctx.kind === 'studio';
  const total = c.bars * STEPS_PER_BAR;
  const personal = walk(stream(...base, m.id, 'drift'), total, lerp(0.022, 0, c.cohesion));

  // per-bar skill: tonight's level, minus pressure dips in some bars
  const barSkill = Array.from({ length: c.bars }, () => clamp(c.prof.effective - c.prof.wobble * Math.abs(gauss(rWob)), 0, 1));
  const barRates = barSkill.map((s) => rates(s, studio));
  const droppedBars = new Set<number>();
  if (c.kind !== 'drums') for (let b = 1; b < c.bars - 1; b++) if (rBar() < barRates[b].dropBar) droppedBars.add(b);

  const events: PlanEvent[] = [];
  const report: MemberReport = {
    ideal: ideal.length, played: 0, dropped: 0, wrong: 0, droppedBars: [...droppedBars],
    effectiveSkill: round(c.prof.effective * 100, 1), pressure: round(c.prof.pressure, 3), form: round(c.prof.form * 100, 1), traits: c.prof.traits,
  };
  const pitched = c.kind !== 'drums';
  for (const e of ideal) {
    const bar = Math.floor(e.s / STEPS_PER_BAR);
    const rt = barRates[Math.min(bar, c.bars - 1)];
    if (droppedBars.has(bar)) { report.dropped++; continue; }
    if (rEv() < rt.fumble) { report.dropped++; continue; }
    const o: PlanEvent = { ...e };
    const swing = e.s % 2 === 1 ? c.swing * c.stepDur : 0;
    o.off = round(c.shared[e.s] + personal[e.s] + gauss(rEv) * rt.jitter + swing, 5);
    o.v = round(clamp(e.v * (1 + gauss(rEv) * rt.velVar), 0.15, 1), 3);
    if (pitched && o.n !== undefined && rEv() < rt.wrong) {
      const sh = rEv() < 0.5 ? -1 : 1;
      o.n = Array.isArray(o.n) ? o.n.map((x) => x + sh) : o.n + sh;
      o.wrong = true; report.wrong++;
    }
    if (c.kind === 'vocals' || c.kind === 'backing') o.det = round(gauss(rEv) * rt.detune, 1);
    events.push(o); report.played++;
  }
  return { events, report };
}
