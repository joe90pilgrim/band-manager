// Pure parts of the sample engine. Run: node test/sampler.test.mjs
import assert from 'node:assert/strict';
import { pickRR } from '../src/render/sampler.mjs';
const counts = [0, 0, 0];
for (let s = 0; s < 30000; s++) { const i = pickRR(s, 107, 3); assert.ok(Number.isInteger(i) && i >= 0 && i < 3, `bad index ${i} at step ${s}`); counts[i]++; }
for (const c of counts) assert.ok(c > 9000 && c < 11000, 'round robins roughly even: ' + counts);
assert.equal(pickRR(1234, 115, 3), pickRR(1234, 115, 3));
console.log('  ok  round-robin choice is always a valid take, even, and deterministic', counts);
