// C. Persistence: round trip through JSON and a fresh process, plus storage sizes.
// Run: node test/persist.test.mjs   (writes test/persist_results.json)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as G from '../dist/gen/index.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROLES = [['drums1', 'drums'], ['bass1', 'bass'], ['gtr1', 'guitar'], ['keys1', 'keys'], ['vox1', 'vocals'], ['gtr2', 'guitar'], ['vox2', 'vocals']];
const band = (style) => ({ style, chemistry: 0.5, members: ROLES.map(([id, role], i) => ({ id, role, skill: 40 + i * 8, flair: 50, traits: i % 3 === 0 ? ['reliable'] : i % 3 === 1 ? ['betterStudio', 'unpredictable'] : [] })) });
const R = { roundTrip: {}, sizes: {} };

if (process.argv[2] === '--child') {
  // Fresh process: only the saved JSON is known.
  const saved = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
  const out = {};
  for (const { song, recording, gig } of saved) {
    const p1 = G.playRecording(song, recording);                // throws if not identical
    const p2 = G.livePerformance(song, recording.lineup, gig);
    out[song.id] = { verify: G.verifySong(song), rec: G.sha256(JSON.stringify(p1)), live: G.sha256(JSON.stringify(p2)) };
  }
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

const saved = [], expect = {};
for (const style of Object.keys(G.STYLES)) for (const v of [1, 2]) {
  const song = G.createSong({ id: `${style}-v${v}`, title: `${style} song`, seed: 1234, style, generatorVersion: v });
  const { record, plan } = G.createRecording(song, band(style), 'take1');
  const gig = { id: 'gig7', demand: 0.8 };
  saved.push({ song, recording: record, gig });
  expect[song.id] = { verify: true, rec: G.sha256(JSON.stringify(plan)), live: G.sha256(JSON.stringify(G.livePerformance(song, band(style), gig))) };
}
const file = fs.mkdtempSync(os.tmpdir() + '/rm-') + '/save.json';
fs.writeFileSync(file, JSON.stringify(saved));
const got = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--child', file], { encoding: 'utf8' }));
assert.deepEqual(got, expect);
R.roundTrip = { songs: saved.length, identicalAfterRestart: true };
console.log(`  ok  ${saved.length} songs: serialise, new process, deserialise, regenerate -> identical plans (recording and live)`);

// tamper check: a changed lineup must be caught on replay
{
  const { song, recording } = saved.find((x) => x.song.generatorVersion === 2);
  const bad = JSON.parse(JSON.stringify(recording)); bad.lineup.members[0].skill += 1;
  assert.throws(() => G.playRecording(song, bad), /no longer regenerates/);
  console.log('  ok  a recording whose inputs changed is detected on replay');
}

// sizes
const gz = (s) => zlib.gzipSync(Buffer.from(s), { level: 9 }).length;
for (const style of Object.keys(G.STYLES)) {
  const { song, recording } = saved.find((x) => x.song.style === style && x.song.generatorVersion === 2);
  const plan = G.playRecording(song, recording), pj = JSON.stringify(plan);
  const withPlan = { ...recording, planGzB64: zlib.gzipSync(Buffer.from(pj), { level: 9 }).toString('base64') };
  R.sizes[style] = {
    durationSec: song.durationSec,
    planJsonBytes: pj.length, planGzipBytes: gz(pj),
    songRecordBytes: JSON.stringify(song).length,
    recordingRecordBytes: JSON.stringify(recording).length,
    recordingWithStoredPlanBytes: JSON.stringify(withPlan).length,
  };
}
const v1 = saved.find((x) => x.song.generatorVersion === 1);
R.sizes.v1Loop = { planJsonBytes: JSON.stringify(G.playRecording(v1.song, v1.recording)).length };
console.table(R.sizes);
fs.writeFileSync(HERE + 'persist_results.json', JSON.stringify(R, null, 1));
console.log('persist ok');
