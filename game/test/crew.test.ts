// crew.test.ts -- g61: the tour crew on Final World Tour. The tests check the rules; the numbers are read from the rules,
// never copied from tuning.json.

import { describe, it, expect } from 'vitest';
import { startingGame } from '../src/screens/Band';
import { buildCards } from '../src/screens/WeekSummary';
import tuning from '../src/content/tuning.json';
import text from '../src/content/scenarios/world-tour.en.json';
import { validateCrew } from '../src/content/schema';
import { advanceWeek, type WeekContext } from '../src/sim/advanceWeek';
import {
  CREW_JOBS, crewWages, hireCrew, hireCrewRefusal, letCrewGo, letGoRefusal, type CrewJob,
} from '../src/sim/crew';
import { rulesFor } from '../src/sim/difficulty';
import type { WeekEvent } from '../src/sim/events';
import { playGig } from '../src/sim/gigs';
import {
  bookLeg, legAccounts, legDates, legRefusal, pullStamina, roomForecasts, tiredForecast, tourSkill, travelCost, type LegPlan,
} from '../src/sim/tour';
import { createSaves, memoryBackend } from '../src/state/save';
import { applyAction } from '../src/state/store';
import type { GameState } from '../src/state/types';
import { levelById, weekContextFor } from '../tools/bots';

const LEVEL = 'level-5';
const real = rulesFor(LEVEL, 'normal');
const CREW = real.crew!;
const TOUR = real.tour!;
const both = { tour: TOUR, gigs: real.gigs };
const base = weekContextFor('normal', levelById(LEVEL));
// nobody puts their back out, so only the crew makes a difference
const ctx: WeekContext = { ...base, rules: { ...base.rules!, tour: { ...base.rules!.tour!, back: { ...TOUR.back, chance: 0 } } } };

const ALL: CrewJob[] = [...CREW_JOBS];
const start = (crew: CrewJob[] = [], over: Partial<GameState> = {}): GameState => {
  const s: GameState = { ...startingGame(7, { levelId: LEVEL }), cash: 200000, ...over };
  return crew.length ? { ...s, crew } : s;
};
const plan = (over: Partial<LegPlan> = {}): LegPlan => ({ start: 2, room: 'club', pace: 2, ...over });
const booked = (s: GameState, over: Partial<LegPlan> = {}): GameState => {
  const r = bookLeg(s, plan({ start: s.week + 1, ...over }), both);
  expect(r.error).toBeNull();
  return r.state;
};
const of = <T extends WeekEvent['type']>(events: readonly WeekEvent[], type: T) => events.filter((e): e is Extract<WeekEvent, { type: T }> => e.type === type);
/** plays weeks, keeping everybody content so only the tour matters */
const play = (s: GameState, weeks: number): { s: GameState; events: WeekEvent[] } => {
  const events: WeekEvent[] = [];
  for (let i = 0; i < weeks && !s.outcome; i++) {
    const r = advanceWeek({ ...s, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, mood: 75 })) } }, ctx);
    s = r.state;
    events.push(...r.summary.events);
  }
  return { s, events };
};
const bandWages = (s: GameState): number => s.band.members.reduce((n, m) => n + m.weeklyWage, 0);
const stamina = (s: GameState): number[] => s.band.members.map((m) => m.stamina);
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
/** the reviews of the first leg's shows */
const scores = (crew: CrewJob[]): number[] => of(play(booked(start(crew)), 3).events, 'gigReview').map((e) => e.review.technicalScore);

describe('hiring and letting go', () => {
  it('takes a Band action, and costs no money until the week ends', () => {
    const s = start();
    const r = hireCrew(s, { job: 'roadie' }, CREW);
    expect(r.error).toBeNull();
    expect([r.state.crew, r.state.cash, s.actionsLeft.band - r.state.actionsLeft.band]).toEqual([['roadie'], s.cash, CREW.actions]);
    expect(hireCrewRefusal(r.state, { job: 'roadie' }, CREW)).toBe('hired');
    expect(hireCrewRefusal({ ...s, actionsLeft: { ...s.actionsLeft, band: 0 } }, { job: 'sound' }, CREW)).toBe('noActions');
  });
  it('letting the last one go is free and leaves nothing behind', () => {
    const s = start(['sound']);
    const r = letCrewGo(s, { job: 'sound' }, CREW);
    expect([r.error, 'crew' in r.state, r.state.cash, r.state.actionsLeft]).toEqual([null, false, s.cash, s.actionsLeft]);
    expect(letGoRefusal(start(), { job: 'sound' }, CREW)).toBe('notHired');
  });
  it('nobody goes once a leg is booked, until they are home', () => {
    const b = booked(start(ALL), { start: 3 });
    expect(letGoRefusal(b, { job: 'roadie' }, CREW)).toBe('legBooked');
    const away = play(b, 2).s;
    expect(letGoRefusal(away, { job: 'roadie' }, CREW)).toBe('onTour');
    expect(letCrewGo(away, { job: 'roadie' }, CREW).state).toBe(away);
    expect(letGoRefusal(play(away, TOUR.legs[0].weeks).s, { job: 'roadie' }, CREW)).toBeNull();
  });
  it('goes through the store', () => {
    const s = applyAction(start(), { type: 'hireCrew', args: { job: 'manager' } });
    expect(s.crew).toEqual(['manager']);
    expect(applyAction(s, { type: 'letCrewGo', args: { job: 'manager' } }).crew).toBeUndefined();
  });
  it('no other level has a crew', () => {
    for (const id of ['first-steps', 'level-2', 'level-3', 'level-4']) {
      const r = rulesFor(id, 'normal');
      expect(r.crew, id).toBeUndefined();
      expect(hireCrewRefusal(startingGame(3, { levelId: id }), { job: 'roadie' }, r.crew)).toBe('notCrew');
    }
  });
});

describe('no crew, no tour', () => {
  it('a leg is refused with nobody, and fine with any one of them', () => {
    const s = start();
    expect(legRefusal(s, plan(), TOUR)).toBe('noCrew');
    expect(bookLeg(s, plan(), both).state).toBe(s);
    for (const job of CREW_JOBS) expect(legRefusal(start([job]), plan(), TOUR), job).toBeNull();
  });
});

describe('what each one does', () => {
  const none = start();
  it('the roadie takes a share off the travel, and the booking pays it', () => {
    for (const def of TOUR.legs) {
      expect(travelCost(none, def, TOUR)).toBe(def.cost);
      expect(travelCost(start(['roadie']), def, TOUR)).toBe(def.cost - Math.round(def.cost * CREW.roadie.travelOff));
      expect(travelCost(start(['manager', 'sound']), def, TOUR)).toBe(def.cost);
    }
    const s = start(['roadie']);
    const b = booked(s);
    expect(s.cash - b.cash).toBe(travelCost(s, TOUR.legs[0], TOUR));
    expect(b.tour!.legs[0].travel).toBe(s.cash - b.cash);
  });
  it('the tour manager saves tiredness in the weeks away, and only then', () => {
    const weeks = TOUR.legs[0].weeks;
    const lost = (crew: CrewJob[]): number => {
      const home = play(booked(start(crew.length ? crew : ['roadie'])), 1).s;
      return sum(stamina(home)) - sum(stamina(play(home, weeks).s));
    };
    expect(lost(['manager'])).toBeLessThan(lost([]));
    // the week before they set off is a home week: no difference
    expect(stamina(play(booked(start(['manager'])), 1).s)).toEqual(stamina(play(booked(start(['roadie'])), 1).s));
    expect(pullStamina(start(['manager']), { tour: TOUR, band: real.band })).toBeLessThan(pullStamina(none, { tour: TOUR, band: real.band }));
  });
  it('the sound engineer makes tour shows better without touching anyone\'s skill', () => {
    const plain = scores(['roadie']);
    const mixed = scores(['sound']);
    expect(mixed.length).toBe(plain.length);
    expect(sum(mixed)).toBeGreaterThan(sum(plain));
    const s = play(booked(start(['sound'])), 1).s;
    expect(s.band.members.map((m) => m.skill)).toEqual(start().band.members.map((m) => m.skill));
    // the shows bring back the same practice either way
    const skills = (crew: CrewJob[]) => play(booked(start(crew)), 3).s.band.members.map((m) => m.skill);
    expect(skills(['sound'])).toEqual(skills(['roadie']));
    expect(tourSkill(start(['sound']), TOUR) - tourSkill(none, TOUR)).toBeCloseTo(CREW.sound.skill);
    expect(roomForecasts(start(['sound']), both)[0].room).toEqual(roomForecasts(none, both)[0].room);
  });
  it('a home gig sounds the same with or without the engineer', () => {
    const gig = { id: 'g', week: 1, kind: 'gig' as const, venueId: real.gigs.venues[0].id };
    const run = (crew: CrewJob[]) => of(play(start(crew, { bookings: [gig] }), 1).events, 'gigReview')[0].review;
    expect(run(['sound'])).toEqual(run([]));
    expect(playGig(start(), gig, real.gigs, real.band)).not.toBeNull();
  });
  it('all three together', () => {
    const s = start(ALL);
    const def = TOUR.legs[0];
    expect(crewWages(s, CREW)).toBe(sum(CREW_JOBS.map((j) => CREW[j].wage)));
    expect(travelCost(s, def, TOUR)).toBeLessThan(def.cost);
    expect(tourSkill(s, TOUR)).toBeGreaterThan(tourSkill(none, TOUR));
    const drop = (crew: CrewJob[]) => sum(tiredForecast(booked(start(crew)), { tour: TOUR, band: real.band }).map((r) => r.from - r.to));
    expect(drop(ALL)).toBe(drop(['manager']));
    expect(drop(ALL)).toBeLessThan(drop(['roadie']));
    expect(sum(scores(ALL))).toBeGreaterThan(sum(scores(['manager', 'roadie'])));
  });
});

describe('wages', () => {
  it('are paid at home, out of cash only', () => {
    const s = start(ALL);
    const r = advanceWeek(s, ctx);
    const wage = of(r.summary.events, 'wage')[0];
    expect(wage.crew).toBe(crewWages(s, CREW));
    expect(wage.total).toBe(bandWages(s) + wage.crew! + wage.overheads);
    expect(r.state.tour).toBeUndefined();
  });
  it('in weeks away they go in the tour\'s accounts too, and only those weeks', () => {
    const s = start(ALL);
    const weeks = TOUR.legs[0].weeks;
    const done = play(booked(s, { start: 3 }), 2 + weeks);
    const leg = done.s.tour!.legs[0];
    expect(leg.done).toBe(true);
    expect(leg.crewWages).toBe(crewWages(s, CREW) * weeks);
    const a = legAccounts(done.s, leg);
    expect(a.crew).toBe(leg.crewWages);
    expect(a.total).toBe(a.tickets + a.merch - a.refunds - a.travel - a.wages - a.crew - a.pulled);
    const money = of(done.events, 'tourMoney')[0];
    expect([money.paidWeek, money.accounts.crew]).toEqual([1, a.crew]);
  });
  it('the week review shows them, and says when the travel was paid', () => {
    let s = play(booked(start(ALL)), TOUR.legs[0].weeks).s;
    const before = s;
    const r = advanceWeek(s, ctx);
    s = r.state;
    const cards = buildCards(r.summary, before, s);
    const words = JSON.stringify(cards.find((c) => c.id === 'tour')!.body);
    expect(words).toContain('Paid up front, week 1');
    expect(words).toContain('Crew wages');
    // the crew's word on the last night waits for the last leg
    expect(cards.map((c) => c.id)).not.toContain('crew');
    const last = { ...s, tour: { legs: TOUR.legs.map((l) => ({ ...s.tour!.legs[0], id: l.id, done: true as const })) } };
    const final = buildCards(r.summary, before, last).find((c) => c.id === 'crew')!;
    for (const job of CREW_JOBS) expect(JSON.stringify(final.body)).toContain(text.crew[job].name);
  });
});

describe('the forecast', () => {
  const cases: [string, CrewJob[]][] = [...CREW_JOBS.map((j): [string, CrewJob[]] => [j, [j]]), ['all', ALL]];
  it.each(cases)('matches what happens (%s)', (_, crew) => {
    const b = booked(start(crew));
    const s = play(b, 1).s;
    const rows = tiredForecast(s, { tour: TOUR, band: real.band });
    const after = play(s, TOUR.legs[0].weeks).s;
    expect(rows.map((r) => r.to)).toEqual(stamina(after));
  });
  it('changes as soon as the crew does, before booking', () => {
    const to = (crew: CrewJob[]) => sum(tiredForecast(start(crew), { tour: TOUR, band: real.band }, { start: 2, pace: 2 }).map((r) => r.to));
    expect(to(['manager'])).toBeGreaterThan(to([]));
    const s = start(['manager']);
    const rows = tiredForecast(s, { tour: TOUR, band: real.band }, { start: 2, pace: 2 });
    expect(rows.map((r) => r.to)).toEqual(stamina(play(booked(s), 1 + TOUR.legs[0].weeks).s));
  });
});

describe('saving and loading', () => {
  it('mid-leg gives the same game back, which plays on the same', async () => {
    const s = play(booked(start(ALL)), 2).s;
    const saves = createSaves(memoryBackend());
    await saves.save('slot1', s);
    const loaded = ((await saves.load('slot1')) as { state: GameState }).state;
    expect(loaded).toEqual(s);
    expect(loaded.crew).toEqual(ALL);
    expect(play(loaded, 3).s).toEqual(play(s, 3).s);
    expect(legDates(loaded, loaded.tour!.legs[0], TOUR).length).toBeGreaterThan(0);
  });
});

describe('the numbers and words', () => {
  it('are checked', () => {
    expect(validateCrew(tuning.crew)).toEqual([]);
    expect(validateCrew({ ...tuning.crew, roadie: { wage: 1, travelOff: 2 } }).length).toBe(1);
    for (const job of CREW_JOBS) {
      for (const key of ['name', 'history', 'hired', 'letGo', 'lastNight'] as const) expect(text.crew[job][key], `${job}.${key}`).toBeTruthy();
    }
  });
});
