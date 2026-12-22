// catalogue.ts -- g58: a band's back catalogue, on levels that list one: the old hits they start with, and what those
// earn each week.
//
// The old songs go into the band's songs marked as their own, so they can be played live from week 1 with no recording.
// Each week every old hit pays its royalty times one shared lift. The lift starts at 1, goes up after a good tour show
// and slips back towards 1 in the weeks without one. Songs come from the level's file, the lift's numbers from
// tuning.json "catalogue". Pure: no clock, no randomness.

import type { CatalogueState, GameState, GenreStyle, SongInfo } from '../state/types';
import { catalogueSong } from './studio';

/** One old hit, with its title already looked up in the level's text file. */
export interface OldHit {
  id: string;
  title: string;
  seed: number;
  style: GenreStyle;
  /** 1-100, as for any song */
  hook: number;
  /** the year it came out, for show */
  year: number;
  /** what it pays a week at a lift of 1 */
  royalty: number;
}

export interface LiftTuning {
  /** a tour show reviewed at this or better (0-10) lifts the old hits */
  goodReviewFrom: number;
  liftPerGoodReview: number;
  maxLift: number;
  /** how far the lift slips back towards 1 in a week with no good tour show */
  slipPerWeek: number;
}

export interface CatalogueRules { hits: OldHit[]; lift: LiftTuning }

/** One tour show that has been played: where, and its review out of 10. */
export interface TourReview { place: string; score: number }

const round2 = (x: number): number => Math.round(x * 100) / 100;

/** Puts the old hits in the band's songs for a new game. */
export function startCatalogue(s: GameState, rules: CatalogueRules): GameState {
  const songInfo: Record<string, SongInfo> = { ...(s.songInfo ?? {}) };
  const songs = rules.hits.map((h) => {
    songInfo[h.id] = { songId: h.id, source: 'original', hookPotential: h.hook, week: s.week };
    return catalogueSong({ id: h.id, title: h.title, seed: h.seed, style: h.style, writer: '', hookPotential: h.hook, fee: 0 });
  });
  return { ...s, songs: [...s.songs, ...songs], songInfo, catalogue: { lift: 1, lastLift: 1 } };
}

/** The catalogue as it stands; a game without one yet is at a lift of 1. */
export const catalogueOf = (s: Pick<GameState, 'catalogue'>): CatalogueState => s.catalogue ?? { lift: 1, lastLift: 1 };

/** The lift after a week: up for every good tour show, otherwise slipping back towards 1. */
export function nextCatalogue(c: CatalogueState, shows: readonly TourReview[], week: number, t: LiftTuning): CatalogueState {
  const good = shows.filter((x) => x.score >= t.goodReviewFrom);
  if (good.length === 0) return { ...c, lastLift: c.lift, lift: round2(Math.max(1, c.lift - t.slipPerWeek)) };
  const best = good.reduce((a, b) => (b.score > a.score ? b : a));
  return {
    lastLift: c.lift,
    lift: round2(Math.min(t.maxLift, c.lift + good.length * t.liftPerGoodReview)),
    liftedBy: { place: best.place, score: best.score, week },
  };
}

/** What one old hit pays in a week at this lift, in whole pounds. */
export const royaltyFor = (h: Pick<OldHit, 'royalty'>, lift: number): number => Math.round(h.royalty * lift);

/** What the whole catalogue pays in a week at this lift. */
export const royaltiesTotal = (rules: CatalogueRules, lift: number): number => rules.hits.reduce((sum, h) => sum + royaltyFor(h, lift), 0);
