// styles.mts -- style data a designer or composer would tune. Pure data.

import type { SectionType, StemKind, StyleId } from './types.mjs';

export const STEPS_PER_BAR = 16;

/** Melody scales (semitones from the key root). */
export const SCALES: Record<string, number[]> = {
  minorPent: [0, 3, 5, 7, 10],
  majorPent: [0, 2, 4, 7, 9],
  minor: [0, 2, 3, 5, 7, 8, 10],
};
/** Parent scales used to pick chord thirds. */
export const PARENT: Record<'minor' | 'major', number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
};

export interface DrumPattern { k: string; s: string; h: string }
/** [section type, bars] */
export type Template = ReadonlyArray<readonly [SectionType, number]>;

export interface StyleDef {
  bpm: [number, number];
  keys: number[];
  scale: keyof typeof SCALES;
  mode: 'minor' | 'major';
  dist: number;
  swing: number;
  palm: number;
  verseProgs: number[][];
  chorusProgs: number[][];
  bridgeProgs: number[][];
  verseDrums: DrumPattern[];
  chorusDrums: DrumPattern[];
  bass: { verse: string; chorus: string };
  guitar: { verse: string; chorus: string };
  /** keys play arpeggios (true) or sustained chords */
  keysArp: boolean;
  templates: Template[];
}

const EIGHTHS = 'x.x.x.x.x.x.x.x.';

export const STYLES: Record<StyleId, StyleDef> = {
  punk: {
    bpm: [168, 190], keys: [40, 45, 38], scale: 'minorPent', mode: 'minor', dist: 0.75, swing: 0, palm: 0.2,
    verseProgs: [[0, 5, 7, 5], [0, 7, 5, 7]], chorusProgs: [[0, 3, 5, 7], [5, 7, 0, 0]], bridgeProgs: [[3, 5, 3, 7]],
    verseDrums: [{ k: 'x.......x.x.....', s: '....x.......x...', h: EIGHTHS }],
    chorusDrums: [{ k: 'x...x...x...x...', s: '..x...x...x...x.', h: EIGHTHS }],
    bass: { verse: EIGHTHS, chorus: EIGHTHS }, guitar: { verse: EIGHTHS, chorus: EIGHTHS }, keysArp: false,
    templates: [
      [['intro', 4], ['verse', 16], ['chorus', 8], ['verse', 16], ['chorus', 8], ['bridge', 8], ['chorus', 8], ['chorus', 8], ['outro', 2]],
      [['intro', 2], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['solo', 8], ['chorus', 8], ['chorus', 8], ['outro', 2]],
    ],
  },
  rock: {
    bpm: [108, 134], keys: [40, 45, 43], scale: 'minorPent', mode: 'minor', dist: 0.55, swing: 0.04, palm: 0.15,
    verseProgs: [[0, 0, 5, 7], [0, 5, 3, 7]], chorusProgs: [[0, 3, 5, 7], [5, 3, 0, 7]], bridgeProgs: [[8, 10, 5, 7], [5, 5, 3, 7]],
    verseDrums: [{ k: 'x.......x.x.....', s: '....x.......x...', h: EIGHTHS }],
    chorusDrums: [{ k: 'x.x.....x.x...x.', s: '....x.......x...', h: EIGHTHS }],
    bass: { verse: 'x.x...x.x.x...x.', chorus: EIGHTHS }, guitar: { verse: 'x...x.x.x...x.x.', chorus: EIGHTHS }, keysArp: false,
    templates: [
      [['intro', 4], ['verse', 16], ['chorus', 8], ['verse', 16], ['chorus', 8], ['solo', 8], ['chorus', 8], ['chorus', 8], ['outro', 4]],
      [['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 8], ['verse', 8], ['pre', 4], ['chorus', 8], ['bridge', 8], ['solo', 8], ['chorus', 8], ['outro', 4]],
    ],
  },
  metal: {
    bpm: [132, 168], keys: [40, 38, 35], scale: 'minor', mode: 'minor', dist: 1.0, swing: 0, palm: 0.8,
    verseProgs: [[0, 0, 8, 7], [0, 1, 0, 6]], chorusProgs: [[0, 8, 3, 7], [8, 10, 0, 0]], bridgeProgs: [[0, 1, 0, 1]],
    verseDrums: [{ k: 'x.x.x.x.x.x.x.x.', s: '....x.......x...', h: 'x...x...x...x...' }],
    chorusDrums: [{ k: 'xxx.xxx.xxx.xxx.', s: '....x.......x...', h: EIGHTHS }],
    bass: { verse: 'xx.xx.xx.xx.xx.x', chorus: EIGHTHS }, guitar: { verse: 'xx.xx.xx.xx.xx.x', chorus: EIGHTHS }, keysArp: false,
    templates: [
      [['intro', 8], ['verse', 16], ['chorus', 8], ['verse', 16], ['chorus', 8], ['bridge', 8], ['solo', 16], ['chorus', 8], ['outro', 4]],
      [['intro', 4], ['verse', 16], ['pre', 4], ['chorus', 8], ['verse', 16], ['pre', 4], ['chorus', 8], ['solo', 16], ['chorus', 8], ['outro', 4]],
    ],
  },
  pop: {
    bpm: [100, 124], keys: [45, 43, 48], scale: 'majorPent', mode: 'major', dist: 0.08, swing: 0, palm: 0,
    verseProgs: [[0, 7, 9, 5], [0, 9, 5, 7]], chorusProgs: [[5, 7, 0, 9], [0, 5, 9, 7]], bridgeProgs: [[9, 5, 0, 7]],
    verseDrums: [{ k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.' }],
    chorusDrums: [{ k: 'x...x...x..xx...', s: '....x.......x...', h: EIGHTHS }],
    bass: { verse: 'x..x..x...x..x..', chorus: 'x..x..x.x.x..x..' }, guitar: { verse: 'x...x...x...x...', chorus: 'x..x..x.x..x..x.' }, keysArp: true,
    templates: [
      [['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 8], ['verse', 8], ['pre', 4], ['chorus', 8], ['bridge', 8], ['chorus', 8], ['chorus', 8], ['outro', 4]],
      [['intro', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['bridge', 8], ['chorus', 8], ['outro', 4]],
    ],
  },
  indie: {
    bpm: [94, 122], keys: [45, 40, 43], scale: 'majorPent', mode: 'major', dist: 0.3, swing: 0.1, palm: 0,
    verseProgs: [[0, 9, 5, 7], [0, 5, 9, 4]], chorusProgs: [[5, 0, 7, 9], [0, 4, 5, 7]], bridgeProgs: [[9, 7, 5, 5]],
    verseDrums: [{ k: 'x.....x...x.....', s: '....x.......x...', h: EIGHTHS }],
    chorusDrums: [{ k: 'x..x....x..x....', s: '....x.......x..x', h: 'x.xxx.x.x.xxx.x.' }],
    bass: { verse: 'x...x.x.x...x.x.', chorus: EIGHTHS }, guitar: { verse: 'x..x..x.x..x..x.', chorus: 'x.xx.xx.x.xx.xx.' }, keysArp: true,
    templates: [
      [['intro', 8], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['bridge', 8], ['chorus', 8], ['outro', 8]],
      [['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 8], ['verse', 8], ['pre', 4], ['chorus', 8], ['solo', 8], ['chorus', 8], ['outro', 4]],
    ],
  },
};

/** Default layering intensity per section (section-driven mode). */
export const SECTION_INTENSITY: Record<SectionType, number> = {
  intro: 0.35, verse: 0.62, pre: 0.76, chorus: 1.0, bridge: 0.62, solo: 0.92, outro: 0.5,
};

/**
 * Vertical layering. Each stem fades in over LAYER_WIDTH starting at `entry`.
 * Entries are spaced so each stem is fully in before the next starts (no half-faded stems).
 * Mix levels are NOT here: they belong to the renderer (see synth.mjs MIX), so a mix
 * change never alters a stored song.
 */
export const LAYER_WIDTH = 0.08;
export const STEM_KINDS: Record<StemKind, { entry: number; pan: number }> = {
  drums:   { entry: -0.08, pan: 0 },
  bass:    { entry: 0.10, pan: 0 },
  rhythm:  { entry: 0.25, pan: -0.35 },
  keys:    { entry: 0.40, pan: 0.25 },
  vocals:  { entry: 0.52, pan: 0 },
  backing: { entry: 0.66, pan: 0.2 },
  lead:    { entry: 0.80, pan: 0.35 },
};
