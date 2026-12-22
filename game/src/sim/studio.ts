// studio.ts -- songs and the studio (SPEC-gameplay.md section 4.2).
//
// Buying a catalogue song, writing a band original, booking a session, scoring every take and printing
// the master. Everything here is pure: (state, args, rules) in, new state (or a refusal) out. No DOM, no
// audio, no clock, and every random draw comes from state/rng.ts. Numbers come from tuning.json and words
// from en.json, through StudioRules.
//
// From the music system this uses createSong and createRecording (and styleDistance, read-only) and
// nothing else. A take is a real RecordingRecord, so it replays exactly from its frozen lineup.

import { createRecording, createSong } from '@music/gen/songs.mts';
import { styleDistance } from '@music/gen/review.mts';
import type { MemberReport, SongRecord } from '@music/gen/types.mts';
import tuningJson from '../content/tuning.json';
import enJson from '../content/en.json';
import {
  MIX_STEMS, type Booking, type BandMember, type GameState, type GenreStyle, type MixLevels, type RecordingInfo,
  type SongInfo, type SongWriting, type StudioTake, type StudioTier,
} from '../state/types';
import { gameStream, intIn } from '../state/rng';
import { BAND_RULES, studioActionsLost, toMusicBand, type BandRules } from './band';
import { isOnTour } from './tour';

export const STUDIO_TIERS: readonly StudioTier[] = ['garage', 'indie', 'pro'];

// ---- Rules (tuning.json + en.json) ----

/**
 * skillBoost: points added to every player's skill for the session (a session engineer).
 * hookBonus: points added to the song's 0-100 hook when it is scored (a producer).
 * moodDelta: how the band feels when they leave; traitMood (in StudioRules) adjusts it for some traits.
 */
export interface TierTuning {
  price: number; takes: number; fidelityCap: number; polish: number;
  skillBoost: number; hookBonus: number; moodDelta: number;
}

export interface CatalogueEntry {
  id: string;
  title: string;
  writer: string;
  style: GenreStyle;
  hookPotential: number;
  fee: number;
  seed: number;
}

export interface StudioRules {
  tiers: Record<StudioTier, TierTuning>;
  catalogue: CatalogueEntry[];
  actionCost: { license: number; write: number; book: number };
  original: { minWeeks: number; maxWeeks: number; weights: { skill: number; star: number; styleMatch: number }; wobble: number };
  technical: { errorsForZero: number };
  production: { takeWeight: number; tierWeight: number; mixFreeDb: number; mixPenaltyPerDb: number };
  hit: {
    weights: { hook: number; technical: number; production: number };
    styleClashPenalty: number;
    styleAppeal: Record<GenreStyle, number>;
  };
  mixer: { minDb: number; maxDb: number; stepDb: number };
  previewMaxSeconds: number;
  /** extra mood change for members with a trait, by tier (perfectionists hate the garage, purists find the palace too slick) */
  traitMood: Record<string, Partial<Record<StudioTier, number>>>;
  titles: { patterns: string[]; a: string[]; b: string[] };
}

interface TuningShape {
  studio: Record<StudioTier, TierTuning>;
  studioRules: Omit<StudioRules, 'tiers' | 'catalogue' | 'titles'>;
  songs: { id: string; style: string; hookPotential: number; fee: number; seed: number }[];
}
interface EnShape {
  songs: { id: string; title: string; writer: string }[];
  studio: { originalTitles: StudioRules['titles'] };
}

export function studioRulesFrom(t: TuningShape, e: EnShape): StudioRules {
  const catalogue = t.songs.map((s) => {
    const words = e.songs.find((w) => w.id === s.id);
    return { ...s, style: s.style as GenreStyle, title: words?.title ?? s.id, writer: words?.writer ?? '' };
  });
  return { ...t.studioRules, tiers: t.studio, catalogue, titles: e.studio.originalTitles };
}

export const STUDIO_RULES: StudioRules = studioRulesFrom(tuningJson as unknown as TuningShape, enJson as unknown as EnShape);

// ---- Small helpers ----

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const r1 = (x: number): number => Math.round(x * 10) / 10;

export type StudioRefusal =
  | 'noActions' | 'noCash' | 'noSong' | 'owned' | 'unknownSong' | 'noBand'
  | 'sessionOpen' | 'noSession' | 'noTake' | 'alreadyMastered' | 'alreadyWriting'
  /** g60: they're away on tour, so the studio is shut */
  | 'onTour';

export interface StudioResult {
  state: GameState;
  error: Refusal | null;
}
type Refusal = StudioRefusal;

const refuse = (s: GameState, error: Refusal): StudioResult => ({ state: s, error });
const ok = (s: GameState): StudioResult => ({ state: s, error: null });

/** Studio actions the player can still spend this week (a missed rehearsal costs one). */
export function studioActionsAvailable(s: GameState): number {
  return Math.max(0, s.actionsLeft.studio - studioActionsLost(s));
}

function spend(s: GameState, actions: number, cash: number): Refusal | GameState {
  if (isOnTour(s)) return 'onTour';
  if (studioActionsAvailable(s) < actions) return 'noActions';
  if (s.cash < cash) return 'noCash';
  return { ...s, cash: s.cash - cash, actionsLeft: { ...s.actionsLeft, studio: s.actionsLeft.studio - actions } };
}

export const songById = (s: GameState, id: string): SongRecord | undefined => s.songs.find((x) => x.id === id);
export const infoFor = (s: GameState, songId: string): SongInfo | undefined => s.songInfo?.[songId];

// ---- Scores ----

/** 0-10 for how cleanly a take was played: the technical part of reviewGig, from the plan's stats. */
export function technicalScore(stats: Record<string, MemberReport> | undefined, fidelityCap: number, rules: StudioRules = STUDIO_RULES): number {
  let bad = 0, ideal = 0;
  for (const r of Object.values(stats ?? {})) { bad += r.wrong + r.dropped; ideal += r.ideal; }
  const errRate = ideal ? bad / ideal : 1;
  const raw = clamp(10 * (1 - errRate / rules.technical.errorsForZero), 0, 10);
  return r1(Math.min(raw, fidelityCap));
}

/** Fader offsets snapped to the step and kept in range, with every stem present. */
export function normaliseMix(levels: MixLevels | undefined, rules: StudioRules = STUDIO_RULES): Required<MixLevels> {
  const { minDb, maxDb, stepDb } = rules.mixer;
  const out = {} as Required<MixLevels>;
  for (const k of MIX_STEMS) {
    const v = levels?.[k] ?? 0;
    out[k] = clamp(Math.round((Number.isFinite(v) ? v : 0) / stepDb) * stepDb, minDb, maxDb) + 0;   // + 0 turns -0 into 0
  }
  return out;
}

/** How far the mix is from the genre default: the average fader offset in dB. */
export function mixDistance(levels: MixLevels | undefined): number {
  return MIX_STEMS.reduce((sum, k) => sum + Math.abs(levels?.[k] ?? 0), 0) / MIX_STEMS.length;
}

/**
 * 0-10. The take's playing and the room's own quality, plus the tier's polish, minus a penalty for a mix
 * that strays far from the genre default. Never above the tier's fidelity cap.
 */
export function productionScore(a: { technical: number; tier: StudioTier; mixLevels?: MixLevels }, rules: StudioRules = STUDIO_RULES): number {
  const t = rules.tiers[a.tier];
  const p = rules.production;
  const penalty = Math.max(0, mixDistance(a.mixLevels) - p.mixFreeDb) * p.mixPenaltyPerDb;
  return r1(clamp(p.takeWeight * a.technical + p.tierWeight * t.fidelityCap + t.polish - penalty, 0, t.fidelityCap));
}

/**
 * 0-100. Mostly the hook, then production and playing; a song far from the band's own style loses some,
 * and some styles simply sell better.
 */
export function hitPotential(
  a: { hook: number; technical: number; production: number; songStyle: GenreStyle; bandStyle: GenreStyle; hookBonus?: number },
  rules: StudioRules = STUDIO_RULES,
): number {
  const h = rules.hit;
  const hook = clamp(a.hook + (a.hookBonus ?? 0), 0, 100);
  const base = h.weights.hook * hook +h.weights.technical * a.technical * 10 + h.weights.production * a.production * 10;
  const fit = 1 - h.styleClashPenalty * styleDistance(a.songStyle, a.bandStyle);
  return Math.round(clamp(base * fit * (h.styleAppeal[a.songStyle] ?? 1), 0, 100));
}

/**
 * What the room added to a finished recording compared with doing it in the garage: production points (the same
 * playing, capped and polished by the garage instead) and the producer's hook points.
 */
export function studioAdded(a: { tier: StudioTier; technical: number; mixLevels?: MixLevels }, rules: StudioRules = STUDIO_RULES): { production: number; hook: number } {
  const garage = rules.tiers.garage;
  const inGarage = productionScore({ technical: Math.min(a.technical, garage.fidelityCap), tier: 'garage', mixLevels: a.mixLevels }, rules);
  return {
    production: r1(Math.max(0, productionScore(a, rules) - inGarage)),
    hook: rules.tiers[a.tier].hookBonus,
  };
}

/** How a session changes one member's mood: the room's own effect, plus any trait exception. `reason` is the en.json key under band.moodReason. */
export function studioMoodChange(traits: readonly string[], tier: StudioTier, rules: StudioRules = STUDIO_RULES): { delta: number; reason: string } {
  let delta = rules.tiers[tier].moodDelta;
  let reason = `studio${tier[0].toUpperCase()}${tier.slice(1)}`;
  let biggest = 0;
  for (const trait of traits) {
    const extra = rules.traitMood[trait]?.[tier] ?? 0;
    if (extra === 0) continue;
    delta += extra;
    if (Math.abs(extra) > Math.abs(biggest)) { biggest = extra; reason = `studio${trait[0].toUpperCase()}${trait.slice(1)}`; }
  }
  return { delta, reason };
}

/** The take to keep by default: the best-played one, earliest first on a tie. */
export function bestTake(takes: readonly StudioTake[]): StudioTake | undefined {
  return takes.reduce<StudioTake | undefined>((best, t) => (!best || t.technicalScore > best.technicalScore ? t : best), undefined);
}

// ---- Songs ----

/** The music record for a catalogue song (its content seed makes it the same song for everyone). */
export function catalogueSong(entry: CatalogueEntry): SongRecord {
  return createSong({ id: entry.id, title: entry.title, seed: entry.seed, style: entry.style });
}

const withSongInfo = (s: GameState, info: SongInfo): Record<string, SongInfo> => ({ ...(s.songInfo ?? {}), [info.songId]: info });

/** Why buying this song wouldn't work, or null. Cheap: the screen asks it for every row. */
export function licenseRefusal(s: GameState, songId: string, rules: StudioRules = STUDIO_RULES): Refusal | null {
  const entry = rules.catalogue.find((c) => c.id === songId);
  if (!entry) return 'unknownSong';
  if (songById(s, entry.id)) return 'owned';
  const paid = spend(s, rules.actionCost.license, entry.fee);
  return typeof paid === 'string' ? paid : null;
}

export function licenseSong(s: GameState, a: { songId: string }, rules: StudioRules = STUDIO_RULES): StudioResult {
  const why = licenseRefusal(s, a.songId, rules);
  if (why) return refuse(s, why);
  const entry = rules.catalogue.find((c) => c.id === a.songId)!;
  const paid = spend(s, rules.actionCost.license, entry.fee);
  if (typeof paid === 'string') return refuse(s, paid);
  const song = catalogueSong(entry);
  return ok({
    ...paid,
    songs: [...paid.songs, song],
    songInfo: withSongInfo(paid, { songId: song.id, source: 'licensed', hookPotential: entry.hookPotential, week: s.week }),
  });
}

/** How catchy a band original will be: average skill, the biggest star, and how well members' styles suit the band. */
export function originalHook(members: readonly BandMember[], bandStyle: GenreStyle, wobble: number, rules: StudioRules = STUDIO_RULES): number {
  if (members.length === 0) return 1;
  const w = rules.original.weights;
  const avgSkill = members.reduce((sum, m) => sum + m.skill, 0) / members.length;
  const bestStar = members.reduce((best, m) => Math.max(best, m.starQuality), 0);
  const styleMatch = members.reduce((sum, m) => sum + (1 - styleDistance(m.primaryStyle, bandStyle)), 0) / members.length;
  return Math.round(clamp(w.skill * avgSkill + w.star * bestStar + w.styleMatch * 100 * styleMatch + wobble, 1, 100));
}

const originalsSoFar = (s: GameState): number =>
  Object.values(s.songInfo ?? {}).filter((i) => i.source === 'original').length + (s.writing?.length ?? 0);

/** Start the band writing an original. Free, one at a time, ready in 1-2 weeks. */
export function startOriginal(s: GameState, rules: StudioRules = STUDIO_RULES): StudioResult {
  if ((s.writing?.length ?? 0) > 0) return refuse(s, 'alreadyWriting');
  if (s.band.members.length === 0) return refuse(s, 'noBand');
  const paid = spend(s, rules.actionCost.write, 0);
  if (typeof paid === 'string') return refuse(s, paid);

  const n = originalsSoFar(s) + 1;
  const r = gameStream(s.seed, s.week, 'song-write', n);
  const seed = Math.floor(r() * 4294967296) >>> 0;
  const weeks = intIn(r, rules.original.minWeeks, rules.original.maxWeeks);
  const wobble = intIn(r, -rules.original.wobble, rules.original.wobble);
  const t = rules.titles;
  const title = t.patterns[intIn(r, 0, t.patterns.length - 1)]
    .replace('{a}', t.a[intIn(r, 0, t.a.length - 1)])
    .replace('{b}', t.b[intIn(r, 0, t.b.length - 1)]);
  const job: SongWriting = {
    id: `orig-${n}`, title, seed, style: s.band.style,
    hookPotential: originalHook(s.band.members, s.band.style, wobble, rules),
    startedWeek: s.week, readyWeek: s.week + weeks,
  };
  return ok({ ...paid, writing: [...(paid.writing ?? []), job] });
}

/** Week step: originals whose time is up become songs. Called while resolving the state's current week. */
export function finishWriting(s: GameState): { state: GameState; done: SongRecord[] } {
  const jobs = s.writing ?? [];
  const ready = jobs.filter((j) => j.readyWeek <= s.week + 1);
  if (ready.length === 0) return { state: s, done: [] };
  let info = { ...(s.songInfo ?? {}) };
  const done = ready.map((j) => {
    const song = createSong({ id: j.id, title: j.title, seed: j.seed, style: j.style });
    info = { ...info, [song.id]: { songId: song.id, source: 'original', hookPotential: j.hookPotential, week: s.week + 1 } };
    return song;
  });
  return {
    state: { ...s, songs: [...s.songs, ...done], songInfo: info, writing: jobs.filter((j) => !ready.includes(j)) },
    done,
  };
}

// ---- Sessions ----

/** This week's studio session that hasn't been mastered yet, if any. */
export function openSession(s: GameState): Booking | undefined {
  return s.bookings.find((b) => b.kind === 'studio' && b.week === s.week && !b.masterId && (b.takes?.length ?? 0) > 0);
}

/** Every take of a session: the same song played again with a new take id, scored and capped by the room. */
export function recordTakes(s: GameState, song: SongRecord, tier: StudioTier, bookingId: string, rules: StudioRules, bandRules: BandRules): StudioTake[] {
  const t = rules.tiers[tier];
  const base = toMusicBand(s, 'studio', bandRules);
  // the room's engineer lifts everyone's playing for the session; the frozen lineup keeps the take replayable
  const lineup = t.skillBoost ? { ...base, members: base.members.map((m) => ({ ...m, skill: clamp(m.skill + t.skillBoost, 0, 100) })) } : base;
  const takes: StudioTake[] = [];
  for (let i = 1; i <= t.takes; i++) {
    const takeId = `${bookingId}-t${i}`;
    const { record, plan } = createRecording(song, lineup, takeId);
    takes.push({ takeId, record, technicalScore: technicalScore((plan as { stats?: Record<string, MemberReport> }).stats, t.fidelityCap, rules) });
  }
  return takes;
}

/** Why booking wouldn't work, or null. Cheap: no takes are recorded. */
export function bookRefusal(s: GameState, a: { songId: string; tier: StudioTier }, rules: StudioRules = STUDIO_RULES): Refusal | null {
  if (!songById(s, a.songId)) return 'noSong';
  if (openSession(s)) return 'sessionOpen';
  if (!s.band.members.some((m) => !m.resting)) return 'noBand';
  const paid = spend(s, rules.actionCost.book, rules.tiers[a.tier].price);
  return typeof paid === 'string' ? paid : null;
}

/** Book a studio for this week and record every take straight away. Uses a Studio action and the fee. */
export function bookSession(
  s: GameState, a: { songId: string; tier: StudioTier },
  rules: StudioRules = STUDIO_RULES, bandRules: BandRules = BAND_RULES,
): StudioResult {
  const why = bookRefusal(s, a, rules);
  if (why) return refuse(s, why);
  const song = songById(s, a.songId)!;
  const paid = spend(s, rules.actionCost.book, rules.tiers[a.tier].price) as GameState;

  const n = s.bookings.filter((b) => b.kind === 'studio' && b.week === s.week).length + 1;
  const id = `studio-w${s.week}-${n}`;
  const takes = recordTakes(s, song, a.tier, id, rules, bandRules);
  const booking: Booking = { id, week: s.week, kind: 'studio', songId: song.id, studioTier: a.tier, takes };
  return ok({ ...paid, bookings: [...paid.bookings, booking] });
}

/** The scores a master would get with this take and mix. The screen shows them live as faders move. */
export function masterScores(s: GameState, booking: Booking, take: StudioTake, mixLevels: MixLevels | undefined, rules: StudioRules = STUDIO_RULES) {
  const song = songById(s, booking.songId ?? '');
  const tier = booking.studioTier ?? 'garage';
  const technical = take.technicalScore;
  const production = productionScore({ technical, tier, mixLevels }, rules);
  const songStyle = song?.style ?? s.band.style;
  const hook = infoFor(s, booking.songId ?? '')?.hookPotential ?? 1;
  const hookBonus = rules.tiers[tier].hookBonus;
  return { technical, production, hit: hitPotential({ hook, technical, production, songStyle, bandStyle: s.band.style, hookBonus }, rules), styleTag: songStyle };
}

/** Print the master: keep one take with the player's mix. The RecordingRecord goes into the state. */
export function masterSession(
  s: GameState, a: { bookingId: string; takeId: string; mixLevels?: MixLevels; auto?: boolean },
  rules: StudioRules = STUDIO_RULES,
): StudioResult {
  const booking = s.bookings.find((b) => b.id === a.bookingId && b.kind === 'studio');
  if (!booking || !booking.takes?.length) return refuse(s, 'noSession');
  if (booking.masterId) return refuse(s, 'alreadyMastered');
  const take = booking.takes.find((t) => t.takeId === a.takeId);
  if (!take) return refuse(s, 'noTake');

  const mixLevels = normaliseMix(a.mixLevels, rules);
  const sc = masterScores(s, booking, take, mixLevels, rules);
  const info: RecordingInfo = {
    recordingId: take.record.id, songId: booking.songId!, bookingId: booking.id, studioTier: booking.studioTier ?? 'garage',
    week: s.week, takeId: take.takeId, technicalScore: sc.technical, productionScore: sc.production,
    hitPotential: sc.hit, styleTag: sc.styleTag, mixLevels, ...(a.auto ? { auto: true } : {}),
  };
  return ok({
    ...s,
    recordings: [...s.recordings, take.record],
    recordingInfo: { ...(s.recordingInfo ?? {}), [info.recordingId]: info },
    bookings: s.bookings.map((b) => (b === booking ? { ...b, masterId: take.record.id } : b)),
  });
}

/** Week step: a session left unmastered goes out with its best take at the default mix, so the fee isn't wasted. */
export function autoMaster(s: GameState, rules: StudioRules = STUDIO_RULES): { state: GameState; made: RecordingInfo[] } {
  let state = s;
  const made: RecordingInfo[] = [];
  for (const b of s.bookings) {
    if (b.kind !== 'studio' || b.week !== s.week || b.masterId || !b.takes?.length) continue;
    const take = bestTake(b.takes)!;
    const res = masterSession(state, { bookingId: b.id, takeId: take.takeId, auto: true }, rules);
    if (res.error) continue;
    state = res.state;
    made.push(state.recordingInfo![take.record.id]);
  }
  return { state, made };
}
