// events.ts -- what happened in a week, as typed events for the week summary (g10 draws the cards).
//
// Events carry numbers and ids, plus content keys for any words. The words themselves live in
// content/en.json (CLAUDE.md rule 8), never here.

import type { BandRole, GameOutcome, GigReviewResult, PromoKind, VideoIdea } from '../state/types';
import type { TourAccounts } from './tour';

/** Step 1: wages, loan interest and overheads, all as positive amounts paid out. */
export interface WageEvent {
  type: 'wage';
  wages: number;
  /** g61: the tour crew's wages, when there's a crew */
  crew?: number;
  loanInterest: number;
  overheads: number;
  total: number;
  cashAfter: number;
}

/** Step 2: a band original is finished and ready to record. */
export interface SongWrittenEvent {
  type: 'songWritten';
  songId: string;
  title: string;
  hookPotential: number;
}

/** Step 2: a studio session the player didn't master went out with its best take at the default mix. */
export interface RecordingMadeEvent {
  type: 'recordingMade';
  recordingId: string;
  songId: string;
  title: string;
  hitPotential: number;
  auto: boolean;
}

/** Step 3: one played gig. */
export interface GigReviewEvent {
  type: 'gigReview';
  bookingId: string;
  venueId: string;
  review: GigReviewResult;
  /** g58: set only on a tour show: where it was, so a good one can lift the old hits (home gigs never do) */
  tourPlace?: string;
}

/** Step 4: a label made an offer for a pitched recording. */
export interface LabelOfferEvent {
  type: 'labelOffer';
  labelId: string;
  recordingId: string;
  title: string;
  advanceCash: number;
  royaltyRate: number;
}

/** Step 4: a label turned a pitched recording down. quoteIndex picks the line from en.json. */
export interface LabelRejectEvent {
  type: 'labelReject';
  labelId: string;
  recordingId: string;
  title: string;
  quoteIndex: number;
}

/** Step 5 (g29): what the online shop sold from the merch stock, and the money it made. */
export interface MerchSaleEvent {
  type: 'merchSale';
  rangeId: string;
  units: number;
  revenue: number;
  /** units left after the sale */
  left: number;
}

/** Step 5 (g58): what the old hits paid this week, all together, and the lift they paid at. */
export interface RoyaltiesEvent {
  type: 'royalties';
  total: number;
  lift: number;
}

/** Step 4: a single went on sale this week. */
export interface ReleaseLiveEvent {
  type: 'releaseLive';
  releaseId: string;
  title: string;
}

/** Step 4: a single's run is over; it takes no more sales after this week. */
export interface ReleaseEndedEvent {
  type: 'releaseEnded';
  releaseId: string;
  title: string;
}

/** Step 4: the label contract ran out. */
export interface DealEndedEvent {
  type: 'dealEnded';
  labelId: string;
  recouped: number;
  advance: number;
}

/** Step 4: the label ran a promo stunt. stuntIndex points into en.labelPromo[labelId]. */
export interface LabelPromoEvent {
  type: 'labelPromo';
  labelId: string;
  stuntIndex: number;
  /** the buzz it would have given (a refused promo gives none) */
  hype: number;
  /** the player said no */
  refused?: boolean;
}

/** Step 4 (g22): a decision was carried out: the player's answer, or its default when nobody answered. */
export interface DecisionResolvedEvent {
  type: 'decisionResolved';
  decisionId: string;
  kind: string;
  choice: string;
  /** nobody answered, so the default happened */
  defaulted: boolean;
  vars?: Record<string, string | number>;
}

/** Step 4 (g15): a promo the band booked for a self-released single was carried out. */
export interface SelfPromoEvent {
  type: 'selfPromo';
  kind: PromoKind;
  releaseId: string;
  title: string;
  /** the buzz it gave */
  hype: number;
  /** a video that took off */
  viral?: boolean;
  /** picks the result line from en.promo.outcomes */
  lineIndex: number;
}

/** Step 4 (g28): an interview the band booked was carried out. lineIndex picks the line from en.press.outcomes[outcome]. */
export interface InterviewEvent {
  type: 'interview';
  outletId: string;
  memberId: string;
  outcome: 'good' | 'flat' | 'disaster' | 'viral';
  /** the buzz it gave (negative for a disaster) */
  hype: number;
  lineIndex: number;
}

/** Hype moved: weekly decay (step 4), or a gig that went well or badly (step 3). */
export interface HypeChangeEvent {
  type: 'hypeChange';
  from: number;
  to: number;
  reason: 'decay' | 'gig' | 'review' | 'label' | 'promo' | 'decision' | 'press' | 'rival' | 'image' | 'video';
}

/** Step 4 (g67): a video is finished. `result`: did it come out badly, about right or well for the money (0, 1, 2). */
export interface VideoDoneEvent {
  type: 'videoDone';
  releaseId: string;
  title: string;
  budget: string;
  idea: VideoIdea;
  result: 0 | 1 | 2;
}

/** Step 5 (g67): a video's first night on HmmTv: its place in the Top 10 (null: outside it) and the hype it brought. */
export interface VideoNightEvent {
  type: 'videoNight';
  releaseId: string;
  title: string;
  idea: VideoIdea;
  place: number | null;
  hype: number;
}

/** Step 5: copies sold this week for one release. */
export interface SaleEvent {
  type: 'sale';
  releaseId: string;
  title: string;
  copies: number;
  /** copies times the price */
  revenue: number;
  /** g09: the band's share of the revenue, how much of that paid back the advance, and the cash that reached the band */
  share?: number;
  recouped?: number;
  paid?: number;
}

/** Step 5: a release moved in, up, down or out of the Top 40. null = not in the chart. */
export interface ChartMoveEvent {
  type: 'chartMove';
  releaseId: string;
  title: string;
  from: number | null;
  to: number | null;
}

/** Step 5: a magazine reviewed a single. lineId points at a songReviews line in en.json. */
export interface MagazineReviewEvent {
  type: 'magazineReview';
  releaseId: string;
  title: string;
  magazineId: string;
  stars: number;
  score: number;
  lineId: string;
  /** the band's hype moved by this much because of the stars */
  hypeDelta: number;
}

/** Step 6: one member's mood changed. reasonKey points into en.json. */
export interface MoodChangeEvent {
  type: 'moodChange';
  memberId: string;
  from: number;
  to: number;
  reasonKey: string;
}

/** Step 6: a member walked out. */
export interface MemberQuitEvent {
  type: 'memberQuit';
  memberId: string;
  name: string;
  reasonKey: string;
  /** g58: a founder's mood as they left */
  mood?: number;
}

/** Step 6: a backstage story. textKey points into en.json. */
export interface GossipEvent {
  type: 'gossip';
  textKey: string;
  memberId?: string;
}

/**
 * Step 6 (g34): the sibling feud. 'cross' is the meter moving into a new state; 'stormOff' and 'back' are a sibling
 * walking out for a week or two and coming home; 'left' is one leaving for good (bandKey names their new band).
 */
export interface FeudEvent {
  type: 'feud';
  kind: 'cross' | 'stormOff' | 'back' | 'left';
  from: number;
  to: number;
  fromState: string;
  toState: string;
  memberId?: string;
  name?: string;
  /** stormOff: the last week they are away */
  untilWeek?: number;
  bandKey?: string;
}

/** Step 5 (g35): a chart battle with the rival band: both had a single in the chart, and who was higher. */
export interface RivalEvent {
  type: 'rival';
  kind: 'battle';
  /** the rival's name this week */
  name: string;
  won: boolean;
  /** each act's best chart place */
  mine: number;
  theirs: number;
  /** the head-to-head after this week */
  wins: number;
  losses: number;
  /** both put out a new single this week */
  clash: boolean;
}

/** Step 7: progress on one scenario objective. */
export interface ObjectiveEvent {
  type: 'objective';
  objectiveId: string;
  progress: number;
  target: number;
  done: boolean;
}

/** g59: a lesson that finished this week. `stage` is how rusty they are afterwards. */
export interface LessonEvent {
  type: 'lesson';
  memberId: string;
  teacherId: string;
  from: number;
  to: number;
  stage: 'veryRusty' | 'halfway' | 'best';
  moodDrop: boolean;
}

/** g65: an advert's week is over (levels that hire by advert): how many wrote in, and how long has it got left (0: it's over). */
export interface AdvertReplyEvent {
  type: 'advertReply';
  role: BandRole;
  placeId: string;
  weeksLeft: number;
  /** g70: 0 is nobody */
  replies: number;
}

/** g59: what a show brought back for the people on stage (levels with lessons). */
export interface ShowPracticeEvent {
  type: 'showPractice';
  bookingId: string;
  venueId: string;
  gains: { memberId: string; from: number; to: number }[];
}

/** Step 3 (g60): a leg of the tour is over: its money line by line, and the whole tour's so far. */
export interface TourMoneyEvent {
  type: 'tourMoney';
  legId: string;
  start: number;
  weeks: number;
  accounts: TourAccounts;
  /** g61: the week the travel was paid (missing from legs booked before it was kept) */
  paidWeek?: number;
  tourTotal: number;
  /** the shows that gave money back, by stop */
  refunds: { stop: number; score: number; amount: number }[];
  /** the stops that were pulled */
  pulled: number[];
}

/** Step 6 (g60): somebody put their back out on tour, and misses the rest of the leg. */
export interface BackOutEvent {
  type: 'backOut';
  memberId: string;
  legId: string;
  /** the week they're home, and fine again */
  homeWeek: number;
  /** how many shows they'll miss */
  misses: number;
}

export type WeekEvent =
  | WageEvent
  | SongWrittenEvent
  | RecordingMadeEvent
  | GigReviewEvent
  | LessonEvent
  | ShowPracticeEvent
  | TourMoneyEvent
  | BackOutEvent
  | LabelOfferEvent
  | LabelRejectEvent
  | ReleaseLiveEvent
  | ReleaseEndedEvent
  | DealEndedEvent
  | HypeChangeEvent
  | LabelPromoEvent
  | VideoDoneEvent
  | VideoNightEvent
  | SelfPromoEvent
  | InterviewEvent
  | DecisionResolvedEvent
  | SaleEvent
  | MerchSaleEvent
  | RoyaltiesEvent
  | AdvertReplyEvent
  | ChartMoveEvent
  | MagazineReviewEvent
  | MoodChangeEvent
  | MemberQuitEvent
  | GossipEvent
  | FeudEvent
  | RivalEvent
  | ObjectiveEvent;

export type WeekEventType = WeekEvent['type'];

/** Everything the week summary needs, in the order it happened. */
export interface WeekSummary {
  /** the week that was resolved (the state's week before Advance Week) */
  week: number;
  cashBefore: number;
  cashAfter: number;
  events: WeekEvent[];
  /** set when this week ended the run */
  outcome: GameOutcome | null;
}
