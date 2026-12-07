// traits.mts -- member traits as data. Add a trait by adding an entry; no code branches.
//
// Every trait is a set of modifiers on the performance layer only. Traits never change
// the composition (the notes the song is made of).

import type { ContextKind } from './types.mjs';

export interface TraitDef {
  label: string;
  /** added to skill (0-100 scale) in the given context only */
  skillDelta?: Partial<Record<ContextKind, number>>;
  /** multiplies the gig-pressure gap (below 1 = copes better with big gigs) */
  pressureMult?: number;
  /** multiplies night-to-night and bar-to-bar variation */
  spreadMult?: number;
  /** variation present even with no pressure (0-1 skill scale) */
  baseSpread?: number;
  /** multiplies the size of good nights (the upside of the spread) */
  upsideMult?: number;
}

export const TRAITS: Record<string, TraitDef> = {
  reliable:       { label: 'Reliable',               pressureMult: 0.5, spreadMult: 0.5 },
  unpredictable:  { label: 'Unpredictable',          baseSpread: 0.12, spreadMult: 1.6, upsideMult: 2.5 },
  betterLive:     { label: 'Better live',            skillDelta: { live: 12 } },
  betterStudio:   { label: 'Better recording artist', skillDelta: { studio: 12 } },
};

export interface TraitTotals {
  skillDelta: number;
  pressureMult: number;
  spreadMult: number;
  baseSpread: number;
  upsideMult: number;
  applied: string[];
}

/** Combine a member's traits for a context. Deltas add; multipliers multiply. Unknown ids are ignored. */
export function combineTraits(ids: readonly string[] | undefined, ctx: ContextKind): TraitTotals {
  const t: TraitTotals = { skillDelta: 0, pressureMult: 1, spreadMult: 1, baseSpread: 0, upsideMult: 1, applied: [] };
  for (const id of ids ?? []) {
    const d = TRAITS[id];
    if (!d) continue;
    t.applied.push(id);
    t.skillDelta += d.skillDelta?.[ctx] ?? 0;
    t.pressureMult *= d.pressureMult ?? 1;
    t.spreadMult *= d.spreadMult ?? 1;
    t.baseSpread += d.baseSpread ?? 0;
    t.upsideMult *= d.upsideMult ?? 1;
  }
  return t;
}
