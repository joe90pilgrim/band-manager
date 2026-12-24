// videos.test.ts -- g67: music videos and HmmTv on Rags to Riches. The tests check the rules; the numbers they need are
// made up here or read from the tuning, so changing a placeholder in tuning.json breaks nothing.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { h } from 'preact';
import en from '../src/content/en.json';
import tuning from '../src/content/tuning.json';
import ragsText from '../src/content/scenarios/rags.en.json';
import { SCENARIOS, scenarioById } from '../src/content/scenarios';
import { validateVideos, validateVideoText } from '../src/content/schema';
import { startingGame } from '../src/screens/Band';
import { Release as ReleaseTab } from '../src/screens/Release';
import { Ending } from '../src/screens/Ending';
import { buildCards } from '../src/screens/WeekSummary';
import { pendingIntros } from '../src/components/UnlockCard';
import { applyAction, createStore } from '../src/state/store';
import { createSaves, memoryBackend } from '../src/state/save';
import type { BandMember, GameState, Release, SingleVideo, VideoIdea } from '../src/state/types';
import { advanceWeek, type ObjectiveDef } from '../src/sim/advanceWeek';
import { checkObjectives } from '../src/sim/steps/checkObjectives';
import { playerUnits } from '../src/sim/chart';
import { rulesFor } from '../src/sim/difficulty';
import { computeScore, hasMargin } from '../src/sim/score';
import {
  VIDEO_IDEAS, airWeek, boostAt, finishVideos, makeVideo, rankVideos, videoFor, videoPhase, videoQuality, videoRefusal, videoStrength,
  videoTopTen, videoWeek, type VideoOrder, type VideoRules,
} from '../src/sim/videos';
import { levelById, weekContextFor } from '../tools/bots';

const LEVEL = 'level-6';
const real = rulesFor(LEVEL, 'normal');
const V = en.videos;
const ctx = weekContextFor('normal', levelById(LEVEL));

const RULES: VideoRules = {
  on: true, actions: 1,
  budgets: [{ id: 'cousin', price: 100, quality: [20, 40] }, { id: 'crew', price: 1000, quality: [50, 80] }],
  storyStar: 10, oddSwing: 25, shares: { quality: 1, image: 1, hook: 1 }, fade: [1, 0.9, 0.8, 0.6, 0.4],
  chart: { size: 10, newPerWeek: 2, others: [20, 50], rival: [60, 70], rivalEvery: 4, wobble: 2 },
  boost: { numberOne: 500, offChart: 50 }, firstNightHype: 4, bigNight: 3,
  acts: real.videos!.acts, rival: real.videos!.rival,
};
const ORDER: VideoOrder = { releaseId: 'r1', budget: 'crew', idea: 'play' };

const member = (over: Partial<BandMember> = {}): BandMember => ({
  id: 'v', name: 'Test', role: 'vocals', primaryStyle: 'rock', skill: 40, starQuality: 40, ego: 20, stamina: 80, mood: 60,
  weeklyWage: 10, traits: [], favoriteGift: 'x', ...over,
});
const single = (over: Partial<Release> = {}): Release => ({
  id: 'r1', recordingIds: ['rec1'], type: 'single', title: 'Kiosk Romance', labelId: 'self', coverAppeal: 50, releaseWeek: 8,
  totalSales: 0, weeklySales: 0, peakChartPos: null, currentChartPos: null, hype: 0, ...over,
});
/** Week 10 on the level: one member, plenty of money and a single out since week 8. */
const start = (over: Partial<GameState> = {}, seed = 7, hook = 60): GameState => {
  const s = startingGame(seed, { levelId: LEVEL });
  return {
    ...s, week: 10, cash: 100000, band: { ...s.band, hype: 40, members: [member()] },
    recordingInfo: { rec1: { recordingId: 'rec1', songId: 's1', hitPotential: 60 } } as never,
    songInfo: { s1: { songId: 's1', source: 'original', hookPotential: hook, week: 1 } },
    releases: [single()], ...over,
  };
};
const made = (over: Partial<SingleVideo> = {}): SingleVideo =>
  ({ releaseId: 'r1', budget: 'crew', idea: 'play', madeWeek: 9, image: 50, quality: 60, strength: 60, ...over });
const shown = (v: Partial<SingleVideo> = {}, over: Partial<GameState> = {}, seed = 7) => start({ videos: { made: [made(v)] }, ...over }, seed);


describe('making a video', () => {
  it('takes the price and a Release action, and keeps today’s Image', () => {
    const s = start();
    const { state, error } = makeVideo(s, ORDER, RULES, 49);
    expect(error).toBeNull();
    expect(state.cash).toBe(s.cash - 1000);
    expect(state.actionsLeft.release).toBe(s.actionsLeft.release - 1);
    expect(state.videos!.made).toEqual([{ ...ORDER, madeWeek: 10, image: 49 }]);
    expect(videoPhase(state.videos!.made[0], 10, RULES)).toBe('filming');
    expect(s.videos).toBeUndefined();
  });

  it('works for a single that is only scheduled, and for one on a label', () => {
    expect(videoRefusal(start({ releases: [single({ releaseWeek: 12 })] }), ORDER, RULES)).toBeNull();
    expect(videoRefusal(start({ releases: [single({ labelId: 'big' })] }), ORDER, RULES)).toBeNull();
  });

  it('refuses for every reason, and changes nothing', () => {
    const s = start();
    const cases: [string, GameState, VideoOrder, VideoRules | undefined][] = [
      ['gameOver', { ...s, outcome: { result: 'lost', cause: 'timeout', week: 30 } }, ORDER, RULES],
      ['notVideos', s, ORDER, undefined],
      ['noRelease', s, { ...ORDER, releaseId: 'nope' }, RULES],
      ['ended', { ...s, releases: [single({ lastWeek: 9 })] }, ORDER, RULES],
      ['alreadyMade', shown(), ORDER, RULES],
      ['noBand', { ...s, band: { ...s.band, members: [] } }, ORDER, RULES],
      ['noChoice', s, { ...ORDER, budget: 'nope' }, RULES],
      ['noChoice', s, { ...ORDER, idea: 'nope' as VideoIdea }, RULES],
      ['noActions', { ...s, actionsLeft: { ...s.actionsLeft, release: 0 } }, ORDER, RULES],
      ['noCash', { ...s, cash: 999 }, ORDER, RULES],
    ];
    for (const [why, state, order, rules] of cases) expect(makeVideo(state, order, rules, 50), why).toEqual({ state, error: why });
  });

  it('goes through the store on this level and no other', () => {
    const order = { ...ORDER, budget: real.videos!.budgets[0].id };
    const s = start({ image: { value: 33, look: 'charityShop' } });
    expect(applyAction(s, { type: 'makeVideo', args: order }).videos!.made[0].image).toBe(33);
    const elsewhere = { ...s, scenarioId: 'level-5' };
    expect(applyAction(elsewhere, { type: 'makeVideo', args: order })).toBe(elsewhere);
  });
});

describe('how good it is', () => {
  const quality = (idea: VideoIdea, budget: number, seed: number, m: Partial<BandMember> = {}) =>
    videoQuality(start({ band: { ...start().band, members: [member(m)] } }, seed), { releaseId: 'r1', idea }, RULES.budgets[budget], RULES);

  it('stays in range for every budget and idea', () => {
    for (const idea of VIDEO_IDEAS) for (const [i, b] of RULES.budgets.entries()) for (let seed = 1; seed <= 200; seed++) {
      const q = quality(idea, i, seed, { skill: seed / 2, starQuality: seed / 2 });
      const swing = idea === 'odd' ? RULES.oddSwing : 0;
      expect(q).toBeGreaterThanOrEqual(Math.max(0, b.quality[0] - swing));
      expect(q).toBeLessThanOrEqual(Math.min(100, b.quality[1] + swing));
      expect(Number.isInteger(q)).toBe(true);
    }
  });

  it('just playing the song has no surprises, and better players make it better', () => {
    expect(new Set(Array.from({ length: 50 }, (_, i) => quality('play', 1, i + 1))).size).toBe(1);
    expect(quality('play', 1, 1, { skill: 90 })).toBeGreaterThan(quality('play', 1, 1, { skill: 20 }));
  });

  it('a story is better with star quality, and the odd one really can go either way', () => {
    for (let seed = 1; seed <= 30; seed++) expect(quality('story', 1, seed, { starQuality: 100 })).toBeGreaterThanOrEqual(quality('story', 1, seed, { starQuality: 0 }));
    const odd = Array.from({ length: 200 }, (_, i) => quality('odd', 1, i + 1));
    expect(Math.min(...odd)).toBeLessThan(RULES.budgets[1].quality[0]);
    expect(Math.max(...odd)).toBeGreaterThan(RULES.budgets[1].quality[1]);
  });

  it('is finished when the week ends, with Image and the hook both counting', () => {
    const strength = (image: number, hook: number) => {
      const s = makeVideo(start({}, 7, hook), ORDER, RULES, image).state;
      const out = finishVideos(s, RULES);
      expect(out.active).toBe(true);
      expect(out.events).toMatchObject([{ type: 'videoDone', releaseId: 'r1', budget: 'crew', idea: 'play' }]);
      return out.state.videos!.made[0].strength!;
    };
    expect(strength(80, 60)).toBeGreaterThan(strength(20, 60));
    expect(strength(50, 90)).toBeGreaterThan(strength(50, 30));
    expect(videoStrength(30, 60, 90, RULES)).toBe(60);
  });

  it('never changes once it is made, whatever happens to the look', () => {
    const s = shown({}, { image: { value: 90, look: 'charityShop' } });
    expect(finishVideos(s, RULES)).toMatchObject({ state: s, events: [] });
  });
});

describe('HmmTv’s Top 10', () => {
  it('always has ten, in order, each video once, with the rival’s strong and the same words never twice', () => {
    let rivalTop = 0;
    for (let seed = 1; seed <= 20; seed++) for (let week = 1; week <= 40; week++) {
      const top = videoTopTen(start({}, seed), week, real.videos!);
      expect(top.map((e) => e.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(new Set(top.map((e) => e.id)).size).toBe(10);
      for (let i = 1; i < 10; i++) expect(top[i].score).toBeLessThanOrEqual(top[i - 1].score);
      const words = top.filter((e) => e.who === 'other').map((e) => e.line % ragsText.videos.others.length);
      expect(new Set(words).size).toBe(words.length);
      if (top.slice(0, 5).some((e) => e.who === 'rival')) rivalTop++;
    }
    expect(rivalTop).toBeGreaterThan(20 * 40 * 0.9);
  });

  it('is the same for the same seed, and different for another', () => {
    expect(videoTopTen(shown(), 12, RULES)).toEqual(videoTopTen(shown(), 12, RULES));
    expect(videoTopTen(shown({}, {}, 8), 12, RULES)).not.toEqual(videoTopTen(shown(), 12, RULES));
  });

  it('says how far each has moved', () => {
    const s = shown();
    const last = rankVideos(s, 11, RULES);
    for (const e of videoTopTen(s, 12, RULES)) {
      const before = last.find((x) => x.id === e.id);
      expect(e.moved).toBe(before ? before.position - e.position : null);
    }
  });

  it('a video fades every week, and goes off after its last', () => {
    const s = shown({ strength: 100 });
    const scores = RULES.fade.map((_, i) => rankVideos(s, 10 + i, RULES).find((e) => e.who === 'you')!.score);
    for (let i = 1; i < scores.length; i++) expect(scores[i]).toBeLessThan(scores[i - 1]);
    const v = s.videos!.made[0];
    const last = airWeek(v) + RULES.fade.length - 1;
    expect([videoPhase(v, last, RULES), videoPhase(v, last + 1, RULES)]).toEqual(['onAir', 'off']);
    expect(rankVideos(s, last + 1, RULES).some((e) => e.who === 'you')).toBe(false);
  });
});

describe('what it does for the single', () => {
  it('sells more the higher it is, and something wherever it is', () => {
    expect(boostAt(1, RULES)).toBe(RULES.boost.numberOne);
    for (let p = 2; p <= 10; p++) expect(boostAt(p, RULES)).toBeLessThan(boostAt(p - 1, RULES));
    expect(boostAt(null, RULES)).toBeLessThan(boostAt(10, RULES));
    expect(boostAt(null, RULES)).toBeGreaterThan(0);
  });

  it('adds sales from its first night to its last week, and none before or after', () => {
    const plain = start();
    for (let week = 9; week <= 10 + RULES.fade.length; week++) {
      const s = { ...shown({ strength: 100 }), week };
      const out = videoWeek(s, RULES).state;
      const extra = playerUnits(out, out.releases[0]) - playerUnits({ ...plain, week, band: out.band }, plain.releases[0]);
      const onAir = week >= 10 && week < 10 + RULES.fade.length;
      if (onAir) expect(extra, `week ${week}`).toBeGreaterThan(0); else expect(extra, `week ${week}`).toBe(0);
      // and last week's boost is never counted again
      const later = { ...out, week: week + 1 };
      expect(playerUnits(later, later.releases[0])).toBe(playerUnits({ ...later, videos: undefined }, later.releases[0]));
    }
  });

  it('the first night brings a little hype, once, and the best place is kept', () => {
    const first = videoWeek(shown({ strength: 100 }), RULES);
    expect(first.events).toMatchObject([{ type: 'videoNight', place: 1, hype: 4 }, { type: 'hypeChange', reason: 'video', from: 40, to: 44 }]);
    expect(first.state.videos!.made[0].peak).toBe(1);
    const second = videoWeek({ ...first.state, week: 11 }, RULES);
    expect(second.events).toEqual([]);
    const faded = videoWeek({ ...first.state, week: 14, videos: { made: [{ ...first.state.videos!.made[0], strength: 10 }] } }, RULES);
    expect(faded.state.videos!.made[0].peak).toBe(1);
  });

  it('runs through whole weeks: filmed, first night, then off', () => {
    let s = applyAction(start(), { type: 'makeVideo', args: { ...ORDER, budget: real.videos!.budgets[0].id } });
    let out = advanceWeek(s, ctx);
    expect(out.summary.events.filter((e) => e.type === 'videoDone' || e.type === 'videoNight').map((e) => e.type)).toEqual(['videoDone']);
    expect(out.state.videos!.made[0].boost).toBeUndefined();
    s = out.state;
    out = advanceWeek(s, ctx);
    expect(out.summary.events.some((e) => e.type === 'videoNight')).toBe(true);
    expect(out.state.videos!.made[0].boost).toMatchObject({ week: 11 });
  });
});

describe('the YouTube video', () => {
  it('isn’t offered here, but local radio is', () => {
    const s = start();
    const booked = applyAction(s, { type: 'bookPromo', args: { kind: 'youtube', releaseId: 'r1' } });
    expect(booked).toBe(s);
    expect(applyAction(s, { type: 'bookPromo', args: { kind: 'radio', releaseId: 'r1' } }).promoQueue).toHaveLength(1);
  });
});

describe('the objective and the score', () => {
  const objectives = scenarioById(LEVEL)!.objectives as ObjectiveDef[];
  const step = (s: GameState) => checkObjectives(s, { ...ctx, start: s, events: [] }).state;
  const song = { releases: [single({ peakChartPos: 1 })] };
  const tv = { videos: { made: [made({ peak: 1 })] } };

  it('needs both, in either order and in different weeks', () => {
    for (const [first, second] of [[song, tv], [tv, song]]) {
      const one = step(start(first));
      expect(one.outcome).toBeUndefined();
      expect(one.objectives['both-number-ones']).toEqual({ progress: 1, done: false });
      // the second comes three weeks later, with another single
      const two = step({ ...one, ...second, week: 13 });
      expect(two.outcome).toMatchObject({ result: 'won', objectiveId: 'both-number-ones', week: 13 });
    }
  });

  it('a video at number two isn’t enough', () => {
    expect(step(start({ ...song, videos: { made: [made({ peak: 2 })] } })).outcome).toBeUndefined();
  });

  it('has nothing to beat, so there is no margin and no row for it', () => {
    expect(hasMargin(objectives)).toBe(false);
    for (const s of SCENARIOS.filter((x) => x.id !== LEVEL)) expect(hasMargin(s.objectives as ObjectiveDef[]), s.id).toBe(true);
    const s = start({ ...song, ...tv });
    expect(computeScore(s, 'won', 20, 30, objectives).breakdown.margin).toBe(0);
    expect(computeScore(s, 'won', 20, 30, objectives).total).toBeGreaterThan(computeScore(s, 'won', 25, 30, objectives).total);
  });
});

describe('saving', () => {
  it('keeps a video that is still being filmed, and it finishes the same', async () => {
    const s = applyAction(start(), { type: 'makeVideo', args: { ...ORDER, idea: 'odd', budget: real.videos!.budgets[0].id } });
    const saves = createSaves(memoryBackend());
    await saves.save('slot1', s);
    const back = await saves.load('slot1');
    if (!back.ok) throw new Error('did not load');
    expect(back.state.videos).toEqual(s.videos);
    expect(advanceWeek(back.state, ctx).state).toEqual(advanceWeek(s, ctx).state);
  });
});

describe('on screen', () => {
  afterEach(cleanup);
  const fmtTitle = (t: string) => t.replace('{title}', 'Kiosk Romance');
  const show = (s: GameState) => {
    cleanup();
    const store = createStore(s);
    const { container } = render(h(ReleaseTab, { store }));
    const text = (q: string) => container.querySelector(q)?.textContent ?? '';
    return { store, container, strip: text('.vid'), best: text('.hmm-best'), off: text('.hmm-off'), rows: container.querySelectorAll('.hrow').length };
  };

  it('tells a video’s whole story: none, filming, finished, on air, had its run', () => {
    const none = show(start());
    expect(none.strip).toContain(V.strip.noneLine);
    expect(none.off).toContain(V.off.never);
    const filming = show(shown({ madeWeek: 10, quality: undefined, strength: undefined }));
    expect(filming.strip).toContain(V.strip.filmingTape);
    expect(filming.off).toContain('is being filmed');
    const ready = show(shown({ madeWeek: 9 }));
    expect(ready.strip).toContain(V.strip.readyTape);
    expect(ready.off).toContain('is finished');
    const onAir = show(shown({ madeWeek: 7, strength: 100, peak: 1 }));
    expect(onAir.strip).toContain('#1 on HmmTv');
    expect(onAir.best).toContain('#1');
    const outside = show(shown({ madeWeek: 7, strength: 0 }));
    expect(outside.strip).toContain(V.strip.onAirOutLine);
    expect(outside.best).toContain('–');
    const old = show(shown({ madeWeek: 1, peak: 4 }, { week: 25 }));
    expect(old.strip).toContain('Best place: #4');
    expect(old.off).toContain(V.off.faded);
    expect([none, filming, ready, onAir, outside, old].map((x) => x.rows)).toEqual([10, 10, 10, 10, 10, 10]);
  });

  it('has something to press even with nothing out', () => {
    const { off } = show(start({ releases: [] }));
    expect(off).toContain(V.off.seeReady);
  });

  it('makes the video that was picked, and won’t offer one that can’t be paid for', () => {
    const [cheap, , dear] = real.videos!.budgets;
    const { store } = show(start({ cash: dear.price - 1 }));
    fireEvent.click(screen.getByRole('button', { name: fmtTitle(V.makeLabel) }));
    const radio = (name: string) => screen.getByRole('radio', { name: new RegExp(`^${name}`) });
    expect(radio(ragsText.videos.budgets.director.name).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(radio(ragsText.videos.budgets.director.name));
    fireEvent.click(radio(ragsText.videos.ideas.odd.name));
    fireEvent.click(screen.getByRole('button', { name: V.sheet.go }));
    expect(store.get().videos!.made).toMatchObject([{ releaseId: 'r1', budget: cheap.id, idea: 'odd' }]);
  });

  it('isn’t there at all on another level', () => {
    const { container } = show({ ...start(), scenarioId: 'level-5' });
    expect(container.querySelector('.vid, .hmm, .hmm-off')).toBeNull();
    expect(container.textContent).not.toContain('HmmTv');
  });

  it('a first night before the single is out says when it’s out, and has no sales yet', () => {
    const before = shown({}, { releases: [single({ releaseWeek: 14 })] });
    const { state, summary } = advanceWeek(before, ctx);
    const card = buildCards(summary, before, state).find((c) => c.id === 'video-r1')!;
    const { container } = render(h('div', null, card.body));
    expect(container.textContent).toContain('Out in week 14');
    expect(container.textContent).not.toContain(V.review.copies);
  });

  it('the end of the campaign shows a dash for a level with no score, and leaves it out of the total', () => {
    const won = { ...start(), outcome: { result: 'won' as const, cause: 'objective' as const, week: 20 } };
    const s = { ...won, score: computeScore(won, 'won', 20, 30, scenarioById(LEVEL)!.objectives as ObjectiveDef[]) };
    const allSix = SCENARIOS.map(({ id }, i) => ({ id, best: i === 1 ? null : 100 }));
    const { container } = render(h(Ending, { state: s, allSix, onRetry: () => {}, onTitle: () => {}, onKeep: () => {} } as never));
    expect(container.querySelectorAll('.six li b')[1].textContent).toBe('–');
    expect(container.querySelector('.six__total b')!.textContent).toBe('500');
    expect(container.textContent).not.toContain(en.frame.ending.scoreMargin);
    expect(container.textContent).toContain(en.frame.ending.subtotal);
  });
});

describe('the content', () => {
  it('passes its checks, and the checks catch mistakes', () => {
    expect(validateVideos(tuning.videos)).toEqual([]);
    expect(validateVideoText(ragsText.videos)).toEqual([]);
    expect(validateVideos({ ...tuning.videos, fade: [1, 0.5] }).length).toBeGreaterThan(0);   // too few on air to fill a Top 10
    expect(validateVideos({ ...tuning.videos, fade: [...tuning.videos.fade].reverse() }).length).toBeGreaterThan(0);
    expect(validateVideoText({ ...ragsText.videos, presenter: '' }).length).toBeGreaterThan(0);
  });
  it('has words for every budget, and enough for everybody else on air', () => {
    expect(Object.keys(ragsText.videos.budgets)).toEqual(tuning.videos.budgets.map((b) => b.id));
    expect(ragsText.videos.others.length).toBeGreaterThanOrEqual(20);
    expect(ragsText.videos.others.length).toBeGreaterThanOrEqual(tuning.videos.fade.length * tuning.videos.chart.newPerWeek);
  });
  it('spells HmmTv one way', () => {
    for (const t of [JSON.stringify(en), JSON.stringify(ragsText)]) expect((t.match(/hmm ?tv/gi) ?? []).filter((x) => x !== 'HmmTv' && x !== 'hmmtv')).toEqual([]);
  });
  it('uses the approved logos as they are', () => {
    for (const f of ['hmmtv-logo.svg', 'hmmtv-logo-on-ink.svg']) {
      expect(readFileSync(join(__dirname, '../src/assets', f), 'utf8')).toBe(readFileSync(join(__dirname, '../../design/g63/art', f), 'utf8'));
    }
  });
  it('is introduced on this level only', () => {
    for (const s of SCENARIOS) {
      expect(rulesFor(s.id, 'normal').videos !== undefined, s.id).toBe(s.id === LEVEL);
      expect(pendingIntros(s.unlockedSystems, []).includes('videos'), s.id).toBe(s.id === LEVEL);
    }
  });
});
