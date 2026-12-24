// videos.ts -- g67: music videos and HmmTv's weekly Top 10, on levels that switch them on in their tuningOverrides
// ("videos": { "on": true }; Rags to Riches).
//
// One video per single, for a Release action and a price. Who makes it sets how good it can be, and what happens in it
// bends that. It is filmed when the week ends (step 4) and goes on air the next week. Its strength is its quality, the
// band's Image on the day it was paid for and the song's hook, in the shares tuning.json gives, and never changes.
//
// HmmTv's chart is worked out at the start of step 5, before the sales, so a video sells the single from its first night.
// The other acts' videos are worked out from the seed and the week alone (nothing is stored), like the rival singles:
// each week `newPerWeek` acts put one out, in a seeded order, and the level's rival has one every `rivalEvery` weeks.
// While a video is on air it adds units to its single, more the higher it is.
//
// Numbers come from tuning.json "videos" and words from the level's text. Every draw comes from state/rng.ts. Pure
// functions only. Levels without videos never call any of this and nothing is written to their saves.

import type { GameState, Release, SingleVideo, VideoIdea } from '../state/types';
import { gameStream, intIn, streamFor } from '../state/rng';
import type { WeekEvent } from './events';
import type { ChartRules } from './chart';
import { releasePhase } from './release';

export interface VideoBudget { id: string; price: number; quality: [number, number] }

export interface VideoTuning {
  on: boolean;
  /** Release actions a video takes */
  actions: number;
  budgets: VideoBudget[];
  /** "tell a story": points added at full star quality */
  storyStar: number;
  /** "something nobody understands": the most points it can add or take away */
  oddSwing: number;
  /** how much quality, Image and hook each count towards a video's strength */
  shares: { quality: number; image: number; hook: number };
  /** how much of its strength a video still has in each week on air, first week first; after the last one it's off */
  fade: number[];
  chart: {
    size: number;
    newPerWeek: number;
    others: [number, number];
    rival: [number, number];
    rivalEvery: number;
    /** the other acts' videos go up and down by as much as this each week */
    wobble: number;
  };
  /** units a week for the single: at number one, falling in equal steps to `offChart` outside the Top 10 */
  boost: { numberOne: number; offChart: number };
  firstNightHype: number;
  /** a first night at this place or better gets the presenter's best line */
  bigNight: number;
}

export interface VideoRules extends VideoTuning {
  acts: { id: string; name: string }[];
  rival: { id: string; name: string } | null;
}

/** The level's rules: the numbers, and the acts from its singles chart. */
export function videoRulesFrom(t: VideoTuning, chart: Pick<ChartRules, 'rivals' | 'rivalAct'>): VideoRules {
  const act = chart.rivalAct;
  return {
    ...t,
    acts: chart.rivals.filter((r) => r.id !== act?.id).map((r) => ({ id: r.id, name: r.name })),
    rival: act ? { id: act.id, name: act.name } : null,
  };
}

export const VIDEO_IDEAS: readonly VideoIdea[] = ['play', 'story', 'odd'];

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const mod = (x: number, n: number): number => ((x % n) + n) % n;

// ---- The band's videos ----

export const videosOf = (s: Pick<GameState, 'videos'>): readonly SingleVideo[] => s.videos?.made ?? [];
export const videoFor = (s: Pick<GameState, 'videos'>, releaseId: string): SingleVideo | undefined => videosOf(s).find((v) => v.releaseId === releaseId);
export const budgetById = (rules: VideoRules, id: string): VideoBudget | undefined => rules.budgets.find((b) => b.id === id);

/** The first week it is shown: the week after it was paid for. */
export const airWeek = (v: Pick<SingleVideo, 'madeWeek'>): number => v.madeWeek + 1;

/** Where a video has got to in `week`: being filmed, on air, or shown for as long as it will be. */
export function videoPhase(v: SingleVideo, week: number, rules: VideoRules): 'filming' | 'onAir' | 'off' {
  if (v.strength === undefined) return 'filming';
  return week < airWeek(v) + rules.fade.length ? 'onAir' : 'off';
}

/** The best place any of the band's videos has reached on HmmTv, or null. */
export const bestVideoPlace = (s: Pick<GameState, 'videos'>): number | null =>
  videosOf(s).reduce<number | null>((m, v) => (v.peak !== undefined && (m === null || v.peak < m) ? v.peak : m), null);

/** True for a single that could still have a video: scheduled or on sale, and without one. */
export const canHaveVideo = (s: GameState, r: Release): boolean => releasePhase(r, s.week) !== 'ended' && !videoFor(s, r.id);

export interface VideoOrder { releaseId: string; budget: string; idea: VideoIdea }
export type VideoRefusal = 'gameOver' | 'notVideos' | 'noRelease' | 'ended' | 'alreadyMade' | 'noBand' | 'noChoice' | 'noActions' | 'noCash';

/** Why this video can't be made now, or null. */
export function videoRefusal(s: GameState, a: VideoOrder, rules: VideoRules | undefined): VideoRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!rules?.on) return 'notVideos';
  const release = s.releases.find((r) => r.id === a.releaseId);
  if (!release) return 'noRelease';
  if (releasePhase(release, s.week) === 'ended') return 'ended';
  if (videoFor(s, a.releaseId)) return 'alreadyMade';
  if (s.band.members.length === 0) return 'noBand';
  const budget = budgetById(rules, a.budget);
  if (!budget || !VIDEO_IDEAS.includes(a.idea)) return 'noChoice';
  if (s.actionsLeft.release < rules.actions) return 'noActions';
  return s.cash < budget.price ? 'noCash' : null;
}

/** Pays for a video. It keeps `image`, the band's Image today, for good; how good it is comes when the week ends. */
export function makeVideo(s: GameState, a: VideoOrder, rules: VideoRules | undefined, image: number): { state: GameState; error: VideoRefusal | null } {
  const error = videoRefusal(s, a, rules);
  if (error) return { state: s, error };
  const video: SingleVideo = { releaseId: a.releaseId, budget: a.budget, idea: a.idea, madeWeek: s.week, image };
  return {
    state: {
      ...s,
      cash: s.cash - budgetById(rules!, a.budget)!.price,
      actionsLeft: { ...s.actionsLeft, release: s.actionsLeft.release - rules!.actions },
      videos: { made: [...videosOf(s), video] },
    },
    error: null,
  };
}

const average = (xs: number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

/** How good a video turns out, 0 to 100. */
export function videoQuality(s: GameState, v: Pick<SingleVideo, 'releaseId' | 'idea'>, budget: VideoBudget, rules: VideoRules): number {
  const [lo, hi] = budget.quality;
  const r = streamFor(s, 'video', v.releaseId);
  const m = s.band.members;
  // no surprises: the better they play, the higher in the range
  if (v.idea === 'play') return Math.round(lo + (hi - lo) * clamp(average(m.map((x) => x.skill)) / 100, 0, 1));
  // the middle half of the range, and a little for star quality
  if (v.idea === 'story') {
    const quarter = (hi - lo) / 4;
    return Math.round(Math.min(hi, lo + quarter + r() * quarter * 2 + rules.storyStar * average(m.map((x) => x.starQuality)) / 100));
  }
  // anywhere in the range, then up or down by the swing
  return clamp(intIn(r, lo, hi) + intIn(r, -rules.oddSwing, rules.oddSwing), 0, 100);
}

/** The hook of the song on a single, 0 to 100. */
export function hookOf(s: GameState, releaseId: string): number {
  const release = s.releases.find((r) => r.id === releaseId);
  const songId = release && s.recordingInfo?.[release.recordingIds[0]]?.songId;
  return (songId && s.songInfo?.[songId]?.hookPotential) || 0;
}

export function videoStrength(quality: number, image: number, hook: number, rules: Pick<VideoRules, 'shares'>): number {
  const w = rules.shares;
  return Math.round((quality * w.quality + image * w.image + hook * w.hook) / (w.quality + w.image + w.hook));
}

// ---- HmmTv's chart ----

export interface VideoEntry {
  id: string;
  position: number;
  /** the act's name; null for the band's own */
  act: string | null;
  who: 'you' | 'rival' | 'other';
  /** the band's own: which single */
  releaseId?: string;
  /** for the others: picks what happens in it from the level's words */
  line: number;
  /** weeks on air before this one, 0 on its first night */
  age: number;
  score: number;
}

/** Every video on air in `week`, best first. */
export function rankVideos(s: GameState, week: number, rules: VideoRules): VideoEntry[] {
  const c = rules.chart;
  const lot: Omit<VideoEntry, 'position'>[] = [];
  const score = (strength: number, age: number, id: string): number =>
    strength * rules.fade[age] + (gameStream(s.seed, week, 'hmmtv-week', id)() * 2 - 1) * c.wobble;

  // the order the other acts take turns in, and where the words start, are fixed for the whole game
  const deal = gameStream(s.seed, 0, 'hmmtv-order');
  const order = [...rules.acts];
  for (let i = order.length - 1; i > 0; i--) {
    const j = intIn(deal, 0, i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const firstLine = intIn(deal, 0, 99);
  const rivalWeek = intIn(deal, 0, c.rivalEvery - 1);

  for (let age = 0; age < rules.fade.length; age++) {
    const w = week - age;
    for (let k = 0; k < c.newPerWeek && order.length > 0; k++) {
      const turn = w * c.newPerWeek + k;
      const act = order[mod(turn, order.length)];
      const id = `${act.id}-v${w}`;
      const strength = intIn(gameStream(s.seed, w, 'hmmtv-video', act.id), ...c.others);
      lot.push({ id, act: act.name, who: 'other', line: mod(turn + firstLine, 100000), age, score: score(strength, age, id) });
    }
    if (rules.rival && mod(w, c.rivalEvery) === rivalWeek) {
      const id = `${rules.rival.id}-v${w}`;
      const strength = intIn(gameStream(s.seed, w, 'hmmtv-video', rules.rival.id), ...c.rival);
      lot.push({ id, act: rules.rival.name, who: 'rival', line: mod((w - rivalWeek) / c.rivalEvery + firstLine, 100000), age, score: score(strength, age, id) });
    }
  }
  for (const v of videosOf(s)) {
    const age = week - airWeek(v);
    if (v.strength === undefined || age < 0 || age >= rules.fade.length) continue;
    lot.push({ id: v.releaseId, act: null, who: 'you', releaseId: v.releaseId, line: 0, age, score: v.strength * rules.fade[age] });
  }
  // best first; a tie goes to the id that sorts first
  lot.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return lot.map((e, i) => ({ ...e, position: i + 1 }));
}

/** The Top 10 for `week`, and how far each has moved since the week before: a number up or down, or null on its first night. */
export function videoTopTen(s: GameState, week: number, rules: VideoRules): (VideoEntry & { moved: number | null })[] {
  const before = new Map(rankVideos(s, week - 1, rules).map((e) => [e.id, e.position]));
  return rankVideos(s, week, rules).slice(0, rules.chart.size)
    .map((e) => ({ ...e, moved: e.age === 0 ? null : (before.get(e.id) ?? e.position) - e.position }));
}

/** Units a week for a single whose video is at `place` (null: on air, but outside the Top 10). */
export function boostAt(place: number | null, rules: VideoRules): number {
  const { numberOne, offChart } = rules.boost;
  if (place === null) return offChart;
  return Math.round(offChart + ((numberOne - offChart) * (rules.chart.size + 1 - place)) / rules.chart.size);
}

// ---- The week steps ----

/** Step 4: anything paid for this week is finished. `active`: filming and first nights both count as the band being busy. */
export function finishVideos(s: GameState, rules: VideoRules): { state: GameState; events: WeekEvent[]; active: boolean } {
  const events: WeekEvent[] = [];
  let active = false;
  const made = videosOf(s).map((v): SingleVideo => {
    if (airWeek(v) === s.week) active = true;
    if (v.strength !== undefined) return v;
    active = true;
    const budget = budgetById(rules, v.budget)!;
    const quality = videoQuality(s, v, budget, rules);
    const [lo, hi] = budget.quality;
    const third = hi > lo ? clamp(Math.floor((3 * (quality - lo)) / (hi - lo)), 0, 2) : 1;
    const title = s.releases.find((r) => r.id === v.releaseId)?.title ?? '';
    events.push({ type: 'videoDone', releaseId: v.releaseId, title, budget: v.budget, idea: v.idea, result: third as 0 | 1 | 2 });
    return { ...v, quality, strength: videoStrength(quality, v.image, hookOf(s, v.releaseId), rules) };
  });
  return events.length > 0 ? { state: { ...s, videos: { made } }, events, active } : { state: s, events, active };
}

/** Step 5, before the sales: this week's Top 10. Each video on air gets its place and its boost, and a first night adds hype. */
export function videoWeek(s: GameState, rules: VideoRules): { state: GameState; events: WeekEvent[] } {
  if (!videosOf(s).some((v) => v.strength !== undefined && videoPhase(v, s.week, rules) === 'onAir' && airWeek(v) <= s.week)) return { state: s, events: [] };
  const top = rankVideos(s, s.week, rules).slice(0, rules.chart.size);
  const events: WeekEvent[] = [];
  let hype = s.band.hype;
  const made = videosOf(s).map((v): SingleVideo => {
    if (videoPhase(v, s.week, rules) !== 'onAir' || airWeek(v) > s.week) return v;
    const place = top.find((e) => e.releaseId === v.releaseId)?.position ?? null;
    if (airWeek(v) === s.week) {
      const from = hype;
      hype = clamp(from + rules.firstNightHype, 0, 100);
      const title = s.releases.find((r) => r.id === v.releaseId)?.title ?? '';
      events.push({ type: 'videoNight', releaseId: v.releaseId, title, idea: v.idea, place, hype: hype - from });
      if (hype !== from) events.push({ type: 'hypeChange', from, to: hype, reason: 'video' });
    }
    const next: SingleVideo = { ...v, boost: { units: boostAt(place, rules), week: s.week } };
    if (place !== null && (v.peak === undefined || place < v.peak)) next.peak = place;
    return next;
  });
  return { state: { ...s, band: { ...s.band, hype }, videos: { made } }, events };
}
