// calendar.ts -- a level's real calendar (g52): week number to date, weeks to Christmas, and whether a venue is in season.
//
// A level that carries `calendar: { startDay, startMonth }` says which Monday its week 1 is. Every date after that is plain
// arithmetic on whole days: never the device clock, so a date is the same on every phone. No year is ever stored or shown,
// so February is always 28 days long and the game carries on across New Year without knowing which one it is.

export interface Calendar {
  /** the day of the month week 1 starts on (a Monday) */
  startDay: number;
  /** 1 to 12 */
  startMonth: number;
}

export interface CalendarDate {
  day: number;
  /** 1 to 12 */
  month: number;
}

const MONTH_DAYS: readonly number[] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const YEAR_DAYS = 365;
/** Christmas Day is the 25th of December. */
const CHRISTMAS: CalendarDate = { day: 25, month: 12 };

/** The day of the year (0 to 364) for a date. */
function dayIndex(d: CalendarDate): number {
  let n = 0;
  for (let m = 1; m < d.month; m++) n += MONTH_DAYS[m - 1];
  return n + d.day - 1;
}

/** The date for a day of the year (0 to 364). */
function dateOfIndex(i: number): CalendarDate {
  let left = i;
  for (let m = 1; m <= 12; m++) {
    if (left < MONTH_DAYS[m - 1]) return { day: left + 1, month: m };
    left -= MONTH_DAYS[m - 1];
  }
  return { day: 1, month: 1 };
}

/** The date a week starts on (a Monday). Week 1 is the calendar's start; later weeks are 7 days apart, and the year rolls over. */
export function dateForWeek(cal: Calendar, week: number): CalendarDate {
  const offset = (week - 1) * 7;
  const start = dayIndex({ day: cal.startDay, month: cal.startMonth });
  return dateOfIndex((((start + offset) % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS);
}

/** "9 Nov": the date as the status bar shows it. `months` is the list of short month names, January first. */
export function formatDate(d: CalendarDate, months: readonly string[]): string {
  return `${d.day} ${months[d.month - 1]}`;
}

/** The week that holds Christmas Day: the first week whose Monday is within six days before it. For week 1 on 10 August that is week 20. */
export function christmasWeek(cal: Calendar): number {
  const start = dayIndex({ day: cal.startDay, month: cal.startMonth });
  const days = (((dayIndex(CHRISTMAS) - start) % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS;
  return Math.floor(days / 7) + 1;
}

/** How many whole weeks to go until Christmas week: 19 in week 1, 1 in week 19, and 0 in Christmas week itself and after it. */
export const weeksToChristmas = (cal: Calendar, week: number): number => Math.max(0, christmasWeek(cal) - week);

/** True in the week that holds Christmas Day. */
export const isChristmasWeek = (cal: Calendar, week: number): boolean => week === christmasWeek(cal);

// ---- Seasonal venues ----

export interface Season {
  /** the first week the venue is open (leave out for open from the start) */
  fromWeek?: number;
  /** the last week the venue is open (leave out for open to the end) */
  toWeek?: number;
}

export type SeasonState = 'open' | 'early' | 'over';

/** Whether a venue with a season is open in `week`: 'early' before its first week, 'over' after its last. A venue with no season is always open. */
export function seasonIn(v: Season, week: number): SeasonState {
  if (v.fromWeek !== undefined && week < v.fromWeek) return 'early';
  if (v.toWeek !== undefined && week > v.toWeek) return 'over';
  return 'open';
}
