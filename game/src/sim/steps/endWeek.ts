// Step 8: refill the weekly actions, write the week into the log and move on to the next week.

import type { WeekStep } from '../advanceWeek';

export const endWeek: WeekStep = (state, ctx) => {
  const wagesPaid = ctx.events.reduce((sum, e) => (e.type === 'wage' ? sum + e.wages : sum), 0);
  return {
    state: {
      ...state,
      week: state.week + 1,
      actionsLeft: { ...ctx.tuning.actionsPerHub },
      log: [
        ...state.log,
        {
          week: ctx.start.week,
          cashBefore: ctx.start.cash,
          cashAfter: state.cash,
          wagesPaid,
          hypeDelta: state.band.hype - ctx.start.band.hype,
          notes: [],
        },
      ],
    },
    events: [],
  };
};
