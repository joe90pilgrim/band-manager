// release.ts -- scheduling a single and its life on sale (SPEC-gameplay.md 4.3, singles only; albums and
// the cover designer come later).
//
// A single is scheduled 1-2 weeks ahead and uses a Release action. If the player signed a deal for that
// recording it goes out through the label, on the deal's terms; otherwise it is a self-release: no advance,
// all of the sales, and only a whisper of marketing. g42: there is no fixed chart life any more. A life
// curve is chosen when it is scheduled (chart.ts chooseCurve), and the single stays on sale until its
// sales tail off (steps/salesAndChart sets lastWeek then). Singles from older saves keep their lastWeek.
//
// Everything here is pure, like the rest of sim/.

import tuningJson from '../content/tuning.json';
import type { GameState, Release } from '../state/types';
import { chooseCurve, type CurveChoice } from './chart';
import { gameStream } from '../state/rng';
import type { WeekEvent } from './events';
import { canReleaseThroughLabel, recordingTitle, releaseOf, useDealRelease, type LabelRefusal } from './labels';

// ---- Rules (tuning.json) ----

export interface ReleaseRules {
  lead: { min: number; max: number };
  selfMarketing: number;
  curveChoice: CurveChoice;
}

interface TuningShape {
  labels: {
    releaseLeadWeeks: ReleaseRules['lead'];
    selfRelease: { marketingSupport: number };
  };
  chart: { curveChoice: CurveChoice };
}

export function releaseRulesFrom(t: TuningShape): ReleaseRules {
  return { lead: t.labels.releaseLeadWeeks, selfMarketing: t.labels.selfRelease.marketingSupport, curveChoice: t.chart.curveChoice };
}

export const RELEASE_RULES: ReleaseRules = releaseRulesFrom(tuningJson as unknown as TuningShape);

/** The labelId a self-release carries. */
export const SELF = 'self';

export type ReleaseRefusal = LabelRefusal | 'noDealRelease';

/** g43: how a single goes out: through the signed label (using one of the deal's releases) or by the band itself. */
export type ReleaseRoute = 'label' | 'self';

export interface ReleaseResult {
  state: GameState;
  error: ReleaseRefusal | null;
}

const refuse = (s: GameState, error: ReleaseRefusal): ReleaseResult => ({ state: s, error });

// ---- Where a single is in its life ----

export type Phase = 'scheduled' | 'live' | 'ended';

/** Scheduled until its release week, on sale through its last week, then ended. */
export function releasePhase(r: Pick<Release, 'releaseWeek' | 'lastWeek'>, week: number): Phase {
  if (week < r.releaseWeek) return 'scheduled';
  if (r.lastWeek !== undefined && week > r.lastWeek) return 'ended';
  return 'live';
}

/** The single's week on sale, counting its release week as 1. */
export const weekOnSale = (r: Pick<Release, 'releaseWeek'>, week: number): number => week - r.releaseWeek + 1;

export const isSelfRelease = (r: Pick<Release, 'labelId'>): boolean => r.labelId === SELF;

/** Singles that are on sale in this week (g09 sells these). */
export const liveReleases = (s: GameState): Release[] => s.releases.filter((r) => releasePhase(r, s.week) === 'live');

// ---- Scheduling ----

/**
 * The terms a single would go out on right now: the signed label's, or a self-release's. The recording the deal
 * was signed for always goes through the label; g43: any other goes through it only when the route asks for it.
 */
export function termsFor(s: GameState, recordingId: string, rules: ReleaseRules = RELEASE_RULES, route?: ReleaseRoute) {
  const deal = s.labelDeal;
  if (deal && (deal.recordingId === recordingId || (route === 'label' && canReleaseThroughLabel(s, recordingId)))) {
    return { labelId: deal.labelId, royaltyRate: deal.royaltyRate, marketingSupport: deal.marketingSupport ?? 0 };
  }
  return { labelId: SELF, royaltyRate: 1, marketingSupport: rules.selfMarketing };
}

/** Why this recording can't be scheduled, or null. Cheap: the screen asks it for every row. */
export function scheduleRefusal(
  s: GameState, a: { recordingId: string; leadWeeks: number; route?: ReleaseRoute }, rules: ReleaseRules = RELEASE_RULES,
): ReleaseRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!s.recordingInfo?.[a.recordingId]) return 'noRecording';
  if (releaseOf(s, a.recordingId)) return 'released';
  if (!Number.isInteger(a.leadWeeks) || a.leadWeeks < rules.lead.min || a.leadWeeks > rules.lead.max) return 'badLead';
  if (s.actionsLeft.release < 1) return 'noActions';
  if (a.route === 'label' && !canReleaseThroughLabel(s, a.recordingId)) return 'noDealRelease';
  if (a.route === 'self' && s.labelDeal?.recordingId === a.recordingId) return 'hasDeal';
  // a pitch still being answered, or offers on the table, would be thrown away by releasing it now
  if ((s.pitches ?? []).some((p) => p.recordingId === a.recordingId)) return 'alreadyPitched';
  return null;
}

/** Schedule a single 1-2 weeks ahead. Uses a Release action. */
export function scheduleRelease(
  s: GameState, a: { recordingId: string; leadWeeks: number; route?: ReleaseRoute }, rules: ReleaseRules = RELEASE_RULES,
): ReleaseResult {
  const why = scheduleRefusal(s, a, rules);
  if (why) return refuse(s, why);

  const n = s.releases.length + 1;
  const id = `release-${n}`;
  const terms = termsFor(s, a.recordingId, rules, a.route);
  const releaseWeek = s.week + a.leadWeeks;
  const curve = chooseCurve(rules, s.band.hype, terms.marketingSupport, gameStream(s.seed, s.week, 'release-curve', id)());
  const release: Release = {
    id,
    recordingIds: [a.recordingId],
    type: 'single',
    title: recordingTitle(s, a.recordingId),
    labelId: terms.labelId,
    coverAppeal: 0,
    releaseWeek,
    totalSales: 0,
    weeklySales: 0,
    peakChartPos: null,
    currentChartPos: null,
    hype: 0,
    curve,
    salesByWeek: [],
    royaltyRate: terms.royaltyRate,
    marketingSupport: terms.marketingSupport,
  };
  const base = terms.labelId === SELF ? s : useDealRelease(s);   // g43: a label release uses one of the deal's
  return {
    state: {
      ...base,
      actionsLeft: { ...s.actionsLeft, release: s.actionsLeft.release - 1 },
      releases: [...s.releases, release],
      // once a recording is going out, its other offers are moot
      offers: (s.offers ?? []).filter((o) => o.recordingId !== a.recordingId),
      rejections: (s.rejections ?? []).filter((r) => r.recordingId !== a.recordingId),
    },
    error: null,
  };
}

// ---- The week step ----

/** Singles that go on sale this week (their first week of sales is this one) and those whose last week it is. */
export function releaseEvents(s: GameState): WeekEvent[] {
  const events: WeekEvent[] = [];
  for (const r of s.releases) {
    if (r.releaseWeek === s.week) events.push({ type: 'releaseLive', releaseId: r.id, title: r.title });
    if (r.lastWeek === s.week) events.push({ type: 'releaseEnded', releaseId: r.id, title: r.title });
  }
  return events;
}
