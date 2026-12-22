// Step 1: pay wages, loan interest and overheads. Cash may go below 0 here; step 7 decides if that's fatal.
// The slice has no loans, so loan interest is always 0 until the Fixer arrives.

// g60: in a week away, the wages are also written in the tour's accounts.

import type { WeekStep } from '../advanceWeek';
import { chargeWages } from '../tour';
import { crewWages } from '../crew';

export const payUpkeep: WeekStep = (state, ctx) => {
  const wages = state.band.members.reduce((sum, m) => sum + m.weeklyWage, 0);
  const loanInterest = 0;
  const overheads = ctx.tuning.overheadsPerWeek;
  const crew = crewWages(state, ctx.rules?.crew);   // g61: at home and away
  const total = wages + crew + loanInterest + overheads;
  const cash = state.cash - total;
  return {
    state: chargeWages({ ...state, cash }, wages, crew),
    events: [{ type: 'wage', wages, ...(crew > 0 ? { crew } : {}), loanInterest, overheads, total, cashAfter: cash }],
  };
};
