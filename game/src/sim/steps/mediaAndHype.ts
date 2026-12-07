// Step 4: media and hype. The slice has hype decay only; press, ads and Fixer blowback come in Phase 2.

import type { WeekStep } from '../advanceWeek';

export const mediaAndHype: WeekStep = (state, ctx) => {
  const from = state.band.hype;
  const to = Math.max(0, from - ctx.tuning.hypeDecayPerWeek);
  if (to === from) return { state, events: [] };
  return {
    state: { ...state, band: { ...state.band, hype: to } },
    events: [{ type: 'hypeChange', from, to, reason: 'decay' }],
  };
};
