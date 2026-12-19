// types5.mts -- data contracts for generator v5 / engine "hybrid-v1" (round 4 hybrid).
//
// A v5 song is the round 3 band (bass, guitars and keys played from notes, exactly as v3 plays
// them) over REAL drums and REAL vocals taken from versioned banks. The plan holds no audio:
// the notes are v3 events, the drums are per-beat slices of a drum bank (as v4), and the vocals
// are placed phrases and chops from a vocal bank, pre-shifted into the song's key.

import type { MemberReport, Plan, StyleId } from '../types.mjs';
import type { PerformanceContext4, Slice, Tone } from '../v4/types4.mjs';

export type VocalRole5 = 'lead' | 'backing';

/** One placed vocal item. `i` is the song beat it starts on (can be a half beat). */
export interface VocalHit {
  i: number;
  /** vocal bank item id */
  l: string;
  /** semitone version of the item to play (the bank holds -3 to +3) */
  sh: number;
  /** playback rate for items locked to a tempo (song bpm / voice bpm); absent = 1 */
  r?: number;
  /** longest the hit may sound, in beats (chops are cut short, loops are cut at the end of their section) */
  len?: number;
  /** 1: the item loops until `len` runs out */
  lp?: 1;
  // ---- performance layer ----
  /** timing offset, seconds */
  off?: number;
  /** detune, cents */
  det?: number;
  /** the singer lost the place: this item was sung instead of `l` */
  p?: string;
  /** missed: not sung */
  m?: 1;
  /** an audible slip (late or early, or out of tune) on a hit that was sung */
  x?: 1;
}

export interface VocalStem5 {
  /** member id */
  id: string;
  role: VocalRole5;
  voice: string;
  hits: VocalHit[];
  barDb: number[];
}

export interface DrumStem5 {
  /** member id */
  id: string;
  /** `l` is a drum part id (groove-1, fill-2, ...), `s` the beat inside that part */
  slices: Slice[];
  barDb: number[];
}

/** How the vocal bank was matched to this song, for tests and the listening page. */
export interface VocalPlan5 {
  /** the song's key as a major-equivalent pitch class 0-11 (C = 0) */
  key: number;
  lead: { voice: string; shift: number; inKey: boolean } | null;
  backing: { voice: string; shift: number; inKey: boolean } | null;
}

/**
 * A v5 plan is a v3 Plan (so the sample engine can play `stems` as it is) plus the real drums and vocals.
 * schema stays 2 so the sample engine keeps its v2/v3 mixing behaviour.
 */
export interface Plan5 extends Omit<Plan, 'generator'> {
  generator: 5;
  engine: 'hybrid-v1';
  drumBank: string;
  vocalBank: string;
  /** tempo the drum loop was recorded at */
  bankBpm: number;
  /** drum playback rate: song bpm / bankBpm, always within +-10% */
  rate: number;
  beatsPerBar: 4;
  /** seconds the final hit rings after the final bar starts */
  ring: number;
  /** bars cut from the v3 structure to keep the song within 60 s at this tempo */
  trimmedBars: number;
  vocalPlan: VocalPlan5;
  tone: Tone;
  context: PerformanceContext4;
  drums: DrumStem5 | null;
  vocals: VocalStem5[];
  /** hash of the composition (tempo, key, structure, every ideal note, beat and vocal placement); never depends on the band */
  compositionHash: string;
  stats: Record<string, MemberReport>;
  stems: Plan['stems'];
  style: StyleId;
}
