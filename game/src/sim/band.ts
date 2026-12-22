// band.ts -- the band: who can be hired, what the player can do with members, and how a member
// becomes a music-system Member. SPEC-gameplay.md section 4.1, for one band.
//
// Pure functions only. Every number comes in as BandRules (built from content/tuning.json), and every
// random draw comes from state/rng.ts, so the same state and the same actions always give the same band.
// Actions never change their input. An action that can't happen returns the state unchanged with an
// `error` that is a key under en.band.refusal.

import type { Band as MusicBand, Member as MusicMember, ContextKind } from '@music/gen/types.mts';
import { TRAITS } from '@music/gen/traits.mts';
import type { BandMember, BandRole, GameState, GenreStyle } from '../state/types';
import { gameStream, intIn, streamFor, type Rng } from '../state/rng';
import { STYLES } from '../content/schema';
import tuningJson from '../content/tuning.json';
import enJson from '../content/en.json';
import { markBusy } from './trouble';
import { lessonOf } from './lessons';
import { isOnTour } from './tour';

// ---- The numbers ----

export interface BandTuning {
  minMembers: number;
  maxMembers: number;
  hire: {
    poolSize: number; refreshWeeks: number;
    skillMin: number; skillMax: number; starMin: number; starMax: number;
    egoMin: number; egoMax: number; staminaMin: number; staminaMax: number;
    ownStyleChance: number;
    /** weights for having 0, 1, 2... traits */
    traitCountWeights: number[];
    traitConflicts: string[][];
  };
  /** traits that only the game uses; the music traits come from the music system's own registry */
  gameTraits: string[];
  actionCost: { hire: number; fire: number; rest: number; train: number; gift: number };
  severanceWeeks: number;
  training: { cost: number; skillMin: number; skillMax: number; moodDrop: number; staminaDrop: number };
  rest: { staminaGain: number };
  gift: { wrongGiftMultiplier: number; likedFromGain: number };
  form: { maxOffset: number; neutralMood: number };
  weekly: {
    wagesPaidBonus: number; goodReviewScore: number; badReviewScore: number; egoReviewSensitivity: number;
    staminaRecoverPerWeek: number; staminaPerSession: number; overworkStaminaBelow: number; overworkPenalty: number;
    missedRehearsalChance: number; chemistryClashPenalty: number;
  };
  /** g17: how much a member's personality shows (quotes by mood, trait gossip) */
  personality: { gossipTraitChance: number; quoteHappyFrom: number; quoteFedUpBelow: number };
  /** g17: a party animal tires faster, and now and then is buzzing for a gig */
  partyAnimal: { staminaPerWeek: number; gigBoostChance: number; gigBoost: number };
  /** g27: text keys of the lines a sulking locked member is given (from a level's text file). Missing: the shared line. */
  lockedSulkLines?: string[];
  /** g58: on levels with rust: from what share of their best a member counts as halfway back (0-1) */
  rust?: RustTuning;
}

export interface RustTuning { halfwayFrom: number }

export interface MoodTuning {
  min: number; max: number; startMood: number; lowMood: number;
  unpaidWagePenalty: number; goodReviewBonus: number; badReviewPenalty: number; chartClimbBonus: number;
  restWeekGain: number; weeklyDrift: number; walkoutChanceBelowLow: number;
  /** g27: a locked member below lowMood sulks instead of leaving: this much mood and this much chemistry (missing = nothing) */
  sulkMoodPenalty?: number; sulkChemistryPenalty?: number;
  egoClashThreshold: number; egoClashMoodPenalty: number; gossipChancePerWeek: number;
}

export interface WageTuning {
  bySkill: { upToSkill: number; weekly: number }[];
  egoSurchargePerPoint: number;
  hireFee: number;
}

export interface GiftTuning { id: string; cost: number; moodGain: number; liveReliabilityPenalty: number; favouriteBonus: number }
/** A gossip story. One with a trait is only told about a member who has that trait. */
export interface GossipTuning { id: string; kind: 'mood' | 'ego' | 'chemistry'; delta: number; weight: number; trait?: string }
/** A line of member writing, tagged with the trait, role or 'any' it fits. Only the id is stored on the member. */
export interface TaggedLine { id: string; tag: string }
export interface PersonalityLines { bios: TaggedLine[]; quirks: TaggedLine[]; quotes: TaggedLine[] }
export interface MusicianNames { pattern: string; first: string[]; nick: string[] }

export interface BandRules {
  band: BandTuning;
  mood: MoodTuning;
  wages: WageTuning;
  gifts: GiftTuning[];
  gossip: GossipTuning[];
  names: MusicianNames;
  /** g17: the bios, quirks and quotes new members are given. Without it, members get none. */
  personality?: PersonalityLines;
}

/** Builds the rules from the content files. Tests build their own, usually from these with a few changes. */
export function bandRulesFrom(
  tuning: { band: unknown; mood: unknown; wages: unknown; gifts: unknown; gossip: unknown },
  names: MusicianNames,
  personality?: PersonalityLines,
): BandRules {
  return {
    band: tuning.band as BandTuning,
    mood: tuning.mood as MoodTuning,
    wages: tuning.wages as WageTuning,
    gifts: tuning.gifts as GiftTuning[],
    gossip: tuning.gossip as GossipTuning[],
    names,
    ...(personality ? { personality } : {}),
  };
}

export const BAND_RULES: BandRules = bandRulesFrom(tuningJson, enJson.names.musician, enJson.members);

export const ROLES: readonly BandRole[] = ['vocals', 'guitar', 'bass', 'drums', 'keys'];

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

// ---- Wages ----

/** Weekly wage: the skill band's wage, plus a surcharge for every point of ego. Whole dollars. */
export function wageFor(skill: number, ego: number, wages: WageTuning): number {
  const band = wages.bySkill.find((b) => skill <= b.upToSkill) ?? wages.bySkill[wages.bySkill.length - 1];
  return Math.round(band.weekly + ego * wages.egoSurchargePerPoint);
}

// ---- Traits ----

/** The spec's names for the music traits, mapped onto the ids the music system uses. */
const TRAIT_ALIASES: Record<string, string> = { better_live: 'betterLive', better_recording_artist: 'betterStudio' };

/** Only the traits the music system knows. Game-only traits (party_animal and so on) stay in the game. */
export function musicTraits(ids: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of ids) {
    const id = TRAIT_ALIASES[raw] ?? raw;
    if (TRAITS[id] && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Every trait id a member can have: the music system's, then the game-only ones. */
export const allTraitIds = (rules: BandRules): string[] => [...Object.keys(TRAITS), ...rules.band.gameTraits];

// ---- Mood into music ----

/** Mood as a skill offset for the music system: from -maxOffset (mood 0) to +maxOffset (mood 100). */
export function formOffset(mood: number, form: BandTuning['form']): number {
  const span = form.neutralMood > 0 ? form.neutralMood : 1;
  return Math.round(clamp(((mood - form.neutralMood) / span) * form.maxOffset, -form.maxOffset, form.maxOffset));
}

/**
 * A band member as the music system sees them: skill moved by mood (and at a gig by a hangover, or by
 * a party animal's buzz), music traits only, and sitting out if they are on a rest week.
 */
export function toMusicMember(m: BandMember, ctx: ContextKind, form: BandTuning['form']): MusicMember {
  const hangover = ctx === 'live' ? m.nextGigPenalty ?? 0 : 0;
  const buzz = ctx === 'live' ? m.nextGigBoost ?? 0 : 0;
  return {
    id: m.id,
    role: m.role,
    skill: clamp(m.skill + formOffset(m.mood, form) - hangover + buzz, 0, 100),
    traits: musicTraits(m.traits),
    active: !m.resting,
  };
}

export function toMusicBand(s: GameState, ctx: ContextKind, rules: BandRules): MusicBand {
  return {
    style: s.band.style,
    chemistry: s.band.chemistry,
    members: s.band.members.map((m) => toMusicMember(m, ctx, rules.band.form)),
  };
}

// ---- Personality (g17) ----

/** Which version of their quote a member says at this mood. */
export function quoteMood(mood: number, p: BandTuning['personality']): 'happy' | 'neutral' | 'fedUp' {
  return mood >= p.quoteHappyFrom ? 'happy' : mood < p.quoteFedUpBelow ? 'fedUp' : 'neutral';
}

/** One line that fits: tagged with one of their traits if any is, otherwise one tagged with their role or 'any'. */
function pickTagged(r: Rng, lines: readonly TaggedLine[], traits: readonly string[], role: string): string | undefined {
  const fit = lines.filter((l) => traits.includes(l.tag));
  const pool = fit.length > 0 ? fit : lines.filter((l) => l.tag === role || l.tag === 'any');
  return pool.length > 0 ? pool[intIn(r, 0, pool.length - 1)].id : undefined;
}

/** A bio, quirk and quote for a member, drawn from `r` in that order. A key with nothing to pick is left out. */
export function pickPersonality(r: Rng, traits: readonly string[], role: string, lines: PersonalityLines): Pick<BandMember, 'bio' | 'quirk' | 'quote'> {
  const out: Pick<BandMember, 'bio' | 'quirk' | 'quote'> = {};
  const bio = pickTagged(r, lines.bios, traits, role);
  const quirk = pickTagged(r, lines.quirks, traits, role);
  const quote = pickTagged(r, lines.quotes, traits, role);
  if (bio) out.bio = bio;
  if (quirk) out.quirk = quirk;
  if (quote) out.quote = quote;
  return out;
}

// ---- Rust (g58) ----

export type RustStage = 'veryRusty' | 'halfway' | 'best';

/** How far a member is from their best, or null for one who has never been better. */
export function rustStage(m: Pick<BandMember, 'skill' | 'peakSkill'>, rust: RustTuning): RustStage | null {
  if (m.peakSkill === undefined) return null;
  return m.skill >= m.peakSkill ? 'best' : m.skill >= m.peakSkill * rust.halfwayFrom ? 'halfway' : 'veryRusty';
}

// ---- Chemistry ----

/** How many pairs of members are both above the ego threshold. */
export function clashPairs(members: readonly BandMember[], threshold: number): number {
  const n = members.filter((m) => m.ego > threshold).length;
  return (n * (n - 1)) / 2;
}

/** Average mood (0-1) minus a penalty for every ego clash, plus any nudge, kept between 0 and 1. */
export function chemistryOf(members: readonly BandMember[], rules: BandRules, nudge = 0): number {
  if (members.length === 0) return 0;
  const avg = members.reduce((sum, m) => sum + m.mood, 0) / members.length / 100;
  const raw = avg - clashPairs(members, rules.mood.egoClashThreshold) * rules.band.weekly.chemistryClashPenalty + nudge;
  return Math.round(clamp(raw, 0, 1) * 1000) / 1000;
}

const withMembers = (s: GameState, members: BandMember[], rules: BandRules): GameState =>
  ({ ...s, band: { ...s.band, members, chemistry: chemistryOf(members, rules) } });

// ---- Hire pool ----

function shuffled<T>(list: readonly T[], r: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = intIn(r, 0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function pickWeighted(r: Rng, weights: readonly number[]): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = r() * total;
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i];
    if (roll < 0) return i;
  }
  return weights.length - 1;
}

interface CandidateOptions {
  role: BandRole;
  /** the style the candidate leans towards when they take the band's own style */
  bandStyle: GenreStyle;
  /** set to force the style (the starting roster always plays the band's style) */
  forceStyle?: boolean;
  skillRange?: [number, number];
  taken: Set<string>;
  /** g17: their own stream for a bio, quirk and quote, kept apart so every other roll stays as it was */
  personality?: Rng;
}

/** One person looking for work. Always draws from `r` in the same order, so the same stream gives the same person. */
export function makeCandidate(r: Rng, id: string, rules: BandRules, o: CandidateOptions): BandMember {
  const h = rules.band.hire;
  const n = rules.names;

  let name = '';
  for (let tries = 0; tries < 12; tries++) {
    name = n.pattern
      .replace('{first}', n.first[intIn(r, 0, n.first.length - 1)])
      .replace('{nick}', n.nick[intIn(r, 0, n.nick.length - 1)]);
    if (!o.taken.has(name)) break;
  }
  o.taken.add(name);

  const [skillLo, skillHi] = o.skillRange ?? [h.skillMin, h.skillMax];
  const skill = intIn(r, skillLo, skillHi);
  const starQuality = intIn(r, h.starMin, h.starMax);
  const ego = intIn(r, h.egoMin, h.egoMax);
  const stamina = intIn(r, h.staminaMin, h.staminaMax);

  const ownStyle = r() < h.ownStyleChance;
  const otherStyles = STYLES.filter((x) => x !== o.bandStyle);
  const otherStyle = otherStyles[intIn(r, 0, otherStyles.length - 1)];
  const primaryStyle = o.forceStyle || ownStyle ? o.bandStyle : otherStyle;

  const traits: string[] = [];
  const traitCount = pickWeighted(r, h.traitCountWeights);
  const everyTrait = allTraitIds(rules);
  for (let k = 0; k < traitCount; k++) {
    const open = everyTrait.filter((t) =>
      !traits.includes(t) && !h.traitConflicts.some(([a, b]) => (a === t && traits.includes(b)) || (b === t && traits.includes(a))));
    if (open.length === 0) break;
    traits.push(open[intIn(r, 0, open.length - 1)]);
  }

  const favoriteGift = rules.gifts[intIn(r, 0, rules.gifts.length - 1)].id;

  return {
    id, name, role: o.role, primaryStyle, skill, starQuality, ego, stamina,
    mood: rules.mood.startMood,
    weeklyWage: wageFor(skill, ego, rules.wages),
    traits, favoriteGift,
    ...(o.personality && rules.personality ? pickPersonality(o.personality, traits, o.role, rules.personality) : {}),
  };
}

/** The people on the hire market for a given week: poolSize candidates, covering every role before any repeats. */
export function generateHirePool(s: GameState, rules: BandRules, week: number = s.week): BandMember[] {
  const h = rules.band.hire;
  const roleRng = gameStream(s.seed, week, 'hire-roles');
  const roles = shuffled(ROLES, roleRng);
  const taken = new Set(s.band.members.map((m) => m.name));
  const pool: BandMember[] = [];
  for (let i = 0; i < h.poolSize; i++) {
    const role = i < roles.length ? roles[i] : ROLES[intIn(roleRng, 0, ROLES.length - 1)];
    const id = `cand-${week}-${i}`;
    pool.push(makeCandidate(gameStream(s.seed, week, 'hire-pool', i), id, rules, {
      role, bandStyle: s.band.style, taken, personality: gameStream(s.seed, week, 'personality', id),
    }));
  }
  return pool;
}

/** Fills the starting band and the first hire pool for a new game. */
export function startBand(
  s: GameState,
  a: { roles: readonly string[]; skillRange: [number, number]; /** g27: ids of starting members who can't be fired */ lockedMembers?: readonly string[];
    /** g33: members a level fixes by id: their name, traits and skill replace the rolled ones. Everyone else is rolled as before. */
    fixedMembers?: readonly { id: string; name: string; traits: readonly string[]; skill: number; /** g52: optional; left out, the rolled ego and star quality stay */ ego?: number; starQuality?: number; /** g58: optional too */ stamina?: number; peakSkill?: number; founder?: boolean; bio?: string; quirk?: string; quote?: string }[] },
  rules: BandRules,
): GameState {
  const taken = new Set<string>();
  const fixed = a.fixedMembers ?? [];
  const members = a.roles.map((role, i) => {
    const id = `start-${i}`;
    // Every member is rolled first, so the streams and the other members come out exactly as they did before.
    const rolled = makeCandidate(gameStream(s.seed, s.week, 'start-band', i), id, rules, {
      role: role as BandRole, bandStyle: s.band.style, forceStyle: true, skillRange: a.skillRange, taken,
      personality: gameStream(s.seed, s.week, 'personality', id),
    });
    const f = fixed.find((x) => x.id === id);
    if (!f) return rolled;
    taken.add(f.name);
    const traits = [...f.traits];
    const ego = f.ego ?? rolled.ego;
    return {
      ...rolled, name: f.name, skill: f.skill, traits, ego, weeklyWage: wageFor(f.skill, ego, rules.wages),
      ...(f.starQuality !== undefined ? { starQuality: f.starQuality } : {}),
      ...(f.stamina !== undefined ? { stamina: f.stamina } : {}),
      ...(f.peakSkill !== undefined ? { peakSkill: f.peakSkill } : {}),
      ...(f.founder ? { founder: true } : {}),
      ...(rules.personality ? pickPersonality(gameStream(s.seed, s.week, 'personality', id), traits, role, rules.personality) : {}),
      // a level can name the exact lines (ids from its text file) so the two leads always say their own words
      ...(f.bio ? { bio: f.bio } : {}), ...(f.quirk ? { quirk: f.quirk } : {}), ...(f.quote ? { quote: f.quote } : {}),
    };
  });
  const locked = a.lockedMembers ?? [];
  const withBand = withMembers(s, locked.length === 0 ? members : members.map((m) => (locked.includes(m.id) ? { ...m, locked: true } : m)), rules);
  return { ...withBand, market: { ...withBand.market, hirePool: generateHirePool(withBand, rules) } };
}

// ---- Actions ----

export type Refusal =
  | 'noSuchMember' | 'noCandidate' | 'bandFull' | 'roleTaken' | 'tooFewMembers'
  | 'noCash' | 'noActions' | 'resting' | 'noSuchGift' | 'locked' | 'founder' | 'lesson' | 'onTour';

export interface ActionResult {
  state: GameState;
  /** null when it worked; otherwise a key under en.band.refusal, and `state` is the state that came in */
  error: Refusal | null;
  /** hire: who joined */
  member?: BandMember;
  /** train: skill points gained */
  gain?: number;
  /** gift: how it landed */
  reaction?: 'loved' | 'liked' | 'meh';
}

const refuse = (s: GameState, error: Refusal): ActionResult => ({ state: s, error });

/** Pays for an action: takes the band actions and the cash, or says what is missing. */
function pay(s: GameState, actions: number, cash: number): Refusal | GameState {
  if (s.actionsLeft.band < actions) return 'noActions';
  if (s.cash < cash) return 'noCash';
  return { ...s, cash: s.cash - cash, actionsLeft: { ...s.actionsLeft, band: s.actionsLeft.band - actions } };
}

const replaceMember = (s: GameState, m: BandMember, rules: BandRules): GameState =>
  withMembers(s, s.band.members.map((x) => (x.id === m.id ? m : x)), rules);

export function hireMember(s: GameState, a: { candidateId: string }, rules: BandRules): ActionResult {
  const cand = s.market.hirePool.find((c) => c.id === a.candidateId);
  if (!cand) return refuse(s, 'noCandidate');
  if (s.band.members.length >= rules.band.maxMembers) return refuse(s, 'bandFull');
  if (s.band.members.some((m) => m.role === cand.role)) return refuse(s, 'roleTaken');
  const paid = pay(s, rules.band.actionCost.hire, rules.wages.hireFee);
  if (typeof paid === 'string') return refuse(s, paid);
  const joined = withMembers(paid, [...paid.band.members, cand], rules);
  return {
    state: { ...joined, market: { ...joined.market, hirePool: joined.market.hirePool.filter((c) => c.id !== cand.id) } },
    error: null,
    member: cand,
  };
}

/** What firing this member costs: their weekly wage times the severance weeks. */
export const severanceFor = (m: BandMember, rules: BandRules): number => m.weeklyWage * rules.band.severanceWeeks;

export function fireMember(s: GameState, a: { memberId: string }, rules: BandRules): ActionResult {
  const m = s.band.members.find((x) => x.id === a.memberId);
  if (!m) return refuse(s, 'noSuchMember');
  if (m.locked) return refuse(s, 'locked');
  if (m.founder) return refuse(s, 'founder');
  if (s.band.members.length <= rules.band.minMembers) return refuse(s, 'tooFewMembers');
  const paid = pay(s, rules.band.actionCost.fire, severanceFor(m, rules));
  if (typeof paid === 'string') return refuse(s, paid);
  return { state: withMembers(paid, paid.band.members.filter((x) => x.id !== m.id), rules), error: null, member: m };
}

/** A rest week: they sit out gigs and the studio, and step 6 gives them mood and stamina when the week ends. */
export function restMember(s: GameState, a: { memberId: string }, rules: BandRules): ActionResult {
  const m = s.band.members.find((x) => x.id === a.memberId);
  if (!m) return refuse(s, 'noSuchMember');
  if (isOnTour(s)) return refuse(s, 'onTour');   // g60: no rest weeks on the road
  if (m.resting) return refuse(s, 'resting');
  if (lessonOf(s, m.id)) return refuse(s, 'lesson');   // g59: they've a lesson booked this week
  const paid = pay(s, rules.band.actionCost.rest, 0);
  if (typeof paid === 'string') return refuse(s, paid);
  return { state: replaceMember(paid, { ...m, resting: true }, rules), error: null, member: m };
}

/** Training: skill goes up by a seeded 1-3, mood and stamina go down, and it costs cash. g53: on a level with trouble it keeps them busy this week. */
export function trainMember(s: GameState, a: { memberId: string }, rules: BandRules): ActionResult {
  const m = s.band.members.find((x) => x.id === a.memberId);
  if (!m) return refuse(s, 'noSuchMember');
  if (isOnTour(s)) return refuse(s, 'onTour');
  if (m.resting) return refuse(s, 'resting');
  const t = rules.band.training;
  const paid = pay(s, rules.band.actionCost.train, t.cost);
  if (typeof paid === 'string') return refuse(s, paid);
  // The band actions left make the id different for every training session in a week.
  const gain = intIn(streamFor(s, 'train', `${m.id}:${s.actionsLeft.band}`), t.skillMin, t.skillMax);
  const trained: BandMember = {
    ...m,
    skill: clamp(m.skill + gain, 0, 100),
    mood: clamp(m.mood - t.moodDrop, rules.mood.min, rules.mood.max),
    stamina: clamp(m.stamina - t.staminaDrop, 0, 100),
  };
  return { state: markBusy(replaceMember(paid, trained, rules), m.id, 'train'), error: null, member: trained, gain };
}

/**
 * A gift. Their favourite gives moodGain times favouriteBonus; any other gives moodGain times the
 * wrong-gift multiplier. A gift with a reliability penalty (the lager) also costs them skill at the next gig.
 */
export function giftMember(s: GameState, a: { memberId: string; giftId: string }, rules: BandRules): ActionResult {
  const m = s.band.members.find((x) => x.id === a.memberId);
  if (!m) return refuse(s, 'noSuchMember');
  const gift = rules.gifts.find((g) => g.id === a.giftId);
  if (!gift) return refuse(s, 'noSuchGift');
  const paid = pay(s, rules.band.actionCost.gift, gift.cost);
  if (typeof paid === 'string') return refuse(s, paid);
  const right = m.favoriteGift === gift.id;
  const gain = Math.round(gift.moodGain * (right ? gift.favouriteBonus : rules.band.gift.wrongGiftMultiplier));
  const next: BandMember = { ...m, mood: clamp(m.mood + gain, rules.mood.min, rules.mood.max) };
  if (gift.liveReliabilityPenalty > 0) next.nextGigPenalty = Math.max(m.nextGigPenalty ?? 0, gift.liveReliabilityPenalty);
  const reaction = right ? 'loved' : gain >= rules.band.gift.likedFromGain ? 'liked' : 'meh';
  return { state: replaceMember(paid, next, rules), error: null, member: next, reaction };
}

// ---- Reading the band from other tickets ----

/**
 * A member's stamina at the end of a week: a rest week brings it back; otherwise they recover a little, and each gig or
 * session takes some off, a party animal loses a bit more, and so does `extra` (g60: a week of touring).
 */
export function staminaAfterWeek(m: Pick<BandMember, 'stamina' | 'traits'>, w: { resting: boolean; sessions: number; extra?: number }, rules: BandRules): number {
  const bt = rules.band;
  return clamp(
    w.resting ? m.stamina + bt.rest.staminaGain
      : m.stamina + bt.weekly.staminaRecoverPerWeek - bt.weekly.staminaPerSession * w.sessions - (m.traits.includes('party_animal') ? bt.partyAnimal.staminaPerWeek : 0) - (w.extra ?? 0),
    0, 100,
  );
}

/** Members who can play a gig or a studio session this week. */
export const availableMembers = (s: GameState): BandMember[] => s.band.members.filter((m) => !m.resting);

/** How many Studio actions a missed rehearsal takes off this week (one, however many members missed). */
export const studioActionsLost = (s: GameState): number => (s.band.members.some((m) => m.missedRehearsal) ? 1 : 0);
