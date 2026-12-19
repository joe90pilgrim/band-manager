// types.mts -- the data contracts between the game, the generator and the renderer.

export type StyleId = 'punk' | 'rock' | 'metal' | 'pop' | 'indie';
export type Role = 'drums' | 'bass' | 'guitar' | 'keys' | 'vocals';
export type StemKind = 'drums' | 'bass' | 'rhythm' | 'lead' | 'keys' | 'vocals' | 'backing';
export type DrumId = 'k' | 's' | 'h' | 'o' | 't1' | 't2' | 'c';
export type SectionType = 'intro' | 'verse' | 'pre' | 'chorus' | 'bridge' | 'solo' | 'outro';
export type ContextKind = 'live' | 'studio';

export interface Member {
  id: string;
  role: Role;
  /** 0 to 100 */
  skill: number;
  /** 0 to 100, colours the arrangement (bass octave jumps, guitar drive) */
  flair?: number;
  active?: boolean;
  /** ids from the trait registry, e.g. ['reliable', 'betterLive'] */
  traits?: string[];
}

export interface Band {
  style: StyleId;
  /** 0 to 1 */
  chemistry?: number;
  members: Member[];
}

/** How and where this performance happens. */
export interface PerformanceContext {
  kind: ContextKind;
  /** Gig id or studio take id. Same id gives the same performance; a new id gives a new one. */
  id: string;
  /** Live only: 0 to 1, how much the gig asks of the band (venue size, expectation). */
  demand?: number;
}

export interface PlanEvent {
  /** step index (16 per bar) */
  s: number;
  /** MIDI note, or a chord */
  n?: number | number[];
  drum?: DrumId;
  /** duration in steps */
  d?: number;
  /** velocity 0 to 1 */
  v: number;
  /** timing offset in seconds (performance layer) */
  off?: number;
  /** palm mute */
  pm?: boolean;
  /** performance error: wrong note */
  wrong?: boolean;
  /** detune in cents (vocals) */
  det?: number;
  /** vowel index 0 to 4 (vocals): a e i o u */
  syl?: number;
  /** 1 on the last note of a vocal phrase (breath after) */
  end?: 1;
}

export interface Section {
  type: SectionType;
  /** first bar */
  start: number;
  bars: number;
  /** default layering intensity for this section (section-driven mode) */
  intensity: number;
}

export interface Stem {
  id: string;
  kind: StemKind;
  role: Role;
  /** intensity at which this stem starts to fade in */
  entry: number;
  /** v1 plans only. v2 leaves the mix to the renderer so a mix change never changes a song. */
  gain?: number;
  pan: number;
  drive: number;
  events: PlanEvent[];
}

export interface MemberReport {
  ideal: number;
  played: number;
  dropped: number;
  wrong: number;
  droppedBars: number[];
  /** skill after traits, context and gig pressure, 0 to 100 */
  effectiveSkill: number;
  /** demand minus ability after traits (0 when comfortable) */
  pressure: number;
  /** this night's form, in skill points (negative = an off night) */
  form: number;
  traits: string[];
}

export interface Plan {
  schema: 2;
  generator: number;
  seed: number;
  style: StyleId;
  bpm: number;
  root: number;
  scale: string;
  stepDur: number;
  swing: number;
  bars: number;
  /** step at which the final chord is struck; the renderer lets it ring */
  endStep: number;
  sections: Section[];
  cohesion: number;
  context: PerformanceContext;
  stems: Stem[];
  stats: Record<string, MemberReport>;
}

/** What the game stores for a song. Composition only: no lineup, no performance. */
export interface SongRecord {
  recordSchema: 1;
  id: string;
  title: string;
  seed: number;
  style: StyleId;
  /** which frozen generator built this song; never changes after creation */
  generatorVersion: number;
  /** derived summary so menus and charts don't need to regenerate */
  bars: number;
  bpm: number;
  durationSec: number;
  structure: string;
  /** hash of the composition-defining fields of a reference plan, for drift detection */
  fingerprint: string;
  /** round 4 (generator 4): the loop bank the arrangement is built from, 'id@version#hash12' */
  loopBank?: string;
  /** hybrid engine (generator 5): the drum bank and vocal bank the song is played with, 'id@version#hash12' */
  drumBank?: string;
  vocalBank?: string;
}

/** A fixed performance of a song: the studio recording on a single or album. */
export interface RecordingRecord {
  recordSchema: 1;
  id: string;
  songId: string;
  generatorVersion: number;
  context: PerformanceContext;
  /** lineup frozen at the moment of recording */
  lineup: Band;
  /** sha-256 of the plan JSON when recorded */
  planHash: string;
  /** optional safety net: gzipped, base64 plan JSON (see findings C) */
  planGzB64?: string;
  /** round 3: sample bank the recording was made with, e.g. 'rm-proc@1#b0825313e1c5' (id@version#hash prefix) */
  soundBank?: string;
  /** round 4: loop bank of the song (copied so a recording names its audio on its own) */
  loopBank?: string;
  /** hybrid engine (generator 5): the banks of the song, copied so a recording names its audio on its own */
  drumBank?: string;
  vocalBank?: string;
  /**
   * The player's Studio faders for this recording, in dB around the genre's default mix (-12 to +12, steps of 0.5).
   * Render-time only: the mix never enters the plan, so planHash is unchanged. Absent = the defaults.
   */
  mixLevels?: MixLevels;
  /** sha-256 of the stored mixLevels (fixed key order), so a damaged or edited mix is noticed on replay */
  mixHash?: string;
}

/** The five faders in the Studio mixer, as dB offsets from the genre's default mix. */
export type MixLevels = Partial<Record<'drums' | 'bass' | 'guitar' | 'keys' | 'vocals', number>>;
