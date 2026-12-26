// schema.ts -- the shapes of the three content files, and a validator for each.
// No dependencies. A validator returns a list of plain-English problems; an empty list means the file is fine.

import type { GenreStyle, Hub } from '../state/types';
import { HUBS } from '../state/types';
import type { ObjectiveDef } from '../sim/advanceWeek';
import type { FestivalDef } from '../sim/festivals';
import type { TourLegNumbers } from '../sim/tour';

export const STYLES: readonly GenreStyle[] = ['rock', 'metal', 'punk', 'pop', 'indie'];
export const FLAGS = ['tight', 'sloppy', 'style_clash', 'capped', 'greatNight'] as const;
export const SCORE_BANDS = ['bomb', 'poor', 'decent', 'great', 'legend'] as const;
export type ReviewFlag = (typeof FLAGS)[number];

// ---- Scenario ----

export type ScenarioObjective = ObjectiveDef;

export interface ScenarioDefinition {
  id: string;
  titleKey: string;
  patronKey: string;
  briefingKey: string;
  winKey: string;
  loseKeys: { bankrupt: string; timeout: string; bandCollapse: string; siblingLeft?: string; /** g58: needed on a level with founders */ founderLeft?: string; /** g60: needed on a level with a tour that has to make money */ tourLoss?: string };
  startingCash: number;
  turnLimitWeeks: number;
  startingRoster: {
    size: number; roles: string[]; skillRange: [number, number]; lockedMembers: string[];
    /** g33: starting members whose name, traits and skill the level fixes (the rest are generated as usual) */
    fixedMembers?: { id: string; nameKey: string; traits: string[]; skill: number; /** g52: leave out and the member's ego or star quality is rolled as usual */ ego?: number; starQuality?: number; /** g58: how good they used to be; how fit they start; and whether they are a founder (can't be fired, but can walk out, which loses the level) */ peakSkill?: number; stamina?: number; founder?: boolean; bio?: string; quirk?: string; quote?: string }[];
  };
  /** g58: old hits the band starts with: they can be played from week 1, and each pays its royalty every week. titleKey points at the level's text file. */
  backCatalogue?: { id: string; titleKey: string; seed: number; style: GenreStyle; hook: number; year: number; royalty: number }[];
  unlockedSystems: string[];
  /** Venues this level uses: an id from tuning.json, or a full venue of its own (words in the level's text file). */
  venues: (string | Record<string, unknown>)[];
  /** A partial copy of tuning.json, deep-merged over it (arrays replace). */
  tuningOverrides: Record<string, unknown>;
  startingHype: number;
  /** Winning any one of these wins the run (what the week resolver reads). */
  objectives: ScenarioObjective[];
  /** Shown to the player but never end the run; failing them is a loss elsewhere (bankruptcy). */
  secondaryObjectives: ScenarioObjective[];
  /** g34: switches on the sibling feud for these two starting members; newBandKey names the band the one who leaves starts */
  feud?: { members: string[]; newBandKey: string };
  /** g35: names one of the chart's rival acts as this level's rival band; the keys point at the level's text file */
  rival?: { actId: string; nameKey: string; blurbKey: string; singerKey: string; singleKey: string;
    /** g52: a single that always comes out in `week` with this popularity and quality (as for any rival single: popularity 0 to 100, quality about 0.7 to 1.3) */
    christmasSingle?: { week: number; popularity: number; quality: number } };
  /** g52: a level on a real calendar: week 1 starts on this day (a Monday). Dates are plain arithmetic; no year is ever shown. */
  calendar?: { startDay: number; startMonth: number };
  /** g53: this level has its own win moment (the Christmas edition) instead of the shared one */
  winMoment?: 'christmas' | 'farewell' | 'telly';
  /** g60: the legs of this level's tour, in order (its words are `tour` in the level's text file). Switched on with tuningOverrides.tour.on. */
  tour?: { legs: TourLegNumbers[] };
  /** g36: the festivals this level lists (when, what they look for, the bar for each slot); the keys point at the level's text file */
  festivals?: FestivalDef[];
}

// ---- en.json (only the parts g04 adds) ----

export interface EnContent {
  names: {
    band: { patterns: string[]; a: string[]; b: string[] };
    musician: { pattern: string; first: string[]; nick: string[] };
  };
  labels: { id: string; name: string; tier: string; personality: string }[];
  labelPromo: Record<string, string[]>;
  venues: { id: string; name: string; blurb: string }[];
  songs: { id: string; title: string; writer: string }[];
  rivals: { id: string; name: string }[];
  reviewHeadlines: { id: string; band?: string; flag?: string; text: string }[];
  gossip: { id: string; kind: string; text: string }[];
  gifts: { id: string; name: string; blurb: string }[];
  magazines: { id: string; name: string; blurb: string }[];
  songReviews: { id: string; magazine: string; rating: number; text: string }[];
  /** g17: member writing, each line tagged with the trait, role or 'any' it fits */
  members: {
    quirkLabel: string;
    bios: { id: string; tag: string; text: string }[];
    quirks: { id: string; tag: string; text: string }[];
    quotes: { id: string; tag: string; happy: string; neutral: string; fedUp: string }[];
  };
}

// ---- tuning.json (only the parts g04 adds) ----

export interface TuningContent {
  score: Record<'weeksSpare' | 'chartPlaces' | 'perChartPlace' | 'cashPerPoint' | 'cashCap' | 'marginPerPlace' | 'marginPerExtraHit' | 'marginPerTenPercentSales' | 'marginCap' | 'lossFactor', number> & { difficulty: Record<'easy' | 'normal' | 'hard', number> };
  difficulty: Record<'easy' | 'normal' | 'hard', Record<'startingCash' | 'wages' | 'overheadsPerWeek' | 'gigPay' | 'salesUnits', number>>;
  week: { actionsPerHub: Record<Hub, number>; overheadsPerWeek: number; hypeDecayPerWeek: number; hypeDecayAfterIdleWeeks: number; hypeIdleDecayPerWeek: number; hypeDrainRampFromWeek: number; hypeDrainRampPerWeek: number; minBandMembers: number; bandCollapseWeeks: number };
  wages: { bySkill: { upToSkill: number; weekly: number }[]; egoSurchargePerPoint: number; hireFee: number };
  studio: Record<'garage' | 'indie' | 'pro', { price: number; takes: number; fidelityCap: number; polish: number; skillBoost: number; hookBonus: number; moodDelta: number }>;
  studioRules: { traitMood: Record<string, Partial<Record<'garage' | 'indie' | 'pro', number>>> };
  songs: { id: string; style: GenreStyle; hookPotential: number; fee: number; seed: number }[];
  rivals: { id: string; style: GenreStyle; basePopularity: number }[];
  venues: { id: string; tier: string; capacity: number; demand: number; baseFee: number; ticketSplit: number; openness: number; crowdStyleWeights: Partial<Record<GenreStyle, number>> }[];
  labels: Record<string, unknown>;
  /** g58: what lifts the old hits' royalties, and how fast the lift slips back */
  catalogue: { goodReviewFrom: number; liftPerGoodReview: number; maxLift: number; slipPerWeek: number };
  promo: {
    oncePerSingle: boolean;
    youtube: { cost: number; hypeMin: number; hypeMax: number; viralChance: number; viralHype: number; mood: number };
    radio: { cost: number; hypeMin: number; hypeMax: number; radioUnits: number; boostWeeks: number };
  };
  chart: Record<string, unknown>;
  reviews: { bands: { id: string; max: number }[]; flagThresholds: Record<string, number>; flagChance: number };
  mood: Record<string, number>;
  /** a gossip row with a trait is only told about members with that trait (g17) */
  gossip: { id: string; kind: 'mood' | 'ego' | 'chemistry'; delta: number; weight: number; trait?: string }[];
  band: {
    personality: { gossipTraitChance: number; quoteHappyFrom: number; quoteFedUpBelow: number };
    partyAnimal: { staminaPerWeek: number; gigBoostChance: number; gigBoost: number };
  };
  magazines: { id: string; ratingMax: number; harshness: number; weights: Record<string, number>; styleBias: Partial<Record<GenreStyle, number>>; hypePerStar: number; reviewDelayWeeks: number }[];
  songReviews: { starThresholds: number[] };
  gifts: { id: string; cost: number; moodGain: number; liveReliabilityPenalty: number; favouriteBonus: number }[];
}

// ---- helpers ----

type Problems = string[];
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStr = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;

function num(p: Problems, where: string, x: unknown, lo = -Infinity, hi = Infinity) {
  if (!isNum(x) || x < lo || x > hi) p.push(`${where}: expected a number from ${lo} to ${hi}, got ${JSON.stringify(x)}`);
}
function str(p: Problems, where: string, x: unknown) {
  if (!isStr(x)) p.push(`${where}: expected some text, got ${JSON.stringify(x)}`);
}
function arr(p: Problems, where: string, x: unknown, minLen = 1): x is unknown[] {
  if (!Array.isArray(x) || x.length < minLen) { p.push(`${where}: expected a list of at least ${minLen}`); return false; }
  return true;
}
function strList(p: Problems, where: string, x: unknown, minLen = 1) {
  if (arr(p, where, x, minLen)) x.forEach((s, i) => str(p, `${where}[${i}]`, s));
}
function style(p: Problems, where: string, x: unknown) {
  if (!STYLES.includes(x as GenreStyle)) p.push(`${where}: unknown style ${JSON.stringify(x)}`);
}

// ---- validators ----

const OBJECTIVE_KINDS = ['CASH_TARGET', 'SALES_TARGET', 'CHART_PEAK', 'VIDEO_PEAK', 'CHART_HITS', 'CHART_NUMBER_ONE_BY_WEEK', 'BAND_INTACT', 'ALL_OF', 'FESTIVAL_SLOT', 'TOUR_PROFIT'];

const SLOT_NAMES = ['opening', 'afternoon', 'headliner'];

function objective(p: Problems, where: string, o: unknown) {
  if (!isObj(o)) return p.push(`${where}: not an object`);
  str(p, `${where}.id`, o.id);
  if (!OBJECTIVE_KINDS.includes(o.kind as string)) return p.push(`${where}.kind: unknown kind ${JSON.stringify(o.kind)}`);
  if (o.byWeek !== undefined) num(p, `${where}.byWeek`, o.byWeek, 1, 104);
  switch (o.kind) {
    case 'CHART_HITS':
      num(p, `${where}.count`, o.count, 1);
      num(p, `${where}.target`, o.target, 1);
      break;
    case 'CHART_NUMBER_ONE_BY_WEEK':
      num(p, `${where}.week`, o.week, 1, 104);
      break;
    case 'BAND_INTACT':
      if (o.memberIds !== undefined) strList(p, `${where}.memberIds`, o.memberIds, 0);
      break;
    case 'FESTIVAL_SLOT':
      if (!SLOT_NAMES.includes(o.minSlot as string)) p.push(`${where}.minSlot: expected opening, afternoon or headliner`);
      if (o.festivalId !== undefined) str(p, `${where}.festivalId`, o.festivalId);
      break;
    case 'ALL_OF':
      if (arr(p, `${where}.objectives`, o.objectives, 1)) o.objectives.forEach((c, i) => objective(p, `${where}.objectives[${i}]`, c));
      break;
    default:
      num(p, `${where}.target`, o.target, 0);
  }
}

export function validateScenario(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['scenario: not an object'];
  for (const k of ['id', 'titleKey', 'patronKey', 'briefingKey', 'winKey']) str(p, k, x[k]);
  if (isObj(x.loseKeys)) for (const k of ['bankrupt', 'timeout', 'bandCollapse']) str(p, `loseKeys.${k}`, x.loseKeys[k]);
  else p.push('loseKeys: missing');
  num(p, 'startingCash', x.startingCash, 0);
  num(p, 'turnLimitWeeks', x.turnLimitWeeks, 1, 104);
  const r = x.startingRoster;
  if (isObj(r)) {
    num(p, 'startingRoster.size', r.size, 0, 5);   // g64: a level can start with nobody
    strList(p, 'startingRoster.roles', r.roles, r.size === 0 ? 0 : 1);
    if (r.size === 0 && Array.isArray(r.roles) && r.roles.length > 0) p.push('startingRoster.roles: a band of nobody has no roles');
    if (arr(p, 'startingRoster.skillRange', r.skillRange, 2)) {
      num(p, 'startingRoster.skillRange[0]', r.skillRange[0], 0, 100);
      num(p, 'startingRoster.skillRange[1]', r.skillRange[1], 0, 100);
      if ((r.skillRange[0] as number) > (r.skillRange[1] as number)) p.push('startingRoster.skillRange: low is above high');
    }
    if (!Array.isArray(r.lockedMembers)) p.push('startingRoster.lockedMembers: expected a list');
    if (r.fixedMembers !== undefined && arr(p, 'startingRoster.fixedMembers', r.fixedMembers, 0)) r.fixedMembers.forEach((m, i) => {
      const w = `startingRoster.fixedMembers[${i}]`;
      if (!isObj(m)) return void p.push(`${w}: not an object`);
      str(p, `${w}.id`, m.id); str(p, `${w}.nameKey`, m.nameKey); strList(p, `${w}.traits`, m.traits, 0); num(p, `${w}.skill`, m.skill, 0, 100);
      for (const k of ['ego', 'starQuality', 'peakSkill', 'stamina']) if (m[k] !== undefined) num(p, `${w}.${k}`, m[k], 0, 100);
      if (isNum(m.peakSkill) && isNum(m.skill) && m.peakSkill < m.skill) p.push(`${w}: peakSkill is below skill`);
      if (m.founder !== undefined && typeof m.founder !== 'boolean') p.push(`${w}.founder: expected true or false`);
      if (m.founder === true && isObj(x.loseKeys) && !isStr(x.loseKeys.founderLeft)) p.push('loseKeys.founderLeft: a level with founders needs words for one leaving');
      if (isStr(m.id) && !/^start-\d+$/.test(m.id)) p.push(`${w}.id: expected start-0, start-1 and so on`);
    });
  } else p.push('startingRoster: missing');
  if (x.backCatalogue !== undefined && arr(p, 'backCatalogue', x.backCatalogue, 1)) {
    const seen = new Set<unknown>();
    x.backCatalogue.forEach((s, i) => {
      const w = `backCatalogue[${i}]`;
      if (!isObj(s)) return void p.push(`${w}: not an object`);
      str(p, `${w}.id`, s.id); str(p, `${w}.titleKey`, s.titleKey); style(p, `${w}.style`, s.style);
      num(p, `${w}.seed`, s.seed, 0); num(p, `${w}.hook`, s.hook, 1, 100); num(p, `${w}.year`, s.year, 1900, 2100); num(p, `${w}.royalty`, s.royalty, 0);
      if (seen.has(s.id)) p.push(`${w}.id: "${String(s.id)}" is used twice`);
      seen.add(s.id);
    });
  }
  strList(p, 'unlockedSystems', x.unlockedSystems);
  if (x.winMoment !== undefined && !['christmas', 'farewell', 'telly'].includes(x.winMoment as string)) p.push(`winMoment: unknown moment ${String(x.winMoment)}`);
  num(p, 'startingHype', x.startingHype, 0, 100);
  if (!isObj(x.tuningOverrides)) p.push('tuningOverrides: expected an object');
  if (arr(p, 'venues', x.venues, 1)) x.venues.forEach((v, i) => {
    if (typeof v === 'string') return;
    if (!isObj(v)) return void p.push(`venues[${i}]: expected an id or a venue`);
    str(p, `venues[${i}].id`, v.id);
    for (const k of ['capacity', 'baseFee']) num(p, `venues[${i}].${k}`, v[k], 0);
    for (const k of ['fromWeek', 'toWeek']) if (v[k] !== undefined) num(p, `venues[${i}].${k}`, v[k], 1, 104);
    if (isNum(v.fromWeek) && isNum(v.toWeek) && v.fromWeek > v.toWeek) p.push(`venues[${i}]: fromWeek is after toWeek`);
  });
  if (arr(p, 'objectives', x.objectives)) x.objectives.forEach((o, i) => objective(p, `objectives[${i}]`, o));
  if (arr(p, 'secondaryObjectives', x.secondaryObjectives, 0)) x.secondaryObjectives.forEach((o, i) => objective(p, `secondaryObjectives[${i}]`, o));
  if (x.feud !== undefined) {
    if (!isObj(x.feud)) p.push('feud: expected an object');
    else {
      if (arr(p, 'feud.members', x.feud.members, 2)) strList(p, 'feud.members', x.feud.members);
      str(p, 'feud.newBandKey', x.feud.newBandKey);
      if (isObj(x.loseKeys)) str(p, 'loseKeys.siblingLeft', x.loseKeys.siblingLeft);
    }
  }
  if (x.tour !== undefined) {
    if (!isObj(x.tour)) p.push('tour: expected an object');
    else if (arr(p, 'tour.legs', x.tour.legs, 1)) x.tour.legs.forEach((l, i) => {
      const w = `tour.legs[${i}]`;
      if (!isObj(l)) return void p.push(`${w}: not an object`);
      str(p, `${w}.id`, l.id); num(p, `${w}.weeks`, l.weeks, 1, 20); num(p, `${w}.cost`, l.cost, 0); num(p, `${w}.tired`, l.tired, 0, 100); num(p, `${w}.openness`, l.openness, 0, 1);
      if (!['low', 'medium', 'high', 'highest'].includes(l.travel as string)) p.push(`${w}.travel: expected low, medium, high or highest`);
      if (!isObj(l.crowdStyleWeights)) p.push(`${w}.crowdStyleWeights: missing`);
      if (arr(p, `${w}.days`, l.days, 1)) {
        l.days.forEach((d, j) => num(p, `${w}.days[${j}]`, d, 0, 6));
        if (isNum(l.weeks) && l.days.length !== l.weeks * 2) p.push(`${w}.days: expected two nights for each week`);
      }
    });
    // g72: only a tour the level is judged on can lose it
    if (isObj(x.loseKeys) && needsTourProfit(x.objectives)) str(p, 'loseKeys.tourLoss', x.loseKeys.tourLoss);
  }
  if (x.festivals !== undefined && arr(p, 'festivals', x.festivals, 1)) x.festivals.forEach((f, i) => {
    const w = `festivals[${i}]`;
    if (!isObj(f)) return void p.push(`${w}: not an object`);
    for (const k of ['id', 'nameKey', 'placeKey', 'yesKey', 'noKey']) str(p, `${w}.${k}`, f[k]);
    for (const k of ['week', 'closes', 'answers']) num(p, `${w}.${k}`, f[k], 1, 104);
    if (isNum(f.closes) && isNum(f.answers) && isNum(f.week) && !(f.closes < f.answers && f.answers < f.week)) p.push(`${w}: expected closes, then answers, then the festival week`);
    if (!isObj(f.looks)) p.push(`${w}.looks: missing`);
    else {
      let total = 0;
      for (const k of ['buzz', 'chart', 'reviews']) {
        const l = f.looks[k];
        if (!isObj(l)) { p.push(`${w}.looks.${k}: missing`); continue; }
        num(p, `${w}.looks.${k}.weight`, l.weight, 0, 1); num(p, `${w}.looks.${k}.want`, l.want, 1, 100);
        if (isNum(l.weight)) total += l.weight;
      }
      if (Math.abs(total - 1) > 0.001) p.push(`${w}.looks: the weights add up to ${total}, not 1`);
    }
    if (!isObj(f.bars)) p.push(`${w}.bars: missing`);
    else {
      for (const k of SLOT_NAMES) num(p, `${w}.bars.${k}`, f.bars[k], 0, 100);
      if (!(isNum(f.bars.opening) && isNum(f.bars.afternoon) && isNum(f.bars.headliner) && f.bars.opening < f.bars.afternoon && f.bars.afternoon < f.bars.headliner)) p.push(`${w}.bars: each slot needs a higher bar than the one before`);
    }
  });
  if (x.rival !== undefined) {
    if (!isObj(x.rival)) p.push('rival: expected an object');
    else {
      for (const k of ['actId', 'nameKey', 'blurbKey', 'singerKey', 'singleKey']) str(p, `rival.${k}`, x.rival[k]);
      const c = x.rival.christmasSingle;
      if (c !== undefined) {
        if (!isObj(c)) p.push('rival.christmasSingle: expected an object');
        else { num(p, 'rival.christmasSingle.week', c.week, 1, 104); num(p, 'rival.christmasSingle.popularity', c.popularity, 0, 100); num(p, 'rival.christmasSingle.quality', c.quality, 0.1, 3); }
      }
    }
  }
  if (x.calendar !== undefined) {
    if (!isObj(x.calendar)) p.push('calendar: expected an object');
    else { num(p, 'calendar.startMonth', x.calendar.startMonth, 1, 12); num(p, 'calendar.startDay', x.calendar.startDay, 1, 31); }
  }
  return p;
}

/** A level's own text file: { scenarios: { <camelId>: { key: string } }, venues?: [{ id, name, blurb }] }. */
export function validateScenarioText(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x) || !isObj(x.scenarios)) return ['scenario text: scenarios missing'];
  for (const [sid, s] of Object.entries(x.scenarios)) {
    if (!isObj(s)) p.push(`scenarios.${sid}: not an object`);
    else for (const [k, v] of Object.entries(s)) str(p, `scenarios.${sid}.${k}`, v);
  }
  if (x.letter !== undefined) p.push(...validateLetter(x.letter));
  if (x.tour !== undefined) p.push(...validateTourText(x.tour));
  if (x.adverts !== undefined) p.push(...validateAdvertText(x.adverts));
  if (x.image !== undefined) p.push(...validateImageText(x.image));
  if (x.videos !== undefined) p.push(...validateVideoText(x.videos));
  if (x.venues !== undefined && arr(p, 'venues', x.venues, 0)) x.venues.forEach((v, i) => { if (!isObj(v)) p.push(`venues[${i}]: not an object`); else for (const f of ['id', 'name', 'blurb']) str(p, `venues[${i}].${f}`, v[f]); });
  return p;
}

/** g60: a tour's words: each leg's name and stops, the show reports, a line per member for a bad back, and what ticket holders say. */
export function validateTourText(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x) || !isObj(x.legs)) return ['tour text: legs missing'];
  for (const [id, l] of Object.entries(x.legs)) {
    const w = `tour.legs.${id}`;
    if (!isObj(l)) { p.push(`${w}: not an object`); continue; }
    str(p, `${w}.name`, l.name);
    // the travel line: from the stop before, and (for one show a week, which plays every other stop) from the one before that
    if (arr(p, `${w}.stops`, l.stops, 1)) l.stops.forEach((s, i) => {
      if (!isObj(s)) return void p.push(`${w}.stops[${i}]: not an object`);
      str(p, `${w}.stops[${i}].city`, s.city); str(p, `${w}.stops[${i}].venue`, s.venue);
      if (i > 0) str(p, `${w}.stops[${i}].hop`, s.hop);
      if (i > 0 && i % 2 === 0) str(p, `${w}.stops[${i}].skip`, s.skip);
    });
  }
  if (arr(p, 'tour.reports', x.reports, 1)) {
    x.reports.forEach((r, i) => { if (!isObj(r)) p.push(`tour.reports[${i}]: not an object`); else { str(p, `tour.reports[${i}].id`, r.id); str(p, `tour.reports[${i}].text`, r.text); } });
    for (const b of SCORE_BANDS) if (!x.reports.some((r) => isObj(r) && r.band === b)) p.push(`tour.reports: none for a "${b}" night`);
  }
  if (!isObj(x.backs)) p.push('tour.backs: missing');
  else for (const [id, b] of Object.entries(x.backs)) { if (!isObj(b)) p.push(`tour.backs.${id}: not an object`); else for (const k of ['review', 'card', 'without', 'plays']) str(p, `tour.backs.${id}.${k}`, b[k]); }
  strList(p, 'tour.refundQuotes', x.refundQuotes, 1);
  return p;
}

/** g65: a level's words for its adverts: each place, the letters people send and what the week review says when nobody does. */
export function validateAdvertText(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x) || !isObj(x.places)) return ['adverts text: places missing'];
  for (const [id, v] of Object.entries(x.places)) {
    if (!isObj(v)) p.push(`adverts.places.${id}: not an object`);
    else for (const k of ['name', 'inside', 'short', 'hint']) str(p, `adverts.places.${id}.${k}`, v[k]);
  }
  if (arr(p, 'adverts.letters', x.letters, 1)) x.letters.forEach((l, i) => {
    if (!isObj(l)) return void p.push(`adverts.letters[${i}]: not an object`);
    for (const k of ['id', 'tag', 'text']) str(p, `adverts.letters[${i}].${k}`, l[k]);
  });
  str(p, 'adverts.onlyOne', x.onlyOne);
  strList(p, 'adverts.nobodyWrote', x.nobodyWrote, 1);
  return p;
}

/** g46: a level's welcome letter: { from, who, opening: string[], sign, whatsNew: [{ title, text, tab?, section? }] }. */
export function validateLetter(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['letter: not an object'];
  for (const f of ['from', 'who', 'sign']) str(p, `letter.${f}`, x[f]);
  if (arr(p, 'letter.opening', x.opening, 1)) x.opening.forEach((v, i) => str(p, `letter.opening[${i}]`, v));
  if (arr(p, 'letter.whatsNew', x.whatsNew, 1)) {
    x.whatsNew.forEach((v, i) => {
      if (!isObj(v)) { p.push(`letter.whatsNew[${i}]: not an object`); return; }
      str(p, `letter.whatsNew[${i}].title`, v.title);
      str(p, `letter.whatsNew[${i}].text`, v.text);
      if (v.tab !== undefined) str(p, `letter.whatsNew[${i}].tab`, v.tab);
      if (v.section !== undefined) str(p, `letter.whatsNew[${i}].section`, v.section);
    });
  }
  return p;
}

export function validateEn(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['en: not an object'];
  const e = x as unknown as EnContent;
  const n = e.names;
  if (isObj(n) && isObj(n.band) && isObj(n.musician)) {
    strList(p, 'names.band.patterns', n.band.patterns); strList(p, 'names.band.a', n.band.a, 10); strList(p, 'names.band.b', n.band.b, 10);
    str(p, 'names.musician.pattern', n.musician.pattern); strList(p, 'names.musician.first', n.musician.first, 20); strList(p, 'names.musician.nick', n.musician.nick, 20);
  } else p.push('names: missing');
  const rows = (name: string, list: unknown, count: number, fields: string[]) => {
    if (!arr(p, name, list, count)) return;
    list.forEach((r, i) => { if (!isObj(r)) p.push(`${name}[${i}]: not an object`); else fields.forEach((f) => str(p, `${name}[${i}].${f}`, r[f])); });
  };
  rows('labels', e.labels, 3, ['id', 'name', 'tier', 'personality']);
  if (isObj(e.labelPromo)) for (const id of ['rustbucket', 'voltage', 'megacorp']) strList(p, `labelPromo.${id}`, e.labelPromo[id], 3);
  else p.push('labelPromo: missing');
  rows('venues', e.venues, 9, ['id', 'name', 'blurb']);
  rows('songs', e.songs, 12, ['id', 'title', 'writer']);
  rows('rivals', e.rivals, 30, ['id', 'name']);
  rows('reviewHeadlines', e.reviewHeadlines, 40, ['id', 'text']);
  rows('gossip', e.gossip, 25, ['id', 'kind', 'text']);
  rows('gifts', e.gifts, 10, ['id', 'name', 'blurb']);
  rows('magazines', e.magazines, 2, ['id', 'name', 'blurb']);
  if (arr(p, 'songReviews', e.songReviews, 10)) {
    e.songReviews.forEach((r, i) => {
      str(p, `songReviews[${i}].id`, r.id); str(p, `songReviews[${i}].text`, r.text);
      if (!e.magazines?.some((m) => m.id === r.magazine)) p.push(`songReviews[${i}]: unknown magazine ${r.magazine}`);
      num(p, `songReviews[${i}].rating`, r.rating, 1, 5);
    });
  }
  if (isObj(e.members)) {
    str(p, 'members.quirkLabel', e.members.quirkLabel);
    rows('members.bios', e.members.bios, 40, ['id', 'tag', 'text']);
    rows('members.quirks', e.members.quirks, 20, ['id', 'tag', 'text']);
    rows('members.quotes', e.members.quotes, 20, ['id', 'tag', 'happy', 'neutral', 'fedUp']);
  } else p.push('members: missing');
  if (Array.isArray(e.reviewHeadlines)) {
    e.reviewHeadlines.forEach((h, i) => {
      if (!h.band === !h.flag) p.push(`reviewHeadlines[${i}]: needs exactly one of band or flag`);
      if (h.band && !SCORE_BANDS.includes(h.band as never)) p.push(`reviewHeadlines[${i}]: unknown band ${h.band}`);
      if (h.flag && !FLAGS.includes(h.flag as never)) p.push(`reviewHeadlines[${i}]: unknown flag ${h.flag}`);
    });
  }
  const d = (x as Record<string, unknown>).decisions;
  if (isObj(d) && isObj(d.kinds)) p.push(...validateDecisionText(d.kinds));
  else p.push('decisions.kinds: missing');
  return p;
}

export function validateTuning(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['tuning: not an object'];
  const t = x as unknown as TuningContent;
  if (isObj(t.score)) {
    for (const k of ['weeksSpare', 'perChartPlace', 'marginPerPlace', 'marginPerExtraHit', 'marginPerTenPercentSales', 'marginCap', 'cashCap'] as const) num(p, `score.${k}`, t.score[k], 0, 100000);
    for (const k of ['chartPlaces', 'cashPerPoint'] as const) num(p, `score.${k}`, t.score[k], 1, 100000);
    num(p, 'score.lossFactor', t.score.lossFactor, 0, 1);
    if (isObj(t.score.difficulty)) {
      for (const d of ['easy', 'normal', 'hard'] as const) num(p, `score.difficulty.${d}`, t.score.difficulty[d], 0.1, 5);
    } else p.push('score.difficulty: missing');
  } else p.push('score: missing');
  if (isObj(t.difficulty)) {
    for (const d of ['easy', 'normal', 'hard'] as const) {
      for (const k of ['startingCash', 'wages', 'overheadsPerWeek', 'gigPay', 'salesUnits'] as const) num(p, `difficulty.${d}.${k}`, t.difficulty[d]?.[k], 0.1, 5);
    }
    for (const k of ['startingCash', 'wages', 'overheadsPerWeek', 'gigPay', 'salesUnits'] as const) {
      if (t.difficulty.normal?.[k] !== 1) p.push(`difficulty.normal.${k}: normal must stay 1`);
    }
  } else p.push('difficulty: missing');
  if (isObj(t.week)) {
    for (const h of HUBS) num(p, `week.actionsPerHub.${h}`, t.week.actionsPerHub?.[h], 0, 20);
    for (const k of ['overheadsPerWeek', 'hypeDecayPerWeek', 'hypeDecayAfterIdleWeeks', 'hypeIdleDecayPerWeek', 'hypeDrainRampFromWeek', 'hypeDrainRampPerWeek', 'minBandMembers', 'bandCollapseWeeks'] as const) num(p, `week.${k}`, t.week[k], 0);
  } else p.push('week: missing');
  if (isObj(t.wages) && arr(p, 'wages.bySkill', t.wages.bySkill)) {
    t.wages.bySkill.forEach((w, i) => { num(p, `wages.bySkill[${i}].upToSkill`, w.upToSkill, 0, 100); num(p, `wages.bySkill[${i}].weekly`, w.weekly, 0); });
    if (t.wages.bySkill[t.wages.bySkill.length - 1]?.upToSkill !== 100) p.push('wages.bySkill: last band must reach skill 100');
    for (let i = 1; i < t.wages.bySkill.length; i++) if (t.wages.bySkill[i].upToSkill <= t.wages.bySkill[i - 1].upToSkill) p.push('wages.bySkill: skill bands must rise');
    num(p, 'wages.egoSurchargePerPoint', t.wages.egoSurchargePerPoint, 0); num(p, 'wages.hireFee', t.wages.hireFee, 0);
  } else p.push('wages: missing');
  for (const tier of ['garage', 'indie', 'pro'] as const) {
    const s = t.studio?.[tier];
    if (!s) { p.push(`studio.${tier}: missing`); continue; }
    num(p, `studio.${tier}.price`, s.price, 0); num(p, `studio.${tier}.takes`, s.takes, 1, 10);
    num(p, `studio.${tier}.fidelityCap`, s.fidelityCap, 0, 10); num(p, `studio.${tier}.polish`, s.polish, 0, 10);
    num(p, `studio.${tier}.skillBoost`, s.skillBoost, 0, 50); num(p, `studio.${tier}.hookBonus`, s.hookBonus, 0, 50);
    num(p, `studio.${tier}.moodDelta`, s.moodDelta, -30, 30);
  }
  if (isObj(t.studioRules?.traitMood)) {
    for (const [trait, byTier] of Object.entries(t.studioRules.traitMood as Record<string, unknown>)) {
      if (!isObj(byTier)) { p.push(`studioRules.traitMood.${trait}: not an object`); continue; }
      for (const [tier, d] of Object.entries(byTier)) {
        if (!['garage', 'indie', 'pro'].includes(tier)) p.push(`studioRules.traitMood.${trait}: unknown tier ${tier}`);
        else num(p, `studioRules.traitMood.${trait}.${tier}`, d, -30, 30);
      }
    }
  } else p.push('studioRules.traitMood: missing');
  if (arr(p, 'songs', t.songs, 12)) t.songs.forEach((s, i) => { str(p, `songs[${i}].id`, s.id); style(p, `songs[${i}].style`, s.style); num(p, `songs[${i}].hookPotential`, s.hookPotential, 1, 100); num(p, `songs[${i}].fee`, s.fee, 0); num(p, `songs[${i}].seed`, s.seed, 0); });
  if (arr(p, 'rivals', t.rivals, 30)) t.rivals.forEach((r, i) => { str(p, `rivals[${i}].id`, r.id); style(p, `rivals[${i}].style`, r.style); num(p, `rivals[${i}].basePopularity`, r.basePopularity, 0, 100); });
  if (arr(p, 'venues', t.venues, 9)) t.venues.forEach((v, i) => {
    const w = `venues[${i}]`; str(p, `${w}.id`, v.id);
    if (!['pub', 'club', 'theatre', 'arena', 'festival'].includes(v.tier)) p.push(`${w}.tier: unknown tier ${v.tier}`);
    num(p, `${w}.capacity`, v.capacity, 1); num(p, `${w}.demand`, v.demand, 0, 1); num(p, `${w}.baseFee`, v.baseFee, 0);
    num(p, `${w}.ticketSplit`, v.ticketSplit, 0, 1); num(p, `${w}.openness`, v.openness, 0, 1);
    if (isObj(v.crowdStyleWeights)) { for (const [k, n] of Object.entries(v.crowdStyleWeights)) { style(p, `${w}.crowdStyleWeights.${k}`, k); num(p, `${w}.crowdStyleWeights.${k}`, n, 0, 1); } } else p.push(`${w}.crowdStyleWeights: missing`);
  });
  if (isObj(t.labels)) for (const id of ['rustbucket', 'voltage', 'megacorp']) {
    const l = t.labels[id] as Record<string, unknown> | undefined;
    if (!l) { p.push(`labels.${id}: missing`); continue; }
    num(p, `labels.${id}.advanceBase`, l.advanceBase, 0); num(p, `labels.${id}.advancePerHype`, l.advancePerHype, 0);
    num(p, `labels.${id}.royaltyRate`, l.royaltyRate, 0, 1); num(p, `labels.${id}.marketingSupport`, l.marketingSupport, 0); num(p, `labels.${id}.minDemoQuality`, l.minDemoQuality, 0, 10);
    const promo = l.promo as Record<string, unknown> | undefined;
    if (!isObj(promo)) p.push(`labels.${id}.promo: missing`);
    else { num(p, `labels.${id}.promo.chance`, promo.chance, 0, 1); num(p, `labels.${id}.promo.hype`, promo.hype, 0, 100); num(p, `labels.${id}.promo.refuseHype`, promo.refuseHype, 0, 100); }
    const pm = t.labels.promoMood as Record<string, unknown> | undefined;
    if (!isObj(pm)) p.push('labels.promoMood: missing');
    else for (const k of ['default', 'sellout', 'purist']) num(p, `labels.promoMood.${k}`, pm[k], -100, 0);
    const mr = t.labels.multiRelease as Record<string, unknown> | undefined;
    if (!isObj(mr)) p.push('labels.multiRelease: missing');
    else { num(p, 'labels.multiRelease.twoAt', mr.twoAt, 0, 2); num(p, 'labels.multiRelease.threeAt', mr.threeAt, 0, 2); num(p, 'labels.multiRelease.advancePerExtra', mr.advancePerExtra, 0, 10); }
    const bl = t.labels.blues as Record<string, unknown> | undefined;
    if (!isObj(bl) || !isObj(bl.perWeek)) p.push('labels.blues: missing');
    else for (const k of ['indie', 'mid', 'major']) num(p, `labels.blues.perWeek.${k}`, (bl.perWeek as Record<string, unknown>)[k], 0, 100);
  } else p.push('labels: missing');
  if (isObj(t.catalogue)) {
    num(p, 'catalogue.goodReviewFrom', t.catalogue.goodReviewFrom, 0, 10); num(p, 'catalogue.liftPerGoodReview', t.catalogue.liftPerGoodReview, 0, 5);
    num(p, 'catalogue.maxLift', t.catalogue.maxLift, 1, 10); num(p, 'catalogue.slipPerWeek', t.catalogue.slipPerWeek, 0, 5);
  } else p.push('catalogue: missing');
  if (isObj(t.promo)) {
    if (typeof t.promo.oncePerSingle !== 'boolean') p.push('promo.oncePerSingle: must be true or false');
    const y = t.promo.youtube; const r = t.promo.radio;
    if (isObj(y)) {
      num(p, 'promo.youtube.cost', y.cost, 0); num(p, 'promo.youtube.hypeMin', y.hypeMin, 0, 100); num(p, 'promo.youtube.hypeMax', y.hypeMax, 0, 100);
      num(p, 'promo.youtube.viralChance', y.viralChance, 0, 1); num(p, 'promo.youtube.viralHype', y.viralHype, 0, 100); num(p, 'promo.youtube.mood', y.mood, 0, 100);
      if (y.hypeMin > y.hypeMax) p.push('promo.youtube: hypeMin is above hypeMax');
    } else p.push('promo.youtube: missing');
    if (isObj(r)) {
      num(p, 'promo.radio.cost', r.cost, 0); num(p, 'promo.radio.hypeMin', r.hypeMin, 0, 100); num(p, 'promo.radio.hypeMax', r.hypeMax, 0, 100);
      num(p, 'promo.radio.radioUnits', r.radioUnits, 0); num(p, 'promo.radio.boostWeeks', r.boostWeeks, 1, 10);
      if (r.hypeMin > r.hypeMax) p.push('promo.radio: hypeMin is above hypeMax');
    } else p.push('promo.radio: missing');
  } else p.push('promo: missing');
  if (isObj(t.chart)) {
    for (const [k, v] of Object.entries(t.chart)) {
      if (k === 'curves' || k === 'curveChoice') continue;
      num(p, `chart.${k}`, v, 0);
    }
    // g42: the life curves: a weekly multiplier list each, then a tail
    if (isObj(t.chart.curves)) {
      for (const k of ['grower', 'bigLaunch', 'sleeper']) {
        const c = (t.chart.curves as Record<string, unknown>)[k];
        if (!isObj(c)) { p.push(`chart.curves.${k}: missing`); continue; }
        if (arr(p, `chart.curves.${k}.weeks`, c.weeks, 1)) (c.weeks as unknown[]).forEach((w, i) => num(p, `chart.curves.${k}.weeks[${i}]`, w, 0, 2));
        num(p, `chart.curves.${k}.tailPerWeek`, c.tailPerWeek, 0, 0.99);
      }
    } else p.push('chart.curves: missing');
    if (isObj(t.chart.curveChoice)) {
      for (const [k, v] of Object.entries(t.chart.curveChoice)) num(p, `chart.curveChoice.${k}`, v, 0);
    } else p.push('chart.curveChoice: missing');
    num(p, 'chart.endBelowUnits', t.chart.endBelowUnits, 0);
    num(p, 'chart.maxWeeksOnSale', t.chart.maxWeeksOnSale, 1);
  } else p.push('chart: missing');
  if (isObj(t.reviews) && arr(p, 'reviews.bands', t.reviews.bands)) {
    t.reviews.bands.forEach((b, i) => { str(p, `reviews.bands[${i}].id`, b.id); num(p, `reviews.bands[${i}].max`, b.max, 0, 10); });
    if (t.reviews.bands[t.reviews.bands.length - 1]?.max !== 10) p.push('reviews.bands: last band must reach 10');
    num(p, 'reviews.flagChance', t.reviews.flagChance, 0, 1);
  } else p.push('reviews: missing');
  if (isObj(t.mood)) for (const [k, v] of Object.entries(t.mood)) num(p, `mood.${k}`, v); else p.push('mood: missing');
  if (arr(p, 'magazines', t.magazines, 2)) t.magazines.forEach((m, i) => {
    const w = `magazines[${i}]`; str(p, `${w}.id`, m.id);
    num(p, `${w}.ratingMax`, m.ratingMax, 1, 10); num(p, `${w}.harshness`, m.harshness, 0, 5);
    num(p, `${w}.hypePerStar`, m.hypePerStar, 0); num(p, `${w}.reviewDelayWeeks`, m.reviewDelayWeeks, 0, 8);
    if (isObj(m.weights)) for (const [k, v] of Object.entries(m.weights)) num(p, `${w}.weights.${k}`, v, 0, 1); else p.push(`${w}.weights: missing`);
    if (isObj(m.styleBias)) for (const [k, v] of Object.entries(m.styleBias)) { style(p, `${w}.styleBias.${k}`, k); num(p, `${w}.styleBias.${k}`, v, -1, 1); } else p.push(`${w}.styleBias: missing`);
  });
  if (isObj(t.songReviews) && arr(p, 'songReviews.starThresholds', t.songReviews.starThresholds, 4)) t.songReviews.starThresholds.forEach((n, i) => num(p, `songReviews.starThresholds[${i}]`, n, 0, 10));
  if (arr(p, 'gossip', t.gossip, 25)) t.gossip.forEach((g, i) => { str(p, `gossip[${i}].id`, g.id); if (!['mood', 'ego', 'chemistry'].includes(g.kind)) p.push(`gossip[${i}].kind: unknown kind ${g.kind}`); num(p, `gossip[${i}].delta`, g.delta); num(p, `gossip[${i}].weight`, g.weight, 0); if (g.trait !== undefined) str(p, `gossip[${i}].trait`, g.trait); });
  const pers = t.band?.personality; const party = t.band?.partyAnimal;
  if (isObj(pers)) {
    num(p, 'band.personality.gossipTraitChance', pers.gossipTraitChance, 0, 1);
    num(p, 'band.personality.quoteHappyFrom', pers.quoteHappyFrom, 0, 100); num(p, 'band.personality.quoteFedUpBelow', pers.quoteFedUpBelow, 0, 100);
    if (pers.quoteFedUpBelow > pers.quoteHappyFrom) p.push('band.personality: quoteFedUpBelow is above quoteHappyFrom');
  } else p.push('band.personality: missing');
  if (isObj(party)) {
    num(p, 'band.partyAnimal.staminaPerWeek', party.staminaPerWeek, 0, 50);
    num(p, 'band.partyAnimal.gigBoostChance', party.gigBoostChance, 0, 1); num(p, 'band.partyAnimal.gigBoost', party.gigBoost, 0, 50);
  } else p.push('band.partyAnimal: missing');
  if (arr(p, 'gifts', t.gifts, 10)) t.gifts.forEach((g, i) => { str(p, `gifts[${i}].id`, g.id); num(p, `gifts[${i}].cost`, g.cost, 0); num(p, `gifts[${i}].moodGain`, g.moodGain, 0); num(p, `gifts[${i}].liveReliabilityPenalty`, g.liveReliabilityPenalty, 0); });
  if (isObj((x as Record<string, unknown>).decisions)) p.push(...validateDecisionTemplates((x as Record<string, unknown>).decisions));
  else p.push('decisions: missing');
  p.push(...validateEventsDeck((x as Record<string, unknown>).eventsDeck));
  p.push(...validateFeud((x as Record<string, unknown>).feud));
  p.push(...validateRival((x as Record<string, unknown>).rival));
  p.push(...validateFestivals((x as Record<string, unknown>).festivals));
  p.push(...validateTrouble((x as Record<string, unknown>).trouble));
  p.push(...validateRehab((x as Record<string, unknown>).rehab));
  p.push(...validateLessons((x as Record<string, unknown>).lessons));
  p.push(...validateTour((x as Record<string, unknown>).tour));
  p.push(...validateCrew((x as Record<string, unknown>).crew));
  p.push(...validateAdverts((x as Record<string, unknown>).adverts));
  p.push(...validateImage((x as Record<string, unknown>).image));
  p.push(...validateVideos((x as Record<string, unknown>).videos));
  return p;
}

/** Whether any of a level's objectives, at any depth, is about the tour's money. */
const needsTourProfit = (os: unknown): boolean =>
  Array.isArray(os) && os.some((o) => isObj(o) && (o.kind === 'TOUR_PROFIT' || needsTourProfit(o.objectives)));

/** tuning.json "tour" (g60): what a leg can be, what a bad show gives back, tiredness, bad backs and pulled shows. */
export function validateTour(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['tour: missing'];
  if (typeof x.on !== 'boolean') p.push('tour.on: expected true or false');
  if (typeof x.stopAnywhere !== 'boolean') p.push('tour.stopAnywhere: expected true or false');
  num(p, 'tour.minMembers', x.minMembers, 0, 5);
  num(p, 'tour.actions', x.actions, 0, 5); num(p, 'tour.aheadWeeks', x.aheadWeeks, 1, 10);
  num(p, 'tour.easyFrom', x.easyFrom, 0, 100); num(p, 'tour.poundsPerPoint', x.poundsPerPoint, 1);
  if (arr(p, 'tour.paces', x.paces, 1)) x.paces.forEach((n, i) => num(p, `tour.paces[${i}]`, n, 1, 2));
  if (arr(p, 'tour.rooms', x.rooms, 1)) x.rooms.forEach((r, i) => {
    const w = `tour.rooms[${i}]`;
    if (!isObj(r)) return void p.push(`${w}: not an object`);
    if (!['club', 'theatre', 'arena'].includes(r.id as string)) p.push(`${w}.id: expected club, theatre or arena`);
    num(p, `${w}.capacity`, r.capacity, 1); num(p, `${w}.demand`, r.demand, 0, 1); num(p, `${w}.fee`, r.fee, 0); num(p, `${w}.split`, r.split, 0, 1); num(p, `${w}.needs`, r.needs, 0, 100);
  });
  const part = (k: string, fields: Record<string, [number, number]>) => {
    const o = x[k];
    if (!isObj(o)) return void p.push(`tour.${k}: missing`);
    for (const [f, [lo, hi]] of Object.entries(fields)) num(p, `tour.${k}.${f}`, o[f], lo, hi);
  };
  part('refund', { from: [0, 10], all: [0, 10] });
  if (isObj(x.refund) && isNum(x.refund.from) && isNum(x.refund.all) && x.refund.all >= x.refund.from) p.push('tour.refund: all has to be below from');
  part('back', { below: [0, 100], chance: [0, 1] });
  part('pull', { fee: [0, 1e6], hype: [0, 100], stamina: [0, 100] });
  part('tiredFrom', { fine: [0, 100], tired: [0, 100] });
  return p;
}

/** tuning.json "crew" (g61): what each of the three costs a week and what they're worth. */
export function validateCrew(x: unknown): string[] {
  const p: string[] = [];
  if (!isObj(x)) return ['crew: missing'];
  if (typeof x.on !== 'boolean') p.push('crew.on: expected true or false');
  num(p, 'crew.actions', x.actions, 0, 5);
  for (const [job, field, hi] of [['manager', 'lessTired', 1], ['sound', 'skill', 100], ['roadie', 'travelOff', 1]] as const) {
    const o = x[job];
    if (!isObj(o)) { p.push(`crew.${job}: missing`); continue; }
    num(p, `crew.${job}.wage`, o.wage, 0);
    num(p, `crew.${job}.${field}`, o[field], 0, hi);
  }
  return p;
}

/** tuning.json "adverts" (g65): what an advert costs, how long it runs and what each place brings in. */
export function validateAdverts(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['adverts: missing'];
  if (typeof x.on !== 'boolean') p.push('adverts.on: expected true or false');
  num(p, 'adverts.actions', x.actions, 0, 5); num(p, 'adverts.weeks', x.weeks, 1, 10);
  if (arr(p, 'adverts.places', x.places, 1)) x.places.forEach((a, i) => {
    const w = `adverts.places[${i}]`;
    if (!isObj(a)) return void p.push(`${w}: not an object`);
    str(p, `${w}.id`, a.id); num(p, `${w}.price`, a.price, 0); num(p, `${w}.chance`, a.chance, 0, 1);
    if (!Array.isArray(a.replies) || a.replies.length !== 2) p.push(`${w}.replies: expected the fewest and the most`);
    else if (!a.replies.every(Number.isInteger) || a.replies[0] < 1 || a.replies[0] > a.replies[1]) p.push(`${w}.replies: expected whole numbers from 1 up, the fewest first`);
    if (!Array.isArray(a.skill) || a.skill.length !== 2) return void p.push(`${w}.skill: expected the lowest and the highest`);
    a.skill.forEach((n, k) => num(p, `${w}.skill[${k}]`, n, 0, 100));
    if (a.skill[0] > a.skill[1]) p.push(`${w}.skill: the lowest is above the highest`);
  });
  return p;
}

/** g66: a level's words for the looks: a name, a line and three result lines each, and the stylist's lines. */
export function validateImageText(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x) || !isObj(x.looks)) return ['image text: looks missing'];
  for (const [id, v] of Object.entries(x.looks)) {
    if (!isObj(v)) p.push(`image.looks.${id}: not an object`);
    else for (const k of ['name', 'line', 'good', 'bad', 'glorious']) str(p, `image.looks.${id}.${k}`, v[k]);
  }
  strList(p, 'image.stylist', x.stylist, 1);
  return p;
}

/** tuning.json "image" (g66): the hype limit, what a new look costs and brings, and which looks suit which sound. */
export function validateImage(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['image: missing'];
  if (typeof x.on !== 'boolean') p.push('image.on: expected true or false');
  for (const k of ['start', 'headroom', 'noLimitFrom', 'fade'] as const) num(p, `image.${k}`, x[k], 0, 100);
  num(p, 'image.actions', x.actions, 0, 5);
  const range = (w: string, r: unknown) => {
    if (!Array.isArray(r) || r.length !== 2) return void p.push(`${w}: expected the lowest and the highest`);
    r.forEach((n, k) => num(p, `${w}[${k}]`, n, 0, 100));
    if (r[0] > r[1]) p.push(`${w}: the lowest is above the highest`);
  };
  if (!isObj(x.words)) p.push('image.words: missing');
  else { num(p, 'image.words.middling', x.words.middling, 0, 100); num(p, 'image.words.high', x.words.high, 0, 100); }
  if (!isObj(x.stylist)) p.push('image.stylist: missing');
  else { num(p, 'image.stylist.price', x.stylist.price, 0); range('image.stylist.image', x.stylist.image); }
  if (!isObj(x.diy)) p.push('image.diy: missing');
  else {
    num(p, 'image.diy.price', x.diy.price, 0); range('image.diy.suits', x.diy.suits); range('image.diy.other', x.diy.other);
    num(p, 'image.diy.gloriousChance', x.diy.gloriousChance, 0, 1); num(p, 'image.diy.gloriousBonus', x.diy.gloriousBonus, 0, 100);
  }
  if (arr(p, 'image.looks', x.looks, 1)) x.looks.forEach((l, i) => {
    if (!isObj(l)) return void p.push(`image.looks[${i}]: not an object`);
    str(p, `image.looks[${i}].id`, l.id);
    strList(p, `image.looks[${i}].suits`, l.suits, 1);
  });
  return p;
}

/** g67: a level's words for its videos: who makes them and what happens (three result lines each), the presenter, and the other acts' videos. */
export function validateVideoText(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x) || !isObj(x.budgets) || !isObj(x.ideas) || !isObj(x.firstNight)) return ['video text: budgets, ideas or firstNight missing'];
  const results = (w: string, r: unknown) => { strList(p, w, r, 3); if (Array.isArray(r) && r.length !== 3) p.push(`${w}: expected three lines, worst first`); };
  for (const [id, v] of Object.entries(x.budgets)) {
    if (!isObj(v)) { p.push(`videos.budgets.${id}: not an object`); continue; }
    for (const k of ['name', 'hint']) str(p, `videos.budgets.${id}.${k}`, v[k]);
    results(`videos.budgets.${id}.results`, v.results);
  }
  for (const id of ['play', 'story', 'odd']) {
    const v = x.ideas[id];
    if (!isObj(v)) { p.push(`videos.ideas.${id}: missing`); continue; }
    for (const k of ['name', 'hint', 'doing']) str(p, `videos.ideas.${id}.${k}`, v[k]);
    results(`videos.ideas.${id}.results`, v.results);
    strList(p, `videos.ideas.${id}.links`, v.links, 1);
  }
  str(p, 'videos.presenter', x.presenter);
  for (const k of ['big', 'in', 'out']) str(p, `videos.firstNight.${k}`, x.firstNight[k]);
  strList(p, 'videos.others', x.others, 1);
  strList(p, 'videos.rival', x.rival, 1);
  return p;
}

/** tuning.json "videos" (g67): what a video costs and how good it can be, how long it lasts, HmmTv's chart and what it does for the single. */
export function validateVideos(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['videos: missing'];
  if (typeof x.on !== 'boolean') p.push('videos.on: expected true or false');
  num(p, 'videos.actions', x.actions, 0, 5);
  const range = (w: string, r: unknown) => {
    if (!Array.isArray(r) || r.length !== 2) return void p.push(`${w}: expected the lowest and the highest`);
    r.forEach((n, k) => num(p, `${w}[${k}]`, n, 0, 100));
    if (r[0] > r[1]) p.push(`${w}: the lowest is above the highest`);
  };
  if (arr(p, 'videos.budgets', x.budgets, 1)) x.budgets.forEach((b, i) => {
    if (!isObj(b)) return void p.push(`videos.budgets[${i}]: not an object`);
    str(p, `videos.budgets[${i}].id`, b.id); num(p, `videos.budgets[${i}].price`, b.price, 0); range(`videos.budgets[${i}].quality`, b.quality);
  });
  for (const k of ['storyStar', 'oddSwing', 'firstNightHype'] as const) num(p, `videos.${k}`, x[k], 0, 100);
  num(p, 'videos.bigNight', x.bigNight, 1, 40);
  if (!isObj(x.shares)) p.push('videos.shares: missing');
  else for (const k of ['quality', 'image', 'hook']) num(p, `videos.shares.${k}`, x.shares[k], 0.01);
  if (arr(p, 'videos.fade', x.fade, 1)) x.fade.forEach((n, i, all) => {
    num(p, `videos.fade[${i}]`, n, 0, 1);
    if (i > 0 && isNum(n) && isNum(all[i - 1]) && n > (all[i - 1] as number)) p.push(`videos.fade[${i}]: a video never gets fresher`);
  });
  if (!isObj(x.boost)) p.push('videos.boost: missing');
  else for (const k of ['numberOne', 'offChart']) num(p, `videos.boost.${k}`, x.boost[k], 0);
  if (!isObj(x.chart)) return [...p, 'videos.chart: missing'];
  const c = x.chart;
  num(p, 'videos.chart.size', c.size, 1, 40); num(p, 'videos.chart.newPerWeek', c.newPerWeek, 1, 10);
  num(p, 'videos.chart.rivalEvery', c.rivalEvery, 1, 52); num(p, 'videos.chart.wobble', c.wobble, 0, 100);
  range('videos.chart.others', c.others); range('videos.chart.rival', c.rival);
  if (isNum(c.newPerWeek) && Array.isArray(x.fade) && isNum(c.size) && c.newPerWeek * x.fade.length < c.size) p.push('videos.chart: not enough videos on air to fill the chart');
  return p;
}

/** tuning.json "lessons" (g59): what a booking costs, what shows bring back and the teachers. */
export function validateLessons(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['lessons: missing'];
  if (typeof x.on !== 'boolean') p.push('lessons.on: expected true or false');
  num(p, 'lessons.actions', x.actions, 0, 5); num(p, 'lessons.stamina', x.stamina, 0, 100);
  num(p, 'lessons.showShare', x.showShare, 0, 1); num(p, 'lessons.snapWithin', x.snapWithin, 0, 10);
  if (arr(p, 'lessons.teachers', x.teachers, 1)) x.teachers.forEach((t, i) => {
    const w = `lessons.teachers[${i}]`;
    if (!isObj(t)) return void p.push(`${w}: not an object`);
    str(p, `${w}.id`, t.id); num(p, `${w}.price`, t.price, 0); num(p, `${w}.share`, t.share, 0, 1); num(p, `${w}.mood`, t.mood, -100, 0);
  });
  return p;
}

/** tuning.json "rehab" (g54): the beds, the fee, how long a stay is and how the risk climbs back afterwards. */
export function validateRehab(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['rehab: missing'];
  if (typeof x.on !== 'boolean') p.push('rehab.on: expected true or false');
  num(p, 'rehab.beds', x.beds, 1, 5); num(p, 'rehab.fee', x.fee, 0); num(p, 'rehab.actions', x.actions, 0, 5);
  num(p, 'rehab.weeks', x.weeks, 1, 10); num(p, 'rehab.extraWeeks', x.extraWeeks, 0, 10);
  num(p, 'rehab.returnMood', x.returnMood, -100, 100);
  num(p, 'rehab.freshFactor', x.freshFactor, 0, 1); num(p, 'rehab.freshWeeks', x.freshWeeks, 1, 52);
  return p;
}

/** tuning.json "trouble" (g53): each member's scandal chance, the marker's lines, the tasks and the three answers. */
export function validateTrouble(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['trouble: missing'];
  if (typeof x.on !== 'boolean') p.push('trouble.on: expected true or false');
  num(p, 'trouble.fromWeek', x.fromWeek, 1, 104);
  for (const k of ['baseChance', 'perEgoPoint', 'maxChance', 'halfFactor', 'restlessFrom', 'troubleFrom']) num(p, `trouble.${k}`, x[k], 0, 1);
  num(p, 'trouble.egoFrom', x.egoFrom, 0, 100);
  num(p, 'trouble.maxPerWeek', x.maxPerWeek, 1, 5); num(p, 'trouble.taskActions', x.taskActions, 0, 5);
  num(p, 'trouble.cleanWeekPoints', x.cleanWeekPoints, 0, 1000);
  if (isObj(x.traits)) for (const [k, v] of Object.entries(x.traits)) num(p, `trouble.traits.${k}`, v, 0, 1);
  else p.push('trouble.traits: missing');
  if ((x.restlessFrom as number) > (x.troubleFrom as number)) p.push('trouble: restlessFrom is above troubleFrom');
  if (arr(p, 'trouble.tasks', x.tasks, 1)) x.tasks.forEach((t, i) => {
    if (!isObj(t)) return void p.push(`trouble.tasks[${i}]: not an object`);
    str(p, `trouble.tasks[${i}].id`, t.id); num(p, `trouble.tasks[${i}].cost`, t.cost, 0);
    num(p, `trouble.tasks[${i}].hype`, t.hype, -100, 100); num(p, `trouble.tasks[${i}].mood`, t.mood, -100, 100);
  });
  const c = x.choices;
  if (!isObj(c) || !isObj(c.sayNothing) || !isObj(c.apologise) || !isObj(c.bury)) return [...p, 'trouble.choices: missing'];
  // no answer to a scandal may raise hype
  num(p, 'trouble.choices.sayNothing.hype', c.sayNothing.hype, -100, 0);
  num(p, 'trouble.choices.apologise.hype', c.apologise.hype, -100, 0); num(p, 'trouble.choices.apologise.mood', c.apologise.mood, -100, 100);
  num(p, 'trouble.choices.bury.cash', c.bury.cash, -1000000, 0); num(p, 'trouble.choices.bury.leakChance', c.bury.leakChance, 0, 1);
  num(p, 'trouble.choices.bury.leakHype', c.bury.leakHype, -100, 0);
  if (!Array.isArray(x.scandals)) p.push('trouble.scandals: expected a list');
  return p;
}

/** tuning.json "festivals" (g36): the slots (fee, crowd, hype), the festival venue, luck, reach, fill-ins and the words for a chance. */
export function validateFestivals(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['festivals: missing'];
  num(p, 'festivals.actionCost', x.actionCost, 0, 5); num(p, 'festivals.luck', x.luck, 0, 50); num(p, 'festivals.reach', x.reach, 0, 100);
  if (arr(p, 'festivals.slots', x.slots, 3)) {
    if (x.slots.length !== 3 || x.slots.some((s, i) => !isObj(s) || s.id !== SLOT_NAMES[i])) p.push('festivals.slots: expected opening, afternoon and headliner, in that order');
    x.slots.forEach((s, i) => { if (isObj(s)) { num(p, `festivals.slots[${i}].fee`, s.fee, 0); num(p, `festivals.slots[${i}].crowd`, s.crowd, 0.01, 1); num(p, `festivals.slots[${i}].hype`, s.hype, 0, 10); } });
  }
  if (isObj(x.venue)) { num(p, 'festivals.venue.capacity', x.venue.capacity, 1); num(p, 'festivals.venue.demand', x.venue.demand, 0.01, 1); num(p, 'festivals.venue.ticketSplit', x.venue.ticketSplit, 0, 1); num(p, 'festivals.venue.openness', x.venue.openness, 0, 1); }
  else p.push('festivals.venue: missing');
  if (isObj(x.fillIn)) { num(p, 'festivals.fillIn.chance', x.fillIn.chance, 0, 1); num(p, 'festivals.fillIn.leadWeeks', x.fillIn.leadWeeks, 1, 10); if (!SLOT_NAMES.includes(x.fillIn.slot as string)) p.push('festivals.fillIn.slot: unknown slot'); }
  else p.push('festivals.fillIn: missing');
  if (arr(p, 'festivals.chances', x.chances, 2)) x.chances.forEach((c, i) => { if (isObj(c)) { str(p, `festivals.chances[${i}].id`, c.id); num(p, `festivals.chances[${i}].from`, c.from, 0, 1); } });
  return p;
}

/** tuning.json "rival" (g35): when stunts come, the four rivalry states, the head-to-head rewards and the act's own boost. */
export function validateRival(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['rival: missing'];
  num(p, 'rival.from', x.from, 1, 100); num(p, 'rival.everyWeeks', x.everyWeeks, 1, 52);
  num(p, 'rival.chance', x.chance, 0, 1); num(p, 'rival.chancePerState', x.chancePerState, 0, 1);
  num(p, 'rival.maxRivalry', x.maxRivalry, 1, 100); num(p, 'rival.swingPerState', x.swingPerState, 0, 5);
  num(p, 'rival.clashRivalry', x.clashRivalry, 0, 10); num(p, 'rival.leaverRivalry', x.leaverRivalry, 0, 100);
  if (arr(p, 'rival.states', x.states, 4)) x.states.forEach((st, i) => {
    if (!isObj(st)) return void p.push(`rival.states[${i}]: not an object`);
    str(p, `rival.states[${i}].id`, st.id); num(p, `rival.states[${i}].from`, st.from, 0, 100);
  });
  for (const k of ['stunt', 'win', 'lose', 'lossRun', 'act']) if (!isObj(x[k])) p.push(`rival.${k}: missing`);
  if (isObj(x.stunt)) for (const k of ['buzz', 'bigBuzz', 'dent']) num(p, `rival.stunt.${k}`, x.stunt[k], -100, 100);
  if (isObj(x.win)) { num(p, 'rival.win.hype', x.win.hype, 0, 100); num(p, 'rival.win.mood', x.win.mood, 0, 100); }
  if (isObj(x.lose)) num(p, 'rival.lose.hype', x.lose.hype, 0, 100);
  if (isObj(x.lossRun)) { num(p, 'rival.lossRun.weeks', x.lossRun.weeks, 1, 52); num(p, 'rival.lossRun.mood', x.lossRun.mood, 0, 100); }
  if (isObj(x.act)) { num(p, 'rival.act.popularityBonus', x.act.popularityBonus, 0, 100); num(p, 'rival.act.bonusWeeks', x.act.bonusWeeks, 1, 100); num(p, 'rival.act.clashChance', x.act.clashChance, 0, 1); }
  return p;
}

/** tuning.json "feud" (g34): the meter's states, what moves it, storming off and peace talks. */
export function validateFeud(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['feud: missing'];
  num(p, 'feud.start', x.start, 0, 100); num(p, 'feud.leaveAt', x.leaveAt, 1, 100);
  if (arr(p, 'feud.states', x.states, 4)) x.states.forEach((st, i) => {
    if (!isObj(st)) return void p.push(`feud.states[${i}]: not an object`);
    str(p, `feud.states[${i}].id`, st.id); num(p, `feud.states[${i}].from`, st.from, 0, 100);
    num(p, `feud.states[${i}].chemistryPenalty`, st.chemistryPenalty, 0, 1); num(p, `feud.states[${i}].gigWobble`, st.gigWobble, 0, 50);
  });
  for (const k of ['push', 'pull', 'stormOff', 'peaceTalks']) if (!isObj(x[k])) p.push(`feud.${k}: missing`);
  if (isObj(x.stormOff)) { num(p, 'feud.stormOff.chance', x.stormOff.chance, 0, 1); num(p, 'feud.stormOff.minWeeks', x.stormOff.minWeeks, 1, 10); num(p, 'feud.stormOff.maxWeeks', x.stormOff.maxWeeks, 1, 10); }
  if (isObj(x.peaceTalks)) for (const k of ['successBase', 'successPerPoint', 'successMin']) num(p, `feud.peaceTalks.${k}`, x.peaceTalks[k], 0, 1);
  return p;
}

// ---- Decisions (g22) ----

const EFFECT_KINDS = ['cash', 'hype', 'mood', 'moodAll', 'chemistry', 'flag', 'chance', 'rivalry'];

/** A template number: a number, or the name of a parameter the game fills in. */
function amount(p: Problems, where: string, x: unknown) {
  if (!isNum(x) && !isStr(x)) p.push(`${where}: expected a number or a parameter name`);
}

function effect(p: Problems, where: string, e: unknown) {
  if (!isObj(e)) return void p.push(`${where}: not an object`);
  if (!EFFECT_KINDS.includes(e.kind as string)) return void p.push(`${where}.kind: unknown effect ${String(e.kind)}`);
  if (e.kind === 'flag') return void str(p, `${where}.flag`, e.flag);
  if (e.kind === 'chance') {
    if (isNum(e.chance)) num(p, `${where}.chance`, e.chance, 0, 1); else amount(p, `${where}.chance`, e.chance);
    for (const k of ['then', 'otherwise']) if (arr(p, `${where}.${k}`, e[k], 0)) (e[k] as unknown[]).forEach((x, i) => effect(p, `${where}.${k}[${i}]`, x));
    return;
  }
  amount(p, `${where}.amount`, e.amount);
  if (e.kind === 'moodAll' && e.byTrait !== undefined) {
    if (!isObj(e.byTrait)) p.push(`${where}.byTrait: expected an object`);
    else for (const [k, v] of Object.entries(e.byTrait)) amount(p, `${where}.byTrait.${k}`, v);
  }
}

/** tuning.json "decisions" (or a level's override of it): kind -> { answerWeeks, default, choices: [{ id, effects }] }. */
export function validateDecisionTemplates(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['decisions: expected an object'];
  for (const [kind, t] of Object.entries(x)) {
    const w = `decisions.${kind}`;
    if (!isObj(t)) { p.push(`${w}: not an object`); continue; }
    num(p, `${w}.answerWeeks`, t.answerWeeks, 0, 52);
    if (!arr(p, `${w}.choices`, t.choices, 2)) continue;
    if (t.choices.length > 3) p.push(`${w}.choices: two or three, not ${t.choices.length}`);
    const ids = t.choices.map((c, i) => {
      if (!isObj(c)) { p.push(`${w}.choices[${i}]: not an object`); return ''; }
      str(p, `${w}.choices[${i}].id`, c.id);
      if (arr(p, `${w}.choices[${i}].effects`, c.effects, 0)) c.effects.forEach((e, j) => effect(p, `${w}.choices[${i}].effects[${j}]`, e));
      return c.id as string;
    });
    if (!ids.includes(t.default as string)) p.push(`${w}.default: not one of the choices`);
  }
  return p;
}

// ---- Backstage events deck (g32) ----

const CONDITION_KINDS = ['trait', 'moodBelow', 'moodAbove', 'hypeBelow', 'hypeAbove', 'cashBelow', 'cashAbove', 'weeks', 'flagSet', 'flagNotSet', 'gigPlayed'];

function eventList(p: Problems, where: string, list: unknown) {
  if (!Array.isArray(list)) return void p.push(`${where}: expected a list`);
  const seen = new Set<string>();
  list.forEach((e, i) => {
    const w = `${where}[${i}]`;
    if (!isObj(e)) return void p.push(`${w}: not an object`);
    str(p, `${w}.id`, e.id);
    if (seen.has(e.id as string)) p.push(`${w}.id: "${String(e.id)}" is used twice`);
    seen.add(e.id as string);
    num(p, `${w}.weight`, e.weight, 0);
    if (arr(p, `${w}.when`, e.when, 0)) (e.when as unknown[]).forEach((c, j) => {
      if (!isObj(c) || !CONDITION_KINDS.includes(c.kind as string)) return void p.push(`${w}.when[${j}]: unknown condition`);
      if (c.kind === 'trait') str(p, `${w}.when[${j}].trait`, c.trait);
      else if (c.kind === 'flagSet' || c.kind === 'flagNotSet') str(p, `${w}.when[${j}].flag`, c.flag);
      else if (c.kind === 'weeks') { for (const k of ['from', 'to']) if (c[k] !== undefined) num(p, `${w}.when[${j}].${k}`, c[k], 0); }
      else if (c.kind !== 'gigPlayed') num(p, `${w}.when[${j}].value`, c.value);
    });
    p.push(...validateDecisionTemplates({ [String(e.id)]: { answerWeeks: e.answerWeeks, default: e.default, choices: e.choices } }).map((m) => `${w}: ${m}`));
  });
}

/** tuning.json "eventsDeck": the weekly chance, the cooldown, the shared events and a level's extras. */
export function validateEventsDeck(x: unknown): Problems {
  const p: Problems = [];
  if (!isObj(x)) return ['eventsDeck: missing'];
  num(p, 'eventsDeck.weeklyChance', x.weeklyChance, 0, 1);
  num(p, 'eventsDeck.cooldownWeeks', x.cooldownWeeks, 0, 100);
  eventList(p, 'eventsDeck.events', x.events);
  eventList(p, 'eventsDeck.extra', x.extra);
  return p;
}

/**
 * The words for each decision kind: { tag, headline, story, choices: { <id>: { title, hint } } }. Given the templates
 * too, it also checks every kind and choice has its words.
 */
export function validateDecisionText(kinds: unknown, templates?: unknown): Problems {
  const p: Problems = [];
  if (!isObj(kinds)) return ['decisions.kinds: expected an object'];
  for (const [kind, k] of Object.entries(kinds)) {
    const w = `decisions.kinds.${kind}`;
    if (!isObj(k)) { p.push(`${w}: not an object`); continue; }
    for (const f of ['tag', 'headline', 'story']) str(p, `${w}.${f}`, k[f]);
    if (!isObj(k.choices)) { p.push(`${w}.choices: missing`); continue; }
    for (const [id, c] of Object.entries(k.choices)) {
      if (!isObj(c)) p.push(`${w}.choices.${id}: not an object`);
      else { str(p, `${w}.choices.${id}.title`, c.title); str(p, `${w}.choices.${id}.hint`, c.hint); }
    }
  }
  if (isObj(templates)) {
    for (const [kind, t] of Object.entries(templates)) {
      const k = kinds[kind];
      if (!isObj(k)) { p.push(`decisions.kinds.${kind}: no words for this decision`); continue; }
      const words = isObj(k.choices) ? k.choices : {};
      if (isObj(t) && Array.isArray(t.choices)) for (const c of t.choices) {
        if (isObj(c) && !isObj(words[c.id as string])) p.push(`decisions.kinds.${kind}.choices.${String(c.id)}: no words for this choice`);
      }
    }
  }
  return p;
}
