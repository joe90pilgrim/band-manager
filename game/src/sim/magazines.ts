// magazines.ts -- the two magazines' reviews of the band's singles (SPEC-gameplay.md 4.6, g09).
//
// Each new single is reviewed by both magazines a few weeks after it comes out. A review scores the
// recording from its technical score, production score and hit potential (weighted the way that magazine
// likes), adds the magazine's taste for the song's style and takes off its harshness. The En-em-y also
// rates "attitude": band hype and how starry the members are. The 0-10 score becomes 1-5 stars, the stars
// move the band's hype, and a line for that magazine and rating is picked from en.json by a seeded stream.
//
// Pure, like the rest of sim/. Numbers come from tuning.json and words from en.json.

import tuningJson from '../content/tuning.json';
import enJson from '../content/en.json';
import type { BandMember, GameState, GenreStyle, Release, SingleReview } from '../state/types';
import { gameStream, intIn } from '../state/rng';
import type { WeekEvent } from './events';

// ---- Rules (tuning.json + en.json) ----

export interface MagazineTuning {
  id: string;
  name: string;
  harshness: number;
  weights: Record<string, number>;
  styleBias: Partial<Record<GenreStyle, number>>;
  hypePerStar: number;
  reviewDelayWeeks: number;
}

export interface MagazineRules {
  magazines: MagazineTuning[];
  /** a score under the first number is 1 star, and so on up to 5 */
  starThresholds: number[];
  /** the review lines in en.json */
  lines: { id: string; magazine: string; rating: number; text: string }[];
}

interface TuningShape {
  magazines: { id: string; harshness: number; weights: Record<string, number>; styleBias: Partial<Record<GenreStyle, number>>; hypePerStar: number; reviewDelayWeeks: number }[];
  songReviews: { starThresholds: number[] };
}
interface EnShape {
  magazines: { id: string; name: string }[];
  songReviews: MagazineRules['lines'];
}

export function magazineRulesFrom(t: TuningShape, e: EnShape): MagazineRules {
  return {
    magazines: t.magazines.map((m) => ({
      id: m.id, name: e.magazines.find((x) => x.id === m.id)?.name ?? m.id, harshness: m.harshness, weights: m.weights,
      styleBias: m.styleBias, hypePerStar: m.hypePerStar, reviewDelayWeeks: m.reviewDelayWeeks,
    })),
    starThresholds: t.songReviews.starThresholds,
    lines: e.songReviews,
  };
}

export const MAGAZINE_RULES: MagazineRules = magazineRulesFrom(tuningJson as unknown as TuningShape, enJson as unknown as EnShape);

// ---- Scoring ----

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const round2 = (x: number): number => Math.round(x * 100) / 100;

/** What a magazine looks at, all on a 0-10 scale except where noted. */
export interface ReviewInput {
  technical: number;
  production: number;
  /** 0-100 */
  hitPotential: number;
  style: GenreStyle;
  /** 0-100 */
  hype: number;
  members: Pick<BandMember, 'starQuality'>[];
}

/** Attitude, 0-10: how much the band has the buzz and the swagger. Half hype, half average star quality. */
export function attitudeScore(hype: number, members: Pick<BandMember, 'starQuality'>[]): number {
  const star = members.length === 0 ? 0 : members.reduce((sum, m) => sum + m.starQuality, 0) / members.length;
  return (clamp(hype, 0, 100) / 10 + clamp(star, 0, 100) / 10) / 2;
}

/** One magazine's score for a recording, 0-10. */
export function reviewScore(mag: MagazineTuning, input: ReviewInput): number {
  const parts: Record<string, number> = {
    technical: input.technical,
    production: input.production,
    hook: input.hitPotential / 10,
    attitude: attitudeScore(input.hype, input.members),
  };
  let score = 0;
  for (const key of Object.keys(mag.weights)) score += mag.weights[key] * (parts[key] ?? 0);
  score += mag.styleBias[input.style] ?? 0;
  score -= mag.harshness;
  return round2(clamp(score, 0, 10));
}

/** 1 to 5 stars: one for being on the board, and one more for each threshold the score reaches. */
export function starsFor(score: number, thresholds: readonly number[]): number {
  let stars = 1;
  for (const t of thresholds) if (score >= t) stars += 1;
  return stars;
}

/** The hype a review is worth: hypePerStar for each star above 3, and the same off for each star below. */
export const hypeFromStars = (mag: Pick<MagazineTuning, 'hypePerStar'>, stars: number): number => mag.hypePerStar * (stars - 3);

/** Picks the review line for a magazine and a star rating, from a seeded stream. */
export function pickLine(rules: MagazineRules, magazineId: string, stars: number, r: () => number): string {
  const pool = rules.lines.filter((l) => l.magazine === magazineId && l.rating === stars);
  if (pool.length === 0) return '';
  return pool[intIn(r, 0, pool.length - 1)].id;
}

/** The review a magazine gives one single, for the state of the band in week `week`. Null if it can't be scored. */
export function reviewSingle(
  s: GameState, release: Release, mag: MagazineTuning, week: number, rules: MagazineRules = MAGAZINE_RULES,
): SingleReview | null {
  const info = s.recordingInfo?.[release.recordingIds[0]];
  if (!info) return null;
  const score = reviewScore(mag, {
    technical: info.technicalScore, production: info.productionScore, hitPotential: info.hitPotential,
    style: info.styleTag, hype: s.band.hype, members: s.band.members,
  });
  const stars = starsFor(score, rules.starThresholds);
  const lineId = pickLine(rules, mag.id, stars, gameStream(s.seed, week, 'magazine', `${release.id}:${mag.id}`));
  return { magazineId: mag.id, week, score, stars, lineId };
}

/** The magazines whose review of this single is due and not yet written. */
function due(release: Release, week: number, rules: MagazineRules): MagazineTuning[] {
  if (release.type !== 'single' || week < release.releaseWeek) return [];
  return rules.magazines.filter((m) =>
    week >= release.releaseWeek + m.reviewDelayWeeks && !(release.reviews ?? []).some((r) => r.magazineId === m.id));
}

/**
 * The reviews that come out this week. Each review is written once and kept on the release. The stars move
 * the band's hype (a one-star pan costs hype), and one magazineReview event is raised for each.
 */
export function publishReviews(s: GameState, rules: MagazineRules = MAGAZINE_RULES): { state: GameState; events: WeekEvent[] } {
  const events: WeekEvent[] = [];
  let hype = s.band.hype;
  const releases = s.releases.map((release) => {
    const fresh: SingleReview[] = [];
    for (const mag of due(release, s.week, rules)) {
      // each magazine sees the band as it stands once the reviews before it have landed
      const review = reviewSingle({ ...s, band: { ...s.band, hype } }, release, mag, s.week, rules);
      if (!review) continue;
      const delta = hypeFromStars(mag, review.stars);
      hype = clamp(hype + delta, 0, 100);
      fresh.push(review);
      events.push({
        type: 'magazineReview', releaseId: release.id, title: release.title, magazineId: mag.id,
        stars: review.stars, score: review.score, lineId: review.lineId, hypeDelta: delta,
      });
    }
    return fresh.length === 0 ? release : { ...release, reviews: [...(release.reviews ?? []), ...fresh] };
  });
  if (events.length === 0) return { state: s, events };
  if (hype !== s.band.hype) events.push({ type: 'hypeChange', from: s.band.hype, to: hype, reason: 'review' });
  return { state: { ...s, releases, band: { ...s.band, hype } }, events };
}
