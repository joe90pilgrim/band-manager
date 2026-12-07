// Step 5: sales, then the chart. Stub: rolls this week's chart into last week's and keeps it as it was.
// g09 fills it (weekly sales as sale events, the new Top 40, chartMove events).

import type { WeekStep } from '../advanceWeek';

export const salesAndChart: WeekStep = (state) => ({
  state: { ...state, chart: { thisWeek: state.chart.thisWeek, lastWeek: state.chart.thisWeek } },
  events: [],
});
