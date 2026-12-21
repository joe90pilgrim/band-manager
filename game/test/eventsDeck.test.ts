// eventsDeck.test.ts -- g32: the backstage events deck. Off by default, conditions, cooldown, seeding, level extras,
// the content checks, and First Steps / Talent Show playing exactly as they did before the deck existed.

import { withoutScore } from './helpers/score';
import { describe, it, expect } from 'vitest';
import tuning from '../src/content/tuning.json';
import en from '../src/content/en.json';
import talent from '../src/content/scenarios/talent-show.json';
import { newGame } from '../src/state/store';
import { startingGame } from '../src/screens/Band';
import { advanceWeek } from '../src/sim/advanceWeek';
import { allEvents, deckFor, deckForScenario, drawEvent, eventKind, isEligible, type DeckEvent, type EventsDeck } from '../src/sim/eventsDeck';
import { resolveDecisions } from '../src/sim/decisions';
import { validateDecisionText, validateEventsDeck, validateTuning } from '../src/content/schema';
import type { ScenarioDefinition } from '../src/content/schema';
import type { BandMember, GameState } from '../src/state/types';
import { ctxFor } from './helpers/ctx';

const member = (id: string, traits: string[] = [], mood = 60): BandMember => ({
  id, name: `Member ${id}`, role: 'guitar', primaryStyle: 'rock', skill: 60, starQuality: 50, ego: 40, stamina: 70, mood,
  weeklyWage: 100, traits, favoriteGift: 'spa-day',
});

function game(over: Partial<GameState> = {}): GameState {
  const base = newGame({ seed: 7, scenarioId: 'first-steps', bandName: 'The Deckers', style: 'rock', cash: 2000, actionsPerHub: 2 });
  return { ...base, week: 6, band: { ...base.band, members: [member('a'), member('b', ['purist']), member('c')], hype: 50, chemistry: 50 }, ...over };
}

const SHARED = tuning.eventsDeck as unknown as EventsDeck;
const always: EventsDeck = { ...SHARED, weeklyChance: 1 };
const ev = (id: string, over: Partial<DeckEvent> = {}): DeckEvent => ({
  id, weight: 1, when: [], answerWeeks: 1, default: 'ok',
  choices: [{ id: 'ok', effects: [{ kind: 'hype', amount: 1 }] }, { id: 'no', effects: [{ kind: 'hype', amount: -1 }] }], ...over,
});
const only = (events: DeckEvent[], extra: DeckEvent[] = []): EventsDeck => ({ weeklyChance: 1, cooldownWeeks: 5, events, extra });
const ctx = { gigPlayed: false };

describe('switched off', () => {
  it('First Steps and Talent Show have no deck', () => {
    expect(deckFor({ scenarioId: 'first-steps' })).toBeNull();
    expect(deckFor({ scenarioId: 'talent-show-winners' })).toBeNull();
    expect(deckFor({ scenarioId: 'nobody-knows' })).toBeNull();
  });
  it('a week on a level without the deck never adds an event, whatever the seed', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = game({ seed });
      const out = advanceWeek(s, ctxFor(s)).state;
      expect(out.eventsSeen).toBeUndefined();
      expect((out.decisions ?? []).some((d) => d.kind.startsWith('event_'))).toBe(false);
    }
  });
});

describe('the shared deck', () => {
  it('has 14 events, each with two or three choices and words', () => {
    expect(SHARED.events).toHaveLength(14);
    for (const e of SHARED.events) expect([2, 3]).toContain(e.choices.length);
    expect(validateEventsDeck(SHARED)).toEqual([]);
    const kinds = en.decisions.kinds as Record<string, { choices: Record<string, unknown> }>;
    for (const e of SHARED.events) {
      const words = kinds[eventKind(e.id)];
      expect(words, e.id).toBeDefined();
      for (const c of e.choices) expect(words.choices[c.id], `${e.id}.${c.id}`).toBeDefined();
    }
    const templates = Object.fromEntries(SHARED.events.map((e) => [eventKind(e.id), { answerWeeks: e.answerWeeks, default: e.default, choices: e.choices }]));
    expect(validateDecisionText(kinds, templates).filter((m) => m.includes('event_'))).toEqual([]);
  });
  it('tuning.json passes its checks, and a bad condition is caught', () => {
    expect(validateTuning(tuning)).toEqual([]);
    expect(validateEventsDeck({ ...SHARED, events: [ev('x', { when: [{ kind: 'moonPhase' } as never] })] }).length).toBeGreaterThan(0);
  });
  it('an event with no draw this week leaves the state alone', () => {
    const s = game();
    expect(drawEvent(s, { ...always, weeklyChance: 0 }, ctx).state).toBe(s);
  });
  it('draws a decision into the inbox that can be carried out', () => {
    const s = game();
    const { state, decision } = drawEvent(s, always, { gigPlayed: true });
    expect(decision).not.toBeNull();
    expect(state.decisions).toHaveLength(1);
    expect(state.eventsSeen?.[decision!.kind.replace('event_', '')]).toBe(s.week);
    expect(decision!.kind.startsWith('event_')).toBe(true);
    const later = { ...state, week: state.week + 1 };
    const done = resolveDecisions(later);
    expect(done.events.some((e) => e.type === 'decisionResolved')).toBe(true);
    expect(done.state.decisions).toBeUndefined();
  });
});

describe('conditions', () => {
  const only1 = (c: DeckEvent['when'], over: Partial<GameState> = {}) => isEligible(ev('x', { when: c }), game(over), only([]), ctx);
  it('hype and cash, above and below', () => {
    expect(only1([{ kind: 'hypeAbove', value: 40 }])).toBe(true);
    expect(only1([{ kind: 'hypeAbove', value: 60 }])).toBe(false);
    expect(only1([{ kind: 'hypeBelow', value: 60 }])).toBe(true);
    expect(only1([{ kind: 'cashBelow', value: 1000 }])).toBe(false);
    expect(only1([{ kind: 'cashAbove', value: 1000 }])).toBe(true);
  });
  it('week range', () => {
    expect(only1([{ kind: 'weeks', from: 6, to: 8 }])).toBe(true);
    expect(only1([{ kind: 'weeks', from: 7 }])).toBe(false);
    expect(only1([{ kind: 'weeks', to: 5 }])).toBe(false);
  });
  it('flags set and not set', () => {
    expect(only1([{ kind: 'flagSet', flag: 'f' }])).toBe(false);
    expect(only1([{ kind: 'flagNotSet', flag: 'f' }])).toBe(true);
    expect(only1([{ kind: 'flagSet', flag: 'f' }], { decisionFlags: { f: true } })).toBe(true);
    expect(only1([{ kind: 'flagNotSet', flag: 'f' }], { decisionFlags: { f: true } })).toBe(false);
  });
  it('a gig played', () => {
    const e = ev('x', { when: [{ kind: 'gigPlayed' }] });
    expect(isEligible(e, game(), only([]), { gigPlayed: false })).toBe(false);
    expect(isEligible(e, game(), only([]), { gigPlayed: true })).toBe(true);
  });
  it('a trait or mood needs a member who meets it, and the event is about that member', () => {
    expect(only1([{ kind: 'trait', trait: 'purist' }])).toBe(true);
    expect(only1([{ kind: 'trait', trait: 'unpredictable' }])).toBe(false);
    expect(only1([{ kind: 'moodBelow', value: 50 }])).toBe(false);
    const s = game();
    const trait = ev('t', { member: true, when: [{ kind: 'trait', trait: 'purist' }] });
    for (let seed = 1; seed <= 10; seed++) {
      const { decision } = drawEvent({ ...s, seed }, only([trait]), ctx);
      expect(decision?.memberId).toBe('b');
      expect(decision?.vars).toEqual({ name: 'Member b' });
    }
    const low = ev('l', { member: true, when: [{ kind: 'moodBelow', value: 50 }] });
    const sad = { ...s, band: { ...s.band, members: [member('a'), member('b', [], 30), member('c', [], 20)] } };
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) seen.add(drawEvent({ ...sad, seed }, only([low]), ctx).decision!.memberId!);
    expect([...seen].sort()).toEqual(['b', 'c']);
  });
  it('only events whose conditions are met can be drawn', () => {
    const deck = only([ev('no', { when: [{ kind: 'hypeAbove', value: 90 }] }), ev('yes')]);
    for (let seed = 1; seed <= 20; seed++) expect(drawEvent({ ...game(), seed }, deck, ctx).decision?.kind).toBe('event_yes');
    expect(drawEvent(game(), only([ev('no', { when: [{ kind: 'hypeAbove', value: 90 }] })]), ctx).decision).toBeNull();
  });
  it('picks by weight', () => {
    const deck = only([ev('light', { weight: 1 }), ev('heavy', { weight: 9 })]);
    let heavy = 0;
    for (let seed = 1; seed <= 200; seed++) if (drawEvent({ ...game(), seed }, deck, ctx).decision!.kind === 'event_heavy') heavy++;
    expect(heavy).toBeGreaterThan(150);
    expect(heavy).toBeLessThan(200);
  });
});

describe('cooldown', () => {
  const deck = only([ev('one')]);
  it('an event cannot come back inside its cooldown, and can once it has passed', () => {
    const s = game({ eventsSeen: { one: 4 } });          // cooldown 5: back from week 9
    for (const week of [5, 6, 8]) expect(drawEvent({ ...s, week }, deck, ctx).decision).toBeNull();
    expect(drawEvent({ ...s, week: 9 }, deck, ctx).decision?.kind).toBe('event_one');
  });
  it('drawing one notes the week, so the next week cannot repeat it', () => {
    const first = drawEvent(game(), deck, ctx).state;
    expect(first.eventsSeen).toEqual({ one: 6 });
    expect(drawEvent({ ...first, week: 7 }, deck, ctx).decision).toBeNull();
  });
});

describe('seeding', () => {
  it('the same seed draws the same events; the draws vary across seeds', () => {
    const run = (seed: number) => {
      let s: GameState = game({ seed });
      const kinds: string[] = [];
      for (let w = 6; w < 60; w++) {
        const r = drawEvent({ ...s, week: w }, SHARED, { gigPlayed: w % 2 === 0 });
        s = { ...r.state, week: w };
        kinds.push(r.decision ? `${w}:${r.decision.kind}:${r.decision.memberId ?? ''}` : `${w}:-`);
      }
      return kinds.join('|');
    };
    expect(run(11)).toBe(run(11));
    expect(run(11)).not.toBe(run(12));
  });
  it('the weekly chance is about what tuning says', () => {
    let hits = 0;
    for (let seed = 1; seed <= 400; seed++) if (drawEvent({ ...game(), seed }, { ...SHARED, cooldownWeeks: 0 }, { gigPlayed: true }).decision) hits++;
    expect(hits).toBeGreaterThan(80);
    expect(hits).toBeLessThan(160);   // 30% of 400 is 120
  });
});

describe('levels', () => {
  const level = (over: Record<string, unknown>, unlocks = ['events']): ScenarioDefinition =>
    ({ ...(talent as unknown as ScenarioDefinition), unlockedSystems: unlocks, tuningOverrides: over });
  it('a level without the events unlock gets no deck, even if it has extras', () => {
    expect(deckForScenario(level({ eventsDeck: { extra: [ev('mine')] } }, ['hiring']))).toBeNull();
  });
  it('a level with the unlock gets the shared 14', () => {
    const d = deckForScenario(level({}))!;
    expect(allEvents(d)).toHaveLength(14);
    expect(d.weeklyChance).toBe(0.3);
  });
  it('level extras are added to the shared deck, and can be drawn', () => {
    const d = deckForScenario(level({ eventsDeck: { extra: [ev('mine', { weight: 1000 })] } }))!;
    expect(allEvents(d)).toHaveLength(15);
    expect(allEvents(d).map((e) => e.id)).toContain('mine');
    expect(drawEvent(game(), { ...d, weeklyChance: 1 }, { gigPlayed: true }).decision?.kind).toBe('event_mine');
    expect(validateEventsDeck(d)).toEqual([]);
  });
  it('a level can change the chance without touching the events', () => {
    const d = deckForScenario(level({ eventsDeck: { weeklyChance: 0.5 } }))!;
    expect(d.weeklyChance).toBe(0.5);
    expect(d.events).toHaveLength(14);
  });
});

const hash = (s: string): number => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) % 4294967296; return h; };

describe('First Steps and Talent Show play as they did before the deck (hashes from before g32)', () => {
  // g42: re-taken once, because the rival chart now follows life curves (the weeks played are unchanged)
  const FINAL: [string, number, number, number][] = [
    ['first-steps', 12345, 24, 788188638], ['first-steps', 777, 24, 3707296568],
    ['talent-show-winners', 12345, 15, 3548982054], ['talent-show-winners', 777, 24, 3335974146],
  ];
  for (const [levelId, seed, weeks, h] of FINAL) {
    it(`${levelId} seed ${seed}`, () => {
      let s = startingGame(seed, { name: 'X', levelId });
      let w = 0;
      while (!s.outcome && w < 30) { s = advanceWeek(s, ctxFor(s)).state; w++; }
      expect({ w, hash: hash(JSON.stringify(withoutScore(s))) }).toEqual({ w: weeks, hash: h });
    });
  }
});
