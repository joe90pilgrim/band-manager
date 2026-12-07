// Step 4: media and hype. The slice has hype decay only; press, ads and Fixer blowback come in Phase 2.
//
// The label side of the week also runs here, before the decay so the labels see the hype the player built:
// old offers lapse, this week's pitches are answered (to be read next week), the contract ticks down, and
// singles going on sale or finishing their run are announced. Sales and the chart are step 5 (g09).

import type { WeekStep } from '../advanceWeek';
import type { WeekEvent } from '../events';
import { answerPitches, expireReplies, tickDeal } from '../labels';
import { releaseEvents } from '../release';

export const mediaAndHype: WeekStep = (start, ctx) => {
  const events: WeekEvent[] = [];

  let state = expireReplies(start);
  const answered = answerPitches(state);
  state = answered.state;
  events.push(...answered.events);

  events.push(...releaseEvents(state));

  const ticked = tickDeal(state);
  state = ticked.state;
  events.push(...ticked.events);

  const from = state.band.hype;
  const to = Math.max(0, from - ctx.tuning.hypeDecayPerWeek);
  if (to !== from) {
    state = { ...state, band: { ...state.band, hype: to } };
    events.push({ type: 'hypeChange', from, to, reason: 'decay' });
  }
  return { state, events };
};
