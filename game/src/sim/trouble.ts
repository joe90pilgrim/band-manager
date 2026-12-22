// trouble.ts -- g53: scandals that hurt, and keeping egos busy, on levels that switch on `trouble` in their tuningOverrides
// (Christmas Number One).
//
// At the end of each week every member has their own seeded chance of a scandal. It starts from a base chance and goes
// up with ego and for some traits. Then what they did this week sets how much of it counts:
//
//   training, an interview or a task  -> none ("busy")
//   the band played a gig or recorded  -> half
//   nothing, or a rest week             -> all of it (a rest week is not a task: idle hands)
//
// At most maxPerWeek scandals break in a week. Each arrives in the inbox for next week as a front page, answered that same
// week: say nothing, apologise or pay to bury it. None of them raises hype. Weeks with nobody in the paper are counted,
// and on these levels they take the place of "weeks to spare" in the score (score.ts).
//
// The risk marker on the Band tab is worked out from the same number the roll uses, so it never lies. Other levels never
// call any of this, and nothing is written to their saves. Numbers come from tuning.json "trouble" (a level can change
// them in tuningOverrides; difficulty.ts rulesForLevel carries them). Every draw comes from streamFor. Pure functions only.

import enJson from '../content/en.json';
import { scenarioById } from '../content/scenarios';
import type { BandMember, Decision, DecisionChoice, GameState, TroubleState } from '../state/types';
import { intIn, streamFor } from '../state/rng';
import { freshFactorOf, freshUntil, isAway } from './rehab';

// ---- Rules ----

export interface TroubleTask {
  id: string;
  cost: number;
  /** hype and mood the task brings, straight away */
  hype: number;
  mood: number;
}

export interface TroubleRules {
  /** a level switches trouble on in its tuningOverrides ("trouble": { "on": true }); off everywhere else */
  on: boolean;
  /** the first week a scandal can break */
  fromWeek: number;
  baseChance: number;
  /** every ego point above egoFrom adds perEgoPoint */
  egoFrom: number;
  perEgoPoint: number;
  /** extra chance for a trait, by trait id */
  traits: Record<string, number>;
  /** the most a member's own chance can be, before what they did this week */
  maxChance: number;
  /** what a gig or a studio session leaves of the chance */
  halfFactor: number;
  /** the marker: Restless from this chance, Trouble from troubleFrom */
  restlessFrom: number;
  troubleFrom: number;
  maxPerWeek: number;
  /** Band actions a task uses */
  taskActions: number;
  tasks: TroubleTask[];
  choices: {
    sayNothing: { hype: number };
    apologise: { hype: number; mood: number };
    bury: { cash: number; leakChance: number; leakHype: number };
  };
  /** the level's own scandals, by id; their words are decisions.kinds[scandalKind(id)] in the level's text file */
  scandals: string[];
  /** score points for each week with nobody in the paper */
  cleanWeekPoints: number;
}

/** The rules from a (merged) tuning object. */
export const troubleRulesFrom = (t: { trouble: TroubleRules }): TroubleRules => t.trouble;

/** True on a level that switches trouble on (its tuningOverrides say "trouble": { "on": true }). */
export const troubleOn = (s: Pick<GameState, 'scenarioId'>): boolean =>
  (scenarioById(s.scenarioId)?.tuningOverrides as { trouble?: { on?: boolean } } | undefined)?.trouble?.on === true;

/** The decision kind (and words key) for one of a level's scandals. It starts with "scandal", so the Press tab lists it. */
export const scandalKind = (id: string): string => `scandalTrouble_${id}`;
export const isTroubleScandal = (d: Pick<Decision, 'kind'>): boolean => d.kind.startsWith('scandalTrouble_');

export const SAY_NOTHING = 'sayNothing';

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

const troubleOf = (s: GameState): TroubleState => s.trouble ?? { cleanWeeks: 0 };

// ---- Busy this week ----

/** What a member is doing this week that keeps them out of the paper ('train', 'interview' or a task id), or null. */
export function busyWith(s: GameState, memberId: string): string | null {
  const busy = s.trouble?.busy;
  return busy && busy.week === s.week ? busy.by[memberId] ?? null : null;
}

/**
 * Marks a member as busy this week. Only on levels with trouble, so other levels' saves don't change. The first thing
 * booked is the one remembered.
 */
export function markBusy(s: GameState, memberId: string, what: string): GameState {
  if (!troubleOn(s)) return s;
  const t = troubleOf(s);
  const by = t.busy && t.busy.week === s.week ? t.busy.by : {};
  if (by[memberId] !== undefined) return s;
  return { ...s, trouble: { ...t, busy: { week: s.week, by: { ...by, [memberId]: what } } } };
}

// ---- Risk ----

export type Doing =
  | { kind: 'busy'; what: string }
  | { kind: 'gig' | 'studio' | 'rest' | 'idle' | 'away' };

/** What a member is up to this week, as the roll sees it. In a rehab bed beats everything, then busy; a rest week is idle hands. */
export function doingOf(s: GameState, m: Pick<BandMember, 'id' | 'resting'>): Doing {
  if (isAway(s, m.id)) return { kind: 'away' };
  const what = busyWith(s, m.id);
  if (what !== null) return { kind: 'busy', what };
  if (m.resting) return { kind: 'rest' };
  if (s.bookings.some((b) => b.week === s.week && b.kind === 'gig')) return { kind: 'gig' };
  if (s.bookings.some((b) => b.week === s.week && b.kind === 'studio')) return { kind: 'studio' };
  return { kind: 'idle' };
}

/** A member's own chance before what they did this week: base, ego above the line, and traits, capped. */
export function baseRisk(m: Pick<BandMember, 'ego' | 'traits'>, rules: TroubleRules): number {
  const traits = m.traits.reduce((sum, t) => sum + (rules.traits[t] ?? 0), 0);
  return clamp(rules.baseChance + Math.max(0, m.ego - rules.egoFrom) * rules.perEgoPoint + traits, 0, rules.maxChance);
}

/**
 * The chance the roll uses for this member at the end of this week. Nothing while they are busy or in a rehab bed (g54);
 * fresh out of rehab it is a share of normal that climbs back week by week.
 */
export function riskOf(s: GameState, m: BandMember, rules: TroubleRules): number {
  if (s.week < rules.fromWeek) return 0;
  const d = doingOf(s, m);
  if (d.kind === 'busy' || d.kind === 'away') return 0;
  return baseRisk(m, rules) * (d.kind === 'gig' || d.kind === 'studio' ? rules.halfFactor : 1) * freshFactorOf(s, m.id);
}

export type RiskLevel = 'away' | 'busy' | 'behaving' | 'restless' | 'trouble';

export interface RiskView {
  level: RiskLevel;
  /** filled blocks, 0 to 3 */
  blocks: number;
  chance: number;
  doing: Doing;
  /** g54: the week they are back to normal, for someone fresh out of rehab (otherwise null) */
  freshUntil: number | null;
}

/** The risk marker, from the same number the roll uses. */
export function riskView(s: GameState, m: BandMember, rules: TroubleRules): RiskView {
  const doing = doingOf(s, m);
  const chance = riskOf(s, m, rules);
  const fresh = freshUntil(s, m.id);
  if (doing.kind === 'away') return { level: 'away', blocks: 0, chance, doing, freshUntil: null };
  if (doing.kind === 'busy') return { level: 'busy', blocks: 0, chance, doing, freshUntil: fresh };
  const level: RiskLevel = chance >= rules.troubleFrom ? 'trouble' : chance >= rules.restlessFrom ? 'restless' : 'behaving';
  return { level, blocks: level === 'trouble' ? 3 : level === 'restless' ? 2 : 1, chance, doing, freshUntil: fresh };
}

// ---- Tasks ----

export type KeepBusyRefusal = 'gameOver' | 'notTrouble' | 'noMember' | 'noTask' | 'resting' | 'busy' | 'noActions' | 'noCash';

export interface KeepBusyResult { state: GameState; error: KeepBusyRefusal | null }

export const taskById = (rules: TroubleRules, id: string): TroubleTask | undefined => rules.tasks.find((t) => t.id === id);

export function keepBusyRefusal(s: GameState, a: { memberId: string; taskId: string }, rules: TroubleRules | undefined): KeepBusyRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!rules || !troubleOn(s)) return 'notTrouble';
  const m = s.band.members.find((x) => x.id === a.memberId);
  if (!m) return 'noMember';
  const task = taskById(rules, a.taskId);
  if (!task) return 'noTask';
  if (m.resting) return 'resting';
  if (busyWith(s, m.id) !== null) return 'busy';
  if (s.actionsLeft.band < rules.taskActions) return 'noActions';
  if (s.cash < task.cost) return 'noCash';
  return null;
}

/**
 * "Keep them busy": one task for one member this week. It costs Band actions and the task's price, its hype and mood
 * happen straight away, and the member is busy (out of next week's paper). It doesn't stop them playing a gig.
 */
export function keepBusy(
  s: GameState, a: { memberId: string; taskId: string }, rules: TroubleRules | undefined, mood: { min: number; max: number },
): KeepBusyResult {
  const error = keepBusyRefusal(s, a, rules);
  if (error) return { state: s, error };
  const task = taskById(rules!, a.taskId)!;
  const members = s.band.members.map((m) => (m.id === a.memberId ? { ...m, mood: clamp(m.mood + task.mood, mood.min, mood.max) } : m));
  const paid: GameState = {
    ...s,
    cash: s.cash - task.cost,
    actionsLeft: { ...s.actionsLeft, band: s.actionsLeft.band - rules!.taskActions },
    band: { ...s.band, members, hype: clamp(s.band.hype + task.hype, 0, 100) },
  };
  return { state: markBusy(paid, a.memberId, task.id), error: null };
}

// ---- The scandals ----

const ROLE_NOUNS = (enJson as unknown as { trouble: { who: Record<string, string> } }).trouble.who;

/** The three answers to a scandal, with the numbers filled in so a save never depends on today's tuning. */
export function scandalChoices(rules: TroubleRules): DecisionChoice[] {
  const c = rules.choices;
  return [
    { id: SAY_NOTHING, effects: [{ kind: 'hype', amount: c.sayNothing.hype }] },
    { id: 'apologise', effects: [{ kind: 'hype', amount: c.apologise.hype }, { kind: 'mood', amount: c.apologise.mood }] },
    { id: 'bury', effects: [{ kind: 'cash', amount: c.bury.cash }, { kind: 'chance', chance: c.bury.leakChance, then: [{ kind: 'hype', amount: c.bury.leakHype }], otherwise: [] }] },
  ];
}

/** The hype a choice costs if it is the one taken (the leak isn't counted: it may not happen). */
export const hypeCostOf = (c: DecisionChoice): number =>
  c.effects.reduce((sum, e) => sum + (e.kind === 'hype' ? e.amount : 0), 0);

/** The hype lost if every one of these scandals is left to its default. */
export const ignoreCost = (ds: readonly Decision[]): number =>
  ds.reduce((sum, d) => sum + hypeCostOf(d.choices.find((c) => c.id === d.defaultChoice) ?? d.choices[0]), 0);

/** One of the level's scandals as a decision for next week, answered that week. */
function scandalDecision(s: GameState, m: BandMember, id: string, rules: TroubleRules): Decision {
  return {
    id: `scandal-${s.week}-${m.id}`,
    kind: scandalKind(id),
    week: s.week + 1,
    answerBy: s.week + 1,
    choices: scandalChoices(rules),
    defaultChoice: SAY_NOTHING,
    memberId: m.id,
    vars: { name: m.name, who: ROLE_NOUNS[m.role] ?? m.name, leak: -rules.choices.bury.leakHype },
  };
}

export interface TroubleRoll {
  state: GameState;
  /** the scandals that broke, already in the inbox */
  scandals: Decision[];
}

/**
 * End of week (step 4): every member rolls against their own chance (streamFor(s, 'trouble', member id)). The closest
 * calls go first and at most maxPerWeek break; each gets one of the level's scandals (no repeats in a week). A week with
 * none is a clean week. This week's busy list is cleared.
 */
export function rollTrouble(s: GameState, rules: TroubleRules): TroubleRoll {
  const hits: { m: BandMember; score: number }[] = [];
  for (const m of s.band.members) {
    const p = riskOf(s, m, rules);
    if (p <= 0) continue;
    const roll = streamFor(s, 'trouble', m.id)();
    if (roll < p) hits.push({ m, score: roll / p });
  }
  hits.sort((a, b) => a.score - b.score);
  const chosen = rules.scandals.length === 0 ? [] : hits.slice(0, rules.maxPerWeek);
  const left = [...rules.scandals];
  const scandals: Decision[] = [];
  for (const h of chosen) {
    if (left.length === 0) break;
    const id = left.splice(intIn(streamFor(s, 'trouble-pick', h.m.id), 0, left.length - 1), 1)[0];
    scandals.push(scandalDecision(s, h.m, id, rules));
  }
  const prev = troubleOf(s);
  const counted = s.week >= rules.fromWeek && scandals.length === 0 ? 1 : 0;
  const trouble: TroubleState = { cleanWeeks: prev.cleanWeeks + counted };
  const ids = new Set(scandals.map((d) => d.id));
  const decisions = [...(s.decisions ?? []).filter((d) => !ids.has(d.id)), ...scandals];
  return { state: { ...s, trouble, ...(decisions.length > 0 ? { decisions } : {}) }, scandals };
}
