// decisions.test.ts -- g22: the decision inbox. Making decisions from templates, answering, the default on expiry,
// every effect kind, seeded chances, the week step, and the content checks.

import { describe, it, expect } from 'vitest';
import tuning from '../src/content/tuning.json';
import en from '../src/content/en.json';
import { newGame } from '../src/state/store';
import type { BandMember, Decision, GameState } from '../src/state/types';
import { advanceWeek } from '../src/sim/advanceWeek';
import {
  addDecision, answerDecision, applyDecision, createDecision, resolveDecisions, unansweredCount, waitingDecisions,
  type DecisionTemplates,
} from '../src/sim/decisions';
import { validateDecisionTemplates, validateDecisionText } from '../src/content/schema';
import { ctxFor } from './helpers/ctx';

function member(id: string, traits: string[] = []): BandMember {
  return {
    id, name: `Member ${id}`, role: 'guitar', primaryStyle: 'rock', skill: 60, starQuality: 50, ego: 40, stamina: 70, mood: 60,
    weeklyWage: 100, traits, favoriteGift: 'spa-day',
  };
}

function game(): GameState {
  const base = newGame({ seed: 7, scenarioId: 'first-steps', bandName: 'The Deciders', style: 'rock', cash: 5000, actionsPerHub: 2 });
  return { ...base, week: 5, band: { ...base.band, members: [member('a'), member('b', ['sellout']), member('c', ['purist'])], hype: 40, chemistry: 50 } };
}

const TEMPLATES: DecisionTemplates = {
  scandal: {
    answerWeeks: 2,
    default: 'deny',
    choices: [
      { id: 'deny', effects: [{ kind: 'mood', amount: -10 }] },
      { id: 'spin', effects: [{ kind: 'cash', amount: 'cost' }, { kind: 'chance', chance: 0.6, then: [{ kind: 'hype', amount: 8 }], otherwise: [{ kind: 'hype', amount: -4 }] }] },
      { id: 'lean', effects: [{ kind: 'hype', amount: 6 }, { kind: 'chemistry', amount: -5 }, { kind: 'flag', flag: 'leanedIn' }] },
    ],
  },
};

const scandal = (s: GameState, id = 'scandal-1'): Decision =>
  createDecision(s, { kind: 'scandal', id, params: { cost: -300 }, memberId: 'a' }, TEMPLATES);

describe('making and answering decisions', () => {
  it('fills a template: numbers from params, deadline from answerWeeks', () => {
    const d = scandal(game());
    expect(d).toMatchObject({ kind: 'scandal', week: 5, answerBy: 7, defaultChoice: 'deny', memberId: 'a' });
    expect(d.choices[1].effects[0]).toEqual({ kind: 'cash', amount: -300 });
    expect(() => createDecision(game(), { kind: 'scandal', id: 'x' }, TEMPLATES)).toThrow(/cost/);
    expect(() => createDecision(game(), { kind: 'nope', id: 'x' }, TEMPLATES)).toThrow(/unknown/);
  });

  it('answers can change until the week ends; bad answers are refused', () => {
    const s = addDecision(game(), scandal(game()));
    expect(unansweredCount(s)).toBe(1);
    const a = answerDecision(s, { id: 'scandal-1', choice: 'spin' });
    expect(a.error).toBeNull();
    expect(unansweredCount(a.state)).toBe(0);
    expect(answerDecision(a.state, { id: 'scandal-1', choice: 'lean' }).state.decisions![0].answer).toBe('lean');
    expect(answerDecision(s, { id: 'scandal-1', choice: 'run' }).error).toBe('badChoice');
    expect(answerDecision(s, { id: 'gone', choice: 'spin' }).error).toBe('noDecision');
    expect(s.decisions![0].answer).toBeUndefined();   // inputs never change
  });

  it('lists the inbox by deadline', () => {
    let s = addDecision(game(), scandal(game(), 'late'));
    s = addDecision(s, { ...scandal(game(), 'soon'), answerBy: 5 });
    expect(waitingDecisions(s).map((d) => d.id)).toEqual(['soon', 'late']);
  });
});

describe('end of week', () => {
  it('an unanswered decision waits until its deadline, then takes its default', () => {
    const s = addDecision(game(), scandal(game()));
    const early = resolveDecisions(s);
    expect(early.state).toBe(s);
    const due = resolveDecisions({ ...s, week: 7 });
    expect(due.state.decisions).toBeUndefined();
    expect(due.events[0]).toEqual({ type: 'decisionResolved', decisionId: 'scandal-1', kind: 'scandal', choice: 'deny', defaulted: true });
    expect(due.state.band.members[0].mood).toBe(50);
  });

  it('an answered decision is carried out the week it is answered', () => {
    const s = answerDecision(addDecision(game(), scandal(game())), { id: 'scandal-1', choice: 'lean' }).state;
    const out = resolveDecisions(s);
    expect(out.events[0]).toMatchObject({ type: 'decisionResolved', choice: 'lean', defaulted: false });
    expect(out.state.band.hype).toBe(46);
  });

  it('runs in the week step: the default happens when the deadline week ends', () => {
    let s = addDecision(game(), { ...scandal(game()), answerBy: 5 });
    const out = advanceWeek(s, ctxFor(s));
    expect(out.summary.events.some((e) => e.type === 'decisionResolved' && e.defaulted)).toBe(true);
    expect(out.state.decisions).toBeUndefined();
    s = addDecision(game(), scandal(game()));
    expect(advanceWeek(s, ctxFor(s)).state.decisions).toHaveLength(1);
  });
});

describe('each effect kind', () => {
  const one = (effects: Decision['choices'][0]['effects']) => {
    const s = game();
    const d: Decision = { id: 'd', kind: 'scandal', week: 5, answerBy: 5, choices: [{ id: 'x', effects }, { id: 'y', effects: [] }], defaultChoice: 'x', memberId: 'b' };
    return applyDecision(s, d, 'x');
  };
  it('cash', () => expect(one([{ kind: 'cash', amount: -300 }]).state.cash).toBe(4700));
  it('hype, clamped, with a hype event', () => {
    const out = one([{ kind: 'hype', amount: 80 }]);
    expect(out.state.band.hype).toBe(100);
    expect(out.events).toContainEqual({ type: 'hypeChange', from: 40, to: 100, reason: 'decision' });
  });
  it('one member\'s mood', () => expect(one([{ kind: 'mood', amount: -10 }]).state.band.members.map((m) => m.mood)).toEqual([60, 50, 60]));
  it('every member\'s mood, by trait', () =>
    expect(one([{ kind: 'moodAll', amount: -4, byTrait: { sellout: 0, purist: -8 } }]).state.band.members.map((m) => m.mood)).toEqual([56, 60, 52]));
  it('chemistry', () => expect(one([{ kind: 'chemistry', amount: -5 }]).state.band.chemistry).toBe(45));
  it('a flag', () => expect(one([{ kind: 'flag', flag: 'leanedIn' }]).state.decisionFlags).toEqual({ leanedIn: true }));
  it('a certain chance takes "then", an impossible one "otherwise"', () => {
    expect(one([{ kind: 'chance', chance: 1, then: [{ kind: 'cash', amount: 1 }], otherwise: [{ kind: 'cash', amount: -1 }] }]).state.cash).toBe(5001);
    expect(one([{ kind: 'chance', chance: 0, then: [{ kind: 'cash', amount: 1 }], otherwise: [{ kind: 'cash', amount: -1 }] }]).state.cash).toBe(4999);
  });
});

describe('seeded chances', () => {
  const spin = (seed: number, week: number) => {
    const s = { ...game(), seed, week };
    return resolveDecisions(answerDecision(addDecision(s, scandal(s)), { id: 'scandal-1', choice: 'spin' }).state).state.band.hype;
  };
  it('repeat with the same seed', () => {
    for (let w = 1; w < 20; w++) expect(spin(99, w)).toBe(spin(99, w));
  });
  it('land both ways across weeks, at roughly the chance', () => {
    const hits = Array.from({ length: 200 }, (_, w) => spin(99, w + 1)).filter((h) => h === 48).length;
    expect(hits).toBeGreaterThan(90);
    expect(hits).toBeLessThan(150);
  });
});

describe('content', () => {
  it('tuning.json templates and en.json words pass the validators and match up', () => {
    expect(validateDecisionTemplates(tuning.decisions)).toEqual([]);
    expect(validateDecisionText(en.decisions.kinds, tuning.decisions)).toEqual([]);
  });
  it('catch a bad template and missing words', () => {
    expect(validateDecisionTemplates({ x: { answerWeeks: 1, default: 'z', choices: [{ id: 'a', effects: [] }] } }).length).toBeGreaterThan(0);
    expect(validateDecisionTemplates({ x: { answerWeeks: 1, default: 'a', choices: [{ id: 'a', effects: [{ kind: 'fame', amount: 1 }] }, { id: 'b', effects: [] }] } }).length).toBeGreaterThan(0);
    expect(validateDecisionText({}, TEMPLATES)).toContain('decisions.kinds.scandal: no words for this decision');
  });
  it('the label promo template matches the g14 numbers for every label', () => {
    for (const id of ['rustbucket', 'voltage', 'megacorp'] as const) {
      const p = tuning.labels[id].promo;
      const d = createDecision(game(), { kind: 'labelPromo', id, params: { hype: p.hype, refuseHype: -p.refuseHype } });
      expect(d.defaultChoice).toBe('accept');
      expect(d.answerBy).toBe(5);
      expect(d.choices[0].effects).toEqual([{ kind: 'hype', amount: p.hype }, { kind: 'moodAll', amount: tuning.labels.promoMood.default, byTrait: { sellout: tuning.labels.promoMood.sellout, purist: tuning.labels.promoMood.purist } }]);
      expect(d.choices[1].effects).toEqual([{ kind: 'hype', amount: -p.refuseHype }]);
    }
  });
});
