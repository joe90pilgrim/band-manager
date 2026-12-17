// Round 4 logic tests: loop bank, arrangement, performance, style fit, persistence.
//   node test/v4.test.mjs      (after python3 build.py)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as G from '../dist/gen/index.mjs';
import { DRUM_BANKS } from '../dist/gen/v4/bankIndex4.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const BANK = JSON.parse(fs.readFileSync(ROOT + 'bank/rm-loops-indie-1/bank.json', 'utf8'));
const results = {}; let pass = 0, fail = 0;
function t(name, fn) {
  const t0 = Date.now();
  try { const r = fn(); if (r !== undefined) results[name] = r; console.log(`  ok  ${name}  (${Date.now() - t0} ms)`); pass++; }
  catch (e) { console.log(`  FAIL ${name}\n       ${e.message.split('\n').join('\n       ')}`); fail++; }
}
const ROLES = [['drums1', 'drums'], ['bass1', 'bass'], ['gtr1', 'guitar']];
const band = (skill, traits = {}, chemistry = 0.6) => ({ style: 'indie', chemistry, members: ROLES.map(([id, role]) => ({ id, role, skill: typeof skill === 'object' ? skill[id] : skill, traits: traits[id] ?? [] })) });
const plan = (seed, b = band(80), ctx = { kind: 'studio', id: 'take1' }) => G.generatePlan4({ seed, style: 'indie' }, b, ctx);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const venue = (id) => G.VENUES.find((v) => v.id === id);
const tech = (sk, ctx, traits) => mean(Array.from({ length: 30 }, (_, i) => G.reviewGig({ plan: plan(i + 1, band(sk, traits), { ...ctx, id: 'n' + i }), venue: venue('indieVenue') }).technicalScore));

// ---- A. loop bank -------------------------------------------------------------------------
t('manifest validates and every bank file matches its hash', () => {
  const out = execFileSync('python3', [ROOT + 'tools/build_loopbank.py', '--check']).toString().trim();
  assert.equal(out, 'manifest ok');
  for (const L of BANK.loops) for (const f of ['opus', 'mp3']) {
    const buf = fs.readFileSync(ROOT + 'bank/rm-loops-indie-1/' + L.files[f].path);
    assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), L.files[f].sha256, L.id + ' ' + f);
  }
  assert.ok(G.LOOP_BANKS[BANK.ref], 'generator index names the built bank');
  assert.equal(G.DEFAULT_LOOP_BANK, BANK.ref);
  return { ref: BANK.ref, loops: BANK.loops.length };
});
t('every bank file traces back to a manifest entry with a known licence', () => {
  const man = JSON.parse(fs.readFileSync(ROOT + 'assets/loops/manifest.json', 'utf8'));
  const byId = new Map(man.loops.map((L) => [L.id, L]));
  const listed = new Set();
  for (const L of BANK.loops) {
    const e = byId.get(L.id);
    assert.ok(e && e.include, L.id + ' is not an included manifest entry');
    assert.notEqual(e.source.licence, 'unknown', L.id + ' has no confirmed licence');
    for (const f of ['opus', 'mp3']) listed.add(L.files[f].path);
  }
  for (const sub of ['opus', 'mp3']) for (const name of fs.readdirSync(ROOT + 'bank/rm-loops-indie-1/' + sub)) assert.ok(listed.has(sub + '/' + name), sub + '/' + name + ' is in no bank loop');
  return { bankLoops: BANK.loops.length, manifestEntries: man.loops.length };
});
t('the bank hash is frozen (a released bank is never rebuilt differently)', () => {
  const f = ROOT + 'test/golden/loopbank-rm-loops-indie-1.json';
  if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify({ ref: BANK.ref, bankHash: BANK.bankHash }));
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).bankHash, BANK.bankHash);
});

// ---- A2. drum banks per genre (m2) ---------------------------------------------------------
const DRUM_GENRES = ['rock', 'metal', 'punk', 'pop', 'indie'];
const drumBank = (g) => JSON.parse(fs.readFileSync(ROOT + `bank/rm-drums-${g}-1/bank.json`, 'utf8'));
t('each genre has a drum bank with a groove, a fill and an ending, and files that match their hashes', () => {
  const out = {};
  for (const g of DRUM_GENRES) {
    const b = drumBank(g);
    const kinds = new Set(b.parts.map((p) => p.part));
    for (const k of ['groove', 'fill', 'ending']) assert.ok(kinds.has(k), g + ' has no ' + k);
    for (const p of b.parts) for (const f of ['opus', 'mp3']) {
      const buf = fs.readFileSync(ROOT + `bank/rm-drums-${g}-1/` + p.files[f].path);
      assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), p.files[f].sha256, g + ' ' + p.id + ' ' + f);
    }
    assert.ok(DRUM_BANKS[b.ref], g + ' is in the generator index');
    assert.equal(DRUM_BANKS[b.ref].parts.length, b.parts.length);
    out[g] = b.ref;
  }
  assert.equal(Object.keys(DRUM_BANKS).length, DRUM_GENRES.length);
  return out;
});
t('drum banks stay under 15 MB decoded, and every part is a whole number of bars at the source tempo', () => {
  const mb = {};
  for (const g of DRUM_GENRES) {
    const b = drumBank(g); let bytes = 0;
    for (const p of b.parts) {
      assert.ok(Math.abs(p.samples / (b.beatsPerBar * 60 / b.bpm * b.sampleRate) - p.bars) < 0.001, g + ' ' + p.id + ' is not ' + p.bars + ' bar(s)');
      bytes += (p.samples + 2 * p.pad) * 2 * 4;
    }
    assert.equal(bytes, b.totals.decodedBytesAll);
    assert.ok(bytes < 15e6, g + ' decodes to ' + bytes);
    mb[g] = +(bytes / 1e6).toFixed(1) + ' MB';
  }
  return mb;
});
t('every drum bank traces to a shippable manifest entry', () => {
  const man = JSON.parse(fs.readFileSync(ROOT + 'assets/loops/manifest.json', 'utf8'));
  const byId = new Map(man.loops.map((L) => [L.id, L]));
  for (const g of DRUM_GENRES) {
    const b = drumBank(g); const e = byId.get(b.source);
    assert.ok(e && e.shipSafe && ['CC0-1.0', 'CC-BY-4.0'].includes(e.source.licence), g + ' source is not shippable');
    const listed = new Set(b.parts.flatMap((p) => [p.files.opus.path, p.files.mp3.path]));
    for (const sub of ['opus', 'mp3']) for (const name of fs.readdirSync(ROOT + `bank/rm-drums-${g}-1/` + sub)) assert.ok(listed.has(sub + '/' + name), sub + '/' + name + ' is in no part');
  }
});
t('the drum bank hashes are frozen', () => {
  for (const g of DRUM_GENRES) {
    const b = drumBank(g), f = ROOT + `test/golden/drumbank-rm-drums-${g}-1.json`;
    if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify({ ref: b.ref, bankHash: b.bankHash }));
    assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).bankHash, b.bankHash, g);
  }
});

// ---- B. arrangement ------------------------------------------------------------------------
t('300 songs are complete and 45 to 60 seconds long, tempo within 5%', () => {
  const secs = [];
  for (let s = 1; s <= 300; s++) {
    const p = plan(s); const sec = G.planSeconds4(p); secs.push(sec);
    assert.ok(sec >= 45 && sec <= 60, `seed ${s}: ${sec.toFixed(1)} s`);
    assert.deepEqual(p.sections.map((x) => x.type), ['intro', 'verse', 'chorus', 'turnaround', 'chorus', 'final']);
    assert.ok(Math.abs(p.rate - 1) <= 0.05 + 1e-9);
  }
  return { shortest: +Math.min(...secs).toFixed(1), longest: +Math.max(...secs).toFixed(1) };
});
t('seeds give distinct arrangements from the same loop pool', () => {
  const fps = new Set(), combos = new Set(), shapes = new Set();
  for (let s = 1; s <= 50; s++) {
    const p = plan(s), a = p.arrangement;
    fps.add(G.fingerprint(p)); combos.add([a.drums, a.bass, a.verseGuitar, a.chorusGuitar].join()); shapes.add([a.template, a.intro, a.verse, a.turnaround].join());
  }
  assert.equal(fps.size, 50);
  assert.ok(combos.size >= 6 && shapes.size >= 30);
  return { distinctSongs: fps.size, loopCombos: combos.size, distinctShapes: shapes.size };
});
t('the song does not depend on the band; one member’s skill leaves the others’ beats alone', () => {
  const a = G.fingerprint(plan(9, band(95))), b = G.fingerprint(plan(9, band(20)));
  // fingerprints differ only through performance fields, which fingerprint ignores
  assert.equal(a, b);
  const base = plan(9, band(60), { kind: 'live', id: 'g', demand: 0.6 }), c = plan(9, band({ drums1: 60, bass1: 15, gtr1: 60 }), { kind: 'live', id: 'g', demand: 0.6 });
  // others play the same beats and miss the same beats; their timing may move, because a weak player loosens the whole band (cohesion)
  const what = (st) => JSON.stringify(st.slices.map((x) => [x.i, x.l, x.s, x.m ?? 0]));
  assert.equal(what(base.stems[0]), what(c.stems[0])); assert.equal(what(base.stems[2]), what(c.stems[2]));
  assert.notDeepEqual(base.stems[1].slices, c.stems[1].slices);
});
t('a missing player drops their stem; keys and vocals play nothing in this bank', () => {
  const b = band(80); b.members = b.members.filter((m) => m.role !== 'bass'); b.members.push({ id: 'vox1', role: 'vocals', skill: 80 });
  const p = plan(3, b);
  assert.deepEqual(p.stems.map((s) => s.role), ['drums', 'guitar']);
});
t('deterministic and JSON-safe; v4 sources use only exact maths', () => {
  const a = plan(77, band(40), { kind: 'live', id: 'g', demand: 0.8, venue: 'pub' }), b = plan(77, band(40), { kind: 'live', id: 'g', demand: 0.8, venue: 'pub' });
  assert.equal(JSON.stringify(a), JSON.stringify(b)); assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  const bad = [];
  for (const f of fs.readdirSync(ROOT + 'src/gen/v4/')) {
    const src = fs.readFileSync(ROOT + 'src/gen/v4/' + f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const m = src.match(/Math\.(sin|cos|tan|log|log2|log10|exp|pow|sqrt|tanh|atan2|random|hypot|cbrt)\b/g); if (m) bad.push(f + ': ' + m.join(','));
  }
  assert.deepEqual(bad, []);
  return { planKB: +(JSON.stringify(a).length / 1024).toFixed(1) };
});

// ---- C. performance --------------------------------------------------------------------------
t('playing gets worse with lower skill and higher gig pressure; studio is tighter than live', () => {
  const rows = {
    'skill 90 studio': tech(90, { kind: 'studio' }), 'skill 90 live 0.5': tech(90, { kind: 'live', demand: 0.5 }),
    'skill 60 live 0.7': tech(60, { kind: 'live', demand: 0.7 }), 'skill 35 studio': tech(35, { kind: 'studio' }),
    'skill 35 live 0.3': tech(35, { kind: 'live', demand: 0.3 }), 'skill 35 live 0.9': tech(35, { kind: 'live', demand: 0.9 }),
  };
  const v = Object.values(rows);
  assert.ok(v[0] >= v[1] && v[1] > v[2] && v[3] > v[4] && v[4] > v[5]);
  assert.ok(rows['skill 90 studio'] > 9.5 && rows['skill 35 live 0.9'] < 3);
  return Object.fromEntries(Object.entries(rows).map(([k, x]) => [k, +x.toFixed(1)]));
});
t('traits work through the shared model (reliable, better live, better in studio)', () => {
  const big = { kind: 'live', demand: 0.85 };
  const all = (tr) => ({ drums1: [tr], bass1: [tr], gtr1: [tr] });
  const r = {
    plain_bigGig: tech(50, big), reliable_bigGig: tech(50, big, all('reliable')),
    plain_live: tech(45, { kind: 'live', demand: 0.3 }), betterLive_live: tech(45, { kind: 'live', demand: 0.3 }, all('betterLive')),
    plain_studio: tech(30, { kind: 'studio' }), betterStudio_studio: tech(30, { kind: 'studio' }, all('betterStudio')),
  };
  assert.ok(r.reliable_bigGig > r.plain_bigGig && r.betterLive_live > r.plain_live && r.betterStudio_studio > r.plain_studio);
  return Object.fromEntries(Object.entries(r).map(([k, x]) => [k, +x.toFixed(1)]));
});
t('the same gig replays identically; another night differs', () => {
  const g = { kind: 'live', id: 'gigA', demand: 0.7, venue: 'pub' };
  assert.equal(JSON.stringify(plan(5, band(50), g)), JSON.stringify(plan(5, band(50), g)));
  assert.notEqual(JSON.stringify(plan(5, band(50), g).stems), JSON.stringify(plan(5, band(50), { ...g, id: 'gigB' }).stems));
});
t('live tone: venue shapes the room; sloppy bands sound muddier; studio is clean', () => {
  const st = plan(5, band(50)).tone, tight = plan(5, band(90), { kind: 'live', id: 'g', demand: 0.3, venue: 'pub' }).tone, sloppy = plan(5, band(30), { kind: 'live', id: 'g', demand: 0.8, venue: 'pub' }).tone;
  assert.equal(st.mud, 0); assert.ok(sloppy.mud > tight.mud && sloppy.harsh > tight.harsh);
  assert.ok(plan(5, band(70), { kind: 'live', id: 'g', demand: 0.3, venue: 'popArena' }).tone.room > plan(5, band(70), { kind: 'live', id: 'g', demand: 0.3, venue: 'metalFest' }).tone.room);
  return { studio: st, pubTight: tight, pubSloppy: sloppy };
});

// ---- D. venue and crowd style fit with v4 plans ---------------------------------------------
t('style fit: reviews never improve as the crowd gets further from indie; cap holds', () => {
  const p = plan(11, band(95), { kind: 'live', id: 'g', demand: 0.3 });
  const rows = G.VENUES.map((v) => ({ v: v.id, ...G.reviewGig({ plan: p, venue: v }) })).sort((a, b) => a.mismatch - b.mismatch);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].finalReviewOutOf10 <= rows[i - 1].finalReviewOutOf10 + 1e-9, rows[i].v);
  for (const r of rows) { assert.ok(r.finalReviewOutOf10 <= r.reviewCap + 1e-9); assert.equal(r.technicalScore, rows[0].technicalScore); }
  return Object.fromEntries(rows.map((r) => [r.v, r.finalReviewOutOf10]));
});
t('style fit: skill never changes fit; reviewing as another style reproduces round 3 (pop band at a metal festival is 8.0)', () => {
  const lo = G.reviewGig({ plan: plan(11, band(30), { kind: 'live', id: 'g', demand: 0.3 }), venue: venue('metalClub') });
  const hi = G.reviewGig({ plan: plan(11, band(95), { kind: 'live', id: 'g', demand: 0.3 }), venue: venue('metalClub') });
  assert.equal(lo.styleFitScore, hi.styleFitScore); assert.equal(lo.reviewCap, hi.reviewCap);
  const asPop = G.reviewGig({ plan: { ...plan(11, band(95), { kind: 'live', id: 'g', demand: 0.3 }), style: 'pop' }, venue: venue('metalFest') });
  assert.equal(asPop.finalReviewOutOf10, 8); assert.ok(asPop.flags.includes('capped'));
  return { indieAtMetalClub_skill30: lo.finalReviewOutOf10, indieAtMetalClub_skill95: hi.finalReviewOutOf10, popBandAtMetalFest: asPop.finalReviewOutOf10 };
});

// ---- E. persistence ----------------------------------------------------------------------------
t('songs and recordings survive JSON, a fresh process and reload, with the bank resolved', () => {
  const songs = [1, 2, 3, 4, 5].map((s) => G.createSong({ id: 's' + s, title: 'Song ' + s, seed: s * 1001, style: 'indie', generatorVersion: 4 }));
  const recs = songs.map((s, i) => G.createRecording(s, band(60 + i * 5, { gtr1: ['betterStudio'] }), 'take1').record);
  for (const s of songs) { assert.equal(s.loopBank, BANK.ref); assert.ok(G.verifySong(s)); }
  const file = ROOT + 'test/persist4_fixture.json';
  fs.writeFileSync(file, JSON.stringify({ songs, recs }));
  const out = execFileSync('node', ['--input-type=module', '-e', `
    import * as G from '${pathToFileURL(ROOT + 'dist/gen/index.mjs').href}'; import fs from 'node:fs';
    const { songs, recs } = JSON.parse(fs.readFileSync(${JSON.stringify(file)}, 'utf8'));
    const ok = recs.map((r, i) => { const p = G.playRecording(songs[i], r); return G.verifySong(songs[i]) && p.loopBank === r.loopBank; });
    let unknown = 'no error'; try { G.regenerate({ ...songs[0], loopBank: 'rm-loops-indie@9#000000000000' }, { style: 'indie', members: [] }, { kind: 'studio', id: 'x' }); } catch (e) { unknown = e.message; }
    console.log(JSON.stringify({ ok, unknown }));`]).toString();
  fs.unlinkSync(file);
  const r = JSON.parse(out);
  assert.deepEqual(r.ok, [true, true, true, true, true]); assert.match(r.unknown, /not in this build/);
  return { songRecordBytes: JSON.stringify(songs[0]).length, recordingRecordBytes: JSON.stringify(recs[0]).length, unknownBank: r.unknown };
});

fs.writeFileSync(ROOT + 'test/v4_results.json', JSON.stringify(results, null, 1));
console.log(`\n${pass} passed${fail ? `, ${fail} FAILED` : ''}`);
process.exit(fail ? 1 : 0);
