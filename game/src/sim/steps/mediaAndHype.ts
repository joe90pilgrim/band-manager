// Step 4: media and hype. The slice has hype decay only; press, ads and Fixer blowback come in Phase 2.
//
// The label side of the week also runs here, before the decay so the labels see the hype the player built:
// old offers lapse, this week's pitches are answered (to be read next week), the contract ticks down, and
// singles going on sale or finishing their run are announced. Sales and the chart are step 5 (g09).
//
// g14: hype no longer fades by itself. A label that holds the contract runs a promo stunt now and then, which
// builds buzz and annoys the band; hype only cools once the band has had no gig, release or promo for a while.

import type { WeekStep } from '../advanceWeek';
import type { WeekEvent } from '../events';
import { answerPitches, expireReplies, promoMoodFor, rollPromo, tickDeal } from '../labels';
import { BAND_RULES } from '../band';
import { releaseEvents } from '../release';

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

export const mediaAndHype: WeekStep = (start, ctx) => {
  const events: WeekEvent[] = [];

  let state = expireReplies(start);
  const answered = answerPitches(state);
  state = answered.state;
  events.push(...answered.events);

  const releases = releaseEvents(state);
  events.push(...releases);

  // The label's promo runs before the contract ticks down, so the last week of a deal still counts.
  let active = ctx.events.some((e) => e.type === 'gigReview') || releases.some((e) => e.type === 'releaseLive');
  const promo = rollPromo(state);
  if (promo) {
    active = true;
    events.push({ type: 'labelPromo', labelId: promo.labelId, stuntIndex: promo.stuntIndex, hype: promo.hype });
    const from = state.band.hype;
    const to = clamp(from + promo.hype, 0, 100);
    const members = state.band.members.map((m) => {
      const delta = promoMoodFor(m.traits);
      const mood = clamp(m.mood + delta, BAND_RULES.mood.min, BAND_RULES.mood.max);
      if (mood !== m.mood) events.push({ type: 'moodChange', memberId: m.id, from: m.mood, to: mood, reasonKey: 'band.moodReason.labelPromo' });
      return mood === m.mood ? m : { ...m, mood };
    });
    state = { ...state, band: { ...state.band, hype: to, members } };
    if (to !== from) events.push({ type: 'hypeChange', from, to, reason: 'label' });
  }

  const ticked = tickDeal(state);
  state = ticked.state;
  events.push(...ticked.events);

  // Quiet weeks: remember the last busy one, and cool off only once the band has been quiet long enough.
  const lastActive = active ? state.week : (state.lastActiveWeek ?? state.week);
  if (state.lastActiveWeek !== lastActive) state = { ...state, lastActiveWeek: lastActive };
  const idleAfter = ctx.tuning.hypeDecayAfterIdleWeeks;
  const idle = idleAfter !== undefined && state.week - lastActive >= idleAfter;
  const loss = ctx.tuning.hypeDecayPerWeek + (idle ? (ctx.tuning.hypeIdleDecayPerWeek ?? 0) : 0);

  const from = state.band.hype;
  const to = Math.max(0, from - loss);
  if (to !== from) {
    state = { ...state, band: { ...state.band, hype: to } };
    events.push({ type: 'hypeChange', from, to, reason: 'decay' });
  }
  return { state, events };
};
