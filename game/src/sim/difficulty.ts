// difficulty.ts -- the one place difficulty touches the numbers (ticket g13).
//
// tuningFor(base, difficulty) returns an adjusted copy of tuning.json built from the multipliers in
// tuning.difficulty.<level>. Nothing else in the sim checks the difficulty. Normal is every multiplier at 1,
// and a multiplier of 1 leaves the number alone, so Normal plays exactly as it always did.
//
// Pure: no clock, no randomness.

import tuningJson from '../content/tuning.json';
import enJson from '../content/en.json';
import type { Difficulty, GameState } from '../state/types';
import type { ScenarioDefinition } from '../content/schema';
import { scenarioById, scenarioTextById, FIRST_SCENARIO } from '../content/scenarios';
import { bandRulesFrom, ROLES, type BandRules } from './band';
import { gigRulesFrom, type GigRules } from './gigs';
import { chartRulesFrom, type ChartRules } from './chart';
import { troubleRulesFrom, type TroubleRules } from './trouble';
import { rehabRulesFrom, type RehabRules } from './rehab';
import type { CatalogueRules, LiftTuning } from './catalogue';
import { lessonRulesFrom, type LessonRules } from './lessons';
import { advertRulesFrom, type AdvertRules, type AdvertTuning } from './adverts';
import type { CrewRules } from './crew';
import type { ImageRules } from './image';
import { videoRulesFrom, type VideoRules, type VideoTuning } from './videos';
import { tourGigRules, tourRulesFrom, type TourRules, type TourTuning, type TourWords } from './tour';

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

export interface DifficultyMultipliers {
  startingCash: number;
  wages: number;
  overheadsPerWeek: number;
  gigPay: number;
  salesUnits: number;
  /** g37: a sibling feud's starting level and its pushes (optional; 1 when missing) */
  feudStart?: number;
  feudPush?: number;
}

/** The parts of tuning.json that difficulty adjusts. */
export interface Tunable {
  difficulty: Record<Difficulty, DifficultyMultipliers>;
  week: { overheadsPerWeek: number };
  wages: { bySkill: { upToSkill: number; weekly: number }[] };
  chart: { unitsPerHypePoint: number };
  venues: { baseFee: number }[];
}

/** A game with no difficulty (an old save) is a Normal game. */
export const difficultyOf = (s: { difficulty?: Difficulty }): Difficulty => s.difficulty ?? 'normal';

const scale = (n: number, m: number): number => (m === 1 ? n : Math.round(n * m));

/** An adjusted copy of the tuning. The input is never changed. */
export function tuningFor<T extends Tunable>(base: T, difficulty: Difficulty): T {
  const m = base.difficulty[difficulty];
  return {
    ...base,
    week: { ...base.week, overheadsPerWeek: scale(base.week.overheadsPerWeek, m.overheadsPerWeek) },
    wages: { ...base.wages, bySkill: base.wages.bySkill.map((w) => ({ ...w, weekly: scale(w.weekly, m.wages) })) },
    chart: { ...base.chart, unitsPerHypePoint: scale(base.chart.unitsPerHypePoint, m.salesUnits) },
    venues: base.venues.map((v) => ({ ...v, baseFee: scale(v.baseFee, m.gigPay) })),
  };
}

/** The cash a new game starts with, after difficulty. */
export const startingCashFor = (base: Tunable, difficulty: Difficulty, cash: number): number =>
  scale(cash, base.difficulty[difficulty].startingCash);

/** Convenience for callers that hold a game state. */
export const tuningForState = <T extends Tunable>(base: T, s: Pick<GameState, 'difficulty'>): T => tuningFor(base, difficultyOf(s));

// ---- Rules per level (g13a, g19) ----

/** The band, gig and chart rules for one level: wages, venue fees and sales units as that level sets them. */
export interface LevelRules {
  band: BandRules;
  gigs: GigRules;
  chart: ChartRules;
  /** g53: scandals and tasks, on a level that switches on `trouble` (its numbers can be changed in tuningOverrides) */
  trouble?: TroubleRules;
  /** g54: rehab, on a level that switches on `rehab` (its numbers can be changed in tuningOverrides) */
  rehab?: RehabRules;
  /** g59: lessons, on a level that switches on `lessons` */
  lessons?: LessonRules;
  /** g60: the tour and its legs, on a level that switches on `tour` and lists some */
  tour?: TourRules;
  /** g61: the tour crew, on a level that switches on `crew` (the tour rules carry the same) */
  crew?: CrewRules;
  /** g65: hiring by advert, on a level that switches on `adverts` */
  adverts?: AdvertRules;
  /** g66: the look and Image, on a level that switches on `image` */
  image?: ImageRules;
  /** g67: music videos and HmmTv, on a level that switches on `videos` */
  videos?: VideoRules;
  /** g58: the old hits and what lifts them, on a level with a back catalogue */
  catalogue?: CatalogueRules;
}

const isPlain = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** A deep merge: objects merge key by key, everything else (arrays included) is replaced. Inputs are never changed. */
export function mergeTuning<T>(base: T, over: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over)) out[k] = isPlain(v) && isPlain(out[k]) ? mergeTuning(out[k], v) : v;
  return out as T;
}

type Lines = { id: string; tag: string }[];
/** A level's own generic gossip rows (tuningOverrides.levelGossip) replace the shared generic ones; trait stories stay. */
function levelGossip(base: { trait?: string }[], own: unknown): unknown {
  return Array.isArray(own) ? [...base.filter((g) => g.trait), ...own] : base;
}
/** A level's own bios, quirks and quotes replace the shared role and 'any' lines of that kind; trait lines stay. */
function levelMembers(own: unknown): typeof enJson.members {
  const o = isPlain(own) ? own : {};
  const keep = (k: 'bios' | 'quirks' | 'quotes') => {
    const mine = Array.isArray(o[k]) ? (o[k] as Lines) : [];
    const base = enJson.members[k] as unknown as Lines;
    return (mine.length === 0 ? base : [...base.filter((l) => !(l.tag === 'any' || (ROLES as readonly string[]).includes(l.tag))), ...mine]) as never;
  };
  return { ...enJson.members, bios: keep('bios'), quirks: keep('quirks'), quotes: keep('quotes') };
}

/** g35: a level that names a rival band flags that act in the chart rules, with the level's own words for its name. Other levels get the rules back untouched. */
function chartRulesWithRival(
  chart: ChartRules, scenario: ScenarioDefinition, text: Record<string, unknown>, act: { popularityBonus: number; bonusWeeks: number; clashChance: number },
): ChartRules {
  if (!scenario.rival) return chart;
  const word = (key: string): string | undefined => {
    let cur: unknown = text;
    for (const part of key.split('.')) cur = (cur as Record<string, unknown> | undefined)?.[part];
    return typeof cur === 'string' ? cur : undefined;
  };
  const name = word(scenario.rival.nameKey) ?? scenario.rival.actId;
  const leftName = scenario.feud ? word(scenario.feud.newBandKey) : undefined;
  return { ...chart, rivalAct: { id: scenario.rival.actId, name, ...(leftName ? { leftName } : {}), ...act, ...(scenario.rival.christmasSingle ? { christmasSingle: scenario.rival.christmasSingle } : {}) } };
}

const LEVEL_RULES = new Map<string, LevelRules>();

/**
 * The rules for any level, from its own data: the scenario's tuningOverrides go over tuning.json, the venues are
 * filtered to the scenario's list, and difficulty is applied last. Built once per level and difficulty.
 */
export function rulesForLevel(scenario: ScenarioDefinition, text: Record<string, unknown>, difficulty: Difficulty): LevelRules {
  const key = `${scenario.id}|${difficulty}`;
  const cached = LEVEL_RULES.get(key);
  if (cached) return cached;
  const base = tuningJson as unknown as Tunable & typeof tuningJson;
  const merged = mergeTuning(base, scenario.tuningOverrides ?? {});
  const venues = scenario.venues.map((v) => {
    if (typeof v !== 'string') return v as unknown as { id: string; baseFee: number };
    const found = (merged.venues as { id: string; baseFee: number }[]).find((m) => m.id === v);
    if (!found) throw new Error(`scenario ${scenario.id}: unknown venue "${v}"`);
    return found;
  });
  const t = tuningFor({ ...merged, venues }, difficulty);
  // The level's own venue words come first, so a level can add venues that en.json has never heard of.
  const ownWords = Array.isArray(text.venues) ? (text.venues as typeof enJson.venues) : [];
  const words = { ...enJson, venues: [...ownWords, ...enJson.venues] };
  const adverts = advertRulesFrom(t as unknown as { adverts: AdvertTuning }, (text.adverts as { letters?: Lines } | undefined)?.letters);
  const titleOf = (key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], text) as string | undefined;
  const image = (t as unknown as { image: ImageRules }).image;
  const videos = (t as unknown as { videos: VideoTuning }).videos;
  const chart = chartRulesWithRival(chartRulesFrom(t as unknown as Parameters<typeof chartRulesFrom>[0], enJson as unknown as Parameters<typeof chartRulesFrom>[1]), scenario, text, (t as unknown as { rival: { act: { popularityBonus: number; bonusWeeks: number; clashChance: number } } }).rival.act);
  // g60: a tour: its legs with their words, and the venues they play (the gig rules carry those)
  const tourTuning = (t as unknown as { tour: TourTuning }).tour;
  const tourWords = text.tour as TourWords | undefined;
  const crewTuning = (t as unknown as { crew: CrewRules }).crew;
  const crew = crewTuning.on ? crewTuning : undefined;
  const legs = tourTuning.on && scenario.tour && tourWords ? tourRulesFrom({ tour: tourTuning }, scenario.tour.legs, tourWords, scenario.turnLimitWeeks) : undefined;
  const tour = legs && crew ? { ...legs, crew } : legs;
  const gigs = gigRulesFrom(t as unknown as Parameters<typeof gigRulesFrom>[0], words as unknown as Parameters<typeof gigRulesFrom>[1]);
  const built: LevelRules = {
    band: bandRulesFrom({ ...t, gossip: levelGossip(t.gossip as unknown as { trait?: string }[], (merged as unknown as Record<string, unknown>).levelGossip) }, enJson.names.musician, levelMembers(text.members)),
    gigs: tour ? { ...gigs, tour: tourGigRules(tour, tourWords!, base.difficulty[difficulty].gigPay) } : gigs,
    ...(tour ? { tour } : {}),
    ...(crew ? { crew } : {}),
    ...((t as unknown as { trouble: { on: boolean } }).trouble.on ? { trouble: troubleRulesFrom(t as unknown as Parameters<typeof troubleRulesFrom>[0]) } : {}),
    ...((t as unknown as { rehab: { on: boolean } }).rehab.on ? { rehab: rehabRulesFrom(t as unknown as Parameters<typeof rehabRulesFrom>[0]) } : {}),
    ...((t as unknown as { lessons: { on: boolean } }).lessons.on ? { lessons: lessonRulesFrom(t as unknown as Parameters<typeof lessonRulesFrom>[0]) } : {}),
    ...(adverts.on ? { adverts } : {}),
    ...(image.on ? { image } : {}),
    ...(videos.on ? { videos: videoRulesFrom(videos, chart) } : {}),
    ...(scenario.backCatalogue ? {
      catalogue: {
        hits: scenario.backCatalogue.map(({ titleKey, ...h }) => ({ ...h, title: titleOf(titleKey) ?? h.id })),
        lift: (t as unknown as { catalogue: LiftTuning }).catalogue,
      },
    } : {}),
    chart,
  };
  LEVEL_RULES.set(key, built);
  return built;
}

/** The rules for a level by id. An id nobody knows (an old save, a test game) gets the first level's. */
export function rulesFor(scenarioId: string, difficulty: Difficulty): LevelRules {
  const scenario = scenarioById(scenarioId) ?? FIRST_SCENARIO;
  return rulesForLevel(scenario, scenarioTextById(scenario.id) ?? {}, difficulty);
}

/** The rules for the level a game is on. */
export const rulesForState = (s: Pick<GameState, 'difficulty' | 'scenarioId'>): LevelRules => rulesFor(s.scenarioId, difficultyOf(s));
