// objectives.tsx -- small helpers for showing the scenario's objectives: the words, and how far along each is.
// Display only. The real win and loss rules live in sim/steps/checkObjectives.ts.

import en from '../content/en.json';
import tuning from '../content/tuning.json';
import { LEVELS } from '../content/scenarios';
import scenario from '../content/scenarios/first-steps.json';
import { fmt, money } from './MemberCard';
import type { GameState } from '../state/types';

export type ObjectiveShape = { id: string; kind: string; target: number };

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

export function objectiveLabel(o: ObjectiveShape): string {
  const byId = (en.frame.objectives.byId as Record<string, string>)[o.id];
  if (byId) return byId;
  const text = (en.frame.objectives.label as Record<string, string>)[o.kind] ?? o.kind;
  return fmt(text, { target: o.kind === 'CASH_TARGET' ? money(o.target) : o.target.toLocaleString('en-GB') });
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

/** 0 to 1: how close the run is to this objective right now. */
export function objectiveFraction(s: GameState, o: ObjectiveShape): number {
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  switch (o.kind) {
    case 'CHART_PEAK': {
      const best = bestChartPosition(s);
      if (best === null) return 0;
      const worst = tuning.chart.size + 1;
      return clamp((worst - best) / (worst - o.target));
    }
    case 'SALES_TARGET':
      return clamp(bestSales(s) / o.target);
    default:
      return o.target <= 0 ? (s.cash >= 0 ? 1 : 0) : clamp(s.cash / o.target);
  }
}

export const weeksLeft = (s: GameState): number => Math.max(0, scenario.turnLimitWeeks - s.week + 1);
