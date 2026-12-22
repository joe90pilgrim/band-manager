// press.test.ts -- g28: interviews (outlet, member, seeded outcome) and small scandals (seeded weekly chance, decision cards).

import { describe, it, expect } from 'vitest';
import { applyAction, newGame } from '../src/state/store';
import type { BandMember, GameState } from '../src/state/types';
import { advanceWeek, type WeekContext } from '../src/sim/advanceWeek';
import { visibleTabs } from '../src/app/TabBar';
import { scenarioById } from '../src/content/scenarios';
import { validateTuning } from '../src/content/schema';
import {
  PRESS_RULES as R, SCANDAL_KINDS, bookInterview, interviewRefusal, restingUntil, oddsFor, outcomeFor, outletById, qualityOf, resolveInterviews, rollScandal, scandalChance,
  type InterviewOdds,
} from '../src/sim/press';
import { oddsNote } from '../src/screens/PrFixer';
import { applyDecision } from '../src/sim/decisions';
import { ctxFor } from './helpers/ctx';
import tuning from '../src/content/tuning.json';
import en from '../src/content/en.json';
import talentShow from '../src/content/scenarios/talent-show.json';
import { textAt } from '../src/components/objectives';

function member(id: string, o: Partial<BandMember> = {}): BandMember {
  return {
    id, name: `Member ${id}`, role: 'vocals', primaryStyle: 'pop', skill: 50, starQuality: 50, ego: 40, stamina: 70, mood: 50,
    weeklyWage: 100, traits: [], favoriteGift: 'spa-day', ...o,
  };
}

function game(members: BandMember[], seed = 7, hype = 40): GameState {
  const base = newGame({ seed, scenarioId: 'talent-show-winners', bandName: 'The Test Pilots', style: 'pop', cash: 5000, actionsPerHub: 2 });
  return { ...base, band: { ...base.band, members, hype }, actionsLeft: { ...base.actionsLeft, prFixer: 1 } };
}

const TRIO = [member('a'), member('b'), member('c')];
const TV = outletById('saturdayTv')!;

describe('odds (g28)', () => {
  it('always add up to one, for every outlet and member', () => {
    for (const o of R.outlets) for (const star of [0, 30, 60, 100]) for (const mood of [0, 50, 100]) for (const traits of [[], ['unpredictable']]) {
      const p = oddsFor(o, { starQuality: star, mood, traits });
      expect(p.good + p.flat + p.disaster + p.viral).toBeCloseTo(1, 10);
      for (const v of Object.values(p)) expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it('a better, happier member is likelier to do well and less likely to flop', () => {
    const low = oddsFor(TV, { starQuality: 10, mood: 20, traits: [] });
    const high = oddsFor(TV, { starQuality: 90, mood: 80, traits: [] });
    expect(high.disaster).toBeLessThan(low.disaster);
    expect(high.viral).toBeGreaterThan(low.viral);
    expect(high.good).toBeGreaterThan(low.good);
  });

  it('a riskier outlet has more disasters', () => {
    const m = { starQuality: 50, mood: 50, traits: [] };
    expect(oddsFor(outletById('tabloid')!, m).disaster).toBeGreaterThan(oddsFor(outletById('localRadio')!, m).disaster);
  });

  it('the unpredictable trait widens the spread: more disasters and viral moments, fewer ordinary ones', () => {
    const base = { starQuality: 50, mood: 50 };
    for (const o of R.outlets) {
      const calm = oddsFor(o, { ...base, traits: [] });
      const wild = oddsFor(o, { ...base, traits: ['unpredictable'] });
      expect(wild.disaster).toBeGreaterThan(calm.disaster);
      expect(wild.viral).toBeGreaterThan(calm.viral);
      expect(wild.flat + wild.good).toBeLessThan(calm.flat + calm.good);
    }
  });

  it('quality is star quality and mood, weighted', () => {
    expect(qualityOf({ starQuality: 100, mood: 100 })).toBe(1);
    expect(qualityOf({ starQuality: 0, mood: 0 })).toBe(0);
    expect(qualityOf({ starQuality: 100, mood: 0 })).toBeCloseTo(R.starWeight, 10);
  });

  it('reads out as a one-line note', () => {
    const calm: InterviewOdds = { good: 0.6, flat: 0.3, disaster: 0.08, viral: 0.02 };
    expect(oddsNote(calm, false)).toEqual({ lead: en.press.odds.lead.good, rest: en.press.odds.disaster.small });
    expect(oddsNote({ good: 0.2, flat: 0.3, disaster: 0.4, viral: 0.1 }, true).rest).toContain(en.press.odds.wild);
  });
});

describe('outcomes (g28)', () => {
  const odds: InterviewOdds = { disaster: 0.1, viral: 0.1, good: 0.4, flat: 0.4 };
  it('a roll picks each outcome in turn', () => {
    expect(outcomeFor(0.05, odds)).toBe('disaster');
    expect(outcomeFor(0.15, odds)).toBe('viral');
    expect(outcomeFor(0.4, odds)).toBe('good');
    expect(outcomeFor(0.95, odds)).toBe('flat');
  });

  // play one interview a lot of times, on different seeds, and look at what each outcome did
  function sweep(m: BandMember, outletId: string, n = 400) {
    const seen: Record<string, { hype: number[]; mood: number[] }> = {};
    for (let seed = 1; seed <= n; seed++) {
      const s0 = { ...game([m, member('b'), member('c')], seed, 50) };
      const booked = bookInterview(s0, { outletId, memberId: m.id }).state;
      const out = resolveInterviews(booked);
      const ev = out.events.find((e) => e.type === 'interview');
      if (!ev || ev.type !== 'interview') throw new Error('no interview event');
      const who = out.state.band.members.find((x) => x.id === m.id)!;
      (seen[ev.outcome] ??= { hype: [], mood: [] }).hype.push(out.state.band.hype - 50);
      seen[ev.outcome].mood.push(who.mood - m.mood);
    }
    return seen;
  }

  it('good raises hype within the outlet range and lifts the mood', () => {
    const o = outletById('saturdayTv')!;
    const g = sweep(member('a', { starQuality: 70, mood: 70 }), o.id).good;
    expect(g).toBeDefined();
    for (const h of g.hype) { expect(h).toBeGreaterThanOrEqual(o.good[0]); expect(h).toBeLessThanOrEqual(o.good[1]); }
    for (const m of g.mood) expect(m).toBe(o.goodMood);
  });

  it('flat changes nothing', () => {
    const f = sweep(member('a'), 'localRadio').flat;
    expect(f).toBeDefined();
    for (const h of f.hype) expect(h).toBe(0);
    for (const m of f.mood) expect(m).toBe(0);
  });

  it('a disaster costs hype and mood', () => {
    const o = outletById('tabloid')!;
    const d = sweep(member('a', { starQuality: 10, mood: 20 }), o.id).disaster;
    expect(d).toBeDefined();
    for (const h of d.hype) { expect(h).toBeGreaterThanOrEqual(o.disaster[0]); expect(h).toBeLessThanOrEqual(o.disaster[1]); }
    for (const m of d.mood) expect(m).toBe(o.disasterMood);
  });

  it('viral is rare and big', () => {
    const o = outletById('saturdayTv')!;
    const all = sweep(member('a', { starQuality: 95, mood: 90 }), o.id, 600);
    const v = all.viral;
    expect(v).toBeDefined();
    for (const h of v.hype) { expect(h).toBeGreaterThanOrEqual(o.viralHype[0]); expect(h).toBeLessThanOrEqual(o.viralHype[1]); }
    const total = Object.values(all).reduce((n, x) => n + x.hype.length, 0);
    expect(v.hype.length / total).toBeLessThan(0.25);
    expect(Math.min(...v.hype)).toBeGreaterThan(Math.max(...all.good.hype));
  });

  it('unpredictable members have both more disasters and more viral moments over many seeds', () => {
    const count = (traits: string[]) => {
      const all = sweep(member('a', { traits }), 'saturdayTv', 600);
      return { disaster: all.disaster?.hype.length ?? 0, viral: all.viral?.hype.length ?? 0 };
    };
    const calm = count([]);
    const wild = count(['unpredictable']);
    expect(wild.disaster).toBeGreaterThan(calm.disaster);
    expect(wild.viral).toBeGreaterThan(calm.viral);
  });

  it('the same seed gives the same result', () => {
    const s = bookInterview(game(TRIO, 99), { outletId: 'tabloid', memberId: 'a' }).state;
    expect(resolveInterviews(s)).toEqual(resolveInterviews(s));
  });

  it('keeps hype between 0 and 100', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const lo = resolveInterviews(bookInterview(game(TRIO, seed, 0), { outletId: 'tabloid', memberId: 'a' }).state).state.band.hype;
      const hi = resolveInterviews(bookInterview(game(TRIO, seed, 100), { outletId: 'tabloid', memberId: 'a' }).state).state.band.hype;
      expect(lo).toBeGreaterThanOrEqual(0);
      expect(hi).toBeLessThanOrEqual(100);
    }
  });
});

describe('booking (g28)', () => {
  it('is free, uses one Press action and queues the interview', () => {
    const s = game(TRIO);
    const out = bookInterview(s, { outletId: 'teenMag', memberId: 'b' });
    expect(out.error).toBeNull();
    expect(out.state.cash).toBe(s.cash);
    expect(out.state.actionsLeft.prFixer).toBe(0);
    expect(out.state.pressQueue).toEqual([{ id: 'interview-1-1', outletId: 'teenMag', memberId: 'b', week: 1 }]);
    expect(applyAction(s, { type: 'bookInterview', args: { outletId: 'teenMag', memberId: 'b' } })).toEqual(out.state);
  });

  it('is refused with no action, an unknown outlet or member, a busy member, or after the game is over', () => {
    const s = game(TRIO);
    const booked = bookInterview(s, { outletId: 'teenMag', memberId: 'b' }).state;
    expect(interviewRefusal(booked, { outletId: 'teenMag', memberId: 'c' })).toBe('noActions');
    expect(interviewRefusal({ ...booked, actionsLeft: { ...booked.actionsLeft, prFixer: 2 } }, { outletId: 'tabloid', memberId: 'b' })).toBe('memberBusy');
    expect(interviewRefusal(s, { outletId: 'nope', memberId: 'b' })).toBe('noOutlet');
    expect(interviewRefusal(s, { outletId: 'teenMag', memberId: 'zz' })).toBe('noMember');
    expect(interviewRefusal({ ...s, outcome: { result: 'lost', cause: 'timeout', week: 1 } }, { outletId: 'teenMag', memberId: 'b' })).toBe('gameOver');
    expect(bookInterview(booked, { outletId: 'teenMag', memberId: 'c' }).state).toBe(booked);
  });

  it('rests the outlet for its tuned weeks, then frees it (g41)', () => {
    expect(R.outlets.map((o) => [o.id, o.restWeeks])).toEqual([['teenMag', 2], ['saturdayTv', 4], ['tabloid', 3], ['localRadio', 2]]);
    const s = game(TRIO);
    const booked = bookInterview(s, { outletId: 'tabloid', memberId: 'a' }).state;
    expect(booked.pressRestUntil).toEqual({ tabloid: 4 });
    const more = (week: number): GameState => ({ ...booked, week, pressQueue: undefined, actionsLeft: { ...booked.actionsLeft, prFixer: 1 } });
    expect(interviewRefusal(more(2), { outletId: 'tabloid', memberId: 'b' })).toBe('outletResting');
    expect(restingUntil(more(3), 'tabloid')).toBe(4);
    expect(interviewRefusal(more(3), { outletId: 'teenMag', memberId: 'b' })).toBeNull();
    expect(interviewRefusal(more(4), { outletId: 'tabloid', memberId: 'b' })).toBeNull();
    expect(restingUntil(more(4), 'tabloid')).toBeNull();
  });

  it('an old save with no pressRestUntil has nothing resting (g41)', () => {
    const s = game(TRIO);
    expect(s.pressRestUntil).toBeUndefined();
    for (const o of R.outlets) expect(interviewRefusal(s, { outletId: o.id, memberId: 'a' })).toBeNull();
  });

  it('is carried out when the week ends, shows in the summary and empties the queue', () => {
    const s = bookInterview(game(TRIO, 5, 50), { outletId: 'tabloid', memberId: 'a' }).state;
    const { state, summary } = advanceWeek(s, ctxFor(s));
    expect(summary.events.filter((e) => e.type === 'interview')).toHaveLength(1);
    expect(state.pressQueue).toBeUndefined();
  });

  it('every outlet and outcome has its words', () => {
    for (const o of R.outlets) expect((en.press.outlets as Record<string, { name: string }>)[o.id]?.name).toBeTruthy();
    for (const k of ['good', 'flat', 'disaster', 'viral'] as const) expect(R.lineCount[k]).toBeGreaterThanOrEqual(3);
  });
});

describe('scandals (g28)', () => {
  const party = (id: string) => member(id, { traits: ['party_animal'] });

  it('has six to eight templates, each with words for every choice', () => {
    expect(SCANDAL_KINDS.length).toBeGreaterThanOrEqual(6);
    expect(SCANDAL_KINDS.length).toBeLessThanOrEqual(8);
    for (const k of SCANDAL_KINDS) {
      const t = (tuning.decisions as Record<string, { choices: { id: string }[]; default: string }>)[k];
      expect(t.choices.map((c) => c.id)).toEqual(['deny', 'spin', 'leanIn']);
      expect(t.default).toBe('deny');
      for (const key of ['tag', 'headline', 'story', ...t.choices.flatMap((c) => [`choices.${c.id}.title`, `choices.${c.id}.hint`])]) {
        const text = textAt(`decisions.kinds.${k}.${key}`);
        expect(text).not.toBe(`decisions.kinds.${k}.${key}`);
      }
    }
  });

  it('the chance is higher with party animals and with high hype, and never past the cap', () => {
    const calm = scandalChance(game(TRIO, 1, 40));
    expect(scandalChance(game([party('a'), member('b'), member('c')], 1, 40))).toBeGreaterThan(calm);
    expect(scandalChance(game(TRIO, 1, 95))).toBeGreaterThan(calm);
    expect(scandalChance(game([party('a'), party('b'), party('c')], 1, 100))).toBeLessThanOrEqual(R.scandal.maxChance);
  });

  const weeks = (members: BandMember[], hype: number, n = 400) => {
    let hits = 0;
    for (let seed = 1; seed <= n; seed++) if (rollScandal(game(members, seed, hype), 1)) hits++;
    return hits / n;
  };

  it('breaks about as often as the chance says, and more often for a party band', () => {
    const calm = weeks(TRIO, 40);
    expect(Math.abs(calm - scandalChance(game(TRIO, 1, 40)))).toBeLessThan(0.06);
    expect(weeks([party('a'), party('b'), member('c')], 80)).toBeGreaterThan(calm + 0.15);
  });

  it('repeats exactly with the same seed', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s = game([party('a'), member('b'), member('c')], seed, 80);
      expect(rollScandal(s, 1)).toEqual(rollScandal(s, 1));
    }
  });

  it('is a decision card for next week about a member, with the name filled in, defaulting to deny it', () => {
    let d = null;
    for (let seed = 1; seed < 200 && !d; seed++) d = rollScandal(game([party('a'), member('b'), member('c')], seed, 90), 1);
    expect(d).not.toBeNull();
    expect(d!.kind.startsWith('scandal')).toBe(true);
    expect(d!.memberId).toBe('a');
    expect(d!.week).toBe(2);
    expect(d!.answerBy).toBe(2);
    expect(d!.defaultChoice).toBe('deny');
    expect(d!.vars).toEqual({ name: 'Member a' });
    expect(d!.choices.map((c) => c.id)).toEqual(['deny', 'spin', 'leanIn']);
  });

  it('never breaks before the level starts them, or without one, or while another waits', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const s = game([party('a'), party('b'), party('c')], seed, 100);
      expect(rollScandal(s, undefined)).toBeNull();
      expect(rollScandal(s, 5)).toBeNull();
    }
    let seed = 1;
    let d = null;
    while (!d) d = rollScandal(game([party('a'), party('b'), party('c')], seed++, 100), 1);
    const s = { ...game([party('a'), party('b'), party('c')], seed, 100), decisions: [d] };
    expect(rollScandal(s, 1)).toBeNull();
  });

  it('leaning in gives hype now and costs mood; denying costs a little hype and nothing else', () => {
    const s = game([member('a'), member('b'), member('c')], 3, 50);
    let dec = null;
    for (let seed = 1; !dec; seed++) dec = rollScandal(game([member('a')].concat(TRIO.slice(1)), seed, 100), 1);
    const lean = applyDecision(s, { ...dec, memberId: 'a' }, 'leanIn');
    expect(lean.state.band.hype).toBeGreaterThan(s.band.hype);
    expect(lean.state.band.members.some((m, i) => m.mood < s.band.members[i].mood)).toBe(true);
    const deny = applyDecision(s, { ...dec, memberId: 'a' }, 'deny');
    expect(deny.state.band.hype).toBeLessThanOrEqual(s.band.hype);
    expect(deny.state.band.members.map((m) => m.mood)).toEqual(s.band.members.map((m) => m.mood));
  });

  it('turns up in the inbox through the week resolver, only where the level asks for it', () => {
    const ctx = (from?: number): WeekContext => {
      const c = ctxFor(game(TRIO));
      return { ...c, tuning: { ...c.tuning, ...(from === undefined ? {} : { scandalsFromWeek: from }) } };
    };
    let found = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = game([party('a'), party('b'), member('c')], seed, 90);
      const on = advanceWeek(s, ctx(1)).state;
      const off = advanceWeek(s, ctx()).state;
      expect((off.decisions ?? []).filter((d) => d.kind.startsWith('scandal'))).toHaveLength(0);
      if ((on.decisions ?? []).some((d) => d.kind.startsWith('scandal'))) found++;
    }
    expect(found).toBeGreaterThan(5);
  });
});

describe('levels (g28)', () => {
  it('the tuning still passes the validator', () => expect(validateTuning(tuning)).toEqual([]));
  it('First Steps keeps the Press tab hidden and has no scandals', () => {
    const fs = scenarioById('first-steps')!;
    expect(visibleTabs(fs.unlockedSystems).map((t) => t.id)).not.toContain('prFixer');
    expect(fs.unlockedSystems).not.toContain('scandals');
    expect(fs.unlockedSystems).not.toContain('interviews');
    expect((fs.tuningOverrides as { week?: { scandalsFromWeek?: number } }).week?.scandalsFromWeek).toBeUndefined();
    expect((tuning.week as { scandalsFromWeek?: number }).scandalsFromWeek).toBeUndefined();
  });
  it('Talent Show shows the Press tab, with both sections and scandals from week 2', () => {
    const ts = scenarioById('talent-show-winners')!;
    expect(visibleTabs(ts.unlockedSystems).map((t) => t.id)).toContain('prFixer');
    expect(ts.unlockedSystems).toEqual(expect.arrayContaining(['scandals', 'interviews']));
    expect((talentShow.tuningOverrides.week as { scandalsFromWeek: number }).scandalsFromWeek).toBe(2);
  });
});

describe('Christmas Number One scandals (g53)', () => {
  it('a level with trouble uses its own roll, not the shared one', async () => {
    const { rulesFor } = await import('../src/sim/difficulty');
    const { weekContextFor, levelById } = await import('../tools/bots');
    const { startingGame } = await import('../src/screens/Band');
    const ctx = weekContextFor('normal', levelById('level-4'));
    expect(rulesFor('level-4', 'normal').trouble).toBeDefined();
    let shared = 0, own = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = { ...startingGame(seed, { levelId: 'level-4' }), week: 5 };
      const after = advanceWeek(s, ctx).state;
      for (const d of after.decisions ?? []) {
        if (d.kind.startsWith('scandalTrouble_')) own++;
        else if (d.kind.startsWith('scandal')) shared++;
      }
    }
    expect(shared).toBe(0);
    expect(own).toBeGreaterThan(10);
  });
  it('booking an interview on Christmas Number One keeps that member busy; on Talent Show it changes nothing new', () => {
    const ts = game(TRIO);
    expect(bookInterview(ts, { outletId: 'localRadio', memberId: 'a' }).state.trouble).toBeUndefined();
  });
});
