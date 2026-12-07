// rng.ts -- game randomness. Every random draw in the game comes from here, as
// stream(seed, week, purpose, id), so the same seed and the same actions always give the same game.
// The built-in random function is banned in game/src/state and game/src/sim (test/state.test.ts checks).

import { stream, type Rng } from '@music/gen/rng.mts';

export type { Rng };

/** A named random stream. A new purpose or id never shifts an existing stream. */
export function gameStream(seed: number, week: number, purpose: string, id: string | number = 0): Rng {
  return stream(seed, week, purpose, id);
}

/** Same thing, taking the seed and week from the state. */
export function streamFor(s: { seed: number; week: number }, purpose: string, id: string | number = 0): Rng {
  return gameStream(s.seed, s.week, purpose, id);
}

/** Whole number from lo to hi, both included. */
export function intIn(r: Rng, lo: number, hi: number): number {
  return lo + Math.floor(r() * (hi - lo + 1));
}
