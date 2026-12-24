// promo.ts -- promo a band does for itself (g15): a YouTube video or a local radio session for a single it
// put out without a label. Booking uses a Release action and costs cash now; the result is rolled when the
// week ends (step 4, media and hype) and shows up in the week summary under the net buzz line.
//
// A signed band can't use these: a single that went out through a label has the label's own people for that
// (g14), so only self-releases are allowed.
//
// Everything here is pure: (state, args, rules) in, new state (or a refusal) out. No DOM, no audio, no clock,
// and every random draw comes from state/rng.ts. Numbers come from tuning.json and words from en.json.

import tuningJson from '../content/tuning.json';
import enJson from '../content/en.json';
import type { GameState, PromoBooking, PromoKind, Release } from '../state/types';
import { intIn, streamFor } from '../state/rng';
import type { WeekEvent } from './events';
import { BAND_RULES } from './band';
import { isSelfRelease, releasePhase } from './release';
import { rulesForState } from './difficulty';

// ---- Rules (tuning.json + en.json) ----

export const PROMO_KINDS: readonly PromoKind[] = ['youtube', 'radio'];

export interface PromoRules {
  /** each option can be used once for each single (g41) */
  oncePerSingle: boolean;
  youtube: { cost: number; hypeMin: number; hypeMax: number; viralChance: number; viralHype: number; mood: number };
  radio: { cost: number; hypeMin: number; hypeMax: number; radioUnits: number; boostWeeks: number };
  /** how many result lines en.json has for each outcome */
  lineCount: { youtube: number; youtubeViral: number; radio: number };
}

interface TuningShape {
  promo: Omit<PromoRules, 'lineCount'>;
}
interface EnShape {
  promo: { outcomes: { youtube: string[]; youtubeViral: string[]; radio: string[] } };
}

export function promoRulesFrom(t: TuningShape, e: EnShape): PromoRules {
  const o = e.promo.outcomes;
  return {
    oncePerSingle: t.promo.oncePerSingle,
    youtube: t.promo.youtube,
    radio: t.promo.radio,
    lineCount: { youtube: o.youtube.length, youtubeViral: o.youtubeViral.length, radio: o.radio.length },
  };
}

export const PROMO_RULES: PromoRules = promoRulesFrom(tuningJson as unknown as TuningShape, enJson as unknown as EnShape);

// ---- Small helpers ----

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

export const promoCost = (kind: PromoKind, rules: PromoRules = PROMO_RULES): number => rules[kind].cost;

export type PromoRefusal =
  | 'gameOver' | 'noRelease' | 'notSelfRelease' | 'ended' | 'noActions' | 'noCash' | 'alreadyBooked' | 'alreadyDone' | 'notHere';

export interface PromoResult {
  state: GameState;
  error: PromoRefusal | null;
}

/** Promos paid for this week and not yet carried out. */
export const queuedPromos = (s: GameState): PromoBooking[] => s.promoQueue ?? [];

// ---- Booking ----

/** g67: a level with proper music videos has no YouTube video to make. Local radio is on every level. */
const offered = (s: GameState, kind: PromoKind): boolean => kind !== 'youtube' || !rulesForState(s).videos;

/** Why this promo can't be booked now, or null. Cheap: the screen asks it for every button. */
export function promoRefusal(
  s: GameState, a: { kind: PromoKind; releaseId: string }, rules: PromoRules = PROMO_RULES,
): PromoRefusal | null {
  if (s.outcome) return 'gameOver';
  const release = s.releases.find((r) => r.id === a.releaseId);
  if (!release) return 'noRelease';
  if (!isSelfRelease(release)) return 'notSelfRelease';
  if (!offered(s, a.kind)) return 'notHere';
  if (releasePhase(release, s.week) === 'ended') return 'ended';
  if (rules.oncePerSingle && (release.promoUsed ?? []).includes(a.kind)) return 'alreadyDone';
  if (queuedPromos(s).some((b) => b.kind === a.kind && b.releaseId === a.releaseId)) return 'alreadyBooked';
  if (s.actionsLeft.release < 1) return 'noActions';
  if (s.cash < promoCost(a.kind, rules)) return 'noCash';
  return null;
}

/** Book a promo for a self-released single. Uses a Release action and the cash now; the result comes when the week ends. */
export function bookPromo(
  s: GameState, a: { kind: PromoKind; releaseId: string }, rules: PromoRules = PROMO_RULES,
): PromoResult {
  const why = promoRefusal(s, a, rules);
  if (why) return { state: s, error: why };
  const queue = queuedPromos(s);
  const booking: PromoBooking = { id: `promo-w${s.week}-${queue.length + 1}`, kind: a.kind, releaseId: a.releaseId, week: s.week };
  return {
    state: {
      ...s,
      cash: s.cash - promoCost(a.kind, rules),
      actionsLeft: { ...s.actionsLeft, release: s.actionsLeft.release - 1 },
      releases: s.releases.map((r) => (r.id === a.releaseId ? { ...r, promoUsed: [...(r.promoUsed ?? []), a.kind] } : r)),
      promoQueue: [...queue, booking],
    },
    error: null,
  };
}

export interface PromoOption {
  release: Release;
  kind: PromoKind;
  cost: number;
  /** why it can't be booked right now, or null */
  refusal: PromoRefusal | null;
}

/** Every promo the player could pick for their self-released singles that are still scheduled or on sale. */
export function promoOptions(s: GameState, rules: PromoRules = PROMO_RULES): PromoOption[] {
  const out: PromoOption[] = [];
  for (const release of s.releases) {
    if (!isSelfRelease(release) || releasePhase(release, s.week) === 'ended') continue;
    for (const kind of PROMO_KINDS) {
      if (!offered(s, kind)) continue;
      out.push({ release, kind, cost: promoCost(kind, rules), refusal: promoRefusal(s, { kind, releaseId: release.id }, rules) });
    }
  }
  return out;
}

// ---- The week step ----

/**
 * End of week: carry out every promo that was booked. A video earns a small seeded amount of buzz (rarely a lot)
 * and the band enjoys it; a radio session earns steady buzz and lifts the single's radio airplay for a few weeks.
 * Any promo counts as the band being busy, so hype doesn't start to cool.
 */
export function resolvePromos(
  s: GameState, rules: PromoRules = PROMO_RULES,
): { state: GameState; events: WeekEvent[]; active: boolean } {
  const queue = queuedPromos(s);
  if (queue.length === 0) return { state: s, events: [], active: false };

  const { promoQueue: _done, ...rest } = s;
  let state: GameState = rest;
  const events: WeekEvent[] = [];
  let active = false;

  for (const b of queue) {
    const release = state.releases.find((r) => r.id === b.releaseId);
    if (!release) continue;
    // The draws always come in the same order, so a rule change never shifts the others.
    const r = streamFor(state, 'promo', b.id);
    let hype: number;
    let viral = false;
    let lineIndex: number;
    if (b.kind === 'youtube') {
      const y = rules.youtube;
      viral = r() < y.viralChance;
      const normal = intIn(r, y.hypeMin, y.hypeMax);
      hype = viral ? y.viralHype : normal;
      lineIndex = intIn(r, 0, Math.max(0, (viral ? rules.lineCount.youtubeViral : rules.lineCount.youtube) - 1));
    } else {
      hype = intIn(r, rules.radio.hypeMin, rules.radio.hypeMax);
      lineIndex = intIn(r, 0, Math.max(0, rules.lineCount.radio - 1));
    }

    active = true;
    events.push({ type: 'selfPromo', kind: b.kind, releaseId: release.id, title: release.title, hype, ...(viral ? { viral: true } : {}), lineIndex });

    const from = state.band.hype;
    const to = clamp(from + hype, 0, 100);
    state = { ...state, band: { ...state.band, hype: to } };
    if (to !== from) events.push({ type: 'hypeChange', from, to, reason: 'promo' });

    if (b.kind === 'youtube') {
      const members = state.band.members.map((m) => {
        const mood = clamp(m.mood + rules.youtube.mood, BAND_RULES.mood.min, BAND_RULES.mood.max);
        if (mood === m.mood) return m;
        events.push({ type: 'moodChange', memberId: m.id, from: m.mood, to: mood, reasonKey: 'band.moodReason.selfPromo' });
        return { ...m, mood };
      });
      state = { ...state, band: { ...state.band, members } };
    } else {
      const boost = { units: rules.radio.radioUnits, fromWeek: state.week + 1, untilWeek: state.week + rules.radio.boostWeeks };
      state = { ...state, releases: state.releases.map((x) => (x.id === release.id ? { ...x, radioBoost: boost } : x)) };
    }
  }
  return { state, events, active };
}
