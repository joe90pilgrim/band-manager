// bandMusic.mjs  --  PURE LOGIC. No audio, no DOM. Deterministic for (band, seed).
//
// Two layers, on purpose:
//   1. COMPOSITION  - what the band is trying to play. Seeded by the song seed only,
//                     so it does not change when a member's skill changes.
//   2. PERFORMANCE  - how well each member plays it. Seeded per member (by id) and
//                     scaled by that member's skill, so editing one member changes
//                     only that member's part.
//
// Output is a plain JSON "music plan" that any renderer (Web Audio, Tone.js,
// pre-rendered stems) can play.

export const STEPS_PER_BAR = 16;
export const PLAN_VERSION = 1;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function gauss(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function walk(rng, n, amp) {            // smooth bounded random walk
  const out = new Array(n); let x = 0;
  for (let i = 0; i < n; i++) { x = clamp(x + gauss(rng) * amp * 0.18, -amp, amp); out[i] = x; }
  return out;
}

const SCALES = {
  minorPent: [0, 3, 5, 7, 10],
  majorPent: [0, 2, 4, 7, 9],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

// ---- Style data (the part a designer / composer would tune) ----------------
export const STYLES = {
  punk: {
    bpm: [168, 190], keys: [40, 45, 38], scale: 'minorPent', third: 3, dist: 0.75, swing: 0,
    progs: [[0, 5, 7, 5], [0, 7, 5, 7], [0, 3, 5, 7]],
    drums: [
      { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      { k: 'x...x...x...x...', s: '..x...x...x...x.', h: 'x.x.x.x.x.x.x.x.' },
    ],
    bass: 'x.x.x.x.x.x.x.x.', guitar: 'x.x.x.x.x.x.x.x.', palm: 0.2,
  },
  rock: {
    bpm: [108, 134], keys: [40, 45, 43], scale: 'minorPent', third: 3, dist: 0.55, swing: 0.04,
    progs: [[0, 0, 5, 7], [0, 3, 5, 7], [0, 5, 3, 7]],
    drums: [
      { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      { k: 'x.x.....x.x...x.', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    ],
    bass: 'x.x...x.x.x...x.', guitar: 'x...x.x.x...x.x.', palm: 0.15,
  },
  metal: {
    bpm: [132, 168], keys: [40, 38, 35], scale: 'minor', third: 3, dist: 1.0, swing: 0,
    progs: [[0, 0, 8, 7], [0, 1, 0, 6], [0, 3, 0, 8]],
    drums: [
      { k: 'x.x.x.x.x.x.x.x.', s: '....x.......x...', h: 'x...x...x...x...' },
      { k: 'xxx.xxx.xxx.xxx.', s: '....x.......x...', h: 'x...x...x...x...' },
    ],
    bass: 'xx.xx.xx.xx.xx.x', guitar: 'xx.xx.xx.xx.xx.x', palm: 0.8,
  },
  pop: {
    bpm: [100, 124], keys: [45, 43, 48], scale: 'majorPent', third: 4, dist: 0.08, swing: 0,
    progs: [[0, 7, 9, 5], [0, 9, 5, 7], [0, 5, 9, 7]],
    drums: [
      { k: 'x...x...x...x...', s: '....x.......x...', h: '..o...o...o...o.' },
      { k: 'x...x...x..xx...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    ],
    bass: 'x..x..x...x..x..', guitar: 'x...x...x...x...', palm: 0,
  },
  indie: {
    bpm: [94, 122], keys: [45, 40, 43], scale: 'majorPent', third: 4, dist: 0.3, swing: 0.1,
    progs: [[0, 9, 5, 7], [0, 5, 9, 4], [0, 4, 5, 7]],
    drums: [
      { k: 'x.....x...x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      { k: 'x..x....x..x....', s: '....x.......x..x', h: 'x.xxx.x.x.xxx.x.' },
    ],
    bass: 'x...x.x.x...x.x.', guitar: 'x..x..x.x..x..x.', palm: 0,
  },
};

// Entry threshold + base gain per stem kind (vertical layering by "intensity")
export const STEM_KINDS = {
  drums:   { entry: -0.12, gain: 0.90, pan: 0 },   // negative: fully in at intensity 0
  bass:    { entry: 0.12, gain: 0.80, pan: 0 },
  rhythm:  { entry: 0.28, gain: 0.70, pan: -0.35 },
  keys:    { entry: 0.40, gain: 0.50, pan: 0.20 },
  vocals:  { entry: 0.50, gain: 0.60, pan: 0 },
  backing: { entry: 0.62, gain: 0.35, pan: 0.15 },
  lead:    { entry: 0.72, gain: 0.50, pan: 0.35 },
};

// ---------------------------------------------------------------------------
export function composePlan(band, opts = {}) {
  const seed = opts.seed ?? band.seed ?? 1;
  const bars = opts.bars ?? 8;
  const st = STYLES[band.style];
  if (!st) throw new Error('Unknown style: ' + band.style);
  const members = band.members.filter((m) => m.active !== false);
  const rng = mulberry32(seed);                       // song-level choices only
  const bpm = Math.round(lerp(st.bpm[0], st.bpm[1], rng()));
  const root = st.keys[Math.floor(rng() * st.keys.length)];
  const prog = st.progs[Math.floor(rng() * st.progs.length)];
  const scale = SCALES[st.scale];
  const total = bars * STEPS_PER_BAR;
  const stepDur = 60 / bpm / 4;

  const skills = members.map((m) => m.skill);
  const mean = skills.reduce((a, b) => a + b, 0) / Math.max(1, skills.length);
  const min = skills.length ? Math.min(...skills) : 0;
  const cohesion = clamp((0.5 * mean + 0.3 * min) / 100 + 0.2 * (band.chemistry ?? 0.5), 0, 1);

  const shared = walk(mulberry32(seed ^ 0x51ed), total, 0.004); // whole-band tempo flex (s)
  const chordRoot = (bar) => root + prog[bar % prog.length];

  // Shared melodic material, seeded by SONG not member (so skill never rewrites the song)
  const melody = makeMelody(mulberry32(seed ^ 0xa11ce), bars, root, scale, chordRoot);
  const leadLine = makeLead(mulberry32(seed ^ 0x1ead), bars, scale, chordRoot);

  const count = {};
  const stems = [];
  const stats = {};
  for (const m of members) {
    const idx = (count[m.role] = (count[m.role] ?? 0) + 1) - 1;
    const kind = stemKind(m.role, idx);
    const ideal = idealPart(kind, { st, bars, seed, chordRoot, melody, leadLine, scale, root, member: m });
    const { events, report } = perform(ideal, m, { seed, total, stepDur, cohesion, st, bars, kind });
    stats[m.id] = report;
    const k = STEM_KINDS[kind];
    stems.push({
      id: m.id, kind, role: m.role, skill: m.skill,
      entry: k.entry, gain: k.gain, pan: k.pan,
      drive: kind === 'rhythm' ? clamp(st.dist + (m.flair ?? 50) / 100 * 0.1, 0, 1)
           : kind === 'bass' ? st.dist * 0.35 : kind === 'lead' ? st.dist * 0.6 : 0,
      events,
    });
  }

  return {
    version: PLAN_VERSION, seed, style: band.style, bars, bpm, root, scale: st.scale,
    progression: prog, cohesion: +cohesion.toFixed(3), swing: st.swing, stepDur,
    stems, stats,
  };
}

function stemKind(role, idx) {
  if (role === 'guitar') return idx === 0 ? 'rhythm' : 'lead';
  if (role === 'vocals') return idx === 0 ? 'vocals' : 'backing';
  return role; // drums, bass, keys
}

// ---- COMPOSITION: ideal parts, no mistakes ---------------------------------
function idealPart(kind, c) {
  const { st, bars, chordRoot } = c;
  const ev = [];
  const hit = (s, o) => ev.push({ s, ...o });
  if (kind === 'drums') {
    const r = mulberry32(c.seed ^ 0xd7a);
    let pat = st.drums[r() < 0.5 ? 0 : 1];
    if (c.member.skill < 55 && st.drums[0]) pat = st.drums[0];      // simpler beat if unskilled
    for (let b = 0; b < bars; b++) {
      const fillBar = b % 4 === 3;
      for (let i = 0; i < 16; i++) {
        const s = b * 16 + i;
        if (fillBar && i >= 12) continue;                           // fill replaces the groove
        if (pat.k[i] === 'x') hit(s, { drum: 'k', v: 0.9 });
        if (pat.s[i] === 'x') hit(s, { drum: 's', v: 0.85 });
        if (pat.h[i] === 'x') hit(s, { drum: 'h', v: i % 4 === 0 ? 0.62 : 0.45 });
        if (pat.h[i] === 'o') hit(s, { drum: 'o', v: 0.55 });
      }
      if (b % 4 === 0) hit(b * 16, { drum: 'c', v: 0.8 });
      if (fillBar) {                                                 // fill, density scales with skill
        const dens = lerp(0.45, 1, c.member.skill / 100);
        const lanes = ['s', 't1', 't2', 's'];
        for (let i = 12; i < 16; i++) {
          if (r() < dens) hit(b * 16 + i, { drum: lanes[i - 12], v: 0.7 + 0.04 * (i - 12) });
          else if (i === 12) hit(b * 16 + i, { drum: 's', v: 0.8 });
        }
      }
    }
  } else if (kind === 'bass') {
    const r = mulberry32(c.seed ^ 0xba55);
    for (let b = 0; b < bars; b++) for (let i = 0; i < 16; i++) {
      if (st.bass[i] !== 'x') continue;
      let n = chordRoot(b) - 12;
      const roll = r(), fl = (c.member.flair ?? 50) / 100;
      if (roll < fl * 0.18) n += 7; else if (roll < fl * 0.3) n += 12;
      hit(b * 16 + i, { n, d: st.palm > 0.5 ? 1 : 2, v: i % 4 === 0 ? 0.9 : 0.72 });
    }
  } else if (kind === 'rhythm') {
    const r = mulberry32(c.seed ^ 0x6a17);
    for (let b = 0; b < bars; b++) for (let i = 0; i < 16; i++) {
      if (st.guitar[i] !== 'x') continue;
      const rt = chordRoot(b);
      hit(b * 16 + i, { n: [rt, rt + 7, rt + 12], d: 2, v: i === 0 ? 0.95 : 0.78, pm: i !== 0 && r() < st.palm });
    }
  } else if (kind === 'lead') {
    for (const e of c.leadLine) hit(e.s, { n: e.n, d: e.d, v: e.v });
  } else if (kind === 'keys') {
    for (let b = 0; b < bars; b++) {
      const rt = chordRoot(b) + 12, tr = [rt, rt + st.third, rt + 7];
      if (st === STYLES.pop || st === STYLES.indie) {
        for (let i = 0; i < 16; i += 2) hit(b * 16 + i, { n: tr[(i / 2) % 3], d: 2, v: 0.55 });
      } else hit(b * 16, { n: tr, d: 16, v: 0.6 });
    }
  } else if (kind === 'vocals') {
    for (const e of c.melody) hit(e.s, { n: e.n, d: e.d, v: e.v });
  } else if (kind === 'backing') {
    for (const e of c.melody) hit(e.s, { n: e.n + c.st.third + 0, d: e.d, v: e.v * 0.9 });
  }
  return ev;
}

function makeMelody(r, bars, root, scale, chordRoot) {
  const out = []; let deg = 2;
  for (let b = 0; b < bars; b++) {
    if (b % 4 === 3 && r() < 0.6) continue;                         // breath
    const slots = [0, 4, 6, 8, 12].filter(() => r() < 0.75);
    for (const i of slots) {
      deg = clamp(deg + Math.round(gauss(r) * 1.4), 0, scale.length * 2 - 1);
      const oct = Math.floor(deg / scale.length), pc = scale[deg % scale.length];
      out.push({ s: b * 16 + i, n: root + 24 + oct * 12 + pc, d: 2 + Math.floor(r() * 3), v: 0.75 });
    }
  }
  return out;
}
function makeLead(r, bars, scale, chordRoot) {
  const out = [];
  for (let b = 0; b < bars; b++) {
    if (r() > 0.65) continue;
    const n = 3 + Math.floor(r() * 3);
    let deg = Math.floor(r() * scale.length);
    for (let k = 0; k < n; k++) {
      deg = clamp(deg + Math.round(gauss(r) * 1.2), 0, scale.length * 2 - 1);
      const oct = Math.floor(deg / scale.length);
      out.push({ s: b * 16 + 2 + k * 2 + (r() < 0.3 ? 1 : 0), n: chordRoot(b) + 24 + oct * 12 + scale[deg % scale.length], d: 2, v: 0.7 });
    }
  }
  return out;
}

// ---- PERFORMANCE: skill turns ideal into actual -----------------------------
function perform(ideal, m, c) {
  const rngM = mulberry32(c.seed ^ hashStr(m.id));                  // member-local randomness
  const sk = clamp(m.skill / 100, 0, 1);
  const jit = lerp(0.028, 0.002, sk);
  const personal = walk(rngM, c.total, lerp(0.022, 0, c.cohesion));
  const velVar = lerp(0.22, 0.05, sk);
  const pWrong = lerp(0.12, 0, Math.pow(sk, 0.7));
  const pFumble = lerp(0.10, 0, sk);
  const pDropBar = lerp(0.14, 0, Math.min(1, sk * 1.6));
  const droppedBars = new Set();
  if (c.kind !== 'drums') for (let b = 1; b < c.bars; b++) if (rngM() < pDropBar) droppedBars.add(b);
  const shared = walk(mulberry32(c.seed ^ 0x51ed), c.total, 0.004);
  const events = [];
  const report = { ideal: ideal.length, played: 0, dropped: 0, wrong: 0, droppedBars: [...droppedBars] };
  const pitched = c.kind !== 'drums';
  for (const e of ideal) {
    const bar = Math.floor(e.s / 16);
    if (droppedBars.has(bar)) { report.dropped++; continue; }
    if (rngM() < pFumble) { report.dropped++; continue; }
    const o = { ...e };
    const swing = e.s % 2 === 1 ? c.st.swing * c.stepDur : 0;
    o.off = +(shared[e.s] + personal[e.s] + gauss(rngM) * jit + swing).toFixed(5);
    o.v = +clamp(e.v * (1 + gauss(rngM) * velVar), 0.15, 1).toFixed(3);
    if (pitched && o.n !== undefined && rngM() < pWrong) {
      const sh = rngM() < 0.5 ? -1 : 1;
      o.n = Array.isArray(o.n) ? o.n.map((x) => x + sh) : o.n + sh;
      o.wrong = true; report.wrong++;
    }
    if (c.kind === 'vocals' || c.kind === 'backing') o.det = +(gauss(rngM) * lerp(45, 3, sk)).toFixed(1);
    events.push(o); report.played++;
  }
  return { events, report };
}

// ---- Vertical layering --------------------------------------------------------
export function layerGains(plan, intensity) {
  const out = {};
  for (const s of plan.stems) out[s.id] = +(s.gain * smoothstep(s.entry, s.entry + 0.12, intensity)).toFixed(4);
  return out;
}

export function indexByStep(plan) {
  const total = plan.bars * STEPS_PER_BAR;
  const by = Array.from({ length: total }, () => []);
  for (const s of plan.stems) for (const e of s.events) by[e.s]?.push([s, e]);
  return by;
}

export function describePlan(plan) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${plan.style} · ${plan.bpm} bpm · key ${names[plan.root % 12]} (${plan.scale}) · cohesion ${plan.cohesion}`;
}
