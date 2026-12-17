// AudioPreviewService tests (ticket m6): the one door between the game and the music system.
//   node test/preview.test.mjs      (after the build: tsc -p .)
//
// Runs the real service, the real renderers and the real bank files against a FAKE AudioContext and fake timers,
// so it checks what the service does (what it fetches, schedules, fades, disconnects, reports), not how it sounds.
// The service is TypeScript: this needs Node 22.18 or newer (type stripping is on by default there).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as G from '../dist/gen/index.mjs';

if (!process.features.typescript && !process.execArgv.includes('--experimental-strip-types')) {
  console.log('SKIPPED: AudioPreviewService.mts is TypeScript. Use Node 22.18+ (or add --experimental-strip-types on 22.6 to 22.17).');
  process.exit(1);
}
const { createAudioPreviewService } = await import('../src/audio/AudioPreviewService.mts');

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ROLES = [['drums1', 'drums'], ['bass1', 'bass'], ['gtr1', 'guitar'], ['keys1', 'keys'], ['vox1', 'vocals'], ['gtr2', 'guitar'], ['vox2', 'vocals']];
const band = (style, skill = 80) => ({ style, chemistry: 0.6, members: ROLES.map(([id, role]) => ({ id, role, skill, flair: 50, traits: [] })) });
const song = (seed, style = 'rock', generatorVersion = 5) => G.createSong({ id: `s${seed}`, title: `Song ${seed}`, seed, style, generatorVersion });

// ---- a fake audio world ------------------------------------------------------------------------------------

class Param {
  constructor(v = 0) { this.value = v; this.calls = []; }
  setValueAtTime(v, t) { this.calls.push(['set', v, t]); this.value = v; return this; }
  linearRampToValueAtTime(v, t) { this.calls.push(['ramp', v, t]); return this; }
  exponentialRampToValueAtTime(v, t) { this.calls.push(['exp', v, t]); return this; }
  setTargetAtTime(v, t, tc) { this.calls.push(['target', v, t, tc]); return this; }
  setValueCurveAtTime(c, t, d) { this.calls.push(['curve', t, d]); return this; }
  cancelScheduledValues(t) { this.calls.push(['cancel', t]); return this; }
}
const PARAMS = {
  gain: ['gain'], biquad: ['frequency', 'Q', 'gain'], compressor: ['threshold', 'knee', 'ratio', 'attack', 'release'], delay: ['delayTime'],
  oscillator: ['frequency', 'detune'], panner: ['pan'], bufferSource: ['playbackRate', 'detune'], waveshaper: [], convolver: [],
};
class Node {
  constructor(ctx, kind) {
    this.ctx = ctx; this.kind = kind; this.inputs = new Set(); this.outputs = new Set(); this.starts = []; this.stops = [];
    for (const p of PARAMS[kind]) this[p] = new Param(kind === 'gain' && p === 'gain' ? 1 : 0);
    ctx.nodes.push(this);
  }
  connect(d) { this.outputs.add(d); d.inputs?.add(this); return d; }
  disconnect(d) { if (d) { this.outputs.delete(d); d.inputs?.delete(this); } else { for (const o of this.outputs) o.inputs?.delete(this); this.outputs.clear(); } }
  start(t = 0) { this.starts.push(t); this.ctx.started++; }
  stop(t = 0) { this.stops.push(t); }
}
class Buffer {
  constructor(length, channels, rate) { this.length = length; this.numberOfChannels = channels; this.sampleRate = rate; this.duration = length / rate; this.data = []; }
  getChannelData(c) { return (this.data[c] ??= new Float32Array(this.length)); }
}
class Clock {
  constructor() { this.wall = 0; this.next = 1; this.items = new Map(); this.ctx = null;
    this.timers = {
      setInterval: (fn, ms) => { const id = this.next++; this.items.set(id, { fn, ms, due: this.wall + ms, every: true }); return id; },
      clearInterval: (id) => { this.items.delete(id); },
      setTimeout: (fn, ms) => { const id = this.next++; this.items.set(id, { fn, ms, due: this.wall + ms, every: false }); return id; },
      clearTimeout: (id) => { this.items.delete(id); },
    };
  }
  /** Move time on by `sec`, 25 ms at a time. The audio clock only moves while the context is running. */
  async advance(sec) {
    for (let left = Math.round(sec * 1000); left > 0; left -= 25) {
      const dt = Math.min(25, left);
      this.wall += dt;
      if (this.ctx && this.ctx.state === 'running') this.ctx.currentTime += dt / 1000;
      for (const [id, t] of [...this.items]) {
        if (t.due > this.wall) continue;
        if (t.every) t.due += t.ms; else this.items.delete(id);
        t.fn();
      }
      await Promise.resolve();
    }
    await new Promise((r) => setImmediate(r));
  }
}
class Context {
  constructor(clock, o = {}) {
    this.clock = clock; clock.ctx = this; this.currentTime = 0; this.sampleRate = 44100; this.state = o.state ?? 'suspended';
    this.nodes = []; this.started = 0; this.resumeCalls = 0; this.suspendCalls = 0; this.decoded = 0; this.failDecode = o.failDecode ?? ((head) => head === 'BAD!');
    this.destination = new Node(this, 'gain'); this.destination.kind = 'destination';
  }
  async resume() { this.resumeCalls++; this.state = 'running'; }
  async suspend() { this.suspendCalls++; this.state = 'suspended'; }
  async close() { this.state = 'closed'; }
  async decodeAudioData(ab) {
    const head = String.fromCharCode(...new Uint8Array(ab, 0, 4));
    if (this.failDecode(head)) throw new Error('EncodingError: unable to decode');
    this.decoded++;
    const seconds = Math.max(0.05, ab.byteLength / 6000);   // roughly what a 48 kbit/s Opus file weighs
    return new Buffer(Math.round(seconds * this.sampleRate), 1, this.sampleRate);
  }
  createBuffer(ch, n, rate) { return new Buffer(n, ch, rate); }
  createGain() { return new Node(this, 'gain'); }
  createBiquadFilter() { return new Node(this, 'biquad'); }
  createDynamicsCompressor() { return new Node(this, 'compressor'); }
  createWaveShaper() { return new Node(this, 'waveshaper'); }
  createConvolver() { return new Node(this, 'convolver'); }
  createDelay() { return new Node(this, 'delay'); }
  createOscillator() { return new Node(this, 'oscillator'); }
  createStereoPanner() { return new Node(this, 'panner'); }
  createBufferSource() { return new Node(this, 'bufferSource'); }
  /** The per-preview output nodes: gains wired straight into the speakers. */
  sinks() { return [...this.destination.inputs].filter((n) => n.kind === 'gain'); }
  count(kind) { return this.nodes.filter((n) => n.kind === kind).length; }
}

/** A service wired to the fake world. extra.missing: folders that 404. extra.bad: url pattern whose bytes are not decodable audio. */
function world(extra = {}) {
  const clock = new Clock(), contexts = [], fetched = [];
  const doc = { visibilityState: 'visible', fns: [], addEventListener(t, f) { if (t === 'visibilitychange') this.fns.push(f); }, set(s) { this.visibilityState = s; for (const f of this.fns) f(); } };
  const nav = { audioSession: { type: 'auto' } };
  const svc = createAudioPreviewService({
    bankUrl: 'bank/', timers: clock.timers, document: doc, navigator: nav,
    createContext: () => { const c = new Context(clock, extra.context); contexts.push(c); return c; },
    fetchBytes: async (url) => {
      fetched.push(url);
      const rel = url.replace(/^bank\//, '');
      if ((extra.missing ?? []).some((m) => rel.startsWith(m))) throw new Error('404 ' + url);
      if (extra.bad && extra.bad.test(url)) return Uint8Array.from([66, 65, 68, 33, 0, 0, 0, 0]);   // 'BAD!'
      return fs.readFileSync(ROOT + 'bank/' + rel);
    },
    ...(extra.config ?? {}),
  });
  const statuses = []; svc.onStatus((s, d) => statuses.push(d ? `${s}: ${d}` : s));
  return { svc, clock, doc, nav, fetched, statuses, ctx: () => contexts[contexts.length - 1], contexts };
}
const kinds = (w) => w.statuses.map((s) => s.split(':')[0]);
const settled = (p) => Promise.race([p.then(() => 'settled'), new Promise((r) => setTimeout(() => r('pending'), 50))]);

// ---- the tests -----------------------------------------------------------------------------------------------

let pass = 0, fail = 0;
async function t(name, fn) {
  const t0 = Date.now();
  try { await fn(); console.log(`  ok  ${name}  (${Date.now() - t0} ms)`); pass++; }
  catch (e) { console.log(`  FAIL ${name}\n       ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n       ')}`); fail++; }
}

await t('plays a v5 song once, through the hybrid engine, and reports loading, playing, ready', async () => {
  const w = world(), s = song(7, 'rock');
  w.svc.unlock();
  const h = await w.svc.playSongPreview(band('rock'), s, { kind: 'studio', studioTier: 'garage' });
  assert.deepEqual(kinds(w), ['loading', 'playing']);
  assert.equal(h.engine, 'hybrid-v1'); assert.equal(h.fallback, false); assert.equal(h.exact, true);
  assert.equal(h.plan.generator, 5);
  assert.ok(Math.abs(h.durationSec - G.planSeconds5(h.plan)) < 1e-9);
  const c = w.ctx();
  assert.equal(c.sinks().length, 1, 'one output node on the speakers');
  assert.ok(c.started > 100, 'drums, vocals and notes were scheduled: ' + c.started);
  assert.equal(w.svc.currentStatus(), 'playing');
  await w.clock.advance(h.durationSec + 3);
  assert.equal(await settled(h.ended), 'settled');
  assert.equal(w.svc.currentStatus(), 'ready');
  assert.deepEqual(kinds(w), ['loading', 'playing', 'ready']);
  await w.clock.advance(0.2);
  assert.equal(c.sinks().length, 0, 'the finished preview is cut off the output');
});

await t('only one preview plays at a time: the next one fades the first over 80 ms and then disconnects it', async () => {
  const w = world(); w.svc.unlock();
  const a = await w.svc.playSongPreview(band('rock'), song(1, 'rock'), { kind: 'studio' });
  await w.clock.advance(1);
  const c = w.ctx(), [sinkA] = c.sinks();
  const t0 = c.currentTime;
  const b = await w.svc.playSongPreview(band('metal'), song(2, 'metal'), { kind: 'live', gigId: 'g1', venueId: 'metalClub', demand: 0.5 });
  assert.equal(await settled(a.ended), 'settled', 'the first one is over');
  const ramp = sinkA.gain.calls.find((x) => x[0] === 'ramp');
  assert.ok(ramp && ramp[1] === 0, 'a fade to zero was scheduled');
  assert.ok(Math.abs(ramp[2] - (t0 + 0.08)) < 0.02, `the fade is 80 ms long: ends at +${(ramp[2] - t0).toFixed(3)} s`);
  await w.clock.advance(0.3);
  assert.equal(c.sinks().length, 1, 'only the second preview is on the output');
  assert.ok(!c.sinks().includes(sinkA));
  a.stop(); a.stop();   // stopping an old handle twice does nothing
  assert.equal(c.sinks().length, 1);
  assert.equal(w.svc.currentStatus(), 'playing');
  assert.ok(!kinds(w).includes('error'));
  b.stop(); await w.clock.advance(0.3);
  assert.equal(c.sinks().length, 0); assert.equal(w.svc.currentStatus(), 'ready');
});

await t('a second request while the first is still loading wins; the first returns a quiet handle', async () => {
  const w = world(); w.svc.unlock();
  const p1 = w.svc.playSongPreview(band('rock'), song(3, 'rock'), { kind: 'studio' });
  const p2 = w.svc.playSongPreview(band('punk'), song(4, 'punk'), { kind: 'studio' });
  const [h1, h2] = await Promise.all([p1, p2]);
  assert.equal(h1.engine, 'none'); assert.equal(await settled(h1.ended), 'settled');
  assert.equal(h2.engine, 'hybrid-v1');
  assert.equal(w.ctx().sinks().length, 1);
  assert.ok(!kinds(w).includes('error'));
});

await t('stopPreview while loading cancels the load: nothing plays and the status goes back to ready', async () => {
  const w = world(); w.svc.unlock();
  const p = w.svc.playSongPreview(band('rock'), song(5, 'rock'), { kind: 'studio' });
  w.svc.stopPreview();
  const h = await p;
  assert.equal(h.engine, 'none'); assert.equal(w.ctx().sinks().length, 0);
  assert.equal(w.svc.currentStatus(), 'ready');
});

await t('decodes only this song, evicts the last one, and reuses what the next song shares', async () => {
  const w = world(); w.svc.unlock();
  const drumFile = 'bank/rm-drums-rock-1/opus/groove-1.ogg', sample = (url) => url.includes('rm-proc-1');
  await (await w.svc.playSongPreview(band('rock'), song(1, 'rock'), { kind: 'studio' })).stop();
  const first = w.svc.stats();
  assert.ok(first.buffers > 10 && first.buffers < 200, 'a song is a few dozen files, not the whole bank: ' + first.buffers);
  assert.ok(!w.fetched.some((u) => u.includes('rm-drums-metal-1')) && !w.fetched.some((u) => u.includes('rm-loops')), 'only the files of rock are fetched');
  const wholeSoundBank = Object.keys(JSON.parse(fs.readFileSync(ROOT + 'bank/rm-proc-1/manifest.json', 'utf8')).files).length;
  assert.ok(w.fetched.filter(sample).length < wholeSoundBank, 'not the whole sound bank');
  const rockFetches = w.fetched.filter((u) => u === drumFile).length; assert.equal(rockFetches, 1);

  await (await w.svc.playSongPreview(band('metal'), song(2, 'metal'), { kind: 'studio' })).stop();
  const second = w.svc.stats();
  assert.equal(second.bytes, second.lastLoad.bytes, 'the cache holds exactly this song and nothing of the last one');
  assert.ok(second.lastLoad.reused > 0, 'the guitar and bass samples are shared, so they are kept');
  await (await w.svc.playSongPreview(band('rock'), song(1, 'rock'), { kind: 'studio' })).stop();
  assert.equal(w.fetched.filter((u) => u === drumFile).length, 2, 'rock\'s drums were evicted by metal, so they are fetched again');
  const again = await w.svc.playSongPreview(band('rock'), song(1, 'rock'), { kind: 'studio' });
  assert.equal(w.svc.stats().lastLoad.decoded, 0, 'the same song again decodes nothing'); again.stop();

  w.svc.unloadAll();
  assert.equal(w.svc.stats().buffers, 0); assert.equal(w.svc.stats().bytes, 0);
  assert.equal(w.ctx().sinks().length >= 0, true);
});

await t('preload warms a song without a status and keeps at most the playing song plus one', async () => {
  const w = world(); w.svc.unlock();
  const a = song(10, 'indie'), b = song(11, 'pop');
  const h = await w.svc.playSongPreview(band('indie'), a, { kind: 'studio' });
  const before = w.statuses.length;
  await w.svc.preload(b, band('pop'));
  assert.equal(w.statuses.length, before, 'preload reports nothing');
  const both = w.svc.stats().buffers;
  const onlyA = (() => { const x = world(); x.svc.unlock(); return x; })();
  await onlyA.svc.playSongPreview(band('indie'), a, { kind: 'studio' });
  assert.ok(both > onlyA.svc.stats().buffers, 'the preloaded song is decoded too');
  h.stop();
  const hb = await w.svc.playSongPreview(band('pop'), b, { kind: 'studio' });
  assert.ok(w.svc.stats().lastLoad.reused > w.svc.stats().lastLoad.decoded, 'playing it finds nearly everything already decoded: ' + JSON.stringify(w.svc.stats().lastLoad));
  hb.stop();
  const quiet = world(); await quiet.svc.preload(undefined); await quiet.svc.preload({ ...a, generatorVersion: 99 }); assert.equal(quiet.statuses.length, 0, 'a bad song in preload is not an error');
});

await t('fallback: a missing bank plays the same performance on the round 3 sound, with a fallback status', async () => {
  const w = world({ missing: ['rm-vocals-1'] }); w.svc.unlock();
  const h = await w.svc.playSongPreview(band('rock'), song(7, 'rock'), { kind: 'studio' });
  assert.deepEqual(kinds(w), ['loading', 'fallback', 'playing']);
  assert.equal(h.fallback, true); assert.equal(h.exact, false); assert.equal(h.engine, 'sample-v3'); assert.equal(h.plan.generator, 3);
  assert.match(h.reason, /rm-vocals-1/);
  assert.match(w.statuses[1], /rm-vocals-1/);
  assert.equal(w.ctx().sinks().length, 1, 'and it plays');
  await w.clock.advance(h.durationSec + 3);
  assert.equal(await settled(h.ended), 'settled');
});

await t('fallback: a file that will not decode in any format does the same', async () => {
  const w = world({ bad: /rm-vocals-1\/(opus|mp3)\/male-rock-1-ph1/ }); w.svc.unlock();
  const bad = G.createSong({ id: 'v', title: 'v', seed: 21, style: 'metal', generatorVersion: 5 });
  const h = await w.svc.playSongPreview(band('metal'), bad, { kind: 'studio' });
  // the bad file is only reached if the plan uses it; try seeds until one does
  let r = h, seed = 21;
  while (!r.fallback && seed < 60) { r.stop(); seed++; r = await w.svc.playSongPreview(band('metal'), song(seed, 'metal'), { kind: 'studio' }); }
  assert.ok(r.fallback, 'some song uses the damaged phrase');
  assert.match(r.reason, /male-rock-1-ph1/); assert.equal(r.engine, 'sample-v3');
});

await t('an Opus file the device cannot decode makes the loader switch to MP3, with no fallback', async () => {
  const w = world({ bad: /\.ogg$/ }); w.svc.unlock();
  const h = await w.svc.playSongPreview(band('pop'), song(5, 'pop'), { kind: 'studio' });
  assert.equal(h.fallback, false); assert.equal(h.engine, 'hybrid-v1');
  assert.equal(w.svc.stats().format, 'mp3');
  assert.deepEqual(kinds(w), ['loading', 'playing']);
});

await t('error: with nothing to play on, the status is error, the handle is silent, and nothing rejects', async () => {
  const w = world({ missing: ['rm-vocals-1', 'rm-proc-1'] }); w.svc.unlock();
  const h = await w.svc.playSongPreview(band('rock'), song(7, 'rock'), { kind: 'studio' });
  assert.deepEqual(kinds(w), ['loading', 'error']);
  assert.equal(h.engine, 'none'); assert.equal(await settled(h.ended), 'settled'); assert.equal(h.durationSec, 0);
  h.stop();
  assert.equal(w.ctx().sinks().length, 0);
  assert.equal(w.svc.currentStatus(), 'error');
});

await t('replaying a recording gives the same plan hash, every time, with the saved mix', async () => {
  const w = world({ config: {} }); w.svc.unlock();
  const s = song(8, 'indie'), b = band('indie', 70);
  const { record } = G.createRecording(s, b, 'take3', undefined, { mixLevels: { drums: -3, vocals: 4.5 } });
  const h1 = await w.svc.playRecording(s, record);
  assert.equal(h1.exact, true); assert.equal(h1.fallback, false);
  assert.equal(h1.planHash, record.planHash, 'the replay is the recorded plan');
  assert.deepEqual(h1.mixLevels, record.mixLevels);
  const h2 = await w.svc.playRecording(record, s);   // either argument order
  assert.equal(h2.planHash, record.planHash);
  const h3 = await w.svc.playRecording(s, record, { mixLevels: { guitar: 2 } });
  assert.equal(h3.planHash, record.planHash, 'the mix never changes the plan'); assert.deepEqual(h3.mixLevels, { guitar: 2 });
  h3.stop();
  const withLookup = world({ config: { getSong: (id) => (id === s.id ? s : undefined) } }); withLookup.svc.unlock();
  const h4 = await withLookup.svc.playRecording(record);
  assert.equal(h4.planHash, record.planHash);
  const lonely = world(); lonely.svc.unlock();
  const h5 = await lonely.svc.playRecording(record);
  assert.equal(h5.engine, 'none'); assert.equal(lonely.svc.currentStatus(), 'error'); assert.match(lonely.statuses.at(-1), /needs the song/);
});

await t('a recording that no longer regenerates identically, or names an unknown bank, plays as a flagged fallback', async () => {
  const w = world(); w.svc.unlock();
  const s = song(9, 'punk'), b = band('punk');
  const { record } = G.createRecording(s, b, 'take1');
  const drift = await w.svc.playRecording(s, { ...record, planHash: '0'.repeat(64) });
  assert.equal(drift.fallback, true); assert.equal(drift.exact, false); assert.match(drift.reason, /identically/);
  const unknownBank = await w.svc.playRecording(s, { ...record, drumBank: 'rm-drums-punk@9#000000000000' });
  assert.equal(unknownBank.fallback, true); assert.match(unknownBank.reason, /rm-drums-punk@9/);
  assert.ok(kinds(w).includes('fallback'));
  unknownBank.stop();
});

await t('page hidden pauses the audio clock; visible again resumes the same song', async () => {
  const w = world(); w.svc.unlock();
  const h = await w.svc.playSongPreview(band('rock'), song(12, 'rock'), { kind: 'studio' });
  const c = w.ctx();
  await w.clock.advance(2);
  const at = c.currentTime, made = c.count('bufferSource');
  w.doc.set('hidden');
  assert.equal(c.state, 'suspended');
  await w.clock.advance(5);
  assert.equal(c.currentTime, at, 'the audio clock stood still');
  assert.equal(c.count('bufferSource'), made, 'nothing new was scheduled');
  assert.equal(await settled(h.ended), 'pending');
  w.doc.set('visible');
  assert.equal(c.state, 'running');
  await w.clock.advance(h.durationSec + 3);
  assert.equal(await settled(h.ended), 'settled');
});

await t('unlock makes the context from the tap, resumes it, wakes the iOS session and ignores the silent switch', async () => {
  const w = world();
  assert.equal(w.contexts.length, 0, 'no context until asked');
  w.svc.unlock(); w.svc.unlock();
  assert.equal(w.contexts.length, 1); assert.ok(w.ctx().resumeCalls >= 1); assert.equal(w.ctx().state, 'running');
  assert.equal(w.nav.audioSession.type, 'playback');
  assert.ok(w.ctx().nodes.some((n) => n.kind === 'bufferSource' && n.starts.length === 1), 'a silent sample was started');
  const keep = world({ config: { ignoreSilentSwitch: false } }); keep.svc.unlock();
  assert.equal(keep.nav.audioSession.type, 'auto');
  const noAC = createAudioPreviewService({ createContext: () => { throw new Error('no audio here'); }, document: null, navigator: null });
  noAC.unlock();   // must not throw
  const h = await noAC.playSongPreview(band('rock'), song(1, 'rock'), { kind: 'studio' });
  assert.equal(h.engine, 'none'); assert.equal(noAC.currentStatus(), 'error');
});

await t('the loop engine (v4) and the round 3 engine (v3) play their own songs without a fallback', async () => {
  const w = world(); w.svc.unlock();
  const v4 = await w.svc.playSongPreview(band('indie'), G.createSong({ id: 'l', title: 'l', seed: 3, style: 'indie', generatorVersion: 4 }), { kind: 'studio' });
  assert.equal(v4.engine, 'loop-v1'); assert.equal(v4.fallback, false); assert.equal(v4.setMixLevels, undefined);
  assert.ok(w.fetched.some((u) => u.includes('rm-loops-indie-1')));
  const v3 = await w.svc.playSongPreview(band('rock'), G.createSong({ id: 'o', title: 'o', seed: 3, style: 'rock', generatorVersion: 3 }), { kind: 'live', gigId: 'g', demand: 0.7 });
  assert.equal(v3.engine, 'sample-v3'); assert.equal(v3.fallback, false);
  assert.ok(!kinds(w).includes('fallback') && !kinds(w).includes('error'));
  assert.equal(w.ctx().sinks().length >= 1, true);
  await w.clock.advance(0.3); assert.equal(w.ctx().sinks().length, 1);
});

await t('maxSeconds cuts a long song short with a fade', async () => {
  const w = world(); w.svc.unlock();
  const h = await w.svc.playSongPreview(band('rock'), song(14, 'rock'), { kind: 'studio' }, { maxSeconds: 5 });
  assert.equal(h.durationSec, 5);
  await w.clock.advance(4.5); assert.equal(await settled(h.ended), 'pending');
  await w.clock.advance(1.5); assert.equal(await settled(h.ended), 'settled');
  assert.equal(w.svc.currentStatus(), 'ready');
});

await t('faders can move while the song plays (hybrid and round 3 engines)', async () => {
  const w = world(); w.svc.unlock();
  const h = await w.svc.playSongPreview(band('rock'), song(15, 'rock'), { kind: 'studio', mixLevels: { guitar: 1 } });
  assert.equal(typeof h.setMixLevels, 'function');
  await w.clock.advance(2);
  const params = w.ctx().nodes.filter((n) => n.kind === 'gain').map((n) => n.gain.calls.length);
  h.setMixLevels({ drums: -4, guitar: 3, vocals: 2.5 });
  assert.deepEqual(h.mixLevels, { drums: -4, guitar: 3, vocals: 2.5 });
  const after = w.ctx().nodes.filter((n) => n.kind === 'gain').map((n) => n.gain.calls.length);
  assert.ok(after.some((n, i) => n > params[i]), 'gains were rescheduled');
  await w.clock.advance(1);
  h.stop();
  h.setMixLevels({ drums: 0 });   // after the end: harmless
});

await t('ten song switches keep what is decoded flat: never more than the song that is playing', async () => {
  const w = world(); w.svc.unlock();
  const styles = ['rock', 'metal', 'pop', 'punk', 'indie'], seen = [];
  for (let i = 0; i < 10; i++) {
    const style = styles[i % 5];
    await w.svc.playSongPreview(band(style), song(100 + i, style), { kind: 'studio' });
    const st = w.svc.stats();
    assert.ok(st.bytes <= st.lastLoad.bytes * 1.1, `switch ${i}: ${st.bytes} cached for a song that needs ${st.lastLoad.bytes}`);
    seen.push(st.bytes);
  }
  const first = Math.max(...seen.slice(0, 5)), last = Math.max(...seen.slice(5));
  assert.ok(last <= first * 1.1, `the second five switches use no more than the first five: ${last} vs ${first}`);
  await w.clock.advance(0.3);   // the fades finish and the old previews are cut off
  assert.equal(w.ctx().sinks().length, 1);
});

await t('the service is the only door: the game-facing names are all exported', async () => {
  const m = await import('../src/audio/AudioPreviewService.mts');
  for (const k of ['playSongPreview', 'playRecording', 'preload', 'unloadAll', 'stopPreview', 'onStatus', 'unlock', 'currentStatus', 'createAudioPreviewService', 'configure']) assert.equal(typeof m[k], 'function', k);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
