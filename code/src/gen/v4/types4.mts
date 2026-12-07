// types4.mts -- data contracts for generator v4 / engine "loop-v1" (round 4: real loops).
//
// A v4 song is an ARRANGEMENT of loops from a versioned bank: which loop each stem plays,
// beat by beat, at what tempo. A performance adds, per beat: timing offset, detune, mutes.
// The renderer turns that into Web Audio; the plan itself holds no audio.

import type { MemberReport, PerformanceContext, StyleId } from '../types.mjs';

export type LoopRole = 'drums' | 'bass' | 'guitar' | 'keys' | 'vocal' | 'full';
export type LoopSectionTag = 'intro' | 'verse' | 'chorus' | 'turnaround' | 'outro';
export type SectionType4 = 'intro' | 'verse' | 'chorus' | 'turnaround' | 'final';

export interface LoopBankIndex {
  ref: string;
  genre: StyleId;
  bpm: number;
  beatsPerBar: number;
  loops: Array<{ id: string; role: LoopRole; sections: LoopSectionTag[]; bars: number }>;
}

/** v4 contexts can name the venue (it shapes the live sound, never the playing). */
export interface PerformanceContext4 extends PerformanceContext { venue?: string }

/** One beat of one stem. */
export interface Slice {
  /** song beat index (bar * beatsPerBar + beat) */
  i: number;
  /** loop id */
  l: string;
  /** beat inside the loop to play */
  s: number;
  /** 1: keep playing past the beat and fade over `hold` seconds (the ending) */
  h?: number;
  // ---- performance layer ----
  /** timing offset, seconds */
  off?: number;
  /** beat actually played, when it isn't `s` (a drummer who lost the place) */
  p?: number;
  /** detune, cents (bass and guitar) */
  det?: number;
  /** muted: a missed beat or a dropped bar */
  m?: 1;
  /** an audible slip (late/early or out of tune) on a beat that was played */
  x?: 1;
}

export interface LoopStem {
  /** member id */
  id: string;
  role: LoopRole;
  slices: Slice[];
  /** per-bar level change in dB from the performance (sloppy dynamics live) */
  barDb: number[];
}

export interface Section4 { type: SectionType4; start: number; bars: number; /** section level, dB */ db: number }

export interface Tone {
  context: 'studio' | 'live';
  venue: string | null;
  /** reverb send 0-1 */
  room: number;
  /** low-mid build-up in dB at 250 Hz (boomy small rooms, sloppy mixing) */
  mud: number;
  /** upper-mid harshness in dB at 3 kHz (cheap PA, bashing) */
  harsh: number;
  /** bus compression amount 0-1 (studio polish) */
  glue: number;
}

export interface Arrangement {
  template: string;
  drums: string | null;
  bass: string | null;
  verseGuitar: string | null;
  chorusGuitar: string | null;
  intro: string;
  verse: string;
  turnaround: string;
  fills: number;
}

export interface LoopPlan {
  schema: 4;
  generator: 4;
  engine: 'loop-v1';
  loopBank: string;
  seed: number;
  style: StyleId;
  /** tempo the bank was built at */
  bankBpm: number;
  /** playback rate applied to every stem (tempo and pitch move together, so the band stays in tune) */
  rate: number;
  bpm: number;
  beatsPerBar: number;
  bars: number;
  /** seconds the last hit rings after the final bar starts */
  ring: number;
  sections: Section4[];
  arrangement: Arrangement;
  context: PerformanceContext4;
  tone: Tone;
  stems: LoopStem[];
  stats: Record<string, MemberReport>;
}
