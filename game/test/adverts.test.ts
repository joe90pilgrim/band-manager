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
import { inboxCards } from '../src/components/Inbox';
import { pendingIntros } from '../src/components/UnlockCard';
import { ApplicantCard } from '../src/components/ApplicantCard';
import { fmt, money, traitName } from '../src/components/MemberCard';
import { applyAction, createStore } from '../src/state/store';
import { createSaves, memoryBackend } from '../src/state/save';
import type { BandMember, BandRole, GameState } from '../src/state/types';
import { advanceWeek } from '../src/sim/advanceWeek';
import { rulesFor } from '../src/sim/difficulty';
import { ROLES, allTraitIds, fireMember, severanceFor, wageFor } from '../src/sim/band';
import {
  advertFor, advertRefusal, advertsWeek, openApplicants, placeAdvert, roleRefusal, runningAdverts, takeOn, takeOnRefusal, turnDown,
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
    { id: 'never', price: 5, chance: 0, skill: [10, 20] },
    { id: 'half', price: 40, chance: 0.5, skill: [30, 50] },
    { id: 'always', price: 100, chance: 1, skill: [60, 60] },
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
  it('come at each place’s chance over many seeds, one a week at most', () => {
    for (const p of real.adverts!.places) {
      const N = 1500;
      let wrote = 0;
      for (let seed = 1; seed <= N; seed++) {
        const s = placeAdvert({ ...start(1), seed }, { role: 'keys', placeId: p.id }, real.adverts).state;
        const r = advertsWeek(s, real.adverts!, band);
        const n = openApplicants({ ...r.state, week: s.week + 1 }).length;
        expect(n).toBeLessThanOrEqual(1);
        expect(r.events).toEqual([{ type: 'advertReply', role: 'keys', placeId: p.id, weeksLeft: real.adverts!.weeks - 1, wrote: n === 1 }]);
        wrote += n;
      }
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

describe('an advert running out', () => {
  it('stops after its weeks, says nobody wrote, and the job can be advertised again', () => {
    let s = place(start(), 'keys', 'never');
    for (let left = RULES.weeks - 1; left > 0; left--) {
      s = post(s);
      expect(advertFor(s, 'keys')).toMatchObject({ weeksLeft: left, quiet: true });
    }
    const last = advertsWeek(s, RULES, band);
    expect(last.events).toEqual([{ type: 'advertReply', role: 'keys', placeId: 'never', weeksLeft: 0, wrote: false }]);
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

  it('tells the player whether anybody wrote in', () => {
    const card = (s: GameState) => { const r = advanceWeek(s, testCtx); return buildCards(r.summary, s, r.state).find((c) => c.id === 'adverts'); };
    expect(card(start())).toBeUndefined();
    expect(JSON.stringify(card(place(start(), 'drums', 'never'))!.body)).toContain(en.adverts.review.nobody);
    expect(JSON.stringify(card(place(start(), 'drums'))!.body)).toContain(en.adverts.review.post);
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
    expect(validateAdverts({ ...tuning.adverts, places: [{ id: 'x', price: 1, chance: 2, skill: [9, 1] }] })).toHaveLength(2);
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
