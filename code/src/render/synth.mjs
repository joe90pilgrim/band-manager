// synth.mjs -- Web Audio renderer for a music plan (v1 or v2). No libraries.
// Round 2: retro voice pass, section-driven layering, endings, two vocal approaches.
// Lessons kept from round 1: FX on per-stem buses (built once), one shared noise buffer,
// every note is a few short-lived nodes with an envelope that ends at zero.

import { STEPS_PER_BAR } from '../../dist/gen/styles.mjs';
import { indexByStep, intensityAtBar, layerGains } from '../../dist/gen/layering.mjs';

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Default sound options. `kit: 'r1'` reproduces round 1 voices for A/B comparisons. */
export const DEFAULT_VOICES = { kit: 'r2', vocal: 'formant', guitar: 'r1' };

// Vowel formants (Hz) for a neutral voice: a e i o u
const VOWELS = [[730, 1090, 2440], [530, 1840, 2480], [300, 2200, 2900], [570, 840, 2410], [320, 870, 2240]];

/**
 * Mix: per-stem level for v2 plans (the renderer owns the mix, not the plan).
 * Tuned against the level targets in test/audio_test.py (drums are the reference).
 */
export const MIX = { drums: 1.0, bass: 0.18, rhythm: 0.17, keys: 3.3, vocals: 1.95, backing: 3.1, lead: 0.33 };
/** Per-style trims in dB on top of MIX (styles differ in density, so one table can't fit all). */
export const STYLE_TRIM_DB = {punk: {bass: -0.2, rhythm: -0.1, vocals: 1.2, lead: -0.5, keys: 0.7, backing: -3.6}, rock: {bass: 0.2, rhythm: 0.1, vocals: 1.2, lead: -0.5, keys: 1.1, backing: -1.6}, metal: {bass: 4.5, rhythm: 3.8, vocals: 3.1, lead: 0.6, keys: 3.8, backing: -1.7}, pop: {bass: 3.6, rhythm: 4.1, vocals: 2.8, lead: 11.0, keys: 1.7, backing: 0.2}, indie: {bass: 0.4, rhythm: 0.2, vocals: 0.7, lead: 3.3, keys: 0.8, backing: -2.9}};
const mixOf = (plan, s) => (plan.schema === 2 ? (MIX[s.kind] ?? 1) * Math.pow(10, (STYLE_TRIM_DB[plan.style]?.[s.kind] ?? 0) / 20) : 1);

/** Width of the layering fade. v1 plans used 0.12; v2 uses 0.08 (see styles.mts). */
const layerWidth = (plan) => (plan.schema === 2 ? 0.08 : 0.12);

export function createEngine(ctx, voices = DEFAULT_VOICES) {
  const V = { ...DEFAULT_VOICES, ...voices };
  const stat = { nodes: 0, notes: 0 };
  const mk = (type, ...a) => { stat.nodes++; return ctx[type](...a); };

  // master chain: gentle glue compressor, then a safety limiter
  const master = mk('createGain'); master.gain.value = V.kit === 'r1' ? 0.5 : 0.55;
  const comp = mk('createDynamicsCompressor');
  if (V.kit === 'r1') { comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; }
  else { comp.threshold.value = -10; comp.knee.value = 10; comp.ratio.value = 2.5; }
  comp.attack.value = 0.005; comp.release.value = 0.15;
  const lim = mk('createDynamicsCompressor');
  lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
  master.connect(comp); comp.connect(lim); lim.connect(ctx.destination);

  // shared resources
  const nbuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  { const d = nbuf.getChannelData(0); let x = 12345; for (let i = 0; i < d.length; i++) { x = (x * 1664525 + 1013904223) >>> 0; d[i] = x / 2147483648 - 1; } }
  const pulseWave = (duty) => {
    const n = 64, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    return ctx.createPeriodicWave(re, im);
  };
  const PULSE25 = pulseWave(0.25), PULSE50 = pulseWave(0.5);
  const setWave = (o, w) => { if (w === 'pulse25') o.setPeriodicWave(PULSE25); else if (w === 'square') o.setPeriodicWave(PULSE50); else o.type = w; };

  const noise = (t, dur, filterType, freq, q, peak, rel, bus) => {
    const src = mk('createBufferSource'); src.buffer = nbuf;
    const f = mk('createBiquadFilter'); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = mk('createGain');
    g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.001, t + rel);
    src.connect(f); f.connect(g); g.connect(bus);
    src.start(t, (t * 7.3) % 1.5); src.stop(t + Math.max(dur, rel) + 0.01);
  };
  const tone = (t, type, f0, f1, dur, peak, rel, bus) => {
    const o = mk('createOscillator'); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.5);
    const g = mk('createGain'); g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.001, t + rel);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + rel + 0.02);
  };
  // drums: unchanged from round 1 (Joe: "drums were the best")
  const drum = {
    k: (t, v, b) => { tone(t, 'sine', 160, 45, 0.12, v, 0.28, b); noise(t, 0.02, 'highpass', 2500, 0.7, v * 0.25, 0.015, b); },
    s: (t, v, b) => { noise(t, 0.2, 'bandpass', 1900, 0.8, v * 0.7, 0.17, b); tone(t, 'triangle', 200, 140, 0.05, v * 0.5, 0.1, b); },
    h: (t, v, b) => noise(t, 0.06, 'highpass', 7500, 0.7, v * 0.35, 0.04, b),
    o: (t, v, b) => noise(t, 0.3, 'highpass', 7000, 0.7, v * 0.35, 0.25, b),
    t1: (t, v, b) => tone(t, 'sine', 190, 110, 0.15, v * 0.8, 0.28, b),
    t2: (t, v, b) => tone(t, 'sine', 140, 80, 0.15, v * 0.8, 0.32, b),
    c: (t, v, b) => noise(t, 1.3, 'highpass', 4500, 0.5, v * 0.4, 1.2, b),
  };

  /** One oscillator note with an envelope that always ends at zero (no clicks). */
  function note(wave, t, midi, dur, peak, bus, o = {}) {
    const { det = 0, atk = 0.005, rel = 0.05, vib = 0, vibDelay = 0, scoop = 0, decay = 0, sustain = 1, fromMidi = null } = o;
    const osc = mk('createOscillator'); setWave(osc, wave); osc.detune.value = det;
    const f = mtof(midi);
    if (fromMidi !== null) { osc.frequency.setValueAtTime(mtof(fromMidi), t); osc.frequency.exponentialRampToValueAtTime(f, t + 0.04); }
    else if (scoop) { osc.frequency.setValueAtTime(f * Math.pow(2, -scoop / 1200), t); osc.frequency.exponentialRampToValueAtTime(f, t + 0.06); }
    else osc.frequency.value = f;
    const g = mk('createGain');
    const hold = Math.max(atk, dur - rel);
    // piecewise-linear envelope: attack, optional decay to sustain, hold, release to zero
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + atk);
    if (decay) {
      const dl = decay * 3;
      if (atk + dl < hold) { g.gain.linearRampToValueAtTime(peak * sustain, t + atk + dl); g.gain.linearRampToValueAtTime(peak * sustain, t + hold); }
      else g.gain.linearRampToValueAtTime(peak * (1 - (1 - sustain) * (hold - atk) / dl), t + hold);
    } else g.gain.linearRampToValueAtTime(peak, t + hold);
    g.gain.linearRampToValueAtTime(0, t + dur + rel);
    osc.connect(g); g.connect(bus);
    if (vib) {
      const l = mk('createOscillator'); l.frequency.value = 5.5;
      const lg = mk('createGain'); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(0, t + vibDelay); lg.gain.linearRampToValueAtTime(vib, t + vibDelay + 0.15);
      l.connect(lg); lg.connect(osc.detune); l.start(t); l.stop(t + dur + rel + 0.02);
    }
    osc.start(t); osc.stop(t + dur + rel + 0.02);
  }

  function curve(k) { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * k); } return c; }
  const chain = (nodes) => { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; };
  const filt = (type, freq, q = 0.7, gain = 0) => { const f = mk('createBiquadFilter'); f.type = type; f.frequency.value = freq; f.Q.value = q; f.gain.value = gain; return f; };

  // one bus per stem, built once per plan
  function buildBuses(plan) {
    const buses = {};
    const r1 = V.kit === 'r1';
    for (const s of plan.stems) {
      const input = mk('createGain'); let tail = input; const bus = { input, kind: s.kind };
      if (s.kind === 'rhythm' || s.kind === 'lead' || s.kind === 'bass') {
        const crunch = !r1 && V.guitar === 'crunch' && s.kind === 'rhythm';
        const lp = filt('lowpass', s.kind === 'bass' ? (r1 ? 900 : 1400) : crunch ? 2600 : 1800 + s.drive * 2200);
        const nodes = [tail];
        if (!r1 && s.kind !== 'bass') nodes.push(filt('highpass', 110));
        if (s.drive > 0.02) { const sh = mk('createWaveShaper'); sh.curve = curve(crunch ? 2 + s.drive * 12 : 2 + s.drive * 40); sh.oversample = '2x'; nodes.push(sh); }
        nodes.push(lp);
        if (crunch) nodes.push(filt('peaking', 450, 1, -4));
        tail = chain(nodes);
      }
      if (!r1 && s.kind === 'keys') tail = chain([tail, filt('lowpass', 2600)]);
      if (!r1 && s.kind === 'lead') {           // tracker-style echo on the lead
        const dl = mk('createDelay', 1); dl.delayTime.value = plan.stepDur * 3; const fb = mk('createGain'); fb.gain.value = 0.28;
        const wet = mk('createGain'); wet.gain.value = 0.35; const sum = mk('createGain');
        tail.connect(sum); tail.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(sum); tail = sum;
      }
      if (s.kind === 'vocals' || s.kind === 'backing') {
        if (r1) {
          const f1 = filt('peaking', 750, 4, 9), f2 = filt('peaking', 1250, 5, 7); tail = chain([tail, f1, f2]);
        } else if (V.vocal === 'formant') {
          // three parallel band-pass formants, retuned on every syllable
          // Wide-ish formants (low Q) so every pitch finds harmonics in each band, plus a
          // low-passed "chest" path so the fundamental never disappears (keeps notes even).
          const sum = mk('createGain'); sum.gain.value = 1.6;
          bus.formants = [[1, 2.5], [0.6, 4], [0.3, 6]].map(([g, q], i) => {
            const f = filt('bandpass', VOWELS[0][i], q); const fg = mk('createGain'); fg.gain.value = g;
            tail.connect(f); f.connect(fg); fg.connect(sum); return f;
          });
          const chest = filt('lowpass', 700, 0.7); const cg = mk('createGain'); cg.gain.value = 0.35;
          tail.connect(chest); chest.connect(cg); cg.connect(sum);
          tail = sum;
        } else {
          // chip voice: resonant low-pass "wah" opened on every syllable
          const lp = filt('lowpass', 900, 6); bus.wah = lp; tail = chain([tail, lp]);
        }
      }
      const pan = mk('createStereoPanner'); pan.pan.value = s.pan;
      const out = mk('createGain'); out.gain.value = 0;
      tail.connect(pan); pan.connect(out); out.connect(master);
      bus.out = out; bus.last = null;
      buses[s.id] = bus;
    }
    return buses;
  }

  function voiceNote(stem, e, t, dur, bus) {
    const isBacking = stem.kind === 'backing';
    const syl = e.syl ?? 0;
    const gap = e.end ? 0.09 : 0.035;                         // breath and syllable gaps
    const d = Math.max(0.06, dur - gap);
    if (V.vocal === 'formant' && bus.formants) {
      VOWELS[syl].forEach((f, i) => { bus.formants[i].frequency.setTargetAtTime(f, t, 0.02); });
      note('sawtooth', t, e.n, d, e.v * (isBacking ? 0.16 : 0.24), bus.input, { det: e.det, atk: 0.04, rel: 0.09, vib: isBacking ? 10 : 22, vibDelay: 0.16, scoop: isBacking ? 0 : 55 });
      if (!isBacking && syl % 2 === 1) noise(t, 0.03, 'highpass', 4000, 0.8, e.v * 0.08, 0.025, bus.input);   // consonant
      if (e.end && !isBacking) noise(t + d + 0.12, 0.2, 'bandpass', 1500, 0.6, 0.02, 0.18, bus.input);     // breath
    } else if (bus.wah) {
      const fr = bus.wah.frequency;
      fr.setTargetAtTime(500, t, 0.005); fr.setTargetAtTime(syl === 2 ? 2600 : 2000, t + 0.02, 0.03); fr.setTargetAtTime(1100, t + 0.15, 0.12);
      note('pulse25', t, e.n, d, e.v * (isBacking ? 0.12 : 0.2), bus.input, { det: e.det, atk: 0.02, rel: 0.07, vib: isBacking ? 12 : 30, vibDelay: 0.14, fromMidi: !isBacking && bus.last !== null && Math.abs(bus.last - e.n) <= 5 ? bus.last : null });
      if (!isBacking && syl % 2 === 1) noise(t, 0.02, 'highpass', 5000, 0.8, e.v * 0.07, 0.015, bus.input);
    }
    bus.last = e.n;
  }

  function play(stem, e, t, stepDur, bus) {
    stat.notes++;
    const v = e.v, dur = (e.d ?? 1) * stepDur;
    const ns = Array.isArray(e.n) ? e.n : [e.n];
    if (V.kit === 'r1') {
      switch (stem.kind) {
        case 'drums': (drum[e.drum] ?? drum.o)(t, v, bus.input); break;
        case 'bass': note('sawtooth', t, e.n, dur, v * 0.5, bus.input, { rel: 0.04 }); note('sine', t, e.n, dur, v * 0.4, bus.input, { rel: 0.04 }); break;
        case 'rhythm': for (const n of ns) note('sawtooth', t, n, e.pm ? dur * 0.45 : dur * 0.95, v * 0.22, bus.input, { det: 5, rel: 0.03 }); break;
        case 'lead': note('sawtooth', t, e.n, dur * 1.2, v * 0.28, bus.input, { vib: 12, rel: 0.08 }); break;
        case 'keys': for (const n of ns) note('triangle', t, n, dur, v * 0.22, bus.input, { atk: 0.04, rel: 0.2 }); break;
        case 'vocals': case 'backing': note('sawtooth', t, e.n, dur, v * 0.3, bus.input, { det: e.det, atk: 0.03, rel: 0.1, vib: 18 }); break;
      }
      return;
    }
    const long = (e.d ?? 1) >= 12;                               // final chords ring out
    switch (stem.kind) {
      case 'drums': (drum[e.drum] ?? drum.o)(t, v, bus.input); break;   // v3 ride ('r') falls back to open hat
      case 'bass':
        note('square', t, e.n, dur * 0.9, v * 0.42, bus.input, { rel: long ? 1.2 : 0.03, decay: 0.08, sustain: 0.65 });
        note('sine', t, e.n, dur * 0.9, v * 0.5, bus.input, { rel: long ? 1.2 : 0.03 });
        break;
      case 'rhythm': {
        const len = e.pm ? dur * 0.4 : dur * 0.95;
        const notes = V.guitar === 'crunch' ? ns.slice(0, 2) : ns;
        for (const n of notes) note('sawtooth', t, n, len, v * 0.22, bus.input, { det: 6, rel: long ? 1.5 : 0.03, decay: long ? 0.6 : 0, sustain: 0.5 });
        if (V.guitar === 'crunch') note('sawtooth', t, ns[0], len, v * 0.15, bus.input, { det: -9, rel: long ? 1.5 : 0.03 });
        break;
      }
      case 'lead': note('square', t, e.n, dur * 1.1, v * 0.2, bus.input, { vib: 18, vibDelay: 0.1, rel: long ? 1.2 : 0.06, fromMidi: bus.last !== null && Math.abs(bus.last - e.n) <= 3 ? bus.last : null }); bus.last = e.n; break;
      case 'keys': for (const n of ns) note('pulse25', t, n, dur, v * 0.13, bus.input, { atk: 0.008, rel: long ? 1.5 : 0.12, decay: 0.15, sustain: 0.55 }); break;
      case 'vocals': case 'backing': voiceNote(stem, e, t, dur, bus); break;
    }
  }

  function scheduleStep(plan, index, buses, step, t0) {
    for (const [stem, e] of index[step]) {
      const t = t0 + step * plan.stepDur + (e.off ?? 0);
      play(stem, e, Math.max(t, 0), plan.stepDur, buses[stem.id]);
    }
  }

  /** Ramp every stem bus towards the gains for `intensity`, starting at `when`. */
  function applyLayers(plan, buses, intensity, when, tc = 0.08) {
    const g = layerGains(plan, intensity, layerWidth(plan));
    for (const s of plan.stems) { const p = buses[s.id].out.gain; p.cancelScheduledValues(when); p.setTargetAtTime(g[s.id] * mixOf(plan, s), when, tc); }
  }
  return { ctx, stat, buildBuses, scheduleStep, applyLayers, master };
}

// ---- Live player: lookahead scheduler -----------------------------------------------
export class LivePlayer {
  /** @param engine optional factory (ctx) => engine, e.g. the sample engine; default is the synth */
  constructor(ctx, voices, engine = null) {
    this.ctx = ctx; this.voices = voices; this.engine = engine ? engine(ctx) : createEngine(ctx, voices);
    this.intensity = { mode: 'section' }; this.loop = false;
    this.cur = null; this.pending = null; this.timer = null; this.onstep = null; this.onend = null; this.lastI = null;
  }
  _load(plan) {
    this.cur = { plan, index: indexByStep(plan), buses: this.engine.buildBuses(plan) };
    this.lastI = null;
  }
  _layersFor(bar, when) {
    const p = this.cur.plan, x = intensityAtBar(p, bar, this.intensity);
    if (x !== this.lastI) { this.engine.applyLayers(p, this.cur.buses, x, Math.max(this.ctx.currentTime, when - 0.15)); this.lastI = x; }
  }
  start(plan) {
    this.stop(); this._load(plan);
    this.step = 0; this.next = this.ctx.currentTime + 0.12; this._layersFor(0, this.next);
    this.timer = setInterval(() => this._tick(), 25);
  }
  /** Queue a new plan. Same song: swaps at the next bar and keeps the position. New song: restarts. */
  setPlan(plan) { this.pending = plan; }
  setIntensity(mode) { this.intensity = mode; this.lastI = null; }
  _tick() {
    const lookahead = 0.15;
    while (this.timer && this.next < this.ctx.currentTime + lookahead) {
      const { plan, index, buses } = this.cur;
      const total = plan.bars * STEPS_PER_BAR, endStep = plan.endStep ?? total;
      if (this.step % STEPS_PER_BAR === 0) {
        if (this.pending) {
          const p = this.pending, old = this.cur.buses, same = p.seed === plan.seed && p.style === plan.style && p.bars === plan.bars;
          this.pending = null; this._load(p); if (!same) this.step = 0;
          setTimeout(() => Object.values(old).forEach((b) => b.out.disconnect()), 4000);
          continue;
        }
        this._layersFor(this.step / STEPS_PER_BAR, this.next);
      }
      this.engine.scheduleStep(this.cur.plan, this.cur.index, this.cur.buses, this.step, this.next - this.step * plan.stepDur);
      if (this.onstep) this.onstep(this.step, this.next);
      this.next += plan.stepDur; this.step++;
      if (this.step > endStep || this.step >= total) {
        if (this.loop) { this.step = 0; this.next += plan.schema === 2 ? 2.0 : 0; }       // v2: let the ending ring before looping
        else { const t = this.next; this.stop(); if (this.onend) setTimeout(() => this.onend(), Math.max(0, (t - this.ctx.currentTime) * 1000 + 2000)); }
      }
    }
  }
  stop() { clearInterval(this.timer); this.timer = null; }
}

// ---- Offline render (tests and "download WAV") ----------------------------------------
/**
 * @param plan v1 or v2 plan
 * @param o.intensity {mode:'section'} or {mode:'manual', value}; a plain number means manual
 * @param o.fromBar/toBar render a slice (bars) of the song
 */
export async function renderOffline(plan, o = {}) {
  const { loops = 1, only = null, sampleRate = 44100, voices = DEFAULT_VOICES, tail = 2.5 } = o;
  let mode = o.intensity ?? { mode: 'section' };
  if (typeof mode === 'number') mode = { mode: 'manual', value: mode };
  const total = plan.bars * STEPS_PER_BAR;
  const fromStep = (o.fromBar ?? 0) * STEPS_PER_BAR;
  const toStep = Math.min(total, o.toBar !== undefined ? o.toBar * STEPS_PER_BAR : total);
  const span = (toStep - fromStep) * plan.stepDur;
  const dur = loops * span + tail;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * sampleRate), sampleRate);
  const engine = o.engine ? o.engine(ctx) : createEngine(ctx, voices);
  const p = only ? { ...plan, stems: plan.stems.filter((s) => only.includes(s.id)) } : plan;
  const index = indexByStep(p), buses = engine.buildBuses(p);
  // layering automation: set the first value, then ramp at each bar where intensity changes
  const width = layerWidth(p);
  for (let l = 0; l < loops; l++) {
    const t0 = l * span - fromStep * p.stepDur;
    let last = null;
    for (let st = fromStep; st < toStep; st += STEPS_PER_BAR) {
      const x = intensityAtBar(p, st / STEPS_PER_BAR, mode);
      if (x === last) continue;
      const when = t0 + st * p.stepDur;
      if (last === null && l === 0) { if (engine.setLayers) engine.setLayers(p, buses, x, 0); else { const g = layerGains(p, x, width); for (const s of p.stems) buses[s.id].out.gain.setValueAtTime(g[s.id] * mixOf(p, s), 0); } }
      else engine.applyLayers(p, buses, x, Math.max(0, when - 0.15));
      last = x;
    }
  }
  // Schedule in 2-second chunks using suspend(): creating every note up front makes Chrome
  // process thousands of not-yet-started nodes on every block (render time grew ~quadratically).
  const jobs = [];
  for (let l = 0; l < loops; l++) for (let st = fromStep; st < toStep; st++) jobs.push([st, l * span - fromStep * p.stepDur]);
  const startOf = ([st, t0]) => t0 + st * p.stepDur;
  let ji = 0;
  const CHUNK = 2;
  const pump = (until) => { while (ji < jobs.length && startOf(jobs[ji]) < until) { engine.scheduleStep(p, index, buses, jobs[ji][0], jobs[ji][1]); ji++; } };
  pump(CHUNK + 0.5);
  for (let t = CHUNK; t < dur - 0.01; t += CHUNK) {
    const at = t;
    ctx.suspend(at).then(() => { pump(at + CHUNK + 0.5); ctx.resume(); });
  }
  const buf = await ctx.startRendering();
  return { buf, stat: engine.stat, seconds: dur, musicalSeconds: loops * span };
}

export function toWav(buf) {
  const n = buf.length, ch = buf.numberOfChannels, sr = buf.sampleRate, out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true);
  out.setUint16(22, ch, true); out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  w(36, 'data'); out.setUint32(40, n * ch * 2, true);
  const d = [...Array(ch)].map((_, c) => buf.getChannelData(c)); let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const x = Math.max(-1, Math.min(1, d[c][i])); out.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true); o += 2; }
  return new Blob([out], { type: 'audio/wav' });
}
