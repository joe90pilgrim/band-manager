// difficulty.ts -- the one place difficulty touches the numbers (ticket g13).
//
// tuningFor(base, difficulty) returns an adjusted copy of tuning.json built from the multipliers in
// tuning.difficulty.<level>. Nothing else in the sim checks the difficulty. Normal is every multiplier at 1,
// and a multiplier of 1 leaves the number alone, so Normal plays exactly as it always did.
//
// Pure: no clock, no randomness.

import type { Difficulty, GameState } from '../state/types';

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

export interface DifficultyMultipliers {
  startingCash: number;
  wages: number;
  overheadsPerWeek: number;
  gigPay: number;
  salesUnits: number;
}

/** The parts of tuning.json that difficulty adjusts. */
export interface Tunable {
  difficulty: Record<Difficulty, DifficultyMultipliers>;
  week: { overheadsPerWeek: number };
  wages: { bySkill: { upToSkill: number; weekly: number }[] };
  chart: { unitsPerHypePoint: number };
  venues: { baseFee: number }[];
}

/** A game with no difficulty (an old save) is a Normal game. */
export const difficultyOf = (s: { difficulty?: Difficulty }): Difficulty => s.difficulty ?? 'normal';

const scale = (n: number, m: number): number => (m === 1 ? n : Math.round(n * m));

/** An adjusted copy of the tuning. The input is never changed. */
export function tuningFor<T extends Tunable>(base: T, difficulty: Difficulty): T {
  const m = base.difficulty[difficulty];
  return {
    ...base,
    week: { ...base.week, overheadsPerWeek: scale(base.week.overheadsPerWeek, m.overheadsPerWeek) },
    wages: { ...base.wages, bySkill: base.wages.bySkill.map((w) => ({ ...w, weekly: scale(w.weekly, m.wages) })) },
    chart: { ...base.chart, unitsPerHypePoint: scale(base.chart.unitsPerHypePoint, m.salesUnits) },
    venues: base.venues.map((v) => ({ ...v, baseFee: scale(v.baseFee, m.gigPay) })),
  };
}

/** The cash a new game starts with, after difficulty. */
export const startingCashFor = (base: Tunable, difficulty: Difficulty, cash: number): number =>
  scale(cash, base.difficulty[difficulty].startingCash);

/** Convenience for callers that hold a game state. */
export const tuningForState = <T extends Tunable>(base: T, s: Pick<GameState, 'difficulty'>): T => tuningFor(base, difficultyOf(s));
