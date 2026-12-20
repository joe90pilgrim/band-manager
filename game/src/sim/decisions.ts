// decisions.ts -- g22: one system for every "something happened, what do you do?" moment (SPEC-gameplay.md 4.8).
//
// A decision is made from a template (tuning.json "decisions", or a level's tuningOverrides): its choices, the
// default and how long the player has to answer. The words live in en.json decisions.kinds[kind]. Numbers in a
// template may name a parameter ("hype") that the code creating the decision fills in, so one template can serve
// several labels or venues. The finished decision carries its own numbers, so an old save never depends on
// today's tuning.
//
// Answering is free and can be changed until the week ends. At the end of the week (step 4, mediaAndHype) every
// answered decision, and every one whose answer-by week has come, is carried out; an unanswered one takes its
// default. Every chance is drawn from streamFor(state, 'decision', id). Pure functions only.

import tuningJson from '../content/tuning.json';
import type { Decision, DecisionChoice, DecisionEffect, GameState } from '../state/types';
import { streamFor, type Rng } from '../state/rng';
import type { WeekEvent } from './events';
import { BAND_RULES } from './band';

// ---- Templates ----

/** A number, or the name of a parameter filled in when the decision is made. */
export type TemplateAmount = number | string;

export type TemplateEffect =
  | { kind: 'cash' | 'hype' | 'mood' | 'chemistry'; amount: TemplateAmount }
  | { kind: 'moodAll'; amount: TemplateAmount; byTrait?: Record<string, TemplateAmount> }
  | { kind: 'flag'; flag: string }
  | { kind: 'rivalry'; amount: TemplateAmount }
  | { kind: 'chance'; chance: TemplateAmount; then: TemplateEffect[]; otherwise: TemplateEffect[] };

export interface DecisionTemplate {
  /** weeks the player has after the one it arrives in; 0 means "answer this week" */
  answerWeeks: number;
  default: string;
  choices: { id: string; effects: TemplateEffect[] }[];
}

export type DecisionTemplates = Record<string, DecisionTemplate>;

export const DECISION_TEMPLATES = (tuningJson as unknown as { decisions: DecisionTemplates }).decisions;


function amountOf(a: TemplateAmount, params: Record<string, number>, kind: string): number {
  if (typeof a === 'number') return a;
  const v = params[a];
  if (v === undefined) throw new Error(`decision ${kind}: no value for "${a}"`);
  return v;
}

function fill(e: TemplateEffect, params: Record<string, number>, kind: string): DecisionEffect {
  const n = (a: TemplateAmount) => amountOf(a, params, kind);
  switch (e.kind) {
    case 'flag': return { kind: 'flag', flag: e.flag };
    case 'chance': return { kind: 'chance', chance: n(e.chance), then: e.then.map((x) => fill(x, params, kind)), otherwise: e.otherwise.map((x) => fill(x, params, kind)) };
    case 'moodAll': {
      const out: DecisionEffect = { kind: 'moodAll', amount: n(e.amount) };
      if (e.byTrait) out.byTrait = Object.fromEntries(Object.entries(e.byTrait).map(([k, v]) => [k, n(v)]));
      return out;
    }
    default: return { kind: e.kind, amount: n(e.amount) };
  }
}

export interface CreateDecisionArgs {
  kind: string;
  /** unique within the game, e.g. `${kind}-${week}-${thing}` */
  id: string;
  params?: Record<string, number>;
  memberId?: string;
  vars?: Record<string, string | number>;
}

/** Makes a decision from its template. Throws on an unknown kind or a missing parameter (a content bug). */
export function createDecision(s: Pick<GameState, 'week'>, a: CreateDecisionArgs, templates: DecisionTemplates = DECISION_TEMPLATES): Decision {
  const t = templates[a.kind];
  if (!t) throw new Error(`unknown decision kind "${a.kind}"`);
  const params = a.params ?? {};
  const choices: DecisionChoice[] = t.choices.map((c) => ({ id: c.id, effects: c.effects.map((e) => fill(e, params, a.kind)) }));
  const d: Decision = { id: a.id, kind: a.kind, week: s.week, answerBy: s.week + t.answerWeeks, choices, defaultChoice: t.default };
  if (a.memberId !== undefined) d.memberId = a.memberId;
  if (a.vars !== undefined) d.vars = a.vars;
  return d;
}

/** Puts a decision in the inbox. A decision with the same id is replaced. */
export function addDecision(s: GameState, d: Decision): GameState {
  return { ...s, decisions: [...(s.decisions ?? []).filter((x) => x.id !== d.id), d] };
}

/** Decisions waiting in the inbox, oldest deadline first. */
export const waitingDecisions = (s: GameState): Decision[] =>
  [...(s.decisions ?? [])].sort((a, b) => a.answerBy - b.answerBy);

/** Decisions with no answer yet: the inbox badge. */
export const unansweredCount = (s: GameState): number => (s.decisions ?? []).filter((d) => d.answer === undefined).length;

// ---- Answering ----

export type DecisionRefusal = 'gameOver' | 'noDecision' | 'badChoice';

/** The player's answer. Free; they can change their mind until the week ends. */
export function answerDecision(s: GameState, a: { id: string; choice: string }): { state: GameState; error: DecisionRefusal | null } {
  if (s.outcome) return { state: s, error: 'gameOver' };
  const d = s.decisions?.find((x) => x.id === a.id);
  if (!d) return { state: s, error: 'noDecision' };
  if (!d.choices.some((c) => c.id === a.choice)) return { state: s, error: 'badChoice' };
  return { state: { ...s, decisions: s.decisions!.map((x) => (x.id === a.id ? { ...x, answer: a.choice } : x)) }, error: null };
}

// ---- Carrying them out ----

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const RIVAL_MAX = (tuningJson as unknown as { rival: { maxRivalry: number } }).rival.maxRivalry;

function moodFor(traits: readonly string[], e: Extract<DecisionEffect, { kind: 'moodAll' }>): number {
  for (const [trait, v] of Object.entries(e.byTrait ?? {})) if (traits.includes(trait)) return v;
  return e.amount;
}

interface Applied { state: GameState; events: WeekEvent[]; hype: number }

function apply(d: Decision, effects: readonly DecisionEffect[], r: Rng, acc: Applied, reasonKey: string): Applied {
  let { state, hype } = acc;
  const events = acc.events;
  const moodTo = (id: string | undefined, delta: (traits: readonly string[]) => number) => {
    const members = state.band.members.map((m) => {
      if (id !== undefined && m.id !== id) return m;
      const mood = clamp(m.mood + delta(m.traits), BAND_RULES.mood.min, BAND_RULES.mood.max);
      if (mood === m.mood) return m;
      events.push({ type: 'moodChange', memberId: m.id, from: m.mood, to: mood, reasonKey });
      return { ...m, mood };
    });
    state = { ...state, band: { ...state.band, members } };
  };
  for (const e of effects) {
    switch (e.kind) {
      case 'cash': state = { ...state, cash: state.cash + e.amount }; break;
      case 'hype': hype += e.amount; break;
      case 'mood': if (d.memberId !== undefined) moodTo(d.memberId, () => e.amount); break;
      case 'moodAll': moodTo(undefined, (traits) => moodFor(traits, e)); break;
      case 'chemistry': {
        const chemistry = clamp(state.band.chemistry + e.amount, 0, 100);
        state = { ...state, band: { ...state.band, chemistry } };
        break;
      }
      case 'rivalry': {
        // g35: a rival stunt answered with a spat (or a kindness) moves the rivalry; the stunt that made it saved the rival
        const rival = state.rival;
        if (rival) state = { ...state, rival: { ...rival, level: clamp(rival.level + e.amount, 0, RIVAL_MAX) } };
        break;
      }
      case 'flag': state = { ...state, decisionFlags: { ...(state.decisionFlags ?? {}), [e.flag]: true } }; break;
      case 'chance': {
        const hit = r() < e.chance;
        ({ state, hype } = apply(d, hit ? e.then : e.otherwise, r, { state, events, hype }, reasonKey));
        break;
      }
    }
  }
  return { state, events, hype };
}

/** Carries out one decision's choice: the state after it and what happened. Chances come from streamFor(s, 'decision', id). */
/** Where the hype and mood changes say they came from; the label promo keeps its g14 wording. */
export interface ApplyOptions { hypeReason?: 'decision' | 'label'; moodReasonKey?: string }

export function applyDecision(s: GameState, d: Decision, choiceId: string, opts: ApplyOptions = {}): { state: GameState; events: WeekEvent[] } {
  const choice = d.choices.find((c) => c.id === choiceId) ?? d.choices.find((c) => c.id === d.defaultChoice)!;
  const r = streamFor(s, 'decision', d.id);
  const out = apply(d, choice.effects, r, { state: s, events: [], hype: 0 }, opts.moodReasonKey ?? `decisions.kinds.${d.kind}.headline`);
  let state = out.state;
  const events = out.events;
  const from = state.band.hype;
  const to = clamp(from + out.hype, 0, 100);
  if (to !== from) {
    state = { ...state, band: { ...state.band, hype: to } };
    events.push({ type: 'hypeChange', from, to, reason: opts.hypeReason ?? 'decision' });
  }
  return { state, events };
}

/** True when a decision is carried out at the end of this week. */
export const isDue = (s: Pick<GameState, 'week'>, d: Decision): boolean => d.answer !== undefined || s.week >= d.answerBy;

/**
 * End of week: every answered decision, and every one whose answer-by week this is, is carried out (no answer
 * means the default) and leaves the inbox. The rest wait.
 */
export function resolveDecisions(s: GameState): { state: GameState; events: WeekEvent[] } {
  const all = s.decisions ?? [];
  if (all.length === 0) return { state: s, events: [] };
  const due = all.filter((d) => isDue(s, d));
  if (due.length === 0) return { state: s, events: [] };
  const left = all.filter((d) => !isDue(s, d));
  let state: GameState = { ...s, decisions: left };
  if (left.length === 0) { const { decisions: _gone, ...rest } = state; state = rest; }
  const events: WeekEvent[] = [];
  for (const d of due) {
    const choice = d.answer ?? d.defaultChoice;
    events.push({ type: 'decisionResolved', decisionId: d.id, kind: d.kind, choice, defaulted: d.answer === undefined, ...(d.vars ? { vars: d.vars } : {}) });
    const done = applyDecision(state, d, choice);
    state = done.state;
    events.push(...done.events);
  }
  return { state, events };
}

