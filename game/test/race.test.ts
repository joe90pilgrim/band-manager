// race.test.ts -- g56: the Christmas countdown, the Christmas race card's numbers, and two scandals in one inbox.
import { describe, it, expect } from 'vitest';
import en from '../src/content/en.json';
import xmasText from '../src/content/scenarios/christmas.en.json';
import { countdownFor, levelWord, raceFor, RACE_WEEKS } from '../src/components/race';
import { inboxCards, scandalHype } from '../src/components/Inbox';
import { textAt } from '../src/components/objectives';
import { RELEASE_RULES } from '../src/sim/release';
import { ignoreCost, isTroubleScandal } from '../src/sim/trouble';
import { waitingDecisions } from '../src/sim/decisions';
import { advanceWeek } from '../src/sim/advanceWeek';
import { POLICIES, botWeek, envFor, levelById, startingGame, weekContextFor } from '../tools/bots';
import type { GameState, Release } from '../src/state/types';

const XMAS = levelById('level-4');
const xmas = (week: number, extra: Partial<GameState> = {}): GameState => ({ ...startingGame(1, 'normal', XMAS), week, ...extra });
const LEAD = RELEASE_RULES.lead.min;

/** A single of the band's, as the chart step leaves it. */
const single = (id: string, releaseWeek: number, pos: number | null, weeks: number): Release => ({
  id, title: `Song ${id}`, recordingIds: [`rec-${id}`], labelId: 'self', releaseWeek, weeklySales: 100, totalSales: 100 * weeks,
  currentChartPos: pos, peakChartPos: pos, salesByWeek: Array.from({ length: weeks }, () => 100),
} as unknown as Release);

describe('the countdown (design/g51 section 5)', () => {
  it('counts down from 19 weeks in week 1 to 1 week in week 19', () => {
    expect(countdownFor(xmas(1))?.text).toBe('19 weeks to go');
    expect(countdownFor(xmas(17))?.text).toBe('3 weeks to go');
    expect(countdownFor(xmas(19))).toMatchObject({ weeks: 1, final: false, text: '1 week to go' });
  });
  it('says Christmas week in week 20, and turns final', () => {
    expect(countdownFor(xmas(20))).toMatchObject({ weeks: 0, final: true, text: en.brief.countFinal });
  });
  it('goes after Christmas week and in free play', () => {
    expect(countdownFor(xmas(21))).toBeNull();
    expect(countdownFor(xmas(5, { freePlay: true }))).toBeNull();
  });
  it('is only on a level with a calendar', () => {
    expect(countdownFor({ ...startingGame(1, 'normal', levelById('first-steps')), week: 5 })).toBeNull();
  });
  it('uses the level\'s short goal, and other levels have none', () => {
    expect(levelWord(xmas(1), 'briefGoal')).toBe('Christmas No. 1');
    expect(levelWord(startingGame(1, 'normal', levelById('first-steps')), 'briefGoal')).toBeNull();
  });
});

describe('the Christmas race (design/g51 section 6)', () => {
  it(`starts ${RACE_WEEKS} weeks before Christmas week and not before`, () => {
    expect(raceFor(xmas(16), LEAD)).toBeNull();
    expect(raceFor(xmas(17), LEAD)).not.toBeNull();
    expect(raceFor(xmas(20), LEAD)?.countdown.final).toBe(true);
    expect(raceFor(xmas(21), LEAD)).toBeNull();
    expect(raceFor({ ...startingGame(1, 'normal', levelById('first-steps')), week: 18 }, LEAD)).toBeNull();
  });
  it('with no single out: nobody on your side, his single not out yet, and the dates', () => {
    const r = raceFor(xmas(17), LEAD)!;
    expect(r.mine).toBeNull();
    expect(r.rival).toMatchObject({ name: 'Barnaby Sprout', title: 'Gravy for Two', pos: null, out: false, outWeek: 19, outDate: '14 Dec' });
    expect(r.decided).toBe('21 Dec');
    expect(r.lastBookWeek).toBe(20 - LEAD);
  });
  it('shows your best-placed single and how it moved, and his once he is in the chart', () => {
    const s = xmas(20, {
      releases: [single('a', 12, 9, 7), single('b', 17, 2, 2)],
      chart: {
        lastWeek: [{ releaseId: 'b', title: 'Song b', position: 5, weeklySales: 1 }],
        thisWeek: [
          { releaseId: 'rival-09-w19', title: 'Barnaby Sprout', position: 1, weeklySales: 3, status: 'new' },
          { releaseId: 'b', title: 'Song b', position: 2, weeklySales: 2 },
          { releaseId: 'a', title: 'Song a', position: 9, weeklySales: 1 },
        ],
      },
    });
    const r = raceFor(s, LEAD)!;
    expect(r.mine).toMatchObject({ title: 'Song b', pos: 2, move: { kind: 'up', n: 3 }, weeksIn: 2, scheduled: false });
    expect(r.rival).toMatchObject({ pos: 1, move: { kind: 'new', n: 0 }, out: true });
  });
  it('shows a single that is booked but not out yet, with its date', () => {
    const r = raceFor(xmas(17, { releases: [single('c', 19, null, 0)] }), LEAD)!;
    expect(r.mine).toMatchObject({ title: 'Song c', pos: null, scheduled: true, outDate: '14 Dec' });
  });
  it('has every word it uses', () => {
    const t = xmasText.scenarios.christmas;
    for (const k of ['briefGoal', 'raceNote', 'raceBlurb', 'raceAhead', 'raceBehindLead', 'raceBehind'] as const) {
      expect(levelWord(xmas(17), k)).toBe(t[k]);
    }
    const race = en.release.race;
    for (const v of Object.values(race)) expect(typeof v === 'string' ? v.length : Object.keys(v).length).toBeGreaterThan(0);
    expect(textAt('scenarios.christmas.rivalSingle')).toBe('Gravy for Two');
  });
});

describe('two scandals in one week (design/g51 screen 11)', () => {
  // play Balanced until a week opens with two scandals waiting
  function twoScandals(): GameState {
    const e = envFor(XMAS, 'normal'); const ctx = weekContextFor('normal', XMAS);
    for (let seed = 1; seed < 60; seed++) {
      let s = startingGame(seed, 'normal', XMAS);
      while (s.week < 16 && !s.outcome) {
        s = advanceWeek(botWeek(s, POLICIES.balanced, e), ctx).state;
        if (waitingDecisions(s).filter((d) => d.answer === undefined && isTroubleScandal(d)).length === 2) return s;
      }
    }
    throw new Error('no week with two scandals');
  }
  const s = twoScandals();
  const scandals = waitingDecisions(s).filter((d) => d.answer === undefined && isTroubleScandal(d));

  it('starts the first card from the band\'s hype and the second from where ignoring the first leaves it', () => {
    const cards = inboxCards(s);
    const h = scandalHype(s, cards);
    const order = cards.flatMap((c) => (c.kind === 'decision' && isTroubleScandal(c.d) ? [c.d] : []));
    expect(h.count).toBe(2);
    expect(h.start).toBe(s.band.hype);
    expect(h.from.get(order[0].id)).toBe(s.band.hype);
    expect(h.from.get(order[1].id)).toBe(Math.max(0, s.band.hype + ignoreCost([order[0]])));
    expect(h.ignoreAll).toBe(Math.max(0, s.band.hype + ignoreCost(scandals)));
  });
  it('once one is answered, the other starts from what that answer costs', () => {
    const [a, b] = scandals;
    const apologise = a.choices.find((c) => c.id === 'apologise')!;
    const answered: GameState = { ...s, decisions: (s.decisions ?? []).map((d) => (d.id === a.id ? { ...d, answer: apologise.id } : d)) };
    const h = scandalHype(answered, inboxCards(answered));
    const cost = apologise.effects.reduce((t, e) => t + (e.kind === 'hype' ? e.amount : 0), 0);
    expect(h.count).toBe(1);
    expect(h.from.get(b.id)).toBe(Math.max(0, s.band.hype + cost));
  });
  it('has the words for the total line and the position line', () => {
    expect(en.decisions.scandalsTwo).toContain('Ignore both');
    expect(en.decisions.swipeForOther).toContain('{kind}');
  });
});
