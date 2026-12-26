// adverts.test.ts -- g65: hiring by advert on Rags to Riches. The tests check the rules; the numbers they need are made up
// here or read from the tuning, so changing a placeholder in tuning.json breaks nothing.

import { afterEach, describe, it, expect } from 'vitest';
import { h } from 'preact';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import en from '../src/content/en.json';
import tuning from '../src/content/tuning.json';
import ragsText from '../src/content/scenarios/rags.en.json';
import { SCENARIOS, scenarioById } from '../src/content/scenarios';
import { validateAdvertText, validateAdverts } from '../src/content/schema';
import { Band, startingGame } from '../src/screens/Band';
import { buildCards } from '../src/screens/WeekSummary';
import { Inbox, inboxCards } from '../src/components/Inbox';
import { pendingIntros } from '../src/components/UnlockCard';
import { ApplicantCard, firstName, jobName, numberWord } from '../src/components/ApplicantCard';
import { fmt, money, roleName, traitName } from '../src/components/MemberCard';
import { applyAction, createStore } from '../src/state/store';
import { createSaves, memoryBackend } from '../src/state/save';
import type { BandMember, BandRole, GameState } from '../src/state/types';
import { advanceWeek } from '../src/sim/advanceWeek';
import { rulesFor } from '../src/sim/difficulty';
import { ROLES, allTraitIds, fireMember, severanceFor, wageFor } from '../src/sim/band';
import {
  advertFor, advertRefusal, advertsWeek, joiningMembers, openApplicants, pileFor, placeAdvert, roleRefusal, runningAdverts, takeOn, takeOnRefusal, turnDown,
  type AdvertRules,
} from '../src/sim/adverts';
import { levelById, startingGame as botStart, weekContextFor } from '../tools/bots';

const LEVEL = 'level-6';
const real = rulesFor(LEVEL, 'normal');
const band = real.band;
const ctx = weekContextFor('normal', levelById(LEVEL));

const RULES: AdvertRules = {
  on: true, actions: 1, weeks: 3,
  places: [
    { id: 'never', price: 5, chance: 0, replies: [1, 3], skill: [10, 20] },
    { id: 'half', price: 40, chance: 0.5, replies: [1, 1], skill: [30, 50] },
    { id: 'always', price: 100, chance: 1, replies: [1, 1], skill: [60, 60] },
    { id: 'three', price: 100, chance: 1, replies: [3, 3], skill: [5, 95] },
  ],
  letters: real.adverts!.letters,
};
const testCtx = { ...ctx, rules: { ...ctx.rules, adverts: RULES } };

const start = (seed = 7, over: Partial<GameState> = {}): GameState => ({ ...startingGame(seed, { levelId: LEVEL }), cash: 100000, ...over });
const place = (s: GameState, role: BandRole, placeId = 'always'): GameState => {
  const r = placeAdvert(s, { role, placeId }, RULES);
  expect(r.error).toBeNull();
  return r.state;
};
/** The week's end for adverts only, then the next week starts. */
const post = (s: GameState): GameState => ({ ...advertsWeek(s, RULES, band).state, week: s.week + 1 });
const week = (s: GameState): GameState => advanceWeek(s, testCtx).state;
const only = (s: GameState) => { expect(openApplicants(s)).toHaveLength(1); return openApplicants(s)[0]; };
/** g70: a week in which three people wrote in for each job. */
const piles = (roles: BandRole[], seed = 7): GameState =>
  post(roles.reduce((s, r) => place({ ...s, actionsLeft: { ...s.actionsLeft, band: 1 } }, r, 'three'), start(1, { seed })));
const idsOf = (s: GameState): string[] => openApplicants(s).map((a) => a.member.id);
/** Somebody of a job, already in the band. */
const member = (role: BandRole, id = role): BandMember => ({
  id, name: `${id} "Test"`, role, primaryStyle: 'rock', skill: 40, starQuality: 40, ego: 20, stamina: 80, mood: 60, weeklyWage: 50, traits: [], favoriteGift: 'x',
});
const withBand = (s: GameState, roles: BandRole[]): GameState => ({ ...s, band: { ...s.band, members: roles.map((r) => member(r)) } });

describe('placing an advert', () => {
  it('takes the price and a Band action, and runs for its weeks', () => {
    const s = start();
    const after = place(s, 'drums');
    expect(after.cash).toBe(s.cash - 100);
    expect(after.actionsLeft).toEqual({ ...s.actionsLeft, band: s.actionsLeft.band - 1 });
    expect(runningAdverts(after)).toEqual([{ id: 'ad-w1-drums', role: 'drums', placeId: 'always', week: 1, weeksLeft: 3 }]);
    expect(openApplicants(after)).toEqual([]);
    expect(s.adverts).toBeUndefined();   // the input is never changed
  });

  it('has one advert per job at a time, and any number of jobs', () => {
    const s = place(start(), 'drums');
    expect(placeAdvert(s, { role: 'drums', placeId: 'never' }, RULES)).toEqual({ state: s, error: 'running' });
    expect(runningAdverts(place(s, 'bass')).map((a) => a.role)).toEqual(['drums', 'bass']);
  });

  it('is refused, and changes nothing, for every reason there is', () => {
    const s = start();
    const no = (state: GameState, a = { role: 'drums', placeId: 'half' }, rules: AdvertRules | undefined = RULES) => {
      const why = advertRefusal(state, a, rules);
      expect(placeAdvert(state, a as { role: BandRole; placeId: string }, rules)).toEqual({ state, error: why });
      return why;
    };
    expect(no({ ...s, outcome: { result: 'lost', cause: 'timeout', week: 1 } })).toBe('gameOver');
    expect(advertRefusal(s, { role: 'drums', placeId: 'half' }, undefined)).toBe('notAdverts');
    expect(no(s, undefined, { ...RULES, on: false })).toBe('notAdverts');
    expect(no(s, { role: 'triangle', placeId: 'half' })).toBe('noRole');
    expect(no(s, { role: 'drums', placeId: 'the moon' })).toBe('noPlace');
    expect(no(withBand(s, ['drums']))).toBe('roleTaken');
    expect(no(place(s, 'drums'))).toBe('running');
    expect(no({ ...s, actionsLeft: { ...s.actionsLeft, band: 0 } })).toBe('noActions');
    expect(no({ ...s, cash: 39 })).toBe('noCash');
    expect(advertRefusal({ ...s, cash: 40 }, { role: 'drums', placeId: 'half' }, RULES)).toBeNull();
  });
});

describe('replies', () => {
  it('come at each place’s chance over many seeds, and as many at once as the place allows', () => {
    for (const p of real.adverts!.places) {
      const N = 1500;
      let wrote = 0;
      const counts = new Set<number>();
      for (let seed = 1; seed <= N; seed++) {
        const s = placeAdvert({ ...start(1), seed }, { role: 'keys', placeId: p.id }, real.adverts).state;
        const r = advertsWeek(s, real.adverts!, band);
        const n = openApplicants({ ...r.state, week: s.week + 1 }).length;
        expect(r.events).toEqual([{ type: 'advertReply', role: 'keys', placeId: p.id, weeksLeft: real.adverts!.weeks - 1, replies: n }]);
        if (n > 0) { wrote++; counts.add(n); }
      }
      const [lo, hi] = p.replies;
      expect([...counts].sort((a, b) => a - b), p.id).toEqual(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i));   // all of the range, nothing outside it
      expect(Math.abs(wrote / N - p.chance), p.id).toBeLessThan(0.05);
    }
  });

  it('are for the job asked for, within the place’s skill, and paid by the wage rules', () => {
    for (const p of real.adverts!.places) {
      const skills = new Set<number>();
      for (let seed = 1; seed <= 400; seed++) {
        const s = placeAdvert({ ...start(1), seed }, { role: 'bass', placeId: p.id }, real.adverts).state;
        for (const { member: m } of openApplicants(post0(s))) {
          expect(m.role).toBe('bass');
          expect(m.skill).toBeGreaterThanOrEqual(p.skill[0]);
          expect(m.skill).toBeLessThanOrEqual(p.skill[1]);
          expect(m.weeklyWage).toBe(wageFor(m.skill, m.ego, band.wages));
          skills.add(m.skill);
        }
      }
      expect(Math.min(...skills), p.id).toBe(p.skill[0]);   // the whole range gets used
      expect(Math.max(...skills), p.id).toBe(p.skill[1]);
    }
    function post0(s: GameState): GameState { return { ...advertsWeek(s, real.adverts!, band).state, week: s.week + 1 }; }
  });

  it('arrive in the inbox at the start of the next week, the same every time', () => {
    const s = place(start(), 'drums');
    const next = week(s);
    expect(next.week).toBe(s.week + 1);
    const who = only(next);
    expect(who).toMatchObject({ placeId: 'always', week: next.week, member: { role: 'drums', skill: 60 } });
    expect(inboxCards(next).filter((c) => c.kind === 'applicant')).toEqual([{ kind: 'applicant', a: who }]);
    expect(week(s)).toEqual(next);
  });

  it('bring somebody new each week, with a letter that fits them and that nobody else has sent', () => {
    const tags = new Map(real.adverts!.letters.map((l) => [l.id, l.tag]));
    let s = start(3);
    const ids: string[] = [];
    const letters: string[] = [];
    for (let i = 0; i < 9; i++) {
      if (!advertFor(s, 'vocals')) s = place({ ...s, actionsLeft: { ...s.actionsLeft, band: 2 } }, 'vocals');
      s = post(s);
      const { member: m, letter } = only(s);
      ids.push(m.id); letters.push(letter!);
      expect(['any', 'vocals', ...m.traits]).toContain(tags.get(letter!));
    }
    expect(new Set(ids).size).toBe(9);
    expect(new Set(letters).size).toBe(9);
  });

  it('are all different people, the same every time, each job together with the best first', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = piles([...ROLES] as BandRole[], seed);
      const all = openApplicants(s);
      expect(all.map((a) => a.member.role)).toEqual(ROLES.flatMap((r) => [r, r, r]));
      expect(new Set(all.map((a) => a.member.id)).size).toBe(15);
      expect(new Set(all.map((a) => a.member.name)).size).toBe(15);
      for (const a of all) {
        const skills = pileFor(s, a).map((x) => x.member.skill);
        expect(skills).toEqual([...skills].sort((x, y) => y - x));
      }
      expect(piles([...ROLES] as BandRole[], seed)).toEqual(s);
    }
  });

  it('never bring the same letter twice while there are enough, nor twice in a week after that', () => {
    let s = place(place(start(), 'drums', 'three'), 'keys', 'three');
    const sent: string[] = [];
    for (let i = 0; i < 12; i++) {
      s = post({ ...s, adverts: { ...s.adverts!, running: s.adverts!.running.map((a) => ({ ...a, weeksLeft: 3 })) } });
      const now = openApplicants(s).map((a) => a.letter!);
      expect(new Set(now).size).toBe(6);
      if (i < 2) for (const l of now) expect(sent).not.toContain(l);
      sent.push(...now);
    }
  });

  it('never come while nobody has advertised, and nothing is written to the save', () => {
    const s = week(start());
    expect('adverts' in s).toBe(false);
  });
});

describe('answering an applicant', () => {
  it('taking them on is free and at once, exactly as the card showed them, and their advert stops', () => {
    const s = post(place(place(start(), 'drums'), 'bass', 'never'));
    const { member: m } = only(s);
    const r = takeOn(s, { applicantId: m.id }, band);
    expect(r.error).toBeNull();
    expect(r.member).toEqual(m);
    expect(r.state.band.members).toEqual([m]);
    expect(r.state.band.chemistry).toBeGreaterThan(0);
    expect([r.state.cash, r.state.actionsLeft]).toEqual([s.cash, s.actionsLeft]);
    expect(runningAdverts(r.state).map((a) => a.role)).toEqual(['bass']);
    expect(openApplicants(r.state)).toEqual([]);
  });

  it('pays them from the week they join', () => {
    const s = week(place(start(), 'drums'));
    const { member: m } = only(s);
    const wages = (x: GameState): number => advanceWeek(x, testCtx).summary.events.reduce((n, e) => (e.type === 'wage' ? n + e.wages : n), 0);
    expect(wages(s)).toBe(0);
    expect(wages(takeOn(s, { applicantId: m.id }, band).state)).toBe(m.weeklyWage);
  });

  it('turning them down is for good, and the advert keeps running', () => {
    const s = post(place(start(), 'drums'));
    const { member: m } = only(s);
    const r = turnDown(s, { applicantId: m.id });
    expect(r.error).toBeNull();
    expect(openApplicants(r.state)).toEqual([]);
    expect(advertFor(r.state, 'drums')).toEqual(advertFor(s, 'drums'));
    expect(takeOn(r.state, { applicantId: m.id }, band)).toEqual({ state: r.state, error: 'noApplicant' });
    const next = only(post(r.state)).member;
    expect(next.id).not.toBe(m.id);
  });

  it('ignoring them comes to the same as turning them down', () => {
    const s = week(place(start(), 'drums'));
    const { member: m } = only(s);
    const ignored = week(s);
    expect(ignored).toEqual(week(turnDown(s, { applicantId: m.id }).state));
    expect(takeOnRefusal(ignored, m.id)).toBe('noApplicant');
  });

  it('taking one on clears the others for that job, and nobody else', () => {
    const s = piles(['drums', 'bass']);
    const [, second] = openApplicants(s);
    const r = takeOn(s, { applicantId: second.member.id }, band);
    expect(r.error).toBeNull();
    expect(r.state.band.members).toEqual([second.member]);
    expect(openApplicants(r.state)).toEqual(openApplicants(s).filter((a) => a.member.role === 'bass'));
    expect(runningAdverts(r.state).map((a) => a.role)).toEqual(['bass']);
    expect(takeOnRefusal(r.state, openApplicants(s)[0].member.id)).toBe('noApplicant');
  });

  it('turning one down leaves the rest, and the advert', () => {
    const s = piles(['drums', 'bass']);
    const [first, ...rest] = openApplicants(s);
    const r = turnDown(s, { applicantId: first.member.id }).state;
    expect(openApplicants(r)).toEqual(rest);
    expect(runningAdverts(r)).toEqual(runningAdverts(s));
    expect(takeOn(r, { applicantId: rest[0].member.id }, band).error).toBeNull();
  });

  it('ignoring them all comes to the same as turning them all down', () => {
    const s = piles(['drums', 'bass']);
    const ignored = post(s);
    expect(ignored).toEqual(post(idsOf(s).reduce((x, id) => turnDown(x, { applicantId: id }).state, s)));
    for (const id of idsOf(s)) expect(takeOnRefusal(ignored, id)).toBe('noApplicant');
  });

  it('is refused once the job is filled, nobody is there, or the game is over', () => {
    const s = post(place(start(), 'drums'));
    const { member: m } = only(s);
    const filled = withBand(s, ['drums']);
    expect(takeOn(filled, { applicantId: m.id }, band)).toEqual({ state: filled, error: 'roleTaken' });
    expect(turnDown(filled, { applicantId: m.id }).error).toBeNull();
    expect(turnDown(s, { applicantId: 'nobody' })).toEqual({ state: s, error: 'noApplicant' });
    const over: GameState = { ...s, outcome: { result: 'lost', cause: 'timeout', week: 1 } };
    expect(takeOn(over, { applicantId: m.id }, band).error).toBe('gameOver');
    expect(turnDown(over, { applicantId: m.id }).error).toBe('gameOver');
  });
});

describe('taking somebody on while the band is away (g72)', () => {
  /** three in the band, away on a leg until the end of week 3, with two applicants for the drums */
  const away = (over: Partial<GameState> = {}): GameState => ({
    ...withBand(piles(['drums']), ['vocals', 'guitar', 'bass']),
    tour: { legs: [{ id: real.tour!.legs[0].id, start: 2, weeks: 2, room: 'club', pace: 1, travel: 0, wages: 0 }] }, ...over,
  });
  it('gives them the job at once, but they join, and are paid, once it’s home', () => {
    const s = away();
    const who = openApplicants(s)[0].member;
    const taken = takeOn(s, { applicantId: who.id }, band);
    expect([taken.error, taken.member]).toEqual([null, who]);
    expect(taken.state.band).toEqual(s.band);
    expect(joiningMembers(taken.state)).toEqual([who]);
    // the advert and the others go now, and nobody else can have the job
    expect([openApplicants(taken.state), runningAdverts(taken.state)]).toEqual([[], []]);
    expect(roleRefusal(taken.state, 'drums')).toBe('roleTaken');

    const w3 = advanceWeek(taken.state, testCtx);
    expect(w3.state.week).toBe(3);
    expect(w3.state.band.members.map((m) => m.role)).toEqual(['vocals', 'guitar', 'bass']);
    expect(joiningMembers(w3.state)).toEqual([who]);
    expect(w3.summary.events.find((e) => e.type === 'wage')).toMatchObject({ wages: 150 });

    const w4 = advanceWeek(w3.state, testCtx);
    expect(w4.summary.events.find((e) => e.type === 'wage')).toMatchObject({ wages: 150 });
    expect(w4.state.band.members[3]).toEqual(who);
    expect('joining' in w4.state.adverts!).toBe(false);
    expect(advanceWeek(w4.state, testCtx).summary.events.find((e) => e.type === 'wage')).toMatchObject({ wages: 150 + who.weeklyWage });
  });
  it('waits for the next leg too, if they go straight on', () => {
    const s = away();
    const taken = takeOn(s, { applicantId: openApplicants(s)[0].member.id }, band).state;
    const on: GameState = { ...taken, tour: { legs: [...taken.tour!.legs, { id: real.tour!.legs[1].id, start: 4, weeks: 1, room: 'club', pace: 1, travel: 0, wages: 0 }] } };
    const w4 = week(week(on));
    expect([w4.week, w4.band.members.length, joiningMembers(w4).length]).toEqual([4, 3, 1]);
    expect(week(w4).band.members).toHaveLength(4);
  });
  it('with a leg booked but not started, they join at once and go too', () => {
    const s = away();
    const home = { ...s, tour: { legs: [{ ...s.tour!.legs[0], start: 3 }] } };
    const taken = takeOn(home, { applicantId: openApplicants(home)[0].member.id }, band).state;
    expect([taken.band.members.length, joiningMembers(taken)]).toEqual([4, []]);
  });
  it('and adverts can still be placed on the road, and bring people in', () => {
    const s = place({ ...away(), actionsLeft: { ...away().actionsLeft, band: 1 } }, 'keys');
    expect(openApplicants(week(s)).map((a) => a.member.role)).toContain('keys');
  });
});

describe('an advert running out', () => {
  it('stops after its weeks, says nobody wrote, and the job can be advertised again', () => {
    let s = place(start(), 'keys', 'never');
    for (let left = RULES.weeks - 1; left > 0; left--) {
      s = post(s);
      expect(advertFor(s, 'keys')).toMatchObject({ weeksLeft: left, quiet: true });
    }
    const last = advertsWeek(s, RULES, band);
    expect(last.events).toEqual([{ type: 'advertReply', role: 'keys', placeId: 'never', weeksLeft: 0, replies: 0 }]);
    s = post(s);
    expect(runningAdverts(s)).toEqual([]);
    expect(advertsWeek(s, RULES, band)).toEqual({ state: s, events: [] });
    expect(roleRefusal(s, 'keys')).toBeNull();
  });

  it('still brings its last applicant, who can be taken on after it’s over', () => {
    let s = place(start(), 'keys');
    for (let i = 0; i < RULES.weeks; i++) s = post(s);
    expect(runningAdverts(s)).toEqual([]);
    expect(takeOn(s, { applicantId: only(s).member.id }, band).error).toBeNull();
  });
});

describe('letting someone go and replacing them', () => {
  it('works as on any level: let them go, advertise for the job, take somebody on', () => {
    const s = withBand(start(), ['vocals', 'guitar', 'bass', 'drums']);
    expect(roleRefusal(s, 'drums')).toBe('roleTaken');
    const drummer = s.band.members[3];
    const gone = fireMember(s, { memberId: drummer.id }, band);
    expect(gone.error).toBeNull();
    expect(gone.state.cash).toBe(s.cash - severanceFor(drummer, band));
    const back = post(place(gone.state, 'drums'));
    const { member: m } = only(back);
    const r = takeOn(back, { applicantId: m.id }, band);
    expect(r.state.band.members.map((x) => x.id)).toEqual(['vocals', 'guitar', 'bass', m.id]);
  });

  it('keeps the old rule: nobody can be let go while the band is at its smallest', () => {
    const s = withBand(start(), ROLES.slice(0, band.band.minMembers) as BandRole[]);
    expect(fireMember(s, { memberId: s.band.members[0].id }, band).error).toBe('tooFewMembers');
  });
});

describe('saving, the store and the week review', () => {
  it('saves and loads with an applicant waiting', async () => {
    const saves = createSaves(memoryBackend());
    const s = week(place(place(start(), 'drums'), 'bass', 'half'));
    expect(openApplicants(s).length).toBeGreaterThan(0);
    await saves.save('auto', s);
    const back = await saves.load('auto');
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.state).toEqual(s);
    expect(week(back.state)).toEqual(week(s));
  });

  it('loads and plays a game saved before several could write (g65)', async () => {
    // as g65 wrote it: one applicant a job, with the week and the job as their id
    const now = week(place(place(start(), 'drums'), 'bass'));
    const old: GameState = {
      ...now,
      adverts: { ...now.adverts!, applicants: now.adverts!.applicants.map((a) => ({ ...a, member: { ...a.member, id: `app-w1-${a.member.role}` } })) },
    };
    const saves = createSaves(memoryBackend());
    await saves.save('auto', old);
    const back = await saves.load('auto');
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(idsOf(back.state)).toEqual(['app-w1-drums', 'app-w1-bass']);
    const r = takeOn(back.state, { applicantId: 'app-w1-drums' }, band);
    expect(r.state.band.members.map((m) => m.id)).toEqual(['app-w1-drums']);
    expect(idsOf(r.state)).toEqual(['app-w1-bass']);
    const next = week(r.state);
    expect(openApplicants(next).map((a) => a.member.role)).toEqual(['bass']);
    expect(idsOf(next)).not.toContain('app-w1-bass');
  });

  it('works through the store’s actions', () => {
    const p = real.adverts!.places[0];
    let s = applyAction(start(), { type: 'placeAdvert', args: { role: 'drums', placeId: p.id } });
    expect(advertFor(s, 'drums')?.placeId).toBe(p.id);
    s = post({ ...s, adverts: { ...s.adverts!, running: [{ ...s.adverts!.running[0], placeId: 'always' }] } });
    const { member: m } = only(s);
    expect(applyAction(s, { type: 'takeOn', args: { applicantId: m.id } }).band.members).toEqual([m]);
    expect(openApplicants(applyAction(s, { type: 'turnDown', args: { applicantId: m.id } }))).toEqual([]);
    expect(applyAction(s, { type: 'takeOn', args: { applicantId: 'nobody' } })).toBe(s);
  });

  it('tells the player whether anybody wrote in, and how many', () => {
    const card = (s: GameState) => { const r = advanceWeek(s, testCtx); return buildCards(r.summary, s, r.state).find((c) => c.id === 'adverts'); };
    expect(card(start())).toBeUndefined();
    expect(JSON.stringify(card(place(start(), 'drums', 'never'))!.body)).toContain(en.adverts.review.nobody);
    expect(JSON.stringify(card(place(start(), 'drums'))!.body)).toContain(en.adverts.review.postLine);
    const many = JSON.stringify(card(place(place(start(), 'drums', 'three'), 'bass'))!.body);
    expect(many).toContain(fmt(en.adverts.review.postLineMany, { n: numberWord(4) }));
    expect(many).toContain(fmt(en.adverts.review.wroteMany, { n: numberWord(3) }));
    expect(many).toContain(en.adverts.review.wrote);
  });
});

describe('the level and the others', () => {
  it('has no hire market, in the app or for the bots, however long it runs', () => {
    expect(startingGame(1, { levelId: LEVEL }).market.hirePool).toEqual([]);
    let s = botStart(1, 'normal', levelById(LEVEL));
    for (let i = 0; i < 9; i++) { expect(s.market.hirePool).toEqual([]); s = week(s); }
  });

  it('is only switched on where the level says so', () => {
    for (const sc of SCENARIOS) {
      const on = sc.id === LEVEL;
      expect(!!rulesFor(sc.id, 'normal').adverts, sc.id).toBe(on);
      expect(sc.unlockedSystems.includes('adverts'), sc.id).toBe(on);
      if (on) continue;
      const s = startingGame(5, { levelId: sc.id });
      expect(s.market.hirePool.length, sc.id).toBeGreaterThan(0);
      expect(applyAction(s, { type: 'placeAdvert', args: { role: 'drums', placeId: tuning.adverts.places[0].id } }), sc.id).toBe(s);
    }
  });

  it('has words for everything', () => {
    expect(validateAdverts(tuning.adverts)).toEqual([]);
    expect(validateAdverts({ ...tuning.adverts, places: [{ id: 'x', price: 1, chance: 2, replies: [1, 1], skill: [9, 1] }] })).toHaveLength(2);
    for (const replies of [undefined, [1], [0, 2], [3, 1], [1, 1.5]]) {
      expect(validateAdverts({ ...tuning.adverts, places: [{ ...tuning.adverts.places[0], replies }] }), String(replies)).toHaveLength(1);
    }
    expect(tuning.adverts.on).toBe(false);
    expect(validateAdvertText(ragsText.adverts)).toEqual([]);
    expect(Object.keys(ragsText.adverts.places)).toEqual(tuning.adverts.places.map((p) => p.id));
    const { letters } = ragsText.adverts;
    expect(letters).toHaveLength(30);
    expect(new Set(letters.map((l) => l.id)).size).toBe(30);
    const traits = allTraitIds(band);
    for (const l of letters) expect(['any', ...ROLES, ...traits], l.id).toContain(l.tag);
    for (const role of ROLES) expect(letters.some((l) => l.tag === role), role).toBe(true);
    for (const x of traits) expect(traitName(x), x).not.toBe(x);
    expect(pendingIntros(scenarioById(LEVEL)!.unlockedSystems, [])).toContain('adverts');
  });
});

describe('the screens', () => {
  afterEach(cleanup);
  const text = (template: string, vars: Record<string, string>): string => fmt(template, vars);

  it('a filled job switches Take them on off and says who has it, and what can be done about it', () => {
    const s = post(place(start(), 'drums'));
    const { member: m } = only(s);
    const draw = (roles: BandRole[]) => {
      cleanup();
      const calls: string[] = [];
      render(h(ApplicantCard, { state: withBand(s, roles), applicant: only(s), onTakeOn: () => calls.push('on'), onTurnDown: () => calls.push('down') }));
      const [on, down] = screen.getAllByRole('radio');
      fireEvent.click(on); fireEvent.click(down);
      return { on, calls };
    };
    const t = en.adverts.applicant;
    const open = draw(['vocals']);
    expect(open.calls).toEqual(['on', 'down']);
    expect(screen.getByText(m.name)).toBeTruthy();
    const four = draw(['vocals', 'guitar', 'bass', 'drums']);
    expect(four.calls).toEqual(['down']);
    expect(four.on.getAttribute('aria-disabled')).toBe('true');
    expect(four.on.textContent).toContain(text(t.filled, { who: en.adverts.who.drums }));
    expect(four.on.textContent).toContain(text(t.letGo, { name: 'drums' }));
    // with the band at its smallest nobody can be let go, so the card doesn't tell them to
    const small = draw(['vocals', 'drums']);
    expect(small.calls).toEqual(['down']);
    expect(small.on.textContent).toContain(text(t.tooFew, { name: 'drums' }));
  });

  it('each card says where it is in its pile, and what an answer does to the others', () => {
    const t = en.adverts.applicant;
    const s = piles(['drums']);
    const draw = (state: GameState, at: number) => {
      cleanup();
      const { container } = render(h(ApplicantCard, { state, applicant: openApplicants(state)[at], onTakeOn: () => {}, onTurnDown: () => {} }));
      return container.textContent!;
    };
    for (const at of [0, 1, 2]) {
      const words = draw(s, at);
      expect(words).toContain(text(t.pile, { job: jobName('drums'), n: String(at + 1), total: '3' }));
      expect(words).toContain(text(t.othersMany, { n: numberWord(2) }));
      expect(words).toContain(text(t.turnDownHintOthersMany, { n: numberWord(2) }));
    }
    const two = turnDown(s, { applicantId: idsOf(s)[0] }).state;
    expect(draw(two, 0)).toContain(t.turnDownHintOthersOne);
    const one = turnDown(two, { applicantId: idsOf(two)[0] }).state;
    expect(draw(one, 0)).toContain(t.turnDownHint);
    expect(draw(one, 0)).not.toContain(jobName('drums'));   // nobody to compare them with: the card as it was
  });

  it('the inbox counts everybody waiting, and moves on to the next job once one is filled', () => {
    const store = createStore(piles(['drums', 'bass']));
    const people = openApplicants(store.get());
    let closed = false;
    const waiting = inboxCards(store.get()).length;   // the six, and any letters
    render(h(Inbox, { store, onClose: () => { closed = true; } }));
    const heading = () => document.querySelector('.applicant h3')?.textContent;
    while (heading() !== people[2].member.name) fireEvent.click(screen.getAllByRole('button', { name: en.decisions.next }).at(-1)!);
    expect(screen.getByText(text(en.decisions.inboxTitle, { n: String(waiting) }))).toBeTruthy();
    const t = en.adverts.applicant;
    const press = (title: string) => fireEvent.click(screen.getByRole('radio', { name: new RegExp(`^${title}`) }));
    press(t.takeOn);   // the last of the drummers, so the two before them go too
    expect(store.result.value).toMatchObject({ verb: en.slip.verbs.hired, detail: text(t.hiredOthersMany, { name: firstName(people[2].member.name), n: numberWord(2) }) });
    expect(screen.getByText(text(en.decisions.inboxTitle, { n: String(waiting - 3) }))).toBeTruthy();
    expect(heading()).toBe(people[3].member.name);
    expect(screen.getByText(roleName('bass'))).toBeTruthy();
    press(t.turnDown);
    expect(store.result.value).toMatchObject({ verb: en.slip.verbs.turnedDown, detail: text(t.turnedDownOthersMany, { name: firstName(people[3].member.name), n: numberWord(2) }) });
    expect(heading()).toBe(people[4].member.name);
    expect(closed).toBe(false);
    press(t.takeOn);
    expect(store.result.value!.detail).toBe(text(t.hiredOthersOne, { name: firstName(people[4].member.name) }));
    expect(openApplicants(store.get())).toEqual([]);
    expect(closed).toBe(waiting === 6);
  });

  it('the sheet says how much you’re short for what you can’t afford', () => {
    const places = [...real.adverts!.places].sort((a, b) => a.price - b.price);
    const store = createStore(start(7, { cash: places[1].price - 8 }));
    render(h(Band, { store }));
    fireEvent.click(screen.getByRole('button', { name: en.adverts.place }));
    const s = en.adverts.sheet;
    expect(screen.getByText(text(s.short, { amount: '£8' }))).toBeTruthy();
    expect(screen.getByText(text(s.have, { cash: money(places[1].price - 8) }))).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: new RegExp((ragsText.adverts.places as Record<string, { name: string }>)[places[1].id].name) }));   // off: nothing happens
    fireEvent.click(screen.getByRole('button', { name: s.button }));
    expect(runningAdverts(store.get()).map((a) => a.placeId)).toEqual([places[0].id]);
  });
});
