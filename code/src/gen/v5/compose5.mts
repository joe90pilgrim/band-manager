// compose5.mts -- the COMPOSITION and ARRANGEMENT of a v5 song. FROZEN once released.
// Depends on the song seed, the style and the two bank refs only, never on the band.
//
// Notes (bass, guitars, keys) come from the frozen compose3 / idealPart3. Round 3's drum and synth
// vocal parts are dropped and replaced by drum-bank slices and vocal-bank phrases.
//
// TEMPO RULE: the drum loop is played at rate = songBpm / bankBpm and must stay within +-10%.
// The song tempo is compose3's tempo, moved the shortest way into [0.9, 1.1] x the drum bank's tempo.
// A slower song is longer, so if the song no longer fits in 60 s whole 4-bar blocks are cut, in this
// order: the turnaround, the last chorus, the verse, the first chorus, the intro (never the final bar).
//
// Same rules as v1-v4 (see rng.mts): + - * / and the seeded streams only, so a song is the same on every device.

import { clamp, pick, round, stream, type Rng } from '../rng.mjs';
import type { Member, Section, SectionType, StyleId } from '../types.mjs';
import { compose3, idealPart3, type BarInfo3, type Composition3 } from '../v3/compose3.mjs';
import { MAX_SECONDS, STEPS } from '../v3/styles3.mjs';
import type { PlanEvent3 as PlanEvent } from '../v3/types3.mjs';
import { DRUM_BANKS, type DrumBankIndex } from '../v4/bankIndex4.mjs';
import type { Slice } from '../v4/types4.mjs';
import { DEFAULT_VOCAL_BANK, VOCAL_BANKS, type VocalBankIndex, type VocalItemIndex, type VocalVoiceIndex } from './vocalIndex5.mjs';
import type { VocalHit, VocalPlan5 } from './types5.mjs';

export const RING5 = 2;                    // the final hit rings this long
export const RATE_RANGE5 = 0.1;            // drums play within +-10% of their recorded tempo
export const NOTE_KINDS = ['bass', 'rhythm', 'lead', 'keys'] as const;
export type NoteKind = typeof NOTE_KINDS[number];

/** The member that stands in for the band when composing: the notes never depend on who is in the band. */
const REF_MEMBER: Member = { id: 'ref', role: 'bass', skill: 100, flair: 50 };

export function drumBankIndex(ref: string, style: StyleId): DrumBankIndex {
  const b = DRUM_BANKS[ref];
  if (!b) throw new Error(`Drum bank ${ref} is not in this build`);
  if (b.genre !== style) throw new Error(`Drum bank ${ref} only plays ${b.genre}; song is ${style}`);
  return b;
}
export function vocalBankIndex(ref: string): VocalBankIndex {
  const b = VOCAL_BANKS[ref];
  if (!b) throw new Error(`Vocal bank ${ref} is not in this build`);
  return b;
}
/** The drum bank a new song of this style uses. */
export function defaultDrumBank(style: StyleId): string {
  const hit = Object.keys(DRUM_BANKS).sort().find((k) => DRUM_BANKS[k].genre === style);
  if (!hit) throw new Error(`No drum bank for style ${style}`);
  return hit;
}
export { DEFAULT_VOCAL_BANK };

export interface BarInfo5 { type: SectionType; i: number; n: number; last: boolean; final: boolean; part: BarInfo3['part'] }

export interface Composition5 {
  seed: number; style: StyleId;
  drumBank: DrumBankIndex; vocalBank: VocalBankIndex;
  bpm: number; rate: number; stepDur: number; swing: number; root: number; scale: string;
  bars: number; endStep: number; trimmedBars: number;
  sections: Section[]; barInfo: BarInfo5[];
  /** ideal notes per stem kind, in the new (trimmed) bar numbers */
  notes: Record<NoteKind, PlanEvent[]>;
  drums: Slice[];
  vocals: { lead: VocalHit[]; backing: VocalHit[]; plan: VocalPlan5; leadVoice: string | null; backingVoice: string | null };
}

const PITCH: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
/** How far a mode's tonic sits above the major scale that shares its notes (phrygian is the major scale from its 3rd note). */
const MAJOR_EQUIVALENT: Record<string, number> = { major: 0, mixolydian: 0, minor: 3, phrygian: 8 };

export function compose5(seed: number, style: StyleId, drumRef: string, vocalRef: string): Composition5 {
  const drumBank = drumBankIndex(drumRef, style), vocalBank = vocalBankIndex(vocalRef);
  const c3 = compose3(seed, style);
  const bpb = drumBank.beatsPerBar;
  if (bpb !== 4) throw new Error(`Drum bank ${drumRef} is not in 4/4`);

  // ---- tempo: the drum loop's window ----
  const lo = round(drumBank.bpm * (1 - RATE_RANGE5), 2), hi = round(drumBank.bpm * (1 + RATE_RANGE5), 2);
  const bpm = round(clamp(c3.bpm, lo, hi), 2);
  const rate = round(bpm / drumBank.bpm, 4);
  const stepDur = 15 / bpm;                       // 60 / bpm / 4
  const seconds = (bars: number) => (bars * 240) / bpm + RING5;

  // ---- structure: trim whole 4-bar blocks from the end of sections until it fits ----
  const kept = c3.sections.map((s) => s.bars);
  const total = () => kept.reduce((a, b) => a + b, 0);
  const typeIdx = (t: SectionType) => c3.sections.map((s, k) => (s.type === t ? k : -1)).filter((k) => k >= 0);
  const choruses = typeIdx('chorus');
  const order = [...typeIdx('solo'), ...typeIdx('bridge'), ...choruses.slice(-1), ...typeIdx('verse'), ...choruses.slice(0, -1), ...typeIdx('intro')];
  const floorOf = (k: number) => (c3.sections[k].type === 'solo' || c3.sections[k].type === 'bridge' ? 0 : c3.sections[k].type === 'intro' ? 1 : 4);
  for (let guard = 0; seconds(total()) > MAX_SECONDS && guard < 40; guard++) {
    const k = order.find((x) => kept[x] > floorOf(x));
    if (k === undefined) break;
    kept[k] = Math.max(floorOf(k), kept[k] - 4);
  }
  const newOf = new Map<number, number>();
  const srcBars: number[] = [];
  c3.sections.forEach((s, k) => { for (let i = 0; i < kept[k]; i++) { newOf.set(s.start + i, srcBars.length); srcBars.push(s.start + i); } });
  const bars = srcBars.length;
  const sections: Section[] = [];
  const barInfo: BarInfo5[] = [];
  c3.sections.forEach((s, k) => {
    if (!kept[k]) return;
    sections.push({ type: s.type, start: newOf.get(s.start)!, bars: kept[k], intensity: s.intensity });
    const src = c3.barInfo[s.start];
    for (let i = 0; i < kept[k]; i++) barInfo.push({ type: s.type, i, n: kept[k], last: i === kept[k] - 1, final: src.final, part: src.part });
  });

  // ---- notes: the frozen v3 parts, kept bars only ----
  const notes = { bass: [], rhythm: [], lead: [], keys: [] } as Record<NoteKind, PlanEvent[]>;
  for (const kind of NOTE_KINDS) {
    for (const e of idealPart3(kind, c3, REF_MEMBER) as PlanEvent[]) {
      const b = Math.floor(e.s / STEPS), nb = newOf.get(b);
      if (nb === undefined) continue;
      const o: PlanEvent = { ...e, s: nb * STEPS + (e.s - b * STEPS) };
      const left = STEPS - (e.s - b * STEPS);
      if (o.d !== undefined && o.d > left && newOf.get(b + 1) !== nb + 1) o.d = left;   // a note never rings into a bar that was cut
      notes[kind].push(o);
    }
  }

  const drums = arrangeDrums(seed, drumBank, barInfo, bpm);
  const vocals = arrangeVocals(seed, style, c3, vocalBank, sections, barInfo, bpm);
  return {
    seed, style, drumBank, vocalBank, bpm, rate, stepDur, swing: c3.st.swing, root: c3.root, scale: c3.st.mode,
    bars, endStep: (bars - 1) * STEPS, trimmedBars: c3.bars - bars, sections, barInfo, notes, drums, vocals,
  };
}

// ---- DRUMS: a groove per section, a fill before each change, an intro hit, an ending hit ----------
function arrangeDrums(seed: number, bank: DrumBankIndex, barInfo: BarInfo5[], bpm: number): Slice[] {
  const r = stream(seed, 'v5', 'drums');
  const of = (part: DrumBankIndex['parts'][number]['part']) => bank.parts.filter((p) => p.part === part);
  const grooves = of('groove'), fills = of('fill'), intros = of('intro'), endings = of('ending');
  if (!grooves.length || !endings.length) throw new Error(`Drum bank ${bank.ref} needs at least a groove and an ending`);
  const groove = (feel: 'verse' | 'chorus', avoid: string[]) => {
    let cand = grooves.filter((g) => g.feel === feel || g.feel === 'any');
    if (!cand.length) cand = grooves;
    const fresh = cand.filter((g) => !avoid.includes(g.id));
    return pick(r, fresh.length ? fresh : cand);
  };
  const gv = groove('verse', []), gc = groove('chorus', [gv.id]), gt = groove('verse', [gv.id, gc.id]);
  const bpb = bank.beatsPerBar, out: Slice[] = [];
  for (let b = 0; b < barInfo.length; b++) {
    const bi = barInfo[b];
    if (bi.final) {
      const e = pick(r, endings);
      const partSec = (e.bars * bpb * 60) / bpm, barSec = (bpb * 60) / bpm;
      out.push({ i: b * bpb, l: e.id, s: 0, h: round(Math.min(partSec, barSec + RING5), 3) });
      continue;
    }
    if (b === 0 && intros.length) {   // the intro hit
      const p = pick(r, intros);
      for (let q = 0; q < bpb; q++) out.push({ i: q, l: p.id, s: q });
      continue;
    }
    if (bi.last && fills.length) {    // the last bar before a section change is a fill
      const p = pick(r, fills);
      for (let q = 0; q < bpb; q++) out.push({ i: b * bpb + q, l: p.id, s: q });
      continue;
    }
    const g = bi.part === 'chorus' ? gc : bi.part === 'turn' ? gt : gv;
    for (let q = 0; q < bpb; q++) out.push({ i: b * bpb + q, l: g.id, s: (bi.i % g.bars) * bpb + q });
  }
  return out;
}

// ---- VOCALS ----------------------------------------------------------------------------------------
function voiceFit(v: VocalVoiceIndex, key: number, shifts: number[]): { shift: number; inKey: boolean } {
  if (v.tonality === 'open') return { shift: 0, inKey: true };
  const centre = (PITCH[v.keyCentre] + (v.tonality === 'minor' ? 3 : 0)) % 12;
  const d = (((key - centre) % 12) + 12) % 12;
  const raw = d > 6 ? d - 12 : d;
  const lo = Math.min(...shifts), hi = Math.max(...shifts);
  const shift = clamp(raw, lo, hi);
  return { shift, inKey: shift === raw };
}

function arrangeVocals(seed: number, style: StyleId, c3: Composition3, bank: VocalBankIndex, sections: Section[], barInfo: BarInfo5[], bpm: number): Composition5['vocals'] {
  const r = stream(seed, 'v5', 'vocals');
  const key = (c3.root + (MAJOR_EQUIVALENT[c3.st.mode] ?? 0)) % 12;
  const voices = Object.values(bank.voices).filter((v) => v.genres.includes(style));
  const items = (voice: string) => bank.items.filter((x) => x.voice === voice);
  const tempoOk = (v: VocalVoiceIndex) => v.bpm === null || Math.abs(bpm / v.bpm - 1) <= RATE_RANGE5;
  const choose = (cands: VocalVoiceIndex[]) => {
    if (!cands.length) return null;
    const fit = cands.map((v) => ({ v, f: voiceFit(v, key, bank.shifts) }));
    const good = fit.filter((x) => x.f.inKey);
    const pool = good.length ? good : fit;
    return pool[Math.floor(r() * pool.length)];
  };
  const beat = 60 / bpm, bar = 4 * beat;
  const hits = { lead: [] as VocalHit[], backing: [] as VocalHit[] };
  const plan: VocalPlan5 = { key, lead: null, backing: null };

  // lead: pop sings a chopped hook, everyone else sings phrases
  const wantKind = style === 'pop' ? 'chop' : 'phrase';
  const lead = choose(voices.filter((v) => v.kind === wantKind && items(v.voice).some((x) => !x.loop)));
  if (lead) {
    plan.lead = { voice: lead.v.voice, shift: lead.f.shift, inKey: lead.f.inKey };
    const pool = items(lead.v.voice).filter((x) => !x.loop);
    const sung = sections.filter((s) => s.type === 'verse' || s.type === 'chorus');
    if (wantKind === 'phrase') {
      const fits = pool.filter((x) => x.durationSeconds <= 2 * bar - 0.3);
      const byLength = [...fits].sort((a, b) => b.durationSeconds - a.durationSeconds || (a.id < b.id ? -1 : 1));
      const hook = byLength.slice(0, 2), verseList = fits;
      let vi = 0;
      for (const sec of sung) for (let blk = 0; blk + 2 <= sec.bars; blk += 2) {
        const i = (sec.start + blk) * 4;
        if (sec.type === 'chorus') { if (hook.length) hits.lead.push({ i, l: hook[(blk / 2) % hook.length].id, sh: lead.f.shift }); }
        else if (verseList.length) hits.lead.push({ i: i + 0.5, l: verseList[vi++ % verseList.length].id, sh: lead.f.shift });   // verses come in just after the downbeat
      }
    } else {
      const picks = chopPicks(r, pool, 8);
      const A: Array<[number, number]> = [[0, 0], [1.5, 1], [2, 2], [3, 3], [3.5, 1]];
      const B: Array<[number, number]> = [[0, 4], [0.5, 4], [1.5, 5], [2.5, 2], [3, 6]];
      for (const sec of sung) for (let k = 0; k < sec.bars; k++) {
        if (sec.type === 'verse' && k % 2) continue;     // sparser in verses
        for (const [pos, ci] of k % 2 === 0 ? A : B) hits.lead.push({ i: (sec.start + k) * 4 + pos, l: picks[ci % picks.length].id, sh: lead.f.shift, len: 0.95 });
      }
    }
  }

  // backing: in choruses, a different voice that fits the genre and the tempo
  const back = choose(voices.filter((v) => (!lead || v.voice !== lead.v.voice) && (v.kind === 'chop' || v.kind === 'texture') && tempoOk(v)));
  if (back) {
    plan.backing = { voice: back.v.voice, shift: back.f.shift, inKey: back.f.inKey };
    const pool = items(back.v.voice), sh = back.f.shift;
    const rt = back.v.bpm === null ? undefined : round(bpm / back.v.bpm, 4);
    const withRate = (h: VocalHit): VocalHit => (rt === undefined ? h : { ...h, r: rt });
    for (const sec of sections.filter((s) => s.type === 'chorus')) {
      const loops = pool.filter((x) => x.loop), shots = pool.filter((x) => !x.loop);
      if (back.v.kind === 'chop' && !loops.length) {
        const picks = chopPicks(r, shots, 3);
        for (let k = 0; k + 2 <= sec.bars; k += 2) for (const [pos, ci] of [[1, 0], [2.5, 1], [3, 2]]) hits.backing.push({ i: (sec.start + k) * 4 + pos, l: picks[ci % picks.length].id, sh, len: 0.9 });
      } else if (back.v.kind === 'chop') {   // a one-bar loop, every other bar
        for (let k = 1; k < sec.bars; k += 2) hits.backing.push(withRate({ i: (sec.start + k) * 4, l: loops[0].id, sh, len: 4 }));
      } else if (loops.length) {             // a texture that sits under the whole chorus
        hits.backing.push(withRate({ i: sec.start * 4, l: loops[0].id, sh, len: sec.bars * 4, lp: 1 }));
      } else {                               // sung bars of texture, one every 4 bars
        for (let k = 0, n = 0; k + 4 <= sec.bars; k += 4, n++) hits.backing.push(withRate({ i: (sec.start + k) * 4, l: shots[n % shots.length].id, sh, len: 16 }));
      }
    }
  }
  void barInfo;
  return { lead: hits.lead, backing: hits.backing, plan, leadVoice: lead ? lead.v.voice : null, backingVoice: back ? back.v.voice : null };
}

/** `n` distinct chops from a pool, picked by the seed (the pool's order is fixed by its ids). */
function chopPicks(r: Rng, pool: VocalItemIndex[], n: number): VocalItemIndex[] {
  const left = [...pool], out: VocalItemIndex[] = [];
  while (out.length < n && left.length) out.push(left.splice(Math.floor(r() * left.length), 1)[0]);
  if (!out.length) throw new Error('Vocal bank has no chops to cut a hook from');
  return out;
}
