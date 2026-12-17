// Golden-file test: fails if any frozen generator's output changes.
//   node test/golden.test.mjs            check every version that has a golden file
//   node test/golden.test.mjs --freeze 3 write the golden file for a NEW version (refuses to overwrite)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as G from '../dist/gen/index.mjs';

const DIR = fileURLToPath(new URL('./golden/', import.meta.url));
const ROLES = [['drums1', 'drums'], ['bass1', 'bass'], ['gtr1', 'guitar'], ['keys1', 'keys'], ['vox1', 'vocals'], ['gtr2', 'guitar'], ['vox2', 'vocals']];
const TRAITS = [['reliable'], ['unpredictable'], ['betterLive'], ['betterStudio'], [], ['reliable', 'betterLive'], []];
const band = (style) => ({ style, chemistry: 0.6, members: ROLES.map(([id, role], i) => ({ id, role, skill: 35 + i * 9, flair: 20 + i * 10, traits: TRAITS[i] })) });
const CONTEXTS = [{ kind: 'studio', id: 'take1' }, { kind: 'live', id: 'gig1', demand: 0.3 }, { kind: 'live', id: 'gig2', demand: 0.85 }];

export function fixtures(version) {
  const out = {};
  // v4 plays one loop bank, so one style; more seeds instead, and a named venue on one gig (v5 plays every style, with its default banks)
  const styles = version === 4 ? ['indie'] : Object.keys(G.STYLES);
  const seeds = version === 4 ? [1, 42, 90210, 7, 2026, 31337, 5, 999, 123456, 8080, 77, 4242, 13, 600, 31] : [1, 42, 90210];
  const ctxs = version === 1 ? [CONTEXTS[0]] : version === 4 || version === 5 ? [...CONTEXTS, { kind: 'live', id: 'gig3', demand: 0.6, venue: 'punkSquat' }] : CONTEXTS;   // v4 and v5 can also name a venue
  for (const style of styles) for (const seed of seeds) for (const ctx of ctxs) {
    const plan = G.regenerate({ seed, style, generatorVersion: version }, band(style), ctx);
    out[`${style}/${seed}/${ctx.kind}:${ctx.id}`] = G.sha256(JSON.stringify(plan));
  }
  return out;
}

const args = process.argv.slice(2);
if (args[0] === '--freeze') {
  const v = +args[1], f = `${DIR}v${v}.json`;
  if (!G.GENERATORS[v]) throw new Error(`No generator v${v}`);
  if (fs.existsSync(f)) { console.error(`REFUSED: ${f} exists. Frozen versions are never re-baselined. Make a new generator version instead.`); process.exit(1); }
  fs.writeFileSync(f, JSON.stringify(fixtures(v), null, 1)); console.log('froze', f);
} else {
  let bad = 0, n = 0;
  for (const v of Object.keys(G.GENERATORS).map(Number)) {
    const f = `${DIR}v${v}.json`;
    if (!fs.existsSync(f)) { console.error(`  MISSING golden file for generator v${v}: run --freeze ${v}`); bad++; continue; }
    const want = JSON.parse(fs.readFileSync(f, 'utf8')), got = fixtures(v);
    for (const k of Object.keys(want)) { n++; if (want[k] !== got[k]) { bad++; console.error(`  CHANGED v${v} ${k}`); } }
    console.log(`  v${v}: ${Object.keys(want).length} fixtures checked`);
  }
  if (bad) { console.error(`\nGOLDEN FAIL: ${bad} change(s). Generator output must never change for an existing version.\nIf the change is intended, copy the generator to a new version, register it in songs.mts and --freeze it.`); process.exit(1); }
  console.log(`golden ok (${n} plans identical)`);
}
