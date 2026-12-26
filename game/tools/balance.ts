// balance.ts -- runs every bot over many seeds, on every difficulty, and writes the balance report (tickets g11, g18, g24).
//
//   npx vite-node tools/balance.ts                 300 seeds per bot and difficulty, writes reports/balance-first-steps.md
//   npx vite-node tools/balance.ts --level ID      any level (a campaign level or test-level), writes reports/balance-ID.md (level-3: balance-siblings.md, level-4: balance-christmas.md, level-5: balance-world-tour.md, level-6: balance-rags.md)
//   npx vite-node tools/balance.ts --seeds 50      a quick look
//   npx vite-node tools/balance.ts --from 1001     start at another seed (g62: to check numbers on seeds they weren't tuned on)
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
import { BOT_IDS, RAGS_FEEL_BOT_IDS, RAGS_TOUR_BOT_IDS, RAGS_TRICK_BOT_IDS, TOUR_BOT_IDS, levelById, playRun, type BotId, type RunResult } from './bots';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = resolve(HERE, '..');

// ---- Arguments ----

const args = process.argv.slice(2);
const arg = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const SEEDS = Number(arg('--seeds') ?? 300);
const FROM = Number(arg('--from') ?? 1);
const BASELINE = arg('--baseline') ?? '1497f4e';
const LEVEL_ID = arg('--level') ?? 'first-steps';
const LEVEL = levelById(LEVEL_ID);
const FIRST_STEPS = LEVEL_ID === 'first-steps';
/** g55: report file names for levels whose id isn't their name */
const REPORT_NAME: Record<string, string> = { 'level-3': 'siblings', 'level-4': 'christmas', 'level-5': 'world-tour', 'level-6': 'rags' };
const OUT = resolve(GAME, arg('--out') ?? `reports/balance-${REPORT_NAME[LEVEL_ID] ?? LEVEL_ID}.md`);
const WRITE = !args.includes('--no-write');
/** g55: a level with scandals (trouble) and rehab */
const overrides = (LEVEL.scenario.tuningOverrides ?? {}) as { trouble?: { on?: boolean }; rehab?: { on?: boolean }; tour?: { on?: boolean }; adverts?: { on?: boolean } };
const TROUBLE = overrides.trouble?.on === true;
const REHAB = overrides.rehab?.on === true;
/** g62: a level with a tour */
// g72: not the level whose tour can be stopped anywhere: that one is still played and reported on as the level that hires by advert
const TOUR = overrides.tour?.on === true && !overrides.tour.stopAnywhere;
/** g68: a level that starts with no band and hires by advert */
const RAGS = overrides.adverts?.on === true;
// g37: a feud level also runs the always-peace-talks bot; g55: a rehab level runs the all-rehab and tasks-only bots; g62: a tour level runs Balanced with one thing changed at a time; g68: so does the level that starts with no band, and then the one-trick plans; g73: and the ones that go on tour
const ONLY = (arg('--bots')?.split(',') as BotId[] | undefined)
  ?? ((LEVEL.scenario as { feud?: unknown }).feud ? [...BOT_IDS, 'peacemaker'] : REHAB ? [...BOT_IDS, 'allRehab', 'tasksOnly'] : TOUR ? [...BOT_IDS, ...TOUR_BOT_IDS] : RAGS ? [...BOT_IDS, ...RAGS_FEEL_BOT_IDS, ...RAGS_TRICK_BOT_IDS, ...RAGS_TOUR_BOT_IDS] : BOT_IDS);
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
  // g55: Christmas Number One, a step harder than Siblings
  'level-4': {
    easy: { balanced: { winMin: 0.6, winMax: 0.75 }, idle: { winMin: 0, winMax: 0 } },
    normal: {
      balanced: { winMin: 0.45, winMax: 0.6 },
      cautious: { winMin: 0.25, winMax: 0.4 },
      idle: { winMin: 0, winMax: 0 },
    },
    hard: { balanced: { winMin: 0.2, winMax: 0.35 }, idle: { winMin: 0, winMax: 0 } },
  },
  // g62: Final World Tour, a step harder than Christmas Number One. Reckless has a target here ("under 25%").
  'level-5': {
    easy: { balanced: { winMin: 0.55, winMax: 0.7 }, idle: { winMin: 0, winMax: 0 } },
    normal: {
      balanced: { winMin: 0.4, winMax: 0.55 },
      cautious: { winMin: 0.2, winMax: 0.35 },
      reckless: { winMin: 0, winMax: 0.249 },
      idle: { winMin: 0, winMax: 0 },
    },
    hard: { balanced: { winMin: 0.15, winMax: 0.3 }, idle: { winMin: 0, winMax: 0 } },
  },
  // g68: Rags to Riches, a step harder than Final World Tour
  'level-6': {
    easy: { balanced: { winMin: 0.5, winMax: 0.65 }, idle: { winMin: 0, winMax: 0 } },
    normal: {
      balanced: { winMin: 0.35, winMax: 0.5 },
      cautious: { winMin: 0.15, winMax: 0.3 },
      idle: { winMin: 0, winMax: 0 },
    },
    hard: { balanced: { winMin: 0.1, winMax: 0.25 }, idle: { winMin: 0, winMax: 0 } },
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

/** g55: hype as a week starts (week 1 is the starting hype); a run that ended sooner counts its last week. */
const hypeAt = (r: RunResult, week: number): number => r.hypeStart[Math.min(week, r.hypeStart.length - 1)];
const shareOf = (xs: RunResult[], f: (r: RunResult) => boolean): number | null => (xs.length === 0 ? null : xs.filter(f).length / xs.length);
const pctOrDash = (x: number | null): string => (x === null ? '–' : pct(x));

/** g55: a level with scandals: how many break, whether hype runs out, rehab and tasks, and who was number one when it was lost. */
function troubleTable(level: Difficulty, all: Record<string, RunResult[]>): string {
  const head = '| Bot | Win | Scandals a game (median / mean) | Games with 4–8 scandals | Weeks with a scandal | Losses with less hype in week 19 than week 1 | Reached week 20 with hype 70+ and lost (of all runs) | Hype in week 19 (median) | Losses to bankruptcy | Losses with the favourite at number one / another act | Rehab stays (median) | Tasks (median) |';
  const line = '|---|---|---|---|---|---|---|---|---|---|---|---|';
  const body = ONLY.map((bot) => {
    const runs = all[key(level, bot)];
    const lost = runs.filter((r) => !r.won);
    const scandals = runs.map((r) => r.scandals);
    const weeks = runs.reduce((t, r) => t + r.troubleWeeks, 0);
    const mean = scandals.reduce((t, x) => t + x, 0) / runs.length;
    return `| ${bot} | ${pct(runs.filter((r) => r.won).length / runs.length)} | ${num(median(scandals))} / ${num(mean)} | ${pct(runs.filter((r) => r.scandals >= 4 && r.scandals <= 8).length / runs.length)} | ${pct(runs.reduce((t, r) => t + r.scandalWeeks, 0) / Math.max(1, weeks))} | ${pctOrDash(shareOf(lost, (r) => hypeAt(r, 19) < hypeAt(r, 1)))} | ${pct(lost.filter((r) => r.endWeek >= 20 && hypeAt(r, 20) >= 70).length / runs.length)} | ${num(median(runs.map((r) => hypeAt(r, 19))))} | ${pctOrDash(shareOf(lost, (r) => r.cause === 'bankrupt'))} | ${pctOrDash(shareOf(lost, (r) => r.topAtEnd === 'favourite'))} / ${pctOrDash(shareOf(lost, (r) => r.topAtEnd === 'other'))} | ${num(median(runs.map((r) => r.stays)))} | ${num(median(runs.map((r) => r.tasks)))} |`;
  });
  return [head, line, ...body].join('\n');
}

/** g55: the ticket's feel targets for Christmas Number One, checked on Normal. */
interface FeelCheck { what: string; value: string; ok: boolean | null }
function feelChecks(all: Record<string, RunResult[]>): FeelCheck[] {
  if (LEVEL_ID !== 'level-4' || !LEVELS.includes('normal')) return [];
  const runs = (bot: BotId): RunResult[] => all[key('normal', bot)] ?? [];
  const win = (bot: BotId): number => shareOf(runs(bot), (r) => r.won) ?? 0;
  const idle = runs('idle');
  const idleWeeks = idle.reduce((t, r) => t + r.scandalWeeks, 0) / Math.max(1, idle.reduce((t, r) => t + r.troubleWeeks, 0));
  const bal = runs('balanced');
  const lost = bal.filter((r) => !r.won);
  const scandals = median(bal.map((r) => r.scandals)) ?? 0;
  const lowHype = shareOf(lost, (r) => hypeAt(r, 19) < hypeAt(r, 1)) ?? 0;
  const broke = shareOf(lost, (r) => r.cause === 'bankrupt') ?? 0;
  const goodRunLost = bal.filter((r) => !r.won && r.endWeek >= 20 && hypeAt(r, 20) >= 70).length / Math.max(1, bal.length);
  const goodRuns = bal.filter((r) => r.endWeek >= 20 && hypeAt(r, 20) >= 70);
  const favourite = shareOf(lost, (r) => r.topAtEnd === 'favourite') ?? 0;   // g56: Joe wants the favourite to be the act that beats you
  const checks: FeelCheck[] = [
    { what: 'An idle band has a scandal in at least nine weeks out of ten', value: `${pct(idleWeeks)} of weeks`, ok: idleWeeks >= 0.9 },
    { what: 'Balanced gets four to eight scandals a game (median)', value: `${num(scandals)} (mean ${num(bal.reduce((t, r) => t + r.scandals, 0) / Math.max(1, bal.length))})`, ok: scandals >= 4 && scandals <= 8 },
    { what: 'In most of Balanced\'s losses, hype in week 19 is lower than in week 1', value: `${pct(lowHype)} of losses`, ok: lowHype > 0.5 },
  ];
  if (ONLY.includes('allRehab')) checks.push({ what: 'The all-rehab bot wins less often than Balanced', value: `${pct(win('allRehab'))} against ${pct(win('balanced'))}`, ok: win('allRehab') < win('balanced') });
  if (ONLY.includes('tasksOnly')) checks.push({ what: 'The tasks-only bot wins less often than Balanced', value: `${pct(win('tasksOnly'))} against ${pct(win('balanced'))}`, ok: win('tasksOnly') < win('balanced') });
  checks.push(
    { what: 'Money never decides it: under 5% of Balanced\'s losses are bankruptcies', value: `${pct(broke)} of losses`, ok: broke < 0.05 },
    { what: 'The favourite is number one in at least 60% of Balanced\'s losses', value: `${pct(favourite)} of losses`, ok: favourite >= 0.6 },
    { what: 'Balanced reaches week 20 with hype 70 or more and still loses (report only)', value: `${pct(goodRunLost)} of all runs (${goodRuns.length === 0 ? '–' : pct(goodRuns.filter((r) => !r.won).length / goodRuns.length)} of the runs that got there)`, ok: null },
  );
  return checks;
}

/** g62: a level with a tour: when they left, how far they got, how it was lost and what the tour made. */
function tourTable(level: Difficulty, all: Record<string, RunResult[]>): string {
  const head = '| Bot | Win | Sets off (median week) | Sets off in weeks 6–10 | Legs finished (mean) | Legs straight on (mean) | Shows: small / mid-sized / big (mean) | Shows pulled (mean) | Bad backs (mean) | Lessons (median) | Losses: tour lost money | Losses: a founder left | Losses: out of time | Losses: bankrupt | Bankrupt before the first leg (of all runs) | Tour profit, all four legs played (median) | Old hits\' share of money in |';
  const line = `|${'---|'.repeat(17)}`;
  const body = ONLY.map((bot) => {
    const runs = all[key(level, bot)];
    const lost = runs.filter((r) => !r.won);
    const mean = (f: (r: RunResult) => number): string => num(runs.reduce((t, r) => t + f(r), 0) / runs.length);
    const cause = (c: string): string => pctOrDash(shareOf(lost, (r) => r.cause === c));
    return `| ${bot} | ${pct(runs.filter((r) => r.won).length / runs.length)} | ${num(median(setOffWeeks(runs)))} | ${pct(inWindow(runs))} | ${mean((r) => r.tour!.legs)} | ${mean((r) => r.tour!.straightOn)} | ${mean((r) => r.tour!.shows.club)} / ${mean((r) => r.tour!.shows.theatre)} / ${mean((r) => r.tour!.shows.arena)} | ${mean((r) => r.tour!.pulled)} | ${mean((r) => r.tour!.backs)} | ${num(median(runs.map((r) => r.tour!.lessons)))} | ${cause('tourLoss')} | ${cause('founderLeft')} | ${cause('timeout')} | ${cause('bankrupt')} | ${pct(brokeEarly(runs))} | ${cash(median(runs.filter((r) => r.tour!.legs === LEGS).map((r) => r.tour!.profit)))} | ${pct(hitsShare(runs))} |`;
  });
  return [head, line, ...body].join('\n');
}

const LEGS = LEVEL.scenario.tour?.legs.length ?? 0;
const setOffWeeks = (runs: RunResult[]): number[] => runs.map((r) => r.tour!.firstLeg).filter((x): x is number => x !== null);
const inWindow = (runs: RunResult[]): number => setOffWeeks(runs).filter((w) => w >= 6 && w <= 10).length / Math.max(1, runs.length);
/** went bankrupt without ever setting off */
const brokeEarly = (runs: RunResult[]): number => shareOf(runs, (r) => r.cause === 'bankrupt' && r.tour!.firstLeg === null) ?? 0;
/** the old hits' share of all the money that came in, over all runs: gig fees and ticket money (less refunds), merch, singles and the hits */
const hitsShare = (runs: RunResult[]): number => runs.reduce((t, r) => t + r.tour!.royalties, 0) / Math.max(1, runs.reduce((t, r) => t + r.tour!.income, 0));

/** g62: the ticket's feel targets for Final World Tour, checked on Normal. */
function tourFeelChecks(all: Record<string, RunResult[]>): FeelCheck[] {
  if (LEVEL_ID !== 'level-5' || !LEVELS.includes('normal')) return [];
  const runs = (bot: BotId): RunResult[] => all[key('normal', bot)] ?? [];
  const win = (bot: BotId): number => shareOf(runs(bot), (r) => r.won) ?? 0;
  const bal = runs('balanced');
  if (bal.length === 0) return [];
  const lost = bal.filter((r) => !r.won);
  const cause = (c: string): number => shareOf(lost, (r) => r.cause === c) ?? 0;
  const leave = median(setOffWeeks(bal));
  const causes = { tour: cause('tourLoss'), founder: cause('founderLeft'), time: cause('timeout'), broke: cause('bankrupt') };
  const checks: FeelCheck[] = [
    { what: 'Balanced sets off on the first leg between weeks 6 and 10', value: `median week ${num(leave)}; ${pct(inWindow(bal))} of runs inside`, ok: leave !== null && leave >= 6 && leave <= 10 },
    { what: 'Balanced\'s losses are a mix: a tour that lost money, a founder leaving and running out of time are at least 15% each', value: `${pct(causes.tour)}, ${pct(causes.founder)}, ${pct(causes.time)} (and ${pct(causes.broke)} bankrupt)`, ok: Math.min(causes.tour, causes.founder, causes.time) >= 0.15 },
    { what: 'No one cause is more than 60% of Balanced\'s losses', value: `the most is ${pct(Math.max(...Object.values(causes)))}`, ok: Math.max(...Object.values(causes)) <= 0.6 },
  ];
  const against = (bot: BotId): string => `${pct(win(bot))} against ${pct(win('balanced'))}`;
  if (ONLY.includes('noLessons')) checks.push({ what: 'No lessons, no win: under 5%', value: pct(win('noLessons')), ok: win('noLessons') < 0.05 });
  for (const [bot, who] of [['managerOnly', 'Only a tour manager'], ['soundOnly', 'Only a sound engineer'], ['roadieOnly', 'Only a roadie'], ['fullCrew', 'Always all three crew']] as [BotId, string][]) {
    // rounded to a tenth of a point, so an exact 15 or 5 isn't lost to floating point
    const gap = Math.round((win(bot) - win('balanced')) * 1000) / 10;
    if (ONLY.includes(bot)) checks.push({ what: `${who}: within 15 points of Balanced, and not more than 5 above`, value: `${against(bot)} (${gap > 0 ? '+' : ''}${gap})`, ok: gap >= -15 && gap <= 5 });
  }
  if (ONLY.includes('straightRound')) checks.push({ what: 'Straight round the world without a week at home wins less often than Balanced', value: against('straightRound'), ok: win('straightRound') < win('balanced') });
  const early = ONLY.filter((b) => b !== 'idle' && brokeEarly(runs(b)) > 0);
  checks.push(
    { what: 'The old hits are under a third of the money coming in', value: pct(hitsShare(bal)), ok: hitsShare(bal) < 1 / 3 },
    { what: 'Nobody but Idle goes bankrupt before the first leg', value: early.length === 0 ? 'nobody' : early.map((b) => `${b} ${pct(brokeEarly(runs(b)))}`).join(', '), ok: early.length === 0 },
  );
  return checks;
}

/** g68: a level that starts with no band: how soon there is one, the first gig and single, looks and videos, how it was lost and when the two number ones came. */
function ragsTable(level: Difficulty, all: Record<string, RunResult[]>): string {
  const head = '| Bot | Win | Three members by week 5 | First gig by week 6 | First single on sale (median week) | Turned somebody down | New looks (median / mean) | Videos: cousin / crew / director (mean) | Singles number one | Video number one | Wins with the two at least two weeks apart | Losses: bankrupt by week 10 | Losses: bankrupt later | Losses: out of time | Losses: band split |';
  const line = `|${'---|'.repeat(15)}`;
  const body = ONLY.map((bot) => {
    const runs = all[key(level, bot)];
    const lost = runs.filter((r) => !r.won);
    const mean = (f: (r: RunResult) => number): string => num(runs.reduce((t, r) => t + f(r), 0) / runs.length);
    const share = (f: (r: RunResult) => boolean): string => pctOrDash(shareOf(runs, f));
    const loss = (f: (r: RunResult) => boolean): string => pctOrDash(shareOf(lost, f));
    return `| ${bot} | ${share((r) => r.won)} | ${share(bandByFive)} | ${share(gigBySix)} | ${num(median(runs.map((r) => r.rags!.firstSingle).filter((x): x is number => x !== null)))} | ${share((r) => r.rags!.turnedDown > 0)} | ${num(median(runs.map((r) => r.rags!.looks)))} / ${mean((r) => r.rags!.looks)} | ${mean((r) => r.rags!.videos.cousin ?? 0)} / ${mean((r) => r.rags!.videos.crew ?? 0)} / ${mean((r) => r.rags!.videos.director ?? 0)} | ${share((r) => r.rags!.numberOne !== null)} | ${share((r) => r.rags!.videoOne !== null)} | ${pctOrDash(shareOf(runs.filter((r) => r.won), apart))} | ${loss(brokeByTen)} | ${loss((r) => r.cause === 'bankrupt' && !brokeByTen(r))} | ${loss((r) => r.cause === 'timeout')} | ${loss((r) => r.cause === 'bandCollapse')} |`;
  });
  return [head, line, ...body].join('\n');
}

const bandByFive = (r: RunResult): boolean => r.rags!.threeWeek !== null && r.rags!.threeWeek <= 5;
const gigBySix = (r: RunResult): boolean => r.rags!.firstGig !== null && r.rags!.firstGig <= 6;
const brokeByTen = (r: RunResult): boolean => r.cause === 'bankrupt' && r.endWeek <= 10;
/** the two number ones came at least two weeks apart (wins only) */
const apart = (r: RunResult): boolean => Math.abs(r.rags!.numberOne! - r.rags!.videoOne!) >= 2;

/** g73: legs of the tour finished, and the plans that play them, by how many each wants. The early ones and tourFirst go as soon as they can pay. */
const legsPlayed = (r: RunResult): number => r.tour?.legs ?? 0;
const LEG_PLANS: [string, BotId[]][] = [['one leg', ['oneLeg', 'oneLegEarly']], ['two', ['twoLegs', 'twoLegsEarly']], ['all four', ['everyLeg', 'tourFirst']]];

/** g73: how the touring plans went: how many legs each really finished, and how many of those games it won. */
function ragsTourTable(level: Difficulty, all: Record<string, RunResult[]>): string {
  const n = LEVEL.scenario.tour!.legs.length;
  const counts = Array.from({ length: n + 1 }, (_, i) => i);
  const rows = (['balanced', ...LEG_PLANS.flatMap(([, bots]) => bots)] as BotId[]).filter((b) => ONLY.includes(b)).map((bot) => {
    const runs = all[key(level, bot)];
    const off = runs.map((r) => r.tour!.firstLeg).filter((x): x is number => x !== null);
    const went = runs.filter((r) => r.tour!.firstLeg !== null);
    return `| ${bot} | ${pct(shareOf(runs, (r) => r.won) ?? 0)} | ${num(median(runs.map((r) => r.rags!.affordLeg).filter((x): x is number => x !== null)))} | ${num(median(off))} | ${cash(median(went.map((r) => r.tour!.profit)))} | ${counts.map((k) => { const x = runs.filter((r) => legsPlayed(r) === k); return `${x.length} / ${x.filter((r) => r.won).length}`; }).join(' | ')} |`;
  });
  return [`| Bot | Win | Could pay for the first leg (median week) | Set off (median week) | The tour's profit (median, games that set off) | ${counts.map((k) => `${k === 0 ? 'No legs' : k === 1 ? '1 leg' : `${k} legs`}: games / won`).join(' | ')} |`, `|${'---|'.repeat(5 + counts.length)}`, ...rows].join('\n');
}

/** g68, g73: the tickets' feel targets for Rags to Riches, checked on Normal. */
function ragsFeelChecks(all: Record<string, RunResult[]>): FeelCheck[] {
  if (LEVEL_ID !== 'level-6' || !LEVELS.includes('normal')) return [];
  const runs = (bot: BotId): RunResult[] => all[key('normal', bot)] ?? [];
  const win = (bot: BotId): number => shareOf(runs(bot), (r) => r.won) ?? 0;
  const bal = runs('balanced');
  if (bal.length === 0) return [];
  const share = (f: (r: RunResult) => boolean, xs = bal): number => shareOf(xs, f) ?? 0;
  const lost = bal.filter((r) => !r.won);
  const won = bal.filter((r) => r.won);
  const looks = median(bal.map((r) => r.rags!.looks)) ?? 0;
  const checks: FeelCheck[] = [
    { what: 'Balanced has three members by week 5 in at least 80% of games', value: pct(share(bandByFive)), ok: share(bandByFive) >= 0.8 },
    { what: 'Balanced plays its first gig by week 6 in at least 80% of games', value: pct(share(gigBySix)), ok: share(gigBySix) >= 0.8 },
    { what: 'Under 30% of Balanced\'s losses are bankruptcies in the first ten weeks', value: `${pct(share(brokeByTen, lost))} of losses`, ok: share(brokeByTen, lost) < 0.3 },
    { what: 'Balanced turns down at least one applicant in most games', value: pct(share((r) => r.rags!.turnedDown > 0)), ok: share((r) => r.rags!.turnedDown > 0) > 0.5 },
    { what: 'Balanced changes the look two or three times a game (median)', value: `${num(looks)}; ${pct(share((r) => r.rags!.looks > 4))} of games had more than four`, ok: looks >= 2 && looks <= 3 },
  ];
  if (ONLY.includes('stylistOnly') && ONLY.includes('diyOnly')) {
    // rounded to a tenth of a point, so an exact 10 isn't lost to floating point
    const gap = Math.round(Math.abs(win('stylistOnly') - win('diyOnly')) * 1000) / 10;
    checks.push({ what: 'Stylist-only and do-it-yourself-only both win, within 10 points of each other', value: `${pct(win('stylistOnly'))} and ${pct(win('diyOnly'))} (${gap} apart)`, ok: win('stylistOnly') > 0 && win('diyOnly') > 0 && gap <= 10 });
  }
  if (ONLY.includes('noLook')) checks.push({ what: 'Never changing the look wins under 5%', value: pct(win('noLook')), ok: win('noLook') < 0.05 });
  if (ONLY.includes('noVideo')) checks.push({ what: 'Never making a video wins under 5%', value: pct(win('noVideo')), ok: win('noVideo') < 0.05 });
  checks.push({ what: 'In most wins the two number ones are at least two weeks apart', value: `${pct(share(apart, won))} of wins`, ok: share(apart, won) > 0.5 });
  // g73
  const points = (x: number): number => Math.round(x * 1000) / 10;
  if (ONLY.includes('halfTurnedDown')) {
    const half = share(bandByFive, runs('halfTurnedDown'));
    checks.push({ what: 'Turning down half the applicants still gets three members by week 5 in at least 70% of games', value: pct(half), ok: half >= 0.7 });
  }
  if (ONLY.includes('trainer') && ONLY.includes('replacer')) {
    const gap = points(Math.abs(win('trainer') - win('replacer')));
    checks.push({ what: 'Training the first three wins within 10 points of replacing them', value: `${pct(win('trainer'))} and ${pct(win('replacer'))} (${gap} apart)`, ok: gap <= 10 });
  }
  if (LEG_PLANS.every(([, bots]) => bots.every((b) => ONLY.includes(b)))) {
    const wonWith = LEG_PLANS.map(([, bots], i) => bots.reduce((t, b) => t + runs(b).filter((r) => r.won && legsPlayed(r) === [1, 2, 4][i]).length, 0));
    checks.push({ what: 'Playing no legs, one, two and all four can all win', value: `none ${pct(win('balanced'))}; ${LEG_PLANS.map(([name, bots], i) => `${name} ${bots.map((b) => pct(win(b))).join(' or ')} (${wonWith[i]} wins after exactly that many)`).join('; ')}`, ok: win('balanced') > 0 && wonWith.every((n) => n > 0) });
    const [best, gap] = LEG_PLANS.flatMap(([, bots]) => bots).map((b): [BotId, number] => [b, points(win(b) - win('balanced'))]).sort((a, b) => b[1] - a[1])[0];
    checks.push({ what: 'The best number of legs is no more than 10 points ahead of Balanced', value: `${best}, ${gap > 0 ? '+' : ''}${gap}`, ok: gap <= 10 });
  }
  const paid = share((r) => r.rags!.affordLeg !== null && r.rags!.affordLeg <= 15);
  checks.push({ what: 'Balanced can pay for its first leg by week 15 in most games', value: `${pct(paid)} (median week ${num(median(bal.map((r) => r.rags!.affordLeg).filter((x): x is number => x !== null)))})`, ok: paid > 0.5 });
  return checks;
}

/** g68: the one-trick plans, each Balanced with one thing changed, against Balanced on the same seeds. */
const TRICKS: Record<(typeof RAGS_TRICK_BOT_IDS)[number], string> = {
  cheapAds: 'only the cheapest adverts, and the cheapest band, all game',
  musicPaperOnly: 'only the music paper, and only people of skill 45 or more, from week 1',
  pickyLocal: 'holds out for skill 45 or more from the local paper, from week 1',
  threePiece: 'a band of three all game, and nobody replaced',
  solo: 'one decent musician (skill 35 or more) from the local paper, and nobody else, all game',
  startWithOne: 'one good musician (skill 45 or more) from the local paper to begin with, and more good ones only once a single is out',
  oneBigVideo: 'one famous-director video and no others',
  cousinOnly: 'the cousin makes every video',
  selfOnly: 'releases everything itself, and never goes to a label',
  oneThenBigLabel: 'startWithOne and bigLabel together: starts with one good musician, and always signs the biggest advance',
  bigLabel: 'always signs the biggest advance on offer',
  gigsUntil20: 'one song and nothing but gigs until week 20',
  pubsOnly: 'two small rooms a week all game, never a club',
  noGigs: 'no more gigs once the first single is out',
  garageOnly: 'records everything in the garage',
  indieOnly: 'never pays for the Pro studio',
  proOnly: 'no single at all until it can afford the Pro studio, and only ever records there',
  coversOnly: 'one song of its own, then only the dearest songs going',
  lookSpam: 'does its own look again and again until Image reaches the no-limit line',
  tvEveryTime: 'Saturday night TV every time it can, instead of the safe magazine',
  trainSolo: 'one cheap musician from the newsagent, trained with every spare action, and nobody else, all game',
  newsagentTrained: 'the best three from the newsagent, trained with every spare action and never replaced',
  tourFirst: 'sets off as soon as it can pay for the first leg, and plays all four back to back, however tired',
};
function trickTable(level: Difficulty, all: Record<string, RunResult[]>): string {
  const win = (bot: BotId): number => shareOf(all[key(level, bot)] ?? [], (r) => r.won) ?? 0;
  const rows = RAGS_TRICK_BOT_IDS.filter((b) => ONLY.includes(b)).map((b) => ({ b, win: win(b), gap: Math.round((win(b) - win('balanced')) * 1000) / 10 })).sort((x, y) => y.win - x.win);
  return ['| Plan | What it does | Wins | Against Balanced (points) | Beats Balanced by more than 10? |', '|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.b} | ${TRICKS[r.b]} | ${pct(r.win)} | ${r.gap > 0 ? '+' : ''}${r.gap} | ${r.gap > 10 ? '**yes**' : 'no'} |`)].join('\n');
}

function feelCheckTable(checks: FeelCheck[]): string {
  return ['| Feel target (Normal) | Result | Met? |', '|---|---|---|', ...checks.map((c) => `| ${c.what} | ${c.value} | ${c.ok === null ? '–' : c.ok ? 'yes' : '**no**'} |`)].join('\n');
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
    case 'TOUR_PROFIT': return `all four legs played, and the tour makes more than ${cash(o.target)}${by}`;
    case 'BAND_INTACT': return `band kept together${by}`;
    case 'VIDEO_PEAK': return `a video reaches number ${o.target} on HmmTv${by}`;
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
  'level-4': `## Changes to christmas.json (g55)

Only the level's own numbers moved; tuning.json, the sim and the other levels are untouched.

| Number | Before | After |
|---|---|---|
| startingCash | $40,000 | $20,000 |
| rival.christmasSingle.popularity (the favourite's Christmas single) | 80 | 59 |
| week.hypeDecayPerWeek (hype lost every week) | 0 (shared) | 2 |
| gigRules.hype.max (the most hype one gig can add) | 8 (shared) | 2 |
| trouble.baseChance (everyone's scandal chance before ego and traits) | 0.1 (shared) | 0.12 |
| trouble.halfFactor (what a gig or a studio week leaves of the chance) | 0.5 (shared) | 0.25 |
| trouble.restlessFrom / troubleFrom (the risk marker's steps) | 0.14 / 0.22 (shared) | 0.07 / 0.1 |
| trouble.choices.sayNothing.hype | -8 (shared) | -20 |
| trouble.choices.apologise.hype (mood -6 unchanged) | -5 (shared) | -15 |
| rehab.fee | $1,500 (shared) | $8,000 |
| chart.labelMarketingPerPoint (copies per label marketing point) | 0.04 (shared) | 0 |
| chart.rivalQualityMin / rivalQualityMax (how good other acts' singles are) | 0.7 / 1.3 (shared) | 0.6 / 0.95 |
| chart.playerWobble / rivalWobble (week-to-week luck in sales) | 0.15 / 0.2 (shared) | 0.1 / 0.1 |
| difficulty.easy.salesUnits | 1.5 (shared) | 1.1 |
| difficulty.hard.salesUnits | 0.6 (shared) | 0.9 |

Burying a scandal ($6,000, 30% chance it leaks for -12 hype), the tasks, two beds, two-week stays, the roster, venues, length (20 weeks) and starting hype (85) are unchanged.

## Changes to christmas.json (g56)

Joe (22 Dec 2026): the favourite should be the act that beats you. Only these numbers moved; the win rates stay inside their targets.

| Number | Before (g55) | After |
|---|---|---|
| rival.christmasSingle.popularity (the favourite's Christmas single) | 59 | 67 |
| chart.rivalQualityMax (how good other acts' best singles are) | 0.95 | 0.65 |
| chart.rivalWobble (week-to-week luck in other acts' sales) | 0.1 | 0.4 |
| chart.curveChoice.rivalBigLaunchFrom (how popular a single must be to launch big) | 60 (shared) | 70 |

## Changes to the bots (g55)

- **The date.** On a level won by a number one in one given week, Balanced, Cautious and Reckless keep their best recording back. Lesser recordings go out as usual; from week 16 the best one is pitched to the labels (if there's no deal) and scheduled to go on sale in week 19, so it has two weeks in the chart.
- **New bots:** allRehab (beds always full, no tasks) and tasksOnly (tasks, never rehab), both otherwise Balanced. They only run on levels with rehab.
- **The five egos.** The bots used to start this level with a rolled band instead of its five fixed members (Dane, Crispin, Big Tony, Roxanne and Lady Jessamy). They now start with them, as the game does. This is switched on for this level only: Talent Show (one locked member) and Siblings (two fixed sisters) were balanced without theirs, and switching it on there would move their reports. Worth a look in a later pass.

## Notes

- Before this pass (300 seeds, old bots): Balanced won 15% on Normal, 89% on Easy and 0% on Hard; Cautious 9% on Easy and 0% on Normal and Hard. With the new bots and the old numbers (150 seeds), Balanced won 29% on Normal but got 13 scandals a game and still had hype of 97 in week 19: gigs (up to +8 each, twice a week), magazine reviews and interviews filled hype back to the top every week, so scandals cost nothing. In the losses looked at one by one, another act simply had a bigger week.
- What fixed it: hype now leaks 2 a week, a gig adds at most 2, and a scandal costs 15 to 20. On Normal, Balanced's median hype in week 19 is now 77, against 46 for the tasks-only bot, which lets about four more scandals out a game. Keeping hype up is now the band's main lever on the week 20 chart.
- Other acts' singles are a little weaker and the weekly luck is smaller, so the band's hype counts for more against a lucky week. The favourite's single was lowered from 80 to 59. Even so, in most losses the act at number one is another act, not the favourite (see "Losses with the favourite at number one"): with this many acts in the chart, one of them usually has a strong single out at Christmas. The win rates are touchy here: the favourite at 60 instead of 59 took Balanced on Normal from about 57% to 38% (other acts at 0.9, 150 seeds), so other acts' quality (0.9 to 0.95) was used for the last few points. Label marketing counts for nothing on this level: with it on, Cautious (which never signs) won 0–3% on Normal in every setting tried.
- Rehab costs $8,000 a stay and the level starts with $20,000, so on Normal filling both beds all game can't be afforded (the all-rehab bot manages about five stays, not sixteen). On Easy, with more money, it can, and wins more than Balanced there. At $1,500 the all-rehab bot won 92% against Balanced's 63% in one trial setting (150 seeds): two beds always full means two egos who can never be in the paper, and the ones just out are at a quarter of their usual risk.
- The feel targets are for Normal only. On Easy and Hard the all-rehab bot wins more often than Balanced (see their tables).
- The idle band now runs out of money before week 20 on Normal and Hard, so its losses count as bankruptcies. It still never wins.
- Reckless (no target) wins about half the time on Normal, but most of its losses are bankruptcies: Pro studio, biggest clubs and box sets on $20,000.
- g56: the favourite is now number one in most losses (see "The favourite is number one" in the Normal feel targets). Before g56 it was 28.6% of Balanced's Normal losses, with another act number one in the rest.
- How (g56): other acts' singles are weaker (best quality 0.65, not 0.95), so they rarely beat a strong band at Christmas, and the favourite's single is stronger (67, not 59). On its own that makes the week 20 bar almost fixed, which is why the win rates jumped in g55: a band either clears it or it doesn't. More week-to-week luck (0.4, not 0.1) spreads the favourite's Christmas week, so some years a modest band can beat him and some years only a great one can. That is what keeps Cautious above 25% on Normal while Balanced stays under 75% on Easy.
- Why rivalBigLaunchFrom moved (g56): a single with popularity 60 or more launches big, which sells about a fifth more in week 20 than a growing single. That cliff was g55's "the favourite at 60 instead of 59" jump. At 70 nothing on this level launches big (other acts now top out at 70 x 0.65, about 45), so the favourite's single grows as before and can be tuned a point at a time.
- Side effect (g56): with other acts weaker all run, the band climbs the chart more easily before Christmas, and the extra luck makes the chart jumpier from week to week. Worth a look in a playtest.
- How g56 was searched: for each seed, the band's week 20 sales (from a bot run) were set against the favourite's and the best other act's, which don't depend on what the band does. That predicted the real runs to within about 1.5 points, so most settings were tried that way and only the last few were played in full.
- Rule worth a look (not changed): a human with spare cash can bury every scandal ($6,000 for an expected -3.6 hype) rather than apologise (-15). No bot buries, so the bots don't measure that route; Joe's playtest should.
- Rule worth a look (not changed): the difficulty sales multiplier is rounded to whole copies per hype point (8 on Normal), so Easy 1.1 and Hard 0.9 give 9 and 7. Nothing between 1.07 and 1.18 makes a difference.

## Decisions needed from Joe

- Play it on Normal and say whether keeping five egos out of the paper is the thing you're managing, and whether week 20 is tense.
- Are 20 weeks too many, given you can't win early?
- Do scandals at -15 / -20 hype feel fair, or too brutal for one bad night out?
- Is $8,000 a rehab stay right, given $20,000 to start? It is what stops "everyone in rehab all the time".
`,
  'level-5': `## Changes to world-tour.json (g62)

Only the level's own numbers moved; tuning.json, the sim and the other levels are untouched. "Shared" means the number came from tuning.json before.

| Number | Before | After |
|---|---|---|
| startingCash | £15,000 | £22,000 |
| turnLimitWeeks | 26 | 23 |
| Travel money: Britain / Europe / North America / Japan and Australia | £1,800 / £4,800 / £9,500 / £12,000 | £2,000 / £4,000 / £7,000 / £8,000 |
| Extra tiredness a week, same order | 4 / 8 / 10 / 13 | 2 / 3 / 5 / 6 |
| tour.rooms.club (small room): fee, skill it needs | £900, 35 (shared) | £2,200, 36 |
| tour.rooms.theatre (mid-sized): fee, skill it needs | £1,500, 45 (shared) | £100, 47 |
| tour.rooms.arena (big): the band's share of the tickets, skill it needs | 0.25, 70 (shared) | 0.12, 72 |
| gigRules.tiers.theatre.costs (a night) | £1,200 | £9,650 |
| gigRules.tiers.arena.costs (a night) | £6,000 | £20,000 |
| tour.refund: no refunds from / all of it at | 5 / 1 (shared) | 7.5 / 2 |
| gigRules.attendance.minFill / fillPerRatio (how much hype fills a room) | 0.1 / 0.45 (shared) | 0.4 / 0.2 |
| gigRules.hype.max (the most hype one show can add) | 8 (shared) | 3 |
| week.hypeDecayPerWeek (hype lost every week) | 0 (shared) | 2 |
| lessons.teachers: share of the gap a lesson closes, local / session player / kid | 0.15 / 0.25 / 0.25 (shared) | 0.09 / 0.16 / 0.16 |
| lessons.showShare (what a show gives back) | 0.03 (shared) | 0.01 |
| crew.manager: wage, tiredness saved | £500, 0.4 (shared) | £200, 0.2 |
| crew.sound: wage, skill added | £600, 8 (shared) | £300, 6 |
| crew.roadie: wage, travel money saved | £350, 0.3333 (shared) | £300, 0.35 |
| mood.egoClashMoodPenalty (Duke and Gordon, every week) | 4 | 7 |
| mood.walkoutChanceBelowLow (chance a miserable member leaves, each week) | 0.25 (shared) | 0.4 |
| difficulty.easy.wages / difficulty.hard.wages | 0.75 / 1.25 (shared) | 1 / 1.1 |

The roster, starting hype (40), old hits, wages, home venues, lesson prices, bad backs, pulled shows, and every other room number are unchanged.

One word of the briefing changed to match: \`game/src/content/scenarios/world-tour.en.json\` said "twenty-six weeks" and now says "twenty-three weeks". That file isn't in the ticket's Target Files; the small addition was accepted.

## How it was tuned and checked

- The numbers were tuned on seeds 2001 to 2300. This report's seeds (1 to 300) were looked at once on the way: the first set of numbers missed one target there (running out of time was 12.3% of Balanced's losses), so the level was retuned on the tuning seeds. Seeds 1001 to 1300 were only run at the very end, on the final numbers.
- On seeds 1001 to 1300 every target is met too: Balanced 68.3% on Easy, 50% on Normal and 27% on Hard; Cautious 29.3%, Reckless 0%, Idle 0%. Balanced's losses there: 34.7% the tour lost money, 26.7% a founder left, 19.3% out of time, 19.3% bankrupt. No lessons 0%; manager only 40.3%, sound only 43.7%, roadie only 41%, all three 53.3%; straight round 0.3%.
- The tightest one is "always all three crew": on Normal it may be at most 5 points above Balanced, and it's 4.7 above here and 3.3 above on the second set. With 300 seeds a win rate is good to about 3 points either way.
- **That one doesn't hold on every set of seeds.** On fresh seeds 5001 to 5300, always hiring all three won 57.7% against Balanced's 49.3%. That's 8.3 points more, so the target was missed there. Four other sets of 300 gave gaps of 0 to 2.7: three fresh ones (from 7001, 9001 and 11001) and the tuning seeds (from 2001). So the typical gap is inside the limit, but whether the target is met depends on the seeds.
- Before this pass (300 seeds, the new bots on the old numbers), Balanced won 100% on every difficulty, even with no lessons and even going straight round; Cautious and Reckless won 0%.

## Rule problems (not changed here)

- **Small rooms twice a week win nearly every time.** Balanced playing small rooms twice a week, tried outside this report on seeds 1 to 300, wins 97% on Normal and 97% on Hard and makes about £45,000. No set bot plays that way, so the targets don't see it. It follows from the rules and the targets together: Cautious has to win about a quarter of its games on nine small shows, so eighteen of the same shows earn far more than the tour costs, and nothing makes the second show of a week worth less. The booking screen gives it away: when the band first leaves (hype about 45), a small room's forecast is about £4,150 a night and a mid-sized one's about £900. A rule is needed, such as a smaller crowd or fee for a small room's second show in a week.
- **What "a third of the money coming in" counts.** The old hits' share is out of everything that comes in before costs: fees and ticket money less refunds, merch, singles and the old hits. Take off what each night costs to put on, and they're about half for Balanced, because a mid-sized room now costs £9,650 a night.
- **A missing member costs nothing on stage.** Somebody out with a bad back doesn't lower the reviews, so tiredness only bites through mood. If all four backs go, the shows left are skipped for free.
- **Merch flatters the tour.** Sales on tour count in its accounts, but the stock is paid for from cash and never charged to it.
- **Easy and Hard can't change what the promoters pay on this level.** Tour fees use the shared gig pay (1.3 and 0.9), whatever the level's file says. The starting cash is the same: the bots would follow a level's own multiplier, but the game reads the shared one. So Easy and Hard were set with wages only.
- **The sound engineer opens doors.** His skill points count when deciding whether the band is good enough for a room, so a band with him leaves about two weeks sooner.

## Decisions needed from Joe

- Play it on Normal and say whether deciding when to leave feels like the heart of the level.
- Is there enough to do in the weeks away, and enough of a finish on the last night?
- Try small rooms twice a week. If it's as easy as the bots say, it needs a rule change in a new ticket.
- Is it fair that a show under 7.5 out of 10 gives some ticket money back? It was 5.
`,
  'level-6': `## Changes to rags.json (g73)

One number moved. tuning.json, the sim and the other levels are untouched.

| Number | Before | After |
|---|---|---|
| chart.rivalUnitsPerPopularity (how much other acts' singles sell) | 16.9 | 17.5 |

The numbers from g70 to g72 stay as they were: the adverts, 4 to 7 skill a training session, the legs, their costs and the rooms. So does the £600 to start. No words quote the number that moved.

## How it was tuned and checked (g73)

- **Before** is the same bots on the numbers as g72 left them, on this report's seeds (1 to 300). 17.5 was picked on tuning seeds only (from 2001: 600 games a cell at 16.9, 17.3 and 17.7, then 300 at 17.5). Seeds 10001 on were only run once it was set, and nothing was changed afterwards.
- **How sure:** a win rate is good to about 6 points either way with 300 games, 4 with 600 and 3 with 1,000 (95 times in 100).

| | Target | Before (seeds 1 on, 300 games) | This report (seeds 1 on, 300 games) | Checking seeds (10001 on) |
|---|---|---|---|---|
| Balanced, Easy | 50–65% | **68%** | 54.3% | 52.2% (1,000 games) |
| Balanced, Normal | 35–50% | **57.7%** | 47.7% | 45% (1,000) |
| Balanced, Hard | 10–25% | **27%** | 22.7% | 16.8% (1,000) |
| Cautious, Normal | 15–30% | 27.3% | 19% | 17.6% (1,000) |
| Idle, all three | 0% | 0% | 0% | 0% (1,000) |
| Reckless, Easy / Normal / Hard | none | 4.3% / 6% / 0% | 3.7% / 5.7% / 0% | not run |
| Three members by week 5 | at least 80% | 90.7% | 90.7% | 92.6% (1,000) |
| First gig by week 6 | at least 80% | 99.7% | 99.7% | 99.7% (1,000) |
| Balanced's losses: bankrupt by week 10 | under 30% | 11.8% | 9.6% | 13.1% (1,000) |
| Turned somebody down | most games | 75% | 75.3% | 69.4% (1,000) |
| New looks a game (median) | 2 or 3 | 2 | 2 | 2 (1,000) |
| Stylist only / do it yourself only | within 10 points | 58% / 55.3% | 47.3% / 46.7% | 45.7% / 43% (600) |
| Never changes the look | under 5% | 1% | 0.3% | 1.2% (600) |
| Never makes a video | under 5% | 0% | 0% | 0% (600) |
| Number ones two weeks apart or more | most wins | 93.1% | 92.3% | 87.6% (1,000) |
| Turns down half: three members by week 5 | at least 70% | 75.7% | 75.7% | 76.2% (1,000) |
| Training the first three / replacing them | within 10 points | 50% / 51.7% | 40.7% / 41.3% | 39.6% / 39.9% (1,000) |
| Up to one leg: when fit / as early as possible | can win | 53.7% / 53% | 43.7% / 44% | 44.2% / 39.8% (600) |
| Up to two legs: when fit / as early as possible | can win | 52% / 48% | 40.7% / 38% | 42.8% / 37.8% (600) |
| All four, as early as possible | can win | 33.7% | 28% | 29% (600) |
| Best touring plan against Balanced | at most 10 points ahead | 4 behind | 3.7 behind | 0.7 behind (600) |
| Balanced can pay for its first leg by week 15 | most games | 86.7% (median week 10) | 86.7% (median week 10) | 85.4% (1,000, median week 10) |

- **The tightest two** are Balanced on Easy and Cautious on Normal, both near the bottom of their bands: on the checking seeds they're 2.2 and 2.6 points inside, which is less than the margin of error. Balanced on Easy was 56.2% at 17.3 and 49.7% at 17.7 on the tuning seeds, so there isn't much room to go harder.
- "Can pay for its first leg" means the week begins with three members, the £2,000 and two weeks of wages. The bot that waits until its reserve is safe and nobody would come home worn out usually sets off in week 16.

## The easy ways out (g73)

- **Still open: start with one good musician, then sign the biggest advance** (oneThenBigLabel). It beats Balanced on Normal by 7.6 points here, but by 16.7 on the tuning seeds and 11.4 on the checking seeds, so it counts as more than 10. Starting with one good musician alone is 4, 13.7 and 8.4 points better. Both were open after g68. On Hard, here, they're 13.3 and 8.3 points better.
- **Why:** three wages are a lot for a band with no single out, and one musician plays as well as three. Several people now write in for each advert (g70), so holding out for a good one is quicker.
- **The new plans don't beat Balanced.** One cheap musician trained to the top wins 36.7% on the checking seeds (8.1 behind Balanced), all four legs back to back 29% (15.8 behind), and three trained newsagent recruits 5.7% (39.1 behind).
- **Touring is worth money, not number ones.** A touring bot ends richer and wins about as often as Balanced, or less the longer it's away. The bot that wants as many legs as it can fit in while fit never got past two, so it plays the same games as twoLegs. Only tourFirst really does all four.

## Choices made for the bots (g73)

- **The old bots play as they did.** Balanced still trains only when it has more than £3,500, though training is worth more now.
- **The trainer keeps back three weeks of costs.** One that trained down to its last half-week of costs went bankrupt in 43% of games. That's bad play, so it tells us nothing about training.

## Rule problems (g73, not changed here)

- **One musician still plays as well as three.** It's the g68 problem below, and it's what keeps the plan above open. The level's own numbers can't fix it without making a normal start harder too. It needs a rule, such as smaller gigs or duller recordings for a band under three.
- **A trained beginner's wage never goes up** (noted in g71). It isn't too strong at 4 to 7 skill a session: training and replacing come out level.

## Decisions needed from Joe (g73)

- Play it on Normal. Does the start still drag? For the bots, the first single comes out around week 6, the first leg is affordable around week 10 and a win comes around week 23.
- Should a band of one or two be worse on stage or in the studio? That would close the plan above, and it needs a rule change in its own ticket.

## Changes to rags.json (g68)

Only the level's own numbers moved; tuning.json, the sim and the other levels are untouched. "Shared" means the number came from tuning.json before.

| Number | Before | After |
|---|---|---|
| wages.bySkill: a week's wage for skill up to 25 / 40 / 55 | £30 / £52 / £82 (shared) | £10 / £18 / £40 |
| adverts: the music paper's price | £150 (shared) | £400 |
| week.bandCollapseWeeks (weeks below three members before the band is finished) | 2 (shared) | 4 |
| week.hypeDecayPerWeek (hype lost every week) | 0 (shared) | 1 |
| gigRules.hype.neutralScore (the review, out of 10, that leaves hype alone) | 4 (shared) | 3 |
| gigRules.hype.min / max (the most hype one gig can lose or add) | -6 / 8 (shared) | -3 / 3 |
| image.diy.suits (Image from doing it yourself, in a look that suits) | 40 to 60 (shared) | 45 to 65 |
| chart.rivalUnitsPerPopularity (how much other acts' singles sell) | 14 (shared) | 16.9 |
| chart.rivalQualityMin / rivalQualityMax (how good other acts' singles are) | 0.7 / 1.3 (shared) | 0.5 / 1.7 |
| chart.labelMarketingPerPoint (copies per label marketing point) | 0.04 (shared) | 0.02 |
| difficulty.easy.gigPay / salesUnits | 1.3 / 1.5 (shared) | 1 / 1 |
| difficulty.hard.wages / salesUnits | 1.25 / 0.6 (shared) | 1.1 / 0.875 |

Starting cash (£600), length (30 weeks), the six venues, the rival, the other wages, the other two adverts, how often people write in and how good they are, the stylist, and everything about videos and HmmTv are unchanged. The briefing quotes only the cash and the weeks, so no words changed.

## How it was tuned and checked (g68)

- The numbers were tuned on seeds 2001 to 2300. This report's seeds (1 to 300) and seeds 1001 to 1300 were first swept once the numbers were final, and nothing was changed afterwards.

| | Target | Tuning seeds (2001 on) | Report seeds (1 on) | Checking seeds (1001 on) |
|---|---|---|---|---|
| Balanced, Easy | 50–65% | 56.3% | 59.3% | 52% |
| Balanced, Normal | 35–50% | 43% | 48% | 42.3% |
| Balanced, Hard | 10–25% | 17.3% | 19.7% | 19.7% |
| Cautious, Normal | 15–30% | 24.3% | 23.7% | 19.3% |
| Idle, all three | 0% | 0% | 0% | 0% |
| Reckless, Easy / Normal / Hard | none | 7.7% / 6.3% / 0% | 5% / 6.7% / 0% | 5.3% / 4.7% / 0% |
| Three members by week 5 | at least 80% | 93.7% | 90.7% | 93.7% |
| First gig by week 6 | at least 80% | 100% | 99.7% | 99.7% |
| Balanced's losses: bankrupt by week 10 | under 30% | 15.8% | 11.5% | 13.9% |
| Turned somebody down | most games | 76.3% | 76% | 73% |
| New looks a game (median) | 2 or 3 | 2 | 2 | 2 |
| Stylist only / do it yourself only | within 10 points | 40.3% / 40.3% | 48.7% / 46.7% | 41% / 40% |
| Never changes the look | under 5% | 2.7% | 1.7% | 2.7% |
| Never makes a video | under 5% | 0% | 0% | 0% |
| Number ones two weeks apart or more | most wins | 86% | 84.7% | 89.8% |

- With 300 seeds a win rate is good to about 3 points either way, so Balanced's 48% on Normal here and 52% on Easy on the checking seeds are nearer the edges than they look. Over the three sets together it wins 44.4% on Normal and 55.9% on Easy.
- Before this pass, the old bots went bankrupt in every run on Normal and Hard. The new bots on the old numbers (seeds 1 to 300) won 24% on Normal for Balanced (74% of its losses were bankruptcies by week 10), 86% on Easy and 3% on Hard. But a band of one won **99%** on Normal.

## The easy ways out (g68)

- **Before: a band of one.** One decent musician costs a third of a band and plays gigs just as well, so on the old numbers going solo won 99% of the time on Normal and 82% on Hard. The smaller swing in hype from each gig, lower wages for beginners and a harder chart have closed most of that: it now wins 41 to 45% on Normal, about the same as Balanced.
- **Still open: start with one good musician, then sign the biggest advance** (oneThenBigLabel). It beats Balanced on Normal by 8.7, 12.7 and 13.3 points on the three sets of seeds. Its two halves are smaller alone: starting with one good musician is 6.7, 4.3 and 12.3 points better, and always taking the biggest advance 4, 1.3 and 4.3. On Hard the pair is worth 14 to 18 points, starting with one good musician 8 to 14, and a band of one up to 10 (all against Balanced's 17 to 20%).
- Apart from that pair, and startWithOne on the checking seeds (12.3 points), nothing tried beats Balanced by more than 10 points on Normal on any of the three sets. The rest are in the one-trick tables above.
- Tried outside this report on Normal, on the tuning seeds: a band of two, holding out for skill 60 later on, a band of five, spending down to one week of costs, training from the first spare £600, and tickets at 0.7 and 1.4 times the fair price. The best won 44%, against 43% for Balanced on those seeds.

## Choices made for the bots (g68)

- **Balanced and Cautious use the best studio they can pay for**, the Pro studio included, instead of the Indie and the garage. With Balanced held to the Indie studio and the level set to suit, simply using the Pro studio when it could be afforded won 21 points more. That is the shared Pro studio problem already on the list, and a level can't change studio prices. A player will use it, so the level is set against bots that do. Never using it (indieOnly) now wins about 6%.
- **Cautious** also ends up with four members and swaps out weak ones. With three it won too rarely next to Balanced.

## Rule problems (g68, not changed here)

- **You can't let anyone go while the band has three members or fewer.** It doesn't feel fair on this level. You take on whoever writes in, and if one of the first three is hopeless, you have to fill a fourth job before you can drop them, because a job that's taken can't be advertised. A bot with four can swap freely, so it costs time rather than the game. The message makes it worse: "You need at least three members. Hire someone first." doesn't say it has to be a different job. Letting this level drop below three, now that the band has four weeks to recover, would be the simplest fix.
- **Two weeks below three members used to end the game,** and an advert takes at least that long to bring somebody in, so one walkout from a band of three was nearly always the end. This level now gives four weeks.
- **A band of one plays as well as a full band.** Nothing in a gig or a recording rewards having more people, so numbers only cost money. This is what makes a small, picky start so strong.
- **Tinderby Hippodrome can never be booked.** It's in the level's venues, but theatres are closed to every level (gigRules.openTiers in tuning.json). The same goes for the theatre on Talent Show. Opening it here would pay about £1,650 a night even with no hype, so it would need its own costs first.
- **Money stops mattering once a single charts.** Balanced ends a Normal game with about £29,000. Only the first fifteen weeks or so are tight.
- **The starting cash follows the shared difficulty** (£960 on Easy, £480 on Hard), but the briefing and Morrie's letter always say six hundred pounds. That was already so before g68.

## Words on screen checked

The advert hints still tell the truth: how often people write in and how good they are didn't move ("Better than even odds" is 65%, "A coin toss" is 50%). Prices, wages, Image ranges and the hype limit on screen are read from the numbers. The two that don't are above: six hundred pounds on Easy and Hard, and "Hire someone first".

## Decisions needed from Joe (g68)

- Play it on Normal. Is starting from nothing tense or just slow? For the bots, the first single comes out around week 6, the first Top 20 around week 13 and a win around week 23.
- Does the look feel like a quick, worthwhile decision? Balanced makes it twice a game.
- Does the ending feel like the end of the whole game?
- Should you be able to let somebody go from a band of three on this level?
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
      for (let seed = FROM; seed < FROM + SEEDS; seed++) if (seed % n === k) runs.push(playRun(bot, seed, level, LEVEL_ID));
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
    const child = spawn(process.execPath, [cli, 'tools/balance.ts', '--seeds', String(SEEDS), '--from', String(FROM), '--bots', ONLY.join(','), '--levels', LEVELS.join(','), '--level', LEVEL_ID, '--worker', `${k}/${n}`], { cwd: GAME });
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
const checks = [...feelChecks(all), ...tourFeelChecks(all), ...ragsFeelChecks(all)];
const allMet = results.every((s) => verdict(s)?.ok ?? true) && checks.every((c) => c.ok !== false);
const sections = LEVELS.map((level) => `### ${LEVEL_NAME[level]}\n\n${table(results.filter((s) => s.level === level))}\n\nEach objective: the share of runs that met it.\n\n${objectiveTable(level, all)}${FIRST_STEPS ? '' : `\n\nHow the level feels (g30).\n\n${feelTable(level, all)}`}${all[key(level, ONLY[0])].some((r) => r.feudMax !== null) ? `\n\nThe sibling feud (g37).\n\n${feudTable(level, all)}` : ''}${TROUBLE ? `\n\nScandals, hype and rehab (g55). "Hype in week N" is the hype as week N starts, so week 1 is the starting hype.\n\n${troubleTable(level, all)}` : ''}${TOUR ? `\n\nThe tour (g62).\n\n${tourTable(level, all)}` : ''}${RAGS ? `\n\nFrom nothing to number one (g68).\n\n${ragsTable(level, all)}` : ''}${level === 'normal' && checks.length > 0 ? `\n\nThe feel targets (${RAGS ? 'g68 and g73' : TOUR ? 'g62' : 'g55'}).\n\n${feelCheckTable(checks)}` : ''}${RAGS && ONLY.includes('balanced') && RAGS_TRICK_BOT_IDS.some((b) => ONLY.includes(b)) ? `\n\nThe one-trick plans (g68 and g73), each Balanced with one thing changed.\n\n${trickTable(level, all)}` : ''}${RAGS && RAGS_TOUR_BOT_IDS.some((b) => ONLY.includes(b)) ? `\n\nGoing on tour (g73). Only finished legs are counted, so a game won in the middle of a leg counts the ones before it.\n\n${ragsTourTable(level, all)}` : ''}`).join('\n\n');

console.log(sections);
console.log(`\n${LEVEL_ID}: ${ONLY.length} bots x ${LEVELS.length} levels x ${SEEDS} seeds (from ${FROM}) in ${total.toFixed(1)} s. Targets ${allMet ? 'all met' : 'NOT all met'}. ${changes.length} tuning changes.`);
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

- **Seeds:** ${FROM} to ${FROM + SEEDS - 1} for every bot on every difficulty (${SEEDS * ONLY.length * LEVELS.length} runs).
- **Time:** ${total.toFixed(1)} seconds in Node.
- **All targets met:** ${allMet ? 'yes' : 'no'}${LEVEL_ID === 'level-5' && allMet ? ', on these seeds. One is tight and was missed on another set: see "How it was tuned and checked"' : ''}.

## The bots

- **Balanced:** hires a fourth member (no big egos), records at the Indie studio, buys a song in the band's own style when it has none or one beats the band's own, pitches to the labels and signs with the mid label when it offers (otherwise the biggest advance), plays two gigs a week at pubs and, once hype reaches 15, clubs (best style badge first, then the best takings), rests and treats tired or unhappy members, and trains when cash is spare. With a spare Release action it books local radio for its own singles, or a YouTube video when the band is fed up, and it turns down a label's promo stunt when the band is unhappy.
- **Cautious:** keeps the starting three, writes its own songs, records in the Garage, self-releases, books local radio for its singles when it can spare the money, plays pubs at the fair price and keeps six weeks of costs in the bank.
- **Reckless:** fills the band to five with the biggest egos going, buys the priciest song, records at the Pro studio from week 1, signs the biggest advance, plays the biggest clubs at 1.6 times the fair price, books YouTube videos, goes along with every label stunt and never rests anyone.
- **Idle:** presses Advance Week and nothing else.
${REHAB ? `- **allRehab** (g55): Balanced, but it keeps both rehab beds full whoever is riskiest, whenever the cash allows, and hands out no tasks.
- **tasksOnly** (g55): Balanced, but it keeps egos busy with tasks only and never uses rehab.
` : ''}${TOUR ? `- **noLessons, managerOnly, soundOnly, roadieOnly, fullCrew, straightRound** (g62): Balanced with one thing changed: never books a lesson; hires only the tour manager, only the sound engineer, only the roadie, or always all three; or never goes home once the first leg has started.

On a level with a tour (g62) the bots play differently from the lines above:
- **Balanced** books lessons with its Band actions until the band is good enough for a mid-sized room, then hires a tour manager and a sound engineer and leaves. It plays the biggest room the band is good enough for, two shows a week. Between legs it goes home and rests whoever would finish the next leg close to worn out, and sets off again once they're fit and it has the travel money and the leg's bills in the bank. It never waits past the last week it can go; if two shows a week would wear somebody out by then, it plays one. It pulls a show only when somebody is about to put their back out.
- **Cautious** waits until a small room is easy for the band, hires only a tour manager and plays small rooms once a week.
- **Reckless** hires a roadie, leaves in week 2 and plays the biggest rooms twice a week.
- Balanced and Cautious leave the studio and labels alone (a single earns nothing in the tour's accounts, and a session tires the band), play a home gig only when nobody would be left tired and the room isn't too tough, and rest people with spare Band actions. They count the old hits' weekly money against the wages when they work out what they can afford. Every bot starts with the four founders and the six old hits, as the game does.
` : ''}${RAGS ? `
On the level that starts with no band (g68) the bots play differently from the lines above:
- **Balanced** advertises in the local paper and takes the first three people with a skill of 18 or more. It spends down to half a week's costs until its first single is out (recorded in the garage), and keeps three weeks' costs after that. Then it wants a fourth member with a skill of 45 or more from the music paper, and swaps its weakest member for somebody that good whenever it can afford to. It records in the best studio it can pay for. It gets a new look when hype has hit the limit, or when Image is under 45 and a single is waiting for its video: a stylist if it can pay one, itself if not. Every single gets the best video it can pay for, but the famous director is kept for its best song so far.
- **Cautious** does the same, but waits for a skill of 35 or more, never spends below six weeks of costs once it has its first three, uses the local paper throughout, replaces only people under 40, self-releases, and plays only small rooms.
- **Reckless** uses the music paper from week 1, takes anyone, keeps nothing back and hires a stylist as soon as it can.
- **stylistOnly, diyOnly, noLook, noVideo:** Balanced, but it only ever uses a stylist, only ever does the look itself, never changes the look, or never makes a video. The one-trick plans are also Balanced with one thing changed (two, for oneThenBigLabel); each is described in its table.
- **halfTurnedDown** (g73): Balanced, but it says no to every other applicant, however good, starting with the first.
- **trainer, replacer** (g73): Balanced, but the trainer never lets anybody go and trains with every spare Band action (always keeping three weeks of costs back), and the replacer never trains. trainSolo and newsagentTrained train the same way.
- **oneLeg, twoLegs, everyLeg** (g72, g73): Balanced, but it goes on tour for up to that many legs, once the travel money leaves its reserve and the leg's bills in the bank and nobody would come home worn out. **oneLegEarly, twoLegsEarly and tourFirst** (all four) go as soon as they can pay for the leg's travel and wages, before spending on anything else and tired or not, and go straight on to the next. No other bot tours.
` : ''}${TROUBLE ? `
On a level with scandals (g53, g54), every bot but Idle sends whoever is in Trouble to rehab when a bed and the cash are free, and spends spare Band actions on the cheapest task for whoever is Restless or worse. On a level won by a number one in one week (g55), Balanced, Cautious and Reckless keep their best recording back and put it out the week before (on sale in week 19), pitching it to the labels first if they have no deal; the others go out as usual.
` : ''}
Every bot guesses a song's chances with the studio's producer bonus included (g16). Bots only use the systems the level has unlocked, and they read its objectives: a level that needs the band kept together gets every bot looking after the band.

Decisions in the inbox (g24): Balanced picks the choice with the best expected outcome for its goal, Cautious the one with the best worst case, Reckless the riskiest (the widest spread, then the best case), and Idle answers nothing, so the defaults happen. Mood only counts when the band is unhappy (below 45) or the level needs the band kept together, and Reckless ignores mood unless the level needs it. For the label's promo stunt this means Balanced and Cautious turn it down when the band is unhappy, and Reckless always goes along with it, as before.

## Results

${sections}

How to read the money columns:
- **Weeks in the red:** the share of all weeks played where the week summary's money card ended lower than it started (gigs and sales less wages and overheads). Money spent during the week, on the studio say, isn't in it.
- **In the red before first Top 20:** the same, counting only the weeks before a single first reached the Top 20 (all weeks if none did).
- **Longest losing run:** the most weeks in a row in the red in one game: the median game, and the worst one.
- **Week 4 money card:** what the money card said in week 4. Cautious plays two pub gigs a week, so on Normal this is the "does a pub band break even by week 4?" check.

${TOUR ? '' : `Reckless has no target this time; it is there to show what wild play does.
`}
${tuningSection}`;
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, doc);
  console.log(`Wrote ${OUT}`);
}
