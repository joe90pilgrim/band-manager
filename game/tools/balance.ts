// balance.ts -- runs every bot over many seeds, on every difficulty, and writes the balance report (tickets g11, g18, g24).
//
//   npx vite-node tools/balance.ts                 300 seeds per bot and difficulty, writes reports/balance-first-steps.md
//   npx vite-node tools/balance.ts --level ID      any level (a campaign level or test-level), writes reports/balance-ID.md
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
import type { ObjectiveDef } from '../src/sim/advanceWeek';
import { BOT_IDS, levelById, playRun, type BotId, type RunResult } from './bots';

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
const LEVEL_ID = arg('--level') ?? 'first-steps';
const LEVEL = levelById(LEVEL_ID);
const FIRST_STEPS = LEVEL_ID === 'first-steps';
const OUT = resolve(GAME, arg('--out') ?? `reports/balance-${LEVEL_ID}.md`);
const WRITE = !args.includes('--no-write');
const ONLY = (arg('--bots')?.split(',') as BotId[] | undefined) ?? ((LEVEL.scenario as { feud?: unknown }).feud ? [...BOT_IDS, 'peacemaker'] : BOT_IDS); // g37: a feud level also runs the always-peace-talks bot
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

/** g30: targets for other levels, by level id. Easy and Hard sit either side of Normal by the same gaps as g18. */
const LEVEL_TARGETS: Record<string, Record<Difficulty, Partial<Record<BotId, Target>>>> = {
  'talent-show-winners': {
    easy: { balanced: { winMin: 0.7, winMax: 0.85 }, idle: { winMin: 0, winMax: 0 } },
    normal: {
      balanced: { winMin: 0.55, winMax: 0.7, redBeforeTop20Max: 0.25 },
      cautious: { winMin: 0.3, winMax: 0.45 },
      idle: { winMin: 0, winMax: 0 },
    },
    hard: { balanced: { winMin: 0.3, winMax: 0.45 }, idle: { winMin: 0, winMax: 0 } },
  },
  // g37: Siblings
  'level-3': {
    easy: { balanced: { winMin: 0.65, winMax: 0.8 }, idle: { winMin: 0, winMax: 0 } },
    normal: {
      balanced: { winMin: 0.5, winMax: 0.65 },
      cautious: { winMin: 0.3, winMax: 0.45 },
      idle: { winMin: 0, winMax: 0 },
    },
    hard: { balanced: { winMin: 0.25, winMax: 0.4 }, idle: { winMin: 0, winMax: 0 } },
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
  /** g44: the level's score: the average over all runs, the best run, and the average over wins only */
  avgScore: number;
  bestScore: number;
  avgWinScore: number | null;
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
    avgScore: sum((r) => r.score) / n,
    bestScore: Math.max(0, ...runs.map((r) => r.score)),
    avgWinScore: runs.some((r) => r.won) ? sum((r) => (r.won ? r.score : 0)) / runs.filter((r) => r.won).length : null,
  };
}

/** The targets are First Steps' (g18), or the level's own from LEVEL_TARGETS (g30); a level not listed has none. */
const targetFor = (level: Difficulty, bot: BotId): Target | undefined => (FIRST_STEPS ? TARGETS[level][bot] : LEVEL_TARGETS[LEVEL_ID]?.[level][bot]);

/** g30: how a level feels, beyond the win rate: the first Top 10, how runs end, and whether merch paid. */
function feelTable(level: Difficulty, all: Record<string, RunResult[]>): string {
  const head = '| Bot | First Top 10 (median week) | Top 10 by week 6 | Top 10 singles (median) | Losses on time | Losses to bankruptcy | Losses to band split | Ordered merch | Merch profit (median, of those) | Merch in profit |';
  const line = '|---|---|---|---|---|---|---|---|---|---|';
  const body = ONLY.map((bot) => {
    const runs = all[key(level, bot)];
    const n = runs.length;
    const lost = runs.filter((r) => !r.won);
    const share = (xs: RunResult[], f: (r: RunResult) => boolean): string => (xs.length === 0 ? '–' : pct(xs.filter(f).length / xs.length));
    const firsts = runs.map((r) => r.firstTop10).filter((x): x is number => x !== null);
    const merch = runs.filter((r) => r.merchSpent > 0);
    return `| ${bot} | ${num(median(firsts))} | ${pct(runs.filter((r) => r.firstTop10 !== null && r.firstTop10 <= 6).length / n)} | ${num(median(runs.map((r) => r.top10s)))} | ${share(lost, (r) => r.cause === 'timeout')} | ${share(lost, (r) => r.cause === 'bankrupt')} | ${share(lost, (r) => r.cause === 'bandCollapse')} | ${pct(merch.length / n)} | ${cash(median(merch.map((r) => r.merchEarned - r.merchSpent)))} | ${share(merch, (r) => r.merchEarned > r.merchSpent)} |`;
  });
  return [head, line, ...body].join('\n');
}

/** g37: a level with a sibling feud: how often it reaches Rows, peace talks, losses to a sibling leaving, and whether the festival slot comes last in wins. */
function feudTable(level: Difficulty, all: Record<string, RunResult[]>): string {
  const head = '| Bot | Win | Feud reached Rows | Highest feud (median) | Peace talks (median) | Used peace talks | Losses to a sister leaving | Wins with the festival slot done last |';
  const line = '|---|---|---|---|---|---|---|---|';
  const body = ONLY.map((bot) => {
    const runs = all[key(level, bot)];
    const n = runs.length;
    const lost = runs.filter((r) => !r.won);
    const won = runs.filter((r) => r.won);
    const share = (xs: RunResult[], f: (r: RunResult) => boolean): string => (xs.length === 0 ? '–' : pct(xs.filter(f).length / xs.length));
    const lastIsFestival = (r: RunResult): boolean => { const w = r.doneWeek['festival-slot']; return w !== undefined && Object.entries(r.doneWeek).every(([id, x]) => id === 'proper-act' || x <= w); };
    return `| ${bot} | ${pct(won.length / n)} | ${share(runs, (r) => r.feudRows)} | ${num(median(runs.map((r) => r.feudMax ?? 0)))} | ${num(median(runs.map((r) => r.talks)))} | ${share(runs, (r) => r.talks > 0)} | ${share(lost, (r) => r.cause === 'siblingLeft')} | ${share(won, lastIsFestival)} |`;
  });
  return [head, line, ...body].join('\n');
}

function verdict(s: Summary): { ok: boolean; why: string } | null {
  const t = targetFor(s.level, s.bot);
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
  const head = '| Bot | Win | Target | Bankrupt | Timed out | Band split | Charted | Median peak | Median win week | Median final cash | Weeks in the red | In the red before first Top 20 | Longest losing run (median / worst) | Week 4 money card (median) | Average score | Average score of wins | Best score | Met? |';
  const line = '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
  const body = rows.map((s) => {
    const v = verdict(s);
    const met = v === null ? '–' : v.ok ? 'yes' : `**no**: ${v.why}`;
    return `| ${s.bot} | ${pct(s.win)} | ${targetText(targetFor(s.level, s.bot))} | ${pct(s.bankrupt)} | ${pct(s.timeout)} | ${pct(s.collapse)} | ${pct(s.charted)} | ${num(s.medianPeak)} | ${num(s.medianWinWeek)} | ${cash(s.medianCash)} | ${pct(s.red)} | ${pct(s.redBeforeTop20)} | ${num(s.medianLongestRed)} / ${s.worstLongestRed} | ${cash(s.medianWeek4)} | ${num(s.avgScore)} | ${num(s.avgWinScore)} | ${s.bestScore} | ${met} |`;
  });
  return [head, line, ...body].join('\n');
}

// ---- Objectives, one column each (g24) ----

interface ObjectiveColumn { id: string; label: string }

function describe(o: ObjectiveDef): string {
  const by = o.byWeek !== undefined ? ` by week ${o.byWeek}` : '';
  switch (o.kind) {
    case 'CASH_TARGET': return `cash at least ${cash(o.target)}${by}`;
    case 'SALES_TARGET': return `a single sells ${o.target.toLocaleString('en-GB')}${by}`;
    case 'CHART_PEAK': return `a single reaches number ${o.target}${by}`;
    case 'CHART_HITS': return `${o.count} singles reach number ${o.target}${by}`;
    case 'CHART_NUMBER_ONE_BY_WEEK': return `number 1 in week ${o.week}`;
    case 'BAND_INTACT': return `band kept together${by}`;
    case 'ALL_OF': return `all of: ${o.objectives.map((c) => c.id).join(', ')}${by}`;
  }
}

function objectiveColumns(): ObjectiveColumn[] {
  const out: ObjectiveColumn[] = [];
  const add = (o: ObjectiveDef, side: boolean, part: boolean): void => {
    out.push({ id: o.id, label: `${o.id} (${side ? 'side, at the end' : part ? 'part' : 'main'}: ${describe(o)})` });
    if (o.kind === 'ALL_OF') for (const c of o.objectives) add(c, side, true);
  };
  for (const o of LEVEL.scenario.objectives as ObjectiveDef[]) add(o, false, false);
  for (const o of ((LEVEL.scenario as { secondaryObjectives?: ObjectiveDef[] }).secondaryObjectives ?? [])) add(o, true, false);
  return out;
}

function objectiveTable(level: Difficulty, all: Record<string, RunResult[]>): string {
  const cols = objectiveColumns();
  const head = `| Bot | Won | ${cols.map((c) => c.label).join(' | ')} |`;
  const line = `|---|---|${cols.map(() => '---|').join('')}`;
  const body = ONLY.map((bot) => {
    const runs = all[key(level, bot)];
    const met = (id: string): string => pct(runs.filter((r) => r.objectives[id]).length / runs.length);
    return `| ${bot} | ${pct(runs.filter((r) => r.won).length / runs.length)} | ${cols.map((c) => met(c.id)).join(' | ')} |`;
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

const NOTES: string[] = [
  'Before this pass (same bots, 100 seeds a level): Balanced won 96% on Easy, 95% on Normal and 87% on Hard, and Cautious 83% on all three. Hype that holds steady (g14), self-release promo (g15) and the studio perks (g16) had made the chart easy. The weekly money was still poor, which matches Joe\'s playtest: Balanced was in the red 45% of weeks and its week 4 money card was -$218.',
  'The three levels hardly differed because only starting cash and overheads followed the difficulty. Ticket g13a (wages, gig pay and sales follow the level) was built first, in the same session, and this pass sits on top of it.',
  'Money: wages are about a quarter lower, overheads $50 to $30, and pubs pay more. Most of the extra pub money comes from the door and merch, which grow with the crowd, rather than the flat fee. A three-piece playing two pubs a week (Cautious) now ends week 4 at about +$53 on Normal, against -$29 before.',
  'Charting: a hype point sells 8 copies (not 12), rival acts sell a third more, local radio gives 1–2 hype and 20 radio copies (not 2–3 and 30), and the label stunts give less (Voltage 35% of weeks for 2 hype, not 50% for 3; Megacorp 3 hype, not 5).',
  'Difficulty: Easy pays 1.5 times the sales (was 1.3). Hard pays 0.6 times the sales (was 0.9) and 1.25 times the wages (was 1.15). Sales units are whole copies, so on Hard a hype point sells 5 copies, on Normal 8 and on Easy 12.',
  'Tried and dropped: lowering how much hype a club night moves (1 to 0.8) made Balanced win more, not less, because it also softens the hype a poor club night loses.',
  'Still worth a look (not changed here): Balanced on Normal is in the red about a quarter of its weeks and ends week 4 at about -$100. That is a four-piece paying a fourth wage before it has a single out, so a player who hires early should expect a few lean weeks.',
  'Rule worth a look (not changed here): hype no longer fades on its own (g14), so any steady source of hype, like a label stunt most weeks or radio every week, keeps adding up for the whole game. That is why small promo numbers moved the win rates so much. A gentle fade at high hype would make these numbers less touchy.',
  'Rule worth a look (not changed here): Reckless wins 87–98% on every level (g11 aimed for 20–40% with most going broke). The Pro studio\'s producer bonus (g16) and the major label carry it. g18 set no target for it, so it is left for a later pass.',
  'Tests changed with Joe\'s OK: five tests that repeated the old numbers now read them from tuning.json (wages, label marketing, label stunt rates and hype, radio buzz). One design check moved: a strong single (hit 80, mid label) now needs hype 60, not 50, to reach the Top 20 in most games (73.5% of 200 seeds at 60; 23.5% at 50).',
  'Rule worth a look (still standing from g11): a venue\'s flat fee is paid however few people come, and the lead song at every gig is always the best recording, which the player can\'t pick.',
];

/** g30: the level's balancing notes, written by hand after the sweep. */
const LEVEL_NOTES: Record<string, string> = {
  'talent-show-winners': `## Changes to talent-show.json (g30)

Only the level's own numbers moved; tuning.json and First Steps are untouched.

| Number | Before | After |
|---|---|---|
| chart.labelMarketingPerPoint (copies per label marketing point) | 0.04 (shared) | 0.2 |
| week.hypeDrainRampFromWeek (fame starts draining) | 5 | 7 |
| gigRules.tiers.pub.hypeScale (how much a pub night moves hype) | 0.7 (shared) | 1.2 |
| difficulty.easy.salesUnits | 1.5 (shared) | 1.3 |
| difficulty.hard.salesUnits | 0.6 (shared) | 0.8 |

Starting cash ($8,000), starting hype (70), length (16 weeks) and the roster are unchanged.

## Notes

- Before this pass (300 seeds, Normal): Balanced won 36.7%, Cautious 21.7%, Reckless 88.3%, Idle 0%. Nobody went broke; every loss was the fame running out.
- The start of the fame drain is the big lever: moving it from week 5 to 7 took Balanced from about 50% to 66%. Chart numbers move Balanced and Cautious together.
- A bigger pub hype swing is what separates them: Cautious plays only pubs, so a poor pub night now costs it more. Balanced moves on to clubs.
- Reckless sits far above its 25–45% target on every difficulty. Joe accepted this (g30): its edge is the Pro studio's producer bonus and the major label, and a level can't change studio numbers. It stays a rule worth a look.
- Merch: Balanced (T-shirts) makes a profit in over 95% of the runs that order. Reckless, which orders the dearest range (box sets), loses money in nearly every run. No bot orders after week 10 (they stop with under five weeks left), so "orders big after week 10" isn't measured directly.
- "In the red before first Top 20" stands in for "before the first hit".

## Decision needed from Joe

Play Talent Show on Normal and say whether it feels like a race against the fame running out.
`,
};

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
      for (let seed = 1; seed <= SEEDS; seed++) if (seed % n === k) runs.push(playRun(bot, seed, level, LEVEL_ID));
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
    const child = spawn(process.execPath, [cli, 'tools/balance.ts', '--seeds', String(SEEDS), '--bots', ONLY.join(','), '--levels', LEVELS.join(','), '--level', LEVEL_ID, '--worker', `${k}/${n}`], { cwd: GAME });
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
const sections = LEVELS.map((level) => `### ${LEVEL_NAME[level]}\n\n${table(results.filter((s) => s.level === level))}\n\nEach objective: the share of runs that met it.\n\n${objectiveTable(level, all)}${FIRST_STEPS ? '' : `\n\nHow the level feels (g30).\n\n${feelTable(level, all)}`}${all[key(level, ONLY[0])].some((r) => r.feudMax !== null) ? `\n\nThe sibling feud (g37).\n\n${feudTable(level, all)}` : ''}`).join('\n\n');

console.log(sections);
console.log(`\n${LEVEL_ID}: ${ONLY.length} bots x ${LEVELS.length} levels x ${SEEDS} seeds in ${total.toFixed(1)} s. Targets ${allMet ? 'all met' : 'NOT all met'}. ${changes.length} tuning changes.`);
if (error) console.log(error);

if (WRITE) {
  const title = FIRST_STEPS ? 'Scenario 1 (First Steps)' : `level \`${LEVEL_ID}\``;
  const rerun = FIRST_STEPS ? 'npx vite-node tools/balance.ts' : `npx vite-node tools/balance.ts --level ${LEVEL_ID}`;
  const tuningSection = FIRST_STEPS ? `## Changes to tuning.json

Compared with \`${BASELINE}\`, the last commit before g18. The ticket allows each number to move by up to 50%, and the difficulty multipliers to be set freely.

${error ? `_${error}_\n\n` : ''}${changeTable(changes)}
${NOTES.length > 0 ? `\n## Notes\n\n${NOTES.map((n) => `- ${n}`).join('\n')}\n` : ''}
## Decision needed from Joe

Play Easy and Normal, and say whether Normal now feels right. The bots only show the game can be won; they can't tell us whether it feels fair.
` : LEVEL_TARGETS[LEVEL_ID] ? (LEVEL_NOTES[LEVEL_ID] ?? '') : `## Targets

This level has no targets yet, so every "Met?" is a dash. Set them in the level's balancing ticket.
`;
  const doc = `# Balance report: ${title}

Generated by \`game/tools/balance.ts\` (tickets g11, g18 and g24). Don't edit by hand: run \`${rerun}\` from \`game/\` again.

- **Seeds:** 1 to ${SEEDS} for every bot on every difficulty (${SEEDS * ONLY.length * LEVELS.length} runs).
- **Time:** ${total.toFixed(1)} seconds in Node.
- **All targets met:** ${allMet ? 'yes' : 'no'}.

## The bots

- **Balanced:** hires a fourth member (no big egos), records at the Indie studio, buys a song in the band's own style when it has none or one beats the band's own, pitches to the labels and signs with the mid label when it offers (otherwise the biggest advance), plays two gigs a week at pubs and, once hype reaches 15, clubs (best style badge first, then the best takings), rests and treats tired or unhappy members, and trains when cash is spare. With a spare Release action it books local radio for its own singles, or a YouTube video when the band is fed up, and it turns down a label's promo stunt when the band is unhappy.
- **Cautious:** keeps the starting three, writes its own songs, records in the Garage, self-releases, books local radio for its singles when it can spare the money, plays pubs at the fair price and keeps six weeks of costs in the bank.
- **Reckless:** fills the band to five with the biggest egos going, buys the priciest song, records at the Pro studio from week 1, signs the biggest advance, plays the biggest clubs at 1.6 times the fair price, books YouTube videos, goes along with every label stunt and never rests anyone.
- **Idle:** presses Advance Week and nothing else.

Every bot guesses a song's chances with the studio's producer bonus included (g16). Bots only use the systems the level has unlocked, and they read its objectives: a level that needs the band kept together gets every bot looking after the band.

Decisions in the inbox (g24): Balanced picks the choice with the best expected outcome for its goal, Cautious the one with the best worst case, Reckless the riskiest (the widest spread, then the best case), and Idle answers nothing, so the defaults happen. Mood only counts when the band is unhappy (below 45) or the level needs the band kept together, and Reckless ignores mood unless the level needs it. For the label's promo stunt this means Balanced and Cautious turn it down when the band is unhappy, and Reckless always goes along with it, as before.

## Results

${sections}

How to read the money columns:
- **Weeks in the red:** the share of all weeks played where the week summary's money card ended lower than it started (gigs and sales less wages and overheads). Money spent during the week, on the studio say, isn't in it.
- **In the red before first Top 20:** the same, counting only the weeks before a single first reached the Top 20 (all weeks if none did).
- **Longest losing run:** the most weeks in a row in the red in one game: the median game, and the worst one.
- **Week 4 money card:** what the money card said in week 4. Cautious plays two pub gigs a week, so on Normal this is the "does a pub band break even by week 4?" check.

Reckless has no target this time; it is there to show what wild play does.

${tuningSection}`;
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, doc);
  console.log(`Wrote ${OUT}`);
}
