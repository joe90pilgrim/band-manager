// Logic tests for generator v2 (and the frozen v1). Run: node test/logic.test.mjs
// Writes measured numbers to test/logic_results.json.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as G from '../dist/gen/index.mjs';
import { compose } from '../dist/gen/compose.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROLES = [['drums1', 'drums'], ['bass1', 'bass'], ['gtr1', 'guitar'], ['keys1', 'keys'], ['vox1', 'vocals'], ['gtr2', 'guitar'], ['vox2', 'vocals']];
const mk = (style, skill, extra = {}) => ({ style, chemistry: 0.5, members: ROLES.map(([id, role]) => ({ id, role, skill, flair: 50 })), ...extra });
const studio = { kind: 'studio', id: 'take1' };
const live = (id, demand) => ({ kind: 'live', id, demand });
const gen = (style, seed, band, ctx = studio) => G.generatePlan({ seed, style }, band, ctx);
const notesOf = (s) => JSON.stringify(s.events.map((e) => [e.s, e.n, e.drum]));
const R = {};
let pass = 0;
const t = (name, fn) => { const t0 = Date.now(); fn(); pass++; console.log(`  ok  ${name}  (${Date.now() - t0} ms)`); };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const errRate = (plan, ids) => { let w = 0, d = 0, i = 0; for (const [id, k] of Object.entries(plan.stats)) { if (ids && !ids.includes(id)) continue; w += k.wrong; d += k.dropped; i += k.ideal; } return 100 * (w + d) / i; };
const timingRms = (plan) => { let a = 0, n = 0; for (const s of plan.stems) for (const e of s.events) { const sw = e.s % 2 ? plan.swing * plan.stepDur : 0; a += (e.off - sw) ** 2; n++; } return 1000 * Math.sqrt(a / n); };

console.log('Round 1 behaviour, carried into v2');
t('deterministic: same song, band and context -> identical plan', () => {
  assert.equal(JSON.stringify(gen('rock', 42, mk('rock', 70), live('g1', 0.6))), JSON.stringify(gen('rock', 42, mk('rock', 70), live('g1', 0.6))));
});
t('different seeds -> different songs', () => assert.notEqual(JSON.stringify(gen('rock', 1, mk('rock', 70)).stems), JSON.stringify(gen('rock', 2, mk('rock', 70)).stems)));
t('plan is plain JSON', () => { const p = gen('metal', 7, mk('metal', 60)); assert.deepEqual(JSON.parse(JSON.stringify(p)), p); });
t('stems follow members', () => assert.deepEqual(gen('pop', 3, mk('pop', 80)).stems.map((s) => s.kind).sort(), ['backing', 'bass', 'drums', 'keys', 'lead', 'rhythm', 'vocals']));
t('removing a member removes only that stem', () => {
  const less = mk('rock', 70); less.members = less.members.filter((m) => m.id !== 'keys1');
  const a = gen('rock', 9, mk('rock', 70)), b = gen('rock', 9, less);
  assert.equal(b.stems.length, a.stems.length - 1);
  for (const s of b.stems) assert.equal(JSON.stringify(s.events), JSON.stringify(a.stems.find((x) => x.id === s.id).events));
});
t("changing one member's skill leaves everyone else's notes identical", () => {
  const b = mk('rock', 70); b.members.find((m) => m.id === 'bass1').skill = 20;
  const pa = gen('rock', 5, mk('rock', 70)), pb = gen('rock', 5, b);
  for (const s of pa.stems) if (s.id !== 'bass1') assert.equal(notesOf(s), notesOf(pb.stems.find((x) => x.id === s.id)), s.id);
});
t('skill lowers timing error and mistakes (live, no pressure)', () => {
  const tm = [], er = [];
  for (const sk of [10, 30, 50, 70, 90]) { const ps = [1, 2, 3].map((sd) => gen('rock', sd, mk('rock', sk), live('g', 0))); tm.push(+mean(ps.map(timingRms)).toFixed(2)); er.push(+mean(ps.map((p) => errRate(p))).toFixed(2)); }
  R.skillCurve = { skills: [10, 30, 50, 70, 90], timingRmsMs: tm, errorPct: er };
  for (let i = 1; i < 5; i++) { assert.ok(tm[i] < tm[i - 1]); assert.ok(er[i] < er[i - 1]); }
});
t('layers: intensity adds stems in order and never removes one', () => {
  const p = gen('rock', 1, mk('rock', 70)); let prev = 0;
  for (let x = 0; x <= 1.0001; x += 0.02) { const n = Object.values(G.layerGains(p, x, 0.08)).filter((v) => v > 0.01).length; assert.ok(n >= prev); prev = n; }
  assert.equal(Object.values(G.layerGains(p, 0, 0.08)).filter((v) => v > 0.01).length, 1);
  assert.equal(Object.values(G.layerGains(p, 1, 0.08)).filter((v) => v > 0.01).length, 7);
});
t('performance report is present for gig-review text', () => { const p = gen('rock', 3, mk('rock', 20), live('g', 0.5)); assert.ok(p.stats.bass1.ideal > 0 && Array.isArray(p.stats.bass1.droppedBars)); });

console.log('D. Song structure');
const RANGE = { punk: [70, 130], rock: [110, 200], metal: [110, 200], pop: [100, 200], indie: [100, 200] };
t('every style and seed gives a valid structure and a sensible length', () => {
  const lens = {};
  for (const style of Object.keys(G.STYLES)) {
    lens[style] = [];
    for (let seed = 1; seed <= 30; seed++) {
      const p = gen(style, seed, mk(style, 80));
      let b = 0; for (const s of p.sections) { assert.equal(s.start, b); b += s.bars; }
      assert.equal(b, p.bars);
      assert.equal(p.sections[0].type, 'intro'); assert.equal(p.sections.at(-1).type, 'outro');
      assert.ok(p.sections.some((s) => s.type === 'verse') && p.sections.filter((s) => s.type === 'chorus').length >= 2);
      const secs = G.planSeconds(p); lens[style].push(secs);
      assert.ok(secs >= RANGE[style][0] && secs <= RANGE[style][1], `${style} ${seed}: ${secs}s`);
      assert.ok(p.bpm >= G.STYLES[style].bpm[0] && p.bpm <= G.STYLES[style].bpm[1]);
      for (const s of p.stems) for (const e of s.events) assert.ok(e.s >= 0 && e.s <= p.endStep, 'event after the ending');
    }
    lens[style] = { min: Math.round(Math.min(...lens[style])), max: Math.round(Math.max(...lens[style])) };
  }
  R.songLengthSec = lens;
});
t('every chorus in a song has the same melody (recognisable shape)', () => {
  for (const style of Object.keys(G.STYLES)) for (const seed of [1, 2, 3]) {
    const p = gen(style, seed, mk(style, 100)), voc = p.stems.find((s) => s.kind === 'vocals');
    const choruses = p.sections.filter((s) => s.type === 'chorus').map((c) => JSON.stringify(voc.events.filter((e) => e.s >= c.start * 16 && e.s < (c.start + c.bars) * 16).map((e) => [e.s - c.start * 16, e.n])));
    assert.ok(choruses[0].length > 10); for (const c of choruses) assert.equal(c, choruses[0], `${style} ${seed}`);
  }
});
t('sections change density and layering as designed', () => {
  const dens = {}, layers = {};
  for (const style of Object.keys(G.STYLES)) for (let seed = 1; seed <= 10; seed++) {
    const p = gen(style, seed, mk(style, 100));
    for (const sec of p.sections) {
      const lo = sec.start * 16, hi = (sec.start + sec.bars) * 16;
      const per = (kinds) => p.stems.filter((s) => kinds.includes(s.kind)).reduce((a, s) => a + s.events.filter((e) => e.s >= lo && e.s < hi).length, 0) / sec.bars;
      (dens[sec.type] ??= { band: [], vocals: [], lead: [] });
      dens[sec.type].band.push(per(['drums', 'bass', 'rhythm'])); dens[sec.type].vocals.push(per(['vocals'])); dens[sec.type].lead.push(per(['lead']));
      layers[sec.type] = Object.values(G.layerGains(p, sec.intensity, 0.08)).filter((v) => v > 0.01).length;
    }
  }
  const D = Object.fromEntries(Object.entries(dens).map(([k, v]) => [k, { bandEventsPerBar: +mean(v.band).toFixed(1), vocalNotesPerBar: +mean(v.vocals).toFixed(2), leadNotesPerBar: +mean(v.lead).toFixed(2), stemsAudible: layers[k] }]));
  R.sectionDensity = D;
  assert.ok(D.chorus.bandEventsPerBar > D.verse.bandEventsPerBar, 'chorus busier than verse');
  assert.ok(D.bridge.bandEventsPerBar < D.verse.bandEventsPerBar, 'bridge sparser than verse');
  assert.equal(D.intro.vocalNotesPerBar, 0); assert.equal(D.solo.vocalNotesPerBar, 0);
  assert.ok(D.solo.leadNotesPerBar > D.chorus.leadNotesPerBar && D.verse.leadNotesPerBar === 0);
  assert.ok(D.intro.stemsAudible < D.verse.stemsAudible && D.verse.stemsAudible < D.chorus.stemsAudible && D.chorus.stemsAudible === 7);
});
t('songs end on a held final chord with a crash, and nothing plays after it', () => {
  for (const style of Object.keys(G.STYLES)) {
    const p = gen(style, 4, mk(style, 100));
    for (const s of p.stems) {
      const last = s.events.at(-1);
      if (s.kind === 'drums') assert.ok(s.events.some((e) => e.s === p.endStep && e.drum === 'c'));
      else if (['bass', 'rhythm', 'keys', 'lead'].includes(s.kind)) { assert.equal(last.s, p.endStep); assert.ok(last.d >= 12); }
    }
  }
});
t('drum fills mark section changes', () => {
  const p = gen('rock', 6, mk('rock', 90)), dr = p.stems.find((s) => s.kind === 'drums');
  const toms = (bar) => dr.events.filter((e) => Math.floor(e.s / 16) === bar && (e.drum === 't1' || e.drum === 't2')).length;
  const boundaries = p.sections.slice(0, -2).map((s) => s.start + s.bars - 1);
  assert.ok(boundaries.every((b) => toms(b) > 0), 'every section change has a fill');
  const inner = []; for (let b = 0; b < p.bars - 1; b++) if (!boundaries.includes(b)) inner.push(toms(b));
  assert.ok(mean(inner) < 0.5);
});

console.log('A. Gig pressure');
const GIGS = 150;
const pressureRun = (band, demand, ids, style = 'rock') => {
  const er = [], tm = [], eff = [];
  for (let g = 0; g < GIGS; g++) { const p = gen(style, 11, band, live('gig' + g, demand)); er.push(errRate(p, ids)); tm.push(timingRms(p)); eff.push(mean(Object.values(p.stats).filter((_, i) => !ids || ids.includes(Object.keys(p.stats)[i])).map((s) => s.effectiveSkill))); }
  return { er, tm, eff };
};
const summary = (x) => ({ mean: +mean(x).toFixed(2), sd: +sd(x).toFixed(2), p10: +q(x, 0.1).toFixed(2), median: +q(x, 0.5).toFixed(2), p90: +q(x, 0.9).toFixed(2), worst: +Math.max(...x).toFixed(2) });
t('same gig replays identically; a different gig differs', () => {
  const a = gen('rock', 11, mk('rock', 50), live('gigA', 0.8)), b = gen('rock', 11, mk('rock', 50), live('gigA', 0.8)), c = gen('rock', 11, mk('rock', 50), live('gigB', 0.8));
  assert.equal(JSON.stringify(a), JSON.stringify(b)); assert.notEqual(JSON.stringify(a.stems), JSON.stringify(c.stems));
  for (let i = 0; i < a.stems.length; i++) assert.equal(JSON.stringify(a.stems[i].events.map((e) => e.s)).length > 0, true);
});
t('no pressure effect when ability meets or exceeds demand (identical plan)', () => {
  for (const g of ['g1', 'g2', 'g3']) {
    const a = gen('rock', 11, mk('rock', 60), live(g, 0)), b = gen('rock', 11, mk('rock', 60), live(g, 0.6));
    assert.equal(JSON.stringify(a.stems), JSON.stringify(b.stems)); assert.equal(JSON.stringify(a.stats), JSON.stringify(b.stats));
  }
});
t('bigger gap -> more errors, wider spread, worst nights hit hardest (monotonic)', () => {
  const rows = [];
  for (const gap of [0, 0.1, 0.2, 0.3, 0.4, 0.5]) { const r = pressureRun(mk('rock', 50), 0.5 + gap); rows.push({ gap, errorPct: summary(r.er), timingRmsMs: summary(r.tm), effectiveSkill: summary(r.eff) }); }
  R.pressure = rows;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    assert.ok(b.errorPct.mean > a.errorPct.mean, 'mean errors rise'); assert.ok(b.errorPct.p90 > a.errorPct.p90, 'bad nights get worse');
    assert.ok(b.timingRmsMs.mean > a.timingRmsMs.mean, 'timing slop rises'); assert.ok(b.effectiveSkill.sd > a.effectiveSkill.sd, 'night-to-night skill spread widens');
    // Error-rate spread widens until members start hitting the skill floor (error rates have a ceiling).
    if (b.gap <= 0.3) assert.ok(b.errorPct.sd > a.errorPct.sd, 'error spread widens');
  }
  // Asymmetry lives in each member's form: bad nights are much bigger than good nights.
  for (const gap of [0.1, 0.2, 0.3]) {
    const eff = []; for (let g = 0; g < GIGS * 2; g++) eff.push(gen('rock', 11, mk('rock', 50), live('gig' + g, 0.5 + gap)).stats.bass1.effectiveSkill);
    const s = summary(eff); (R.memberAsymmetry ??= []).push({ gap, effectiveSkill: s });
    assert.ok(s.median - s.p10 > 2 * (s.p90 - s.median), `bad nights outweigh good nights at gap ${gap}`);
  }
});
t('pressure is per member: a strong member is unaffected at a gig that stretches the weak one', () => {
  const b = mk('rock', 50); b.members.find((m) => m.id === 'drums1').skill = 95;
  const r = pressureRun(b, 0.85, ['drums1']); assert.ok(sd(r.eff) === 0);
  const w = pressureRun(b, 0.85, ['bass1']); assert.ok(sd(w.eff) > 5);
});

console.log('B. Traits and context');
const withTrait = (traits, skill = 50) => { const b = mk('rock', skill); for (const m of b.members) m.traits = traits; return b; };
const runBoth = (traits, ctx, skill = 50) => {
  const res = { er: [], eff: [] };
  for (let g = 0; g < GIGS; g++) { const p = gen('rock', 11, withTrait(traits, skill), { ...ctx, id: ctx.kind === 'live' ? 'gig' + g : 'take' + g }); res.er.push(errRate(p)); res.eff.push(mean(Object.values(p.stats).map((s) => s.effectiveSkill))); }
  return { errorPct: summary(res.er), effectiveSkill: summary(res.eff) };
};
t('studio is cleaner than a relaxed live gig for the same band', () => {
  const s = runBoth([], { kind: 'studio' }), l = runBoth([], { kind: 'live', demand: 0 });
  R.context = { studio: s, liveNoPressure: l }; assert.ok(s.errorPct.mean < l.errorPct.mean * 0.7);
});
t('each trait has its effect in the right context and none in the wrong one', () => {
  const T = {};
  const big = { kind: 'live', demand: 0.9 }, calm = { kind: 'live', demand: 0 }, st = { kind: 'studio' };
  const none = { big: runBoth([], big), calm: runBoth([], calm), st: runBoth([], st) };
  for (const tr of Object.keys(G.TRAITS)) T[tr] = { big: runBoth([tr], big), calm: runBoth([tr], calm), st: runBoth([tr], st) };
  R.traits = { none, ...T };
  // reliable: damps pressure; nothing to damp without pressure
  assert.ok(T.reliable.big.errorPct.mean < none.big.errorPct.mean && T.reliable.big.errorPct.sd < none.big.errorPct.sd);
  assert.deepEqual(T.reliable.calm, none.calm); assert.deepEqual(T.reliable.st, none.st);
  // unpredictable: varies night to night even when calm, in both contexts
  assert.equal(none.calm.effectiveSkill.sd, 0); assert.ok(T.unpredictable.calm.effectiveSkill.sd > 4); assert.ok(T.unpredictable.st.effectiveSkill.sd > 1);
  assert.ok(T.unpredictable.big.errorPct.sd > none.big.errorPct.sd);
  // better live: helps live only
  assert.ok(T.betterLive.calm.errorPct.mean < none.calm.errorPct.mean && T.betterLive.big.errorPct.mean < none.big.errorPct.mean); assert.deepEqual(T.betterLive.st, none.st);
  // better recording artist: helps studio only
  assert.ok(T.betterStudio.st.errorPct.mean < none.st.errorPct.mean); assert.deepEqual(T.betterStudio.calm, none.calm); assert.deepEqual(T.betterStudio.big, none.big);
});
t('traits never change the song itself', () => {
  for (const tr of Object.keys(G.TRAITS)) {
    const a = gen('rock', 3, mk('rock', 60), live('g', 0.9)), b = gen('rock', 3, withTrait([tr], 60), live('g', 0.9));
    assert.deepEqual([a.bpm, a.root, a.sections, a.stems.map((s) => s.kind)], [b.bpm, b.root, b.sections, b.stems.map((s) => s.kind)]);
    for (const id of Object.keys(a.stats)) assert.equal(a.stats[id].ideal, b.stats[id].ideal);
  }
});
t('registry: a new trait added as data takes effect with no code change', () => {
  G.TRAITS.nervous = { label: 'Nervous', pressureMult: 2 };
  try { const a = runBoth([], { kind: 'live', demand: 0.7 }), b = runBoth(['nervous'], { kind: 'live', demand: 0.7 }); assert.ok(b.errorPct.mean > a.errorPct.mean); }
  finally { delete G.TRAITS.nervous; }
});

console.log('C. Determinism hygiene');
t('generator source uses no engine-approximated maths (cross-device stability)', () => {
  const dir = new URL('../src/gen/', import.meta.url); const bad = [];
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.mts')) { const src = fs.readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); const m = src.match(/Math\.(sin|cos|tan|log|log2|log10|exp|pow|sqrt|tanh|atan2|random|hypot|cbrt)\b/g); if (m) bad.push(f + ': ' + m.join(',')); }
  assert.deepEqual(bad, []);
});
t('compose() depends on the song seed and style only', () => {
  const a = compose(77, 'indie'), b = compose(77, 'indie');
  assert.equal(JSON.stringify([a.vocal, a.lead, a.sections]), JSON.stringify([b.vocal, b.lead, b.sections]));
});
t('frozen v1 generator still matches round 1 output', () => {
  const s = G.createSong({ id: 'x', title: 'x', seed: 42, style: 'rock', generatorVersion: 1 });
  assert.equal(s.bars, 8); assert.equal(s.bpm, 124); assert.ok(G.verifySong(s));
});

const bytes = {};
for (const style of Object.keys(G.STYLES)) { const p = gen(style, 42, mk(style, 70)); bytes[style] = JSON.stringify(p).length; }
R.planBytesRaw = bytes;
fs.writeFileSync(HERE + 'logic_results.json', JSON.stringify(R, null, 1));
console.log(`\n${pass} passed`);
