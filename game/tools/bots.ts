// bots.ts -- scripted players for the balance sweep (ticket g11).
//
// g24: a bot plays any level it is given (its venues, overrides, unlocked systems and objectives), and answers
// the decision inbox with its own simple policy.
//
// A bot plays a level through the same pure sim functions the screens call (sim/band, sim/studio,
// sim/labels, sim/release, sim/gigs) and the same Advance Week resolver. It never changes the rules and
// never reaches into the state behind the sim's back: anything it does, a player could do with taps.
//
// All four bots share one decision engine. What makes them different is their Policy: which studio they
// use, which gigs they book and at what price, who they hire, which label they sign with, and whether
// they look after the band. The engine is deterministic: the same seed always gives the same run.

import tuning from '../src/content/tuning.json';
import testLevel from '../test/fixtures/test-level.json';
import testLevelText from '../test/fixtures/test-level.en.json';
import { newGame } from '../src/state/store';
import { difficultyOf, mergeTuning, rulesForLevel, tuningFor, startingCashFor, type LevelRules, type Tunable } from '../src/sim/difficulty';
import { scenarioById, scenarioTextById } from '../src/content/scenarios';
import type { ScenarioDefinition } from '../src/content/schema';
import type { BandMember, BandRole, Decision, DecisionEffect, Difficulty, GameState, TourRoomId, GenreStyle, ObjectiveProgress, StudioTier } from '../src/state/types';
import { advanceWeek, type ObjectiveDef, type WeekContext, type WeekTuning } from '../src/sim/advanceWeek';
import { checkObjectives } from '../src/sim/steps/checkObjectives';
import { answerDecision } from '../src/sim/decisions';
import { feudOf, feudSetupFor, peaceTalks } from '../src/sim/feud';
import { changeLook, hypeLimit, imageOf, lookRefusal, soundOf, suitsSound, type LookChoice } from '../src/sim/image';
import { VIDEO_IDEAS, canHaveVideo, makeVideo, videoRefusal, videosOf, type VideoOrder } from '../src/sim/videos';
import { joiningMembers, openApplicants, placeAdvert, roleRefusal, runningAdverts, takeOn, takeOnRefusal, turnDown, withoutMarket } from '../src/sim/adverts';
import { BAND_RULES, ROLES, fireMember, giftMember, hireMember, restMember, startBand, trainMember, type ActionResult } from '../src/sim/band';
import {
  STUDIO_RULES, bestTake, bookSession, hitPotential, licenseSong, masterSession, openSession, originalHook,
  startOriginal, studioActionsAvailable, type StudioResult,
} from '../src/sim/studio';
import { canReleaseThroughLabel, openOffers, pitchRecording, signOffer, type LabelResult } from '../src/sim/labels';
import { isSelfRelease, releasePhase, scheduleRelease, weekOnSale, type ReleaseResult } from '../src/sim/release';
import { isTroubleScandal, keepBusy, riskOf, type KeepBusyResult } from '../src/sim/trouble';
import { bookLesson } from '../src/sim/lessons';
import { awayLeg, bookLeg, isOnTour, latestStart, legClosed, legEnd, nextLeg, pullShow, roomFit, roomForecasts, tiredForecast, tourSkill, tourTotal, travelCost, type TourRules } from '../src/sim/tour';
import { crewWages, hireCrew, type CrewJob } from '../src/sim/crew';
import { royaltiesTotal, startCatalogue } from '../src/sim/catalogue';
import { bedsFree, sendRefusal, sendToRehab, type SendResult } from '../src/sim/rehab';
import { bookPromo, promoCost, type PromoResult } from '../src/sim/promo';
import { bookInterview, qualityOf, type InterviewResult } from '../src/sim/press';
import { SLOT_IDS, anyChance, applyToFestival, festivalDefs, festivalScore, festivalStatus, slotChance } from '../src/sim/festivals';
import { orderCost, orderMerch, rangeById, stockLeft, type MerchResult } from '../src/sim/merch';
import { attendanceFor, bookGig, leadSong, moneyFor, openVenues, styleBadge, type GigResult, type GigVenue } from '../src/sim/gigs';

// ---- The level, and the game as the app starts it ----

export interface Level { scenario: ScenarioDefinition; text: Record<string, unknown> }

/** Levels that only exist for testing (not in the campaign), by id. */
const TEST_LEVELS: Record<string, Level> = {
  'test-level': { scenario: testLevel as unknown as ScenarioDefinition, text: testLevelText },
};

/** A campaign level, or a test level, by id. Throws on an id nobody knows. */
export function levelById(id: string): Level {
  const scenario = scenarioById(id);
  if (scenario) return { scenario, text: scenarioTextById(id) ?? {} };
  const test = TEST_LEVELS[id];
  if (test) return test;
  throw new Error(`unknown level "${id}"`);
}

type Tuning = Tunable & typeof tuning;
/** tuning.json with the level's overrides on top (before difficulty). */
const levelTuning = (level: Level): Tuning => mergeTuning(tuning as Tuning, level.scenario.tuningOverrides ?? {});

/** The Advance Week context, built as App.tsx builds it. */
export const weekContextFor = (difficulty: Difficulty = 'normal', level: Level = levelById('first-steps')): WeekContext => ({
  tuning: tuningFor(levelTuning(level), difficulty).week as WeekTuning,
  scenario: { turnLimitWeeks: level.scenario.turnLimitWeeks, objectives: level.scenario.objectives as ObjectiveDef[] },
  rules: rulesForLevel(level.scenario, level.text, difficulty),
});
export const WEEK_CONTEXT: WeekContext = weekContextFor('normal');

/**
 * A fresh game on a level, as screens/Band.tsx startingGame makes it (that file is a screen, so it can't be
 * loaded in Node). The band name is left out: it comes from its own stream and changes nothing else.
 */
export function startingGame(seed: number, difficulty: Difficulty = 'normal', level: Level = levelById('first-steps')): GameState {
  const sc = level.scenario;
  const base = newGame({ seed, scenarioId: sc.id, bandName: 'Bot Band', style: 'rock', cash: startingCashFor(levelTuning(level), difficulty, sc.startingCash), actionsPerHub: 0 });
  const roster = { roles: sc.startingRoster.roles as BandRole[], skillRange: sc.startingRoster.skillRange, ...(FULL_ROSTER.has(sc.id) ? rosterExtras(level) : {}) };
  const rules = rulesForLevel(sc, level.text, difficulty);
  const hired = startBand({ ...base, actionsLeft: { ...tuning.week.actionsPerHub } }, roster, rules.band);
  const cast = rules.adverts ? withoutMarket(hired) : hired;   // g65
  const seeded = rules.catalogue ? startCatalogue(cast, rules.catalogue) : cast;   // g62: the old hits, on the level that has them
  const started = sc.startingHype > 0 ? { ...seeded, band: { ...seeded.band, hype: sc.startingHype } } : seeded;
  return difficulty === 'normal' ? started : { ...started, difficulty };
}

/**
 * g55: levels whose bots start with the level's fixed and locked members, as the app does (screens/Band.tsx). Christmas
 * Number One is all about its five fixed egos. Talent Show and Siblings were balanced without theirs (g30, g37), and adding
 * them there would move those reports, so that is left as a note in the g55 report.
 */
// g59: Final World Tour too: its four have a best to get back to, so without them a lesson would mean nothing.
const FULL_ROSTER = new Set(['level-4', 'level-5']);

function rosterExtras(level: Level) {
  const r = level.scenario.startingRoster;
  const word = (key: string): string => key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), level.text) as string;
  const fixedMembers = r.fixedMembers?.map((f) => ({ id: f.id, name: word(f.nameKey), traits: f.traits, skill: f.skill, ...(f.ego !== undefined ? { ego: f.ego } : {}), ...(f.starQuality !== undefined ? { starQuality: f.starQuality } : {}), ...(f.stamina !== undefined ? { stamina: f.stamina } : {}), ...(f.peakSkill !== undefined ? { peakSkill: f.peakSkill } : {}), ...(f.founder ? { founder: true } : {}), bio: f.bio, quirk: f.quirk, quote: f.quote }));
  return { lockedMembers: r.lockedMembers, ...(fixedMembers ? { fixedMembers } : {}) };
}

/** g24: the level's objectives boiled down to what a bot plays towards. */
export interface Goals {
  /** a cash objective: money counts for more when weighing up decisions */
  cash: boolean;
  /** keep the band together: look after the band, and count mood in every decision */
  bandIntact: boolean;
  /** singles that need to chart (CHART_HITS count); 1 for a single chart goal */
  hits: number;
  /** g55: the week a number one has to be in (CHART_NUMBER_ONE_BY_WEEK), or null: the best single is kept back for it */
  numberOneWeek: number | null;
}

const flatten = (os: readonly ObjectiveDef[]): ObjectiveDef[] => os.flatMap((o) => (o.kind === 'ALL_OF' ? flatten(o.objectives) : [o]));

export function goalsFor(objectives: readonly ObjectiveDef[]): Goals {
  const all = flatten(objectives);
  return {
    cash: all.some((o) => o.kind === 'CASH_TARGET'),
    bandIntact: all.some((o) => o.kind === 'BAND_INTACT'),
    hits: Math.max(1, ...all.map((o) => (o.kind === 'CHART_HITS' ? o.count : 1))),
    numberOneWeek: all.reduce<number | null>((w, o) => (o.kind === 'CHART_NUMBER_ONE_BY_WEEK' ? Math.min(w ?? o.week, o.week) : w), null),
  };
}

/** Everything about the level a bot needs while it plays. */
export interface Env {
  rules: LevelRules;
  tuning: Tuning;
  turnLimitWeeks: number;
  unlocked: Set<string>;
  goals: Goals;
}

export function envFor(level: Level, difficulty: Difficulty): Env {
  return {
    rules: rulesForLevel(level.scenario, level.text, difficulty),
    tuning: levelTuning(level),
    turnLimitWeeks: level.scenario.turnLimitWeeks,
    unlocked: new Set(level.scenario.unlockedSystems),
    goals: goalsFor(level.scenario.objectives as ObjectiveDef[]),
  };
}

// ---- Policies ----

export type BotId = 'balanced' | 'cautious' | 'reckless' | 'idle' | 'peacemaker' | 'allRehab' | 'tasksOnly' | TourBotId | RagsBotId;
/** g62: Balanced with one thing changed, to test a tour level's choices (only for levels with a tour; not in BOT_IDS) */
export type TourBotId = 'noLessons' | 'managerOnly' | 'soundOnly' | 'roadieOnly' | 'fullCrew' | 'straightRound';
export const TOUR_BOT_IDS: TourBotId[] = ['noLessons', 'managerOnly', 'soundOnly', 'roadieOnly', 'fullCrew', 'straightRound'];

/** g68: for the level that starts with no band: Balanced with one thing changed (feel targets), then the one-trick plans */
export const RAGS_FEEL_BOT_IDS = ['stylistOnly', 'diyOnly', 'noLook', 'noVideo', 'halfTurnedDown', 'trainer', 'replacer'] as const;   // the last three: g73
export const RAGS_TRICK_BOT_IDS = [
  'cheapAds', 'musicPaperOnly', 'threePiece', 'solo', 'startWithOne', 'oneThenBigLabel', 'oneBigVideo', 'cousinOnly', 'selfOnly', 'bigLabel', 'gigsUntil20', 'pubsOnly',
  'noGigs', 'garageOnly', 'indieOnly', 'proOnly', 'coversOnly', 'pickyLocal', 'lookSpam', 'tvEveryTime',
  'trainSolo', 'newsagentTrained', 'tourFirst',   // g73
] as const;
/** g72: Balanced on the same level, going on tour: for one leg, two (g73), or as many as it can fit in and pay for; the early ones (g73) go as soon as they can pay (as tourFirst does, for all four) */
export const RAGS_TOUR_BOT_IDS = ['oneLeg', 'twoLegs', 'everyLeg', 'oneLegEarly', 'twoLegsEarly'] as const;
export type RagsBotId = (typeof RAGS_FEEL_BOT_IDS)[number] | (typeof RAGS_TRICK_BOT_IDS)[number] | (typeof RAGS_TOUR_BOT_IDS)[number];

/** g68: how a bot plays a level that starts with no band (adverts, looks and videos). Ignored on every other level. */
export interface RagsPlan {
  /** members it wants before anything else, and in the end */
  first: number;
  size: number;
  /** the lowest skill it takes on for the first places, and after that */
  bar: number;
  laterBar: number;
  /** where it advertises for the first places, and after that: 0 is the cheapest place, 2 the dearest (cheaper if it can't pay) */
  place: number;
  laterPlace: number;
  /** lets the weakest go, once there's a spare member and the cash, and advertises for somebody better */
  replace: boolean;
  look: 'best' | 'stylist' | 'diy' | 'never' | 'spam';
  /** a video for every single it can afford, the big one kept for its best song; only ever the cousin; the dearest once and nothing else; or none */
  video: 'best' | 'any' | 'cousin' | 'oneBig' | 'never';
  /** the weeks of costs it keeps back before its first single is out (its own reserve after that) */
  earlyReserve: number;
  /** the dearest studio it will pay for once there's money coming in, and whether it always waits for that one */
  studio: StudioTier;
  onlyThatStudio?: boolean;
  /** nothing but gigs before this week */
  gigsOnlyUntil?: number;
  /** no gigs once a single is out */
  noGigs?: boolean;
  /** writes nothing after its first single: every later one is the dearest song going */
  coversOnly?: boolean;
  /** g72: how many legs of the tour it wants to do (none if left out) */
  legs?: number;
  /** g73: takes a leg as soon as it has the travel money and the leg's bills, however tired, and straight on from the one before */
  legsAtOnce?: boolean;
  /** g73: trains with every spare Band action, always keeping back this many weeks of costs (Infinity: never; if left out, only when it's well off) */
  trainKeeping?: number;
  /** g73: says no to every other applicant, however good, starting with the first */
  turnsDownHalf?: boolean;
}

export interface Policy {
  /** does nothing at all */
  idle?: boolean;
  /** g37: holds peace talks every week it can afford them, whatever the feud's state */
  alwaysTalks?: boolean;
  /** hire until the band is this big (never past the band's maximum) */
  bandSize: number;
  /** who to hire from the market */
  hirePick: 'cheapest' | 'bestValue' | 'bigEgo';
  /** never hire anyone whose weekly wage is above this */
  maxWage: number;
  /** never hire anyone with a bigger ego than this (ego clashes sour the whole band) */
  maxEgo: number;
  studio: StudioTier;
  /** buy catalogue songs: never, when one beats a band original, or the most expensive one going */
  licence: 'never' | 'whenBetter' | 'priciest';
  /** go to the labels before releasing, and which offer to take */
  label: 'never' | 'preferMid' | 'biggestAdvance';
  /** venue tiers this bot books */
  gigTiers: GigVenue['tier'][];
  /** clubs only once hype is at least this */
  clubsFromHype: number;
  /** venue choice: the best style badge and then the best expected takings, or simply the biggest room */
  venuePick: 'bestFit' | 'biggest';
  /** ticket price as a multiple of the tier's fair price */
  priceFactor: number;
  gigsPerWeek: number;
  /** cash kept back, in weeks of wages and overheads, before paying for the studio or a song */
  reserveWeeks: number;
  /** rest, gifts and training */
  care: boolean;
  /** pay for training when cash is above this (care bots only) */
  trainAbove: number;
  /** g15: promo for its own self-released singles, with a spare Release action: none, local radio, radio or a
   *  YouTube video when the band is fed up (a video cheers them up), or always the video */
  promo: 'none' | 'radio' | 'radioOrVideo' | 'video';
  /** g24: how it answers the decision inbox: the best expected outcome, the safest, the riskiest, or not at all */
  decisions: 'best' | 'safest' | 'riskiest' | 'ignore';
  /** g28: the outlet it books for its best-in-front-of-a-microphone member, where interviews are unlocked: a safe one, a big one, or none */
  interviews: 'none' | 'safe' | 'big';
  /** g29: the merch range it orders (250 at a time, with a spare Live action) where merch is unlocked, or none */
  merch: 'none' | 'tat' | 'shirt' | 'boxset';
  /** g55: on a level with rehab: send whoever is in Trouble (the default), keep every bed full, or never */
  rehab?: 'trouble' | 'always' | 'never';
  /** g55: on a level with trouble, hand out tasks to keep egos busy (the default) */
  tasks?: boolean;
  /** g60: on a level with a tour: the biggest room the band is good enough for (the default), clubs once a week, or arenas twice a week from the start */
  tour?: 'fits' | 'small' | 'big';
  /** g61: on a level with a crew: who it hires when it's ready to book (a tour manager and a sound engineer if left out) */
  crew?: CrewJob[];
  /** g62: on a level with lessons: never books one */
  noLessons?: boolean;
  /** g62: on a level with a tour: once the first leg is under way it never goes home until they're all done */
  straightRound?: boolean;
  /** g68: on a level that starts with no band */
  rags?: RagsPlan;
}

const RAGS_BALANCED: RagsPlan = { first: 3, size: 4, bar: 18, laterBar: 45, place: 1, laterPlace: 2, replace: true, look: 'best', video: 'best', earlyReserve: 0.5, studio: 'pro' };
const RAGS_CAUTIOUS: RagsPlan = { first: 3, size: 4, bar: 35, laterBar: 40, place: 1, laterPlace: 1, replace: true, look: 'best', video: 'best', earlyReserve: 6, studio: 'pro' };
const RAGS_RECKLESS: RagsPlan = { first: 3, size: 5, bar: 0, laterBar: 0, place: 2, laterPlace: 2, replace: false, look: 'stylist', video: 'any', earlyReserve: 0, studio: 'pro' };

const BASE_POLICIES: Record<Exclude<BotId, TourBotId | RagsBotId>, Policy> = {
  cautious: {
    bandSize: 3, hirePick: 'cheapest', maxWage: 140, maxEgo: 100, studio: 'garage', licence: 'never', label: 'never',
    gigTiers: ['pub'], clubsFromHype: Infinity, venuePick: 'bestFit', priceFactor: 1, gigsPerWeek: 2, reserveWeeks: 6, care: true, trainAbove: Infinity,
    promo: 'radio', decisions: 'safest', interviews: 'safe', merch: 'tat', tour: 'small', crew: ['manager'], rags: RAGS_CAUTIOUS,
  },
  balanced: {
    bandSize: 4, hirePick: 'bestValue', maxWage: 180, maxEgo: 60, studio: 'indie', licence: 'whenBetter', label: 'preferMid',
    gigTiers: ['pub', 'club'], clubsFromHype: 15, venuePick: 'bestFit', priceFactor: 1, gigsPerWeek: 2, reserveWeeks: 3, care: true, trainAbove: 3500,
    promo: 'radioOrVideo', decisions: 'best', interviews: 'safe', merch: 'shirt', rags: RAGS_BALANCED,
  },
  reckless: {
    bandSize: 5, hirePick: 'bigEgo', maxWage: Infinity, maxEgo: 100, studio: 'pro', licence: 'priciest', label: 'biggestAdvance',
    gigTiers: ['club'], clubsFromHype: 0, venuePick: 'biggest', priceFactor: 1.6, gigsPerWeek: 2, reserveWeeks: 0, care: false, trainAbove: Infinity,
    promo: 'video', decisions: 'riskiest', interviews: 'big', merch: 'boxset', tour: 'big', crew: ['roadie'], rags: RAGS_RECKLESS,
  },
  // g37: Balanced, but it holds peace talks every week (only for levels with a feud; not in BOT_IDS)
  peacemaker: {
    bandSize: 4, hirePick: 'bestValue', maxWage: 180, maxEgo: 60, studio: 'indie', licence: 'whenBetter', label: 'preferMid',
    gigTiers: ['pub', 'club'], clubsFromHype: 15, venuePick: 'bestFit', priceFactor: 1, gigsPerWeek: 2, reserveWeeks: 3, care: true, trainAbove: 3500,
    promo: 'radioOrVideo', decisions: 'best', interviews: 'safe', merch: 'shirt', alwaysTalks: true,
  },
  // g55: Balanced, but every rehab bed is kept full and it never hands out tasks (only for levels with rehab; not in BOT_IDS)
  allRehab: {
    bandSize: 4, hirePick: 'bestValue', maxWage: 180, maxEgo: 60, studio: 'indie', licence: 'whenBetter', label: 'preferMid',
    gigTiers: ['pub', 'club'], clubsFromHype: 15, venuePick: 'bestFit', priceFactor: 1, gigsPerWeek: 2, reserveWeeks: 3, care: true, trainAbove: 3500,
    promo: 'radioOrVideo', decisions: 'best', interviews: 'safe', merch: 'shirt', rehab: 'always', tasks: false,
  },
  // g55: Balanced, but it keeps egos busy with tasks only and never uses rehab (only for levels with rehab; not in BOT_IDS)
  tasksOnly: {
    bandSize: 4, hirePick: 'bestValue', maxWage: 180, maxEgo: 60, studio: 'indie', licence: 'whenBetter', label: 'preferMid',
    gigTiers: ['pub', 'club'], clubsFromHype: 15, venuePick: 'bestFit', priceFactor: 1, gigsPerWeek: 2, reserveWeeks: 3, care: true, trainAbove: 3500,
    promo: 'radioOrVideo', decisions: 'best', interviews: 'safe', merch: 'shirt', rehab: 'never', tasks: true,
  },
  idle: {
    idle: true,
    bandSize: 0, hirePick: 'cheapest', maxWage: 0, maxEgo: 0, studio: 'garage', licence: 'never', label: 'never',
    gigTiers: [], clubsFromHype: Infinity, venuePick: 'bestFit', priceFactor: 1, gigsPerWeek: 0, reserveWeeks: 0, care: false, trainAbove: Infinity,
    promo: 'none', decisions: 'ignore', interviews: 'none', merch: 'none',
  },
};

/** g68: Balanced on a level that starts with no band, with some of its plan changed */
const ragsBot = (plan: Partial<RagsPlan>, rest: Partial<Policy> = {}): Policy => ({ ...BASE_POLICIES.balanced, ...rest, rags: { ...RAGS_BALANCED, ...plan } });

export const POLICIES: Record<BotId, Policy> = {
  ...BASE_POLICIES,
  stylistOnly: ragsBot({ look: 'stylist' }),
  diyOnly: ragsBot({ look: 'diy' }),
  noLook: ragsBot({ look: 'never' }),
  noVideo: ragsBot({ video: 'never' }),
  cheapAds: ragsBot({ place: 0, laterPlace: 0, laterBar: 18, replace: false }),
  musicPaperOnly: ragsBot({ place: 2, bar: 45 }),
  threePiece: ragsBot({ size: 3, replace: false }),
  solo: ragsBot({ first: 1, size: 1, replace: false, bar: 35 }),
  startWithOne: ragsBot({ first: 1, bar: 45 }),
  oneThenBigLabel: ragsBot({ first: 1, bar: 45 }, { label: 'biggestAdvance' }),
  oneBigVideo: ragsBot({ video: 'oneBig' }),
  cousinOnly: ragsBot({ video: 'cousin' }),
  selfOnly: ragsBot({}, { label: 'never' }),
  bigLabel: ragsBot({}, { label: 'biggestAdvance' }),
  gigsUntil20: ragsBot({ gigsOnlyUntil: 20 }),
  pubsOnly: ragsBot({}, { gigTiers: ['pub'] }),
  noGigs: ragsBot({ noGigs: true }),
  garageOnly: ragsBot({ studio: 'garage' }),
  proOnly: ragsBot({ studio: 'pro', onlyThatStudio: true }),
  indieOnly: ragsBot({ studio: 'indie' }),
  coversOnly: ragsBot({ coversOnly: true }, { licence: 'priciest' }),
  pickyLocal: ragsBot({ bar: 45 }),
  lookSpam: ragsBot({ look: 'spam' }),
  tvEveryTime: ragsBot({}, { interviews: 'big' }),
  halfTurnedDown: ragsBot({ turnsDownHalf: true }),
  trainer: ragsBot({ replace: false, trainKeeping: 3 }),
  replacer: ragsBot({ trainKeeping: Infinity }),
  trainSolo: ragsBot({ first: 1, size: 1, bar: 0, place: 0, replace: false, trainKeeping: 3 }),
  newsagentTrained: ragsBot({ size: 3, bar: 0, place: 0, laterPlace: 0, replace: false, trainKeeping: 3 }),
  tourFirst: ragsBot({ legs: Infinity, legsAtOnce: true }),
  oneLeg: ragsBot({ legs: 1 }),
  twoLegs: ragsBot({ legs: 2 }),
  oneLegEarly: ragsBot({ legs: 1, legsAtOnce: true }),
  twoLegsEarly: ragsBot({ legs: 2, legsAtOnce: true }),
  everyLeg: ragsBot({ legs: Infinity }),
  noLessons: { ...BASE_POLICIES.balanced, noLessons: true },
  managerOnly: { ...BASE_POLICIES.balanced, crew: ['manager'] },
  soundOnly: { ...BASE_POLICIES.balanced, crew: ['sound'] },
  roadieOnly: { ...BASE_POLICIES.balanced, crew: ['roadie'] },
  fullCrew: { ...BASE_POLICIES.balanced, crew: ['manager', 'sound', 'roadie'] },
  straightRound: { ...BASE_POLICIES.balanced, straightRound: true },
};

export const BOT_IDS: BotId[] = ['balanced', 'cautious', 'reckless', 'idle'];

// ---- Small helpers ----

type Result = ActionResult | StudioResult | LabelResult | GigResult | PromoResult | InterviewResult | MerchResult | ReleaseResult | KeepBusyResult | SendResult | ReturnType<typeof bookLeg> | ReturnType<typeof pullShow> | ReturnType<typeof hireCrew>;
/** Keep the new state if the action worked; a refused action changes nothing. */
const take = (s: GameState, r: Result): GameState => (r.error ? s : r.state);

/** g62: the old hits pay every week whatever happens, so on the level that has them they come off the bill. */
const upkeep = (s: GameState, e: Env): number =>
  Math.max(0, s.band.members.reduce((sum, m) => sum + m.weeklyWage, 0) + e.tuning.week.overheadsPerWeek + crewWages(s, e.rules.crew)
    - (e.rules.catalogue ? royaltiesTotal(e.rules.catalogue, 1) : 0));

/** The tour, on a level that has to be won by finishing it. g72: one the player can stop anywhere doesn't change how a bot plays at home. */
const mustTour = (e: Env): TourRules | undefined => (e.rules.tour?.stopAnywhere ? undefined : e.rules.tour);

/** g62: on a level with a tour, a careful bot also keeps back the travel money for the next leg. */
const travelSavings = (s: GameState, p: Policy, e: Env): number => {
  const rules = mustTour(e);
  const leg = rules && p.care ? nextLeg(s, rules) : undefined;
  return leg ? travelCost(s, leg, rules!) : 0;
};

const canSpend = (s: GameState, p: Policy, e: Env, cost: number): boolean => s.cash - cost >= upkeep(s, e) * p.reserveWeeks + travelSavings(s, p, e);

const weeksLeft = (s: GameState, e: Env): number => e.turnLimitWeeks - s.week + 1;

/** Song ids that already have a mastered recording. */
const recordedSongs = (s: GameState): Set<string> => new Set(Object.values(s.recordingInfo ?? {}).map((i) => i.songId));

/** The band's average mood. */
const bandMood = (s: GameState): number =>
  s.band.members.length === 0 ? 0 : s.band.members.reduce((sum, m) => sum + m.mood, 0) / s.band.members.length;

/** A rough hit potential for a song before it is recorded, assuming an average take. g16: the room's producer adds hook points. */
function guessHit(s: GameState, hook: number, songStyle: GenreStyle, tier: StudioTier): number {
  const technical = Math.min(6, STUDIO_RULES.tiers[tier].fidelityCap);
  const t = STUDIO_RULES.tiers[tier];
  const production = Math.min(t.fidelityCap, STUDIO_RULES.production.takeWeight * technical + STUDIO_RULES.production.tierWeight * t.fidelityCap + t.polish);
  return hitPotential({ hook: hook + t.hookBonus, technical, production, songStyle, bandStyle: s.band.style });
}

// ---- Band: hiring and care ----

function hire(s: GameState, p: Policy, e: Env): GameState {
  if (!e.unlocked.has('hiring')) return s;
  const want = Math.max(p.bandSize, BAND_RULES.band.minMembers);
  let state = s;
  while (state.band.members.length < Math.min(want, BAND_RULES.band.maxMembers)) {
    const taken = new Set<BandRole>(state.band.members.map((m) => m.role));
    // below the minimum the band is collapsing, so anyone will do
    const desperate = state.band.members.length < BAND_RULES.band.minMembers;
    const pool = state.market.hirePool.filter((c) => !taken.has(c.role) && (desperate || (c.weeklyWage <= p.maxWage && c.ego <= p.maxEgo)));
    // after a hire, the wages still have to leave enough to live on for the cautious ones
    const affordable = pool.filter((c) => p.reserveWeeks === 0 || state.cash - BAND_RULES.wages.hireFee >= (upkeep(state, e) + c.weeklyWage) * p.reserveWeeks);
    if (affordable.length === 0) break;
    const score = (c: BandMember): number =>
      p.hirePick === 'cheapest' ? -c.weeklyWage
        : p.hirePick === 'bigEgo' ? c.ego + c.starQuality
          : (c.skill + c.starQuality / 2) / c.weeklyWage;
    const pick = affordable.reduce((best, c) => (score(c) > score(best) ? c : best));
    const next = take(state, hireMember(state, { candidateId: pick.id }, e.rules.band));
    if (next === state) break;
    state = next;
  }
  return state;
}

// ---- g65 to g68: a level that starts with no band ----

/** g68: people a bot has turned down, and new looks it has had, in the current run (reset by playRun) */
let turnedDown = 0;
/** g73: applicants a bot has looked at in the current run */
let lookedAt = 0;
let looksHad = 0;

const ragsPlan = (p: Policy): RagsPlan => p.rags ?? RAGS_BALANCED;

/** g68: has a single gone on sale yet? Until one has, there's no money but the gigs'. */
const singleOut = (s: GameState): boolean => s.releases.some((r) => releasePhase(r, s.week) !== 'scheduled');

/**
 * g68: a bot's policy for this week on a level that starts with no band. Before the first single is out it keeps its early
 * reserve, records in the garage and buys no songs; after that its own reserve, and the best studio it can pay for.
 */
function ragsPolicy(s: GameState, p: Policy, e: Env): Policy {
  const plan = ragsPlan(p);
  const early = !singleOut(s);
  const reserveWeeks = early ? plan.earlyReserve : p.reserveWeeks;
  const kept = upkeep(s, e) * reserveWeeks;
  const tiers: StudioTier[] = ['garage', 'indie', 'pro'];
  const upTo = tiers.slice(0, tiers.indexOf(plan.studio) + 1);
  const studio = plan.onlyThatStudio ? plan.studio : [...upTo].reverse().find((t) => s.cash - STUDIO_RULES.tiers[t].price >= kept) ?? 'garage';
  return { ...p, reserveWeeks, studio, bandSize: plan.size, licence: early ? 'never' : p.licence };
}

/** Answers whoever wrote in, the most skilled first (g70: several can write for one job, and taking one on sends the rest away): the first places go to anybody who clears the bar, the rest only to somebody good that the bot can keep paying. */
function applicants(s: GameState, p: Policy, e: Env): GameState {
  const plan = ragsPlan(p);
  let state = s;
  for (const { member: m } of [...openApplicants(s)].sort((a, b) => b.member.skill - a.member.skill)) {
    if (takeOnRefusal(state, m.id) === 'noApplicant') continue;
    const size = state.band.members.length + joiningMembers(state).length;   // g72: anybody waiting for them to come home counts
    const early = size < plan.first;
    const good = early ? m.skill >= plan.bar : size < plan.size && m.skill >= plan.laterBar && m.weeklyWage <= p.maxWage && m.ego <= p.maxEgo
      && state.cash >= (upkeep(state, e) + m.weeklyWage) * p.reserveWeeks;
    const refused = plan.turnsDownHalf === true && lookedAt++ % 2 === 0;
    const r = good && !refused ? takeOn(state, { applicantId: m.id }, e.rules.band) : turnDown(state, { applicantId: m.id });
    if ((!good || refused) && !r.error) turnedDown++;
    state = r.state;
  }
  return state;
}

/** Advertises for the places it still wants filled, up to `want` members: in the place its plan names, or a cheaper one if it can't pay. */
function advertise(s: GameState, p: Policy, e: Env, want: number, wantedPlace: number): GameState {
  const rules = e.rules.adverts!;
  const byPrice = [...rules.places].sort((a, b) => a.price - b.price);
  let state = s;
  for (const role of ROLES) {
    if (state.band.members.length + joiningMembers(state).length + runningAdverts(state).length >= want || state.actionsLeft.band < rules.actions) break;
    if (roleRefusal(state, role)) continue;
    const canPay = byPrice.slice(0, wantedPlace + 1).filter((x) => state.cash - x.price >= upkeep(state, e) * p.reserveWeeks);
    const place = canPay[canPay.length - 1] ?? byPrice[0];
    state = placeAdvert(state, { role, placeId: place.id }, rules).state;
  }
  return state;
}

/** g68: once the first places are filled: lets the weakest go if they're under the later bar and there's a spare member, then advertises for the rest. */
function later(s: GameState, p: Policy, e: Env): GameState {
  const plan = ragsPlan(p);
  const dear = Math.max(...e.rules.adverts!.places.map((x) => x.price));
  if (s.band.members.length < plan.first || !singleOut(s) || !canSpend(s, p, e, dear)) return s;
  let state = s;
  if (plan.replace && state.band.members.length >= plan.size && state.actionsLeft.band >= e.rules.adverts!.actions) {
    const weakest = state.band.members.reduce((a, b) => (b.skill < a.skill ? b : a));
    if (weakest.skill < plan.laterBar) state = take(state, fireMember(state, { memberId: weakest.id }, e.rules.band));
  }
  return advertise(state, p, e, plan.size, plan.laterPlace);
}

/** g68: a single that could still have a video this week, newest first. */
const wantsVideo = (s: GameState): GameState['releases'][number] | undefined =>
  s.releases.filter((r) => canHaveVideo(s, r)).sort((a, b) => b.releaseWeek - a.releaseWeek)[0];

/** g68: the Image a bot wants before it pays for a proper video. */
const VIDEO_IMAGE = 45;

/**
 * g66: on a level with Image: a look once there's a first line-up with a song, and another when hype has hit what this one
 * allows, or when it has gone stale and a single is waiting for its video. A stylist when the bot can pay one and keep its
 * reserve, otherwise it does it itself, unless its plan says only one of the two.
 */
function look(s: GameState, p: Policy, e: Env): GameState {
  const rules = e.rules.image;
  const plan = ragsPlan(p);
  if (!rules || plan.look === 'never' || s.band.members.length < Math.min(plan.first, 3) || s.songs.length === 0) return s;
  const image = imageOf(s, rules);
  const limit = hypeLimit(image, rules);
  const held = limit !== null && s.band.hype >= limit;
  const forVideo = plan.video !== 'never' && image < VIDEO_IMAGE && wantsVideo(s) !== undefined;
  const spam = plan.look === 'spam' && image < rules.noLimitFrom;
  const wanted = plan.look === 'stylist' && p.reserveWeeks === 0 ? !s.image || held || forVideo : held || forVideo;
  if (!wanted && !spam) return s;
  const sound = soundOf(s);
  const own = rules.looks.find((l) => suitsSound(l, sound)) ?? rules.looks[0];
  const choices: LookChoice[] = plan.look === 'stylist' ? [{ how: 'stylist' }] : plan.look === 'best' ? [{ how: 'stylist' }, { how: 'diy', lookId: own.id }] : [{ how: 'diy', lookId: own.id }];
  for (const c of choices) {
    const price = c.how === 'stylist' ? rules.stylist.price : rules.diy.price;
    if (lookRefusal(s, c, rules) || s.cash - price < upkeep(s, e) * p.reserveWeeks) continue;
    looksHad++;
    const next = changeLook(s, c, rules).state;
    return plan.look === 'spam' ? look(next, p, e) : next;
  }
  return s;
}

/** g37: peace talks held in the current run (reset by playRun) */
let talksHeld = 0;

function care(s: GameState, p: Policy, e: Env): GameState {
  // a level that needs the band kept together gets looked after by every bot
  if (!p.care && !e.goals.bandIntact) return s;
  let state = s;
  // g34: peace talks once the siblings are at Rows or worse, or one has stormed off
  const setup = feudSetupFor(state.scenarioId, difficultyOf(state));
  const feud = feudOf(state, setup);
  if (setup && feud && !feud.left && (p.alwaysTalks || feud.away || feud.level >= setup.rules.states[2].from) && canSpend(state, p, e, setup.rules.peaceTalks.cost)) {
    const talks = peaceTalks(state);
    if (!talks.error) { state = talks.state; talksHeld++; }
  }
  // the most worn-out first: a rest week brings mood and stamina back
  const tired = [...state.band.members]
    .filter((m) => m.stamina < 35 || m.mood < 40)
    .sort((a, b) => a.mood + a.stamina - (b.mood + b.stamina));
  for (const m of tired) {
    if (state.actionsLeft.band < 1) break;
    // never rest so many that the gigs can't go ahead
    if (state.band.members.filter((x) => x.resting).length >= 1) break;
    state = take(state, restMember(state, { memberId: m.id }, e.rules.band));
  }
  // a favourite gift for anyone still low, when it is cheap enough
  for (const m of state.band.members) {
    if (state.actionsLeft.band < 1 || m.resting || m.mood >= 45) continue;
    const gift = BAND_RULES.gifts.find((g) => g.id === m.favoriteGift);
    if (!gift || gift.cost > 120 || !canSpend(state, p, e, gift.cost)) continue;
    state = take(state, giftMember(state, { memberId: m.id, giftId: gift.id }, e.rules.band));
  }
  // g73: a plan that trains does it with every spare action, always the weakest who's up to it
  const keeping = e.rules.adverts ? p.rags?.trainKeeping : undefined;
  while (keeping !== undefined && state.actionsLeft.band > 0 && canSpend(state, { ...p, reserveWeeks: keeping }, e, e.rules.band.band.training.cost)) {
    const fit = state.band.members.filter((m) => !m.resting && m.mood >= 55 && m.stamina >= 50 && m.skill < 100);
    if (fit.length === 0) break;
    const next = take(state, trainMember(state, { memberId: fit.reduce((a, b) => (b.skill < a.skill ? b : a)).id }, e.rules.band));
    if (next === state) break;
    state = next;
  }
  // spare cash and a spare action: train the weakest happy member
  if (!e.rules.lessons && keeping === undefined && state.cash > p.trainAbove && state.actionsLeft.band > 0) {   // g59: lessons replace training
    const happy = state.band.members.filter((m) => !m.resting && m.mood >= 55 && m.stamina >= 50);
    if (happy.length > 0) {
      const weakest = happy.reduce((a, b) => (b.skill < a.skill ? b : a));
      state = take(state, trainMember(state, { memberId: weakest.id }, e.rules.band));
    }
  }
  return state;
}

// ---- Studio: songs and recording ----

/** Is a new single needed soon? Nothing out, nothing waiting, and the last one is past its best. */
function wantsNewSingle(s: GameState, e: Env): boolean {
  if (weeksLeft(s, e) < 3) return false;
  // g55: on a number-one-in-one-week level the best recording is being kept back, so it doesn't count as one waiting
  const unreleased = s.recordings.filter((r) => !s.releases.some((x) => x.recordingIds.includes(r.id))).length;
  if (unreleased > (e.goals.numberOneWeek !== null ? 1 : 0)) return false;
  return s.releases.every((r) => releasePhase(r, s.week) === 'ended' || (releasePhase(r, s.week) === 'live' && weekOnSale(r, s.week) >= 3));
}

function songs(s: GameState, p: Policy, e: Env): GameState {
  if (!e.unlocked.has('studio')) return s;
  let state = s;
  const recorded = recordedSongs(state);
  const fresh = state.songs.filter((x) => !recorded.has(x.id));

  // buy a song when there is nothing new to record
  if (fresh.length === 0 && p.licence !== 'never') {
    const owned = new Set(state.songs.map((x) => x.id));
    const choices = STUDIO_RULES.catalogue.filter((c) => !owned.has(c.id));
    const ownHook = originalHook(state.band.members, state.band.style, 0);
    const ownGuess = guessHit(state, ownHook, state.band.style, p.studio);
    let pick = null as (typeof choices)[number] | null;
    if (p.licence === 'priciest') {
      pick = choices.reduce<typeof pick>((best, c) => (!best || c.fee > best.fee ? c : best), null);
    } else {
      // with no songs at all there is nothing to gig with, so any good song beats waiting for an original
      const bar = state.songs.length === 0 ? 0 : ownGuess + 3;
      // only songs in the band's own style: anything else plays badly at gigs
      for (const c of choices.filter((x) => x.style === state.band.style)) {
        const g = guessHit(state, c.hookPotential, c.style, p.studio);
        if (g > bar && (!pick || g > guessHit(state, pick.hookPotential, pick.style, p.studio))) pick = c;
      }
    }
    if (pick && canSpend(state, p, e, pick.fee + STUDIO_RULES.tiers[p.studio].price)) {
      state = take(state, licenseSong(state, { songId: pick.id }));
    }
  }

  // record the best unrecorded song when a new single is wanted
  const price = STUDIO_RULES.tiers[p.studio].price;
  if (wantsNewSingle(state, e) && !openSession(state) && studioActionsAvailable(state) > 0 && canSpend(state, p, e, price)) {
    const nowRecorded = recordedSongs(state);
    const candidates = state.songs.filter((x) => !nowRecorded.has(x.id));
    if (candidates.length > 0) {
      const best = candidates.reduce((a, b) =>
        (state.songInfo?.[b.id]?.hookPotential ?? 0) > (state.songInfo?.[a.id]?.hookPotential ?? 0) ? b : a);
      const booked = take(state, bookSession(state, { songId: best.id, tier: p.studio }));
      if (booked !== state) {
        state = booked;
        const session = openSession(state)!;
        state = take(state, masterSession(state, { bookingId: session.id, takeId: bestTake(session.takes!)!.takeId }));
      }
    }
  }

  // keep writing: originals are free, they only take a Studio action
  if ((state.writing?.length ?? 0) === 0 && studioActionsAvailable(state) > 0 && !(e.rules.adverts && p.rags?.coversOnly && state.songs.length > 0)) {
    state = take(state, startOriginal(state));
  }
  return state;
}

// ---- Release: labels and singles ----

function release(s: GameState, p: Policy, e: Env): GameState {
  let state = s;
  if (weeksLeft(state, e) < 2) return state;
  const labels = e.unlocked.has('label');

  // sign an offer that came back from last week's pitch
  const offers = openOffers(state);
  if (labels && offers.length > 0 && !state.labelDeal) {
    const mid = offers.find((o) => e.tuning.labels[o.labelId as 'voltage']?.tier === 'mid');
    const biggest = offers.reduce((a, b) => (b.advanceCash > a.advanceCash ? b : a));
    const pick = p.label === 'preferMid' ? mid ?? biggest : biggest;
    state = take(state, signOffer(state, { offerId: pick.id }));
  }

  const bestOf = (rs: GameState['recordings']): GameState['recordings'][number] =>
    rs.reduce((a, b) => ((state.recordingInfo?.[b.id]?.hitPotential ?? 0) > (state.recordingInfo?.[a.id]?.hitPotential ?? 0) ? b : a));
  const waiting = state.recordings.filter((r) => !state.releases.some((x) => x.recordingIds.includes(r.id)));
  // g55: a number one only counts in one week, so the best recording is kept back for a single on sale just before it
  const out = xmasOnSaleWeek(e);
  if (out !== null) {
    if (state.releases.some((r) => r.releaseWeek >= out)) return state;   // the big one is already on its way
    if (state.week >= out - XMAS_PITCH_WEEKS && waiting.length > 0) return christmasSingle(state, p, e, bestOf(waiting), out);
  }

  // the newest unreleased recording, if a single is wanted now
  const busy = state.releases.some((r) => releasePhase(r, state.week) === 'scheduled'
    || (releasePhase(r, state.week) === 'live' && weekOnSale(r, state.week) < 3));
  if (busy) return state;
  // g55: with a number one to aim for, only the recordings that aren't the best go out early
  const early = out === null || waiting.length === 0 ? waiting : waiting.filter((r) => r !== bestOf(waiting));
  if (early.length === 0) return state;
  const rec = bestOf(early);

  const pitched = (state.pitches ?? []).some((x) => x.recordingId === rec.id)
    || (state.offers ?? []).some((x) => x.recordingId === rec.id)
    || (state.rejections ?? []).some((x) => x.recordingId === rec.id);
  if (labels && p.label !== 'never' && !state.labelDeal && !pitched && weeksLeft(state, e) >= 4) {
    return take(state, pitchRecording(state, { recordingId: rec.id }));
  }
  if ((state.pitches ?? []).some((x) => x.recordingId === rec.id)) return state;   // still waiting for answers
  // signed for it, or no offer worth taking: out it goes. g43: through the label while the deal has releases
  // left for it, otherwise a self-release (also while signed)
  const route = canReleaseThroughLabel(state, rec.id) ? 'label' : 'self';
  return take(state, scheduleRelease(state, { recordingId: rec.id, leadWeeks: 1, route }));
}

// ---- g55: the single for the number-one week ----

/** How many weeks before the number-one week the kept-back single goes on sale (1: it has two weeks in the chart). */
const XMAS_EARLY = 1;
/** How many weeks before it goes on sale an unsigned band starts on it: pitch, sign, then schedule it a week ahead. */
const XMAS_PITCH_WEEKS = 3;

export const xmasOnSaleWeek = (e: Env): number | null => (e.goals.numberOneWeek === null ? null : e.goals.numberOneWeek - XMAS_EARLY);

/** Pitches the best recording when there's time and no deal yet, then schedules it a week ahead, through the label if it can. */
function christmasSingle(s: GameState, p: Policy, e: Env, rec: GameState['recordings'][number], out: number): GameState {
  if ((s.pitches ?? []).some((x) => x.recordingId === rec.id)) return s;   // still waiting for answers
  const asked = (s.offers ?? []).some((x) => x.recordingId === rec.id) || (s.rejections ?? []).some((x) => x.recordingId === rec.id);
  const lead = out - s.week;
  if (lead >= 2 && e.unlocked.has('label') && p.label !== 'never' && !s.labelDeal && !asked) return take(s, pitchRecording(s, { recordingId: rec.id }));
  if (lead > 1) return s;
  // late (nothing was ready in time): out next week, if that is still in time
  const route = canReleaseThroughLabel(s, rec.id) ? 'label' : 'self';
  return take(s, scheduleRelease(s, { recordingId: rec.id, leadWeeks: 1, route }));
}

// ---- Promo for self-released singles (g15) ----

/**
 * g67: on a level with videos: one for the newest single that hasn't got one. The best that leaves the bot its reserve,
 * but the dearest is kept for its best song so far (g68), except the cheap plan, which always asks the cousin. The safe bot
 * just plays the song and the reckless one goes odd.
 */
function video(s: GameState, p: Policy, e: Env): GameState {
  const rules = e.rules.videos;
  const plan = ragsPlan(p);
  if (!rules || plan.video === 'never') return s;
  const single = wantsVideo(s);
  if (!single) return s;
  const idea = VIDEO_IDEAS[p.promo === 'radio' ? 0 : p.promo === 'video' ? 2 : 1];
  const hit = (r: GameState['releases'][number]): number => s.recordingInfo?.[r.recordingIds[0]]?.hitPotential ?? 0;
  const best = s.releases.every((r) => hit(r) <= hit(single));
  const dear = [...rules.budgets].reverse();
  const budgets = plan.video === 'cousin' ? rules.budgets.slice(0, 1)
    : plan.video === 'oneBig' ? (videosOf(s).length === 0 ? dear.slice(0, 1) : [])
      : plan.video === 'any' || best ? dear : dear.slice(1);
  for (const b of budgets) {
    const order: VideoOrder = { releaseId: single.id, budget: b.id, idea };
    if (videoRefusal(s, order, rules) || !canSpend(s, p, e, b.price)) continue;
    return makeVideo(s, order, rules, e.rules.image ? imageOf(s, e.rules.image) : 0).state;
  }
  return s;
}

function promo(s: GameState, p: Policy, e: Env): GameState {
  if (p.promo === 'none' || s.actionsLeft.release < 1) return s;
  // the newest self-release still on sale (or about to be)
  const singles = s.releases.filter((r) => isSelfRelease(r) && releasePhase(r, s.week) !== 'ended');
  if (singles.length === 0) return s;
  const single = singles.reduce((a, b) => (b.releaseWeek > a.releaseWeek ? b : a));
  const kind = e.rules.videos ? 'radio' : p.promo === 'video' || (p.promo === 'radioOrVideo' && bandMood(s) < 50) ? 'youtube' : 'radio';
  if (!canSpend(s, p, e, promoCost(kind))) return s;
  return take(s, bookPromo(s, { kind, releaseId: single.id }));
}

// ---- Interviews (g28) ----

function interview(s: GameState, p: Policy, e: Env): GameState {
  if (p.interviews === 'none' || !e.unlocked.has('interviews') || s.actionsLeft.prFixer < 1 || s.band.members.length === 0) return s;
  const best = s.band.members.reduce((a, b) => (qualityOf(b) > qualityOf(a) ? b : a));
  return take(s, bookInterview(s, { outletId: p.interviews === 'big' ? 'saturdayTv' : 'teenMag', memberId: best.id }));
}

// ---- Merch (g29) ----

const MERCH_ORDER = 250;

/** Re-orders when the shelf is nearly bare, there is a Live action to use, the level has time left to sell it and the cash allows. */
function merch(s: GameState, p: Policy, e: Env): GameState {
  if (p.merch === 'none' || !e.unlocked.has('merch') || s.actionsLeft.gigs < 1 || stockLeft(s) > 40 || weeksLeft(s, e) < 5) return s;
  const range = rangeById(p.merch);
  if (!range || !canSpend(s, p, e, orderCost(range, MERCH_ORDER))) return s;
  return take(s, orderMerch(s, { rangeId: p.merch, size: MERCH_ORDER }));
}

// ---- Festivals (g36) ----

/** Applies to an open festival with a Live action to spare: for the best slot with an even chance, else the lowest slot if it has any chance at all. */
function festivals(s: GameState, p: Policy, e: Env): GameState {
  if (!e.unlocked.has('festivals') || s.actionsLeft.gigs < 1) return s;
  for (const d of festivalDefs(s)) {
    if (festivalStatus(s, d) !== 'open') continue;
    const score = festivalScore(s, d);
    const slot = [...SLOT_IDS].reverse().find((id) => slotChance(score, d, id) >= 0.5) ?? (anyChance(score, d, SLOT_IDS[0]) > 0 ? SLOT_IDS[0] : null);
    if (!slot) continue;
    const next = applyToFestival(s, { festivalId: d.id, slot });
    if (next.error === null) return next.state;
  }
  return s;
}

// ---- Gigs ----

/** g62: the stamina a careful bot wants everyone to have left after a home gig, on a level with a tour. */
const HOME_GIG_STAMINA = 45;

/** g62: on a level with a tour, how many home gigs a careful bot has the legs for: with everybody up, and nobody left tired for the tour. Null on other levels. */
function homeGigs(s: GameState, p: Policy, e: Env): number | null {
  if (!mustTour(e) || !p.care) return null;
  if (s.band.members.some((m) => m.resting)) return 0;
  const w = e.rules.band.band.weekly;
  const spare = Math.min(...s.band.members.map((m) => m.stamina)) + w.staminaRecoverPerWeek - HOME_GIG_STAMINA;
  return Math.max(0, Math.min(p.gigsPerWeek, Math.floor(spare / w.staminaPerSession)));
}

/** g62: on a level with a tour, a careful bot leaves alone the home rooms the rusty band would only be booed in. */
const notTooTough = (s: GameState, p: Policy, e: Env, v: GigVenue): boolean =>
  !mustTour(e) || !p.care || v.demand * 100 <= s.band.members.reduce((n, m) => n + m.skill, 0) / Math.max(1, s.band.members.length) + 5;

function gigs(s: GameState, p: Policy, e: Env): GameState {
  if (!e.unlocked.has('localGigs')) return s;
  let state = s;
  const G = e.rules.gigs;   // g13a: venue fees as the level sets them
  const lead = leadSong(state);
  if (!lead) return state;
  const playing = state.band.members.filter((m) => !m.resting);
  if (playing.length < (p.rags?.first === 1 && e.rules.adverts ? 1 : 2)) return state;
  // a care bot plays one gig, not two, when the band is running on empty
  const worn = p.care && playing.some((m) => m.stamina < 40);
  const want = homeGigs(state, p, e) ?? (worn ? Math.min(1, p.gigsPerWeek) : p.gigsPerWeek);

  // clubs are a tougher room: a careful player waits until the band has some following
  const venues = openVenues(G).filter((v) => p.gigTiers.includes(v.tier) && (v.tier !== 'club' || state.band.hype >= p.clubsFromHype) && notTooTough(state, p, e, v));
  const priceAt = (v: GigVenue): number => Math.round(G.tiers[v.tier].fairPrice * p.priceFactor);
  const takings = (v: GigVenue): number => {
    const price = priceAt(v);
    return moneyFor(attendanceFor(state.band.hype, v, price, 0, G), price, 6, v, G).net;
  };
  const BADGE_ORDER = { greatFit: 0, risky: 1, clash: 2 } as const;
  const badge = (v: GigVenue): number => BADGE_ORDER[styleBadge(lead.song.style, v, G).badge];
  const ranked = [...venues]
    .filter((v) => p.venuePick === 'biggest' || badge(v) < BADGE_ORDER.clash)
    .sort((a, b) =>
      p.venuePick === 'biggest' ? b.capacity - a.capacity
        : badge(a) - badge(b) || takings(b) - takings(a));

  for (let i = 0, booked = 0; i < ranked.length && booked < want; i++) {
    const v = ranked[i];
    if (p.care && takings(v) < 0) continue;
    const next = take(state, bookGig(state, { venueId: v.id, week: state.week, price: priceAt(v) }, G));
    if (next !== state) { state = next; booked++; }
  }
  return state;
}

// ---- Decisions (g24) ----
//
// Each choice is boiled down to what it does to cash, hype, the band's average mood and chemistry, one branch per
// way its chances can fall. A branch is worth: hype + chemistry / 2 + cash / 100 (doubled on a cash goal), plus
// mood at 10 a point when the band is unhappy (below 45) or the level needs it kept together. Reckless never
// counts mood unless the level needs it. Balanced takes the best average, Cautious the best worst case, Reckless
// the widest spread and then the best case, and Idle leaves the default.

interface Branch { p: number; cash: number; hype: number; mood: number; chemistry: number }

function branches(s: GameState, d: Decision, effects: readonly DecisionEffect[]): Branch[] {
  let out: Branch[] = [{ p: 1, cash: 0, hype: 0, mood: 0, chemistry: 0 }];
  const n = Math.max(1, s.band.members.length);
  for (const e of effects) {
    if (e.kind === 'chance') {
      const yes = branches(s, d, e.then);
      const no = branches(s, d, e.otherwise);
      out = out.flatMap((b) => [
        ...yes.map((y) => ({ p: b.p * e.chance * y.p, cash: b.cash + y.cash, hype: b.hype + y.hype, mood: b.mood + y.mood, chemistry: b.chemistry + y.chemistry })),
        ...no.map((y) => ({ p: b.p * (1 - e.chance) * y.p, cash: b.cash + y.cash, hype: b.hype + y.hype, mood: b.mood + y.mood, chemistry: b.chemistry + y.chemistry })),
      ]);
      continue;
    }
    const add = (k: 'cash' | 'hype' | 'mood' | 'chemistry', v: number) => { out = out.map((b) => ({ ...b, [k]: b[k] + v })); };
    switch (e.kind) {
      case 'cash': add('cash', e.amount); break;
      case 'hype': add('hype', e.amount); break;
      case 'chemistry': add('chemistry', e.amount); break;
      case 'mood': if (d.memberId !== undefined) add('mood', e.amount / n); break;
      case 'moodAll': {
        const each = s.band.members.map((m) => {
          for (const [trait, v] of Object.entries(e.byTrait ?? {})) if (m.traits.includes(trait)) return v;
          return e.amount;
        });
        add('mood', each.reduce((a, b) => a + b, 0) / n);
        break;
      }
      case 'flag': break;
    }
  }
  return out;
}

function pickChoice(s: GameState, d: Decision, p: Policy, e: Env): string | null {
  if (p.decisions === 'ignore' || d.choices.length === 0) return null;
  const moodMatters = e.goals.bandIntact || (p.decisions !== 'riskiest' && bandMood(s) < 45);
  const worth = (b: Branch): number =>
    b.hype + b.chemistry / 2 + (b.cash / 100) * (e.goals.cash ? 2 : 1) + (moodMatters ? b.mood * 10 : 0);
  const score = (effects: readonly DecisionEffect[]): number => {
    const bs = branches(s, d, effects);
    const ws = bs.map(worth);
    const mean = bs.reduce((t, b, i) => t + b.p * ws[i], 0);
    const lo = Math.min(...ws);
    const hi = Math.max(...ws);
    // the riskiest: widest spread first, best case to break a tie
    return p.decisions === 'best' ? mean : p.decisions === 'safest' ? lo : (hi - lo) * 1000 + hi;
  };
  // ties keep the default, then the first listed
  let best = d.choices.find((c) => c.id === d.defaultChoice) ?? d.choices[0];
  let bestScore = score(best.effects);
  for (const c of d.choices) {
    const v = score(c.effects);
    if (v > bestScore) { best = c; bestScore = v; }
  }
  return best.id;
}

function answer(s: GameState, p: Policy, e: Env): GameState {
  let state = s;
  for (const d of state.decisions ?? []) {
    if (d.answer !== undefined) continue;
    const choice = pickChoice(state, d, p, e);
    if (choice === null) continue;
    const r = answerDecision(state, { id: d.id, choice });
    if (!r.error) state = r.state;
  }
  return state;
}

// ---- g54: rehab ----

/**
 * On a level with rehab, when someone is still in Trouble after this week's gigs are booked and a bed, a Band action and the
 * cash (keeping the reserve) are there, the likeliest to hit the paper goes in. One a week, before the tasks are handed out.
 */
function rehab(s: GameState, p: Policy, e: Env): GameState {
  const rules = e.rules.rehab;
  const trouble = e.rules.trouble;
  if (!rules || !trouble || p.rehab === 'never') return s;
  // g55: the "all rehab" bot fills every free bed, whoever is riskiest; the rest send one member in Trouble
  const always = p.rehab === 'always';
  let state = s;
  for (let n = always ? bedsFree(s, rules) : 1; n > 0; n--) {
    if (!canSpend(state, p, e, rules.fee)) break;
    const worst = state.band.members
      .map((m) => ({ m, risk: riskOf(state, m, trouble) }))
      .filter((x) => (always || x.risk >= trouble.troubleFrom) && sendRefusal(state, { memberId: x.m.id }, rules) === null)
      .sort((a, b) => b.risk - a.risk)[0];
    if (!worst) break;
    const next = take(state, sendToRehab(state, { memberId: worst.m.id }, rules));
    if (next === state) break;
    state = next;
    stays++;
  }
  return state;
}

/** g55: rehab stays and tasks in the current run (reset by playRun) */
let stays = 0;
let tasksSet = 0;

// ---- g59: lessons ----

/**
 * On a level with lessons, spare Band actions go on whoever is furthest from their best: the biggest share of the gap the
 * reserve allows (dearer first on a tie). Nobody who is already miserable is sent to a teacher who stings.
 */
function lessons(s: GameState, p: Policy, e: Env): GameState {
  const rules = e.rules.lessons;
  if (!rules || p.noLessons) return s;
  let state = s;
  const teachers = [...rules.teachers].sort((a, b) => b.share - a.share || b.price - a.price);
  const gap = (m: BandMember): number => (m.peakSkill ?? m.skill) - m.skill;
  for (const m of [...state.band.members].sort((a, b) => gap(b) - gap(a))) {
    const t = teachers.find((x) => (x.mood >= 0 || m.mood >= 55) && canSpend(state, p, e, x.price));
    if (!t) continue;
    const r = bookLesson(state, { memberId: m.id, teacherId: t.id }, rules);
    if (!r.error) state = r.state;
  }
  return state;
}

// ---- g53: keeping egos busy ----

/**
 * On a level with trouble, spare Band actions go on tasks for whoever is likeliest to end up in the paper (Restless or
 * worse, after this week's gigs are booked), cheapest task first, keeping the cash reserve.
 */
function busy(s: GameState, p: Policy, e: Env): GameState {
  const rules = e.rules.trouble;
  if (!rules || p.tasks === false) return s;
  let state = s;
  const tasks = [...rules.tasks].sort((a, b) => a.cost - b.cost);
  const risky = [...state.band.members]
    .map((m) => ({ m, risk: riskOf(state, m, rules) }))
    .filter((x) => x.risk >= rules.restlessFrom)
    .sort((a, b) => b.risk - a.risk);
  for (const { m } of risky) {
    if (state.actionsLeft.band < rules.taskActions) break;
    const task = tasks.find((t) => canSpend(state, p, e, t.cost));
    if (!task) break;
    const next = take(state, keepBusy(state, { memberId: m.id, taskId: task.id }, rules, e.rules.band.mood));
    if (next !== state) tasksSet++;
    state = next;
  }
  return state;
}

// ---- g60: the tour ----
//
// g62: when to leave, when to go home. Balanced leaves once the band is good enough for a mid-sized room and nobody would end
// the leg close to worn out, and otherwise stays home for lessons and rest. Cautious waits until a small room is easy for
// them. Reckless leaves as soon as it can. All three always leave enough weeks for the legs still to come.

/** g62: how far above a bad back's line everybody has to finish the leg, for a careful bot to set off by choice. */
const SPARE_STAMINA = 5;

interface BotLeg { start: number; room: TourRoomId; pace: number; /** the band plays well enough to go */ good: boolean; /** and it would go now */ ready: boolean }

/** The leg the bot would book this week, and whether it thinks the band is ready to go (the crew it has counts). */
function legPlan(s: GameState, p: Policy, e: Env): BotLeg | null {
  const rules = e.rules.tour;
  if (!rules || legClosed(s, rules) !== null || !nextLeg(s, rules)) return null;
  const plan = p.tour ?? 'fits';
  const skill = tourSkill(s, rules);
  const fits = rules.rooms.filter((r) => roomFit(skill, r, rules) !== 'no');
  const room = plan === 'big' ? rules.rooms[rules.rooms.length - 1] : plan === 'small' ? rules.rooms[0] : fits[fits.length - 1] ?? rules.rooms[0];
  const start = s.week + 1;
  const good = plan === 'big' ? true : plan === 'small' ? roomFit(skill, rules.rooms[0], rules) === 'easy' : fits.length >= 2;
  const pace = plan === 'small' ? 1 : 2;
  const by = rules.back.below + SPARE_STAMINA;
  // it wants the leg's bills in the bank as well as the travel money, unless it's the last week it can go
  const def = nextLeg(s, rules)!;
  const paid = s.cash - travelCost(s, def, rules) >= upkeep(s, e) * def.weeks;
  if (plan === 'big' || (p.straightRound && s.tour) || (good && paid && !wornOut(s, e, { start, pace }, by))) return { start, room: room.id, pace, good, ready: true };
  // the last week it can go: it goes as it is, one show a week if two would finish somebody off
  const last = start >= latestStart(s, rules);
  return { start, room: room.id, pace: last && wornOut(s, e, { start, pace }) ? 1 : pace, good, ready: last };
}

/**
 * g72: the next leg of a tour it can stop anywhere, if its plan wants another one: in the room that pays best of those the band
 * is good enough for, once the travel money leaves its reserve and the leg's bills in the bank and nobody would end it worn out.
 */
function spareLeg(s: GameState, p: Policy, e: Env): BotLeg | null {
  const rules = e.rules.tour!;
  if ((s.tour?.legs.length ?? 0) >= (ragsPlan(p).legs ?? 0) || legClosed(s, rules) !== null) return null;
  const def = nextLeg(s, rules)!;
  const fits = roomForecasts(s, { tour: rules, gigs: e.rules.gigs }).filter((r) => r.fit !== 'no').sort((a, b) => b.night - a.night);
  if (fits.length === 0 || fits[0].night <= 0) return null;
  const plan = { start: s.week + 1, pace: 2 };
  const atOnce = ragsPlan(p).legsAtOnce === true;
  const paid = s.cash - travelCost(s, def, rules) >= upkeep(s, e) * ((atOnce ? 0 : p.reserveWeeks) + def.weeks);
  return { ...plan, room: fits[0].room.id, good: true, ready: paid && (atOnce || !wornOut(s, e, plan, rules.back.below + SPARE_STAMINA)) };
}

/** g73: whether there's a band to send on the first leg of a tour it can stop anywhere, and the money for its travel and wages. */
function canPayFirstLeg(s: GameState, e: Env): boolean {
  const rules = e.rules.tour;
  if (!rules?.stopAnywhere || s.band.members.length < rules.minMembers) return false;
  const leg = rules.legs[0];
  return s.cash >= travelCost(s, leg, rules) + upkeep(s, e) * leg.weeks;
}

const wornOut = (s: GameState, e: Env, a: { start: number; pace: number }, below = e.rules.tour!.back.below): boolean =>
  tiredForecast(s, { tour: e.rules.tour!, band: e.rules.band }, a).some((r) => !r.out && r.to < below);

/** g62: whether somebody will end this week tired enough to put their back out, with more of the leg still to play (nobody does in its last week). */
function backAtRisk(s: GameState, e: Env): boolean {
  const rules = e.rules.tour!;
  const leg = awayLeg(s);
  if (!leg || legEnd(leg) <= s.week) return false;
  const thisWeek = { ...s, tour: { legs: s.tour!.legs.map((l) => (l === leg ? { ...l, weeks: s.week - l.start + 1 } : l)) } };
  return tiredForecast(thisWeek, { tour: rules, band: e.rules.band }).some((r) => !r.out && r.to < rules.back.below);
}

const wantedCrew = (p: Policy): CrewJob[] => p.crew ?? ['manager', 'sound'];

/** g62: at home, when the band is good enough to go but too tired, the Band actions go on rest weeks for whoever would end the leg in the worst state. */
function restUp(s: GameState, p: Policy, e: Env): GameState {
  const rules = mustTour(e);
  if (!rules || !p.care || isOnTour(s)) return s;
  const crewed = { ...s, crew: wantedCrew(p) };
  const plan = legPlan(crewed, p, e);
  if (!plan?.good || plan.ready) return s;
  const rows = tiredForecast(crewed, { tour: rules, band: e.rules.band }, plan).filter((r) => r.to < rules.back.below + SPARE_STAMINA).sort((a, b) => a.to - b.to);
  return rows.reduce((state, r) => take(state, restMember(state, { memberId: r.memberId }, e.rules.band)), s);
}

/** g62: at home with no gig this week, Band actions nobody else wanted go on rest weeks for whoever is in the worst state (nobody who is already fresh and happy). */
function spareRest(s: GameState, p: Policy, e: Env): GameState {
  if (!mustTour(e) || !p.care || isOnTour(s) || s.bookings.some((b) => b.week === s.week)) return s;
  return [...s.band.members].filter((m) => m.stamina < 75 || m.mood < 50).sort((a, b) => a.mood + a.stamina - (b.mood + b.stamina))
    .reduce((state, m) => take(state, restMember(state, { memberId: m.id }, e.rules.band)), s);
}

/**
 * g61: on a level with a crew, hires who it wants the week it is ready to set off (and any it couldn't afford the Band
 * action for, once the tour is under way). Run before anything else spends the Band actions.
 */
function crewUp(s: GameState, p: Policy, e: Env): GameState {
  const rules = e.rules.crew;
  if (!rules) return s;
  const plan = legPlan({ ...s, crew: wantedCrew(p) }, p, e);
  if (!s.tour && !plan?.ready) return s;
  return wantedCrew(p).reduce((state, job) => take(state, hireCrew(state, { job }, rules)), s);
}

/**
 * On a level with a tour: pull a show when somebody is about to put their back out, and book the next leg. A careful bot waits
 * until the band is good enough for its rooms and fit enough to finish the leg, but never past the last week it can go.
 */
function tour(s: GameState, p: Policy, e: Env): GameState {
  const rules = e.rules.tour;
  if (!rules) return s;
  let state = s;
  if (p.care && backAtRisk(state, e)) {
    const show = state.bookings.find((b) => b.tour && !b.result && b.week === state.week);
    if (show) state = take(state, pullShow(state, { bookingId: show.id }, rules));
  }
  const plan = rules.stopAnywhere ? spareLeg(state, p, e) : legPlan(state, p, e);
  if (!plan?.ready) return state;
  return take(state, bookLeg(state, { start: plan.start, room: plan.room, pace: plan.pace }, { tour: rules, gigs: e.rules.gigs }));
}

// ---- One week, and one whole run ----

/** g68: on a level that starts with no band: who wrote in, the first places, the look, and only then anybody better. */
function ragsBand(s: GameState, p: Policy, e: Env): GameState {
  const plan = ragsPlan(p);
  let state = applicants(s, p, e);
  if (state.band.members.length < plan.first) state = advertise(state, { ...p, reserveWeeks: 0 }, e, plan.first, plan.place);
  return later(look(state, p, e), p, e);
}

/** Everything a bot does in one week, before it presses Advance Week. */
export function botWeek(s: GameState, policy: Policy, e: Env): GameState {
  if (policy.idle) return s;
  const p = e.rules.adverts ? ragsPolicy(s, policy, e) : policy;
  const plan = e.rules.adverts ? ragsPlan(p) : null;
  let state = e.rules.adverts ? ragsBand(s, p, e) : hire(s, p, e);
  // g68: the "gigs only" plan writes one song to play, then does nothing in the studio or for a single until its week
  const gigsOnly = plan?.gigsOnlyUntil !== undefined && s.week < plan.gigsOnlyUntil;
  // g62: on a level with a tour, Reckless books its leg before it spends the travel money on anything else, and the careful ones leave the studio alone: a single earns nothing in the tour's accounts, and a session tires the band
  if (mustTour(e) && p.tour === 'big') state = tour(crewUp(state, p, e), p, e);
  const studio = !(mustTour(e) && p.care);
  if (p.rehab === 'always') state = rehab(state, p, e);   // g55: beds first, before rest and training use the Band actions
  if (plan?.legsAtOnce) state = tour(state, p, e);   // g73: before it spends the travel money on anything else
  state = restUp(state, p, e);   // g62: a rest week before a leg
  state = care(state, p, e);
  state = crewUp(state, p, e);   // g61: before the lessons, so there's a Band action for it
  state = lessons(state, p, e);   // g59: after rest, so nobody resting is booked
  if (gigsOnly) state = state.songs.length === 0 ? take(state, startOriginal(state)) : state;
  else if (studio) state = songs(state, p, e);
  // answered after the band is looked after, so the mood it sees is this week's
  state = answer(state, p, e);
  state = release(state, p, e);
  state = video(state, p, e);   // g67: before the radio, for the Release action
  state = promo(state, p, e);
  state = interview(state, p, e);
  state = merch(state, p, e);   // first, so it keeps its Live action
  state = tour(state, p, e);   // g60: and so does booking a leg
  state = festivals(state, p, e);   // a festival slot is worth a Live action; the rest go on gigs
  if (!(plan?.noGigs && singleOut(state))) state = gigs(state, p, e);
  state = spareRest(state, p, e);   // g62
  state = rehab(state, p, e);   // g54: the worst of them goes to the clinic, if there's a bed
  state = busy(state, p, e);   // g53: after the gigs, so it knows who a gig already half covers
  return state;
}

export interface RunResult {
  seed: number;
  won: boolean;
  cause: string;
  /** the week the run ended */
  endWeek: number;
  /** best chart position any single reached, null if none charted */
  peak: number | null;
  finalCash: number;
  /** the first week a single was in the Top 20, null if never */
  firstTop20: number | null;
  singles: number;
  /** g18: weeks played, and how many ended with less cash than they started (the week summary's money card) */
  weeks: number;
  redWeeks: number;
  /** the longest run of weeks in a row in the red */
  longestRed: number;
  /** weeks played before a single first reached the Top 20 (all of them if none did), and how many were in the red */
  weeksBeforeTop20: number;
  redWeeksBeforeTop20: number;
  /** the money card for week 4: gigs and sales less wages and overheads (null if the run ended sooner) */
  week4Net: number | null;
  /** g30: the first week a single was in the Top 10 (null if never), and how many singles reached it */
  firstTop10: number | null;
  top10s: number;
  /** g30: merch money: what every order cost, and what its stock earned (both 0 if the bot never ordered) */
  merchSpent: number;
  merchEarned: number;
  /** g24: every objective by id: main ones (and the parts of an ALL_OF) as the game judged them, side ones as they stood at the end */
  objectives: Record<string, boolean>;
  /** g37: the feud's highest level, whether it reached Rows, peace talks held, and the week each main objective was first done */
  feudMax: number | null;
  feudRows: boolean;
  talks: number;
  doneWeek: Record<string, number>;
  /** g44: the level's score (0 if the outcome has none) */
  score: number;
  /** g55: on a level with trouble: scandals that broke, weeks with at least one (and weeks a scandal could break), rehab
   *  stays and tasks; and the hype at the start of every week (index 1 is week 1) */
  scandals: number;
  scandalWeeks: number;
  troubleWeeks: number;
  stays: number;
  tasks: number;
  hypeStart: number[];
  /** g55: who was number one in the last chart: the band, the level's favourite (its rival act) or another act */
  topAtEnd: 'band' | 'favourite' | 'other' | null;
  /** g62: on a level with a tour, how it went; null on other levels */
  tour: TourRun | null;
  /** g68: on a level that starts with no band, how it went; null on other levels */
  rags: RagsRun | null;
}

export interface RagsRun {
  /** the first week that began with three members, the week of the first gig, and of the first single on sale (null: never) */
  threeWeek: number | null;
  firstGig: number | null;
  firstSingle: number | null;
  turnedDown: number;
  looks: number;
  /** videos made, by budget */
  videos: Record<string, number>;
  /** the first week at number one in the singles chart, and on HmmTv */
  numberOne: number | null;
  videoOne: number | null;
  /** g73: the first week that began with a band big enough to tour and the money for the first leg's travel and wages (null: never) */
  affordLeg: number | null;
}

export interface TourRun {
  /** the week they set off on the first leg, null if they never did */
  firstLeg: number | null;
  /** legs played, and how many of the later ones went straight on from the one before */
  legs: number;
  straightOn: number;
  /** shows by room size, and shows pulled */
  shows: Record<TourRoomId, number>;
  pulled: number;
  /** backs put out, lessons booked */
  backs: number;
  lessons: number;
  /** the tour's accounts at the end */
  profit: number;
  /** money in all game: the old hits, and everything (they, gigs' fees and ticket money less refunds, merch and singles) */
  royalties: number;
  income: number;
}

export function playRun(bot: BotId, seed: number, difficulty: Difficulty = 'normal', levelId = 'first-steps'): RunResult {
  const p = POLICIES[bot];
  const level = levelById(levelId);
  const e = envFor(level, difficulty);
  const ctx = weekContextFor(difficulty, level);
  // side objectives aren't judged by the game; the bots measure them the same way, as they stand when the run ends
  const side = ((level.scenario as { secondaryObjectives?: ObjectiveDef[] }).secondaryObjectives ?? []);
  let sideProgress: Record<string, ObjectiveProgress> = {};
  let s = startingGame(seed, difficulty, level);
  let firstTop20: number | null = null;
  let weeks = 0, redWeeks = 0, longestRed = 0, run = 0, weeksBeforeTop20 = 0, redWeeksBeforeTop20 = 0;
  let week4Net: number | null = null;
  let firstTop10: number | null = null;
  let merchSpent = 0, merchEarned = 0;
  talksHeld = 0;
  stays = 0;
  tasksSet = 0;
  turnedDown = 0;
  lookedAt = 0;
  looksHad = 0;
  let threeWeek: number | null = null;   // g68
  let affordLeg: number | null = null;   // g73
  let scandals = 0, scandalWeeks = 0, troubleWeeks = 0;
  const hypeStart: number[] = [];
  const troubleRules = e.rules.trouble;
  const feudSetup = feudSetupFor(s.scenarioId, difficultyOf(s));
  let feudMax: number | null = null;
  let royalties = 0, income = 0, backs = 0, taught = 0;   // g62
  const doneWeek: Record<string, number> = {};
  while (!s.outcome) {
    hypeStart[s.week] = s.band.hype;
    const lastOrder = s.merch;
    if (affordLeg === null && canPayFirstLeg(s, e)) affordLeg = s.week;
    s = botWeek(s, p, e);
    if (threeWeek === null && s.band.members.length >= 3) threeWeek = s.week;
    if (s.merch && s.merch !== lastOrder && s.merch.sold === 0 && s.merch.stock === s.merch.ordered && s.merch.orderedWeek === s.week) {
      merchEarned += lastOrder?.earned ?? 0;
      merchSpent += orderCost(rangeById(s.merch.rangeId)!, s.merch.ordered);
    }
    const week = s.week;
    const before = s;
    const { state, summary } = advanceWeek(s, ctx);
    s = state;
    if (troubleRules && week >= troubleRules.fromWeek) {
      const broke = (s.decisions ?? []).filter((d) => isTroubleScandal(d) && d.id.startsWith(`scandal-${week}-`)).length;
      troubleWeeks++;
      scandals += broke;
      if (broke > 0) scandalWeeks++;
    }
    if (e.rules.tour) {   // g62
      taught += before.lessons?.booked.filter((b) => b.week === week).length ?? 0;
      for (const ev of summary.events) {
        if (ev.type === 'royalties') { royalties += ev.total; income += ev.total; }
        else if (ev.type === 'sale') income += ev.paid ?? 0;
        else if (ev.type === 'merchSale') income += ev.revenue;
        else if (ev.type === 'gigReview') income += (ev.review.fee ?? 0) + (ev.review.ticketIncome ?? 0) + (ev.review.merch ?? 0) - (ev.review.refund ?? 0);
        else if (ev.type === 'backOut') backs++;
      }
    }
    const f = feudOf(s, feudSetup);
    if (f) feudMax = Math.max(feudMax ?? 0, f.level);
    for (const [id, o] of Object.entries(s.objectives)) if (o.done && doneWeek[id] === undefined) doneWeek[id] = week;
    if (side.length > 0) {
      const measured = checkObjectives({ ...s, objectives: {} }, { ...ctx, scenario: { ...ctx.scenario, objectives: side }, start: before, events: [] } as never);
      sideProgress = measured.state.objectives;
    }
    const net = summary.cashAfter - summary.cashBefore;
    const red = net < 0;
    weeks++;
    if (red) { redWeeks++; run++; longestRed = Math.max(longestRed, run); } else run = 0;
    if (firstTop20 === null) { weeksBeforeTop20++; if (red) redWeeksBeforeTop20++; }
    if (week === 4) week4Net = net;
    if (firstTop10 === null && s.releases.some((r) => r.currentChartPos !== null && r.currentChartPos <= 10)) firstTop10 = week;
    if (firstTop20 === null && s.releases.some((r) => r.currentChartPos !== null && r.currentChartPos <= e.tuning.chart.top20)) firstTop20 = week;
  }
  const peaks = s.releases.map((r) => r.peakChartPos).filter((x): x is number => x !== null);
  return {
    seed,
    won: s.outcome.result === 'won',
    cause: s.outcome.cause,
    endWeek: s.outcome.week,
    score: s.score?.total ?? 0,
    peak: peaks.length > 0 ? Math.min(...peaks) : null,
    finalCash: Math.round(s.cash),
    firstTop20,
    singles: s.releases.length,
    weeks, redWeeks, longestRed, weeksBeforeTop20, redWeeksBeforeTop20, week4Net,
    firstTop10,
    top10s: peaks.filter((x) => x <= 10).length,
    merchSpent,
    merchEarned: merchEarned + (s.merch?.earned ?? 0),
    objectives: Object.fromEntries(Object.entries({ ...s.objectives, ...sideProgress }).map(([id, o]) => [id, o.done])),
    feudMax,
    feudRows: feudSetup !== null && feudMax !== null && feudMax >= feudSetup.rules.states[2].from,
    talks: talksHeld,
    doneWeek,
    scandals, scandalWeeks, troubleWeeks,
    stays, tasks: tasksSet,
    hypeStart,
    topAtEnd: topOf(s, level),
    tour: e.rules.tour ? tourRun(s, { backs, lessons: taught, royalties, income }) : null,
    rags: e.rules.adverts ? ragsRun(s, { threeWeek, affordLeg, turnedDown, looks: looksHad, numberOne: doneWeek['number-one'] ?? null, videoOne: doneWeek['number-one-video'] ?? null }) : null,
  };
}

/** g68: how a level that starts with no band went, from the state the run ended in and what was counted along the way. */
function ragsRun(s: GameState, counted: Omit<RagsRun, 'firstGig' | 'firstSingle' | 'videos'>): RagsRun {
  const first = (weeks: number[]): number | null => (weeks.length > 0 ? Math.min(...weeks) : null);
  const videos: Record<string, number> = {};
  for (const v of videosOf(s)) videos[v.budget] = (videos[v.budget] ?? 0) + 1;
  return {
    ...counted, videos,
    firstGig: first(s.bookings.filter((b) => b.kind === 'gig' && b.result).map((b) => b.week)),
    firstSingle: first(s.releases.map((r) => r.releaseWeek).filter((w) => w <= s.outcome!.week)),
  };
}

/** g55: who is number one in the current chart. */
function topOf(s: GameState, level: Level): RunResult['topAtEnd'] {
  const top = s.chart.thisWeek[0];
  if (!top) return null;
  if (s.releases.some((r) => r.id === top.releaseId)) return 'band';
  const act = (level.scenario as { rival?: { actId?: string } }).rival?.actId;
  return act && top.releaseId.startsWith(`${act}-`) ? 'favourite' : 'other';
}

/** g62: how the tour went, from the state the run ended in and what was counted along the way. */
function tourRun(s: GameState, counted: Pick<TourRun, 'backs' | 'lessons' | 'royalties' | 'income'>): TourRun {
  const legs = s.tour?.legs ?? [];
  const shows: TourRun['shows'] = { club: 0, theatre: 0, arena: 0 };
  for (const l of legs) shows[l.room] += s.bookings.filter((b) => b.tour?.leg === l.id && b.result).length;
  return {
    firstLeg: legs[0] && legs[0].start <= s.outcome!.week ? legs[0].start : null,
    legs: legs.filter((l) => l.done).length,
    straightOn: legs.filter((l, i) => i > 0 && l.start === legEnd(legs[i - 1]) + 1).length,
    shows, pulled: legs.reduce((n, l) => n + (l.pulled?.length ?? 0), 0),
    profit: Math.round(tourTotal(s)),
    ...counted,
  };
}
