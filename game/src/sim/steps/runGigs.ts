// Step 3: play this week's booked gigs (SPEC-gameplay.md section 4.4).
//
// Each booked gig is performed live and reviewed by the music system (see sim/gigs.ts). The night's money
// goes into the cash and its hype change onto the band, and a gigReview event goes to the week summary.
// Member moods follow the score in step 6, which reads these events. A gig nobody could play (everyone
// resting) is called off: it leaves no review and costs nothing. Pure, like every step.

import type { WeekStep } from '../advanceWeek';
import type { WeekEvent } from '../events';
import { BAND_RULES, availableMembers, type BandRules } from '../band';
import { showPractice, type LessonRules } from '../lessons';
import { recordSale } from '../merch';
import { GIG_RULES, playGig, type GigRules } from '../gigs';
import { gigStateWithFeud } from '../feud';
import { cityOf, finishLeg, type TourRules } from '../tour';
import { withSoundEngineer } from '../crew';

export function makeRunGigs(rules: GigRules = GIG_RULES, bandRules: BandRules = BAND_RULES, lessons?: LessonRules, tour?: TourRules): WeekStep {
  return (start) => {
    let state = start;
    const events: WeekEvent[] = [];

    for (const booking of start.bookings) {
      if (booking.kind !== 'gig' || booking.week !== start.week || booking.result) continue;
      // g34: at Rows and above the siblings' playing wobbles (only for the performance; nothing is saved)
      // g61: on a tour show a sound engineer makes everyone sound better (again, for the performance only)
      const heard = gigStateWithFeud(state, booking.id);
      const played = playGig(booking.tour ? withSoundEngineer(heard, tour?.crew) : heard, booking, rules, bandRules);
      if (!played) continue;

      const hypeFrom = state.band.hype;
      state = recordSale(state, { units: played.merchUnits, revenue: played.result.merch ?? 0 });
      state = {
        ...state,
        cash: state.cash + played.net,
        band: { ...state.band, hype: played.hypeAfter },
        bookings: state.bookings.map((b) => (b.id === booking.id ? { ...b, result: played.result } : b)),
      };
      events.push({ type: 'gigReview', bookingId: booking.id, venueId: booking.venueId ?? '', review: played.result, ...(booking.tour && tour ? { tourPlace: cityOf(tour, booking) } : {}) });
      if (played.hypeAfter !== hypeFrom) events.push({ type: 'hypeChange', from: hypeFrom, to: played.hypeAfter, reason: 'gig' });
      // g59: playing helps too: everyone on stage gets a little back
      if (lessons) {
        const onStage = new Set(availableMembers(state).map((m) => m.id));
        const practised = showPractice(state.band.members, onStage, lessons);
        state = { ...state, band: { ...state.band, members: practised.members } };
        if (practised.gains.length > 0) events.push({ type: 'showPractice', bookingId: booking.id, venueId: booking.venueId ?? '', gains: practised.gains });
      }
    }
    // g60: the last week of a leg: its money is added up
    if (tour) {
      const home = finishLeg(state, tour);
      state = home.state;
      events.push(...home.events);
    }
    return { state, events };
  };
}

const normalRunGigs = makeRunGigs();

/** g13a: venue fees come from the level's gig rules when the week context carries them. */
export const runGigs: WeekStep = (state, ctx) =>
  (ctx.rules?.gigs || ctx.rules?.band ? makeRunGigs(ctx.rules.gigs ?? GIG_RULES, ctx.rules.band ?? BAND_RULES, ctx.rules.lessons, ctx.rules.tour) : normalRunGigs)(state, ctx);
