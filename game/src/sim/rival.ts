// rival.ts -- g35: the rival band (SPEC-gameplay.md section 4.6, "rivals").
//
// A level names one of the chart's rival acts as the player's rival band. The act is in the chart like any other
// (chart.ts gives it a little extra hype at the start and has it lean towards releasing in the same week as the band).
// This file adds the three things that make it feel like it is watching you:
//   - the head-to-head: any week both acts have a single in the chart, the higher one wins the week. A win gives a
//     little hype and mood; a run of lost weeks hurts mood. A week that both put out a new single is a clash;
//   - stunts: now and then (seeded) the rival does something, and it arrives in the inbox as one of six decisions;
//   - rivalry: points that go up with clashes and public spats and set four states. The higher it is, the bigger the
//     hype swings, both ways.
// If a sibling leaves for good (g34) their new band takes over as the rival: it has their name, and the rivalry is at
// least "leaverRivalry" from then on.
//
// A level switches it on with "rival" in its scenario file; the numbers are tuning.json "rival". Every level without
// it is untouched. Every draw comes from streamFor. Pure, like the rest of sim/.

import tuningJson from '../content/tuning.json';
import { scenarioById, scenarioTextById } from '../content/scenarios';
import type { ChartEntry, Decision, GameState, RivalState } from '../state/types';
import { intIn, streamFor } from '../state/rng';
import type { WeekEvent } from './events';
import { addDecision, createDecision } from './decisions';
import { BAND_RULES } from './band';

export interface RivalRules {
  from: number;
  everyWeeks: number;
  chance: number;
  chancePerState: number;
  /** the four states, lowest first */
  states: { id: string; from: number }[];
  maxRivalry: number;
  swingPerState: number;
  stunt: { buzz: number; bigBuzz: number; dent: number };
  win: { hype: number; mood: number };
  lose: { hype: number };
  lossRun: { weeks: number; mood: number };
  clashRivalry: number;
  leaverRivalry: number;
}

export interface RivalSetup {
  rules: RivalRules;
  actId: string;
  keys: { name: string; blurb: string; singer: string; single: string };
  /** the key of the new band a leaving sibling starts (g34), if the level has a feud */
  leftBandKey?: string;
  leftSinger?: boolean;
}

/** The six stunts, in tuning.json order. */
export const STUNT_KINDS: readonly string[] = ['rivalStunt1', 'rivalStunt2', 'rivalStunt3', 'rivalStunt4', 'rivalStunt5', 'rivalStunt6'];

export const isRivalStunt = (d: Pick<Decision, 'kind'>): boolean => d.kind.startsWith('rivalStunt');

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

const lookup = (root: unknown, key: string): string | undefined => {
  let cur = root;
  for (const part of key.split('.')) cur = (cur as Record<string, unknown> | undefined)?.[part];
  return typeof cur === 'string' ? cur : undefined;
};

/** The rival band for a level, or null when the level hasn't named one. */
export function rivalSetupFor(scenarioId: string): RivalSetup | null {
  const scenario = scenarioById(scenarioId);
  if (!scenario?.rival) return null;
  const rules = (tuningJson as unknown as { rival: RivalRules }).rival;
  const { actId, nameKey, blurbKey, singerKey, singleKey } = scenario.rival;
  return { rules, actId, keys: { name: nameKey, blurb: blurbKey, singer: singerKey, single: singleKey }, leftBandKey: scenario.feud?.newBandKey };
}

/** A word of the level's own text (its rival's name, blurb, singer and single). */
export function levelWord(scenarioId: string, key: string): string {
  return lookup(scenarioTextById(scenarioId), key) ?? key;
}

/** The rivalry as it stands: the saved one, or a fresh one. After a sibling has left it is at least leaverRivalry. */
export function rivalOf(s: Pick<GameState, 'scenarioId' | 'rival' | 'feud'>, setup: RivalSetup | null = rivalSetupFor(s.scenarioId)): RivalState | null {
  if (!setup) return null;
  const base: RivalState = s.rival ?? { actId: setup.actId, level: 0, wins: 0, losses: 0, run: 0 };
  return s.feud?.left && base.level < setup.rules.leaverRivalry ? { ...base, level: setup.rules.leaverRivalry } : base;
}

/** Which state (0 to 3) a rivalry level is in. */
export function rivalryIndex(level: number, rules: RivalRules): number {
  let i = 0;
  rules.states.forEach((st, n) => { if (level >= st.from) i = n; });
  return i;
}

/** How much bigger the buzz swings are: 1 at "nodding terms", swingPerState more at each state above. */
export const swingFor = (level: number, rules: RivalRules): number => 1 + rules.swingPerState * rivalryIndex(level, rules);

/** The rival's name, singer, blurb and single as the screens show them: a sibling who has left makes it their new band. */
export function rivalWords(s: Pick<GameState, 'scenarioId' | 'feud'>, setup: RivalSetup): { name: string; singer: string; blurb: string; single: string; fromFeud: boolean } {
  const left = s.feud?.left;
  const w = (k: string): string => levelWord(s.scenarioId, k);
  if (left && setup.leftBandKey) return { name: w(setup.leftBandKey), singer: left.name, blurb: w(setup.keys.blurb), single: w(setup.keys.single), fromFeud: true };
  return { name: w(setup.keys.name), singer: w(setup.keys.singer), blurb: w(setup.keys.blurb), single: w(setup.keys.single), fromFeud: false };
}

// ---- The head-to-head (step 5, after the chart) ----

const isAct = (e: ChartEntry, actId: string): boolean => e.releaseId.startsWith(`${actId}-w`);

/** The best (lowest) chart place the rival act has, or null. */
export function rivalEntry(chart: readonly ChartEntry[], actId: string): ChartEntry | null {
  return chart.filter((e) => isAct(e, actId)).sort((a, b) => a.position - b.position)[0] ?? null;
}

/** The best chart place any of the band's singles has, or null. */
export function bandEntry(chart: readonly ChartEntry[], releaseIds: readonly string[]): ChartEntry | null {
  return chart.filter((e) => releaseIds.includes(e.releaseId)).sort((a, b) => a.position - b.position)[0] ?? null;
}

export interface BattleResult { state: GameState; events: WeekEvent[] }

const clampHype = (h: number): number => clamp(h, 0, 100);

/**
 * Compares the two acts' best singles in this week's chart and updates the head-to-head. Only a week in which both
 * have a single in the chart is a battle; any other week the run of lost weeks starts again. A week both put out a new
 * single is also a clash, and raises the rivalry. Returns the state as given on a level without a rival.
 */
export function rivalBattle(s: GameState, chart: readonly ChartEntry[]): BattleResult {
  const setup = rivalSetupFor(s.scenarioId);
  const cur = rivalOf(s, setup);
  if (!setup || !cur) return { state: s, events: [] };
  const { rules } = setup;
  const mine = bandEntry(chart, s.releases.map((r) => r.id));
  const theirs = rivalEntry(chart, setup.actId);
  const events: WeekEvent[] = [];
  let next: RivalState = { ...cur };
  let state = s;
  const name = rivalWords(s, setup).name;

  if (!mine || !theirs) {
    // no battle this week: a run of lost weeks is broken, and nothing else changes
    if (cur.run === 0) return { state: s, events };
    return { state: { ...s, rival: { ...cur, run: 0 } }, events };
  }

  const won = mine.position < theirs.position;
  const clash = mine.status === 'new' && theirs.status === 'new';
  const swing = swingFor(cur.level, rules);
  if (clash) next.level = clamp(next.level + rules.clashRivalry, 0, rules.maxRivalry);
  const hypeFrom = state.band.hype;
  let hypeDelta = 0;
  if (won) {
    next.wins += 1; next.run = 0;
    hypeDelta = Math.round(rules.win.hype * swing);
  } else {
    next.losses += 1; next.run += 1;
    hypeDelta = -Math.round(rules.lose.hype * swing);
  }
  const hype = clampHype(hypeFrom + hypeDelta);
  if (hype !== hypeFrom) {
    state = { ...state, band: { ...state.band, hype } };
    events.push({ type: 'hypeChange', from: hypeFrom, to: hype, reason: 'rival' });
  }

  // a win cheers everyone up; a run of lost weeks (and every week it goes on) gets them down
  const moodBy = won ? rules.win.mood : next.run >= rules.lossRun.weeks ? -rules.lossRun.mood : 0;
  if (moodBy !== 0) {
    const reasonKey = won ? 'rival.moodReason.win' : 'rival.moodReason.loss';
    const members = state.band.members.map((m) => {
      const mood = clamp(m.mood + moodBy, BAND_RULES.mood.min, BAND_RULES.mood.max);
      if (mood === m.mood) return m;
      events.push({ type: 'moodChange', memberId: m.id, from: m.mood, to: mood, reasonKey });
      return { ...m, mood };
    });
    state = { ...state, band: { ...state.band, members } };
  }

  events.push({ type: 'rival', kind: 'battle', name, won, mine: mine.position, theirs: theirs.position, wins: next.wins, losses: next.losses, clash });
  return { state: { ...state, rival: next }, events };
}

// ---- Stunts (step 4) ----

/**
 * Maybe the rival pulls a stunt. From the level's first stunt week, and at least everyWeeks after the last one, there
 * is a seeded chance (higher the hotter the rivalry), and it goes to the inbox for next week. One at a time. The kind is
 * picked by the same stream from the stunts that make sense for the band right now. The decision carries its own
 * numbers, with the buzz scaled by the rivalry. Null when nothing happens (and nothing is drawn on a level without one).
 */
export function rollRivalStunt(s: GameState): GameState | null {
  const setup = rivalSetupFor(s.scenarioId);
  const cur = rivalOf(s, setup);
  if (!setup || !cur) return null;
  const { rules } = setup;
  if (s.week < rules.from) return null;
  if (cur.lastStunt !== undefined && s.week - cur.lastStunt < rules.everyWeeks) return null;
  if ((s.decisions ?? []).some(isRivalStunt)) return null;
  const r = streamFor(s, 'rival-stunt', s.week);
  if (r() >= rules.chance + rules.chancePerState * rivalryIndex(cur.level, rules)) return null;

  const kinds = STUNT_KINDS.filter((k) => (k === 'rivalStunt3' ? s.releases.length > 0 : k === 'rivalStunt5' ? s.labelDeal !== null : true));
  const kind = kinds[intIn(r, 0, kinds.length - 1)];
  const swing = swingFor(cur.level, rules);
  const words = rivalWords(s, setup);
  const decision = createDecision({ week: s.week + 1 }, {
    kind, id: `rival-${s.week}`,
    params: { buzz: Math.round(rules.stunt.buzz * swing), bigBuzz: Math.round(rules.stunt.bigBuzz * swing), dent: Math.round(rules.stunt.dent * swing) },
    vars: { band: words.name, singer: words.singer },
  });
  return addDecision({ ...s, rival: { ...cur, lastStunt: s.week } }, decision);
}

// ---- What the Press tab shows ----

export interface RivalView {
  setup: RivalSetup;
  rival: RivalState;
  idx: number;
  name: string;
  blurb: string;
  single: string;
  /** the band's best single in this week's chart, if any: title, place and how far it moved (positive is up) */
  mine: { title: string; position: number; moved: number | null } | null;
  theirs: { position: number; moved: number | null } | null;
  /** the stunt waiting for an answer, if any */
  waiting: Decision | null;
}

const moveOf = (e: ChartEntry, last: readonly ChartEntry[]): number | null => {
  const before = last.find((x) => x.releaseId === e.releaseId)?.position;
  return before === undefined ? null : before - e.position;
};

/** The rivalry as the screen shows it, or null on a level without a rival. */
export function rivalView(s: GameState): RivalView | null {
  const setup = rivalSetupFor(s.scenarioId);
  const rival = rivalOf(s, setup);
  if (!setup || !rival) return null;
  const words = rivalWords(s, setup);
  const { thisWeek, lastWeek } = s.chart;
  const mine = bandEntry(thisWeek, s.releases.map((r) => r.id));
  const theirs = rivalEntry(thisWeek, setup.actId);
  return {
    setup, rival, idx: rivalryIndex(rival.level, setup.rules), name: words.name, blurb: words.blurb, single: words.single,
    mine: mine ? { title: mine.title, position: mine.position, moved: moveOf(mine, lastWeek) } : null,
    theirs: theirs ? { position: theirs.position, moved: moveOf(theirs, lastWeek) } : null,
    waiting: (s.decisions ?? []).filter((d) => isRivalStunt(d) && d.answer === undefined).sort((a, b) => a.answerBy - b.answerBy)[0] ?? null,
  };
}
