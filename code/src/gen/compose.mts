// compose.mts -- COMPOSITION: the song itself. Seeded only by the song seed.
// Nothing here looks at gigs, traits or performance context. The only member input is
// the arrangement level (base skill and flair), which simplifies parts for weaker players
// and is fixed for a given lineup.

import { clamp, gauss, hash32, lerp, pick, stream, type Rng } from './rng.mjs';
import { PARENT, SCALES, SECTION_INTENSITY, STEPS_PER_BAR, STYLES, type StyleDef } from './styles.mjs';
import type { DrumId, Member, PlanEvent, Section, SectionType, StemKind, StyleId } from './types.mjs';

export interface BarInfo { type: SectionType; sec: number; i: number; n: number; last: boolean; final: boolean }

export interface Composition {
  seed: number;
  style: StyleId;
  st: StyleDef;
  bpm: number;
  root: number;
  stepDur: number;
  bars: number;
  endStep: number;
  sections: Section[];
  barInfo: BarInfo[];
  chordOffset: (bar: number) => number;
  chordRoot: (bar: number) => number;
  third: (bar: number) => number;
  fifth: (bar: number) => number;
  vocal: PlanEvent[];
  lead: PlanEvent[];
}

const VOCAL_RHYTHMS: Record<string, string[]> = {
  verse: ['..x.x.x...x.x...', 'x.x.x...x.x.....', '..x.x.x.x.x.x...', 'x...x.x.x...x...'],
  pre: ['x.x.x.x.x.x.x...', 'x...x.x.x...x.x.'],
  chorus: ['x...x...x.x.x...', 'x.....x.x...x...', 'x...x...x...x...'],
  bridge: ['x.......x...x...', '..x...x.x.......'],
};
const PHRASE_END = ['x.......', 'x...x...', '..x.x...'];   // first half of the second bar; the rest is held then breath

export function compose(seed: number, style: StyleId): Composition {
  const st = STYLES[style];
  if (!st) throw new Error('Unknown style: ' + style);
  const r = (name: string) => stream(seed, name);

  const g = r('song');
  const bpm = Math.round(lerp(st.bpm[0], st.bpm[1], g()));
  const root = pick(g, st.keys);
  const template = pick(r('structure'), st.templates);
  const stepDur = 60 / bpm / 4;

  // ---- structure
  const sections: Section[] = [];
  let bar = 0;
  for (const [type, n] of template) { sections.push({ type, start: bar, bars: n, intensity: SECTION_INTENSITY[type] }); bar += n; }
  const bars = bar;
  const barInfo: BarInfo[] = [];
  sections.forEach((s, si) => { for (let i = 0; i < s.bars; i++) barInfo.push({ type: s.type, sec: si, i, n: s.bars, last: i === s.bars - 1, final: si === sections.length - 1 && i === s.bars - 1 }); });
  const endStep = (bars - 1) * STEPS_PER_BAR;

  // ---- harmony: one progression per section type, so repeated sections repeat
  const progs: Record<SectionType, number[]> = {
    verse: pick(r('prog.verse'), st.verseProgs),
    chorus: pick(r('prog.chorus'), st.chorusProgs),
    bridge: pick(r('prog.bridge'), st.bridgeProgs),
    pre: st.mode === 'minor' ? [8, 10, 8, 10] : [5, 7, 5, 7],
    intro: [], solo: [], outro: [],
  };
  progs.intro = progs.verse; progs.solo = r('prog.solo')() < 0.5 ? progs.verse : progs.chorus; progs.outro = progs.chorus;
  const chordOffset = (b: number) => {
    const bi = barInfo[Math.min(b, bars - 1)];
    if (bi.final) return 0;
    const p = progs[bi.type];
    return bi.type === 'bridge' ? p[Math.floor(bi.i / 2) % p.length] : p[bi.i % p.length];
  };
  const parent = PARENT[st.mode];
  const inParent = (x: number) => parent.includes(((x % 12) + 12) % 12);
  const chordRoot = (b: number) => root + chordOffset(b);
  const third = (b: number) => (inParent(chordOffset(b) + 4) ? 4 : 3);
  const fifth = (b: number) => (inParent(chordOffset(b) + 7) ? 7 : 6);

  const c: Composition = { seed, style, st, bpm, root, stepDur, bars, endStep, sections, barInfo, chordOffset, chordRoot, third, fifth, vocal: [], lead: [] };
  c.vocal = makeVocal(c, r);
  c.lead = makeLead(c, r);
  return c;
}

// ---- melody helpers --------------------------------------------------------------
function scaleNote(c: Composition, deg: number): number {
  const sc = SCALES[c.st.scale], L = sc.length;
  return c.root + 12 + Math.floor(deg / L) * 12 + sc[((deg % L) + L) % L];
}
function chordToneDegrees(c: Composition, bar: number, lo: number, hi: number): number[] {
  const pcs = [0, c.third(bar), c.fifth(bar)].map((x) => (((c.chordOffset(bar) + x) % 12) + 12) % 12);
  const out: number[] = [];
  for (let d = lo; d <= hi; d++) if (pcs.includes((((scaleNote(c, d) - c.root) % 12) + 12) % 12)) out.push(d);
  return out;
}
function nearest(list: number[], x: number): number {
  let best = list[0] ?? x;
  for (const d of list) if (Math.abs(d - x) < Math.abs(best - x)) best = d;
  return best;
}

/** One 4-bar vocal unit (two 2-bar phrases) over bars [b0, b0+4). Returns relative events. */
function vocalUnit(c: Composition, type: SectionType, b0: number, r: Rng, window: [number, number]): PlanEvent[] {
  const L = SCALES[c.st.scale].length;
  const [lo, hi] = window;
  const out: PlanEvent[] = [];
  let deg = Math.floor((lo + hi) / 2);
  const rhythms = VOCAL_RHYTHMS[type] ?? VOCAL_RHYTHMS.verse;
  for (let ph = 0; ph < 2; ph++) {
    const pat1 = pick(r, rhythms), pat2 = pick(r, PHRASE_END) + '........';
    const steps: number[] = [];
    for (let i = 0; i < 16; i++) if (pat1[i] === 'x') steps.push(ph * 32 + i);
    for (let i = 0; i < 16; i++) if (pat2[i] === 'x') steps.push(ph * 32 + 16 + i);
    steps.forEach((s, k) => {
      const bar = b0 + Math.floor(s / 16);
      const strong = s % 8 === 0 || k === steps.length - 1;
      if (strong) deg = nearest(chordToneDegrees(c, bar, lo, hi), deg + Math.round(gauss(r) * 0.8));
      else deg = clamp(deg + (r() < 0.5 ? -1 : 1) * (r() < 0.75 ? 1 : 2), lo, hi);
      const next = steps[k + 1] ?? (ph * 32 + 32);
      const isEnd = k === steps.length - 1;
      const d = isEnd ? Math.max(4, ph * 32 + 30 - s) : Math.max(1, Math.min(next - s, 4));
      const e: PlanEvent = { s, n: scaleNote(c, deg), d, v: strong ? 0.8 : 0.7, syl: Math.floor(r() * 5) };
      if (isEnd) e.end = 1;
      out.push(e);
    });
  }
  void L;
  return out;
}

function makeVocal(c: Composition, r: (n: string) => Rng): PlanEvent[] {
  const L = SCALES[c.st.scale].length;
  const windows: Partial<Record<SectionType, [number, number]>> = {
    verse: [L, 2 * L + 1], pre: [L + 1, 2 * L + 2], chorus: [L + 2, 2 * L + 3], bridge: [L, 2 * L + 2],
  };
  // Units are composed once per section type and reused: every chorus is the same chorus.
  const units = new Map<string, PlanEvent[]>();
  const unitFor = (type: SectionType, variant: number, b0: number) => {
    const key = type + ':' + variant;
    if (!units.has(key)) units.set(key, vocalUnit(c, type, b0, r('vocal.' + key), windows[type]!));
    return units.get(key)!;
  };
  const out: PlanEvent[] = [];
  for (const sec of c.sections) {
    if (!windows[sec.type]) continue;
    for (let u = 0; u * 4 < sec.bars; u++) {
      const variant = sec.type === 'chorus' ? 0 : u % 2;            // chorus: one hook; verse: A, A', A, A'
      const unit = unitFor(sec.type, variant, sec.start + u * 4);
      for (const e of unit) {
        const s = (sec.start + u * 4) * STEPS_PER_BAR + e.s;
        if (s < (sec.start + sec.bars) * STEPS_PER_BAR) out.push({ ...e, s });
      }
    }
  }
  return out;
}

function makeLead(c: Composition, r: (n: string) => Rng): PlanEvent[] {
  const L = SCALES[c.st.scale].length;
  const out: PlanEvent[] = [];
  for (const sec of c.sections) {
    if (sec.type === 'chorus') {
      // short answering fills at the end of each 4-bar unit, same every chorus
      const rr = r('lead.fill');
      const fill: Array<[number, number]> = [];
      let deg = 2 * L;
      for (let k = 0; k < 4; k++) { deg = clamp(deg + Math.round(gauss(rr) * 1.3), L + 2, 3 * L); fill.push([8 + k * 2, deg]); }
      for (let u = 0; u * 4 < sec.bars; u++) {
        const bar = sec.start + u * 4 + 3;
        for (const [st, d] of fill) out.push({ s: bar * 16 + st, n: scaleNote(c, d), d: 2, v: 0.7 });
      }
    } else if (sec.type === 'solo') {
      const rr = r('lead.solo.' + sec.start);
      let deg = 2 * L;
      for (let b = 0; b < sec.bars; b++) {
        const bar = sec.start + b;
        const phraseEnd = b % 2 === 1;
        for (let i = 0; i < 16; i += 2) {
          if (phraseEnd && i > 8) break;
          if (rr() < 0.25) continue;
          const sixteenth = rr() < 0.3 && i < 14;
          const strong = i % 8 === 0;
          deg = strong ? nearest(chordToneDegrees(c, bar, L + 1, 3 * L), deg + Math.round(gauss(rr))) : clamp(deg + (rr() < 0.5 ? -1 : 1), L + 1, 3 * L);
          out.push({ s: bar * 16 + i, n: scaleNote(c, deg), d: sixteenth ? 1 : 2, v: strong ? 0.8 : 0.7 });
          if (sixteenth) { deg = clamp(deg + 1, L + 1, 3 * L); out.push({ s: bar * 16 + i + 1, n: scaleNote(c, deg), d: 1, v: 0.65 }); }
        }
        if (phraseEnd) out.push({ s: bar * 16 + 10, n: scaleNote(c, nearest(chordToneDegrees(c, bar, L + 1, 3 * L), deg)), d: 6, v: 0.8 });
      }
    }
  }
  out.push({ s: c.endStep, n: c.root + 24, d: 16, v: 0.8 });
  return out;
}

// ---- ARRANGEMENT: ideal part for one member ----------------------------------------
export function stemKind(role: Member['role'], idx: number): StemKind {
  if (role === 'guitar') return idx === 0 ? 'rhythm' : 'lead';
  if (role === 'vocals') return idx === 0 ? 'vocals' : 'backing';
  return role;
}

export function idealPart(kind: StemKind, c: Composition, m: Member): PlanEvent[] {
  const ev: PlanEvent[] = [];
  const hit = (s: number, o: Omit<PlanEvent, 's'>) => ev.push({ s, ...o });
  const skill = m.skill, flair = (m.flair ?? 50) / 100;
  const { st, barInfo, bars, endStep } = c;

  if (kind === 'drums') {
    const r = stream(c.seed, 'drums.fill');
    const simple = skill < 55;
    const half = { k: 'x.........x.....', s: '........x.......', h: 'x.x.x.x.x.x.x.x.' };
    for (let b = 0; b < bars; b++) {
      const bi = barInfo[b];
      if (bi.final) { hit(b * 16, { drum: 'k', v: 1 }); hit(b * 16, { drum: 'c', v: 0.95 }); hit(b * 16, { drum: 't2', v: 0.8 }); continue; }
      let pat = bi.type === 'chorus' || bi.type === 'solo' ? st.chorusDrums[0] : bi.type === 'bridge' ? half : st.verseDrums[0];
      if (simple && pat !== half) pat = { ...pat, k: 'x.......x.......' };
      const buildIntro = bi.type === 'intro' && bi.i < bi.n / 2;
      const nextIsNew = bi.last && !barInfo[b + 1]?.final;
      const fillLen = nextIsNew ? (skill >= 70 && barInfo[b + 1]?.type === 'chorus' ? 8 : 4) : bi.i % 8 === 7 ? 2 : 0;
      for (let i = 0; i < 16 - fillLen; i++) {
        const s = b * 16 + i;
        if (pat.k[i] === 'x') hit(s, { drum: 'k', v: 0.9 });
        if (pat.s[i] === 'x' && !buildIntro) hit(s, { drum: 's', v: 0.85 });
        if (pat.h[i] === 'x') hit(s, { drum: 'h', v: i % 4 === 0 ? 0.62 : 0.45 });
      }
      if (bi.type === 'pre' && bi.last) for (let i = 0; i < 16 - fillLen; i += 2) hit(b * 16 + i, { drum: 's', v: 0.5 + 0.03 * i });
      if (bi.i === 0 && b > 0) hit(b * 16, { drum: 'c', v: 0.85 });
      else if ((bi.type === 'chorus' || bi.type === 'solo') && bi.i % 4 === 0) hit(b * 16, { drum: 'c', v: 0.7 });
      if (fillLen) {
        const dens = lerp(0.45, 1, skill / 100);
        const lanes: DrumId[] = ['s', 's', 't1', 't1', 't2', 't2', 's', 's'];
        for (let i = 16 - fillLen; i < 16; i++) {
          const lane = lanes[Math.floor(((i - (16 - fillLen)) / fillLen) * 8)];
          if (r() < dens || i === 16 - fillLen) hit(b * 16 + i, { drum: lane, v: 0.68 + 0.02 * (i % 8) });
        }
      }
    }
  } else if (kind === 'bass') {
    const r = stream(c.seed, 'bass.flair');
    for (let b = 0; b < bars; b++) {
      const bi = barInfo[b];
      const rt = c.chordRoot(b) - 12;
      if (bi.final) { hit(b * 16, { n: rt, d: 16, v: 0.95 }); continue; }
      const pat = bi.type === 'bridge' ? 'x.......x.......' : bi.type === 'chorus' || bi.type === 'solo' || bi.type === 'pre' ? st.bass.chorus : st.bass.verse;
      for (let i = 0; i < 16; i++) {
        if (pat[i] !== 'x') continue;
        let n = rt; const roll = r();
        if (i !== 0 && roll < flair * 0.18) n += 7; else if (i !== 0 && roll < flair * 0.3) n += 12;
        hit(b * 16 + i, { n, d: bi.type === 'bridge' ? 6 : st.palm > 0.5 ? 1 : 2, v: i % 4 === 0 ? 0.9 : 0.72 });
      }
    }
  } else if (kind === 'rhythm') {
    const r = stream(c.seed, 'rhythm.palm');
    for (let b = 0; b < bars; b++) {
      const bi = barInfo[b];
      const rt = c.chordRoot(b), ch = [rt, rt + 7, rt + 12];
      if (bi.final) { hit(b * 16, { n: ch, d: 16, v: 1 }); continue; }
      if (bi.type === 'bridge') { hit(b * 16, { n: ch, d: 14, v: 0.85 }); continue; }
      const chorusish = bi.type === 'chorus' || bi.type === 'solo' || bi.type === 'outro';
      const pat = chorusish ? st.guitar.chorus : bi.type === 'pre' ? 'x.x.x.x.x.x.x.x.' : st.guitar.verse;
      const pPalm = bi.type === 'pre' ? 1 : bi.type === 'verse' ? Math.min(1, st.palm + 0.3) : st.palm;
      for (let i = 0; i < 16; i++) {
        if (pat[i] !== 'x') continue;
        hit(b * 16 + i, { n: ch, d: 2, v: i === 0 ? 0.95 : 0.78, pm: i !== 0 && r() < pPalm });
      }
    }
  } else if (kind === 'keys') {
    for (let b = 0; b < bars; b++) {
      const bi = barInfo[b];
      const rt = c.chordRoot(b) + 12, tr = [rt, rt + c.third(b), rt + c.fifth(b)];
      if (bi.final) { hit(b * 16, { n: tr, d: 16, v: 0.6 }); continue; }
      if (bi.type === 'intro') continue;
      if ((st.keysArp && bi.type !== 'chorus') || bi.type === 'bridge') {
        for (let i = 0; i < 16; i += 2) hit(b * 16 + i, { n: tr[(i / 2) % 3] + (i >= 8 ? 12 : 0), d: 2, v: 0.55 });
      } else if (bi.type === 'chorus' || bi.type === 'pre') {
        for (let i = 0; i < 16; i += 4) hit(b * 16 + i, { n: tr, d: 3, v: i === 0 ? 0.65 : 0.55 });
      } else hit(b * 16, { n: tr, d: 16, v: 0.6 });
    }
  } else if (kind === 'vocals') {
    for (const e of c.vocal) ev.push({ ...e });
  } else if (kind === 'backing') {
    // harmony a scale-third above the lead vocal, choruses only; long "ooh" pads in pre-choruses
    const sc = SCALES[st.scale];
    for (const e of c.vocal) {
      const bi = barInfo[Math.floor(e.s / 16)];
      if (bi.type !== 'chorus') continue;
      const pc = ((((e.n as number) - c.root) % 12) + 12) % 12;
      const idx = sc.indexOf(pc);
      const up = idx < 0 ? 3 : (sc[(idx + 2) % sc.length] - pc + 12) % 12;
      ev.push({ ...e, n: (e.n as number) + up, v: e.v * 0.9, syl: 3 });
    }
    for (let b = 0; b < bars; b++) if (barInfo[b].type === 'pre' && b % 2 === 0) ev.push({ s: b * 16, n: c.chordRoot(b) + 24 + c.third(b), d: 30, v: 0.6, syl: 4, end: 1 });
  } else if (kind === 'lead') {
    for (const e of c.lead) ev.push({ ...e });
  }
  ev.sort((a, b) => a.s - b.s);
  void endStep; void hash32;
  return ev;
}
