// calendar.test.ts -- g52: week number to date, weeks to Christmas, and seasonal venues.
import { describe, it, expect } from 'vitest';
import en from '../src/content/en.json';
import { christmasWeek, dateForWeek, formatDate, isChristmasWeek, seasonIn, weeksToChristmas, type Calendar } from '../src/sim/calendar';
import { scenarioById } from '../src/content/scenarios';

const XMAS: Calendar = { startDay: 10, startMonth: 8 };
const show = (cal: Calendar, week: number): string => formatDate(dateForWeek(cal, week), en.status.months);

describe('the date for a week', () => {
  it('starts on the day the level says', () => expect(show(XMAS, 1)).toBe('10 Aug'));
  it('is 2 November in week 13', () => expect(show(XMAS, 13)).toBe('2 Nov'));
  it('is Monday 21 December in week 20', () => expect(show(XMAS, 20)).toBe('21 Dec'));
  it('goes up by seven days a week, across month ends', () => {
    expect([2, 3, 4, 5].map((w) => show(XMAS, w))).toEqual(['17 Aug', '24 Aug', '31 Aug', '7 Sep']);
  });
  it('carries on into the new year in free play, with no year', () => {
    expect([21, 22, 23].map((w) => show(XMAS, w))).toEqual(['28 Dec', '4 Jan', '11 Jan']);
    expect(show(XMAS, 1 + 52)).toBe('9 Aug');   // 364 days on, as there is no leap day
  });
  it('is the same every time: plain arithmetic, no clock', () => {
    for (let w = 1; w <= 30; w++) expect(dateForWeek(XMAS, w)).toEqual(dateForWeek({ ...XMAS }, w));
  });
  it('works from another start date', () => expect(show({ startDay: 1, startMonth: 9 }, 17)).toBe('22 Dec'));
});

describe('weeks to Christmas', () => {
  it('puts Christmas in week 20 for a 10 August start', () => expect(christmasWeek(XMAS)).toBe(20));
  it('counts down from 19 in week 1 to 1 in week 19', () => {
    expect(weeksToChristmas(XMAS, 1)).toBe(19);
    expect(weeksToChristmas(XMAS, 13)).toBe(7);
    expect(weeksToChristmas(XMAS, 19)).toBe(1);
  });
  it('is 0 in Christmas week, and stays 0 after it', () => {
    expect(weeksToChristmas(XMAS, 20)).toBe(0);
    expect(weeksToChristmas(XMAS, 25)).toBe(0);
    expect(isChristmasWeek(XMAS, 20)).toBe(true);
    expect(isChristmasWeek(XMAS, 19)).toBe(false);
  });
  it('agrees with the level: 20 weeks, ending in Christmas week', () => {
    const level = scenarioById('level-4')!;
    expect(level.calendar).toEqual(XMAS);
    expect(christmasWeek(level.calendar!)).toBe(level.turnLimitWeeks);
  });
});

describe('seasonal venues', () => {
  const bonfire = { fromWeek: 13, toWeek: 13 };
  const grotto = { fromWeek: 17, toWeek: 19 };
  it('is closed before its season, open in it and closed after it', () => {
    expect([12, 13, 14].map((w) => seasonIn(bonfire, w))).toEqual(['early', 'open', 'over']);
    expect([16, 17, 18, 19, 20].map((w) => seasonIn(grotto, w))).toEqual(['early', 'open', 'open', 'open', 'over']);
  });
  it('is always open with no season, or with only one end', () => {
    expect([1, 20, 99].map((w) => seasonIn({}, w))).toEqual(['open', 'open', 'open']);
    expect(seasonIn({ fromWeek: 5 }, 4)).toBe('early');
    expect(seasonIn({ fromWeek: 5 }, 50)).toBe('open');
    expect(seasonIn({ toWeek: 5 }, 6)).toBe('over');
  });
});
