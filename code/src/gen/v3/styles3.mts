// styles3.mts -- generator v3 style data: genre idioms, not just tempos.
// Part of generator v3: once v3 is released, editing this file means a new generator version.

import type { SectionType, StemKind, StyleId } from '../types.mjs';

export const STEPS = 16;

/** Parent scales (chord qualities come from these). */
export const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
} as const;
export type ModeId = keyof typeof MODES;

/** 16-step drum lanes. k kick, s snare, h closed hat, o open hat, r ride, c crash, t floor tom. */
export interface Groove { k: string; s: string; h?: string; o?: string; r?: string; c?: string; t?: string }

/**
 * Riff tokens (16 steps): P open power chord, M palm-muted power chord, m palm-muted low root chug,
 * N next note of the style's riff lick, C full open chord (clean styles), x muted strum "chk",
 * A arpeggio note (next chord tone), '-' let the previous token ring, '.' rest.
 * Bass tokens: R root, O octave, F fifth, W walking passing note, A approach to the next bar's root.
 */
export interface StyleDef3 {
  bpm: [number, number];
  roots: number[];            // key root MIDI (guitar register: 38-45)
  mode: ModeId;
  /** scale for vocals and lead (semitones from root) */
  melodyScale: number[];
  progs: Record<'verse' | 'chorus' | 'turn', number[][]>;
  grooves: Record<'intro' | 'verse' | 'chorus' | 'turn', Groove>;
  riffs: Record<'verse' | 'chorus' | 'turn', string>;
  lick: number[];             // scale degrees for 'N' tokens, cycled
  bass: Record<'verse' | 'chorus' | 'turn', string>;
  bassOctave: number;         // semitones below chord root
  keys: { mode: 'piano' | 'pad' | 'organ' | 'stabs' | 'arp'; octave: number; add: number[] };
  turn: 'solo' | 'bridge';
  swing: number;
  /** vocal personality */
  voice: { lo: number; hi: number; held: number; sync: number; glide: number; restBars: number; behind: number; sylls: number[] };
  /** rhythm guitar drive (renderer tone hint, 0-1) */
  drive: number;
}

const E8 = 'x.x.x.x.x.x.x.x.', Q = 'x...x...x...x...', S16 = 'xxxxxxxxxxxxxxxx', NONE = '................';

export const STYLES3: Record<StyleId, StyleDef3> = {
  punk: {
    bpm: [172, 196], roots: [40, 45, 43], mode: 'major', melodyScale: [0, 2, 4, 7, 9],
    progs: { verse: [[0, 5, 7, 5], [0, 7, 5, 5]], chorus: [[5, 7, 0, 0], [0, 5, 7, 7]], turn: [[9, 5, 0, 7]] },
    grooves: {
      intro: { k: 'x.....x.x.......', s: NONE, c: Q },
      verse: { k: 'x.....x.x.......', s: '....x.......x...', h: E8 },                 // d-beat
      chorus: { k: Q, s: '..x...x...x...x.', c: Q },                                    // two-beat "polka" with crashes
      turn: { k: 'x.......x.......', s: '....x.......x...', r: E8 },
    },
    riffs: { verse: 'M.M.M.M.M.M.M.M.', chorus: 'P.P.P.P.P.P.P.P.', turn: 'P.P.P.P.P.P.P.P.' },
    lick: [4, 3, 2, 0], bass: { verse: 'R.R.R.R.R.R.R.R.', chorus: 'R.R.R.R.R.R.R.R.', turn: 'R.R.R.R.R.R.R.A.' }, bassOctave: 12,
    keys: { mode: 'stabs', octave: 12, add: [] }, turn: 'solo', swing: 0,
    voice: { lo: 9, hi: 21, held: 0.15, sync: 0.15, glide: 0.1, restBars: 1, behind: 0, sylls: [0, 3, 1] },
    drive: 0.75,
  },
  rock: {
    bpm: [120, 144], roots: [40, 45, 43], mode: 'mixolydian', melodyScale: [0, 2, 4, 7, 9, 10],
    progs: { verse: [[0, 10, 5, 0], [0, 0, 10, 5]], chorus: [[5, 0, 10, 7], [0, 10, 5, 5]], turn: [[9, 5, 10, 7]] },
    grooves: {
      intro: { k: 'x.......x.x.....', s: '....x.......x...', h: E8 },
      verse: { k: 'x.......x.x.....', s: '....x.......x...', h: E8 },
      chorus: { k: 'x.x.....x.x...x.', s: '....x.......x...', r: E8, c: 'x...............' },
      turn: { k: 'x.x.....x.x...x.', s: '....x.......x...', c: Q },
    },
    riffs: { verse: 'P-..NNN.P-..NN..', chorus: 'P-P-P-P-P-P-P-P-', turn: 'P.P.P.P.P.P.P.P.' },
    lick: [3, 4, 2, 0, 5], bass: { verse: 'R...R.R.R.....A.', chorus: 'R.R.R.R.R.R.R.R.', turn: 'R.R.R.R.R.R.R.A.' }, bassOctave: 12,
    keys: { mode: 'organ', octave: 12, add: [] }, turn: 'solo', swing: 0.03,
    voice: { lo: 7, hi: 19, held: 0.3, sync: 0.35, glide: 0.25, restBars: 2, behind: 0.004, sylls: [0, 3, 2, 1] },
    drive: 0.55,
  },
  metal: {
    bpm: [150, 178], roots: [40, 38], mode: 'phrygian', melodyScale: [0, 1, 3, 5, 7, 8, 10],
    progs: { verse: [[0, 0, 1, 0], [0, 0, 8, 6]], chorus: [[0, 8, 3, 1], [8, 10, 0, 0]], turn: [[0, 1, 0, 6]] },
    grooves: {
      intro: { k: 'x.xx..x.x.xx..x.', s: NONE, c: Q },
      verse: { k: 'x.xxx.xxx.xxx.xx', s: '....x.......x...', h: Q },                     // gallop kicks locked to the riff
      chorus: { k: S16, s: '........x.......', c: Q },                                    // double kick, half-time snare
      turn: { k: 'x..x..x...x..x..', s: '........x.......', c: 'x.......x.......' },     // breakdown
    },
    riffs: { verse: 'm.mmm.mmm.mmP-..', chorus: 'P-------P-------', turn: 'm..m..m...m..mP-' },
    lick: [0, 1, 0, 3, 1, 5], bass: { verse: 'R.RRR.RRR.RRR.RR', chorus: 'R.R.R.R.R.R.R.R.', turn: 'R..R..R...R..R..' }, bassOctave: 12,
    keys: { mode: 'pad', octave: 24, add: [] }, turn: 'bridge', swing: 0,
    voice: { lo: 12, hi: 24, held: 0.55, sync: 0.2, glide: 0.35, restBars: 2, behind: 0, sylls: [0, 3, 4] },
    drive: 1.0,
  },
  pop: {
    bpm: [100, 122], roots: [45, 43, 48], mode: 'major', melodyScale: [0, 2, 4, 5, 7, 9, 11],
    progs: { verse: [[0, 7, 9, 5], [9, 5, 0, 7]], chorus: [[5, 0, 7, 9], [0, 7, 9, 5]], turn: [[9, 5, 2, 7]] },
    grooves: {
      intro: { k: Q, s: NONE, h: '..x...x...x...x.' },
      verse: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx' },          // four on the floor
      chorus: { k: 'x...x...x..xx...', s: '....x.......x...', h: S16, o: '..x...x...x...x.' },
      turn: { k: 'x.......x.......', s: '....x.......x...', h: E8 },
    },
    riffs: { verse: '.x.x.x.x.x.x.x.x', chorus: 'C..C..C.C..C..C.', turn: 'C-------C-------' },
    lick: [4, 2, 0], bass: { verse: 'R..O..R...R..O..', chorus: 'R..O..R.R.O..O..', turn: 'R.......R.......' }, bassOctave: 12,
    keys: { mode: 'piano', octave: 12, add: [2] }, turn: 'bridge', swing: 0,
    voice: { lo: 7, hi: 19, held: 0.25, sync: 0.55, glide: 0.2, restBars: 1, behind: 0, sylls: [0, 4, 3, 1] },
    drive: 0.0,
  },
  indie: {
    bpm: [126, 152], roots: [45, 40, 43], mode: 'major', melodyScale: [0, 2, 4, 7, 9],
    progs: { verse: [[0, 5, 9, 5], [0, 4, 5, 5]], chorus: [[5, 0, 9, 7], [9, 5, 0, 7]], turn: [[2, 5, 9, 7]] },
    grooves: {
      intro: { k: Q, s: NONE, t: E8 },
      verse: { k: Q, s: '....x.......x...', o: '..x...x...x...x.' },                              // motorik, open hats off the beat
      chorus: { k: 'x..x..x.x..x....', s: '....x.......x...', h: S16, o: '..x...x...x...x.' },
      turn: { k: Q, s: '....x.......x...', t: E8 },
    },
    riffs: { verse: 'A.A.A.A.A.A.A.A.', chorus: 'C.AAC.AAC.AAC.AA', turn: 'A.A.A.A.A.A.A.A.' },
    lick: [0, 2, 4, 3, 1], bass: { verse: 'R.F.O.F.R.F.W.A.', chorus: 'R.R.F.F.O.O.F.A.', turn: 'R...F...O...W...' }, bassOctave: 12,
    keys: { mode: 'arp', octave: 12, add: [11] }, turn: 'solo', swing: 0.05,
    voice: { lo: 5, hi: 16, held: 0.35, sync: 0.45, glide: 0.4, restBars: 2, behind: 0.018, sylls: [0, 4, 3] },
    drive: 0.15,
  },
};

/** Section templates [type, bars]. 'turn' becomes the style's solo or bridge. The final 1-bar outro is the held chord. */
export const TEMPLATES: ReadonlyArray<ReadonlyArray<readonly [SectionType | 'turn', number]>> = [
  [['intro', 4], ['verse', 8], ['chorus', 8], ['turn', 8], ['chorus', 8], ['outro', 1]],   // 37
  [['intro', 2], ['verse', 8], ['chorus', 8], ['turn', 4], ['chorus', 8], ['outro', 1]],   // 31
  [['intro', 2], ['verse', 8], ['chorus', 8], ['turn', 2], ['chorus', 8], ['outro', 1]],   // 29
  [['intro', 2], ['verse', 4], ['chorus', 8], ['turn', 4], ['chorus', 8], ['outro', 1]],   // 27
  [['intro', 1], ['verse', 4], ['chorus', 8], ['turn', 2], ['chorus', 4], ['outro', 1]],   // 20 (safety net)
];
/** Hard ceiling including the ring-out of the final chord. */
export const MAX_SECONDS = 60;
export const RING_SECONDS = 2;

export const SECTION_INTENSITY3: Record<SectionType, number> = {
  intro: 0.35, verse: 0.62, pre: 0.76, chorus: 1.0, bridge: 0.62, solo: 0.92, outro: 0.5,
};
export const STEM_ENTRY3: Record<StemKind, { entry: number; pan: number }> = {
  drums: { entry: -0.08, pan: 0 }, bass: { entry: 0.1, pan: 0 }, rhythm: { entry: 0.25, pan: -0.45 },
  keys: { entry: 0.4, pan: 0.4 }, vocals: { entry: 0.52, pan: 0 }, backing: { entry: 0.66, pan: 0.25 }, lead: { entry: 0.8, pan: 0.5 },
};
