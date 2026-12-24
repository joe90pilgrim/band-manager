// image.ts -- g66: the band's look and its Image, on levels that switch it on in their tuningOverrides
// ("image": { "on": true }; Rags to Riches).
//
// Image runs from 0 to 100 and starts at `start`. It does one thing on its own: hype can't go above
// Image + `headroom`, until Image reaches `noLimitFrom`. A new look sets it afresh, for the whole band at once:
// a stylist, who picks a look that suits the sound, or the player, who picks one of the looks and takes their chances.
// Once there's a look, fashion moves on and Image drops by `fade` a week.
//
// Numbers come from tuning.json "image". Every draw comes from streamFor. Pure functions only. Levels without
// Image never call any of this and nothing is written to their saves.

import type { GameState, GenreStyle } from '../state/types';
import { intIn, streamFor } from '../state/rng';
import type { HypeChangeEvent } from './events';
import { leadSong } from './gigs';

export interface LookDef { id: string; suits: GenreStyle[] }

export interface ImageTuning {
  on: boolean;
  start: number;
  headroom: number;
  noLimitFrom: number;
  /** points lost each week, once there's a look */
  fade: number;
  /** Band actions a new look takes */
  actions: number;
  /** the Image from which the band is "starting to look like a band", and "ready for the telly" */
  words: { middling: number; high: number };
  stylist: { price: number; image: [number, number] };
  diy: { price: number; suits: [number, number]; other: [number, number]; gloriousChance: number; gloriousBonus: number };
  looks: LookDef[];
}

export type ImageRules = ImageTuning;

const clamp = (x: number): number => Math.min(100, Math.max(0, x));

export const imageOf = (s: Pick<GameState, 'image'>, rules: ImageRules): number => s.image?.value ?? rules.start;

/** The highest hype can go at this Image; null when nothing is holding it back. */
export const hypeLimit = (image: number, rules: ImageRules): number | null =>
  image >= rules.noLimitFrom ? null : Math.min(100, image + rules.headroom);

/** True while hype is as high as this look lets it go. */
export const heldBack = (s: Pick<GameState, 'image' | 'band'>, rules: ImageRules): boolean => {
  const limit = hypeLimit(imageOf(s, rules), rules);
  return limit !== null && s.band.hype >= limit;
};

export type ImageWord = 'low' | 'middling' | 'high';
export const imageWord = (image: number, rules: ImageRules): ImageWord =>
  image >= rules.words.high ? 'high' : image >= rules.words.middling ? 'middling' : 'low';

/** The band's sound: the style of the song they'd open a gig with, or rock with no songs. */
export const soundOf = (s: GameState): GenreStyle => leadSong(s)?.song.style ?? 'rock';

export const lookById = (rules: ImageRules, id: string): LookDef | undefined => rules.looks.find((l) => l.id === id);
export const suitsSound = (look: LookDef, sound: GenreStyle): boolean => look.suits.includes(sound);

/** Holds hype under the limit. The same state, and no event, when it's already under. */
export function holdHype(s: GameState, rules: ImageRules): { state: GameState; events: HypeChangeEvent[] } {
  const limit = hypeLimit(imageOf(s, rules), rules);
  const from = s.band.hype;
  if (limit === null || from <= limit) return { state: s, events: [] };
  return { state: { ...s, band: { ...s.band, hype: limit } }, events: [{ type: 'hypeChange', from, to: limit, reason: 'image' }] };
}

/** The end of a week: a look ages, then hype is held under what the Image now allows. */
export function imageWeek(s: GameState, rules: ImageRules): { state: GameState; events: HypeChangeEvent[] } {
  const now = s.image;
  const faded = now && rules.fade > 0 && now.value > 0 ? { ...s, image: { ...now, value: clamp(now.value - rules.fade) } } : s;
  return holdHype(faded, rules);
}

// ---- A new look ----

export type LookChoice = { how: 'stylist' } | { how: 'diy'; lookId: string };
export type LookRefusal = 'gameOver' | 'notImage' | 'noBand' | 'noLook' | 'noActions' | 'noCash';
export type LookResult = 'stylist' | 'good' | 'bad' | 'glorious';

export const lookPrice = (how: LookChoice['how'], rules: ImageRules): number => (how === 'stylist' ? rules.stylist.price : rules.diy.price);

export function lookRefusal(s: GameState, a: LookChoice, rules: ImageRules | undefined): LookRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!rules?.on) return 'notImage';
  if (s.band.members.length === 0) return 'noBand';
  if (a.how === 'diy' && !lookById(rules, a.lookId)) return 'noLook';
  if (s.actionsLeft.band < rules.actions) return 'noActions';
  return s.cash < lookPrice(a.how, rules) ? 'noCash' : null;
}

/** A new look for the whole band: the price and the Band action go now, and it replaces the old one even if it's worse. */
export function changeLook(s: GameState, a: LookChoice, rules: ImageRules | undefined): { state: GameState; error: LookRefusal | null; result?: LookResult } {
  const error = lookRefusal(s, a, rules);
  if (error) return { state: s, error };
  const r = rules!;
  const sound = soundOf(s);
  // the actions left tell two changes in one week apart
  const rng = streamFor(s, 'look', `${a.how}-${a.how === 'diy' ? a.lookId : ''}-${s.actionsLeft.band}`);
  let look: string;
  let value: number;
  let result: LookResult;
  if (a.how === 'stylist') {
    const fit = r.looks.filter((l) => suitsSound(l, sound));
    const pool = fit.length > 0 ? fit : r.looks;
    look = pool[intIn(rng, 0, pool.length - 1)].id;
    value = intIn(rng, ...r.stylist.image);
    result = 'stylist';
  } else {
    look = a.lookId;
    const suits = suitsSound(lookById(r, look)!, sound);
    value = intIn(rng, ...(suits ? r.diy.suits : r.diy.other));
    result = suits ? 'good' : 'bad';
    if (rng() < r.diy.gloriousChance) {
      value += r.diy.gloriousBonus;
      result = 'glorious';
    }
  }
  return {
    state: {
      ...s,
      cash: s.cash - lookPrice(a.how, r),
      actionsLeft: { ...s.actionsLeft, band: s.actionsLeft.band - r.actions },
      image: { value: clamp(value), look },
    },
    error: null,
    result,
  };
}
