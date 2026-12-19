// balance.ts -- runs every bot over many seeds, on every difficulty, and writes the balance report (tickets g11, g18).
//
//   npx vite-node tools/balance.ts                 300 seeds per bot and difficulty, writes reports/balance-first-steps.md
//   npx vite-node tools/balance.ts --seeds 50      a quick look
//   npx vite-node tools/balance.ts --no-write      print the tables only
//   npx vite-node tools/balance.ts --levels normal only some difficulties (comma-separated)
//   npx vite-node tools/balance.ts --baseline REF  compare tuning.json against another commit
//
// Run it from game/. vite-node is used (not plain node) because the sim imports the music system through
// the @music alias in vite.config.ts. The tuning changes are found by comparing tuning.json with the copy
// in the baseline commit, the last one before g18 touched it.

import { execSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tuning from '../src/content/tuning.json';
import type { Difficulty } from '../src/state/types';
import { BOT_IDS, playRun, type BotId, type RunResult } from './bots';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = resolve(HERE, '..');

// ---- Arguments ----

const args = process.argv.slice(2);
const arg = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const SEEDS = Number(arg('--seeds') ?? 300);
const BASELINE = arg('--baseline') ?? '1497f4e';
const OUT = resolve(GAME, arg('--out') ?? 'reports/balance-first-steps.md');
const WRITE = !args.includes('--no-write');
const ONLY = (arg('--bots')?.split(',') as BotId[] | undefined) ?? BOT_IDS;
const ALL_LEVELS: Difficulty[] = ['easy', 'normal', 'hard'];
const LEVELS = (arg('--levels')?.split(',') as Difficulty[] | undefined) ?? ALL_LEVELS;

// ---- Targets (from ticket g18) ----

interface Target {
  winMin: number;
  winMax: number;
  /** share of weeks in the red before the first Top 20 must be below this */
  redBeforeTop20Max?: number;
  /** the median week-4 money card must be at least this (roughly breaking even) */
  week4Min?: number;
}
const TARGETS: Record<Difficulty, Partial<Record<BotId, Target>>> = {
  easy: {
    balanced: { winMin: 0.8, winMax: 0.9, redBeforeTop20Max: 0.3 },
    cautious: { winMin: 0.55, winMax: 0.7 },
    idle: { winMin: 0, winMax: 0 },
  },
  normal: {
    balanced: { winMin: 0.6, winMax: 0.75 },
    cautious: { winMin: 0.35, winMax: 0.5, week4Min: -30 },
    idle: { winMin: 0, winMax: 0 },
  },
  hard: {
    balanced: { winMin: 0.35, winMax: 0.5 },
    idle: { winMin: 0, winMax: 0 },
  },
};

// ---- Stats ----

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

interface Summary {
  level: Difficulty;
  bot: BotId;
  runs: number;
  win: number;
  bankrupt: number;
  timeout: number;
  collapse: number;
  charted: number;
  medianPeak: number | null;
  medianCash: number | null;
  medianWinWeek: number | null;
  /** share of all weeks played that ended in the red */
  red: number;
  /** the same, counting only the weeks before a single first reached the Top 20 */
  redBeforeTop20: number;
  medianLongestRed: number | null;
  worstLongestRed: number;
  medianWeek4: number | null;
}

function summarise(level: Difficulty, bot: BotId, runs: RunResult[]): Summary {
  const n = runs.length;
  const rate = (f: (r: RunResult) => boolean): number => runs.filter(f).length / n;
  const sum = (f: (r: RunResult) => number): number => runs.reduce((t, r) => t + f(r), 0);
  const peaks = runs.map((r) => r.peak).filter((x): x is number => x !== null);
  const before = sum((r) => r.weeksBeforeTop20);
  return {
    level, bot, runs: n,
    win: rate((r) => r.won),
    bankrupt: rate((r) => r.cause === 'bankrupt'),
    timeout: rate((r) => r.cause === 'timeout'),
    collapse: rate((r) => r.cause === 'bandCollapse'),
    charted: peaks.length / n,
    medianPeak: median(peaks),
    medianCash: median(runs.map((r) => r.finalCash)),
    medianWinWeek: median(runs.filter((r) => r.won).map((r) => r.endWeek)),
    red: sum((r) => r.redWeeks) / Math.max(1, sum((r) => r.weeks)),
    redBeforeTop20: sum((r) => r.redWeeksBeforeTop20) / Math.max(1, before),
    medianLongestRed: median(runs.map((r) => r.longestRed)),
    worstLongestRed: Math.max(0, ...runs.map((r) => r.longestRed)),
    medianWeek4: median(runs.map((r) => r.week4Net).filter((x): x is number => x !== null)),
  };
}

function verdict(s: Summary): { ok: boolean; why: string } | null {
  const t = TARGETS[s.level][s.bot];
  if (!t) return null;
  const fails: string[] = [];
  if (s.win < t.winMin || s.win > t.winMax) fails.push(`win rate outside ${pct(t.winMin)}–${pct(t.winMax)}`);
  if (t.redBeforeTop20Max !== undefined && s.redBeforeTop20 >= t.redBeforeTop20Max) fails.push(`in the red ${pct(s.redBeforeTop20)} of weeks before a Top 20, not under ${pct(t.redBeforeTop20Max)}`);
  if (t.week4Min !== undefined && (s.medianWeek4 === null || s.medianWeek4 < t.week4Min)) fails.push(`week 4 money card below ${cash(t.week4Min)}`);
  return { ok: fails.length === 0, why: fails.join('; ') };
}

// ---- Formatting ----

const pct = (x: number): string => `${Math.round(x * 1000) / 10}%`;
const num = (x: number | null): string => (x === null ? '–' : String(Math.round(x * 10) / 10));
const cash = (x: number | null): string => (x === null ? '–' : `${x < 0 ? '-' : ''}$${Math.abs(Math.round(x)).toLocaleString('en-GB')}`);

function targetText(t: Target | undefined): string {
  if (!t) return 'none';
  const parts = [t.winMax === 0 ? '0%' : `${pct(t.winMin)}–${pct(t.winMax)}`];
  if (t.redBeforeTop20Max !== undefined) parts.push(`red <${pct(t.redBeforeTop20Max)} before Top 20`);
  if (t.week4Min !== undefined) parts.push(`week 4 ≥ ${cash(t.week4Min)}`);
  return parts.join(', ');
}

function table(rows: Summary[]): string {
  const head = '| Bot | Win | Target | Bankrupt | Timed out | Band split | Charted | Median peak | Median win week | Median final cash | Weeks in the red | In the red before first Top 20 | Longest losing run (median / worst) | Week 4 money card (median) | Met? |';
  const line = '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
  const body = rows.map((s) => {
    const v = verdict(s);
    const met = v === null ? '–' : v.ok ? 'yes' : `**no**: ${v.why}`;
    return `| ${s.bot} | ${pct(s.win)} | ${targetText(TARGETS[s.level][s.bot])} | ${pct(s.bankrupt)} | ${pct(s.timeout)} | ${pct(s.collapse)} | ${pct(s.charted)} | ${num(s.medianPeak)} | ${num(s.medianWinWeek)} | ${cash(s.medianCash)} | ${pct(s.red)} | ${pct(s.redBeforeTop20)} | ${num(s.medianLongestRed)} / ${s.worstLongestRed} | ${cash(s.medianWeek4)} | ${met} |`;
  });
  return [head, line, ...body].join('\n');
}

const LEVEL_NAME: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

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
  if (changes.length === 0) return 'No changes: every number is as it was before g18.';
  const rows = changes.map((c) => {
    const isMultiplier = c.path.startsWith('difficulty.');
    const move = c.ratio === null ? '–' : `${c.ratio >= 1 ? '+' : ''}${Math.round((c.ratio - 1) * 1000) / 10}%`;
    const inside = isMultiplier ? 'free (difficulty)' : c.ratio === null ? '–' : c.ratio >= 0.5 && c.ratio <= 1.5 ? 'yes' : '**no**';
    return `| \`${c.path}\` | ${JSON.stringify(c.before)} | ${JSON.stringify(c.after)} | ${move} | ${inside} |`;
  });
  return ['| Setting | Before | After | Change | Within ±50%? |', '|---|---|---|---|---|', ...rows].join('\n');
}

// ---- Notes written by hand after the sweep, kept here so the report always carries them ----

const NOTES: string[] = [];

// ---- Run ----
//
// A game takes about a fifth of a second, so the seeds are shared out between worker processes, one per
// CPU core: `--worker k/n` plays the seeds where seed % n === k and prints its runs as one JSON line.

const WORKER = arg('--worker');
const key = (level: Difficulty, bot: BotId): string => `${level}:${bot}`;

function playSeeds(k: number, n: number): Record<string, RunResult[]> {
  const out: Record<string, RunResult[]> = {};
  for (const level of LEVELS) {
    for (const bot of ONLY) {
      const runs: RunResult[] = [];
      for (let seed = 1; seed <= SEEDS; seed++) if (seed % n === k) runs.push(playRun(bot, seed, level));
      out[key(level, bot)] = runs;
    }
  }
  return out;
}

function playAll(): Promise<Record<string, RunResult[]>> {
  const n = Math.max(1, Math.min(Number(arg('--jobs') ?? cpus().length), SEEDS));
  if (n === 1) return Promise.resolve(playSeeds(0, 1));
  const cli = resolve(GAME, 'node_modules/vite-node/vite-node.mjs');
  const jobs = Array.from({ length: n }, (_, k) => new Promise<Record<string, RunResult[]>>((done, fail) => {
    const child = spawn(process.execPath, [cli, 'tools/balance.ts', '--seeds', String(SEEDS), '--bots', ONLY.join(','), '--levels', LEVELS.join(','), '--worker', `${k}/${n}`], { cwd: GAME });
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
    for (const level of LEVELS) for (const bot of ONLY) out[key(level, bot)] = parts.flatMap((p) => p[key(level, bot)]).sort((a, b) => a.seed - b.seed);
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
const results: Summary[] = LEVELS.flatMap((level) => ONLY.map((bot) => summarise(level, bot, all[key(level, bot)])));

const { changes, error } = tuningChanges();
const allMet = results.every((s) => verdict(s)?.ok ?? true);
const sections = LEVELS.map((level) => `### ${LEVEL_NAME[level]}\n\n${table(results.filter((s) => s.level === level))}`).join('\n\n');

console.log(sections);
console.log(`\n${ONLY.length} bots x ${LEVELS.length} levels x ${SEEDS} seeds in ${total.toFixed(1)} s. Targets ${allMet ? 'all met' : 'NOT all met'}. ${changes.length} tuning changes.`);
if (error) console.log(error);

if (WRITE) {
  const doc = `# Balance report: Scenario 1 (First Steps)

Generated by \`game/tools/balance.ts\` (tickets g11 and g18). Don't edit by hand: run \`npx vite-node tools/balance.ts\` from \`game/\` again.

- **Seeds:** 1 to ${SEEDS} for every bot on every difficulty (${SEEDS * ONLY.length * LEVELS.length} runs).
- **Time:** ${total.toFixed(1)} seconds in Node.
- **All targets met:** ${allMet ? 'yes' : 'no'}.

## The bots

- **Balanced:** hires a fourth member (no big egos), records at the Indie studio, buys a song in the band's own style when it has none or one beats the band's own, pitches to the labels and signs with the mid label when it offers (otherwise the biggest advance), plays two gigs a week at pubs and, once hype reaches 15, clubs (best style badge first, then the best takings), rests and treats tired or unhappy members, and trains when cash is spare. With a spare Release action it books local radio for its own singles, or a YouTube video when the band is fed up, and it turns down a label's promo stunt when the band is unhappy.
- **Cautious:** keeps the starting three, writes its own songs, records in the Garage, self-releases, books local radio for its singles when it can spare the money, plays pubs at the fair price and keeps six weeks of costs in the bank.
- **Reckless:** fills the band to five with the biggest egos going, buys the priciest song, records at the Pro studio from week 1, signs the biggest advance, plays the biggest clubs at 1.6 times the fair price, books YouTube videos, goes along with every label stunt and never rests anyone.
- **Idle:** presses Advance Week and nothing else.

Every bot guesses a song's chances with the studio's producer bonus included (g16).

## Results

${sections}

How to read the money columns:
- **Weeks in the red:** the share of all weeks played where the week summary's money card ended lower than it started (gigs and sales less wages and overheads). Money spent during the week, on the studio say, isn't in it.
- **In the red before first Top 20:** the same, counting only the weeks before a single first reached the Top 20 (all weeks if none did).
- **Longest losing run:** the most weeks in a row in the red in one game: the median game, and the worst one.
- **Week 4 money card:** what the money card said in week 4. Cautious plays two pub gigs a week, so on Normal this is the "does a pub band break even by week 4?" check.

Reckless has no target this time; it is there to show what wild play does.

## Changes to tuning.json

Compared with \`${BASELINE}\`, the last commit before g18. The ticket allows each number to move by up to 50%, and the difficulty multipliers to be set freely.

${error ? `_${error}_\n\n` : ''}${changeTable(changes)}
${NOTES.length > 0 ? `\n## Notes\n\n${NOTES.map((n) => `- ${n}`).join('\n')}\n` : ''}
## Decision needed from Joe

Play Easy and Normal, and say whether Normal now feels right. The bots only show the game can be won; they can't tell us whether it feels fair.
`;
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, doc);
  console.log(`Wrote ${OUT}`);
}
