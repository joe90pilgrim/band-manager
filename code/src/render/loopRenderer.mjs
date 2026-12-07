// loopRenderer.mjs -- engine "loop-v1": plays a v4 LoopPlan from decoded loop buffers.
//
// Every stem is played beat by beat: one AudioBufferSourceNode per beat, reading that beat
// from the loop (plus a few ms either side) with linear crossfades. Beats that follow each
// other in the loop overlap with matching fades, so a tight band sounds exactly like the
// original loop; a sloppy band's beats land early or late, out of tune, or not at all.
// Works in AudioContext (live) and OfflineAudioContext (tests, exports).

export const XF_DEFAULT = 0.010;         // crossfade between beats, seconds (tests can shrink it to prove the click check works)
export const MIX = { drums: 1.0, bass: 0.95, guitar: 0.85, keys: 0.8, vocal: 1.0, full: 1.0 };
export const PAN = { drums: 0, bass: 0, guitar: 0.12, keys: -0.2, vocal: 0, full: 0 };
const dbToGain = (db) => Math.pow(10, db / 20);

/** Decode only the loops a plan uses (keeps memory per song small). Returns {buffers, bytes, ms}. */
export async function loadLoops(ctx, bank, ids, getBytes, format = 'opus') {
  const t0 = performance.now(), buffers = {};
  let bytes = 0;
  for (const id of ids) {
    const L = bank.loops.find((x) => x.id === id);
    if (!L) throw new Error(`Loop ${id} is not in bank ${bank.ref}`);
    const data = await getBytes(L.files[format].path);
    const buf = await ctx.decodeAudioData(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data);
    buffers[id] = buf;
    bytes += buf.length * buf.numberOfChannels * 4;
  }
  return { buffers, bytes, ms: performance.now() - t0 };
}

export function loopsUsed(plan) { return [...new Set(plan.stems.flatMap((s) => s.slices.map((x) => x.l)))].sort(); }

/** A short room impulse response from a fixed seed, so renders are repeatable. */
function makeRoom(ctx, seconds) {
  const n = Math.floor(ctx.sampleRate * seconds), ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c); let s = 12345 + c * 777;
    for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = ((s / 0x7fffffff) * 2 - 1) * Math.pow(1 - i / n, 3) * (i < 200 ? i / 200 : 1); }
  }
  return ir;
}

function toneChain(ctx, tone, dest) {
  const input = ctx.createGain();
  const mud = ctx.createBiquadFilter(); mud.type = 'peaking'; mud.frequency.value = 250; mud.Q.value = 0.9; mud.gain.value = tone.mud;
  const harsh = ctx.createBiquadFilter(); harsh.type = 'peaking'; harsh.frequency.value = 3200; harsh.Q.value = 1.1; harsh.gain.value = tone.harsh;
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -12 - 10 * tone.glue; glue.ratio.value = 1.5 + 2.5 * tone.glue; glue.attack.value = 0.02; glue.release.value = 0.25; glue.knee.value = 8;
  input.connect(mud); mud.connect(harsh); harsh.connect(glue);
  const dry = ctx.createGain(), wet = ctx.createGain(), room = ctx.createConvolver();
  room.buffer = makeRoom(ctx, tone.context === 'live' ? 0.9 + 1.6 * tone.room : 0.6);
  dry.gain.value = 1; wet.gain.value = tone.room * 0.6;
  glue.connect(dry); glue.connect(room); room.connect(wet);
  const master = ctx.createGain(); master.gain.value = dbToGain(-4);
  const limiter = ctx.createDynamicsCompressor();   // safety only
  limiter.threshold.value = -1.5; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.1;
  dry.connect(master); wet.connect(master); master.connect(limiter); limiter.connect(dest);
  return { input, master, nodes: 12 };
}

/**
 * Schedule a plan. opts: { when (ctx time of beat 0), only: [member ids], fromBar, toBar, mix: {role: dB} }
 * Returns { stop(), end (ctx time the audio is done), sources }.
 */
export function schedulePlan(ctx, plan, buffers, opts = {}) {
  const sr = ctx.sampleRate, when = opts.when ?? ctx.currentTime + 0.1, XF = opts.xf ?? XF_DEFAULT;
  const bpb = plan.beatsPerBar, beat = 60 / plan.bpm, srcBeat = 60 / plan.bankBpm;
  const from = (opts.fromBar ?? 0) * bpb, to = (opts.toBar ?? plan.bars) * bpb;
  const chain = toneChain(ctx, plan.tone, opts.destination ?? ctx.destination);
  const secDb = new Array(plan.bars).fill(0);
  for (const s of plan.sections) for (let b = s.start; b < s.start + s.bars; b++) secDb[b] = s.db;
  const sources = []; let end = when;
  for (const stem of plan.stems) {
    if (opts.only && !opts.only.includes(stem.id)) continue;
    const bus = ctx.createGain(); bus.gain.value = MIX[stem.role] * dbToGain(opts.mix?.[stem.role] ?? 0);
    const pan = ctx.createStereoPanner(); pan.pan.value = PAN[stem.role];
    bus.connect(pan); pan.connect(chain.input);
    for (const x of stem.slices) {
      if (x.m || x.i < from || x.i >= to) continue;
      const buf = buffers[x.l]; if (!buf) throw new Error('loop not loaded: ' + x.l);
      const L = { pad: Math.round(0.020 * sr) };
      const bar = Math.floor(x.i / bpb);
      const g = dbToGain(secDb[bar] + (stem.barDb[bar] ?? 0));
      const rate = plan.rate * Math.pow(2, (x.det ?? 0) / 1200);
      const t = when + (x.i - from) * beat + (x.off ?? 0) - XF / 2;
      const offset = L.pad / sr + (x.p ?? x.s) * srcBeat - (XF / 2) * plan.rate;
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
      const env = ctx.createGain(); src.connect(env); env.connect(bus);
      const start = Math.max(t, ctx.currentTime);
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(g, start + XF);
      if (x.h) {   // the ending: let it ring and fade
        const dur = x.h;
        env.gain.setValueAtTime(g, start + XF + 0.05);
        env.gain.exponentialRampToValueAtTime(g * 0.001, start + dur);
        env.gain.linearRampToValueAtTime(0, start + dur + 0.02);
        src.start(start, Math.max(0, offset + (start - t) * rate), (dur + 0.05) * rate);
        end = Math.max(end, start + dur + 0.05);
      } else {
        const len = beat + XF;   // song time this beat occupies, crossfades included
        env.gain.setValueAtTime(g, start + len - XF);
        env.gain.linearRampToValueAtTime(0, start + len);
        // read exactly this beat of the loop; at rate != 1 one song beat = one loop beat by construction
        src.start(start, Math.max(0, offset + (start - t) * rate), (len + 0.002) * rate);
        end = Math.max(end, start + len);
      }
      sources.push(src);
    }
  }
  return {
    sources, end: end + (plan.tone.context === 'live' ? 0.9 + 1.6 * plan.tone.room : 0.6),
    master: chain.master,
    stop(fade = 0.08) {
      const now = ctx.currentTime;
      chain.master.gain.cancelScheduledValues(now); chain.master.gain.setValueAtTime(chain.master.gain.value, now); chain.master.gain.linearRampToValueAtTime(0, now + fade);
      for (const s of sources) { try { s.stop(now + fade + 0.01); } catch (e) { /* not started */ } }
    },
  };
}

/** Render a plan offline. Returns { buf, seconds, renderMs, nodes }. */
export async function renderOffline(plan, buffers, opts = {}) {
  const sr = opts.sampleRate ?? 44100, bpb = plan.beatsPerBar;
  const from = opts.fromBar ?? 0, to = opts.toBar ?? plan.bars;
  const musical = ((to - from) * bpb * 60) / plan.bpm + (to >= plan.bars ? plan.ring : 0);
  const seconds = musical + (opts.tail ?? 1.0) + 0.05;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const s = schedulePlan(ctx, plan, buffers, { ...opts, when: 0.05 });
  const t0 = performance.now(); const buf = await ctx.startRendering();
  return { buf, seconds, musicalSeconds: musical, renderMs: performance.now() - t0, sources: s.sources.length };
}
