// eventsDeck.ts -- g32: random backstage events with a choice attached, built on the decision inbox (spec 4.8).
//
// A level switches the deck on with the "events" unlock. Each week there is a seeded chance (tuning eventsDeck.weeklyChance)
// of one event. Only events whose conditions are met can be drawn, picked by weight, and one can't come back inside its
// cooldown. A level may add its own events in tuningOverrides.eventsDeck.extra. An event is just a decision: its choices use
// the decision effect kinds, and its words live in decisions.kinds.event_<id> (en.json, or the level's text file).
//
// Every draw comes from streamFor(state, 'events-deck', ...). Pure functions only.

import tuningJson from '../content/tuning.json';
import type { Decision, GameState } from '../state/types';
import type { ScenarioDefinition } from '../content/schema';
import { scenarioById } from '../content/scenarios';
import { intIn, streamFor } from '../state/rng';
import { createDecision, type DecisionTemplates, type TemplateEffect } from './decisions';
import { mergeTuning } from './difficulty';

/** The small fixed set of things an event can ask about. The first three are about one member. */
export type EventCondition =
  | { kind: 'trait'; trait: string }
  | { kind: 'moodBelow' | 'moodAbove'; value: number }
  | { kind: 'hypeBelow' | 'hypeAbove'; value: number }
  | { kind: 'cashBelow' | 'cashAbove'; value: number }
  | { kind: 'weeks'; from?: number; to?: number }
  | { kind: 'flagSet' | 'flagNotSet'; flag: string }
  | { kind: 'gigPlayed' };

export const MEMBER_CONDITIONS: readonly string[] = ['trait', 'moodBelow', 'moodAbove'];
export const EVENT_CONDITION_KINDS: readonly string[] = [
  ...MEMBER_CONDITIONS, 'hypeBelow', 'hypeAbove', 'cashBelow', 'cashAbove', 'weeks', 'flagSet', 'flagNotSet', 'gigPlayed',
];

export interface DeckEvent {
  id: string;
  weight: number;
  /** true: the event is about one member, picked from those who meet its member conditions */
  member?: boolean;
  when: EventCondition[];
  answerWeeks: number;
  default: string;
  choices: { id: string; effects: TemplateEffect[] }[];
}

export interface EventsDeck {
  weeklyChance: number;
  cooldownWeeks: number;
  events: DeckEvent[];
  /** a level's own events, added to the shared ones (same id: the level's wins) */
  extra: DeckEvent[];
}

/** The decision kind (and words key) for an event. */
export const eventKind = (id: string): string => `event_${id}`;

/** The deck for a level, or null when the level hasn't switched it on. A level's extras are added to the shared events. */
export function deckForScenario(scenario: ScenarioDefinition | undefined): EventsDeck | null {
  if (!scenario || !scenario.unlockedSystems.includes('events')) return null;
  const merged = mergeTuning(tuningJson as unknown as { eventsDeck: EventsDeck }, scenario.tuningOverrides ?? {}).eventsDeck;
  return merged;
}

export const deckFor = (s: Pick<GameState, 'scenarioId'>): EventsDeck | null => deckForScenario(scenarioById(s.scenarioId));

/** Every event the deck holds: the shared ones plus the level's extras. */
export function allEvents(deck: EventsDeck): DeckEvent[] {
  const extra = deck.extra ?? [];
  const mine = new Set(extra.map((e) => e.id));
  return [...deck.events.filter((e) => !mine.has(e.id)), ...extra];
}

export interface DrawContext {
  /** a gig was played in the week that has just ended */
  gigPlayed: boolean;
}

function met(c: EventCondition, s: GameState, ctx: DrawContext): boolean {
  switch (c.kind) {
    case 'hypeBelow': return s.band.hype < c.value;
    case 'hypeAbove': return s.band.hype > c.value;
    case 'cashBelow': return s.cash < c.value;
    case 'cashAbove': return s.cash > c.value;
    case 'weeks': return s.week >= (c.from ?? -Infinity) && s.week <= (c.to ?? Infinity);
    case 'flagSet': return !!s.decisionFlags?.[c.flag];
    case 'flagNotSet': return !s.decisionFlags?.[c.flag];
    case 'gigPlayed': return ctx.gigPlayed;
    default: return true;   // member conditions are checked per member
  }
}

function memberMeets(c: EventCondition, m: GameState['band']['members'][number]): boolean {
  switch (c.kind) {
    case 'trait': return m.traits.includes(c.trait);
    case 'moodBelow': return m.mood < c.value;
    case 'moodAbove': return m.mood > c.value;
    default: return true;
  }
}

/** The members an event could be about: those who meet all its member conditions. */
function candidates(e: DeckEvent, s: GameState) {
  const mc = e.when.filter((c) => MEMBER_CONDITIONS.includes(c.kind));
  return s.band.members.filter((m) => mc.every((c) => memberMeets(c, m)));
}

/** True when the event can be drawn this week: not in its cooldown, every condition met, and a member to be about. */
export function isEligible(e: DeckEvent, s: GameState, deck: EventsDeck, ctx: DrawContext): boolean {
  const last = s.eventsSeen?.[e.id];
  if (last !== undefined && s.week - last < deck.cooldownWeeks) return false;
  if (!e.when.every((c) => met(c, s, ctx))) return false;
  const mc = e.when.some((c) => MEMBER_CONDITIONS.includes(c.kind));
  return (e.member || mc) ? candidates(e, s).length > 0 : true;
}

/**
 * This week's event, if any: the state with the decision in the inbox and the event noted in eventsSeen, or the same
 * state when nothing happens. One chance a week; the event is picked by weight; the member by their own stream.
 */
export function drawEvent(s: GameState, deck: EventsDeck, ctx: DrawContext): { state: GameState; decision: Decision | null } {
  const r = streamFor(s, 'events-deck');
  if (!(r() < deck.weeklyChance)) return { state: s, decision: null };
  const pool = allEvents(deck).filter((e) => e.weight > 0 && isEligible(e, s, deck, ctx));
  if (pool.length === 0) return { state: s, decision: null };
  let roll = r() * pool.reduce((sum, e) => sum + e.weight, 0);
  const e = pool.find((x) => (roll -= x.weight) < 0) ?? pool[pool.length - 1];

  const kind = eventKind(e.id);
  const templates: DecisionTemplates = { [kind]: { answerWeeks: e.answerWeeks, default: e.default, choices: e.choices } };
  const id = `${kind}-${s.week}`;
  let decision: Decision;
  if (e.member) {
    const who = candidates(e, s);
    const m = who[intIn(streamFor(s, 'events-deck-member', e.id), 0, who.length - 1)];
    decision = createDecision(s, { kind, id, memberId: m.id, vars: { name: m.name } }, templates);
  } else decision = createDecision(s, { kind, id }, templates);

  const state: GameState = {
    ...s,
    decisions: [...(s.decisions ?? []).filter((x) => x.id !== decision.id), decision],
    eventsSeen: { ...(s.eventsSeen ?? {}), [e.id]: s.week },
  };
  return { state, decision };
}
