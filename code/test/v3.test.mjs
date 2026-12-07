// Round 3 logic tests: generator v3 (60 s songs, genre idioms, independent vocals) and gig reviews.
// Run: node test/v3.test.mjs   (writes test/v3_results.json)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as G from '../dist/gen/index.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROLES = [['drums1', 'drums'], ['bass1', 'bass'], ['gtr1', 'guitar'], ['keys1', 'keys'], ['vox1', 'vocals'], ['gtr2', 'guitar'], ['vox2', 'vocals']];
const STYLES = ['punk', 'rock', 'metal', 'pop', 'indie'];
const mk = (style, skill) => ({ style, chemistry: 0.6, members: ROLES.map(([id, role]) => ({ id, role, skill, flair: 50 })) });
const studio = { kind: 'studio', id: 'take1' };
const gen = (v, style, seed, band = mk(style, 90), ctx = studio) => G.regenerate({ seed, style, generatorVersion: v }, band, ctx);
const R = {};
let pass = 0;
const t = (name, fn) => { const t0 = Date.now(); fn(); pass++; console.log(`  ok  ${name}  (${Date.now() - t0} ms)`); };
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const stem = (p, kind) => p.stems.find((s) => s.kind === kind);
const top = (n) => (Array.isArray(n) ? Math.max(...n) : n);

console.log('D. 60-second songs');
t('30 seeds per style: complete structure, 40 to 60 s including the ring-out', () => {
  const lens = {};
  for (const style of STYLES) {
    const L = [];
    for (let seed = 1; seed <= 30; seed++) {
      const p = gen(3, style, seed);
      let b = 0; for (const s of p.sections) { assert.equal(s.start, b); b += s.bars; }
      assert.equal(b, p.bars);
      const types = p.sections.map((s) => s.type);
      assert.equal(types[0], 'intro'); assert.equal(types.at(-1), 'outro'); assert.equal(p.sections.at(-1).bars, 1);
      assert.ok(types.includes('verse') && types.filter((x) => x === 'chorus').length === 2 && (types.includes('solo') || types.includes('bridge')), types.join());
      const secs = G.planSeconds3(p); L.push(secs);
      assert.ok(secs <= 60 && secs >= 40, `${style}/${seed}: ${secs}`);
      for (const s of p.stems) for (const e of s.events) assert.ok(e.s <= p.endStep);
    }
    lens[style] = { min: +Math.min(...L).toFixed(1), max: +Math.max(...L).toFixed(1), mean: +mean(L).toFixed(1) };
  }
  R.songSeconds = lens;
});
t('songs end on a held chord with a crash', () => {
  for (const style of STYLES) for (const seed of [1, 2, 3]) {
    const p = gen(3, style, seed, mk(style, 100));   // perfect players: no fumbled final chord
    assert.ok(stem(p, 'drums').events.some((e) => e.s === p.endStep && e.drum === 'c'));
    for (const k of ['bass', 'rhythm', 'keys', 'lead']) { const e = stem(p, k).events.at(-1); assert.equal(e.s, p.endStep); assert.ok(e.d >= 12); }
  }
});
t('every chorus in a song carries the same vocal hook', () => {
  for (const style of STYLES) for (const seed of [1, 2, 3, 4]) {
    const p = gen(3, style, seed, mk(style, 100)), v = stem(p, 'vocals');
    const ch = p.sections.filter((s) => s.type === 'chorus').map((c) => v.events.filter((e) => e.s >= c.start * 16 && e.s < (c.start + c.bars) * 16).map((e) => [e.s - c.start * 16, e.n]));
    const n = Math.min(...ch.map((x) => x.length)); assert.ok(n > 4);
    assert.equal(JSON.stringify(ch[0].slice(0, n)), JSON.stringify(ch[1].slice(0, n)), `${style}/${seed}`);
  }
});

console.log('B. Genre idioms');
function features(p) {
  const bars = p.bars - 1, dr = stem(p, 'drums').events, bs = stem(p, 'bass').events, rh = stem(p, 'rhythm').events;
  const keys = stem(p, 'keys').events, voc = stem(p, 'vocals').events;
  const all = [...dr, ...bs, ...rh];
  const pcs = new Set(); for (let b = 0; b < bars; b++) { const e = bs.find((x) => Math.floor(x.s / 16) === b && x.s % 16 === 0); if (e) pcs.add((((e.n - p.root) % 12) + 12) % 12); }
  return {
    bpm: p.bpm,
    kicksPerBar: dr.filter((e) => e.drum === 'k').length / bars,
    snaresPerBar: dr.filter((e) => e.drum === 's').length / bars,
    cymbalsPerBar: dr.filter((e) => ['h', 'o', 'r', 'c'].includes(e.drum)).length / bars,
    offbeat16th: all.filter((e) => e.s % 2 === 1).length / all.length,
    offbeat8th: all.filter((e) => e.s % 4 === 2).length / all.length,
    bassPitch: mean(bs.map((e) => e.n)) - p.root,
    bassPerBar: bs.length / bars,
    palmMuted: rh.filter((e) => e.pm).length / Math.max(1, rh.length),
    chordSize: mean(rh.map((e) => (Array.isArray(e.n) ? e.n.length : 1))),
    guitarPerBar: rh.length / bars,
    keysPerBar: keys.length / bars,
    semitoneHarmony: [...pcs].some((x) => x === 1 || x === 6) ? 1 : 0,
    vocalHeld: voc.filter((e) => e.d >= 3).length / Math.max(1, voc.length),
  };
}
function separation(v) {
  const rows = [];
  for (const style of STYLES) for (let seed = 1; seed <= 20; seed++) rows.push({ style, f: features(gen(v, style, seed)) });
  const keys = Object.keys(rows[0].f);
  const mu = Object.fromEntries(keys.map((k) => [k, mean(rows.map((r) => r.f[k]))])), sg = Object.fromEntries(keys.map((k) => [k, sd(rows.map((r) => r.f[k])) || 1]));
  const z = rows.map((r) => ({ style: r.style, x: keys.map((k) => (r.f[k] - mu[k]) / sg[k]) }));
  const cent = (st, skip) => { const xs = z.filter((r) => r.style === st && r !== skip); return keys.map((_, i) => mean(xs.map((r) => r.x[i]))); };
  const d = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));
  let ok = 0; for (const r of z) { const best = STYLES.map((st) => [st, d(r.x, cent(st, r))]).sort((a, b) => a[1] - b[1])[0][0]; if (best === r.style) ok++; }
  // pairwise separation: centroid distance / average within-style spread (bigger = more distinct)
  const spread = (st) => { const c = cent(st); return mean(z.filter((r) => r.style === st).map((r) => d(r.x, c))) || 1e-6; };
  const pair = {}; for (const a of STYLES) for (const b of STYLES) if (a < b) pair[`${a}-${b}`] = +(d(cent(a), cent(b)) / ((spread(a) + spread(b)) / 2)).toFixed(2);
  const means = Object.fromEntries(STYLES.map((st) => [st, Object.fromEntries(keys.map((k) => [k, +mean(rows.filter((r) => r.style === st).map((r) => r.f[k])).toFixed(2)]))]));
  return { accuracy: ok / z.length, pair, means };
}
t('styles separate on rhythm, register and harmony (v2 vs v3)', () => {
  const v2 = separation(2), v3 = separation(3);
  R.genreSeparation = { v2: { accuracy: v2.accuracy, pair: v2.pair }, v3: { accuracy: v3.accuracy, pair: v3.pair }, v3FeatureMeans: v3.means, v2FeatureMeans: v2.means };
  assert.equal(v3.accuracy, 1, 'every v3 song is classified as its own style');
  assert.ok(v3.pair['metal-pop'] > v2.pair['metal-pop'], 'metal and pop further apart than in v2');
  for (const [k, x] of Object.entries(v3.pair)) assert.ok(x >= 2.5, `${k} separation ${x}`);
});
t('signature idioms are present', () => {
  const m = separation(3).means;
  assert.ok(m.metal.palmMuted > 0.4 && m.metal.kicksPerBar > 2 * m.pop.kicksPerBar * 0.75, 'metal: palm-muted chugs and heavy kicks');
  assert.equal(m.metal.semitoneHarmony, 1, 'metal: flat-second (phrygian) harmony');
  assert.ok(m.punk.bpm > 170 && m.punk.palmMuted < m.metal.palmMuted, 'punk: fast, open downstrokes');
  const pop = gen(3, 'pop', 5), vb = pop.sections.find((s) => s.type === 'verse').start;
  assert.deepEqual(stem(pop, 'drums').events.filter((e) => e.drum === 'k' && Math.floor(e.s / 16) === vb).map((e) => e.s % 16), [0, 4, 8, 12], 'pop: four on the floor');
  const ind = gen(3, 'indie', 5), ivb = ind.sections.find((s) => s.type === 'verse').start;
  assert.ok(stem(ind, 'drums').events.filter((e) => e.drum === 'o' && Math.floor(e.s / 16) === ivb).every((e) => e.s % 4 === 2), 'indie: open hats off the beat');
  assert.ok(m.pop.chordSize > m.metal.chordSize, 'pop: fuller chords than metal power chords');
});

console.log('C. Independent vocals');
function vocalMetrics(p) {
  const v = stem(p, 'vocals').events, out = {};
  const on = (evs) => new Set(evs.map((e) => e.s));
  const sounding = (evs) => { const m = new Map(); for (const e of evs) for (let k = 0; k < (e.d ?? 1); k++) m.set(e.s + k, top(e.n)); return m; };
  const vs = sounding(v), vOn = on(v);
  for (const k of ['lead', 'keys', 'rhythm']) {
    const x = stem(p, k).events.filter((e) => e.s < p.endStep);
    const xOn = on(x), xs = sounding(x);
    out[k + 'OnsetShare'] = +([...vOn].filter((s) => xOn.has(s)).length / vOn.size).toFixed(3);
    out[k + 'SoundingOverlap'] = +([...vs.keys()].filter((s) => xs.has(s)).length / vs.size).toFixed(3);
    const both = [...vs.keys()].filter((s) => xs.has(s));
    if (both.length >= 12) {
      const a = both.map((s) => vs.get(s)), b = both.map((s) => xs.get(s)), ma = mean(a), mb = mean(b);
      const cov = mean(a.map((x, i) => (x - ma) * (b[i] - mb)));
      out[k + 'PitchCorr'] = +(cov / ((sd(a) || 1) * (sd(b) || 1))).toFixed(3);
    } else out[k + 'PitchCorr'] = null;
  }
  const iv = v.slice(1).map((e, i) => Math.abs(e.n - v[i].n));
  out.stepwise = +(iv.filter((x) => x <= 4).length / iv.length).toFixed(3);
  out.repeatedNote = +(iv.filter((x) => x === 0).length / iv.length).toFixed(3);
  const sung = p.sections.filter((s) => ['verse', 'chorus', 'bridge'].includes(s.type));
  let unitsWithRest = 0, units = 0;
  for (const s of sung) for (let u = 0; u * 4 < s.bars; u++) { units++; const b0 = s.start + u * 4; for (let b = b0; b < Math.min(b0 + 4, s.start + s.bars); b++) if (![...Array(16).keys()].some((i) => vs.has(b * 16 + i))) { unitsWithRest++; break; } }
  out.unitsWithBarRest = +(unitsWithRest / units).toFixed(3);
  out.glides = v.filter((e) => e.gl).length / v.length;
  out.syllables = [...new Set(v.map((e) => e.syl))].length;
  return out;
}
const avgMetrics = (v) => {
  const rows = []; for (const style of STYLES) for (let seed = 1; seed <= 10; seed++) rows.push(vocalMetrics(gen(v, style, seed)));
  return Object.fromEntries(Object.keys(rows[0]).map((k) => [k, +mean(rows.map((r) => r[k]).filter((x) => x !== null)).toFixed(3)]));
};
t('the vocal has its own rhythm and contour (v2 baseline vs v3)', () => {
  const v2 = avgMetrics(2), v3 = avgMetrics(3);
  R.vocals = { v2, v3 };
  assert.ok(v3.leadOnsetShare < 0.02 && v3.leadSoundingOverlap < 0.05, 'lead answers in the gaps, not over the vocal');
  assert.ok(v3.leadSoundingOverlap < v2.leadSoundingOverlap, 'less lead-over-vocal than v2');
  assert.ok(v3.keysOnsetShare < 0.5 && v3.rhythmOnsetShare < 0.75, 'vocal rhythm is not the band rhythm');
  assert.ok(v3.unitsWithBarRest >= 0.9, 'the singer breathes: a bar of rest in (almost) every 4-bar unit ' + JSON.stringify(v3));
  assert.ok(v3.stepwise >= 0.7, 'meanders mostly by step');
});
t('vocal register sits clear of the guitars and keys', () => {
  const reg = {};
  for (const style of STYLES) {
    const p = gen(3, style, 7), v = mean(stem(p, 'vocals').events.map((e) => e.n));
    const rh = mean(stem(p, 'rhythm').events.map((e) => top(e.n)));
    reg[style] = { vocal: +v.toFixed(1), rhythmTop: +rh.toFixed(1) };
  }
  R.vocalRegister = reg;
  for (const [st, x] of Object.entries(reg)) assert.ok(x.vocal - x.rhythmTop >= 3, `${st}: vocal sits above the rhythm guitar`);
});

console.log('E. Venue and crowd style fit');
const venue = (id) => G.VENUES.find((v) => v.id === id);
const planAt = (style, skill, seed = 3) => gen(3, style, seed, mk(style, skill), { kind: 'live', id: 'g1', demand: 0.2 });
t("Joe's example: a top pop band at a metal festival is capped at about 8/10", () => {
  const p = planAt('pop', 95), r = G.reviewGig({ plan: p, venue: venue('metalFest') });
  R.popAtMetalFest = r;
  assert.ok(r.technicalScore >= 9.5, 'clean performance'); assert.ok(Math.abs(r.finalReviewOutOf10 - 8) <= 0.2, String(r.finalReviewOutOf10));
  assert.ok(r.flags.includes('capped') && r.flags.includes('styleClash'));
  const club = G.reviewGig({ plan: p, venue: venue('metalClub') });
  assert.ok(club.finalReviewOutOf10 < 6, 'a specialist metal club is a severe mismatch'); R.popAtMetalClub = club;
});
t('bigger style distance never improves the review (monotonic)', () => {
  const rows = [];
  for (const style of STYLES) for (const v of G.VENUES) {
    const p = planAt(style, 90), r = G.reviewGig({ plan: p, venue: v });
    rows.push({ style, venue: v.id, mismatch: r.mismatch, cap: r.reviewCap, final: r.finalReviewOutOf10, technical: r.technicalScore });
  }
  for (const style of STYLES) {
    const xs = rows.filter((r) => r.style === style).sort((a, b) => a.mismatch - b.mismatch);
    for (let i = 1; i < xs.length; i++) { assert.ok(xs[i].cap <= xs[i - 1].cap + 1e-9); assert.ok(xs[i].final <= xs[i - 1].final + 1e-9, `${style} ${xs[i].venue}`); }
  }
  R.reviewGrid = rows;
  // a pure distance sweep: the same plan, a venue that is a blend of home and away styles
  const p = planAt('pop', 90); let prev = 11;
  for (let w = 0; w <= 1.0001; w += 0.1) { const r = G.reviewGig({ plan: p, venue: { id: 'x', name: 'x', crowd: { pop: 1 - w, metal: w }, openness: 0.3 } }); assert.ok(r.finalReviewOutOf10 <= prev); prev = r.finalReviewOutOf10; }
});
t('playing and fit are independent: skill does not change fit, venue does not change playing', () => {
  for (const style of STYLES) {
    const hi = planAt(style, 95), lo = planAt(style, 30);
    for (const v of G.VENUES) {
      const a = G.reviewGig({ plan: hi, venue: v }), b = G.reviewGig({ plan: lo, venue: v });
      assert.equal(a.styleFitScore, b.styleFitScore); assert.equal(a.reviewCap, b.reviewCap);
      assert.ok(a.finalReviewOutOf10 <= a.reviewCap + 1e-9, 'good playing does not lift a review past the cap');
    }
    const techs = new Set(G.VENUES.map((v) => G.reviewGig({ plan: hi, venue: v }).technicalScore));
    assert.equal(techs.size, 1);
  }
  const home = G.reviewGig({ plan: planAt('metal', 30), venue: venue('metalClub') });
  assert.ok(home.flags.includes('sloppy') && home.finalReviewOutOf10 < 6, 'a perfect fit does not rescue a sloppy set');
});
t('reviews are deterministic and explain themselves', () => {
  const p = planAt('punk', 50);
  const a = G.reviewGig({ plan: p, venue: venue('popArena'), fame: 0.3 }), b = G.reviewGig({ plan: JSON.parse(JSON.stringify(p)), venue: venue('popArena'), fame: 0.3 });
  assert.deepEqual(a, b);
  for (const k of ['technicalScore', 'styleFitScore', 'crowdScore', 'finalReviewOutOf10', 'flags', 'reviewCap']) assert.ok(k in a);
  const d = G.STYLE_DISTANCE; for (const x of STYLES) { assert.equal(d[x][x], 0); for (const y of STYLES) assert.equal(d[x][y], d[y][x]); }
});

console.log('Freezing rules');
t('v3 source and review use no engine-approximated maths', () => {
  const bad = [];
  for (const dir of ['../src/gen/v3/', '../src/gen/']) for (const f of fs.readdirSync(new URL(dir, import.meta.url))) {
    if (!f.endsWith('.mts')) continue;
    const src = fs.readFileSync(new URL(dir + f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const m = src.match(/Math\.(sin|cos|tan|log|log2|log10|exp|pow|sqrt|tanh|atan2|random|hypot|cbrt)\b/g); if (m) bad.push(f + ': ' + m.join(','));
  }
  assert.deepEqual(bad, []);
});
t('v3 is deterministic, JSON-safe, and one member’s skill leaves others’ notes alone', () => {
  const a = gen(3, 'metal', 9, mk('metal', 60), { kind: 'live', id: 'g', demand: 0.8 }), b = gen(3, 'metal', 9, mk('metal', 60), { kind: 'live', id: 'g', demand: 0.8 });
  assert.equal(JSON.stringify(a), JSON.stringify(b)); assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  const band = mk('metal', 60); band.members[1].skill = 20;
  const c = gen(3, 'metal', 9, band);
  const notes = (s) => JSON.stringify(s.events.map((e) => [e.s, e.n, e.drum]));
  const base = gen(3, 'metal', 9);
  for (const s of gen(3, 'metal', 9, mk('metal', 60)).stems) if (s.id !== 'bass1') assert.equal(notes(s), notes(c.stems.find((x) => x.id === s.id)));
  void base;
});

fs.writeFileSync(HERE + 'v3_results.json', JSON.stringify(R, null, 1));
console.log(`\n${pass} passed`);
