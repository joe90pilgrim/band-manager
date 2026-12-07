// Type declarations for the frozen round 1 generator (v1). The .mjs next to this is never edited.
export declare const PLAN_VERSION: 1;
export declare function composePlan(band: unknown, opts?: { seed?: number; bars?: number }): {
  version: 1; seed: number; style: string; bars: number; bpm: number; stepDur: number; stems: any[]; stats: Record<string, unknown>;
};
