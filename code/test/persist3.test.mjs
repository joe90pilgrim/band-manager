// Round 3 persistence: v3 songs and recordings that reference a sample bank survive save, restart and reload.
// Run: node test/persist3.test.mjs   (writes test/persist3_results.json)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as G from '../dist/gen/index.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const MAN = JSON.parse(fs.readFileSync(new URL('../bank/rm-proc-1/manifest.json', import.meta.url), 'utf8'));
const ROLES = [['drums1', 'drums'], ['bass1', 'bass'], ['gtr1', 'guitar'], ['keys1', 'keys'], ['vox1', 'vocals'], ['gtr2', 'guitar'], ['vox2', 'vocals']];
const band = (style) => ({ style, chemistry: 0.5, members: ROLES.map(([id, role], i) => ({ id, role, skill: 40 + i * 8, flair: 50, traits: i % 2 ? ['reliable'] : [] })) });

if (process.argv[2] === '--child') {
  const saved = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')), out = {};
  for (const { song, recording } of saved) {
    const plan = G.playRecording(song, recording);
    const bank = G.resolveBank(recording.soundBank, [MAN]);
    out[song.id] = { plan: G.sha256(JSON.stringify(plan)), bank: bank ? G.bankRef(bank) : null };
  }
  process.stdout.write(JSON.stringify(out)); process.exit(0);
}

const R = {}, saved = [], expect = {};
const ref = G.bankRef(MAN);
for (const style of Object.keys(G.STYLES3)) {
  const song = G.createSong({ id: `${style}-v3`, title: style, seed: 4321, style, generatorVersion: 3 });
  assert.equal(song.generatorVersion, 3);
  const { record, plan } = G.createRecording(song, band(style), 'take1', ref);
  saved.push({ song, recording: record }); expect[song.id] = { plan: G.sha256(JSON.stringify(plan)), bank: ref };
}
const file = fs.mkdtempSync(os.tmpdir() + '/rm3-') + '/save.json'; fs.writeFileSync(file, JSON.stringify(saved));
assert.deepEqual(JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--child', file], { encoding: 'utf8' })), expect);
console.log(`  ok  ${saved.length} v3 recordings with bank ${ref}: save, new process, reload -> identical plans, bank resolved`);

// a recording made with a bank this build doesn't ship is detected, so the game can fall back and say so
assert.equal(G.resolveBank('rm-proc@2#000000000000', [MAN]), null);
assert.equal(G.resolveBank(ref.replace(/#.*/, '#ffffffffffff'), [MAN]), null);
assert.equal(G.resolveBank(undefined, [MAN]), null);
console.log('  ok  an unknown or altered bank reference resolves to none (fallback is explicit)');

const gz = (s) => zlib.gzipSync(Buffer.from(s), { level: 9 }).length;
R.sizes = Object.fromEntries(saved.map(({ song, recording }) => { const pj = JSON.stringify(G.playRecording(song, recording)); return [song.style, { seconds: song.durationSec, songRecordBytes: JSON.stringify(song).length, recordingBytes: JSON.stringify(recording).length, planJsonBytes: pj.length, planGzipBytes: gz(pj) }]; }));
console.table(R.sizes);
fs.writeFileSync(HERE + 'persist3_results.json', JSON.stringify(R, null, 1));
console.log('persist3 ok');
