// review.mts -- gig reviews: how well the band PLAYED, and how well the band FIT the room.
//
// Playing quality comes from the plan's performance report (skill, pressure, traits).
// Style fit comes from the distance between the band's style and the venue's crowd.
// The two are kept separate on purpose: a tight set doesn't erase a genre clash, and a
// perfect fit doesn't hide a sloppy set. Pure and deterministic. Not part of any frozen
// generator version: review tuning can change without changing a song.

import type { Plan, StyleId } from './types.mjs';

/** Style as a point on four axes (0 to 1). Designers tune these. */
export const STYLE_AXES: Record<StyleId, { heavy: number; energy: number; polish: number; alt: number }> = {
  punk:  { heavy: 0.6, energy: 0.95, polish: 0.15, alt: 0.6 },
  rock:  { heavy: 0.55, energy: 0.65, polish: 0.5, alt: 0.35 },
  metal: { heavy: 1.0, energy: 0.85, polish: 0.1, alt: 0.3 },
  pop:   { heavy: 0.05, energy: 0.55, polish: 1.0, alt: 0.1 },
  indie: { heavy: 0.3, energy: 0.55, polish: 0.45, alt: 0.95 },
};
/**
 * Distance between styles, 0 (same) to 1 (furthest pair). Derived once from STYLE_AXES
 * (Euclidean distance, scaled by the largest pair) and stored as a table so every device
 * gets exactly the same numbers (no square roots at run time). Regenerate if the axes change.
 */
export const STYLE_DISTANCE: Record<StyleId, Record<StyleId, number>> = {
  punk: { punk: 0, rock: 0.388, metal: 0.377, pop: 0.883, indie: 0.501 },
  rock: { punk: 0.388, rock: 0, metal: 0.469, pop: 0.557, indie: 0.486 },
  metal: { punk: 0.377, rock: 0.469, metal: 0, pop: 1, indie: 0.781 },
  pop: { punk: 0.883, rock: 0.557, metal: 1, pop: 0, indie: 0.768 },
  indie: { punk: 0.501, rock: 0.486, metal: 0.781, pop: 0.768, indie: 0 },
};

export function styleDistance(a: StyleId, b: StyleId): number { return STYLE_DISTANCE[a][b]; }

export interface Venue {
  id: string;
  name: string;
  /** what the crowd came for: style weights summing to about 1 */
  crowd: Partial<Record<StyleId, number>>;
  /** 0 (only wants its scene) to 1 (anything goes). Festivals and pubs are more open than specialist clubs. */
  openness: number;
}

export const VENUES: Venue[] = [
  { id: 'pub', name: 'Local pub', crowd: { rock: 0.3, pop: 0.2, punk: 0.2, indie: 0.2, metal: 0.1 }, openness: 0.8 },
  { id: 'rockClub', name: 'Rock club', crowd: { rock: 0.6, punk: 0.2, metal: 0.2 }, openness: 0.4 },
  { id: 'indieVenue', name: 'Indie venue', crowd: { indie: 0.7, rock: 0.2, punk: 0.1 }, openness: 0.4 },
  { id: 'punkSquat', name: 'Punk squat', crowd: { punk: 0.9, metal: 0.1 }, openness: 0.2 },
  { id: 'metalClub', name: 'Metal club', crowd: { metal: 1 }, openness: 0.1 },
  { id: 'metalFest', name: 'Metal festival', crowd: { metal: 0.8, rock: 0.2 }, openness: 0.55 },
  { id: 'popArena', name: 'Pop arena', crowd: { pop: 0.8, indie: 0.2 }, openness: 0.5 },
];

/** Tuning. Calibrated so a near-flawless pop band at a metal festival tops out at 8/10 (Joe, 6 Dec). */
export const REVIEW = {
  opennessRelief: 0.8,   // how much openness forgives a mismatch
  capK: 7.7,             // review ceiling = 10 - capK * mismatch^2
  crowdLoss: 0.5,        // crowd enthusiasm lost at full mismatch
  techWeight: 0.6,       // final = techWeight * technical + (1 - techWeight) * crowd, then capped
  errorsForZero: 0.25,   // error rate (wrong + missed notes) that scores 0 for playing
};

export interface ReviewInput { plan: Pick<Plan, 'style' | 'stats'>; venue: Venue; /** 0-1, how known the band is; lifts the crowd a little */ fame?: number }
export type ReviewFlag = 'tight' | 'sloppy' | 'homeCrowd' | 'styleMismatch' | 'styleClash' | 'capped' | 'nerves' | 'offNight' | 'greatNight';
export interface Review {
  technicalScore: number;   // 0-10, playing only
  styleFitScore: number;    // 0-10, fit only
  crowdScore: number;       // 0-10, how the room reacted
  reviewCap: number;        // highest review this fit allows
  finalReviewOutOf10: number;
  mismatch: number;         // 0-1 after openness
  flags: ReviewFlag[];
  standout: string | null;  // member id
  weakLink: string | null;  // member id
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export function styleFit(style: StyleId, venue: Venue): { fit: number; mismatch: number } {
  let w = 0, sim = 0;
  for (const [g, wt] of Object.entries(venue.crowd) as Array<[StyleId, number]>) { w += wt; sim += wt * (1 - styleDistance(style, g)); }
  const fit = w ? sim / w : 0;
  const mismatch = clamp((1 - fit) * (1 - REVIEW.opennessRelief * venue.openness), 0, 1);
  return { fit, mismatch };
}

export function reviewGig({ plan, venue, fame = 0 }: ReviewInput): Review {
  const reports = Object.entries(plan.stats);
  let wrong = 0, dropped = 0, ideal = 0;
  for (const [, s] of reports) { wrong += s.wrong; dropped += s.dropped; ideal += s.ideal; }
  const errRate = ideal ? (wrong + dropped) / ideal : 1;
  const technicalScore = clamp(10 * (1 - errRate / REVIEW.errorsForZero), 0, 10);
  const { fit, mismatch } = styleFit(plan.style, venue);
  const styleFitScore = 10 * clamp(1 - mismatch, 0, 1);
  const crowdScore = clamp(technicalScore * (1 - REVIEW.crowdLoss * mismatch) + fame, 0, 10);
  const reviewCap = 10 - REVIEW.capK * mismatch * mismatch;
  const raw = REVIEW.techWeight * technicalScore + (1 - REVIEW.techWeight) * crowdScore;
  const finalReviewOutOf10 = Math.min(reviewCap, raw);

  const flags: ReviewFlag[] = [];
  if (technicalScore >= 8.5) flags.push('tight');
  if (technicalScore < 5) flags.push('sloppy');
  if (mismatch < 0.1 && fit > 0.85) flags.push('homeCrowd');
  if (mismatch >= 0.45) flags.push('styleClash'); else if (mismatch >= 0.2) flags.push('styleMismatch');
  if (raw > reviewCap) flags.push('capped');
  if (reports.some(([, s]) => s.pressure > 0.15)) flags.push('nerves');
  const forms = reports.map(([, s]) => s.form);
  if (forms.length && forms.reduce((a, b) => a + b, 0) / forms.length < -8) flags.push('offNight');
  if (forms.length && forms.reduce((a, b) => a + b, 0) / forms.length > 4) flags.push('greatNight');
  const byEff = [...reports].sort((a, b) => b[1].effectiveSkill - a[1].effectiveSkill || (a[0] < b[0] ? -1 : 1));
  const spread = byEff.length > 1 ? byEff[0][1].effectiveSkill - byEff[byEff.length - 1][1].effectiveSkill : 0;
  return {
    technicalScore: r1(technicalScore), styleFitScore: r1(styleFitScore), crowdScore: r1(crowdScore), reviewCap: r1(reviewCap),
    finalReviewOutOf10: r1(finalReviewOutOf10), mismatch: Math.round(mismatch * 1000) / 1000, flags,
    standout: spread >= 10 ? byEff[0][0] : null, weakLink: spread >= 10 ? byEff[byEff.length - 1][0] : null,
  };
}
