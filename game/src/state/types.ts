// types.ts -- the one serialisable GameState (SPEC-gameplay.md section 5, plus the extras below).
//
// Everything here must survive JSON.stringify/parse unchanged: no undefined, NaN, Infinity, Dates, Maps.
// Music is stored as records only (SongRecord, RecordingRecord), never audio. Those two types come from
// the music system and are imported, never redefined.

import type { SongRecord, RecordingRecord, StyleId, Role } from '@music/gen/types.mts';

export type { SongRecord, RecordingRecord };

export type GenreStyle = StyleId;
export type BandRole = Role;

/** Bumped whenever the saved shape changes. Add a migration in save.ts at the same time. */
export const SAVE_SCHEMA = 2;

export interface BandMember {
  id: string;
  name: string;
  role: BandRole;
  primaryStyle: GenreStyle;
  skill: number;        // 0-100
  starQuality: number;  // 0-100
  ego: number;          // 0-100
  stamina: number;      // 0-100
  mood: number;         // 0-100
  weeklyWage: number;
  traits: string[];
  favoriteGift: string;
  // Added by g05. Optional so older saves stay valid: a missing key means "no". Never written as undefined.
  /** on a rest week: no gigs or studio for them until the week ends (step 6 clears it) */
  resting?: boolean;
  /** skill points off at their next gig (the alcohol gift); cleared once a gig has been played */
  nextGigPenalty?: number;
  /** missed a rehearsal last week, so the Studio has one action fewer this week */
  missedRehearsal?: boolean;
  // Added by g17. Optional so older saves stay valid: a member without them shows their traits only.
  // Added by g27. A locked member can't be fired and never walks out; a missing key means "no".
  locked?: boolean;
  // Added by g58. Optional for the same reason, and only on levels about a band getting back to its best.
  /** how good they used to be, 0-100: shown on the card */
  peakSkill?: number;
  /** a founder can't be fired, but unlike a locked member they can walk out, and that ends the level */
  founder?: boolean;
  /** id of their bio line, from en.members.bios */
  bio?: string;
  /** id of their quirk, from en.members.quirks */
  quirk?: string;
  /** id of their quote, from en.members.quotes (each has a happy, neutral and fed-up version) */
  quote?: string;
  /** skill points on at this week's gig: a party animal who is buzzing after a big night (step 6 sets and clears it) */
  nextGigBoost?: number;
}

export interface Band {
  name: string;
  style: GenreStyle;
  members: BandMember[];
  hype: number;       // 0-100
  chemistry: number;  // 0-1, as the music system expects
}

export interface Release {
  id: string;
  recordingIds: string[];
  type: 'single' | 'album';
  title: string;
  labelId: string;
  coverAppeal: number;   // 0-100
  releaseWeek: number;
  totalSales: number;
  weeklySales: number;
  peakChartPos: number | null;
  currentChartPos: number | null;
  hype: number;          // 0-100
  // Added by g07. Optional so older saves stay valid. Releases the slice makes always have them.
  /** the last week the single is out and selling (releaseWeek plus its chart life, 6-10 weeks) */
  lastWeek?: number;
  /** the share of sales revenue the band keeps: the label's cut, or 1 for a self-release */
  royaltyRate?: number;
  /** passive promo points a week; g09 turns them into the label marketing multiplier */
  marketingSupport?: number;
  // Added by g09, optional for the same reason.
  /** what the magazines said about it, in the order they said it */
  reviews?: SingleReview[];
  // Added by g15, optional for the same reason.
  /** extra radio airplay from a local radio session: units a week, for the weeks fromWeek to untilWeek (both included) */
  radioBoost?: { units: number; fromWeek: number; untilWeek: number };
  // Added by g41, optional for the same reason.
  /** the self-promotion options already used for this single (each can be used once) */
  promoUsed?: PromoKind[];
  // Added by g42, optional for the same reason. A single with no curve is from an older save: it keeps the old
  // decay and its fixed lastWeek. A single with a curve has no lastWeek until its sales tail off.
  /** which life curve the single follows, chosen once when it is scheduled */
  curve?: ChartCurve;
  /** copies sold in each week on sale, first week first */
  salesByWeek?: number[];
}

/** g42: the shape of a single's life on sale. */
export type ChartCurve = 'grower' | 'bigLaunch' | 'sleeper';

/** One magazine's verdict on a single (g09). lineId points at a songReviews line in en.json. */
export interface SingleReview {
  magazineId: string;
  /** the week the review came out */
  week: number;
  /** 0-10, before it was turned into stars */
  score: number;
  /** 1-5 */
  stars: number;
  lineId: string;
}

export interface Venue {
  id: string;
  name: string;
  tier: 'pub' | 'club' | 'theatre' | 'arena' | 'festival';
  capacity: number;
  demand: number;        // 0-1
  baseFee: number;
  ticketSplit: number;   // 0-1
  crowdStyleWeights: Partial<Record<GenreStyle, number>>;
  openness: number;      // 0-1
  /** g52: a seasonal venue is only open from this week (leave out for open from the start) */
  fromWeek?: number;
  /** g52: ...and until the end of this week (leave out for open to the end) */
  toWeek?: number;
}

export interface GigReviewResult {
  technicalScore: number;      // 0-10
  styleFitScore: number;       // 0-10
  crowdScore: number;          // 0-10
  reviewCap: number;           // 0-10
  finalReviewOutOf10: number;  // 0-10
  attendance: number;
  netProfit: number;
  hypeDelta: number;
  flags: string[];
  standoutMemberId: string;   // '' when nobody stood out
  weakLinkMemberId: string;   // '' when nobody was the weak link
  // Added by g08. Optional so older saves stay valid.
  /** the lead song of the set */
  songId?: string;
  /** the ticket price the player set */
  price?: number;
  /** the venue's flat fee, the band's share of the door, merch sold, and what the night cost */
  fee?: number;
  ticketIncome?: number;
  merch?: number;
  costs?: number;
  /** the line from en.json's reviewHeadlines (or a tour's own reports, in the level's text file) */
  headlineId?: string;
  /** g60: ticket money given back after a bad tour show; already taken off netProfit */
  refund?: number;
}

// ---- Extras beyond section 5 ----

/** The places a player spends actions. Matches the tab bar. */
export const HUBS = ['band', 'studio', 'release', 'gigs', 'prFixer'] as const;
export type Hub = (typeof HUBS)[number];

export interface LabelDeal {
  labelId: string;
  signedWeek: number;
  advance: number;
  royaltyRate: number;   // 0-1
  weeksLeft: number;
  // Added by g07, optional for the same reason.
  /** the recording this deal was signed for; only that single goes out through the label */
  recordingId?: string;
  marketingSupport?: number;
  /** how much of the advance the band's royalties have paid back so far */
  recouped?: number;
  // Added by g43, optional so older saves keep their one-release deals.
  /** how many releases the deal covers (missing: one) */
  releasesAllowed?: number;
  /** how many have gone out through the label so far */
  releasesUsed?: number;
}

// ---- Labels (added by g07; every field optional on GameState so older saves stay valid) ----

/** A recording pitched to all the labels. It is answered when the week ends. */
export interface LabelPitch {
  id: string;
  recordingId: string;
  week: number;
}

/** A label's offer. It can be signed from fromWeek to expiresWeek, both included. */
export interface LabelOffer {
  id: string;
  labelId: string;
  recordingId: string;
  fromWeek: number;
  expiresWeek: number;
  advanceCash: number;
  royaltyRate: number;   // 0-1
  marketingSupport: number;
  /** majors only: which note from en.json they attach (flavour only in the slice) */
  creativeControl?: string;
  /** g43: how many releases the deal would cover (missing: one) */
  releases?: number;
}

/** A label saying no. quoteIndex picks the line from en.json. */
export interface LabelRejection {
  id: string;
  labelId: string;
  recordingId: string;
  fromWeek: number;
  expiresWeek: number;
  reason: 'demo' | 'score';
  quoteIndex: number;
}

export interface Market {
  /** people who can be hired right now */
  hirePool: BandMember[];
  /** songs that can be bought */
  songCatalogue: SongRecord[];
}

// ---- Studio (added by g06; every field optional on GameState so older saves stay valid) ----

export type StudioTier = 'garage' | 'indie' | 'pro';
export const MIX_STEMS = ['drums', 'bass', 'guitar', 'keys', 'vocals'] as const;
export type MixStem = (typeof MIX_STEMS)[number];
/** Player fader offsets in dB around the genre default (0 = default). A missing stem is 0. */
export type MixLevels = Partial<Record<MixStem, number>>;

/** What the game knows about a song beyond its music record. */
export interface SongInfo {
  songId: string;
  source: 'licensed' | 'original';
  /** 1-100 */
  hookPotential: number;
  /** the week it was bought or finished */
  week: number;
}

/** A band original being written. It becomes a song when the week before readyWeek is resolved. */
export interface SongWriting {
  id: string;
  title: string;
  seed: number;
  style: GenreStyle;
  hookPotential: number;
  startedWeek: number;
  readyWeek: number;
}

/** One take of a studio session: the frozen recording and how well it was played. */
export interface StudioTake {
  takeId: string;
  record: RecordingRecord;
  /** 0-10, capped by the studio tier */
  technicalScore: number;
}

/** A mastered recording's scores and mix. Keyed by the RecordingRecord id. */
export interface RecordingInfo {
  recordingId: string;
  songId: string;
  bookingId: string;
  studioTier: StudioTier;
  week: number;
  takeId: string;
  technicalScore: number;   // 0-10
  productionScore: number;  // 0-10
  hitPotential: number;     // 0-100
  styleTag: GenreStyle;
  mixLevels: MixLevels;
  /** true when the week ended before the player mastered it, so the best take went out at the default mix */
  auto?: boolean;
}

export interface Booking {
  id: string;
  week: number;
  kind: 'studio' | 'gig';
  /** studio sessions: the song being recorded */
  songId?: string;
  studioTier?: StudioTier;
  /** studio sessions: every take, recorded when the session was booked (g06) */
  takes?: StudioTake[];
  /** studio sessions: the RecordingRecord id once the master is printed (g06) */
  masterId?: string;
  /** gigs: where, and how the night went once played */
  venueId?: string;
  /** gigs: the ticket price the player set (g08) */
  price?: number;
  result?: GigReviewResult;
  /** g36: a festival slot played as a gig: which festival, the slot, and whether it was a last-minute fill-in */
  festival?: { id: string; slot: FestivalSlotId; fillIn?: boolean };
  /** g60: a tour show: which leg, and which of its stops */
  tour?: { leg: string; stop: number };
}

/** g60: the three sizes of room a leg can be booked into (each is also its venue tier). */
export type TourRoomId = 'club' | 'theatre' | 'arena';

/** g60: one leg of a tour, from the week it was booked. Its shows are gig bookings marked `tour`. */
export interface TourLeg {
  /** the leg's id in the level's file */
  id: string;
  /** the first week away, and how many */
  start: number;
  weeks: number;
  room: TourRoomId;
  /** shows a week */
  pace: number;
  /** the travel money paid up front */
  travel: number;
  /** g61: the week it was paid (the week the leg was booked) */
  paidWeek?: number;
  /** the band's wages in the weeks away so far */
  wages: number;
  /** g61: the crew's, on levels with one */
  crewWages?: number;
  /** shows cancelled, and the fee paid for each */
  pulled?: { stop: number; fee: number }[];
  /** members who have put their back out: they miss the rest of the leg */
  out?: string[];
  /** set at the end of its last week */
  done?: true;
}

/** g61: the three crew jobs (sim/crew.ts). */
export type CrewJob = 'manager' | 'sound' | 'roadie';

/** g60: the legs booked so far, in order. Only written once one has been, on levels with a tour. */
export interface TourState { legs: TourLeg[] }

/** g36: the three slots a festival can offer, lowest first. */
export type FestivalSlotId = 'opening' | 'afternoon' | 'headliner';

/**
 * g36: one application to a festival: the slot asked for and the week it went in. `answer` arrives on the festival's
 * decision date: the slot on offer, or null for a no (`low`: not good enough yet; `cheek`: asked for far more than the band is).
 */
export interface FestivalApplication {
  id: string;
  slot: FestivalSlotId;
  week: number;
  answer?: { week: number; slot: FestivalSlotId | null; reason?: 'low' | 'cheek' };
}

/** g36: the festivals the band has applied to, on levels that list festivals. */
export interface FestivalsState {
  applications: FestivalApplication[];
}

export interface ChartEntry {
  releaseId: string;
  title: string;
  position: number;   // 1-40
  weeklySales: number;
  // Added by g09, optional so older saves stay valid. For a rival act the title is the act's name.
  /** first week on the chart, or back after a gap; a plain move is worked out from last week's chart */
  status?: 'new' | 'reentry';
}

export interface Chart {
  thisWeek: ChartEntry[];   // the Top 40, best first
  lastWeek: ChartEntry[];
}

export interface ObjectiveProgress {
  progress: number;
  done: boolean;
}

/** One line per finished week, for the week summary and the history. */
export interface WeekLogEntry {
  week: number;
  cashBefore: number;
  cashAfter: number;
  wagesPaid: number;
  hypeDelta: number;
  notes: string[];
}

/** How a run ended. Set by the week resolver (g03); a game with an outcome takes no more weeks. */
export interface GameOutcome {
  result: 'won' | 'lost';
  cause: 'objective' | 'bankrupt' | 'timeout' | 'bandCollapse' | 'siblingLeft' | 'founderLeft' | 'tourLoss';
  /** the week that was being resolved when it ended */
  week: number;
  /** for a win: which objective did it */
  objectiveId?: string;
  /** g58: for founderLeft: who walked out, and their mood when they did */
  left?: { memberId: string; name: string; mood: number };
}

/** g44: a level's score, worked out once when it ended and never changed after. Missing on older saves and while playing. */
export interface GameScore {
  total: number;
  breakdown: ScoreBreakdown;
}

/** g44: the parts of a score, before the difficulty multiplier. A loss's chart, cash and margin are already cut. */
export interface ScoreBreakdown {
  /** weeks to spare, wins only */
  weeks: number;
  chart: number;
  cash: number;
  /** objectives beaten by a margin */
  margin: number;
  /** the difficulty multiplier the sum was scaled by */
  multiplier: number;
  /** g53: on a level with trouble, "weeks" counts clean weeks (win or lose), and this is how many there were */
  cleanWeeks?: number;
}

/** Tracks the "band below the minimum size for N weeks running" loss. */
export interface BandCheck {
  /** true once the band has reached the minimum size; before that a small band isn't a collapse */
  formed: boolean;
  weeksShort: number;
}

/** g14: a promo stunt the label has lined up for this week. The player can do it or turn it down; no answer means they do it. */
export interface LabelPromo {
  labelId: string;
  stuntIndex: number;
  hype: number;
  choice?: 'accept' | 'refuse';
}

/** g15: the two ways a self-released single can be pushed. */
export type PromoKind = 'youtube' | 'radio';

/** g15: a promo the player has paid for this week. It is carried out when the week ends. */
export interface PromoBooking {
  id: string;
  kind: PromoKind;
  releaseId: string;
  week: number;
}

/** g29: the merch the band has on order. A new order replaces it, and what was left is written off. */
export interface MerchStock {
  /** the range ordered (an id from tuning.json merch.ranges) */
  rangeId: string;
  /** units in the order, units still on the shelf, units sold from it and the money they made */
  ordered: number;
  stock: number;
  sold: number;
  earned: number;
  orderedWeek: number;
}

/** g28: an interview the player has booked this week. It is carried out when the week ends. */
export interface InterviewBooking {
  id: string;
  outletId: string;
  memberId: string;
  week: number;
}

/**
 * g22: one thing a decision choice does. A small fixed set: cash, band hype, one member's mood, every member's mood
 * (with an optional amount per trait, first match wins), chemistry, a named flag the level can check later, or a
 * seeded chance between two lists of effects.
 */
export type DecisionEffect =
  | { kind: 'cash'; amount: number }
  | { kind: 'hype'; amount: number }
  | { kind: 'mood'; amount: number }
  | { kind: 'moodAll'; amount: number; byTrait?: Record<string, number> }
  | { kind: 'chemistry'; amount: number }
  | { kind: 'flag'; flag: string }
  /** g35: rivalry points with the rival band (a rival stunt answered with a spat, or with kindness) */
  | { kind: 'rivalry'; amount: number }
  | { kind: 'chance'; chance: number; then: DecisionEffect[]; otherwise: DecisionEffect[] };

export interface DecisionChoice {
  id: string;
  effects: DecisionEffect[];
}

/** g46: a welcome letter in the inbox. `id` is the level it belongs to; its words live in that level's text file. */
export interface Letter { id: string; read: boolean }

/** g22: something happened and the player decides what to do. Its words come from en.json decisions[kind]. */
export interface Decision {
  id: string;
  kind: string;
  /** the week it arrived */
  week: number;
  /** the last week to answer in; if that week ends unanswered, the default choice happens */
  answerBy: number;
  /** two or three, with the numbers already filled in, so a save never depends on today's tuning */
  choices: DecisionChoice[];
  defaultChoice: string;
  /** the member a 'mood' effect is about, if any */
  memberId?: string;
  /** values for the {placeholders} in its words */
  vars?: Record<string, string | number>;
  /** the player's answer; they can change it until the week ends */
  answer?: string;
}

/**
 * g34: the sibling feud, on levels that switch it on. One number, 0 to 100, for how the two get on; its states and
 * numbers live in tuning.json "feud". A missing key means the level has no feud (or it hasn't moved yet).
 */
export interface FeudState {
  /** 0-100; reaching tuning feud.leaveAt means one leaves for good */
  level: number;
  /** the two siblings' member ids */
  members: string[];
  /** a sibling who has stormed off: they miss everything up to and including untilWeek, and are back the week after */
  away?: { memberId: string; fromWeek: number; untilWeek: number };
  /** the week peace talks were last held, and the state the meter was in before them */
  talksWeek?: number;
  talksFrom?: string;
  /** the last week the meter crossed into a new state (the brief strip shows "New" for the week after) */
  crossedWeek?: number;
  /** who has had a gift this week (a gift to both in the same week calms things down) */
  gifts?: { week: number; ids: string[] };
  /** the sibling who left for good, and when */
  left?: { memberId: string; name: string; week: number };
}

/**
 * g53: scandals on a level with `trouble`: who is busy this week (training, an interview or a task keeps them out of
 * the paper) and how many weeks have gone by with nobody in it. Only written on levels with trouble.
 */
export interface TroubleState {
  /** weeks with no scandal so far */
  cleanWeeks: number;
  /** this week's busy members: member id to what they are doing ('train', 'interview' or a task id) */
  busy?: { week: number; by: Record<string, string> };
}

/**
 * g54: rehab, on levels that switch it on. Who is in a bed now (they miss every week up to and including untilWeek and
 * are back the week after), how many stays each member has had (a second stay is a week longer), and who is fresh out:
 * the week they came back and how the effect wears off, copied from the tuning when they came out so a save never
 * depends on today's numbers. Only written once someone has been sent.
 */
export interface RehabState {
  stays: { memberId: string; fromWeek: number; untilWeek: number }[];
  been: Record<string, number>;
  fresh: Record<string, { week: number; start: number; weeks: number }>;
}

/**
 * g35: the rival band, on levels that name one. Which chart act it is, how heated things are (rivalry points, four
 * states in tuning.json "rival"), the head-to-head record and when the last stunt was. Only written once the rivalry
 * has something to remember; a missing key means a fresh rivalry.
 */
export interface RivalState {
  /** the id of the chart act (tuning.json rivals) that is the rival */
  actId: string;
  /** rivalry points; the states start at tuning rival.states[n].from */
  level: number;
  wins: number;
  losses: number;
  /** weeks lost in a row (a win or a week with no battle resets it) */
  run: number;
  /** the last week a stunt arrived */
  lastStunt?: number;
}

/**
 * g59: lessons booked, on levels that switch them on. Only this week's bookings count; older ones are dropped at the
 * next booking. Only written once a lesson has been booked.
 */
export interface LessonsState {
  booked: { memberId: string; teacherId: string; week: number }[];
}

/**
 * g58: the old hits' lift, on levels with a back catalogue: every old hit pays its royalty times `lift`. The songs and
 * their royalties stay in the level's own file.
 */
export interface CatalogueState {
  /** 1 or more */
  lift: number;
  /** the lift the week before, so the screens can say which way it is going */
  lastLift: number;
  /** the last tour show that lifted it */
  liftedBy?: { place: string; score: number; week: number };
}

/** g65: an advert for one job, in one place. It runs until weeksLeft is 0 or the job is filled. */
export interface Advert {
  id: string;
  role: BandRole;
  /** where it went: a place in tuning.json "adverts" */
  placeId: string;
  /** the week it was placed */
  week: number;
  weeksLeft: number;
  /** nobody wrote in last week */
  quiet?: true;
}

/** g65: somebody who answered an advert. They can be taken on in `week`; after that they've joined another band. */
export interface Applicant {
  /** exactly who joins if they're taken on (the member's id is the applicant's id too) */
  member: BandMember;
  placeId: string;
  week: number;
  /** id of their letter, from the level's text file */
  letter?: string;
}

/** g65: adverts and who has answered them, on levels that hire by advert. Only written once one has been placed. */
export interface AdvertsState {
  running: Advert[];
  applicants: Applicant[];
  /** ids of the letters already sent, so nobody sends the same one twice until they run out */
  seen: string[];
  /** g72: taken on while the band was away on tour: they join, and are paid, once it's home. Only written when there is somebody. */
  joining?: BandMember[];
}

/** g66: the band's look, on levels with Image. */
export interface ImageState {
  /** 0 to 100 */
  value: number;
  /** id of the look in tuning.json "image" */
  look: string;
}

/** How forgiving the game is. Picked on the new-game screen; a missing value means normal. */
export type Difficulty = 'easy' | 'normal' | 'hard';

/** g67: what happens in a music video: they play the song, a story, or something nobody understands. */
export type VideoIdea = 'play' | 'story' | 'odd';

/** g67: the one video a single can have, on levels with HmmTv. */
export interface SingleVideo {
  releaseId: string;
  /** who made it: a budget in tuning.json "videos" */
  budget: string;
  idea: VideoIdea;
  /** the week it was paid for; it is on air from the next */
  madeWeek: number;
  /** the band's Image that week, kept for good */
  image: number;
  /** 0-100, both set when the week it was filmed in ends and never changed after */
  quality?: number;
  strength?: number;
  /** its best place in HmmTv's Top 10; missing until it has had one */
  peak?: number;
  /** units it adds to the single's sales, in this one week */
  boost?: { units: number; week: number };
}

export interface GameState {
  saveSchema: number;
  scenarioId: string;
  week: number;
  cash: number;
  /** the game's one master seed; every random draw is stream(seed, week, purpose, id) */
  seed: number;
  band: Band;
  market: Market;
  songs: SongRecord[];
  recordings: RecordingRecord[];
  releases: Release[];
  labelDeal: LabelDeal | null;
  bookings: Booking[];
  chart: Chart;
  objectives: Record<string, ObjectiveProgress>;
  log: WeekLogEntry[];
  actionsLeft: Record<Hub, number>;
  // Added by g03. Optional so schema-1 saves stay valid: a missing key means "still playing" and
  // "band not formed yet". Never written as undefined.
  outcome?: GameOutcome;
  /** g44: set in the same step as the outcome */
  score?: GameScore;
  /** g45: the player chose to keep playing after the level ended. No objectives, no week limit; the score stays as it was. */
  freePlay?: boolean;
  bandCheck?: BandCheck;
  // Added by g06, optional for the same reason.
  songInfo?: Record<string, SongInfo>;
  writing?: SongWriting[];
  recordingInfo?: Record<string, RecordingInfo>;
  // Added by g07, optional for the same reason.
  pitches?: LabelPitch[];
  offers?: LabelOffer[];
  rejections?: LabelRejection[];
  // Added by g13, optional for the same reason: a missing key means normal.
  difficulty?: Difficulty;
  // Added by g14, optional for the same reason: the last week with a gig, a release or a label promo.
  lastActiveWeek?: number;
  promo?: LabelPromo;
  // Added by g15, optional for the same reason: self-release promo booked this week and not yet carried out.
  promoQueue?: PromoBooking[];
  // Added by g22, optional for the same reason: decisions waiting for an answer, and the flags answers have set.
  decisions?: Decision[];
  decisionFlags?: Record<string, boolean>;
  // Added by g28, optional for the same reason: interviews booked this week and not yet carried out.
  pressQueue?: InterviewBooking[];
  // Added by g41, optional for the same reason: outlet id to the week it can be used again.
  pressRestUntil?: Record<string, number>;
  // Added by g29, optional for the same reason: the merch range on order, and what is left of it.
  merch?: MerchStock;
  // Added by g32, optional for the same reason: backstage event id to the last week it fired (for cooldowns).
  eventsSeen?: Record<string, number>;
  // Added by g34, optional for the same reason: the sibling feud meter, on levels that have one.
  feud?: FeudState;
  // Added by g35, optional for the same reason: the rival band, on levels that name one.
  rival?: RivalState;
  // Added by g36, optional for the same reason: festival applications and their answers, on levels that list festivals.
  festivals?: FestivalsState;
  // Added by g46, optional for the same reason: welcome letters in the inbox (the words come from the level's text file).
  letters?: Letter[];
  // Added by g53, optional for the same reason: scandals and tasks, on levels with trouble.
  trouble?: TroubleState;
  // Added by g54, optional for the same reason: rehab, on levels that switch it on.
  rehab?: RehabState;
  // Added by g58, optional for the same reason: how the old hits are doing, on levels with a back catalogue.
  catalogue?: CatalogueState;
  // Added by g59, optional for the same reason: lessons booked, on levels with lessons.
  lessons?: LessonsState;
  // Added by g60, optional for the same reason: the tour's legs, on levels with one.
  tour?: TourState;
  // Added by g61, optional for the same reason: who is on the crew, on levels with one.
  crew?: CrewJob[];
  // Added by g65, optional for the same reason: adverts and applicants, on levels that hire by advert.
  adverts?: AdvertsState;
  // Added by g66, optional for the same reason: the look, on levels with Image. Only written once one has been chosen.
  image?: ImageState;
  // Added by g67, optional for the same reason: the band's videos, on levels with HmmTv. Only written once one has been paid for.
  videos?: { made: SingleVideo[] };
}
