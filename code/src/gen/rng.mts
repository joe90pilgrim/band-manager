// rng.mts -- deterministic helpers for the plan generator.
//
// Rule for everything in src/gen (enforced by a test): no Math.sin/cos/tan/log/exp/pow/
// sqrt/tanh/random. ECMAScript lets engines approximate those, so V8 (Chrome, Android)
// and JavaScriptCore (Safari, iPhone) could produce different bits. Integer ops, + - * /,
// Math.floor/round/min/max/abs/imul and Number.prototype.toFixed are exactly specified,
// so a plan built from them is the same on every device.

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a over the parts joined with '|'. Stable across engines. */
export function hash32(...parts: Array<string | number>): number {
  const s = parts.join('|');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** A named random stream. Adding a new stream never shifts an existing one. */
export const stream = (...parts: Array<string | number>): Rng => mulberry32(hash32(...parts));

/** Approximately standard normal (Irwin-Hall, 6 uniforms). Only + and *, so exact everywhere. */
export function gauss(r: Rng): number {
  let s = 0;
  for (let i = 0; i < 6; i++) s += r();
  return (s - 3) * 1.4142135623730951;
}

export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export const pick = <T,>(r: Rng, arr: readonly T[]): T => arr[Math.floor(r() * arr.length)];
export const round = (x: number, dp: number): number => +x.toFixed(dp) || 0;   // no -0: plans must survive a JSON round trip exactly

/** Smooth bounded random walk (used for tempo flex and personal drift). */
export function walk(r: Rng, n: number, amp: number): number[] {
  const out = new Array<number>(n);
  let x = 0;
  for (let i = 0; i < n; i++) { x = clamp(x + gauss(r) * amp * 0.18, -amp, amp); out[i] = x; }
  return out;
}
