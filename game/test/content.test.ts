// content.test.ts -- the three content files hold together, and nothing in code points at text that isn't there.

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import en from '../src/content/en.json';
import tuning from '../src/content/tuning.json';
import scenario from '../src/content/scenarios/first-steps.json';
import { validateEn, validateTuning, validateScenario, FLAGS, SCORE_BANDS } from '../src/content/schema';

// Names from the original 2001 game must never appear in our text. Joe: add any you know of here.
const BANNED = ['rock manager 2', 'rockmanager', 'rock manager:'];

const lookup = (root: unknown, path: string): unknown => path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), root);

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(f) && !/\.test\./.test(f)) out.push(p);
  }
  return out;
}

function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) x.forEach((v) => strings(v, out));
  else if (x && typeof x === 'object') Object.values(x).forEach((v) => strings(v, out));
  return out;
}

describe('validators', () => {
  it('accept en.json', () => expect(validateEn(en)).toEqual([]));
  it('accept tuning.json', () => expect(validateTuning(tuning)).toEqual([]));
  it('accept the scenario', () => expect(validateScenario(scenario)).toEqual([]));
  it('reject a broken scenario', () => {
    expect(validateScenario({ ...scenario, startingCash: -5 }).length).toBeGreaterThan(0);
    expect(validateScenario({ ...scenario, objectives: [] }).length).toBeGreaterThan(0);
  });
  it('reject a bad tuning number', () => {
    expect(validateTuning({ ...tuning, venues: [{ ...tuning.venues[0], demand: 3 }, ...tuning.venues.slice(1)] }).length).toBeGreaterThan(0);
  });
});

describe('scenario 1', () => {
  it('has the agreed setup', () => {
    expect(scenario.startingCash).toBe(5000);
    expect(scenario.turnLimitWeeks).toBe(24);
    expect(scenario.startingRoster.size).toBe(3);
    expect(scenario.objectives).toEqual([{ id: 'top20', kind: 'CHART_PEAK', target: 20 }]);
  });
  it('points only at text keys that exist', () => {
    const keys = [scenario.titleKey, scenario.patronKey, scenario.briefingKey, scenario.winKey, ...Object.values(scenario.loseKeys)];
    for (const k of keys) expect(typeof lookup(en, k), k).toBe('string');
  });
  it('has a briefing of about 120 words', () => {
    const words = (lookup(en, scenario.briefingKey) as string).split(/\s+/).length;
    expect(words).toBeGreaterThan(90);
    expect(words).toBeLessThan(150);
  });
});

describe('content lines up', () => {
  it('has every tuning row matched to a text row', () => {
    const same = (a: { id: string }[], b: { id: string }[], what: string) => expect(a.map((r) => r.id).sort(), what).toEqual(b.map((r) => r.id).sort());
    same(en.songs, tuning.songs, 'songs');
    same(en.rivals, tuning.rivals, 'rivals');
    same(en.venues, tuning.venues, 'venues');
    same(en.gossip, tuning.gossip, 'gossip');
    same(en.gifts, tuning.gifts, 'gifts');
    expect(en.labels.map((l) => l.id).sort()).toEqual(['megacorp', 'rustbucket', 'voltage']);
    expect(Object.keys(tuning.labels).filter((k) => en.labels.some((l) => l.id === k)).length).toBe(3);
  });
  it('has the agreed counts', () => {
    expect([en.venues.length, en.songs.length, en.rivals.length, en.reviewHeadlines.length, en.gossip.length, en.gifts.length]).toEqual([9, 12, 30, 40, 25, 10]);
    expect(en.gossip.filter((g) => g.kind === 'mood').length).toBeGreaterThan(0);
  });
  it('has a headline for every score band and every flag', () => {
    for (const b of SCORE_BANDS) expect(en.reviewHeadlines.some((h) => (h as { band?: string }).band === b), b).toBe(true);
    for (const f of FLAGS) expect(en.reviewHeadlines.some((h) => (h as { flag?: string }).flag === f), f).toBe(true);
    expect(tuning.reviews.bands.map((b) => b.id)).toEqual([...SCORE_BANDS]);
  });
  it('has one wage band, ordered, covering every skill', () => {
    const w = tuning.wages.bySkill;
    expect(w[w.length - 1].upToSkill).toBe(100);
    for (let i = 1; i < w.length; i++) expect(w[i].weekly).toBeGreaterThan(w[i - 1].weekly);
  });
});

describe('magazines', () => {
  it('match across both files and cover every star rating', () => {
    expect(en.magazines.map((m) => m.id).sort()).toEqual(tuning.magazines.map((m) => m.id).sort());
    expect(en.magazines.map((m) => m.name)).toEqual(['Queue Magazine', 'The En-em-y']);
    for (const m of en.magazines) for (let star = 1; star <= 5; star++) {
      expect(en.songReviews.filter((r) => r.magazine === m.id && r.rating === star).length, `${m.id} ${star}`).toBeGreaterThan(0);
    }
  });
  it('have rising star thresholds', () => {
    const t = tuning.songReviews.starThresholds;
    expect(t.length).toBe(4);
    for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
  });
});

describe('names', () => {
  it('never repeat', () => {
    const groups: Record<string, string[]> = {
      bandWords: [...en.names.band.a, ...en.names.band.b],
      musicianFirst: en.names.musician.first,
      musicianNick: en.names.musician.nick,
      labels: en.labels.map((l) => l.name),
      venues: en.venues.map((v) => v.name),
      songs: en.songs.map((s) => s.title),
      rivals: en.rivals.map((r) => r.name),
      gifts: en.gifts.map((g) => g.name),
      headlines: en.reviewHeadlines.map((h) => h.text),
      gossip: en.gossip.map((g) => g.text),
      magazines: en.magazines.map((m) => m.name),
      songReviews: en.songReviews.map((r) => r.text),
    };
    for (const [g, list] of Object.entries(groups)) {
      const lower = list.map((s) => s.toLowerCase());
      expect(new Set(lower).size, `${g} has a repeat`).toBe(lower.length);
    }
    // a band, venue, label or rival may not share a name with another kind either
    const all = [...groups.labels, ...groups.venues, ...groups.rivals, ...groups.songs].map((s) => s.toLowerCase());
    expect(new Set(all).size).toBe(all.length);
  });
  it('keeps ids unique', () => {
    for (const list of [en.magazines, en.songReviews, en.songs, en.rivals, en.venues, en.gossip, en.gifts, en.labels, en.reviewHeadlines]) {
      const ids = list.map((r) => r.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

describe('banned words', () => {
  it('are absent from every text', () => {
    // app.title is the remake's own title, so it is the one line not scanned
    const { app: _app, ...rest } = en;
    const text = strings(rest).join('\n').toLowerCase();
    for (const w of BANNED) expect(text.includes(w), w).toBe(false);
  });
});

describe('text keys used in code', () => {
  it('all exist in en.json', () => {
    const missing: string[] = [];
    for (const file of walk(join(__dirname, '..', 'src'))) {
      const src = readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '');
      for (const m of src.matchAll(/(?<![\w./'\"-])en\.([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*)(?!\.json)/g)) {
        if (m[1] !== 'json' && lookup(en, m[1]) === undefined) missing.push(`${file}: en.${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
