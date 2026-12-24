// objectives.tsx -- small helpers for showing the scenario's objectives: the words, and how far along each is.
// Display only. The real win and loss rules live in sim/steps/checkObjectives.ts.

import en from '../content/en.json';
import tuning from '../content/tuning.json';
import { LEVELS, scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import { fmt, money } from './MemberCard';
import type { FestivalSlotId, GameState } from '../state/types';
import { festivalSlotReached } from '../sim/festivals';
import { rulesForState } from '../sim/difficulty';
import { legsDone, tourTotal } from '../sim/tour';
import { bestVideoPlace } from '../sim/videos';

/** What the screens need to know about an objective. The sim's ObjectiveDef fits this. */
export type ObjectiveShape = {
  id: string; kind: string; target?: number; count?: number; week?: number; byWeek?: number;
  memberIds?: string[]; objectives?: readonly ObjectiveShape[]; minSlot?: string; festivalId?: string;
};

/** g67: HmmTv keeps its spelling even where the style uses capitals. */
export const withHmmTv = (text: string) =>
  text.split(/(HmmTv)/).map((bit, i) => (bit === 'HmmTv' ? <span class="hmmtv" key={i}>{bit}</span> : bit));

/** g67: a level's words for its videos ("videos" in its text file). */
export interface VideoWords {
  budgets: Record<string, { name: string; hint: string; results: string[] }>;
  ideas: Record<string, { name: string; hint: string; doing: string; results: string[]; links: string[] }>;
  presenter: string;
  firstNight: { big: string; in: string; out: string };
  others: string[];
  rival: string[];
}
export const videoWords = (s: Pick<GameState, 'scenarioId'>): VideoWords | undefined =>
  LEVELS.find((l) => l.scenario.id === s.scenarioId)?.text.videos as VideoWords | undefined;

const lookup = (root: unknown, key: string): unknown => {
  let cur = root;
  for (const part of key.split('.')) cur = (cur as Record<string, unknown> | undefined)?.[part];
  return cur;
};

/** Looks up a dotted key such as "scenarios.firstSteps.win": the levels' own text files first, then en.json. */
export function textAt(key: string): string {
  for (const l of LEVELS) { const v = lookup(l.text, key); if (typeof v === 'string') return v; }
  const v = lookup(en, key);
  return typeof v === 'string' ? v : key;
}

/** A level's own gossip line by id (a level's text file lists them under "gossip"). */
export const levelGossipText = (id: string): string | undefined =>
  LEVELS.flatMap((l) => (l.text.gossip as { id: string; text: string }[] | undefined) ?? []).find((g) => g.id === id)?.text;

export function objectiveLabel(o: ObjectiveShape): string {
  const byId = (en.frame.objectives.byId as Record<string, string>)[o.id];
  if (byId) return byId;
  const text = (en.frame.objectives.label as Record<string, string>)[o.kind] ?? o.kind;
  if (o.kind === 'ALL_OF') {
    // one sentence: capital on the first word only, commas between parts, "and" before the last
    const parts = (o.objectives ?? []).map(objectiveLabel).map((l, i) => (i === 0 ? l : l.charAt(0).toLowerCase() + l.slice(1)));
    const t = en.frame.objectives;
    return parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(t.separator) + t.joiner + parts[parts.length - 1];
  }
  const target = o.target ?? 0;
  return fmt(text, {
    target: o.kind === 'CASH_TARGET' ? money(target) : target.toLocaleString('en-GB'),
    count: o.count ?? 0, week: o.week ?? 0,
    slot: (en.festivals.slotWord as Record<string, string>)[o.minSlot ?? ''] ?? '',
  });
}

/** The best (lowest) chart position any of your singles has reached, or null. */
export function bestChartPosition(s: GameState): number | null {
  return s.releases.reduce<number | null>((m, r) => (r.peakChartPos !== null && (m === null || r.peakChartPos < m) ? r.peakChartPos : m), null);
}

/** Where the single is now on the chart: the best of the current positions, or null. */
export function currentChartPosition(s: GameState): number | null {
  return s.releases.reduce<number | null>((m, r) => (r.currentChartPos !== null && (m === null || r.currentChartPos < m) ? r.currentChartPos : m), null);
}

export const bestSales = (s: GameState): number => s.releases.reduce((m, r) => Math.max(m, r.totalSales), 0);

/** How many of your singles have peaked at position target or better. */
export const hitsAt = (s: GameState, target: number): number =>
  s.releases.filter((r) => r.peakChartPos !== null && r.peakChartPos <= target).length;

/** The objective's last week, if it has one. A number-one week is its own deadline. */
const lastWeek = (o: ObjectiveShape): number | null =>
  o.kind === 'CHART_NUMBER_ONE_BY_WEEK' && o.week !== undefined ? Math.min(o.week, o.byWeek ?? o.week) : (o.byWeek ?? null);

/** Whole-number progress for the kinds that count things, or null for the older kinds. */
function counted(s: GameState, o: ObjectiveShape, lockedIds: readonly string[]): { n: number; of: number; done: boolean } | null {
  switch (o.kind) {
    case 'CHART_HITS': {
      const n = hitsAt(s, o.target ?? 0);
      return { n: Math.min(n, o.count ?? 0), of: o.count ?? 0, done: n >= (o.count ?? 0) };
    }
    case 'CHART_NUMBER_ONE_BY_WEEK': {
      const done = s.objectives[o.id]?.done === true || (s.week === o.week && s.releases.some((r) => r.currentChartPos === 1));
      return { n: done ? 1 : 0, of: 1, done };
    }
    case 'FESTIVAL_SLOT': {
      const done = s.objectives[o.id]?.done === true || festivalSlotReached(s, (o.minSlot ?? 'opening') as FestivalSlotId, o.festivalId);
      return { n: done ? 1 : 0, of: 1, done };
    }
    case 'TOUR_PROFIT':
      return { n: legsDone(s), of: rulesForState(s).tour?.legs.length ?? 0, done: s.objectives[o.id]?.done === true };
    case 'BAND_INTACT': {
      const ids = o.memberIds ?? lockedIds;
      const n = ids.filter((id) => s.band.members.some((m) => m.id === id)).length;
      return { n, of: ids.length, done: n === ids.length };
    }
    case 'ALL_OF': {
      const kids = o.objectives ?? [];
      const n = kids.filter((k) => isDone(s, k, lockedIds)).length;
      return { n, of: kids.length, done: n === kids.length };
    }
    default:
      return null;
  }
}

/** Done as far as the player can tell. BAND_INTACT counts as done while everyone is still here. */
export function isDone(s: GameState, o: ObjectiveShape, lockedIds: readonly string[]): boolean {
  const c = counted(s, o, lockedIds);
  if (c) return o.kind === 'BAND_INTACT' || o.kind === 'ALL_OF' ? c.done : c.done || s.objectives[o.id]?.done === true;
  return s.objectives[o.id]?.done === true;
}

/** Missed: its week has been played and it is not done. */
export function objectiveMissed(s: GameState, o: ObjectiveShape, lockedIds: readonly string[] = []): boolean {
  if (s.objectives[o.id]?.done) return false;
  const d = lastWeek(o);
  if (d !== null && s.week > d && !isDone(s, o, lockedIds)) return true;
  return o.kind === 'ALL_OF' && (o.objectives ?? []).some((k) => objectiveMissed(s, k, lockedIds));
}

/** The short progress for the brief strip (e.g. "1 of 2") and the longer one for the drawer. Null for the older kinds. */
export function objectiveLines(s: GameState, o: ObjectiveShape, lockedIds: readonly string[] = []): { short: string; long: string } | null {
  const t = en.frame.objectives.line;
  const c = counted(s, o, lockedIds);
  if (!c) return null;
  const short = fmt(t.short, { n: c.n, of: c.of });
  if (objectiveMissed(s, o, lockedIds)) return { short: t.missedShort, long: t.missed };
  switch (o.kind) {
    case 'CHART_HITS': return { short, long: fmt(c.of === 1 ? t.hitOne : t.hits, { n: c.n, of: c.of }) };
    case 'CHART_NUMBER_ONE_BY_WEEK':
      return { short: c.done ? t.doneShort : short, long: fmt(c.done ? t.numberOneDone : t.numberOne, { week: o.week ?? 0 }) };
    case 'FESTIVAL_SLOT': return { short: c.done ? t.doneShort : short, long: c.done ? t.festivalDone : t.festival };
    case 'TOUR_PROFIT': {
      const total = tourTotal(s);
      return { short: c.done ? t.doneShort : short, long: fmt(t.tour, { n: c.n, of: c.of, money: `${total < 0 ? '\u2212' : ''}${money(Math.abs(total))}` }) };
    }
    case 'BAND_INTACT': return { short, long: fmt(t.intact, { n: c.n, of: c.of }) };
    default: return { short, long: fmt(t.allOf, { n: c.n, of: c.of }) };
  }
}

/** 0 to 1: how close the run is to this objective right now. */
export function objectiveFraction(s: GameState, o: ObjectiveShape, lockedIds: readonly string[] = []): number {
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const c = counted(s, o, lockedIds);
  if (c) return c.of <= 0 ? 1 : clamp(c.n / c.of);
  const target = o.target ?? 0;
  switch (o.kind) {
    case 'CHART_PEAK': {
      const best = bestChartPosition(s);
      if (best === null) return 0;
      const worst = tuning.chart.size + 1;
      return clamp((worst - best) / (worst - target));
    }
    case 'VIDEO_PEAK': {
      const best = bestVideoPlace(s);
      const worst = tuning.videos.chart.size + 1;
      return best === null ? 0 : clamp((worst - best) / (worst - target));
    }
    case 'SALES_TARGET':
      return clamp(bestSales(s) / target);
    default:
      return target <= 0 ? (s.cash >= 0 ? 1 : 0) : clamp(s.cash / target);
  }
}

export const weeksLeft = (s: GameState): number => Math.max(0, (scenarioById(s.scenarioId) ?? FIRST_SCENARIO).turnLimitWeeks - s.week + 1);
