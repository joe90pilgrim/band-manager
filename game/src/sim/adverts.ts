// adverts.ts -- g65: hiring by advert, on levels that switch it on in their tuningOverrides ("adverts": { "on": true };
// Rags to Riches). It takes the place of the hire market there.
//
// An advert asks for one job in one place, costs a Band action and the place's price, and runs for `weeks` weeks or until
// the job is filled. When a week ends (step 6), each advert draws whether it was a good week and, if it was, how many wrote
// in (g70: the place's `replies`), and who. They wait in the inbox for one week: take one on (free, at once: the advert
// stops and everybody else who wrote for that job goes), turn them down one by one, or say nothing, which is the same as
// turning them all down. g72: somebody taken on while the band is away on tour joins, and is paid, from the week it's home.
//
// Numbers come from tuning.json "adverts" and the letters from the level's text file. Every draw comes from streamFor.
// Pure functions only. Levels without adverts never call any of this and nothing is written to their saves.

import type { Advert, AdvertsState, Applicant, BandMember, BandRole, GameState } from '../state/types';
import { intIn, streamFor } from '../state/rng';
import type { AdvertReplyEvent } from './events';
import { isOnTour } from './tour';
import { ROLES, chemistryOf, makeCandidate, type BandRules, type TaggedLine } from './band';

export interface AdvertPlace {
  id: string;
  price: number;
  /** the chance anybody writes in, each week */
  chance: number;
  /** g70: how many write when somebody does: the fewest and the most */
  replies: [number, number];
  /** how good they are: lowest and highest skill */
  skill: [number, number];
}

export interface AdvertTuning {
  on: boolean;
  /** Band actions an advert takes */
  actions: number;
  /** how many weeks it runs, so how many chances of a reply it gets */
  weeks: number;
  places: AdvertPlace[];
}

export interface AdvertRules extends AdvertTuning {
  /** the application letters: only the id and what each one fits (a job, a trait or 'any') */
  letters: TaggedLine[];
}

export const advertRulesFrom = (t: { adverts: AdvertTuning }, letters: readonly TaggedLine[] = []): AdvertRules =>
  ({ ...t.adverts, letters: letters.map(({ id, tag }) => ({ id, tag })) });

export const placeById = (rules: AdvertRules, id: string): AdvertPlace | undefined => rules.places.find((p) => p.id === id);

const NONE: AdvertsState = { running: [], applicants: [], seen: [] };
const advertsOf = (s: Pick<GameState, 'adverts'>): AdvertsState => s.adverts ?? NONE;

/** The adverts running now. */
export const runningAdverts = (s: Pick<GameState, 'adverts'>): Advert[] => advertsOf(s).running;

/** The advert running for a job, if there is one. */
export const advertFor = (s: Pick<GameState, 'adverts'>, role: string): Advert | undefined => runningAdverts(s).find((a) => a.role === role);

/** Applicants waiting for an answer this week: those for the same job together, the best skill first. */
export const openApplicants = (s: Pick<GameState, 'adverts' | 'week'>): Applicant[] => advertsOf(s).applicants.filter((a) => a.week === s.week);

/** g72: members taken on while the band is away, who join when it's home. */
export const joiningMembers = (s: Pick<GameState, 'adverts'>): BandMember[] => advertsOf(s).joining ?? [];

/** Whether somebody has this job: in the band, or (g72) waiting for it to come home. */
const hasJob = (s: GameState, role: string): boolean => s.band.members.some((m) => m.role === role) || joiningMembers(s).some((m) => m.role === role);

/** g70: everybody waiting for the same job as this applicant, them included, in the order they're shown. */
export const pileFor = (s: Pick<GameState, 'adverts' | 'week'>, a: Applicant): Applicant[] => openApplicants(s).filter((x) => x.member.role === a.member.role);

/** Nobody is hired from a market on these levels, so there isn't one. */
export const withoutMarket = (s: GameState): GameState => ({ ...s, market: { ...s.market, hirePool: [] } });

// ---- Placing an advert ----

export type AdvertRefusal = 'gameOver' | 'notAdverts' | 'noRole' | 'noPlace' | 'roleTaken' | 'running' | 'noActions' | 'noCash';

/** Why this job can't be advertised at all, wherever it goes: it's filled, or there's already an advert out for it. */
export function roleRefusal(s: GameState, role: string): 'noRole' | 'roleTaken' | 'running' | null {
  if (!(ROLES as readonly string[]).includes(role)) return 'noRole';
  if (hasJob(s, role)) return 'roleTaken';
  return advertFor(s, role) ? 'running' : null;
}

export function advertRefusal(s: GameState, a: { role: string; placeId: string }, rules: AdvertRules | undefined): AdvertRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!rules?.on) return 'notAdverts';
  const why = roleRefusal(s, a.role);
  if (why) return why;
  const place = placeById(rules, a.placeId);
  if (!place) return 'noPlace';
  if (s.actionsLeft.band < rules.actions) return 'noActions';
  return s.cash < place.price ? 'noCash' : null;
}

/** Places an advert: the price and the Band action go now. Unchanged (with the reason) if it can't be done. */
export function placeAdvert(s: GameState, a: { role: BandRole; placeId: string }, rules: AdvertRules | undefined): { state: GameState; error: AdvertRefusal | null } {
  const error = advertRefusal(s, a, rules);
  if (error) return { state: s, error };
  const r = rules!;
  const now = advertsOf(s);
  const advert: Advert = { id: `ad-w${s.week}-${a.role}`, role: a.role, placeId: a.placeId, week: s.week, weeksLeft: r.weeks };
  return {
    state: {
      ...s,
      cash: s.cash - placeById(r, a.placeId)!.price,
      actionsLeft: { ...s.actionsLeft, band: s.actionsLeft.band - r.actions },
      adverts: { ...now, running: [...now.running, advert] },
    },
    error: null,
  };
}

// ---- Answering an applicant ----

export type ApplicantRefusal = 'gameOver' | 'noApplicant' | 'roleTaken';

export function takeOnRefusal(s: GameState, applicantId: string): ApplicantRefusal | null {
  if (s.outcome) return 'gameOver';
  const who = openApplicants(s).find((a) => a.member.id === applicantId);
  if (!who) return 'noApplicant';
  return hasJob(s, who.member.role) ? 'roleTaken' : null;
}

/** The band with these people in it. */
function withMember(s: GameState, joiners: readonly BandMember[], bandRules: BandRules): GameState['band'] {
  const members = [...s.band.members, ...joiners];
  return { ...s.band, members, chemistry: chemistryOf(members, bandRules) };
}

/**
 * Takes an applicant on: free and at once. They're paid from this week, any advert for their job stops and the others who
 * wrote for it go. g72: with the band away on tour the job is theirs, but they join (and are paid) once it's home.
 */
export function takeOn(s: GameState, a: { applicantId: string }, bandRules: BandRules): { state: GameState; error: ApplicantRefusal | null; member?: BandMember } {
  const error = takeOnRefusal(s, a.applicantId);
  if (error) return { state: s, error };
  const now = advertsOf(s);
  const { member } = now.applicants.find((x) => x.member.id === a.applicantId)!;
  const away = isOnTour(s);
  return {
    state: {
      ...s,
      band: away ? s.band : withMember(s, [member], bandRules),
      adverts: {
        ...now,
        ...(away ? { joining: [...(now.joining ?? []), member] } : {}),
        running: now.running.filter((x) => x.role !== member.role),
        applicants: now.applicants.filter((x) => x.member.role !== member.role),
      },
    },
    error: null,
    member,
  };
}

/** Turns an applicant down: only they go, for good, and their advert keeps running. */
export function turnDown(s: GameState, a: { applicantId: string }): { state: GameState; error: Exclude<ApplicantRefusal, 'roleTaken'> | null } {
  if (s.outcome) return { state: s, error: 'gameOver' };
  if (!openApplicants(s).some((x) => x.member.id === a.applicantId)) return { state: s, error: 'noApplicant' };
  const now = advertsOf(s);
  return { state: { ...s, adverts: { ...now, applicants: now.applicants.filter((x) => x.member.id !== a.applicantId) } }, error: null };
}

// ---- The week step ----

/** g72: whoever was taken on during a tour joins at the end of the last week away. */
function joinBand(s: GameState, bandRules: BandRules): GameState {
  const { joining, ...rest } = advertsOf(s);
  return joining && !isOnTour(s, s.week + 1) ? { ...s, band: withMember(s, joining, bandRules), adverts: rest } : s;
}

/**
 * A letter that fits them (their job, one of their traits, or anybody): one nobody has sent yet if there is one, or else
 * one that nobody waiting with them has sent.
 */
function pickLetter(s: GameState, m: BandMember, letters: readonly TaggedLine[], seen: readonly string[], waiting: readonly Applicant[]): string | undefined {
  const fit = letters.filter((l) => l.tag === 'any' || l.tag === m.role || m.traits.includes(l.tag));
  const fresh = fit.filter((l) => !seen.includes(l.id));
  const apart = fit.filter((l) => !waiting.some((a) => a.letter === l.id));
  const pool = fresh.length > 0 ? fresh : apart.length > 0 ? apart : fit;
  return pool.length > 0 ? pool[intIn(streamFor(s, 'advert-letter', m.id), 0, pool.length - 1)].id : undefined;
}

/**
 * The end of the week (step 6, with the band as it now stands): anybody taken on during a tour joins if the band is home
 * next week (g72), applicants nobody answered join another band, then every advert draws how many write in, to be answered
 * next week, and loses a week. Unchanged if there's nothing to do.
 */
export function advertsWeek(start: GameState, rules: AdvertRules, bandRules: BandRules): { state: GameState; events: AdvertReplyEvent[] } {
  const s = joinBand(start, bandRules);
  const now = advertsOf(s);
  if (now.running.length === 0 && now.applicants.length === 0) return { state: s, events: [] };
  const events: AdvertReplyEvent[] = [];
  const running: Advert[] = [];
  const applicants: Applicant[] = [];
  const seen = [...now.seen];
  const taken = new Set([...s.band.members, ...joiningMembers(s)].map((m) => m.name));

  for (const { quiet: _last, ...ad } of now.running) {
    const place = placeById(rules, ad.placeId);
    const r = streamFor(s, 'advert-reply', ad.id);
    const replies = place && r() < place.chance ? intIn(r, place.replies[0], place.replies[1]) : 0;
    const weeksLeft = ad.weeksLeft - 1;
    const pile: Applicant[] = [];
    for (let i = 0; place && i < replies; i++) {
      const id = `app-w${s.week}-${ad.role}-${i}`;
      const member = makeCandidate(streamFor(s, 'advert-person', id), id, bandRules, {
        role: ad.role, bandStyle: s.band.style, skillRange: place.skill, taken, personality: streamFor(s, 'personality', id),
      });
      const letter = pickLetter(s, member, rules.letters, seen, [...applicants, ...pile]);
      if (letter && !seen.includes(letter)) seen.push(letter);
      pile.push({ member, placeId: ad.placeId, week: s.week + 1, ...(letter ? { letter } : {}) });
    }
    applicants.push(...pile.sort((a, b) => b.member.skill - a.member.skill));
    if (weeksLeft > 0) running.push({ ...ad, weeksLeft, ...(replies > 0 ? {} : { quiet: true as const }) });
    events.push({ type: 'advertReply', role: ad.role, placeId: ad.placeId, weeksLeft, replies });
  }
  return { state: { ...s, adverts: { running, applicants, seen, ...(now.joining ? { joining: now.joining } : {}) } }, events };
}
