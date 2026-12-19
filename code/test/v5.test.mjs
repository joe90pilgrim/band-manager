// Round 4 hybrid engine tests: generator v5 (round 3 band playing notes, over real drums and real vocals).
//   node test/v5.test.mjs      (after build: tsc -p .)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as G from '../dist/gen/index.mjs';
import * as M from '../src/render/mixDefaults.mjs';
import { compose3, idealPart3 } from '../dist/gen/v3/compose3.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const results = {}; let pass = 0, fail = 0;
function t(name, fn) {
  const t0 = Date.now();
  try { const r = fn(); if (r !== undefined) results[name] = r; console.log(`  ok  ${name}  (${Date.now() - t0} ms)`); pass++; }
  catch (e) { console.log(`  FAIL ${name}\n       ${e.message.split('\n').join('\n       ')}`); fail++; }
}
const STYLES = Object.keys(G.STYLES);
const ROLES = [['drums1', 'drums'], ['bass1', 'bass'], ['gtr1', 'guitar'], ['keys1', 'keys'], ['vox1', 'vocals'], ['gtr2', 'guitar'], ['vox2', 'vocals']];
const band = (style, skill = 80, traits = {}, chemistry = 0.6) => ({ style, chemistry, members: ROLES.map(([id, role]) => ({ id, role, skill: typeof skill === 'object' ? skill[id] : skill, flair: 50, traits: traits[id] ?? [] })) });
const plan = (seed, style, b = band(style), ctx = { kind: 'studio', id: 'take1' }) => G.generatePlan5({ seed, style }, b, ctx);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const drumJson = (style) => JSON.parse(fs.readFileSync(ROOT + `bank/rm-drums-${style}-1/bank.json`, 'utf8'));
const vocalJson = JSON.parse(fs.readFileSync(ROOT + 'bank/rm-vocals-1/bank.json', 'utf8'));

// ---- A. the song ---------------------------------------------------------------------------------
t('300 songs per style are complete and at most 60 seconds', () => {
  const out = {};
  for (const style of STYLES) {
    const secs = [], bars = [];
    for (const seed of SEEDS) {
      const p = plan(seed, style);
      assert.equal(p.generator, 5); assert.equal(p.engine, 'hybrid-v1');
      let at = 0; for (const s of p.sections) { assert.equal(s.start, at); at += s.bars; assert.ok(s.bars > 0); }
      assert.equal(at, p.bars, 'sections cover every bar');
      assert.equal(p.sections[p.sections.length - 1].type, 'outro'); assert.equal(p.sections[p.sections.length - 1].bars, 1);
      assert.equal(p.endStep, (p.bars - 1) * 16);
      const kinds = p.stems.map((s) => s.kind).sort();
      assert.deepEqual(kinds, ['bass', 'keys', 'lead', 'rhythm'], `${style}/${seed}: note stems`);
      for (const s of p.stems) assert.ok(s.events.length > 0 && s.events.every((e) => e.s >= 0 && e.s < p.bars * 16), `${style}/${seed} ${s.kind} events inside the song`);
      assert.ok(p.drums && p.drums.slices.length > 0, 'drums');
      const last = p.drums.slices[p.drums.slices.length - 1];
      assert.equal(last.i, (p.bars - 1) * 4, 'the ending hit is on the final bar'); assert.ok(last.h > 0);
      assert.ok(p.vocals.some((v) => v.role === 'lead' && v.hits.length > 0), 'a lead vocal');
      const sec = G.planSeconds5(p); assert.ok(sec <= 60 && sec >= 30, `${style}/${seed}: ${sec} s`);
      secs.push(sec); bars.push(p.bars);
    }
    out[style] = { minSec: +Math.min(...secs).toFixed(1), maxSec: +Math.max(...secs).toFixed(1), minBars: Math.min(...bars), maxBars: Math.max(...bars) };
  }
  return out;
});
t('the drum rate is within +-10% for every style over 300 seeds, and equals song tempo / loop tempo', () => {
  const out = {};
  for (const style of STYLES) {
    const bank = drumJson(style), rates = [], trimmed = [];
    for (const seed of SEEDS) {
      const p = plan(seed, style);
      assert.equal(p.bankBpm, bank.bpm); assert.equal(p.drumBank, bank.ref);
      assert.ok(p.rate >= 0.9 - 1e-9 && p.rate <= 1.1 + 1e-9, `${style}/${seed}: rate ${p.rate}`);
      assert.ok(Math.abs(p.rate - p.bpm / p.bankBpm) < 1e-4);
      rates.push(p.rate); trimmed.push(p.trimmedBars);
    }
    out[style] = { rateMin: Math.min(...rates), rateMax: Math.max(...rates), songsTrimmed: trimmed.filter((x) => x > 0).length };
  }
  return out;
});
t('drums: an intro hit first, a groove per section, an ending last, and fills only on the bars before a section change', () => {
  for (const style of STYLES) {
    const bank = G.DRUM_BANKS[G.defaultDrumBank(style)];
    const partOf = Object.fromEntries(bank.parts.map((x) => [x.id, x.part]));
    for (const seed of SEEDS) {
      const p = plan(seed, style);
      const before = new Set(p.sections.slice(0, -1).map((s) => (s.start + s.bars - 1))), final = p.bars - 1;
      const perBar = new Map();
      for (const x of p.drums.slices) { const b = Math.floor(x.i / 4); (perBar.get(b) ?? perBar.set(b, []).get(b)).push(x); assert.ok(partOf[x.l], `${x.l} is in the bank`); }
      assert.equal(perBar.size, p.bars, 'every bar has drums');
      for (const [b, xs] of perBar) {
        const kinds = new Set(xs.map((x) => partOf[x.l]));
        assert.equal(kinds.size, 1, 'one part per bar');
        const k = [...kinds][0];
        if (k === 'fill') assert.ok(before.has(b), `${style}/${seed}: fill on bar ${b}, which is not before a section change`);
        if (k === 'ending') assert.equal(b, final);
        if (k === 'intro') assert.equal(b, 0);
        if (b === final) assert.equal(k, 'ending');
        if (before.has(b) && b > 0) assert.equal(k, 'fill', 'every bar before a change is a fill');
        if (k === 'groove') for (const x of xs) assert.ok(x.s >= 0 && x.s < bank.parts.find((q) => q.id === x.l).bars * 4);
      }
    }
  }
});
t('notes are the frozen round 3 parts (bass, guitars, keys) with only the cut bars removed', () => {
  let checked = 0;
  for (const style of STYLES) for (const seed of SEEDS.slice(0, 60)) {
    const c5 = G.compose5(seed, style, G.defaultDrumBank(style), G.DEFAULT_VOCAL_BANK), c3 = compose3(seed, style);
    if (c5.trimmedBars) continue;
    assert.equal(c5.bars, c3.bars);
    for (const kind of ['bass', 'rhythm', 'lead', 'keys']) assert.deepEqual(c5.notes[kind], idealPart3(kind, c3, { id: 'ref', role: 'bass', skill: 100, flair: 50 }), `${style}/${seed} ${kind}`);
    checked++;
  }
  return { songsCompared: checked };
});
t('seeds give distinct songs, and a song never depends on the band', () => {
  const style = 'rock', hashes = new Set(SEEDS.slice(0, 80).map((s) => plan(s, style).compositionHash));
  assert.ok(hashes.size >= 78, 'distinct songs: ' + hashes.size);
  for (const style of STYLES) for (const seed of [1, 42, 777]) {
    const want = G.fingerprint(plan(seed, style, G.referenceBand(style)));
    const bands = [band(style, 20), band(style, 100, { drums1: ['reliable'] }, 0.1),
      { style, members: ROLES.slice(0, 3).map(([id, role]) => ({ id, role, skill: 55 })) },        // no keys or singers
      { style, members: [{ id: 'solo', role: 'bass', skill: 90 }] }];
    for (const b of bands) { const p = plan(seed, style, b); assert.equal(G.fingerprint(p), want); assert.equal(p.compositionHash, want); }
    assert.equal(G.fingerprint(plan(seed, style, band(style), { kind: 'live', id: 'g1', demand: 0.9, venue: 'pub' })), want, 'nor on the context');
    assert.ok(G.verifySong(G.createSong({ id: 'x', title: 'x', seed, style, generatorVersion: 5 })));
  }
});
t('one member’s skill leaves the others’ notes and missed beats alone', () => {
  const ctx = { kind: 'live', id: 'g', demand: 0.6 };
  const skills = (g) => ({ drums1: 60, bass1: 60, gtr1: g, keys1: 60, vox1: 60, gtr2: 60, vox2: 60 });
  const a = plan(9, 'punk', band('punk', skills(60)), ctx), b = plan(9, 'punk', band('punk', skills(15)), ctx);
  // others play the same beats, phrases and notes; their timing may move, because a weak player loosens the whole band (cohesion)
  const slices = (p) => JSON.stringify(p.drums.slices.map((x) => [x.i, x.l, x.s, x.p ?? -1, x.m ?? 0]));
  const hits = (p) => JSON.stringify(p.vocals.map((v) => v.hits.map((h) => [h.i, h.l, h.sh, h.p ?? '', h.m ?? 0])));
  const notes = (p, id) => JSON.stringify(p.stems.find((x) => x.id === id).events.map((e) => [e.s, e.n, e.d]));
  assert.equal(slices(a), slices(b)); assert.equal(hits(a), hits(b));
  for (const id of ['bass1', 'keys1', 'gtr2']) assert.equal(notes(a, id), notes(b, id));
  assert.notEqual(notes(a, 'gtr1'), notes(b, 'gtr1'));
});

// ---- B. vocals -----------------------------------------------------------------------------------------
t('vocals: items and shifts exist in the bank; verses every 2 bars just after the downbeat; choruses alternate a hook; backing in choruses', () => {
  const ix = Object.fromEntries(G.VOCAL_BANKS[G.DEFAULT_VOCAL_BANK].items.map((x) => [x.id, x]));
  const shifts = G.VOCAL_BANKS[G.DEFAULT_VOCAL_BANK].shifts;
  const stat = {};
  for (const style of STYLES) {
    const voicesSeen = new Set(); let outOfKey = 0;
    for (const seed of SEEDS) {
      const p = plan(seed, style), secOf = (beat) => p.sections.find((s) => Math.floor(beat / 4) >= s.start && Math.floor(beat / 4) < s.start + s.bars);
      for (const v of p.vocals) for (const h of v.hits) {
        assert.ok(ix[h.l], h.l + ' is in the bank'); assert.equal(ix[h.l].voice, v.voice); assert.ok(shifts.includes(h.sh) && ix[h.l].shifts.includes(h.sh));
        const s = secOf(h.i); assert.ok(s, 'inside the song'); assert.notEqual(s.type, 'outro');
        if (v.role === 'lead') assert.ok(s.type === 'verse' || s.type === 'chorus');
        else assert.equal(s.type, 'chorus', 'backing only in choruses');
      }
      const lead = p.vocals.find((v) => v.role === 'lead'); voicesSeen.add(lead.voice);
      if (!p.vocalPlan.lead.inKey) outOfKey++;
      if (style !== 'pop') {   // phrases: one every 2 bars, verses a half beat after the downbeat, choruses on it
        const hook = new Set();
        for (const h of lead.hits) {
          const s = secOf(h.i), at = h.i - s.start * 4;
          if (s.type === 'verse') assert.equal(at % 8, 0.5); else { assert.equal(at % 8, 0); hook.add(h.l); }
          assert.ok(ix[h.l].durationSeconds < 8 * 60 / p.bpm, 'a phrase fits its 2 bars');
        }
        assert.ok(hook.size <= 2, 'the chorus hook is two phrases');
      } else assert.ok(lead.hits.every((h) => h.len === 0.95), 'pop sings chops');
      for (const v of p.vocals) assert.equal(p.vocalPlan[v.role].voice, v.voice);
    }
    stat[style] = { leadVoices: [...voicesSeen], leadOutOfKeyBySemitone: outOfKey };
  }
  return stat;
});
t('a vocal in a key the bank cannot reach by 3 semitones is flagged, never silently wrong', () => {
  for (const style of STYLES) for (const seed of SEEDS) {
    const p = plan(seed, style), lp = p.vocalPlan.lead;
    assert.equal(typeof lp.inKey, 'boolean'); assert.ok(Math.abs(lp.shift) <= 3);
  }
});
t('unknown banks, or a bank for the wrong genre, fail with a clear error', () => {
  assert.throws(() => G.generatePlan5({ seed: 1, style: 'rock', drumBank: 'rm-drums-rock@9#000000000000' }, band('rock')), /Drum bank rm-drums-rock@9#000000000000 is not in this build/);
  assert.throws(() => G.generatePlan5({ seed: 1, style: 'rock', vocalBank: 'rm-vocals@9#000000000000' }, band('rock')), /Vocal bank rm-vocals@9#000000000000 is not in this build/);
  assert.throws(() => G.generatePlan5({ seed: 1, style: 'rock', drumBank: G.defaultDrumBank('pop') }, band('rock')), /only plays pop; song is rock/);
});

// ---- C. banks on disk ---------------------------------------------------------------------------------------
t('every drum part and vocal file a plan names exists in the built banks; decoded memory per song stays under 35 MB', () => {
  const out = {};
  for (const style of STYLES) {
    const dj = drumJson(style); let worst = 0;
    for (const seed of SEEDS.slice(0, 100)) {
      const p = plan(seed, style); let bytes = 0;
      const parts = new Set(p.drums.slices.map((x) => x.l));
      for (const id of parts) { const P = dj.parts.find((q) => q.id === id); assert.ok(P, id); assert.ok(fs.existsSync(ROOT + `bank/rm-drums-${style}-1/` + P.files.opus.path)); bytes += P.samples * 2 * 4 * 1.09; }
      const items = new Set(p.vocals.flatMap((v) => v.hits.flatMap((h) => [`${h.l}|${h.sh}`, ...(h.p ? [`${h.p}|${h.sh}`] : [])])));
      for (const k of items) { const [id, sh] = k.split('|'); const it = vocalJson.items.find((q) => q.id === id), f = it.files[sh]; assert.ok(f, k); assert.ok(fs.existsSync(ROOT + 'bank/rm-vocals-1/' + f.opus.path)); bytes += it.samples * it.channels * 4 * 1.09; }
      worst = Math.max(worst, bytes);
    }
    assert.ok(worst < 35e6, style + ' ' + worst);
    out[style] = { worstDecodedMB: +(worst / 1e6).toFixed(1) };
  }
  return out;
});

// ---- D. performance ----------------------------------------------------------------------------------------------
const tight = (p) => p.drums.slices.map((x) => x.off ?? 0);
t('playing gets worse with lower skill and under gig pressure; studio is tighter than live', () => {
  const rows = {};
  for (const [name, skill, ctx] of [['skill 90 studio', 90, { kind: 'studio' }], ['skill 90 live 0.5', 90, { kind: 'live', demand: 0.5 }], ['skill 35 live 0.9', 35, { kind: 'live', demand: 0.9 }], ['skill 35 studio', 35, { kind: 'studio' }]]) {
    const sdMs = [], missed = [], slips = [], offKey = [], droppedBars = [];
    for (let i = 1; i <= 40; i++) {
      const p = plan(i, 'rock', band('rock', skill), { ...ctx, id: 'n' + i });
      sdMs.push(sd(tight(p)) * 1000);
      for (const v of p.vocals) { missed.push(v.hits.filter((h) => h.m).length / v.hits.length); offKey.push(sd(v.hits.filter((h) => h.det !== undefined).map((h) => h.det))); }
      slips.push(Object.values(p.stats).reduce((a, s) => a + s.wrong, 0) / Object.values(p.stats).reduce((a, s) => a + s.ideal, 0));
      droppedBars.push(Object.values(p.stats).reduce((a, s) => a + s.dropped, 0) / Object.values(p.stats).reduce((a, s) => a + s.ideal, 0));
    }
    rows[name] = { drumTimingSdMs: +mean(sdMs).toFixed(2), vocalsMissed: +mean(missed).toFixed(3), vocalTuningSdCents: +mean(offKey).toFixed(1), slipRate: +mean(slips).toFixed(3), droppedShare: +mean(droppedBars).toFixed(3) };
  }
  assert.ok(rows['skill 35 live 0.9'].drumTimingSdMs > 2 * rows['skill 90 studio'].drumTimingSdMs);
  assert.ok(rows['skill 35 live 0.9'].slipRate > rows['skill 90 studio'].slipRate && rows['skill 35 live 0.9'].vocalTuningSdCents > rows['skill 90 studio'].vocalTuningSdCents);
  assert.ok(rows['skill 35 live 0.9'].droppedShare > rows['skill 90 studio'].droppedShare);
  assert.ok(rows['skill 90 live 0.5'].drumTimingSdMs >= rows['skill 90 studio'].drumTimingSdMs * 0.99);
  assert.ok(rows['skill 35 studio'].drumTimingSdMs < rows['skill 35 live 0.9'].drumTimingSdMs);
  return rows;
});
t('a missing player drops their stem: no singer means no vocals, no drummer means no drums', () => {
  const noSingers = { style: 'indie', members: ROLES.filter(([, r]) => r !== 'vocals').map(([id, role]) => ({ id, role, skill: 70 })) };
  const p = plan(5, 'indie', noSingers); assert.deepEqual(p.vocals, []); assert.ok(p.drums);
  const noDrums = { style: 'indie', members: ROLES.filter(([, r]) => r !== 'drums').map(([id, role]) => ({ id, role, skill: 70 })) };
  assert.equal(plan(5, 'indie', noDrums).drums, null);
  const oneSinger = { style: 'indie', members: ROLES.filter(([id]) => id !== 'vox2').map(([id, role]) => ({ id, role, skill: 70 })) };
  assert.deepEqual(plan(5, 'indie', oneSinger).vocals.map((v) => v.role), ['lead']);
});
t('the same gig replays identically; another night differs', () => {
  const g = (id) => plan(11, 'metal', band('metal', 50), { kind: 'live', id, demand: 0.7, venue: 'metalClub' });
  assert.equal(JSON.stringify(g('a')), JSON.stringify(g('a'))); assert.notEqual(JSON.stringify(g('a')), JSON.stringify(g('b')));
});
t('live tone: venue shapes the room; sloppy bands sound muddier; studio is clean', () => {
  const live = (skill, venue) => plan(3, 'punk', band('punk', skill), { kind: 'live', id: 'x', demand: 0.5, venue }).tone;
  assert.equal(plan(3, 'punk').tone.context, 'studio'); assert.equal(plan(3, 'punk').tone.mud, 0);
  assert.ok(live(20, 'pub').mud > live(95, 'pub').mud); assert.notEqual(live(60, 'pub').room, live(60, 'popArena').room);
});

// ---- E. determinism and persistence ---------------------------------------------------------------------------------
t('deterministic and JSON-safe; v5 sources use only exact maths', () => {
  const a = plan(77, 'metal', band('metal', 40), { kind: 'live', id: 'g', demand: 0.8, venue: 'pub' }), b = plan(77, 'metal', band('metal', 40), { kind: 'live', id: 'g', demand: 0.8, venue: 'pub' });
  assert.equal(JSON.stringify(a), JSON.stringify(b)); assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  for (const style of STYLES) for (const seed of [3, 8, 21]) { const p = plan(seed, style, band(style, 45), { kind: 'live', id: 'rt', demand: 0.6 }); assert.deepEqual(JSON.parse(JSON.stringify(p)), p, 'JSON round trip'); }
  const bad = [];
  for (const f of fs.readdirSync(ROOT + 'src/gen/v5/')) {
    const src = fs.readFileSync(ROOT + 'src/gen/v5/' + f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const m = src.match(/Math\.(sin|cos|tan|log|log2|log10|exp|pow|sqrt|tanh|atan2|random|hypot|cbrt)\b/g); if (m) bad.push(f + ': ' + m.join(','));
  }
  assert.deepEqual(bad, []);
  return { planKB: +(JSON.stringify(a).length / 1024).toFixed(1) };
});
t('songs and recordings survive JSON, a fresh process and reload, naming their banks', () => {
  const songs = STYLES.map((style, i) => G.createSong({ id: style + '5', title: style, seed: 4321 + i, style, generatorVersion: 5 }));
  const recs = songs.map((s, i) => G.createRecording(s, band(s.style, 55 + i * 8, { gtr1: ['betterStudio'] }), 'take1', 'rm-proc@1#b0825313e1c5').record);
  for (const s of songs) { assert.equal(s.generatorVersion, 5); assert.equal(s.drumBank, G.defaultDrumBank(s.style)); assert.equal(s.vocalBank, G.DEFAULT_VOCAL_BANK); assert.ok(G.verifySong(s)); assert.ok(s.durationSec <= 60); }
  for (const r of recs) { assert.ok(r.drumBank && r.vocalBank); }
  const file = ROOT + 'test/persist5_fixture.json';
  fs.writeFileSync(file, JSON.stringify({ songs, recs }));
  const out = execFileSync('node', ['--input-type=module', '-e', `
    import * as G from '${pathToFileURL(ROOT + 'dist/gen/index.mjs').href}'; import fs from 'node:fs';
    const { songs, recs } = JSON.parse(fs.readFileSync('${file.replace(/\\/g, '/')}', 'utf8'));
    const ok = recs.map((r, i) => { const p = G.playRecording(songs[i], r); return G.verifySong(songs[i]) && p.drumBank === r.drumBank && p.vocalBank === r.vocalBank; });
    let unknown = 'no error'; try { G.playRecording(songs[0], { ...recs[0], drumBank: 'rm-drums-' + songs[0].style + '@9#000000000000' }); } catch (e) { unknown = e.message; }
    let unknownV = 'no error'; try { G.regenerate({ ...songs[0], vocalBank: 'rm-vocals@9#000000000000' }, { style: songs[0].style, members: [] }, { kind: 'studio', id: 'x' }); } catch (e) { unknownV = e.message; }
    console.log(JSON.stringify({ ok, unknown, unknownV }));`]).toString();
  fs.unlinkSync(file);
  const r = JSON.parse(out);
  assert.deepEqual(r.ok, STYLES.map(() => true)); assert.match(r.unknown, /Drum bank .* is not in this build/); assert.match(r.unknownV, /Vocal bank .* is not in this build/);
  return { songRecordBytes: JSON.stringify(songs[0]).length, recordingRecordBytes: JSON.stringify(recs[0]).length, unknownDrumBank: r.unknown, unknownVocalBank: r.unknownV };
});
t('an edited recording is caught: the hash no longer matches', () => {
  const s = G.createSong({ id: 'e', title: 'e', seed: 5, style: 'pop', generatorVersion: 5 });
  const { record } = G.createRecording(s, band('pop', 60), 'take1');
  assert.throws(() => G.playRecording(s, { ...record, lineup: band('pop', 61) }), /no longer regenerates identically/);
});
t('mix levels: stored with the recording, survive JSON and a fresh process, and never touch the plan hash', () => {
  const s = G.createSong({ id: 'm', title: 'm', seed: 77, style: 'indie', generatorVersion: 5 });
  const plain = G.createRecording(s, band('indie', 70), 'take1').record;
  const mixed = G.createRecording(s, band('indie', 70), 'take1', undefined, { mixLevels: { drums: 3.3, vocals: -20, keys: -2, bogus: 5 } }).record;
  assert.equal(plain.planHash, mixed.planHash, 'the mix never enters the plan');
  assert.equal(plain.mixLevels, undefined); assert.equal(plain.mixHash, undefined);
  assert.deepEqual(mixed.mixLevels, { drums: 3.5, keys: -2, vocals: -12 }, 'snapped to 0.5 dB and clamped to +-12');
  assert.throws(() => G.playRecording(s, { ...mixed, mixLevels: { ...mixed.mixLevels, drums: 4 } }), /do not match their hash/);
  assert.ok(G.playRecording(s, plain)); assert.ok(G.playRecording(s, mixed));
  const file = ROOT + 'test/persist5_mix_fixture.json';
  fs.writeFileSync(file, JSON.stringify({ s, mixed: JSON.parse(JSON.stringify(mixed)) }));
  const out = execFileSync('node', ['--input-type=module', '-e', `
    import * as G from '${pathToFileURL(ROOT + 'dist/gen/index.mjs').href}'; import * as M from '${pathToFileURL(ROOT + 'src/render/mixDefaults.mjs').href}'; import fs from 'node:fs';
    const { s, mixed } = JSON.parse(fs.readFileSync('${file.replace(/\\/g, '/')}', 'utf8'));
    G.playRecording(s, mixed);
    console.log(JSON.stringify(M.resolveLevels(s.style, mixed.mixLevels)));`]).toString();
  fs.unlinkSync(file);
  const here = M.resolveLevels('indie', mixed.mixLevels);
  assert.deepEqual(JSON.parse(out), here, 'same levels in a fresh process');
  const flat = M.resolveLevels('indie', {}), up = M.resolveLevels('indie', { drums: 3.5 });
  assert.equal(up.drums - flat.drums, 3.5); assert.equal(up.bass, flat.bass);
  assert.equal(M.snapOffset(99), 12); assert.equal(M.snapOffset(-99), -12); assert.equal(M.snapOffset(0.26), 0.5);
  for (const style of STYLES) for (const k of ['drums', 'bass', 'guitar', 'keys', 'vocals', 'lead', 'backing']) assert.ok(Number.isFinite(M.DEFAULT_MIX[style][k]), style + ' ' + k);
  return { indieDefaults: flat };
});

fs.writeFileSync(ROOT + 'test/v5_results.json', JSON.stringify(results, null, 1));
console.log(`\n${pass} passed${fail ? `, ${fail} FAILED` : ''}`);
process.exit(fail ? 1 : 0);
