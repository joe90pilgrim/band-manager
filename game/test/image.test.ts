// image.test.ts -- g66: the band's look and Image on Rags to Riches. The tests check the rules; the numbers they need are
// made up here or read from the tuning, so changing a placeholder in tuning.json breaks nothing.

import { statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it, expect } from 'vitest';
import { h } from 'preact';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import en from '../src/content/en.json';
import tuning from '../src/content/tuning.json';
import ragsText from '../src/content/scenarios/rags.en.json';
import { SCENARIOS, scenarioById } from '../src/content/scenarios';
import { validateImage, validateImageText } from '../src/content/schema';
import { Band, startingGame } from '../src/screens/Band';
import { buildCards } from '../src/screens/WeekSummary';
import { BriefStrip } from '../src/components/BriefStrip';
import { pendingIntros } from '../src/components/UnlockCard';
import { fmt } from '../src/components/MemberCard';
import { applyAction, createStore } from '../src/state/store';
import { createSaves, memoryBackend } from '../src/state/save';
import type { BandMember, GameState, GenreStyle } from '../src/state/types';
import { advanceWeek } from '../src/sim/advanceWeek';
import { salesAndChart } from '../src/sim/steps/salesAndChart';
import { rulesFor } from '../src/sim/difficulty';
import {
  changeLook, holdHype, hypeLimit, imageOf, imageWeek, lookRefusal, soundOf, type ImageRules,
} from '../src/sim/image';
import { levelById, weekContextFor } from '../tools/bots';

const LEVEL = 'level-6';
const real = rulesFor(LEVEL, 'normal');
const ctx = weekContextFor('normal', levelById(LEVEL));

const RULES: ImageRules = {
  on: true, start: 15, headroom: 40, noLimitFrom: 60, fade: 1, actions: 1, words: { middling: 40, high: 60 },
  stylist: { price: 1000, image: [70, 75] },
  diy: { price: 100, suits: [45, 55], other: [20, 30], gloriousChance: 0, gloriousBonus: 20 },
  looks: [{ id: 'charityShop', suits: ['rock'] }, { id: 'safetyPins', suits: ['punk'] }],
};

const member: BandMember = {
  id: 'v', name: 'Test', role: 'vocals', primaryStyle: 'rock', skill: 40, starQuality: 40, ego: 20, stamina: 80, mood: 60,
  weeklyWage: 10, traits: [], favoriteGift: 'x',
};
/** A game on the level with one member, plenty of money and no songs, so the sound is rock. */
const start = (over: Partial<GameState> = {}, seed = 7): GameState => {
  const s = startingGame(seed, { levelId: LEVEL });
  return { ...s, cash: 100000, band: { ...s.band, members: [member] }, ...over };
};
const hyped = (s: GameState, hype: number): GameState => ({ ...s, band: { ...s.band, hype } });
const diy = (s: GameState, lookId = 'charityShop', r = RULES) => changeLook(s, { how: 'diy', lookId }, r);

describe('the hype limit', () => {
  it('is Image plus the headroom until Image is high enough for none', () => {
    expect(hypeLimit(15, RULES)).toBe(55);
    expect(hypeLimit(40, RULES)).toBe(80);
    expect(hypeLimit(59, RULES)).toBe(99);
    expect(hypeLimit(60, RULES)).toBeNull();
  });

  it('holds hype under it at 15, 40 and 60, and says so', () => {
    for (const [value, hype] of [[15, 55], [40, 80], [60, 100]]) {
      const s = hyped(start({ image: { value, look: 'charityShop' } }), 100);
      const out = holdHype(s, RULES);
      expect(out.state.band.hype).toBe(hype);
      expect(out.events).toEqual(hype < 100 ? [{ type: 'hypeChange', from: 100, to: hype, reason: 'image' }] : []);
    }
    const under = hyped(start(), 30);
    expect(holdHype(under, RULES)).toEqual({ state: under, events: [] });
  });

  it('is applied at the end of the week, and the week review says why', () => {
    const s = hyped(start(), 100);
    const out = advanceWeek(s, { ...ctx, rules: { ...ctx.rules, image: RULES } });
    expect(out.state.band.hype).toBeLessThanOrEqual(hypeLimit(RULES.start, RULES)!);
    const held = out.summary.events.find((e) => e.type === 'hypeChange' && e.reason === 'image');
    expect(held).toBeDefined();
    const card = buildCards(out.summary, s, out.state).find((c) => c.id === 'mood')!;
    const { container } = render(card.body as never);
    expect(container.textContent).toContain(fmt(en.image.heldLead, { limit: 55 }));
    cleanup();
  });
});

describe('reviews and the rival', () => {
  /** A strong single on sale, with its reviews due, and hype already at the limit. */
  const onSale = (seed: number, week: number): GameState => hyped(start({
    week,
    recordingInfo: { rec: { songId: 's', technicalScore: 100, productionScore: 100, hitPotential: 100, styleTag: 'rock' } } as never,
    releases: [{
      id: 'r1', recordingIds: ['rec'], type: 'single', title: 'Single', labelId: '', coverAppeal: 100, releaseWeek: week - 3,
      totalSales: 0, weeklySales: 0, peakChartPos: null, currentChartPos: null, hype: 100,
    }],
  }, seed), hypeLimit(RULES.start, RULES)!);
  // every point of hype sells a lot, so the single is sure to beat the rival
  const chart = { ...real.chart, unitsPerHypePoint: 100000 };
  const step = (s: GameState, image?: ImageRules) => salesAndChart(s, { ...ctx, rules: { ...ctx.rules, chart, image }, start: s, events: [] });

  it('can’t leave hype over the limit at the end of the week', () => {
    let tried = 0;
    for (let week = 6; week <= 30; week++) {
      const s = onSale(week, week);
      const free = step(s);
      const up = (reason: string) => free.events.some((e) => e.type === 'hypeChange' && e.reason === reason && e.to > e.from);
      if (!up('review') || !up('rival')) continue;   // a week where both push it up
      tried++;
      expect(free.state.band.hype).toBeGreaterThan(s.band.hype);
      const held = step(s, RULES);
      expect(held.state.band.hype).toBe(s.band.hype);
      expect(held.events.at(-1)).toMatchObject({ type: 'hypeChange', to: s.band.hype, reason: 'image' });
      const out = advanceWeek(s, { ...ctx, rules: { ...ctx.rules, chart, image: RULES } });
      expect(out.state.band.hype).toBeLessThanOrEqual(hypeLimit(imageOf(out.state, RULES), RULES)!);
    }
    expect(tried).toBeGreaterThan(0);
  });
});

describe('a new look', () => {
  it('from a stylist: the price, a Band action, a look that suits and an Image in their range', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = start({}, seed);
      const r = changeLook(s, { how: 'stylist' }, RULES);
      expect(r.error).toBeNull();
      expect(r.state.cash).toBe(s.cash - RULES.stylist.price);
      expect(r.state.actionsLeft.band).toBe(s.actionsLeft.band - RULES.actions);
      expect(r.state.image!.look).toBe('charityShop');
      expect(r.state.image!.value).toBeGreaterThanOrEqual(70);
      expect(r.state.image!.value).toBeLessThanOrEqual(75);
      expect(s.image).toBeUndefined();   // the input is never changed
    }
  });

  it('done yourself: scores by whether the look suits the sound, and replaces the old one even if worse', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = start({}, seed);
      const good = diy(s);
      expect(good.result).toBe('good');
      expect(good.state.cash).toBe(s.cash - RULES.diy.price);
      expect(good.state.image!.value).toBeGreaterThanOrEqual(45);
      expect(good.state.image!.value).toBeLessThanOrEqual(55);
      const bad = diy(good.state, 'safetyPins');
      expect(bad.result).toBe('bad');
      expect(bad.state.image).toEqual({ look: 'safetyPins', value: expect.any(Number) });
      expect(bad.state.image!.value).toBeLessThanOrEqual(30);
    }
  });

  it('goes gloriously right at its chance, and adds the bonus', () => {
    const always = { ...RULES, diy: { ...RULES.diy, gloriousChance: 1 } };
    const r = diy(start(), 'safetyPins', always);
    expect(r.result).toBe('glorious');
    expect(r.state.image!.value).toBeGreaterThanOrEqual(40);
    const chance = real.image!.diy.gloriousChance;
    const N = 3000;
    let n = 0;
    for (let seed = 1; seed <= N; seed++) if (diy(start({}, seed), 'charityShop', { ...RULES, diy: { ...RULES.diy, gloriousChance: chance } }).result === 'glorious') n++;
    expect(Math.abs(n / N - chance)).toBeLessThan(0.03);
  });

  it('takes its sound from the song they’d open a gig with, or rock with none', () => {
    expect(soundOf(start({ songs: [], recordings: [] }))).toBe('rock');
    const song = { id: 's1', style: 'punk' as GenreStyle };
    const punk = start({ songs: [song as never], recordings: [], songInfo: { s1: { hookPotential: 50 } as never } });
    expect(soundOf(punk)).toBe('punk');
    expect(diy(punk, 'safetyPins').result).toBe('good');
    expect(diy(punk).result).toBe('bad');
  });

  it('refuses when it can’t be done, and leaves the game alone', () => {
    const s = start();
    const cases: [GameState, string, Parameters<typeof lookRefusal>[1], ImageRules | undefined][] = [
      [{ ...s, outcome: { result: 'lost', cause: 'timeout', week: 1 } }, 'gameOver', { how: 'stylist' }, RULES],
      [s, 'notImage', { how: 'stylist' }, undefined],
      [{ ...s, band: { ...s.band, members: [] } }, 'noBand', { how: 'stylist' }, RULES],
      [s, 'noLook', { how: 'diy', lookId: 'kilts' }, RULES],
      [{ ...s, actionsLeft: { ...s.actionsLeft, band: 0 } }, 'noActions', { how: 'stylist' }, RULES],
      [{ ...s, cash: RULES.stylist.price - 1 }, 'noCash', { how: 'stylist' }, RULES],
      [{ ...s, cash: RULES.diy.price - 1 }, 'noCash', { how: 'diy', lookId: 'charityShop' }, RULES],
    ];
    for (const [state, why, choice, rules] of cases) {
      const r = changeLook(state, choice, rules);
      expect(r.error, why).toBe(why);
      expect(r.state).toBe(state);
    }
  });

  it('works through the store’s actions', () => {
    const s = applyAction(start(), { type: 'changeLook', args: { how: 'stylist' } });
    expect(s.image?.look).toBeDefined();
    const broke = start({ cash: 0 });
    expect(applyAction(broke, { type: 'changeLook', args: { how: 'stylist' } })).toBe(broke);
  });
});

describe('the fade, and saving', () => {
  it('drops a look by the fade each week, but not a band with no look, and never below nought', () => {
    const s = start({ image: { value: 50, look: 'charityShop' } });
    expect(imageOf(imageWeek(s, RULES).state, RULES)).toBe(49);
    expect(imageOf(imageWeek(start({ image: { value: 0, look: 'charityShop' } }), RULES).state, RULES)).toBe(0);
    const none = imageWeek(start(), RULES).state;
    expect(none.image).toBeUndefined();
    expect(imageOf(none, RULES)).toBe(RULES.start);
    const out = advanceWeek(s, { ...ctx, rules: { ...ctx.rules, image: { ...RULES, fade: 3 } } });
    expect(out.state.image!.value).toBe(47);
  });

  it('saves and loads with a look on', async () => {
    const saves = createSaves(memoryBackend());
    const s = changeLook(start(), { how: 'stylist' }, real.image).state;
    await saves.save('auto', s);
    const back = await saves.load('auto');
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.state).toEqual(s);
    expect(advanceWeek(back.state, ctx)).toEqual(advanceWeek(s, ctx));
  });
});

describe('the level, the others and the words', () => {
  it('switches Image on for this level only', () => {
    expect(validateImage(tuning.image)).toEqual([]);
    expect(validateImageText(ragsText.image)).toEqual([]);
    expect(real.image).toBeDefined();
    for (const sc of SCENARIOS.filter((x) => x.id !== LEVEL)) expect(rulesFor(sc.id, 'normal').image, sc.id).toBeUndefined();
    expect(pendingIntros(scenarioById(LEVEL)!.unlockedSystems, [])).toContain('image');
  });

  it('has words for every look, two or more looks for every sound, and six pictures under 100 KB', () => {
    expect(Object.keys(ragsText.image.looks).sort()).toEqual(real.image!.looks.map((l) => l.id).sort());
    for (const style of Object.keys(en.image.sound) as GenreStyle[]) expect(real.image!.looks.filter((l) => l.suits.includes(style)).length, style).toBeGreaterThanOrEqual(2);
    const dir = join(__dirname, '../src/assets/looks');
    const files = readdirSync(dir);
    expect(files).toHaveLength(6);
    expect(files.reduce((n, f) => n + statSync(join(dir, f)).size, 0)).toBeLessThan(100_000);
  });
});

describe('the screens', () => {
  afterEach(cleanup);
  const lookButton = () => screen.getByRole('button', { name: en.image.sortOut });

  it('shows the look section, takes a pick and changes the picture and the button', () => {
    const store = createStore(start({ cash: 500 }));
    const { container } = render(h(Band, { store }));
    fireEvent.click(screen.getByRole('button', { name: en.image.title }));
    expect(screen.getByText(en.image.none)).toBeDefined();
    expect(screen.getAllByRole('meter')).toHaveLength(2);
    fireEvent.click(lookButton());
    // the stylist is out of reach, so it's already on doing it yourself, with all six pictures
    expect(container.querySelectorAll('.lookpick')).toHaveLength(6);
    const wear = screen.getByRole('button', { name: en.image.sheet.wear });
    expect((wear as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(`^${ragsText.image.looks.shoulderPads.name}`) }));
    fireEvent.click(wear);
    expect(store.get().image?.look).toBe('shoulderPads');
    expect(screen.getByRole('button', { name: en.image.change })).toBeDefined();
    expect(container.querySelector('.look__pic img')?.getAttribute('alt')).toBe(ragsText.image.looks.shoulderPads.name);
  });

  it('has no look section while the band is empty, and none on another level', () => {
    render(h(Band, { store: createStore(startingGame(7, { levelId: LEVEL })) }));
    expect(screen.queryByText(en.image.title)).toBeNull();
    cleanup();
    render(h(Band, { store: createStore(startingGame(7)) }));
    expect(screen.queryByText(en.image.title)).toBeNull();
  });

  it('has a way from the brief to the look, when the frame gives it one', () => {
    const tabs: string[] = [];
    const sc = scenarioById(LEVEL)!;
    const { container } = render(h(BriefStrip, { state: start(), actionsLeft: 1, objectives: sc.objectives as never, secondary: [], onJump: (t: string, s?: string) => tabs.push(`${t}/${s}`) }));
    fireEvent.click(container.querySelector('.brief-strip')!);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${en.image.sortOut}`) }));
    expect(tabs).toEqual(['band/look']);
  });

  it('explains Image and Hype in the brief, on this level only', () => {
    const brief = (s: GameState) => {
      const sc = scenarioById(s.scenarioId)!;
      return h(BriefStrip, { state: s, actionsLeft: 1, objectives: sc.objectives as never, secondary: [] });
    };
    const { container } = render(brief(start()));
    fireEvent.click(container.querySelector('.brief-strip')!);
    expect(screen.getByText(en.image.howYoureDoing)).toBeDefined();
    expect(screen.getAllByRole('meter')).toHaveLength(2);
    cleanup();
    const other = render(brief(startingGame(7)));
    fireEvent.click(other.container.querySelector('.brief-strip')!);
    expect(screen.queryByRole('meter')).toBeNull();
  });
});
