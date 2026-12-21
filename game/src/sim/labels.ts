// labels.ts -- pitching a recording to the labels, their offers and signing a deal (SPEC-gameplay.md 4.3).
//
// Pitching uses a Release action and is answered when the week ends, so the offers are on the table the
// next week. Every label scores the recording on style match, band buzz and demo quality; a score that is
// too low (or a demo that is too rough) is a polite no. Signing pays the advance now and the band's share
// of the sales pays it back before any royalty reaches the band's pocket.
//
// Everything here is pure: (state, args, rules) in, new state (or a refusal) out. No DOM, no audio, no
// clock, and every random draw comes from state/rng.ts. Numbers come from tuning.json and words from
// en.json, through LabelRules.

import { styleDistance } from '@music/gen/review.mts';
import tuningJson from '../content/tuning.json';
import enJson from '../content/en.json';
import type {
  Decision, GameState, GenreStyle, LabelDeal, LabelPromo, LabelOffer, LabelPitch, LabelRejection, RecordingInfo,
} from '../state/types';
import { intIn, streamFor } from '../state/rng';
import type { WeekEvent } from './events';
import { BAND_RULES } from './band';
import { addDecision, applyDecision, createDecision, isDue } from './decisions';

// ---- Rules (tuning.json + en.json) ----

export interface LabelTuning {
  tier: 'indie' | 'mid' | 'major';
  advanceBase: number;
  advancePerHype: number;
  /** the best cut the label ever offers; a recording that wins the label over completely gets this */
  royaltyRate: number;
  /** the worst cut it will offer */
  royaltyMin: number;
  marketingSupport: number;
  /** on a 0-10 scale: the recording's hit potential divided by ten */
  minDemoQuality: number;
  styleBonus: GenreStyle[];
  /** majors only: the notes they may attach */
  creativeControl?: string[];
  /** g14: the promo stunt it may run each week while it holds the contract */
  promo?: { chance: number; hype: number; refuseHype: number };
}

export interface LabelRules {
  /** in the order the screen lists them */
  ids: string[];
  labels: Record<string, LabelTuning>;
  names: Record<string, string>;
  weights: { styleMatch: number; bandBuzz: number; demoQuality: number };
  /** below this overall score a label says no */
  minScore: number;
  advanceScale: { min: number; max: number };
  offerLifeWeeks: number;
  dealWeeks: number;
  /** how many rejection quotes each label has in en.json */
  quoteCount: Record<string, number>;
  /** g14: mood change per member for a promo; sellouts don't mind, purists take double */
  promoMood: { default: number; sellout: number; purist: number };
  /** how many stunts each label has in en.json */
  stuntCount: Record<string, number>;
  /** g43: a label that loves a recording may offer a deal covering two or three releases */
  multiRelease: { twoAt: number; threeAt: number; advancePerExtra: number };
  /** g43: mood each member loses every week the band is signed, by label tier; trait scales (purists double, sellouts none) */
  blues: { perWeek: Record<LabelTuning['tier'], number>; traitScale: Record<string, number> };
}

interface TuningShape {
  labels: Record<string, unknown> & {
    offerWeights: LabelRules['weights'];
    minScore: number;
    advanceScale: LabelRules['advanceScale'];
    offerLifeWeeks: number;
    dealWeeks: number;
    promoMood?: LabelRules['promoMood'];
    multiRelease?: LabelRules['multiRelease'];
    blues?: LabelRules['blues'];
  };
}
interface EnShape {
  labels: { id: string; name: string }[];
  release: { rejections: Record<string, string[]> };
  labelPromo?: Record<string, string[]>;
}

export function labelRulesFrom(t: TuningShape, e: EnShape): LabelRules {
  const ids = e.labels.map((l) => l.id);
  const labels: Record<string, LabelTuning> = {};
  const names: Record<string, string> = {};
  const quoteCount: Record<string, number> = {};
  const stuntCount: Record<string, number> = {};
  for (const l of e.labels) {
    labels[l.id] = t.labels[l.id] as LabelTuning;
    names[l.id] = l.name;
    quoteCount[l.id] = e.release.rejections[l.id]?.length ?? 0;
    stuntCount[l.id] = e.labelPromo?.[l.id]?.length ?? 0;
  }
  const { offerWeights, minScore, advanceScale, offerLifeWeeks, dealWeeks } = t.labels;
  return { ids, labels, names, weights: offerWeights, minScore, advanceScale, offerLifeWeeks, dealWeeks, quoteCount, stuntCount, promoMood: t.labels.promoMood ?? { default: -4, sellout: 0, purist: -8 },
    multiRelease: t.labels.multiRelease ?? { twoAt: 2, threeAt: 2, advancePerExtra: 0 },
    blues: t.labels.blues ?? { perWeek: { indie: 0, mid: 0, major: 0 }, traitScale: {} } };
}

export const LABEL_RULES: LabelRules = labelRulesFrom(tuningJson as unknown as TuningShape, enJson as unknown as EnShape);

// ---- Small helpers ----

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const round2 = (x: number): number => Math.round(x * 100) / 100;

export type LabelRefusal =
  | 'noActions' | 'noRecording' | 'alreadyPitched' | 'released' | 'hasDeal'
  | 'noOffer' | 'noPromo' | 'dealActive' | 'badLead' | 'gameOver';

export interface LabelResult {
  state: GameState;
  error: LabelRefusal | null;
}

const refuse = (s: GameState, error: LabelRefusal): LabelResult => ({ state: s, error });
const ok = (s: GameState): LabelResult => ({ state: s, error: null });

/** Release-tab actions the player can still spend this week. */
export const releaseActionsLeft = (s: GameState): number => s.actionsLeft.release;

// ---- The offer maths ----

export interface OfferInput {
  /** the recording's style tag */
  style: GenreStyle;
  /** 0-100 */
  hype: number;
  /** 0-100 */
  hitPotential: number;
}

/** 0-1: 1 for a style the label loves, less the further the recording is from its nearest favourite. */
export function styleMatch(style: GenreStyle, label: LabelTuning): number {
  const nearest = label.styleBonus.reduce((best, fav) => Math.min(best, styleDistance(style, fav)), 1);
  return 1 - nearest;
}

export interface LabelScore {
  styleMatch: number;
  /** 0-1 */
  bandBuzz: number;
  /** 0-10 */
  demoQuality: number;
  /** 0-1, the weighted mix of the three */
  score: number;
}

export function scoreFor(label: LabelTuning, input: OfferInput, rules: LabelRules = LABEL_RULES): LabelScore {
  const w = rules.weights;
  const match = styleMatch(input.style, label);
  const buzz = clamp(input.hype, 0, 100) / 100;
  const demo = clamp(input.hitPotential, 0, 100) / 10;
  const score = w.styleMatch * match + w.bandBuzz * buzz + w.demoQuality * (demo / 10);
  return { styleMatch: match, bandBuzz: buzz, demoQuality: demo, score: clamp(score, 0, 1) };
}

export type Verdict =
  | { kind: 'offer'; advanceCash: number; royaltyRate: number; marketingSupport: number; score: number; releases: number }
  | { kind: 'reject'; reason: 'demo' | 'score'; score: number };

/**
 * What one label makes of one recording. The advance grows with band hype and with how well the
 * recording suits the label; the cut is better the more the label wants it. No randomness.
 */
export function evaluate(labelId: string, input: OfferInput, rules: LabelRules = LABEL_RULES): Verdict {
  const label = rules.labels[labelId];
  const sc = scoreFor(label, input, rules);
  if (sc.demoQuality < label.minDemoQuality) return { kind: 'reject', reason: 'demo', score: sc.score };
  if (sc.score < rules.minScore) return { kind: 'reject', reason: 'score', score: sc.score };
  const scale = rules.advanceScale.min + (rules.advanceScale.max - rules.advanceScale.min) * sc.score;
  const releases = releasesFor(sc.score, rules);
  const extra = 1 + rules.multiRelease.advancePerExtra * (releases - 1);
  const advanceCash = Math.round(((label.advanceBase + label.advancePerHype * clamp(input.hype, 0, 100)) * scale * extra) / 10) * 10;
  const royaltyRate = round2(label.royaltyMin + (label.royaltyRate - label.royaltyMin) * sc.score);
  return { kind: 'offer', advanceCash, royaltyRate, marketingSupport: label.marketingSupport, score: sc.score, releases };
}

/** g43: how many releases an offer at this score covers: one, or two or three when the label loves it. */
export function releasesFor(score: number, rules: LabelRules = LABEL_RULES): number {
  if (score >= rules.multiRelease.threeAt) return 3;
  if (score >= rules.multiRelease.twoAt) return 2;
  return 1;
}

// ---- Deals covering several releases (g43) ----

/** How many releases the deal covers; older deals cover one. */
export const dealReleasesAllowed = (d: LabelDeal): number => d.releasesAllowed ?? 1;

/** How many of the deal's releases have gone out through the label. Older saves count the label's singles since signing. */
export function dealReleasesUsed(s: GameState): number {
  const d = s.labelDeal;
  if (!d) return 0;
  if (d.releasesUsed !== undefined) return d.releasesUsed;
  return s.releases.filter((r) => r.labelId === d.labelId && r.releaseWeek >= d.signedWeek).length;
}

/** Releases still to come through the label on this deal (0 with no deal). */
export const dealReleasesLeft = (s: GameState): number =>
  s.labelDeal ? Math.max(0, dealReleasesAllowed(s.labelDeal) - dealReleasesUsed(s)) : 0;

/**
 * Can this recording go out through the label? The one the deal was signed for always can. Any other can while
 * there are releases left, keeping one back for the signed recording if it hasn't gone out yet.
 */
export function canReleaseThroughLabel(s: GameState, recordingId: string): boolean {
  const d = s.labelDeal;
  if (!d) return false;
  if (d.recordingId === recordingId) return true;
  const signedPending = d.recordingId !== undefined && !releaseOf(s, d.recordingId);
  return dealReleasesLeft(s) > (signedPending ? 1 : 0);
}

/** One of the deal's releases is used. */
export function useDealRelease(s: GameState): GameState {
  if (!s.labelDeal) return s;
  return { ...s, labelDeal: { ...s.labelDeal, releasesUsed: dealReleasesUsed(s) + 1 } };
}

// ---- Looking things up ----

export const recordingTitle = (s: GameState, recordingId: string): string => {
  const info = s.recordingInfo?.[recordingId];
  return s.songs.find((x) => x.id === info?.songId)?.title ?? recordingId;
};

/** Every release (scheduled, live or finished) that went out with this recording. */
export const releaseOf = (s: GameState, recordingId: string) => s.releases.find((r) => r.recordingIds.includes(recordingId));

const hasReplies = (s: GameState, recordingId: string): boolean =>
  (s.offers ?? []).some((o) => o.recordingId === recordingId) || (s.rejections ?? []).some((r) => r.recordingId === recordingId);

export const isPitched = (s: GameState, recordingId: string): boolean =>
  (s.pitches ?? []).some((p) => p.recordingId === recordingId);

/** Offers the player can sign this week. */
export const openOffers = (s: GameState): LabelOffer[] =>
  (s.offers ?? []).filter((o) => o.fromWeek <= s.week && s.week <= o.expiresWeek);

// ---- Pitching ----

/** Why this recording can't be pitched now, or null. Cheap: the screen asks it for every row. */
export function pitchRefusal(s: GameState, recordingId: string): LabelRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!s.recordingInfo?.[recordingId]) return 'noRecording';
  if (releaseOf(s, recordingId)) return 'released';
  if (s.labelDeal?.recordingId === recordingId) return 'hasDeal';
  if (isPitched(s, recordingId) || hasReplies(s, recordingId)) return 'alreadyPitched';
  if (releaseActionsLeft(s) < 1) return 'noActions';
  return null;
}

/** Pitch a mastered recording to all the labels. Uses a Release action; the answers come when the week ends. */
export function pitchRecording(s: GameState, a: { recordingId: string }): LabelResult {
  const why = pitchRefusal(s, a.recordingId);
  if (why) return refuse(s, why);
  const n = (s.pitches ?? []).length + (s.offers ?? []).length + (s.rejections ?? []).length + s.releases.length + 1;
  const pitch: LabelPitch = { id: `pitch-w${s.week}-${n}`, recordingId: a.recordingId, week: s.week };
  return ok({
    ...s,
    actionsLeft: { ...s.actionsLeft, release: s.actionsLeft.release - 1 },
    pitches: [...(s.pitches ?? []), pitch],
  });
}

// ---- The week step ----

/** Offers and rejections nobody answered in time go away. Called while resolving the state's current week. */
export function expireReplies(s: GameState): GameState {
  const next = s.week + 1;
  const offers = (s.offers ?? []).filter((o) => o.expiresWeek >= next);
  const rejections = (s.rejections ?? []).filter((r) => r.expiresWeek >= next);
  if (offers.length === (s.offers ?? []).length && rejections.length === (s.rejections ?? []).length) return s;
  return { ...s, offers, rejections };
}

/**
 * Every pitch made this week is answered by all the labels, to be read next week. A label with an offer
 * also picks, for the majors, a note about creative control. All draws come from streamFor.
 */
export function answerPitches(s: GameState, rules: LabelRules = LABEL_RULES): { state: GameState; events: WeekEvent[] } {
  const pitches = s.pitches ?? [];
  if (pitches.length === 0) return { state: s, events: [] };

  const events: WeekEvent[] = [];
  const offers = [...(s.offers ?? [])];
  const rejections = [...(s.rejections ?? [])];
  const fromWeek = s.week + 1;
  const expiresWeek = fromWeek + rules.offerLifeWeeks - 1;

  for (const p of pitches) {
    const info: RecordingInfo | undefined = s.recordingInfo?.[p.recordingId];
    if (!info) continue;
    const title = recordingTitle(s, p.recordingId);
    const input: OfferInput = { style: info.styleTag, hype: s.band.hype, hitPotential: info.hitPotential };
    for (const labelId of rules.ids) {
      const verdict = evaluate(labelId, input, rules);
      const id = `${p.id}-${labelId}`;
      const r = streamFor(s, 'label-reply', id);
      if (verdict.kind === 'offer') {
        const notes = rules.labels[labelId].creativeControl ?? [];
        const offer: LabelOffer = {
          id, labelId, recordingId: p.recordingId, fromWeek, expiresWeek,
          advanceCash: verdict.advanceCash, royaltyRate: verdict.royaltyRate, marketingSupport: verdict.marketingSupport,
          ...(verdict.releases > 1 ? { releases: verdict.releases } : {}),
          ...(notes.length > 0 ? { creativeControl: notes[intIn(r, 0, notes.length - 1)] } : {}),
        };
        offers.push(offer);
        events.push({ type: 'labelOffer', labelId, recordingId: p.recordingId, title, advanceCash: offer.advanceCash, royaltyRate: offer.royaltyRate });
      } else {
        const rejection: LabelRejection = {
          id, labelId, recordingId: p.recordingId, fromWeek, expiresWeek, reason: verdict.reason,
          quoteIndex: intIn(r, 0, Math.max(0, rules.quoteCount[labelId] - 1)),
        };
        rejections.push(rejection);
        events.push({ type: 'labelReject', labelId, recordingId: p.recordingId, title, quoteIndex: rejection.quoteIndex });
      }
    }
  }
  return { state: { ...s, pitches: [], offers, rejections }, events };
}

/**
 * One week of the contract goes by; when it runs out the label lets you go (what is still unpaid is written off).
 * g43: a deal that covers several releases also ends once they have all gone out and finished selling.
 * One-release deals (and older saves) run their weeks as before.
 */
export function tickDeal(s: GameState): { state: GameState; events: WeekEvent[] } {
  const deal = s.labelDeal;
  if (!deal) return { state: s, events: [] };
  const usedUp = dealReleasesAllowed(deal) > 1 && dealReleasesUsed(s) >= dealReleasesAllowed(deal)
    && !s.releases.some((r) => r.labelId === deal.labelId && r.releaseWeek >= deal.signedWeek
      && (r.lastWeek === undefined || r.lastWeek > s.week));
  if (deal.weeksLeft > 1 && !usedUp) return { state: { ...s, labelDeal: { ...deal, weeksLeft: deal.weeksLeft - 1 } }, events: [] };
  return {
    state: { ...s, labelDeal: null },
    events: [{ type: 'dealEnded', labelId: deal.labelId, recouped: deal.recouped ?? 0, advance: deal.advance }],
  };
}

// ---- Label promo (g14) ----

/** Where a member's mood goes for being dragged to a promo: sellouts shrug, purists suffer twice. */
export function promoMoodFor(traits: readonly string[], rules: LabelRules = LABEL_RULES): number {
  if (traits.includes('sellout')) return rules.promoMood.sellout;
  if (traits.includes('purist')) return rules.promoMood.purist;
  return rules.promoMood.default;
}

/**
 * While a deal is active the label may line up a promo stunt for next week: a roll each week from
 * streamFor(state, 'label-promo', dealId). Returns the stunt, or null for a quiet week.
 */
export function rollPromo(s: GameState, rules: LabelRules = LABEL_RULES): LabelPromo | null {
  const deal = s.labelDeal;
  const promo = deal ? rules.labels[deal.labelId]?.promo : undefined;
  if (!deal || !promo) return null;
  const r = streamFor(s, 'label-promo', `${deal.labelId}-${deal.signedWeek}`);
  if (r() >= promo.chance) return null;
  const stuntIndex = intIn(r, 0, Math.max(0, (rules.stuntCount[deal.labelId] ?? 1) - 1));
  return { labelId: deal.labelId, stuntIndex, hype: promo.hype };
}

/** g22: the label promo as an inbox decision, to be answered in `week`. Same stunts and numbers as g14; doing it is the default. */
export function promoDecision(p: LabelPromo, week: number, rules: LabelRules = LABEL_RULES): Decision {
  const refuseHype = rules.labels[p.labelId]?.promo?.refuseHype ?? 0;
  const stunt = (enJson.labelPromo as Record<string, string[]>)[p.labelId]?.[p.stuntIndex] ?? '';
  const d = createDecision({ week }, {
    kind: 'labelPromo', id: `labelPromo-${week}`, params: { hype: p.hype, refuseHype: -refuseHype },
    vars: { label: rules.names[p.labelId] ?? p.labelId, stunt, labelId: p.labelId, stuntIndex: p.stuntIndex, hype: p.hype },
  });
  return p.choice ? { ...d, answer: p.choice } : d;
}

/** g22: an older save with a promo waiting in the old `promo` field gets it moved into the inbox. */
export function liftLegacyPromo(s: GameState, rules: LabelRules = LABEL_RULES): GameState {
  if (!s.promo) return s;
  const { promo, ...rest } = s;
  return addDecision(rest, promoDecision(promo, s.week, rules));
}

/**
 * End of week: carry out the label promo waiting in the inbox. Doing it builds buzz and costs every member mood
 * (sellouts shrug, purists take double); turning it down costs the band some buzz instead. No answer counts as doing it.
 */
export function resolvePromo(start: GameState, rules: LabelRules = LABEL_RULES): { state: GameState; events: WeekEvent[]; active: boolean } {
  const s = liftLegacyPromo(start, rules);
  const due = (s.decisions ?? []).filter((d) => d.kind === 'labelPromo' && isDue(s, d));
  if (due.length === 0) return { state: s, events: [], active: false };
  const left = (s.decisions ?? []).filter((d) => !due.includes(d));
  let state: GameState = { ...s, decisions: left };
  if (left.length === 0) { const { decisions: _gone, ...rest } = state; state = rest; }
  const events: WeekEvent[] = [];
  let active = false;
  for (const d of due) {
    const v = d.vars ?? {};
    const labelId = String(v.labelId); const stuntIndex = Number(v.stuntIndex);
    const refused = (d.answer ?? d.defaultChoice) === 'refuse';
    events.push(refused
      ? { type: 'labelPromo', labelId, stuntIndex, hype: 0, refused: true }
      : { type: 'labelPromo', labelId, stuntIndex, hype: Number(v.hype) });
    const done = applyDecision(state, d, refused ? 'refuse' : 'accept', { hypeReason: 'label', moodReasonKey: 'band.moodReason.labelPromo' });
    state = done.state;
    events.push(...done.events);
    active = active || !refused;
  }
  return { state, events, active };
}

// ---- Big-label blues (g43) ----

/** Mood a member loses this week for being signed to a label of this tier. Purists feel it twice, sellouts not at all. */
export function bluesFor(tier: LabelTuning['tier'], traits: readonly string[], rules: LabelRules = LABEL_RULES): number {
  let n = rules.blues.perWeek[tier] ?? 0;
  for (const t of traits) if (rules.blues.traitScale[t] !== undefined) n *= rules.blues.traitScale[t];
  return n;
}

/** The tier of the label the band is signed to, or null. */
export const signedTier = (s: GameState, rules: LabelRules = LABEL_RULES): LabelTuning['tier'] | null =>
  (s.labelDeal ? rules.labels[s.labelDeal.labelId]?.tier ?? null : null);

// ---- Signing ----

/** Why this offer can't be signed, or null. */
export function signRefusal(s: GameState, offerId: string): LabelRefusal | null {
  if (s.outcome) return 'gameOver';
  const offer = openOffers(s).find((o) => o.id === offerId);
  if (!offer) return 'noOffer';
  if (s.labelDeal) return 'dealActive';
  if (releaseOf(s, offer.recordingId)) return 'released';
  return null;
}

/**
 * Take one offer: the advance is paid now, the other offers for that recording are withdrawn, and the
 * contract runs for the deal length. Signing is free (no action).
 */
export function signOffer(s: GameState, a: { offerId: string }, rules: LabelRules = LABEL_RULES): LabelResult {
  const why = signRefusal(s, a.offerId);
  if (why) return refuse(s, why);
  const offer = openOffers(s).find((o) => o.id === a.offerId)!;
  const deal: LabelDeal = {
    labelId: offer.labelId, signedWeek: s.week, advance: offer.advanceCash, royaltyRate: offer.royaltyRate,
    weeksLeft: rules.dealWeeks, recordingId: offer.recordingId, marketingSupport: offer.marketingSupport, recouped: 0,
    releasesAllowed: offer.releases ?? 1, releasesUsed: 0,
  };
  return ok({
    ...s,
    cash: s.cash + offer.advanceCash,
    labelDeal: deal,
    offers: (s.offers ?? []).filter((o) => o.recordingId !== offer.recordingId),
    rejections: (s.rejections ?? []).filter((r) => r.recordingId !== offer.recordingId),
  });
}

/**
 * g48: turn an offer down from the inbox. It just goes, exactly as if it had run out; nothing else changes. Leaving
 * it alone does the same when its week ends, so "Turn down" is what happens if the player ignores it.
 */
export function declineOffer(s: GameState, a: { offerId: string }): LabelResult {
  if (s.outcome) return refuse(s, 'gameOver');
  if (!openOffers(s).some((o) => o.id === a.offerId)) return refuse(s, 'noOffer');
  return ok({ ...s, offers: (s.offers ?? []).filter((o) => o.id !== a.offerId) });
}

// ---- Royalties and recouping ----

export interface RoyaltyResult {
  state: GameState;
  /** the band's share of the sales: the royalty rate for a label release, everything for a self-release */
  share: number;
  /** how much of that share went to paying back the advance */
  recouped: number;
  /** the cash that reached the band's pocket */
  paid: number;
}

/**
 * Pays the band for a release's sales revenue (units sold times price). A self-release keeps all of it. A
 * label release keeps the release's royalty rate, and while the label's advance is unpaid that share goes
 * to paying it back first; only what is left reaches the band's cash. g09 calls this once per release per week.
 */
export function payRoyalty(s: GameState, a: { releaseId: string; revenue: number }): RoyaltyResult {
  const release = s.releases.find((r) => r.id === a.releaseId);
  const none: RoyaltyResult = { state: s, share: 0, recouped: 0, paid: 0 };
  if (!release || !(a.revenue > 0)) return none;

  const rate = release.royaltyRate ?? 1;
  const share = round2(a.revenue * rate);
  const deal = s.labelDeal;
  const owes = deal && release.labelId === deal.labelId ? Math.max(0, deal.advance - (deal.recouped ?? 0)) : 0;
  const recouped = Math.min(share, owes);
  const paid = round2(share - recouped);
  return {
    state: {
      ...s,
      cash: s.cash + paid,
      labelDeal: deal && recouped > 0 ? { ...deal, recouped: round2((deal.recouped ?? 0) + recouped) } : deal,
    },
    share, recouped, paid,
  };
}
