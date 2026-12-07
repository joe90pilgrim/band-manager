// balance.ts -- runs every bot over many seeds and writes the balance report (ticket g11).
//
//   npx vite-node tools/balance.ts                 500 seeds per bot, writes reports/balance-first-steps.md
//   npx vite-node tools/balance.ts --seeds 50      a quick look
//   npx vite-node tools/balance.ts --no-write      print the table only
//   npx vite-node tools/balance.ts --baseline REF  compare tuning.json against another commit
//
// Run it from game/. vite-node is used (not plain node) because the sim imports the music system through
// the @music alias in vite.config.ts. The tuning changes are found by comparing tuning.json with the copy
// in the baseline commit, the last one before g11 touched it.

import { execSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tuning from '../src/content/tuning.json';
import { BOT_IDS, playRun, type BotId, type RunResult } from './bots';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = resolve(HERE, '..');

// ---- Arguments ----

const args = process.argv.slice(2);
const arg = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const SEEDS = Number(arg('--seeds') ?? 500);
const BASELINE = arg('--baseline') ?? '2e90137';
const OUT = resolve(GAME, arg('--out') ?? 'reports/balance-first-steps.md');
const WRITE = !args.includes('--no-write');
const ONLY = (arg('--bots')?.split(',') as BotId[] | undefined) ?? BOT_IDS;

// ---- Targets (from the ticket) ----

interface Target { winMin: number; winMax: number; bankruptMin?: number }
const TARGETS: Record<BotId, Target> = {
  balanced: { winMin: 0.55, winMax: 0.75 },
  cautious: { winMin: 0.25, winMax: 0.45 },
  reckless: { winMin: 0.2, winMax: 0.4, bankruptMin: 0.3 },
  idle: { winMin: 0, winMax: 0 },
};
const WIN_WEEK = { min: 12, max: 20 };   // the median Balanced win

// ---- Stats ----

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

interface Summary {
  bot: BotId;
  runs: number;
  win: number;
  bankrupt: number;
  timeout: number;
  collapse: number;
  charted: number;
  medianPeak: number | null;
  bestPeak: number | null;
  medianCash: number | null;
  medianFirstTop20: number | null;
  medianWinWeek: number | null;
  medianSingles: number | null;
}

function summarise(bot: BotId, runs: RunResult[]): Summary {
  const n = runs.length;
  const rate = (f: (r: RunResult) => boolean): number => runs.filter(f).length / n;
  const peaks = runs.map((r) => r.peak).filter((x): x is number => x !== null);
  return {
    bot, runs: n,
    win: rate((r) => r.won),
    bankrupt: rate((r) => r.cause === 'bankrupt'),
    timeout: rate((r) => r.cause === 'timeout'),
    collapse: rate((r) => r.cause === 'bandCollapse'),
    charted: peaks.length / n,
    medianPeak: median(peaks),
    bestPeak: peaks.length ? Math.min(...peaks) : null,
    medianCash: median(runs.map((r) => r.finalCash)),
    medianFirstTop20: median(runs.map((r) => r.firstTop20).filter((x): x is number => x !== null)),
    medianWinWeek: median(runs.filter((r) => r.won).map((r) => r.endWeek)),
    medianSingles: median(runs.map((r) => r.singles)),
  };
}

function verdict(s: Summary): { ok: boolean; why: string } {
  const t = TARGETS[s.bot];
  const fails: string[] = [];
  if (s.win < t.winMin || s.win > t.winMax) fails.push(`win rate outside ${pct(t.winMin)}–${pct(t.winMax)}`);
  if (t.bankruptMin !== undefined && s.bankrupt <= t.bankruptMin) fails.push(`bankrupt not over ${pct(t.bankruptMin)}`);
  if (s.bot === 'balanced' && (s.medianWinWeek === null || s.medianWinWeek < WIN_WEEK.min || s.medianWinWeek > WIN_WEEK.max)) {
    fails.push(`median win week outside ${WIN_WEEK.min}–${WIN_WEEK.max}`);
  }
  return { ok: fails.length === 0, why: fails.join('; ') };
}

// ---- Formatting ----

const pct = (x: number): string => `${Math.round(x * 1000) / 10}%`;
const num = (x: number | null): string => (x === null ? '–' : String(Math.round(x * 10) / 10));
const cash = (x: number | null): string => (x === null ? '–' : `$${Math.round(x).toLocaleString('en-GB')}`);

function table(rows: Summary[]): string {
  const head = '| Bot | Win | Target | Bankrupt | Timed out | Band split | Charted | Median peak | Best peak | Median first Top 20 | Median win week | Median final cash | Singles | Met? |';
  const line = '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
  const body = rows.map((s) => {
    const t = TARGETS[s.bot];
    const target = t.winMax === 0 ? '0%' : `${pct(t.winMin)}–${pct(t.winMax)}${t.bankruptMin !== undefined ? `, >${pct(t.bankruptMin)} bankrupt` : ''}`;
    const v = verdict(s);
    return `| ${s.bot} | ${pct(s.win)} | ${target} | ${pct(s.bankrupt)} | ${pct(s.timeout)} | ${pct(s.collapse)} | ${pct(s.charted)} | ${num(s.medianPeak)} | ${num(s.bestPeak)} | ${num(s.medianFirstTop20)} | ${num(s.medianWinWeek)} | ${cash(s.medianCash)} | ${num(s.medianSingles)} | ${v.ok ? 'yes' : `**no**: ${v.why}`} |`;
  });
  return [head, line, ...body].join('\n');
}

// ---- Tuning changes against the baseline ----

interface Change { path: string; before: unknown; after: unknown; ratio: number | null }

function diff(before: unknown, after: unknown, path: string, out: Change[]): void {
  if (typeof before === 'number' && typeof after === 'number') {
    if (before !== after) out.push({ path, before, after, ratio: before === 0 ? null : after / before });
    return;
  }
  if (before && after && typeof before === 'object' && typeof after === 'object') {
    const keys = new Set([...Object.keys(before as object), ...Object.keys(after as object)]);
    for (const k of keys) {
      const b = (before as Record<string, unknown>)[k];
      const a = (after as Record<string, unknown>)[k];
      const id = Array.isArray(before) ? ((b as { id?: string })?.id ?? k) : k;
      diff(b, a, path ? `${path}.${id}` : id, out);
    }
    return;
  }
  if (JSON.stringify(before) !== JSON.stringify(after)) out.push({ path, before, after, ratio: null });
}

function tuningChanges(): { changes: Change[]; error?: string } {
  try {
    const raw = execSync(`git show ${BASELINE}:game/src/content/tuning.json`, { cwd: GAME, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const changes: Change[] = [];
    diff(JSON.parse(raw), tuning, '', changes);
    return { changes };
  } catch {
    return { changes: [], error: `couldn't read tuning.json at ${BASELINE}` };
  }
}

function changeTable(changes: Change[]): string {
  if (changes.length === 0) return 'No changes: every number is as g04–g10 left it.';
  const rows = changes.map((c) => {
    const move = c.ratio === null ? '–' : `${c.ratio >= 1 ? '+' : ''}${Math.round((c.ratio - 1) * 1000) / 10}%`;
    const inside = c.ratio === null ? '–' : c.ratio >= 0.5 && c.ratio <= 1.5 ? 'yes' : '**no**';
    return `| \`${c.path}\` | ${JSON.stringify(c.before)} | ${JSON.stringify(c.after)} | ${move} | ${inside} |`;
  });
  return ['| Setting | Before | After | Change | Within ±50%? |', '|---|---|---|---|---|', ...rows].join('\n');
}

// ---- Notes written by hand after the sweep, kept here so the report always carries them ----

const NOTES: string[] = [
  'Before this pass (same bots, 120 seeds) Balanced and Cautious never won and Balanced went bankrupt 61% of the time, while Reckless won 33% and almost never went broke. A raw band plays gigs at about 4-6 out of 10, which was at or below the old "neutral" score of 5.5, so gigs barely moved hype, and hype fell 2 a week. Careful bands\' singles sold 5-100 copies a week against roughly 300-430 for number 20.',
  'Hype is what sells singles, so most of the pass is about hype: gigs now count from 4 out of 10 and pay 1.6 hype a point, hype fades 1 a week, a hype point sells 12 copies, and rival acts sell about a fifth less.',
  '`week.hypeDecayPerWeek` is at the edge of what the ticket allows (2 down to 1, -50%). In a trial with it left at 2 and the other main changes kept, Balanced won 46% and Cautious 8% (120 seeds), so keeping it at 2 would mean pushing other hype numbers further than this pass tried.',
  'Rule worth a look (not changed here): a venue\'s flat fee is paid however few people come, so a club night makes money even when it is overpriced and nearly empty. Club fees came down about 40% (and club running costs went up) so that reckless play costs enough to go broke on; even now an empty club night still pays a little. A fee that depends on turnout, or a guarantee-versus-door choice, would be a cleaner fix in the sim.',
  'Rule worth a look (not changed here): the lead song at every gig is always the best recording by hit potential, and the player can\'t pick it. A band that records a song in another style (a pop song for a rock band, say) is stuck playing it everywhere and gets style-clash reviews. The Balanced bot only buys songs in the band\'s own style to avoid this.',
  'Once hype worked, Reckless ran away with it (99% wins in a trial): a Pro-studio recording of any decent song cleared the major label\'s demo bar of 7.5 in week 1, bringing a $3,000+ advance and 1.6 times the marketing. The major now wants a demo of 8 (hit potential 80), the Pro studio costs $2,000, and over-pricing tickets loses more of the crowd. (8.5 worked too, but test/labels.test.ts expects every label to take a demo of 8.)',
  'Two late changes are fine-tuning to keep the bots away from the edges of their bands: rivals sell 10.5 copies a popularity point (not 9) to take Balanced off its 75% ceiling, and pub gigs carry 0.7 of the hype (not 0.6) so that Cautious, which only plays pubs, stays clear of its 25% floor. (Raising the Garage\'s 6.5 ceiling did the same job, but test/studio.test.ts expects 6.5.)',
  'Bot behaviour, not a rule: the bots never touch the mixer (the default mix is already the best score) and always keep the best take, so a careful human should do at least as well as Balanced in the studio.',
];

// ---- Run ----
//
// A game takes about a fifth of a second, so the seeds are shared out between worker processes, one per
// CPU core: `--worker k/n` plays the seeds where seed % n === k and prints its runs as one JSON line.

const WORKER = arg('--worker');

function playSeeds(k: number, n: number): Record<string, RunResult[]> {
  const out: Record<string, RunResult[]> = {};
  for (const bot of ONLY) {
    out[bot] = [];
    for (let seed = 1; seed <= SEEDS; seed++) if (seed % n === k) out[bot].push(playRun(bot, seed));
  }
  return out;
}

function playAll(): Promise<Record<string, RunResult[]>> {
  const n = Math.max(1, Math.min(Number(arg('--jobs') ?? cpus().length), SEEDS));
  if (n === 1) return Promise.resolve(playSeeds(0, 1));
  const cli = resolve(GAME, 'node_modules/vite-node/vite-node.mjs');
  const jobs = Array.from({ length: n }, (_, k) => new Promise<Record<string, RunResult[]>>((done, fail) => {
    const child = spawn(process.execPath, [cli, 'tools/balance.ts', '--seeds', String(SEEDS), '--bots', ONLY.join(','), '--worker', `${k}/${n}`], { cwd: GAME });
    let text = '';
    let err = '';
    child.stdout.on('data', (d) => { text += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => {
      const line = text.split('\n').find((l) => l.startsWith('{'));
      if (code !== 0 || !line) fail(new Error(`worker ${k} failed (${code}): ${err.split('\n')[0]}`));
      else done(JSON.parse(line));
    });
  }));
  return Promise.all(jobs).then((parts) => {
    const out: Record<string, RunResult[]> = {};
    for (const bot of ONLY) out[bot] = parts.flatMap((p) => p[bot]).sort((a, b) => a.seed - b.seed);
    return out;
  });
}

if (WORKER) {
  const [k, n] = WORKER.split('/').map(Number);
  process.stdout.write(`${JSON.stringify(playSeeds(k, n))}\n`);
  process.exit(0);
}

const t0 = performance.now();
const all = await playAll();
const total = (performance.now() - t0) / 1000;
const results: Summary[] = ONLY.map((bot) => summarise(bot, all[bot]));

const { changes, error } = tuningChanges();
const allMet = results.every((s) => verdict(s).ok);

console.log(table(results));
console.log(`\n${ONLY.length} bots x ${SEEDS} seeds in ${total.toFixed(1)} s. Targets ${allMet ? 'all met' : 'NOT all met'}. ${changes.length} tuning changes.`);
if (error) console.log(error);

if (WRITE) {
  const doc = `# Balance report: Scenario 1 (First Steps)

Generated by \`game/tools/balance.ts\` (ticket g11). Don't edit by hand: run \`npx vite-node tools/balance.ts\` from \`game/\` again.

- **Seeds:** 1 to ${SEEDS} for every bot (${SEEDS * ONLY.length} runs).
- **Time:** ${total.toFixed(1)} seconds in Node.
- **All targets met:** ${allMet ? 'yes' : 'no'}.

## The bots

- **Balanced:** hires a fourth member (no big egos), records at the Indie studio, buys a song in the band's own style when it has none or one beats the band's own, pitches to the labels and signs with the mid label when it offers (otherwise the biggest advance), plays two gigs a week at pubs and, once hype reaches 15, clubs (best style badge first, then the best takings), rests and treats tired or unhappy members, and trains when cash is spare.
- **Cautious:** keeps the starting three, writes its own songs, records in the Garage, self-releases, plays pubs at the fair price and keeps six weeks of costs in the bank.
- **Reckless:** fills the band to five with the biggest egos going, buys the priciest song, records at the Pro studio from week 1, signs the biggest advance, plays the biggest clubs at 1.6 times the fair price and never rests anyone.
- **Idle:** presses Advance Week and nothing else.

## Results

${table(results)}

Targets: Balanced wins 55–75% of the time, Cautious 25–45%, Reckless 20–40% with over 30% going bankrupt, Idle never. The median Balanced win comes between weeks ${WIN_WEEK.min} and ${WIN_WEEK.max}. "First Top 20" is the week a single first reached the Top 20, which in this scenario is also the week the game is won.

## Changes to tuning.json

Compared with \`${BASELINE}\`, the last commit before this tuning pass. The ticket allows each number to move by up to 50%.

${error ? `_${error}_\n\n` : ''}${changeTable(changes)}
${NOTES.length > 0 ? `\n## Notes\n\n${NOTES.map((n) => `- ${n}`).join('\n')}\n` : ''}
## Decision needed from Joe

Play the slice and say whether it feels too easy or too hard. These targets are a starting point, not the verdict.
`;
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, doc);
  console.log(`Wrote ${OUT}`);
}
