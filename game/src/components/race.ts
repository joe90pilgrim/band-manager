// race.ts -- g56: the Christmas countdown and the Christmas race (design/g51-notes.md sections 5 and 6), worked out from the
// game state for the brief strip and the Release tab. Only a level with a calendar has a countdown, and only a level whose
// rival has a Christmas single has a race. Nothing here changes the game; it only reads it.

import en from '../content/en.json';
import { scenarioById } from '../content/scenarios';
import { christmasWeek, dateForWeek, formatDate } from '../sim/calendar';
import { fmt } from './MemberCard';
import { textAt } from './objectives';
import type { GameState, Release } from '../state/types';

/** How many weeks before Christmas week the race card and "now #4" appear: week 17 on a 20-week run (design 6). */
export const RACE_WEEKS = 3;

export interface Countdown {
  /** whole weeks to go until Christmas week; 0 in Christmas week */
  weeks: number;
  /** Christmas week itself: the tag turns red and says so */
  final: boolean;
  /** "19 weeks to go", "1 week to go" or "Christmas week" */
  text: string;
}

/** The countdown tag, on a level with a calendar, up to and including Christmas week. Never in free play. */
export function countdownFor(s: GameState): Countdown | null {
  const cal = scenarioById(s.scenarioId)?.calendar;
  if (!cal || s.freePlay === true) return null;
  const xmas = christmasWeek(cal);
  if (s.week > xmas) return null;
  const weeks = xmas - s.week;
  const b = en.brief;
  return { weeks, final: weeks === 0, text: weeks === 0 ? b.countFinal : weeks === 1 ? b.countOne : fmt(b.countMany, { n: weeks }) };
}

/** A line of this level's own words (scenarios.<level>.<name>), or null when the level hasn't got it. */
export function levelWord(s: Pick<GameState, 'scenarioId'>, name: string): string | null {
  const titleKey = scenarioById(s.scenarioId)?.titleKey;
  if (!titleKey) return null;
  const key = titleKey.replace(/title$/, name);
  const v = textAt(key);
  return v === key ? null : v;
}

export type ChartMoveWord = 'up' | 'down' | 'same' | 'new' | 'back';

/** How an entry moved between last week's chart and this one, in the race card's short words. */
function moveOf(s: GameState, releaseId: string, pos: number): { kind: ChartMoveWord; n: number } {
  const entry = s.chart.thisWeek.find((e) => e.releaseId === releaseId);
  const from = s.chart.lastWeek.find((e) => e.releaseId === releaseId)?.position ?? null;
  if (from === null) return { kind: entry?.status === 'reentry' ? 'back' : 'new', n: 0 };
  return pos < from ? { kind: 'up', n: from - pos } : pos > from ? { kind: 'down', n: pos - from } : { kind: 'same', n: 0 };
}

export interface RaceSide {
  title: string;
  /** chart place, or null when it isn't in the chart */
  pos: number | null;
  move: { kind: ChartMoveWord; n: number } | null;
}

export interface RaceView {
  christmasWeek: number;
  /** "21 Dec": when the Christmas chart is decided */
  decided: string;
  countdown: Countdown;
  /** your best single in the chart, else your next single on its way, else null */
  mine: (RaceSide & { release: Release; weeksIn: number; scheduled: boolean; outDate: string }) | null;
  rival: RaceSide & { name: string; outWeek: number; outDate: string; out: boolean };
  /** the last week a single can be booked and still be on sale in Christmas week */
  lastBookWeek: number;
}

/** The race, from RACE_WEEKS before Christmas week until Christmas week, on a level whose rival has a Christmas single. */
export function raceFor(s: GameState, leadMin: number): RaceView | null {
  const scenario = scenarioById(s.scenarioId);
  const cal = scenario?.calendar;
  const xs = scenario?.rival?.christmasSingle;
  const countdown = countdownFor(s);
  if (!scenario?.rival || !cal || !xs || !countdown) return null;
  const xmas = christmasWeek(cal);
  if (s.week < xmas - RACE_WEEKS) return null;

  // yours: the best-placed single in the chart; failing that, the next one on its way that is out by Christmas week
  const charting = s.releases.filter((r) => r.currentChartPos !== null).sort((a, b) => (a.currentChartPos ?? 0) - (b.currentChartPos ?? 0))[0];
  const coming = s.releases.filter((r) => r.currentChartPos === null && r.releaseWeek <= xmas && (r.lastWeek === undefined || r.lastWeek >= s.week))
    .sort((a, b) => a.releaseWeek - b.releaseWeek)[0];
  const pick = charting ?? coming;
  const mine = pick
    ? {
      release: pick, title: pick.title, pos: pick.currentChartPos,
      move: pick.currentChartPos === null ? null : moveOf(s, pick.id, pick.currentChartPos),
      weeksIn: (pick.salesByWeek ?? []).length,
      scheduled: s.week < pick.releaseWeek,
      outDate: formatDate(dateForWeek(cal, pick.releaseWeek), en.status.months),
    }
    : null;

  // his: the Christmas single's row in the chart (`<act>-w<week>`, as sim/chart.ts names it)
  const id = `${scenario.rival.actId}-w${xs.week}`;
  const pos = s.chart.thisWeek.find((e) => e.releaseId === id)?.position ?? null;
  const rival = {
    name: textAt(scenario.rival.nameKey), title: textAt(scenario.rival.singleKey),
    pos, move: pos === null ? null : moveOf(s, id, pos),
    outWeek: xs.week, outDate: formatDate(dateForWeek(cal, xs.week), en.status.months), out: s.week >= xs.week,
  };
  return { christmasWeek: xmas, decided: formatDate(dateForWeek(cal, xmas), en.status.months), countdown, mine, rival, lastBookWeek: xmas - leadMin };
}
