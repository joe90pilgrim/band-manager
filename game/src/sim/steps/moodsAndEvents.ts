// Step 6: member moods and random backstage events (SPEC-gameplay.md section 4.1).
//
// Mood rises with paid wages, good reviews, chart climbs and rest weeks. It falls with unpaid wages, bad
// reviews, overwork and ego clashes, and it drifts back towards its starting level. A member below the
// low-mood line may miss a rehearsal or quit. Then chemistry is worked out, a bit of gossip may happen
// (g17: usually about a member's traits, if they have any), and every fourth week the hire market gets a
// fresh set of faces. A party animal tires faster and is now and then buzzing for next week's gig. g54: someone in a
// rehab bed rests like a rest week but gets no rest-week mood; coming back costs a little mood (rehab.ts).
//
// Every random draw comes from streamFor(state, purpose, id).

import type { WeekStep } from '../advanceWeek';
import type { WeekEvent, WageEvent, GigReviewEvent, ChartMoveEvent } from '../events';
import type { BandMember } from '../../state/types';
import { intIn, streamFor } from '../../state/rng';
import { deckFor, drawEvent } from '../eventsDeck';
import { feudWeek } from '../feud';
import { comingBack, isAway, rehabWeek } from '../rehab';
import { finishLessons, lessonMood, lessonsThisWeek } from '../lessons';
import { awayLeg, backIsOut, legDefById, tourStamina, tourWeek, travelTired } from '../tour';
import { lessTired } from '../crew';
import { advertsWeek } from '../adverts';
import { bluesFor, signedTier } from '../labels';
import { BAND_RULES, chemistryOf, clashPairs, generateHirePool, type BandRules, type GossipTuning } from '../band';

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

type Flags = Pick<BandMember, 'resting' | 'nextGigPenalty' | 'missedRehearsal' | 'nextGigBoost'>;

const PARTY = 'party_animal';

/** A story picked by weight. `r` is drawn once. */
function byWeight(r: () => number, list: readonly GossipTuning[]): GossipTuning {
  let roll = r() * list.reduce((sum, g) => sum + g.weight, 0);
  return list.find((g) => (roll -= g.weight) < 0) ?? list[list.length - 1];
}

/** Copy a member with some temporary flags switched on or off. `undefined` removes the key (saves never hold undefined). */
function withFlags(m: BandMember, patch: { [K in keyof Flags]?: Flags[K] | undefined }): BandMember {
  const out: BandMember = { ...m };
  for (const key of Object.keys(patch) as (keyof Flags)[]) {
    if (patch[key] === undefined) delete out[key];
    else (out as unknown as Record<string, unknown>)[key] = patch[key];
  }
  return out;
}

interface Part { key: string; delta: number }

export function makeMoodsAndEvents(rules: BandRules): WeekStep {
  const { band: bt, mood: mt } = rules;
  const w = bt.weekly;

  return (state, ctx) => {
    const events: WeekEvent[] = [];

    // What happened earlier this week
    const wage = ctx.events.find((e): e is WageEvent => e.type === 'wage');
    const unpaid = !!wage && wage.cashAfter < 0;
    const reviews = ctx.events.filter((e): e is GigReviewEvent => e.type === 'gigReview');
    const goodReviews = reviews.filter((e) => e.review.finalReviewOutOf10 >= w.goodReviewScore).length;
    const badReviews = reviews.filter((e) => e.review.finalReviewOutOf10 <= w.badReviewScore).length;
    const climbed = ctx.events.some((e): e is ChartMoveEvent => e.type === 'chartMove' && e.to !== null && (e.from === null || e.to < e.from));
    const sessions = state.bookings.filter((b) => b.week === state.week).length;
    const clashing = new Set(
      clashPairs(state.band.members, mt.egoClashThreshold) > 0
        ? state.band.members.filter((m) => m.ego > mt.egoClashThreshold).map((m) => m.id)
        : [],
    );

    // g43: big-label blues. Every week the band is signed, each member loses mood by the label's size.
    const tier = signedTier(state);
    const bluesStart = !!tier && !!state.labelDeal && state.labelDeal.signedWeek === state.week
      && state.band.members.some((m) => bluesFor(tier, m.traits) > 0);
    if (bluesStart) events.push({ type: 'gossip', textKey: 'band.event.labelBluesStart' });
    const bluesUnhappy: string[] = [];

    // g60: a week on the road tires everyone a bit more
    const tour = ctx.rules?.tour;
    const legNow = tour ? awayLeg(state) : undefined;
    const legDef = legNow && legDefById(tour!, legNow.id);
    const extra = legDef ? travelTired(legDef) : 0;

    // 1. Mood and stamina, one member at a time
    let members = state.band.members.map((m): BandMember => {
      const resting = !!m.resting;
      const parts: Part[] = [];
      // g34: a sibling who has stormed off sits out like a rest week, but it does her mood no good
      const inRehab = isAway(state, m.id);   // g54: in a bed this week
      const backOut = backIsOut(state, m.id);   // g60: lying down on a tour bus isn't a rest
      if (resting && state.feud?.away?.memberId !== m.id && !inRehab && !backOut) parts.push({ key: 'rest', delta: mt.restWeekGain });
      if (inRehab && comingBack(state, m.id) && ctx.rules?.rehab) parts.push({ key: 'rehabBack', delta: ctx.rules.rehab.returnMood });
      const taught = ctx.rules?.lessons ? lessonMood(state, m.id, ctx.rules.lessons) : 0;   // g59: some teachers sting
      if (taught !== 0) parts.push({ key: 'lesson', delta: taught });
      parts.push(unpaid ? { key: 'wagesMissed', delta: -mt.unpaidWagePenalty } : { key: 'wagesPaid', delta: w.wagesPaidBonus });
      if (!resting && goodReviews > 0) parts.push({ key: 'goodReview', delta: goodReviews * mt.goodReviewBonus });
      if (!resting && badReviews > 0) {
        const sensitive = 1 + (m.ego / 100) * w.egoReviewSensitivity;   // a big ego takes it harder
        parts.push({ key: 'badReview', delta: -Math.round(badReviews * mt.badReviewPenalty * sensitive) });
      }
      if (climbed) parts.push({ key: 'chartClimb', delta: mt.chartClimbBonus });

      const party = m.traits.includes(PARTY);
      const stamina = backOut ? m.stamina : tourStamina(m, { resting, sessions, extra }, rules, legNow ? lessTired(state, tour!.crew) : 0);
      if (!resting && stamina < w.overworkStaminaBelow) parts.push({ key: 'overwork', delta: -w.overworkPenalty });
      if (clashing.has(m.id)) parts.push({ key: 'egoClash', delta: -mt.egoClashMoodPenalty });
      const blues = tier ? bluesFor(tier, m.traits) : 0;
      if (blues > 0) parts.push({ key: 'labelBlues', delta: -blues });

      const before = m.mood + parts.reduce((sum, p) => sum + p.delta, 0);
      const pull = before > mt.startMood ? -Math.min(mt.weeklyDrift, before - mt.startMood)
        : before < mt.startMood ? Math.min(mt.weeklyDrift, mt.startMood - before) : 0;
      if (pull !== 0) parts.push({ key: 'drift', delta: pull });

      const mood = clamp(Math.round(before + pull), mt.min, mt.max);
      // g43: a line when the label is what tipped someone into unhappy
      if (blues > 0 && m.mood >= mt.lowMood && mood < mt.lowMood && mood + blues >= mt.lowMood) bluesUnhappy.push(m.id);
      if (mood !== m.mood) {
        // the reason shown is the biggest push, and settling down only counts when nothing else did
        const named = parts.filter((p) => p.key !== 'drift' && p.delta !== 0);
        const pool = named.length > 0 ? named : parts;
        const top = pool.reduce((best, p) => (Math.abs(p.delta) > Math.abs(best.delta) ? p : best), pool[0]);
        events.push({ type: 'moodChange', memberId: m.id, from: m.mood, to: mood, reasonKey: `band.moodReason.${top.key}` });
      }

      // A party animal may come out of the week buzzing: a better gig next week, if there is one.
      const buzzing = party && !resting && streamFor(state, 'party-buzz', m.id)() < bt.partyAnimal.gigBoostChance;
      if (buzzing) events.push({ type: 'gossip', textKey: 'band.event.partyBuzz', memberId: m.id });

      return withFlags({ ...m, mood, stamina }, {
        resting: undefined,                                               // the rest week is over
        missedRehearsal: undefined,                                       // last week's missed rehearsal is over
        nextGigPenalty: reviews.length > 0 && !resting ? undefined : m.nextGigPenalty,   // the gig has been played
        nextGigBoost: buzzing ? bt.partyAnimal.gigBoost : undefined,      // a buzz lasts one week only
      });
    });

    // 1b. g59: this week's lessons finish, on levels with lessons
    const lessonRules = ctx.rules?.lessons;
    if (lessonRules && lessonsThisWeek(state).length > 0) {
      const taught = finishLessons(state, members, lessonRules, { halfwayFrom: rules.band.rust?.halfwayFrom ?? 0 });
      members = taught.members;
      events.push(...taught.events);
    }

    for (const id of bluesUnhappy) events.push({ type: 'gossip', textKey: 'band.event.labelBluesUnhappy', memberId: id });

    // 2. Gossip: one story a week, sometimes. The story and the member are drawn as they always were;
    // then a member with a trait that has its own stories usually gets one of those instead.
    let chemistryNudge = 0;
    const gossipRng = streamFor(state, 'gossip');
    const generic = rules.gossip.filter((g) => !g.trait);
    if (members.length > 0 && generic.length > 0 && gossipRng() < mt.gossipChancePerWeek) {
      let story = byWeight(gossipRng, generic);
      const who = members[intIn(gossipRng, 0, members.length - 1)];
      const fits = rules.gossip.filter((g) => g.trait && who.traits.includes(g.trait));
      if (fits.length > 0 && gossipRng() < bt.personality.gossipTraitChance) story = byWeight(gossipRng, fits);
      members = members.map((m) => {
        if (m.id !== who.id) return m;
        if (story.kind === 'mood') return { ...m, mood: clamp(m.mood + story.delta, mt.min, mt.max) };
        if (story.kind === 'ego') return { ...m, ego: clamp(m.ego + story.delta, 0, 100) };
        return m;
      });
      if (story.kind === 'chemistry') chemistryNudge = story.delta;
      events.push({ type: 'gossip', textKey: `gossip.${story.id}`, memberId: who.id });
    }

    // 3. Low mood: a chance of walking out, and if not, a chance of missing rehearsal
    const staying: BandMember[] = [];
    for (const m of members) {
      if (m.mood >= mt.lowMood) { staying.push(m); continue; }
      if (m.locked) {
        // g27: a locked member never walks out. They sulk: a mood and chemistry penalty, and a story about it.
        const lines = bt.lockedSulkLines ?? [];
        const line = lines.length > 0 ? lines[intIn(streamFor(state, 'sulk-line', m.id), 0, lines.length - 1)] : 'band.event.lockedSulk';
        events.push({ type: 'gossip', textKey: line, memberId: m.id });
        chemistryNudge -= mt.sulkChemistryPenalty ?? 0;
        staying.push({ ...m, mood: clamp(m.mood - (mt.sulkMoodPenalty ?? 0), mt.min, mt.max) });
        continue;
      }
      if (streamFor(state, 'mood-quit', m.id)() < mt.walkoutChanceBelowLow) {
        events.push({ type: 'memberQuit', memberId: m.id, name: m.name, reasonKey: 'band.event.quitLowMood', ...(m.founder ? { mood: m.mood } : {}) });
        continue;
      }
      if (streamFor(state, 'mood-rehearsal', m.id)() < w.missedRehearsalChance) {
        events.push({ type: 'gossip', textKey: 'band.event.missedRehearsal', memberId: m.id });
        staying.push(withFlags(m, { missedRehearsal: true }));
      } else staying.push(m);
    }

    // 4. g34: the sibling feud moves, on the levels that have one (storming off and leaving for good happen here)
    const feud = feudWeek({ state, members: staying, events: [...ctx.events, ...events] });
    const band = feud ? feud.members : staying;
    if (feud) events.push(...feud.events);

    // 4b. g54: rehab: whoever's last week this was comes back, and everyone still in a bed sits out next week too
    const rehab = ctx.rules?.rehab ? rehabWeek(state, band, ctx.rules.rehab) : null;
    const inBeds = rehab ? rehab.members : band;
    if (rehab) events.push(...rehab.events);

    // 4c. g60: on tour, anyone worn out may put their back out, and whoever has misses next week too
    const onRoad = tour ? tourWeek(state, inBeds, tour) : null;
    const seated = onRoad ? onRoad.members : inBeds;
    if (onRoad) events.push(...onRoad.events);

    // 5. Chemistry (less a feud's penalty), and a fresh hire market every few weeks (for next week)
    const chemistry = feud ? Math.max(0, chemistryOf(seated, rules, chemistryNudge) - feud.chemistryPenalty) : chemistryOf(seated, rules, chemistryNudge);
    const next = { ...(onRoad ? onRoad.state : state), band: { ...state.band, members: seated, chemistry }, ...(feud ? { feud: feud.feud } : {}), ...(rehab ? { rehab: rehab.rehab } : {}) };
    const refresh = bt.hire.refreshWeeks > 0 && state.week % bt.hire.refreshWeeks === 0;
    // 6. g32: a backstage event, on the levels that have switched the deck on
    const deck = deckFor(state);
    const drawn = deck ? drawEvent(next, deck, { gigPlayed: reviews.length > 0 }).state : next;
    // 7. g65: replies to the adverts, on the levels that hire by advert. There's no hire market on those.
    if (ctx.rules?.adverts) {
      const post = advertsWeek(drawn, ctx.rules.adverts, rules);
      return { state: post.state, events: [...events, ...post.events] };
    }
    return {
      state: refresh ? { ...drawn, market: { ...drawn.market, hirePool: generateHirePool(next, rules, state.week + 1) } } : drawn,
      events,
    };
  };
}

const normalMoodsAndEvents = makeMoodsAndEvents(BAND_RULES);

/** g13a: the hire pool is paid at the level's wage scale when the week context carries its band rules. */
export const moodsAndEvents: WeekStep = (state, ctx) =>
  (ctx.rules?.band ? makeMoodsAndEvents(ctx.rules.band) : normalMoodsAndEvents)(state, ctx);
