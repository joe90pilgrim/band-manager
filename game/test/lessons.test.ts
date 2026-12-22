// lessons.test.ts -- g59: lessons on Final World Tour. The tests check the rules; the numbers they need are made up here or
// read from the rules, never copied from tuning.json.

import { describe, it, expect } from 'vitest';
import { startingGame } from '../src/screens/Band';
import en from '../src/content/en.json';
import tuning from '../src/content/tuning.json';
import worldText from '../src/content/scenarios/world-tour.en.json';
import { validateLessons } from '../src/content/schema';
import { advanceWeek } from '../src/sim/advanceWeek';
import { availableMembers, restMember } from '../src/sim/band';
import { rulesFor, rulesForState } from '../src/sim/difficulty';
import { bookGig } from '../src/sim/gigs';
import { bookLesson, closeGap, lessonRefusal, memberLessonRefusal, type LessonRules, type Teacher } from '../src/sim/lessons';
import type { LessonEvent, ShowPracticeEvent, WeekEvent } from '../src/sim/events';
import { applyAction } from '../src/state/store';
import type { BandMember, GameState } from '../src/state/types';
import { levelById, weekContextFor } from '../tools/bots';

const LEVEL = 'level-5';
const ctx = weekContextFor('normal', levelById(LEVEL));
const real = rulesFor(LEVEL, 'normal').lessons!;
/** made-up numbers, so these tests are about the rules */
const RULES: LessonRules = {
  on: true, actions: 1, stamina: 4, showShare: 0.1, snapWithin: 1,
  teachers: [
    { id: 'plain', price: 100, share: 0.2, mood: 0 },
    { id: 'dear', price: 900, share: 0.5, mood: 0 },
    { id: 'sting', price: 10, share: 0.5, mood: -10 },
  ],
};
const testCtx = { ...ctx, rules: { ...ctx.rules, lessons: RULES } };
const start = (seed = 7): GameState => startingGame(seed, { levelId: LEVEL });
const first = (s: GameState): BandMember => s.band.members[0];
const withMember = (s: GameState, id: string, over: Partial<BandMember>): GameState =>
  ({ ...s, band: { ...s.band, members: s.band.members.map((m) => (m.id === id ? { ...m, ...over } : m)) } });
const book = (s: GameState, teacherId: string, memberId = first(s).id) => bookLesson(s, { memberId, teacherId }, RULES);
const of = <T extends WeekEvent['type']>(events: readonly WeekEvent[], type: T) => events.filter((e): e is Extract<WeekEvent, { type: T }> => e.type === type);
const teacher = (id: string): Teacher => RULES.teachers.find((t) => t.id === id)!;

describe('closing the gap', () => {
  it('closes the given share each time, so it is quick at first and then slow', () => {
    let m = { skill: 20, peakSkill: 85 };
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) { m = { ...m, skill: closeGap(m, 0.25, 1) }; seen.push(Math.round(m.skill)); }
    expect(seen).toEqual([36, 48, 58, 64, 70]);
  });
  it('stops at their best and never passes it', () => {
    let m = { skill: 20, peakSkill: 85 };
    for (let i = 0; i < 60; i++) { m = { ...m, skill: closeGap(m, 0.25, 1) }; expect(m.skill).toBeLessThanOrEqual(85); }
    expect(m.skill).toBe(85);
    expect(closeGap({ skill: 90, peakSkill: 85 }, 0.5, 1)).toBe(90);
    expect(closeGap({ skill: 40 }, 0.5, 1)).toBe(40);
  });
});

describe('booking a lesson', () => {
  it('and a week off don\'t mix, whichever comes first (g60)', () => {
    const s = start();
    const id = first(s).id;
    const booked = book(s, 'plain').state;
    const rest = restMember(booked, { memberId: id }, ctx.rules!.band!);
    expect([rest.error, rest.state === booked]).toEqual(['lesson', true]);
    expect(restMember(booked, { memberId: s.band.members[1].id }, ctx.rules!.band!).error).toBeNull();
    expect(book(restMember(s, { memberId: id }, ctx.rules!.band!).state, 'plain').error).not.toBeNull();
  });
  it('takes the price, a Band action and a little stamina now, and gives the skill when the week ends', () => {
    const s = start();
    const before = first(s);
    const r = book(s, 'plain');
    expect(r.error).toBeNull();
    expect(r.state.cash).toBe(s.cash - 100);
    expect(r.state.actionsLeft.band).toBe(s.actionsLeft.band - 1);
    expect(first(r.state).stamina).toBe(before.stamina - 4);
    expect(first(r.state).skill).toBe(before.skill);
    const week = advanceWeek(r.state, testCtx);
    const to = closeGap(before, 0.2, 1);
    expect(first(week.state).skill).toBe(to);
    expect(of(week.summary.events, 'lesson')).toEqual<LessonEvent[]>([
      { type: 'lesson', memberId: before.id, teacherId: 'plain', from: before.skill, to, stage: 'veryRusty', moodDrop: false },
    ]);
    // it was for that week only
    expect(of(advanceWeek(week.state, testCtx).summary.events, 'lesson')).toEqual([]);
    expect(memberLessonRefusal(week.state, before.id, RULES)).toBeNull();
  });

  it('each teacher closes their own share, and only the stinging one costs mood', () => {
    const s = start();
    const m = first(s);
    const moodAfter = (id: string) => first(advanceWeek(book(s, id).state, testCtx).state).mood;
    const untaught = first(advanceWeek(s, testCtx).state).mood;
    for (const t of RULES.teachers) {
      const week = advanceWeek(book(s, t.id).state, testCtx);
      expect(first(week.state).skill, t.id).toBe(closeGap(m, t.share, 1));
      expect(of(week.summary.events, 'lesson')[0].moodDrop, t.id).toBe(t.mood < 0);
    }
    expect(moodAfter('plain')).toBe(untaught);
    expect(moodAfter('dear')).toBe(untaught);
    expect(moodAfter('sting')).toBeLessThan(untaught);
    expect(teacher('dear').price).toBeGreaterThan(teacher('plain').price);
  });

  it('is one a week for each member', () => {
    const s = book(start(), 'plain').state;
    const again = book(s, 'sting');
    expect(again.error).toBe('booked');
    expect(again.state).toBe(s);
    expect(book(s, 'plain', s.band.members[1].id).error).toBeNull();
  });

  it('is refused with no cash, no actions, while resting, at their best, or on a level without lessons', () => {
    const s = start();
    const id = first(s).id;
    const ask = (g: GameState, t = 'plain') => lessonRefusal(g, { memberId: id, teacherId: t }, RULES);
    expect(ask({ ...s, cash: 99 })).toBe('noCash');
    expect(ask({ ...s, cash: 99 }, 'sting')).toBeNull();
    expect(ask({ ...s, actionsLeft: { ...s.actionsLeft, band: 0 } })).toBe('noActions');
    expect(ask(restMember(s, { memberId: id }, rulesForState(s).band).state)).toBe('resting');
    expect(ask(withMember(s, id, { skill: first(s).peakSkill! }))).toBe('atBest');
    expect(ask(s, 'nobody')).toBe('noTeacher');
    for (const other of ['first-steps', 'talent-show-winners', 'level-3', 'level-4']) {
      const g = startingGame(7, { levelId: other });
      expect(rulesFor(other, 'normal').lessons, other).toBeUndefined();
      expect(applyAction(g, { type: 'bookLesson', args: { memberId: g.band.members[0].id, teacherId: 'plain' } }), other).toBe(g);
      expect('lessons' in g, other).toBe(false);
    }
  });

  it('goes through the store on level 5', () => {
    const s = start();
    const t = real.teachers[0];
    const after = applyAction(s, { type: 'bookLesson', args: { memberId: first(s).id, teacherId: t.id } });
    expect(after.cash).toBe(s.cash - t.price);
    expect(after.lessons!.booked).toEqual([{ memberId: first(s).id, teacherId: t.id, week: s.week }]);
  });
});

describe('playing helps', () => {
  const gig = (s: GameState) => bookGig(s, { venueId: (levelById(LEVEL).scenario.venues[0] as { id: string }).id, price: 5 }, rulesForState(s).gigs);

  it('closes a share of the gap for everyone on stage, and nobody who is resting', () => {
    const s = start();
    const resting = restMember(s, { memberId: first(s).id }, rulesForState(s).band).state;
    const booked = gig(resting);
    expect(booked.error).toBeNull();
    const week = advanceWeek(booked.state, testCtx);
    const onStage = availableMembers(booked.state);
    expect(onStage.length).toBe(resting.band.members.length - 1);
    for (const m of resting.band.members) {
      const now = week.state.band.members.find((x) => x.id === m.id)!;
      expect(now.skill, m.name).toBe(m.resting ? m.skill : closeGap(m, 0.1, 1));
    }
    const shows = of(week.summary.events, 'showPractice') as ShowPracticeEvent[];
    expect(shows.map((e) => e.gains.map((g) => g.memberId))).toEqual([onStage.map((m) => m.id)]);
  });

  it('plays that week at the old skill, with the lesson on top afterwards', () => {
    const s = gig(start()).state;
    const taught = book(s, 'dear').state;
    const review = (g: GameState) => of(advanceWeek(g, testCtx).summary.events, 'gigReview')[0].review;
    // the only difference on the night is the stamina the booking took
    const tired = withMember(s, first(s).id, { stamina: first(s).stamina - RULES.stamina });
    expect(review(taught)).toEqual(review(tired));
    const m = first(s);
    expect(first(advanceWeek(taught, testCtx).state).skill).toBe(closeGap({ ...m, skill: closeGap(m, 0.1, 1) }, 0.5, 1));
  });
});

describe('the same seed gives the same run', () => {
  it('with lessons and shows', () => {
    const run = () => {
      let s = start(31);
      for (let w = 0; w < 5; w++) {
        for (const m of s.band.members) s = bookLesson(s, { memberId: m.id, teacherId: real.teachers[1].id }, real).state;
        s = advanceWeek(s, ctx).state;
      }
      return s;
    };
    const a = run();
    expect(JSON.stringify(run())).toBe(JSON.stringify(a));
    expect(first(a).skill).toBeGreaterThan(first(start(31)).skill);
  });
});

describe('the numbers and words', () => {
  it('are valid, and every teacher and member has their words', () => {
    expect(validateLessons(tuning.lessons)).toEqual([]);
    expect(tuning.lessons.on).toBe(false);
    expect(validateLessons({ ...tuning.lessons, teachers: [] }).length).toBeGreaterThan(0);
    const words = worldText.lessons;
    for (const t of real.teachers) expect(words.teachers[t.id as keyof typeof words.teachers]?.name, t.id).toBeTruthy();
    for (const m of start().band.members) {
      const w = words.members[m.id as keyof typeof words.members];
      for (const k of ['short', 'subject', 'object', 'possessive', 'veryRusty', 'halfway', 'best'] as const) expect(w?.[k], `${m.id} ${k}`).toBeTruthy();
    }
    expect(words.closing.length).toBe(start().band.members.length + 1);
    expect(en.unlock.systems.lessons.tab).toBe('band');
  });
});
