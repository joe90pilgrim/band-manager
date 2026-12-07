// compose3.mts -- generator v3 COMPOSITION and ARRANGEMENT.
// Changes from v2: songs fit in 60 s, each style plays its own idioms (grooves, riffs,
// bass lines, harmony), and the vocal is an independent, wordless, meandering line that
// leaves space, with the lead guitar answering in the gaps instead of playing over it.

import { clamp, gauss, lerp, pick, stream, type Rng } from '../rng.mjs';
import type { Member, Section, SectionType, StemKind, StyleId } from '../types.mjs';
import type { DrumId3 as DrumId, PlanEvent3 as PlanEvent } from './types3.mjs';
import { MAX_SECONDS, MODES, RING_SECONDS, SECTION_INTENSITY3, STEPS, STYLES3, TEMPLATES, type Groove, type StyleDef3 } from './styles3.mjs';

export interface BarInfo3 { type: SectionType; i: number; n: number; last: boolean; final: boolean; part: 'intro' | 'verse' | 'chorus' | 'turn' | 'outro' }

export interface Composition3 {
  seed: number; style: StyleId; st: StyleDef3; bpm: number; root: number; stepDur: number;
  bars: number; endStep: number; sections: Section[]; barInfo: BarInfo3[];
  chordOffset: (bar: number) => number; third: (bar: number) => number; fifth: (bar: number) => number;
  vocal: PlanEvent[]; lead: PlanEvent[]; backing: PlanEvent[];
  /** steps (absolute) where the lead vocal is singing; instruments answer outside these */
  vocalBusy: Set<number>;
}

const mod12 = (x: number) => ((x % 12) + 12) % 12;

export function compose3(seed: number, style: StyleId): Composition3 {
  const st = STYLES3[style];
  if (!st) throw new Error('Unknown style: ' + style);
  const r = (name: string) => stream(seed, 'v3', name);
  const g = r('song');
  const bpm = Math.round(lerp(st.bpm[0], st.bpm[1], g()));
  const root = pick(g, st.roots);
  const stepDur = 60 / bpm / 4;
  const barSec = stepDur * STEPS;

  // ---- structure: the longest templates that fit under the ceiling; the seed picks between the top two
  const fits = TEMPLATES.filter((t) => t.reduce((a, [, n]) => a + n, 0) * barSec + RING_SECONDS <= MAX_SECONDS);
  const template = fits.length > 1 && r('structure')() < 0.5 ? fits[1] : fits[0];
  const sections: Section[] = [];
  let bar = 0;
  for (const [t, n] of template) {
    const type: SectionType = t === 'turn' ? st.turn : t;
    sections.push({ type, start: bar, bars: n, intensity: SECTION_INTENSITY3[type] });
    bar += n;
  }
  const bars = bar;
  const barInfo: BarInfo3[] = [];
  template.forEach(([t, n], si) => {
    for (let i = 0; i < n; i++) barInfo.push({ type: sections[si].type, i, n, last: i === n - 1, final: si === template.length - 1, part: t as BarInfo3['part'] });
  });

  // ---- harmony
  const progs = { verse: pick(r('prog.verse'), st.progs.verse), chorus: pick(r('prog.chorus'), st.progs.chorus), turn: pick(r('prog.turn'), st.progs.turn) };
  const chordOffset = (b: number) => {
    const bi = barInfo[Math.min(b, bars - 1)];
    if (bi.final) return 0;
    const p = bi.part === 'chorus' ? progs.chorus : bi.part === 'turn' ? progs.turn : progs.verse;
    return p[bi.i % p.length];
  };
  const parent = MODES[st.mode] as readonly number[];
  const third = (b: number) => (parent.includes(mod12(chordOffset(b) + 4)) ? 4 : 3);
  const fifth = (b: number) => (parent.includes(mod12(chordOffset(b) + 7)) ? 7 : 6);

  const c: Composition3 = {
    seed, style, st, bpm, root, stepDur, bars, endStep: (bars - 1) * STEPS, sections, barInfo,
    chordOffset, third, fifth, vocal: [], lead: [], backing: [], vocalBusy: new Set(),
  };
  c.vocal = makeVocal(c, r);
  for (const e of c.vocal) for (let k = 0; k < (e.d ?? 1); k++) c.vocalBusy.add(e.s + k);
  c.lead = makeLead(c, r);
  c.backing = makeBacking(c);
  return c;
}

// ---- melody helpers ------------------------------------------------------------------
function noteOf(c: Composition3, scale: number[], deg: number, base: number): number {
  const L = scale.length;
  return c.root + base + Math.floor(deg / L) * 12 + scale[((deg % L) + L) % L];
}
function chordDegs(c: Composition3, scale: number[], bar: number, lo: number, hi: number, base: number): number[] {
  const pcs = [0, c.third(bar), c.fifth(bar)].map((x) => mod12(c.chordOffset(bar) + x));
  const out: number[] = [];
  for (let d = lo; d <= hi; d++) if (pcs.includes(mod12(noteOf(c, scale, d, base) - c.root))) out.push(d);
  return out;
}
const nearest = (list: number[], x: number) => list.reduce((b, d) => (Math.abs(d - x) < Math.abs(b - x) ? d : b), list[0] ?? x);

// ---- VOCALS: independent, wordless, meandering ----------------------------------------
// Each 4-bar unit: the singer takes 2 or 3 bars, then rests (the band answers). Rhythm is
// built from its own cells (syncopated pickups, held notes), not from any instrument's part.
// Pitch is a walk with momentum: it keeps going one way, steps mostly, lands on chord
// tones when it holds a note, and glides between close notes.
const CELLS: Record<'short' | 'sync' | 'held', number[][]> = {
  short: [[0, 2], [0, 2, 4], [0, 3, 6], [0, 2, 3]],
  sync: [[2, 4], [3, 6], [1, 3, 6], [3, 4, 6]],
  held: [[0], [2], [0, 6]],
};
function vocalUnit(c: Composition3, type: SectionType, b0: number, singBars: number, r: Rng): PlanEvent[] {
  const st = c.st, sc = st.melodyScale, L = sc.length, v = st.voice;
  const chorus = type === 'chorus';
  const base = 12;
  // register window in scale degrees from semitone limits
  const lo = Math.ceil(((v.lo + (chorus ? 2 : 0)) / 12) * L), hi = Math.floor(((v.hi + (chorus ? 3 : 0)) / 12) * L);
  let deg = Math.round((lo + hi) / 2) + (r() < 0.5 ? -1 : 1);
  let dir = r() < 0.5 ? -1 : 1;
  const out: PlanEvent[] = [];
  let syl = Math.floor(r() * v.sylls.length);
  for (let b = 0; b < singBars; b++) {
    for (let half = 0; half < 2; half++) {
      const lastHalf = b === singBars - 1 && half === 1;
      const kind = lastHalf || r() < v.held * (chorus ? 1.3 : 1) ? 'held' : r() < v.sync ? 'sync' : 'short';
      const cell = pick(r, CELLS[kind]);
      cell.forEach((off, k) => {
        const s = b * 16 + half * 8 + off;
        const next = cell[k + 1] !== undefined ? b * 16 + half * 8 + cell[k + 1] : b * 16 + half * 8 + 8;
        const held = kind === 'held' && k === cell.length - 1;
        // meander: momentum, mostly steps, an occasional leap followed by a step back
        if (r() < 0.3) dir = -dir;
        let step = r() < 0.78 ? 1 : 2;
        if (r() < 0.08) { step = 3; }
        deg += dir * step;
        if (deg > hi) { deg = hi - 1; dir = -1; }
        if (deg < lo) { deg = lo + 1; dir = 1; }
        const bar = b0 + b;
        if (held || off === 0) deg = nearest(chordDegs(c, sc, bar, lo, hi, base), deg);
        const prev = out[out.length - 1];
        const n = noteOf(c, sc, deg, base);
        const e: PlanEvent = { s, n, d: held ? Math.max(1, Math.min(7 - off, Math.max(3, 7 - off))) : Math.max(1, Math.min(next - s, 3)), v: held ? 0.82 : 0.72 };
        e.syl = v.sylls[(syl = (syl + (r() < 0.6 ? 0 : 1)) % v.sylls.length)];
        if (prev && Math.abs((prev.n as number) - n) <= 4 && r() < v.glide) e.gl = 1;
        if (lastHalf && k === cell.length - 1) e.end = 1;
        out.push(e);
      });
    }
  }
  void L;
  return out;
}
function makeVocal(c: Composition3, r: (n: string) => Rng): PlanEvent[] {
  const units = new Map<string, PlanEvent[]>();
  const out: PlanEvent[] = [];
  for (const sec of c.sections) {
    const t = sec.type;
    if (t !== 'verse' && t !== 'chorus' && t !== 'bridge') continue;
    for (let u = 0; u * 4 < sec.bars; u++) {
      const unitBars = Math.min(4, sec.bars - u * 4);
      const sing = t === 'chorus' ? Math.min(unitBars, 4 - Math.min(1, c.st.voice.restBars)) : Math.max(1, unitBars - c.st.voice.restBars);
      const variant = t === 'chorus' ? 0 : u % 2;                                  // every chorus is the same hook
      const key = `${t}:${variant}:${sing}`;
      if (!units.has(key)) units.set(key, vocalUnit(c, t, sec.start + u * 4, sing, r('vocal.' + key)));
      for (const e of units.get(key)!) out.push({ ...e, s: (sec.start + u * 4) * STEPS + e.s });
    }
  }
  return out;
}

// ---- LEAD GUITAR: answers the vocal in its rests, then takes the solo -----------------
function makeLead(c: Composition3, r: (n: string) => Rng): PlanEvent[] {
  const st = c.st, sc = st.melodyScale, L = sc.length, base = 24;
  const out: PlanEvent[] = [];
  const rr = r('lead');
  const lo = L, hi = 3 * L;
  let deg = 2 * L;
  for (let b = 0; b < c.bars - 1; b++) {
    const bi = c.barInfo[b];
    const solo = bi.type === 'solo';
    const answering = (bi.part === 'verse' || bi.part === 'chorus') && ![...Array(16).keys()].some((i) => c.vocalBusy.has(b * 16 + i));
    if (!solo && !answering) continue;
    const density = solo ? 0.8 : 0.55;
    for (let i = 0; i < 16; i += 2) {
      if (!solo && i < 2) continue;                       // leave a breath after the vocal
      if (rr() > density) continue;
      const strong = i % 8 === 0;
      deg = strong ? nearest(chordDegs(c, sc, b, lo, hi, base), deg + Math.round(gauss(rr))) : clamp(deg + (rr() < 0.5 ? -1 : 1), lo, hi);
      const sixteen = solo && rr() < 0.35 && i < 14;
      out.push({ s: b * 16 + i, n: noteOf(c, sc, deg, base), d: sixteen ? 1 : 2, v: strong ? 0.82 : 0.7 });
      if (sixteen) out.push({ s: b * 16 + i + 1, n: noteOf(c, sc, clamp(deg + 1, lo, hi), base), d: 1, v: 0.66 });
    }
  }
  out.push({ s: c.endStep, n: c.root + 24, d: 16, v: 0.8 });
  return out;
}

// ---- BACKING: long "ooh" pads on chord thirds in choruses (never doubles the lead vocal rhythm)
function makeBacking(c: Composition3): PlanEvent[] {
  const out: PlanEvent[] = [];
  for (let b = 0; b < c.bars - 1; b++) {
    const bi = c.barInfo[b];
    if (bi.part !== 'chorus') continue;
    const n = c.root + 12 + c.chordOffset(b) + c.third(b);
    out.push({ s: b * 16, n: n < c.root + 19 ? n + 12 : n, d: 14, v: 0.6, syl: 4 });
  }
  return out;
}

// ---- ARRANGEMENT -----------------------------------------------------------------------
export function stemKind3(role: Member['role'], idx: number): StemKind {
  if (role === 'guitar') return idx === 0 ? 'rhythm' : 'lead';
  if (role === 'vocals') return idx === 0 ? 'vocals' : 'backing';
  return role;
}

function grooveFor(c: Composition3, b: number): Groove {
  const bi = c.barInfo[b];
  return bi.part === 'intro' ? c.st.grooves.intro : bi.part === 'chorus' ? c.st.grooves.chorus : bi.part === 'turn' ? c.st.grooves.turn : c.st.grooves.verse;
}
const partKey = (bi: BarInfo3): 'verse' | 'chorus' | 'turn' => (bi.part === 'chorus' ? 'chorus' : bi.part === 'turn' ? 'turn' : 'verse');

export function idealPart3(kind: StemKind, c: Composition3, m: Member): PlanEvent[] {
  const ev: PlanEvent[] = [];
  const hit = (s: number, o: Omit<PlanEvent, 's'>) => ev.push({ s, ...o });
  const st = c.st, skill = m.skill, flair = (m.flair ?? 50) / 100;

  if (kind === 'drums') {
    const r = stream(c.seed, 'v3', 'drums.fill');
    for (let b = 0; b < c.bars; b++) {
      const bi = c.barInfo[b];
      if (bi.final) { hit(b * 16, { drum: 'k', v: 1 }); hit(b * 16, { drum: 'c', v: 1 }); hit(b * 16, { drum: 't2', v: 0.85 }); continue; }
      let gr = grooveFor(c, b);
      if (skill < 45 && gr.k.split('x').length > 6) gr = { ...gr, k: 'x.......x.......' };   // weak drummers can't play double kick
      const fill = bi.last && !c.barInfo[b + 1]?.final ? (skill >= 70 ? 8 : 4) : 0;
      const lanes: Array<[keyof Groove, DrumId, number]> = [['k', 'k', 0.92], ['s', 's', 0.88], ['h', 'h', 0.5], ['o', 'o', 0.5], ['r', 'h', 0.55], ['c', 'c', 0.7], ['t', 't2', 0.6]];
      for (let i = 0; i < 16 - fill; i++) for (const [lane, id, v] of lanes) {
        const p = gr[lane]; if (!p || p[i] !== 'x') continue;
        hit(b * 16 + i, { drum: lane === 'r' ? 'r' : id, v: lane === 'h' && i % 4 === 0 ? v + 0.12 : lane === 'r' ? 0.42 : v });
      }
      if (bi.i === 0 && b > 0) hit(b * 16, { drum: 'c', v: 0.9 });
      if (fill) {
        const dens = lerp(0.5, 1, skill / 100), seq: DrumId[] = ['s', 's', 't1', 't1', 't2', 't2', 's', 'k'];
        for (let i = 16 - fill; i < 16; i++) if (r() < dens || i === 16 - fill) hit(b * 16 + i, { drum: seq[Math.floor(((i - (16 - fill)) / fill) * 8)], v: 0.72 + 0.02 * (i % 8) });
      }
    }
  } else if (kind === 'bass') {
    for (let b = 0; b < c.bars; b++) {
      const bi = c.barInfo[b], rt = c.root + c.chordOffset(b) - st.bassOctave;
      if (bi.final) { hit(b * 16, { n: rt, d: 16, v: 1 }); continue; }
      const pat = bi.part === 'intro' ? st.bass.verse : st.bass[partKey(bi)];
      const nextRt = c.root + c.chordOffset(b + 1) - st.bassOctave;
      for (let i = 0; i < 16; i++) {
        const t = pat[i]; if (t === '.' || t === '-') continue;
        let n = t === 'O' ? rt + 12 : t === 'F' ? rt + c.fifth(b) : t === 'W' ? rt + (flair > 0.5 ? 9 : 5) : t === 'A' ? nextRt + (nextRt > rt ? -1 : 1) : rt;
        if (st.mode === 'phrygian' && t === 'R' && i % 4 !== 0 && flair > 0.7 && i === 14) n = rt + 1;
        let d = 1; while (i + d < 16 && pat[i + d] === '.') { if (d >= 3) break; d++; }
        hit(b * 16 + i, { n, d: style(c) === 'metal' ? 1 : d, v: i % 4 === 0 ? 0.92 : 0.74 });
      }
    }
  } else if (kind === 'rhythm') {
    let li = 0;
    for (let b = 0; b < c.bars; b++) {
      const bi = c.barInfo[b], rt = c.root + c.chordOffset(b);
      const power = [rt, rt + 7, rt + 12];
      const open = [rt, rt + c.third(b) + 12, rt + 7, rt + 12];
      if (bi.final) { hit(b * 16, { n: style(c) === 'pop' || style(c) === 'indie' ? open : power, d: 16, v: 1 }); continue; }
      const riff = bi.part === 'intro' ? st.riffs.verse : st.riffs[partKey(bi)];
      const arp = [rt + 12, rt + c.third(b) + 12, rt + 19, rt + 14, rt + 7];   // kept below the vocal register
      for (let i = 0; i < 16; i++) {
        const t = riff[i]; if (t === '.' || t === '-') continue;
        let d = 1; while (i + d < 16 && riff[i + d] === '-') d++;
        if (t === 'P') hit(b * 16 + i, { n: power, d: Math.max(d, 2), v: i % 4 === 0 ? 0.96 : 0.84 });
        else if (t === 'M') hit(b * 16 + i, { n: power, d: 1, v: 0.82, pm: true });
        else if (t === 'm') hit(b * 16 + i, { n: rt, d: 1, v: 0.86, pm: true });
        else if (t === 'N') hit(b * 16 + i, { n: c.root + 12 + st.melodyScale[st.lick[li++ % st.lick.length] % st.melodyScale.length], d: Math.max(d, 1), v: 0.8 });
        else if (t === 'C') hit(b * 16 + i, { n: open, d: Math.max(d, 2), v: i % 8 === 0 ? 0.9 : 0.74 });
        else if (t === 'x') hit(b * 16 + i, { n: open, d: 1, v: 0.5, pm: true });
        else if (t === 'A') hit(b * 16 + i, { n: arp[(i / 2) % arp.length | 0], d: 2, v: 0.7 });
      }
    }
  } else if (kind === 'keys') {
    for (let b = 0; b < c.bars; b++) {
      const bi = c.barInfo[b], rt = c.root + c.chordOffset(b) + st.keys.octave;
      const chord = [rt, rt + c.third(b), rt + c.fifth(b), ...st.keys.add.map((a) => rt + a)];
      if (bi.final) { hit(b * 16, { n: chord, d: 16, v: 0.6 }); continue; }
      if (bi.part === 'intro') continue;
      const busy = (i: number) => c.vocalBusy.has(b * 16 + i);
      switch (st.keys.mode) {
        case 'piano': for (const i of bi.part === 'chorus' ? [0, 3, 6, 10] : [0, 6, 10]) hit(b * 16 + i, { n: chord, d: 3, v: i === 0 ? 0.7 : 0.6 }); break;
        case 'pad': case 'organ': hit(b * 16, { n: chord, d: 16, v: 0.55 }); break;
        case 'stabs': for (const i of [2, 6, 10, 14]) hit(b * 16 + i, { n: chord, d: 1, v: 0.6 }); break;
        case 'arp': for (let i = 0; i < 16; i += 2) if (!busy(i) || i % 4 === 0) hit(b * 16 + i, { n: chord[(i / 2) % chord.length], d: 2, v: 0.5 }); break;
      }
    }
  } else if (kind === 'vocals') for (const e of c.vocal) ev.push({ ...e });
  else if (kind === 'backing') for (const e of c.backing) ev.push({ ...e });
  else if (kind === 'lead') for (const e of c.lead) ev.push({ ...e });
  ev.sort((a, b) => a.s - b.s);
  return ev;
}
const style = (c: Composition3) => c.style;
