// compose4.mts -- the ARRANGEMENT of a v4 song: which loop each stem plays, beat by beat.
// FROZEN once released. Depends on the song seed and the loop bank only, never on the band.
//
// Same rules as v1-v3 (see rng.mts): + - * / and the seeded streams only, so a song is the
// same on every device.

import { pick, round, stream, type Rng } from '../rng.mjs';
import { LOOP_BANKS } from './bankIndex4.mjs';
import type { Arrangement, LoopBankIndex, LoopRole, LoopSectionTag, Section4, SectionType4, Slice } from './types4.mjs';

export const MAX_SECONDS4 = 60;
export const MIN_SECONDS4 = 45;
export const RING4 = 2;                     // the final hit rings this long
export const RATE_RANGE = 0.05;             // +-5% tempo; pitch moves with it (under a semitone)
export const PART_ROLES = ['drums', 'bass', 'guitar'] as const;
export type PartRole = typeof PART_ROLES[number];

/** Song shapes in bars. The last section is always a one-bar final hit that rings out. */
export const TEMPLATES4: Array<[string, Array<[SectionType4, number]>]> = [
  ['I2 V8 C8 T4 C8', [['intro', 2], ['verse', 8], ['chorus', 8], ['turnaround', 4], ['chorus', 8], ['final', 1]]],
  ['I4 V8 C8 T2 C8', [['intro', 4], ['verse', 8], ['chorus', 8], ['turnaround', 2], ['chorus', 8], ['final', 1]]],
  ['I4 V8 C4 T4 C8', [['intro', 4], ['verse', 8], ['chorus', 4], ['turnaround', 4], ['chorus', 8], ['final', 1]]],
  ['I2 V8 C8 T2 C8', [['intro', 2], ['verse', 8], ['chorus', 8], ['turnaround', 2], ['chorus', 8], ['final', 1]]],
  ['I4 V4 C8 T4 C8', [['intro', 4], ['verse', 4], ['chorus', 8], ['turnaround', 4], ['chorus', 8], ['final', 1]]],
  ['I2 V4 C8 T4 C8', [['intro', 2], ['verse', 4], ['chorus', 8], ['turnaround', 4], ['chorus', 8], ['final', 1]]],
  ['I4 V8 C8 T4 C4', [['intro', 4], ['verse', 8], ['chorus', 8], ['turnaround', 4], ['chorus', 4], ['final', 1]]],
];

const SECTION_DB: Record<SectionType4, number> = { intro: -3, verse: -2, chorus: 0, turnaround: -2, final: 0 };
const INTROS = ['guitarAlone', 'drumsFirst', 'band', 'riffBuild'] as const;
const VERSES = ['full', 'drumsBassFirst', 'guitarBassFirst'] as const;
const TURNS = ['breakdown', 'guitarAlone', 'chop', 'stopTime'] as const;

export interface Composition4 {
  bank: LoopBankIndex;
  rate: number;
  bpm: number;
  bars: number;
  sections: Section4[];
  arrangement: Arrangement;
  /** the ideal part for each role (absent role = the bank has no loop for it) */
  parts: Partial<Record<PartRole, Slice[]>>;
  /** per role and bar: is the stem's own section dynamics; kept in sections for now */
}

export function bankIndex(ref: string): LoopBankIndex {
  const b = LOOP_BANKS[ref];
  if (!b) throw new Error(`Loop bank ${ref} is not in this build`);
  return b;
}

const ids = (bank: LoopBankIndex, role: LoopRole, tag: LoopSectionTag) => bank.loops.filter((l) => l.role === role && l.sections.includes(tag)).map((l) => l.id);
function choose(r: Rng, list: string[]): string | null { return list.length ? pick(r, list) : null; }

export function compose4(seed: number, ref: string): Composition4 {
  const bank = bankIndex(ref);
  const bpb = bank.beatsPerBar;
  const r = stream(seed, 'v4', 'arrange');
  const rate = round(1 - RATE_RANGE + 2 * RATE_RANGE * r(), 3);
  const bpm = round(bank.bpm * rate, 2);
  const barSec = (bpb * 60) / bpm;
  const fits = TEMPLATES4.filter(([, t]) => { const s = t.reduce((a, [, n]) => a + n, 0) * barSec + RING4; return s <= MAX_SECONDS4 && s >= MIN_SECONDS4; });
  const [tplName, tpl] = pick(r, fits.length ? fits : TEMPLATES4.slice(-1));

  // loops for this song
  const drums = choose(r, ids(bank, 'drums', 'verse'));
  const bass = choose(r, ids(bank, 'bass', 'verse'));
  const verseG = choose(r, ids(bank, 'guitar', 'verse'));
  const chorusList = ids(bank, 'guitar', 'chorus');
  const chorusG = choose(r, chorusList.filter((x) => x !== verseG)) ?? choose(r, chorusList) ?? verseG;
  const introList = ids(bank, 'guitar', 'intro');
  const introG = verseG && introList.includes(verseG) ? verseG : (choose(r, introList) ?? verseG);
  const intro = pick(r, INTROS), verse = pick(r, VERSES), turn = pick(r, TURNS);
  const loopBars = (id: string | null) => (id ? bank.loops.find((l) => l.id === id)!.bars : 1);

  const sections: Section4[] = [];
  let bar = 0;
  for (const [type, n] of tpl) { sections.push({ type, start: bar, bars: n, db: SECTION_DB[type] }); bar += n; }
  const bars = bar;
  // where in each loop a section starts (choruses share theirs so the hook repeats)
  const phase: Record<string, number> = {};
  const phaseFor = (sec: Section4, role: PartRole, loop: string) => {
    const key = sec.type + ':' + role + ':' + loop;
    if (phase[key] === undefined) phase[key] = loopBars(loop) >= 2 * sec.bars && r() < 0.5 ? sec.bars : 0;
    return phase[key];
  };
  const fillAt: number[] = [];
  for (const sec of sections) if (sec.type !== 'final' && sec.type !== 'turnaround' && sec.bars >= 4 && r() < 0.45) fillAt.push(sec.start + sec.bars - 1);
  const fillKind: Record<number, 'stutter' | 'stop'> = {};
  for (const b of fillAt) fillKind[b] = r() < 0.6 ? 'stutter' : 'stop';

  const parts: Partial<Record<PartRole, Slice[]>> = {};
  const loopFor: Record<PartRole, (sec: Section4) => string | null> = {
    drums: () => drums,
    bass: () => bass,
    guitar: (sec) => (sec.type === 'intro' ? introG : sec.type === 'chorus' || sec.type === 'final' ? chorusG : verseG),
  };
  for (const role of PART_ROLES) {
    const out: Slice[] = [];
    for (const sec of sections) {
      const loop = loopFor[role](sec);
      if (!loop) continue;
      const lb = loopBars(loop), ph = phaseFor(sec, role, loop);
      for (let k = 0; k < sec.bars; k++) {
        const b = sec.start + k, half = k < sec.bars / 2;
        if (!plays(role, sec.type, k, sec.bars, half, intro, verse, turn)) continue;
        const srcBar = (ph + k) % lb;
        if (sec.type === 'final') {   // one hit, held and faded by the renderer
          const hold = role === 'drums' ? 1.6 : round(barSec * 0.5 + RING4, 3);
          out.push({ i: b * bpb, l: loop, s: 0, h: hold });
          continue;
        }
        for (let q = 0; q < bpb; q++) {
          let sq = q;
          if (sec.type === 'turnaround' && turn === 'chop' && k < sec.bars - 1 && role !== 'bass') sq = q % 2;          // half-bar chop
          if (sec.type === 'turnaround' && turn === 'stopTime' && k < sec.bars - 1 && q > 0) continue;                 // hits on 1 only
          if (fillKind[b] === 'stutter' && q === bpb - 1 && role !== 'bass') sq = q - 1;                               // repeat beat 3
          if (fillKind[b] === 'stop' && q === bpb - 1) continue;                                                       // everyone stops on 4
          const sl: Slice = { i: b * bpb + q, l: loop, s: srcBar * bpb + sq };
          if (sec.type === 'turnaround' && turn === 'stopTime' && k < sec.bars - 1) sl.h = round((60 / bpm) * 1.5, 3);
          out.push(sl);
        }
      }
    }
    if (out.length) parts[role] = out;
  }
  const arrangement: Arrangement = { template: tplName, drums, bass, verseGuitar: verseG, chorusGuitar: chorusG, intro, verse, turnaround: turn, fills: fillAt.length };
  return { bank, rate, bpm, bars, sections, arrangement, parts };
}

/** Which stems play in a bar. The drop-outs are what make a verse feel like a verse. */
function plays(role: PartRole, type: SectionType4, k: number, n: number, half: boolean, intro: string, verse: string, turn: string): boolean {
  if (type === 'intro') {
    if (intro === 'guitarAlone') return role === 'guitar';
    if (intro === 'drumsFirst') return role === 'drums' || (role === 'guitar' && !half);
    if (intro === 'riffBuild') return role === 'guitar' || !half;
    return true;
  }
  if (type === 'verse') {
    if (verse === 'drumsBassFirst') return role !== 'guitar' || !half;
    if (verse === 'guitarBassFirst') return role !== 'drums' || k >= 2;
    return true;
  }
  if (type === 'turnaround') {
    if (turn === 'breakdown') return role !== 'guitar' || k === n - 1;
    if (turn === 'guitarAlone') return role === 'guitar' || k === n - 1;
    return true;
  }
  return true;
}
