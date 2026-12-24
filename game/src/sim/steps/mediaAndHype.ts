// Step 4: media and hype. The slice has hype decay only; press, ads and Fixer blowback come in Phase 2.
//
// The label side of the week also runs here, before the decay so the labels see the hype the player built:
// old offers lapse, this week's pitches are answered (to be read next week), the contract ticks down, and
// singles going on sale or finishing their run are announced. Sales and the chart are step 5 (g09).
//
// g14: hype no longer fades by itself. A label that holds the contract lines up a promo stunt now and then; the
// player can do it (buzz up, moods down) or turn it down (a little buzz lost). Hype only cools once the band has had
// no gig, release or promo for a while. g22: decisions resolve here too. g15: promo the band books for its own singles runs here too, after the label's.

import type { WeekStep } from '../advanceWeek';
import type { WeekEvent } from '../events';
import { answerPitches, expireReplies, promoDecision, resolvePromo, rollPromo, tickDeal } from '../labels';
import { resolvePromos } from '../promo';
import { addDecision, resolveDecisions } from '../decisions';
import { releaseEvents } from '../release';
import { resolveInterviews, rollScandal } from '../press';
import { rollRivalStunt } from '../rival';
import { rollTrouble } from '../trouble';
import { acceptFillIns, answerFestivals, rollFillIn } from '../festivals';
import { imageWeek } from '../image';
import { finishVideos } from '../videos';

export const mediaAndHype: WeekStep = (start, ctx) => {
  const events: WeekEvent[] = [];

  let state = expireReplies(start);
  const answered = answerPitches(state);
  state = answered.state;
  events.push(...answered.events);

  const releases = releaseEvents(state);
  events.push(...releases);

  // This week's promo (if the label lined one up) is carried out, or turned down, before the contract ticks down.
  let active = ctx.events.some((e) => e.type === 'gigReview') || releases.some((e) => e.type === 'releaseLive');
  const done = resolvePromo(state);
  state = done.state;
  events.push(...done.events);
  active = active || done.active;

  // g15: promo the band booked for its own singles (videos, radio sessions) is carried out the same way.
  const own = resolvePromos(state);
  state = own.state;
  events.push(...own.events);
  active = active || own.active;

  // g67: videos paid for this week are finished, and go on air next week.
  if (ctx.rules?.videos) {
    const filmed = finishVideos(state, ctx.rules.videos);
    state = filmed.state;
    events.push(...filmed.events);
    active = active || filmed.active;
  }

  // g28: interviews the band booked are carried out.
  const talked = resolveInterviews(state);
  state = talked.state;
  events.push(...talked.events);
  active = active || talked.active;

  // g22: answered decisions, and unanswered ones whose deadline is this week (their default), are carried out.
  // g36: a fill-in the band said yes to books its festival first, as the decision is carried out right after.
  state = acceptFillIns(state);
  const decided = resolveDecisions(state);
  state = decided.state;
  events.push(...decided.events);

  // g36: festivals answer the week before their decision date, so the answer is there to read when it comes round.
  const answered2 = answerFestivals(state);
  state = answered2.state;
  events.push(...answered2.events);

  const ticked = tickDeal(state);
  state = ticked.state;
  events.push(...ticked.events);

  // While the contract runs, the label may line up a stunt for next week; it arrives in the inbox (g22).
  const next = rollPromo(state);
  if (next) state = addDecision(state, promoDecision(next, state.week + 1));

  // g28: in a level with scandals, one may break now and then; it arrives in the inbox for next week.
  // g53: a level with trouble uses its own roll instead: every member's own chance, up to two a week, answered next week.
  const trouble = ctx.rules?.trouble;
  if (trouble) state = rollTrouble(state, trouble).state;
  else {
    const scandal = rollScandal(state, ctx.tuning.scandalsFromWeek);
    if (scandal) state = addDecision(state, scandal);
  }

  // g35: in a level with a rival band, it may pull a stunt now and then; it arrives in the inbox for next week.
  const stunt = rollRivalStunt(state);
  if (stunt) state = stunt;

  // g36: in a level with festivals, an act may drop out of one and the band is asked to fill in; it arrives in the inbox.
  const fillIn = rollFillIn(state);
  if (fillIn) state = fillIn;

  // Quiet weeks: remember the last busy one, and cool off only once the band has been quiet long enough.
  const lastActive = active ? state.week : (state.lastActiveWeek ?? state.week);
  if (state.lastActiveWeek !== lastActive) state = { ...state, lastActiveWeek: lastActive };
  const idleAfter = ctx.tuning.hypeDecayAfterIdleWeeks;
  const idle = idleAfter !== undefined && state.week - lastActive >= idleAfter;
  // g27: from the ramp week the decay grows by a fixed step each week, on top of the normal decay. Off when either is missing.
  const rampFrom = ctx.tuning.hypeDrainRampFromWeek;
  const rampStep = ctx.tuning.hypeDrainRampPerWeek ?? 0;
  const draining = rampFrom !== undefined && rampStep > 0 && state.week >= rampFrom;
  const drain = draining ? rampStep * (state.week - rampFrom + 1) : 0;
  if (draining && state.week === rampFrom) events.push({ type: 'gossip', textKey: 'band.event.hypeDrainStarts' });
  const loss = ctx.tuning.hypeDecayPerWeek + (idle ? (ctx.tuning.hypeIdleDecayPerWeek ?? 0) : 0) + drain;

  const from = state.band.hype;
  const to = Math.max(0, from - loss);
  if (to !== from) {
    state = { ...state, band: { ...state.band, hype: to } };
    events.push({ type: 'hypeChange', from, to, reason: 'decay' });
  }

  // g66: on a level with Image, the look ages and hype is held under what it allows.
  const image = ctx.rules?.image;
  if (image) {
    const held = imageWeek(state, image);
    state = held.state;
    events.push(...held.events);
  }
  return { state, events };
};
