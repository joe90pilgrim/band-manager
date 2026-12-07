// sampler.mjs -- round 3 sample-based engine (sample + Web Audio hybrid).
// Same interface as the synth engine (buildBuses, scheduleStep, applyLayers, setLayers), so the
// live player and offline renderer can use either. Notes play recorded/modelled one-shots
// from a versioned sample bank; amps, EQ, compression and reverb are Web Audio on per-stem
// buses (built once per plan). Mix levels live here, never in the plan.

import { STEPS_PER_BAR } from '../../dist/gen/styles.mjs';
import { layerGains } from '../../dist/gen/layering.mjs';

/** Per-stem levels for the sample engine, and per-style trims in dB (calibrated by test/calibrate_mix3.py). */
export const MIX3 = { drums: 1.0, bass: 0.9, rhythm: 0.55, keys: 0.5, vocals: 1.0, backing: 0.5, lead: 0.5 };
export const STYLE_TRIM3_DB = {punk: {bass: 8.6, rhythm: 3.6, vocals: 6.6, lead: 11.5, keys: 10.6, backing: 8.7}, rock: {bass: 3.8, rhythm: 3.3, vocals: 5.5, lead: 14.8, keys: 5.4, backing: 7.4}, metal: {bass: 10.6, rhythm: 8.2, vocals: 7.8, lead: 12.7, keys: 11.1, backing: 9.2}, pop: {bass: 6.3, rhythm: 7.6, vocals: 6.8, lead: 29.9, keys: 10.0, backing: 8.1}, indie: {bass: 2.8, rhythm: 7.8, vocals: 6.6, lead: 18.9, keys: 15.5, backing: 7.0}};
const VOWEL = 'aeiou';
/** Chrome's DynamicsCompressor look-ahead (measured: 6 ms). Safari's is not verified. */
export const COMP_LOOKAHEAD = 0.006;
const BUS_COMPS = 1;   // the most compressors any stem bus has; others are delayed to match
const WIDTH = (plan) => (plan.schema === 2 ? 0.08 : 0.12);
const mixOf = (plan, s) => (MIX3[s.kind] ?? 1) * Math.pow(10, (STYLE_TRIM3_DB[plan.style]?.[s.kind] ?? 0) / 20);

const RC = Float32Array.from({ length: 64 }, (_, i) => 0.5 * (1 + Math.cos((Math.PI * i) / 63)));
const releaseCurve = (peak) => RC.map((x) => x * peak);

/** Deterministic round-robin choice: the same plan always picks the same take. */
export function pickRR(step, salt, n) { let h = (step * 2654435761 + salt * 40503) >>> 0; h = (h ^ (h >>> 15)) >>> 0; return h % n; }   // >>> 0: XOR returns a signed int (was a bug: negative index, silent hits)

/** Decode every file of a bank. getBytes(fileId, format) -> ArrayBuffer. Returns { manifest, buffers, ms, bytes, decodedBytes }. */
export async function loadBank(ctx, manifest, getBytes, format = 'opus') {
  const t0 = performance.now(); const buffers = {}; let bytes = 0, decodedBytes = 0;
  await Promise.all(Object.keys(manifest.files).map(async (fid) => {
    const ab = await getBytes(fid, format); bytes += ab.byteLength;
    const buf = await ctx.decodeAudioData(ab); buffers[fid] = buf; decodedBytes += buf.length * buf.numberOfChannels * 4;
  }));
  return { manifest, buffers, format, ms: performance.now() - t0, bytes, decodedBytes, ref: `${manifest.bankId}@${manifest.version}` };
}

/** A shared room reverb impulse (generated, so it ships as code, not audio). */
function makeIR(ctx, seconds = 1.6) {
  const n = Math.floor(ctx.sampleRate * seconds), ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c); let x = 1234 + c * 999, lp = 0;
    for (let i = 0; i < n; i++) { x = (x * 1664525 + 1013904223) >>> 0; const w = x / 2147483648 - 1; lp += 0.35 * (w - lp); d[i] = lp * Math.pow(1 - i / n, 2.2) * (i < 200 ? i / 200 : 1); }
  }
  return ir;
}
function curve(k, asym = 0) { const n = 2048, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * (x + asym)) - Math.tanh(k * asym); } return c; }

export function createSampleEngine(ctx, bank, opts = {}) {
  const stat = { nodes: 0, notes: 0 };
  const M = bank.manifest, B = bank.buffers;
  let comps = 0;   // compressors on the current bus (each adds Chrome's fixed 6 ms look-ahead)
  const mk = (type, ...a) => { stat.nodes++; if (type === 'createDynamicsCompressor') comps++; return ctx[type](...a); };
  const filt = (type, f, q = 0.7, g = 0) => { const x = mk('createBiquadFilter'); x.type = type; x.frequency.value = f; x.Q.value = q; x.gain.value = g; return x; };
  const chain = (...ns) => { for (let i = 0; i < ns.length - 1; i++) ns[i].connect(ns[i + 1]); return ns[ns.length - 1]; };
  const gainNode = (v) => { const g = mk('createGain'); g.gain.value = v; return g; };

  // master: glue compressor and limiter
  const master = gainNode(0.3);   // headroom: the glue compressor should breathe, not flatten the sections
  const comp = mk('createDynamicsCompressor'); comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 2.5; comp.attack.value = 0.01; comp.release.value = 0.2;
  const lim = mk('createDynamicsCompressor'); lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
  // final safety soft-clip: the limiter's 6 ms lookahead lets the odd transient through
  const safety = mk('createWaveShaper'); safety.curve = (() => { const n = 4096, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 4 - 2; c[i] = Math.abs(x) < 0.85 ? x : Math.sign(x) * (0.85 + 0.12 * Math.tanh((Math.abs(x) - 0.85) / 0.12)); } return c; })();
  chain(master, comp, lim, safety, ctx.destination);
  const verb = mk('createConvolver'); verb.buffer = makeIR(ctx); const verbOut = gainNode(0.5); chain(verb, verbOut, master);

  function amp(name, input) {
    switch (name) {
      case 'hiGain': { const sh = mk('createWaveShaper'); sh.curve = curve(1, 0.05); sh.oversample = '4x';
        return chain(input, filt('highpass', 120), filt('peaking', 900, 0.8, 6), gainNode(30), sh, filt('lowpass', 6500), filt('peaking', 420, 1, -7), filt('lowpass', 4800, 0.9), filt('peaking', 3000, 1.2, -3), gainNode(0.5)); }
      case 'fuzz': { const sh = mk('createWaveShaper'); sh.curve = curve(1, 0.25); sh.oversample = '4x';
        return chain(input, filt('highpass', 80), gainNode(18), sh, filt('lowpass', 4200), filt('peaking', 800, 1, 3), filt('peaking', 3000, 1.2, -3), gainNode(0.6)); }
      case 'crunch': { const sh = mk('createWaveShaper'); sh.curve = curve(1, 0.1); sh.oversample = '4x';
        return chain(input, filt('highpass', 90), gainNode(6), sh, filt('lowpass', 5500), filt('peaking', 3000, 1.2, -3), gainNode(0.8)); }
      case 'clean': { const c = mk('createDynamicsCompressor'); c.threshold.value = -20; c.ratio.value = 4;
        const out = chain(input, filt('highpass', 100), c, filt('peaking', 3000, 1.2, -2));
        const dl = mk('createDelay', 0.05); dl.delayTime.value = 0.012; const lfo = mk('createOscillator'); lfo.frequency.value = 0.8; const lg = gainNode(0.003); lfo.connect(lg); lg.connect(dl.delayTime); lfo.start();
        const sum = gainNode(1.2); out.connect(sum); out.connect(dl); dl.connect(gainNode(0.6)).connect(sum); return sum; }
      case 'jangle': { const c = mk('createDynamicsCompressor'); c.threshold.value = -18; c.ratio.value = 3;
        return chain(input, filt('highpass', 140), c, filt('highshelf', 5000, 0.7, 5), filt('peaking', 3000, 1.2, -2), gainNode(1.2)); }
      case 'grind': { const sh = mk('createWaveShaper'); sh.curve = curve(1); sh.oversample = '2x'; const dry = gainNode(0.7), sum = gainNode(1);
        input.connect(dry); dry.connect(sum); chain(input, filt('highpass', 200), gainNode(4), sh, filt('lowpass', 3000), gainNode(0.25), sum); return chain(sum, filt('highpass', 40)); }
      default: { const c = mk('createDynamicsCompressor'); c.threshold.value = -18; c.ratio.value = 3; return chain(input, filt('lowpass', 2600), c); }
    }
  }

  function buildBuses(plan) {
    const S = M.styles[plan.style] ?? M.styles.rock;
    const buses = {};
    for (const s of plan.stems) {
      comps = 0;
      const input = gainNode(1); let tail = input; const bus = { input, kind: s.kind, inst: S[s.kind], last: null, lastRate: null };
      if (s.kind === 'rhythm' || s.kind === 'lead') {
        const dist = S.amp === 'hiGain' || S.amp === 'fuzz' || S.amp === 'crunch';
        if (s.kind === 'rhythm' && dist) {               // double-tracked: two takes panned hard left and right
          const L = gainNode(1), R = gainNode(1); bus.inputR = R;
          const pl = mk('createStereoPanner'); pl.pan.value = -0.8; const pr = mk('createStereoPanner'); pr.pan.value = 0.8;
          const sum = gainNode(1); chain(amp(S.amp, L), pl, sum); chain(amp(S.amp, R), pr, sum);
          bus.input = L; tail = sum; bus.wide = true;
        } else tail = amp(S.amp, input);
      } else if (s.kind === 'bass') tail = amp(S.bassAmp, input);
      else if (s.kind === 'vocals' || s.kind === 'backing') {
        const c = mk('createDynamicsCompressor'); c.threshold.value = -26; c.ratio.value = 4; c.attack.value = 0.005; c.release.value = 0.12; c.knee.value = 6;
        tail = chain(input, filt('highpass', 160), c, filt('peaking', 350, 1, -4), filt('peaking', 2800, 0.8, 12), filt('highshelf', 5000, 0.7, 4));   // presence: the voice samples are dark
      } else if (s.kind === 'drums') {
        const c = mk('createDynamicsCompressor'); c.threshold.value = -14; c.ratio.value = 3; c.attack.value = 0.003; c.release.value = 0.1;
        tail = chain(input, c);
      } else if (s.kind === 'keys') tail = chain(input, filt('highpass', 120), filt('peaking', 3000, 1.2, -2));
      if (s.kind === 'rhythm' || s.kind === 'keys' || s.kind === 'lead' || s.kind === 'backing') {
        // "make room for the singer": a presence dip the vocal part opens and closes (see duck())
        bus.carve = filt('peaking', 2600, 0.6, -1); tail = chain(tail, bus.carve);
      }
      if (opts.bypassAmps && s.kind === 'bass') { tail = input; comps = 0; }
      // Align every stem to the same latency: a bus with fewer compressors gets a matching delay.
      const lag = (BUS_COMPS - Math.min(BUS_COMPS, comps / (bus.wide ? 2 : 1))) * COMP_LOOKAHEAD;
      if (lag > 0) { const dl = mk('createDelay', 0.1); dl.delayTime.value = lag; tail = chain(tail, dl); }
      const pan = mk('createStereoPanner'); pan.pan.value = bus.wide ? 0 : s.pan;
      const out = gainNode(0); tail.connect(pan); pan.connect(out); out.connect(master);
      const send = { vocals: 0.28, backing: 0.45, lead: 0.25, keys: 0.2, drums: 0.08 }[s.kind] ?? 0;
      if (send) { const sg = gainNode(send); out.connect(sg); sg.connect(verb); }
      bus.out = out; buses[s.id] = bus;
    }
    return buses;
  }

  function zoneFor(zones, n) { for (const z of zones) if (n >= z.lo && n <= z.hi) return z; return zones[zones.length - 1]; }
  /** One sample voice with an envelope that always closes to zero (no clicks). */
  function voice(fid, t, rate, dur, peak, dest, o = {}) {
    const buf = B[fid]; if (!buf) return null;
    const src = mk('createBufferSource'); src.buffer = buf; src.playbackRate.value = rate;
    const lead = Math.min(0.04, (M.files[fid]?.onset ?? 0) / rate);   // start early so the audible onset lands on the beat
    t = Math.max(0, t - lead); if (lead) dur += lead;
    if (o.detune) src.detune.value = o.detune;
    const g = mk('createGain'); const atk = o.atk ?? 0.003, rel = o.rel ?? 0.06;
    const len = Math.min(dur, buf.duration / rate - rel);
    // attack ramp, hold, then a raised-cosine release: no corner at either end of the fade
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.setValueAtTime(peak, t + Math.max(atk, len) - 0.0001);
    g.gain.setValueCurveAtTime(releaseCurve(peak), t + Math.max(atk, len), rel);
    src.connect(g); g.connect(dest); src.start(t); src.stop(t + Math.max(atk, len) + rel + 0.02);
    return src;
  }
  function vibrato(src, t, dur, depth, delay = 0.18) {
    if (!src || dur < 0.25) return;
    const l = mk('createOscillator'); l.frequency.value = 5.3; const lg = mk('createGain');
    lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(0, t + delay); lg.gain.linearRampToValueAtTime(depth, t + delay + 0.2);
    l.connect(lg); lg.connect(src.detune); l.start(t); l.stop(t + dur + 0.2);
  }

  function play(plan, stem, e, t, bus, idx) {
    stat.notes++;
    const sd = plan.stepDur, dur = (e.d ?? 1) * sd, v = e.v, ns = Array.isArray(e.n) ? e.n : [e.n];
    const I = M.instruments, S = M.styles[plan.style] ?? M.styles.rock;
    const ring = (e.d ?? 1) >= 12 ? 1.6 : 0;
    switch (stem.kind) {
      case 'drums': {
        const kit = I[S.drums].map; const list = kit[e.drum] ?? kit.o;
        voice(list[pickRR(e.s, e.drum.charCodeAt(0), list.length)], t, 1, 3, v, bus.input, { atk: 0.0005, rel: 0.05 });
        break;
      }
      case 'bass': { const z = zoneFor(I.bass.zones, e.n); voice(z.file, t, Math.pow(2, (e.n - z.root) / 12), dur * 0.95 + ring, v * 0.9, bus.input, { rel: 0.05 }); break; }
      case 'rhythm': case 'lead': {
        const inst = e.pm ? I.gtr_pm : I.gtr; const lead = stem.kind === 'lead';
        for (const n of ns) {
          const z = zoneFor(inst.zones, n), rate = Math.pow(2, (n - z.root) / 12), len = e.pm ? Math.min(dur, 0.25) : dur * 0.98 + ring;
          const src = voice(z.file, t, rate, len, v * (lead ? 0.8 : 0.5), bus.input, { rel: e.pm ? 0.02 : 0.05 });
          if (lead) vibrato(src, t, len, 18, 0.12);
          if (bus.inputR) voice(z.file, t + 0.011, rate, len, v * 0.5, bus.inputR, { rel: e.pm ? 0.02 : 0.05, detune: 7 });
        }
        break;
      }
      case 'keys': {
        const inst = I[S.keys];
        for (const n of ns) { const z = zoneFor(inst.zones, n); voice(z.file, t, Math.pow(2, (n - z.root) / 12), dur + ring, v * 0.45, bus.input, { atk: S.keys === 'pad' ? 0.15 : 0.004, rel: S.keys === 'piano' ? 0.25 : 0.12 }); }
        break;
      }
      case 'vocals': case 'backing': {
        const backing = stem.kind === 'backing', vw = VOWEL[e.syl ?? 0] ?? 'a';
        const zones = I.voice.vowels[vw], z = zoneFor(zones, e.n), rate = Math.pow(2, (e.n - z.root) / 12);
        const gap = e.end ? 0.1 : 0.04, len = Math.max(0.08, dur - gap);
        // wordless syllables: "na" / "no" get a nasal onset, "hey" an h, others start on the vowel
        if (!backing && (e.syl === 0 || e.syl === 3) && idx % 2 === 1) voice(I.consonants.map.n, Math.max(0, t - 0.035), 1, 0.05, v * 0.6, bus.input, { atk: 0.005, rel: 0.02 });
        if (!backing && e.syl === 1) voice(I.consonants.map.h, Math.max(0, t - 0.03), 1, 0.05, v * 0.5, bus.input, { atk: 0.003, rel: 0.02 });
        const takes = backing ? [[-9, -1], [9, 1]] : [[0, 0]];
        for (const [det, side] of takes) {
          const dest = side ? (bus[side < 0 ? 'l' : 'r'] ??= (() => { const p = mk('createStereoPanner'); p.pan.value = side * 0.6; p.connect(bus.input); return p; })()) : bus.input;
          const src = voice(z.file, t, rate, len, v * (backing ? 0.45 : 0.9), dest, { atk: backing ? 0.12 : 0.03, rel: 0.09, detune: (e.det ?? 0) + det });
          if (src && e.gl && bus.last !== null && !backing) {            // glide in from the previous pitch
            src.playbackRate.setValueAtTime(rate * Math.pow(2, (bus.last - e.n) / 12), t); src.playbackRate.exponentialRampToValueAtTime(rate, t + 0.09);
          }
          vibrato(src, t, len, backing ? 10 : 24);
        }
        if (!backing) bus.last = e.n;
        break;
      }
    }
  }

  /** Plan-driven ducking: while the lead vocal holds a note, guitars and keys dip around 2.8 kHz. */
  function duck(buses, t, dur) {
    for (const b of Object.values(buses)) if (b.carve) {
      const g = b.carve.gain; g.cancelScheduledValues(t); g.setTargetAtTime(-12, t, 0.02); g.setTargetAtTime(-1, t + dur, 0.06);
    }
  }
  function scheduleStep(plan, index, buses, step, t0) {
    for (const [stem, e] of index[step]) {
      const bus = buses[stem.id]; bus.count = (bus.count ?? 0) + 1;
      const t = Math.max(0, t0 + step * plan.stepDur + (e.off ?? 0));
      if (stem.kind === 'vocals' && !opts.noDuck) duck(buses, t, (e.d ?? 1) * plan.stepDur);
      if (opts.mute && opts.mute.includes(stem.kind)) continue;     // measurement hook: silent but still ducks
      play(plan, stem, e, t, bus, bus.count);
    }
  }
  // Section dynamics: besides adding layers, the whole band plays a little softer in quiet sections
  // (up to -4 dB at intensity 0), so a chorus lifts even when distorted guitars fill the spectrum.
  const dyn = (x) => Math.pow(10, (Math.min(1, Math.max(0, x)) - 1) * 4 / 20);
  function setLayers(plan, buses, x, when) { const g = layerGains(plan, x, WIDTH(plan)); for (const s of plan.stems) buses[s.id].out.gain.setValueAtTime(g[s.id] * mixOf(plan, s) * dyn(x), when); }
  function applyLayers(plan, buses, x, when, tc = 0.08) {
    const g = layerGains(plan, x, WIDTH(plan));
    for (const s of plan.stems) { const p = buses[s.id].out.gain; p.cancelScheduledValues(when); p.setTargetAtTime(g[s.id] * mixOf(plan, s) * dyn(x), when, tc); }
  }
  void STEPS_PER_BAR;
  return { ctx, stat, buildBuses, scheduleStep, applyLayers, setLayers, master, bankRef: bank.ref };
}
