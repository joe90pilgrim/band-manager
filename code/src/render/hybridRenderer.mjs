// hybridRenderer.mjs -- engine "hybrid-v1": plays a v5 plan.
//
//  - bass, guitars and keys: the plan's notes, through the round 3 sample engine (sampler.mjs), unchanged;
//  - drums: beat by beat from the drum bank, at rate = song bpm / bank bpm (same slice playback as loopRenderer.mjs);
//  - vocals: placed phrases and chops from the vocal bank. The bank already holds every item in each key from
//    -3 to +3 semitones, so the phone never pitch shifts: it picks the file the plan names.
// Everything ends up on the sample engine's master (glue compressor and limiter), so the mix is one chain.
// Works in AudioContext (live) and OfflineAudioContext (tests, exports). Audio never blocks a turn: loading
// is async and the caller decides when to start.

import { indexByStep, intensityAtBar } from '../../dist/gen/layering.mjs';
import { createSampleEngine } from './sampler.mjs';
import { resolveLevels } from './mixDefaults.mjs';

export const XF5 = 0.010;   // crossfade between drum beats, seconds
/** Section levels follow the section type, as the plan never holds mix decisions. Part levels come from mixDefaults.mjs. */
export const SECTION_DB5 = { intro: -3, verse: -2, pre: -1, chorus: 0, bridge: -1, solo: -1, outro: 0 };
const PAN5 = { lead: 0, backing: 0.2 };
const dbToGain = (db) => Math.pow(10, db / 20);

/** What a plan needs from the banks: drum part ids, and vocal items as { id, sh } pairs. */
export function hybridUsed(plan) {
  const parts = new Set(), items = new Map();
  if (plan.drums) for (const s of plan.drums.slices) { parts.add(s.l); }
  for (const v of plan.vocals) for (const h of v.hits) { items.set(`${h.l}|${h.sh}`, { id: h.l, sh: h.sh }); if (h.p) items.set(`${h.p}|${h.sh}`, { id: h.p, sh: h.sh }); }
  return { drumParts: [...parts].sort(), vocalItems: [...items.values()].sort((a, b) => (a.id + a.sh < b.id + b.sh ? -1 : 1)) };
}

const toArrayBuffer = (data) => (data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data);

/**
 * Decode only what a plan uses. `getBytes(kind, path)` returns the file's bytes; kind is 'drums' or 'vocals'.
 * `banks` are the two bank.json files. A bank that does not match the plan's bank ref fails with a clear error.
 */
export async function loadHybrid(ctx, plan, banks, getBytes, format = 'opus') {
  const t0 = performance.now();
  const { drums, vocals } = banks;
  if (drums.ref !== plan.drumBank) throw new Error(`Plan needs drum bank ${plan.drumBank} but ${drums.ref} was supplied`);
  if (vocals.ref !== plan.vocalBank) throw new Error(`Plan needs vocal bank ${plan.vocalBank} but ${vocals.ref} was supplied`);
  const used = hybridUsed(plan);
  const drumBuffers = {}, vocalBuffers = {};
  let decodedBytes = 0;
  const dec = async (kind, path) => { const b = await ctx.decodeAudioData(toArrayBuffer(await getBytes(kind, path))); decodedBytes += b.length * b.numberOfChannels * 4; return b; };
  for (const id of used.drumParts) {
    const P = drums.parts.find((x) => x.id === id);
    if (!P) throw new Error(`Drum part ${id} is not in bank ${drums.ref}`);
    drumBuffers[id] = await dec('drums', P.files[format].path);
  }
  for (const { id, sh } of used.vocalItems) {
    const it = vocals.items.find((x) => x.id === id);
    const f = it && it.files[String(sh)];
    if (!f) throw new Error(`Vocal item ${id} at ${sh} semitones is not in bank ${vocals.ref}`);
    vocalBuffers[`${id}|${sh}`] = await dec('vocals', f[format].path);
  }
  return { drums, vocals, drumBuffers, vocalBuffers, decodedBytes, ms: performance.now() - t0 };
}

/** Schedule the drum slices and the vocal hits. opts.levels: part levels in dB (see mixDefaults.mjs); the default is the genre's default mix plus opts.mix. Returns { sources, end }. */
export function scheduleSlices(ctx, plan, loaded, dest, opts = {}) {
  const when = opts.when ?? ctx.currentTime + 0.1, XF = opts.xf ?? XF5, lv = opts.levels ?? resolveLevels(plan.style, opts.mix);
  const from = (opts.fromBar ?? 0) * 4, to = (opts.toBar ?? plan.bars) * 4;
  const beat = 60 / plan.bpm, srcBeat = 60 / plan.bankBpm;
  const secDb = new Array(plan.bars).fill(0);
  for (const s of plan.sections) for (let b = s.start; b < s.start + s.bars; b++) secDb[b] = SECTION_DB5[s.type] ?? 0;
  const sources = []; let end = when;
  const mud = ctx.createBiquadFilter(); mud.type = 'peaking'; mud.frequency.value = 250; mud.Q.value = 0.9; mud.gain.value = plan.tone.mud;
  const harsh = ctx.createBiquadFilter(); harsh.type = 'peaking'; harsh.frequency.value = 3200; harsh.Q.value = 1.1; harsh.gain.value = plan.tone.harsh;
  mud.connect(harsh); harsh.connect(dest);

  const bus = (db, pan) => { const g = ctx.createGain(); g.gain.value = dbToGain(db); const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(mud); return g; };

  const D = plan.drums;
  if (D && !(opts.only && !opts.only.includes(D.id))) {
    const out = bus(lv.drums, 0);
    for (const x of D.slices) {
      if (x.m || x.i < from || x.i >= to) continue;
      const id = x.l, buf = loaded.drumBuffers[id]; if (!buf) throw new Error('drum part not loaded: ' + id);
      const P = loaded.drums.parts.find((q) => q.id === id), padSec = P.pad / loaded.drums.sampleRate;
      const bar = Math.floor(x.i / 4), g = dbToGain(secDb[bar] + (D.barDb[bar] ?? 0));
      const t = when + (x.i - from) * beat + (x.off ?? 0) - XF / 2;
      const offset = padSec + (x.p ?? x.s) * srcBeat - (XF / 2) * plan.rate;
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = plan.rate;
      const env = ctx.createGain(); src.connect(env); env.connect(out);
      const start = Math.max(t, ctx.currentTime);
      env.gain.setValueAtTime(0, start); env.gain.linearRampToValueAtTime(g, start + XF);
      if (x.h) {   // the ending: let it ring and fade
        env.gain.setValueAtTime(g, start + XF + 0.05);
        env.gain.exponentialRampToValueAtTime(g * 0.001, start + x.h);
        env.gain.linearRampToValueAtTime(0, start + x.h + 0.02);
        src.start(start, Math.max(0, offset + (start - t) * plan.rate), (x.h + 0.05) * plan.rate);
        end = Math.max(end, start + x.h + 0.05);
      } else {
        const len = beat + XF;
        env.gain.setValueAtTime(g, start + len - XF); env.gain.linearRampToValueAtTime(0, start + len);
        src.start(start, Math.max(0, offset + (start - t) * plan.rate), (len + 0.002) * plan.rate);
        end = Math.max(end, start + len);
      }
      sources.push(src);
    }
  }

  for (const V of plan.vocals) {
    if (opts.only && !opts.only.includes(V.id)) continue;
    const role = V.role, out = bus(role === 'lead' ? lv.vocal : lv.backing, PAN5[role]);
    const vs = loaded.vocals.voices, voice = (Array.isArray(vs) ? vs.find((x) => x.voice === V.voice) : vs[V.voice]) ?? {};
    for (const h of V.hits) {
      if (h.m || h.i < from || h.i >= to) continue;
      const id = h.p ?? h.l, buf = loaded.vocalBuffers[`${id}|${h.sh}`]; if (!buf) throw new Error('vocal item not loaded: ' + id);
      const bar = Math.floor(h.i / 4), g = dbToGain(secDb[bar] + (V.barDb[bar] ?? 0) + (voice.gainDb ?? 0));
      const rate = (h.r ?? 1) * Math.pow(2, ((h.det ?? 0) + (voice.tuneCents ?? 0)) / 1200);
      const start = Math.max(when + (h.i - from) * beat + (h.off ?? 0), ctx.currentTime);
      const natural = h.lp ? Infinity : buf.duration / rate;
      const cap = h.len ? Math.min(natural, h.len * beat) : natural;
      const dur = Math.min(cap, to * beat - (start - when));
      if (dur <= 0.02) continue;
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate; if (h.lp) src.loop = true;
      const env = ctx.createGain(); src.connect(env); env.connect(out);
      const atk = Math.min(0.008, dur / 3), rel = Math.min(h.lp ? 0.4 : 0.03, dur / 2);
      env.gain.setValueAtTime(0, start); env.gain.linearRampToValueAtTime(g, start + atk);
      env.gain.setValueAtTime(g, start + dur - rel); env.gain.linearRampToValueAtTime(0, start + dur);
      src.start(start); src.stop(start + dur + 0.01);
      end = Math.max(end, start + dur + 0.01);
      sources.push(src);
    }
  }
  return { sources, end };
}

/** The part of a plan the sample engine plays: bass, guitars and keys. Drums and vocals are not its business. */
export const notesOf = (plan, only) => ({ ...plan, stems: only ? plan.stems.filter((s) => only.includes(s.id)) : plan.stems });

/**
 * Put the part levels on the note stems. The sample engine drives each bus's gain itself (layers, section dynamics),
 * and its reverb send taps that same bus, so the trim goes in front of both: the bus's gain control is wrapped
 * so every value the engine sets is multiplied by the part's level.
 */
export function trimBuses(buses, plan, levels) {
  for (const s of plan.stems) {
    const bus = buses[s.id], k = dbToGain(levels[s.kind] ?? 0), real = bus.out.gain;
    const gain = {
      setValueAtTime: (v, t) => real.setValueAtTime(v * k, t),
      setTargetAtTime: (v, t, tc) => real.setTargetAtTime(v * k, t, tc),
      cancelScheduledValues: (t) => real.cancelScheduledValues(t),
    };
    bus.out = { gain, node: bus.out };
  }
}

/**
 * Render a plan offline. opts: { only: [member ids], mix: player offsets in dB { drums, bass, guitar, keys, vocals }, levels: part levels in dB (replaces the defaults; for calibration), fromBar, toBar, tail, sampleRate, engine: (ctx) => sample engine }.
 * `sampleBank` is the round 3 sound bank loaded with sampler.mjs loadBank (for the notes).
 * Returns { buf, seconds, musicalSeconds, stat, sources }.
 */
export async function renderHybridOffline(plan, loaded, sampleBank, opts = {}) {
  const sr = opts.sampleRate ?? 44100, from = opts.fromBar ?? 0, to = opts.toBar ?? plan.bars;
  const musical = ((to - from) * 4 * 60) / plan.bpm + (to >= plan.bars ? plan.ring : 0);
  const seconds = musical + (opts.tail ?? 1.0) + 0.05;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const engine = opts.engine ? opts.engine(ctx) : createSampleEngine(ctx, sampleBank);
  const p = notesOf(plan, opts.only);
  const levels = opts.levels ?? resolveLevels(plan.style, opts.mix);
  if (opts.trimDb) for (const k of Object.keys(levels)) levels[k] += opts.trimDb;   // measurement hook: every part down by the same amount
  const index = indexByStep(p), buses = engine.buildBuses(p);
  trimBuses(buses, p, levels);
  const STEPS = 16, fromStep = from * STEPS, toStep = to * STEPS, t0 = 0.05 - fromStep * plan.stepDur;
  let last = null;
  for (let st = fromStep; st < toStep; st += STEPS) {   // layering by section, as in rounds 2 and 3
    const x = intensityAtBar(p, st / STEPS, { mode: 'section' });
    if (x === last) continue;
    if (last === null) engine.setLayers(p, buses, x, 0); else engine.applyLayers(p, buses, x, Math.max(0, t0 + st * plan.stepDur - 0.15));
    last = x;
  }
  const jobs = []; for (let st = fromStep; st < toStep; st++) jobs.push(st);
  let ji = 0; const CHUNK = 2;
  const pump = (until) => { while (ji < jobs.length && t0 + jobs[ji] * plan.stepDur < until) { engine.scheduleStep(p, index, buses, jobs[ji], t0); ji++; } };
  pump(CHUNK + 0.5);
  for (let t = CHUNK; t < seconds - 0.01; t += CHUNK) { const at = t; ctx.suspend(at).then(() => { pump(at + CHUNK + 0.5); ctx.resume(); }); }
  const sl = scheduleSlices(ctx, plan, loaded, engine.master, { ...opts, levels, when: 0.05 });
  const t1 = performance.now(); const buf = await ctx.startRendering();
  return { buf, seconds, musicalSeconds: musical, renderMs: performance.now() - t1, stat: engine.stat, sources: sl.sources.length };
}
