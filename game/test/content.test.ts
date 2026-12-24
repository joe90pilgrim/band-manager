// content.test.ts -- the three content files hold together, and nothing in code points at text that isn't there.

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import en from '../src/content/en.json';
import tuning from '../src/content/tuning.json';
import scenario from '../src/content/scenarios/first-steps.json';
import scenarioText from '../src/content/scenarios/first-steps.en.json';
import talent from '../src/content/scenarios/talent-show.json';
import talentText from '../src/content/scenarios/talent-show.en.json';
import siblings from '../src/content/scenarios/siblings.json';
import siblingsText from '../src/content/scenarios/siblings.en.json';
import christmas from '../src/content/scenarios/christmas.json';
import christmasText from '../src/content/scenarios/christmas.en.json';
import worldTour from '../src/content/scenarios/world-tour.json';
import worldTourText from '../src/content/scenarios/world-tour.en.json';
import { SCENARIOS, scenarioById, scenarioTextById } from '../src/content/scenarios';
import { letterText, unreadLetterCount } from '../src/components/LetterCard';
import { applyAction } from '../src/state/store';
import { validateEn, validateTuning, validateScenario, validateScenarioText, FLAGS, SCORE_BANDS } from '../src/content/schema';
import { startingGame } from '../src/screens/Band';
import { bioText, quoteText } from '../src/components/MemberCard';
import { levelGossipText, textAt } from '../src/components/objectives';
import { validateDecisionText, validateLetter } from '../src/content/schema';
import { deckForScenario, allEvents, eventKind, isEligible } from '../src/sim/eventsDeck';
import { advanceWeek, type WeekContext } from '../src/sim/advanceWeek';
import type { GameState } from '../src/state/types';
import { ctxFor } from './helpers/ctx';
import { rulesFor, tuningFor, mergeTuning, difficultyOf, type Tunable } from '../src/sim/difficulty';
import { BAND_RULES, ROLES, allTraitIds } from '../src/sim/band';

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
  it('accept the level text file', () => expect(validateScenarioText(scenarioText)).toEqual([]));
  it('lists the levels in order and finds them by id', () => {
    expect(SCENARIOS.map((s) => s.id)).toEqual(['first-steps', 'talent-show-winners', 'level-3', 'level-4', 'level-5', 'level-6']);
    expect(scenarioById('first-steps')).toBe(SCENARIOS[0]);
    expect(scenarioById('nope')).toBeUndefined();
  });
  it('First Steps uses every venue in tuning.json and has no overrides', () => {
    expect(scenario.venues).toEqual(tuning.venues.map((v) => v.id));
    expect(scenario.tuningOverrides).toEqual({});
  });
  it('reject a broken scenario', () => {
    expect(validateScenario({ ...scenario, venues: [] }).length).toBeGreaterThan(0);
    expect(validateScenario({ ...scenario, tuningOverrides: 3 }).length).toBeGreaterThan(0);
    expect(validateScenarioText({ scenarios: { x: { a: 4 } } }).length).toBeGreaterThan(0);
    expect(validateScenario({ ...scenario, startingCash: -5 }).length).toBeGreaterThan(0);
    expect(validateScenario({ ...scenario, objectives: [] }).length).toBeGreaterThan(0);
  });
  it('reject a bad tuning number', () => {
    expect(validateTuning({ ...tuning, venues: [{ ...tuning.venues[0], demand: 3 }, ...tuning.venues.slice(1)] }).length).toBeGreaterThan(0);
    expect(validateTuning({ ...tuning, band: { ...tuning.band, partyAnimal: { ...tuning.band.partyAnimal, gigBoostChance: 2 } } }).length).toBeGreaterThan(0);
    expect(validateTuning({ ...tuning, band: { ...tuning.band, personality: undefined } }).length).toBeGreaterThan(0);
  });
  it('reject missing member writing', () => {
    expect(validateEn({ ...en, members: undefined }).length).toBeGreaterThan(0);
    expect(validateEn({ ...en, members: { ...en.members, quotes: [{ id: 'x', tag: 'any', happy: 'Hi' }] } }).length).toBeGreaterThan(0);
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
    for (const k of keys) expect(typeof lookup(scenarioText, k), k).toBe('string');
  });
  it('has a briefing of about 120 words', () => {
    const words = (lookup(scenarioText, scenario.briefingKey) as string).split(/\s+/).length;
    expect(words).toBeGreaterThan(90);
    expect(words).toBeLessThan(150);
  });
});

describe('scenario 2: Talent Show', () => {
  it('is valid and has the agreed setup', () => {
    expect(validateScenario(talent)).toEqual([]);
    expect(validateScenarioText(talentText)).toEqual([]);
    expect(scenarioById('talent-show-winners')).toBe(SCENARIOS[1]);
    expect(talent.startingRoster.size).toBe(4);
    expect(talent.startingHype).toBe(70);
    expect(talent.turnLimitWeeks).toBe(16);
    expect(talent.startingCash).toBeGreaterThan(scenario.startingCash);
    expect(talent.objectives).toEqual([{ id: 'two-top-tens', kind: 'CHART_HITS', count: 2, target: 10 }]);
  });
  it('points only at text keys that exist', () => {
    const keys = [talent.titleKey, talent.patronKey, talent.briefingKey, talent.winKey, ...Object.values(talent.loseKeys)];
    for (const k of keys) expect(typeof lookup(talentText, k), k).toBe('string');
  });
  it('has a word for every own venue, and every other venue exists in tuning.json', () => {
    const own = talent.venues.filter((v) => typeof v !== 'string') as { id: string }[];
    for (const v of own) expect(talentText.venues.some((w) => w.id === v.id), v.id).toBe(true);
    for (const v of talent.venues) if (typeof v === 'string') expect(tuning.venues.some((t) => t.id === v), v).toBe(true);
    expect(talent.venues.length).toBe(7);
  });
  it('has a rules set that builds, with every venue named', () => {
    const rules = rulesFor('talent-show-winners', 'normal');
    expect(rules.gigs.venues.length).toBe(7);
    for (const v of rules.gigs.venues) expect(v.blurb.length, v.id).toBeGreaterThan(0);
  });
  it('has 10 to 12 gossip lines with the {name} gap, and short member lines', () => {
    expect(talentText.gossip.length).toBeGreaterThanOrEqual(10);
    expect(talentText.gossip.length).toBeLessThanOrEqual(12);
    for (const g of talentText.gossip) expect(g.text).toContain('{name}');
    for (const b of talentText.members.bios) expect(b.text.length, b.id).toBeLessThanOrEqual(110);
    for (const q of talentText.members.quotes) for (const v of [q.happy, q.neutral, q.fedUp]) expect(v.length, q.id).toBeLessThanOrEqual(70);
  });
  it('starts as its own level, with its own hype, roster and words', () => {
    const g = startingGame(7, { levelId: 'talent-show-winners' });
    expect(g.scenarioId).toBe('talent-show-winners');
    expect(g.band.hype).toBe(70);
    expect(g.cash).toBe(8000);
    expect(g.band.members.length).toBe(4);
    for (const m of g.band.members) {
      expect(bioText(m), m.id).toBeTruthy();
      expect(quoteText(m), m.id).toBeTruthy();
    }
    expect(startingGame(7).scenarioId).toBe('first-steps');
    expect(startingGame(7).band.hype).toBe(0);
  });
  it('uses its own gossip, and First Steps keeps the shared gossip', () => {
    const own = rulesFor('talent-show-winners', 'normal').band.gossip.filter((x) => !x.trait);
    expect(own.map((x) => x.id)).toEqual(talentText.gossip.map((x) => x.id));
    for (const x of own) expect(levelGossipText(x.id), x.id).toContain('{name}');
    expect(rulesFor('first-steps', 'normal').band.gossip.filter((x) => !x.trait).length).toBe(25);
  });
  it('keeps the banned words out', () => {
    const text = strings(talentText).join('\n').toLowerCase();
    for (const w of BANNED) expect(text.includes(w), w).toBe(false);
  });
});

describe('scenario 3: Siblings', () => {
  it('is valid and has the agreed setup', () => {
    expect(validateScenario(siblings)).toEqual([]);
    expect(validateScenarioText(siblingsText)).toEqual([]);
    expect(scenarioById('level-3')).toBe(SCENARIOS[2]);
    expect(siblings.turnLimitWeeks).toBe(20);
    expect(siblings.startingRoster.size).toBe(5);
    expect(siblings.unlockedSystems).toEqual(expect.arrayContaining([...talent.unlockedSystems, 'events']));
    expect(siblings.objectives).toEqual([{ id: 'proper-act', kind: 'ALL_OF', objectives: [
      { id: 'top-ten-single', kind: 'CHART_PEAK', target: 10 }, { id: 'both-siblings', kind: 'BAND_INTACT', memberIds: ['start-0', 'start-1'] },
      { id: 'festival-slot', kind: 'FESTIVAL_SLOT', minSlot: 'opening', byWeek: 15 },   // g36
    ] }]);
  });
  it('points only at text keys that exist', () => {
    const keys = [siblings.titleKey, siblings.patronKey, siblings.briefingKey, siblings.winKey, ...Object.values(siblings.loseKeys), ...siblings.startingRoster.fixedMembers.map((f) => f.nameKey)];
    for (const k of keys) expect(typeof lookup(siblingsText, k), k).toBe('string');
  });
  it('has a word for every own venue, and every other venue exists in tuning.json', () => {
    const own = siblings.venues.filter((v) => typeof v !== 'string') as { id: string }[];
    for (const v of own) expect(siblingsText.venues.some((w) => w.id === v.id), v.id).toBe(true);
    for (const v of siblings.venues) if (typeof v === 'string') expect(tuning.venues.some((t) => t.id === v), v).toBe(true);
    const rules = rulesFor('level-3', 'normal');
    expect(rules.gigs.venues.length).toBe(6);
    for (const v of rules.gigs.venues) expect(v.blurb.length, v.id).toBeGreaterThan(0);
  });
  it('has 10 to 12 gossip lines, all matched to the tuning rows, and short member lines', () => {
    expect(siblingsText.gossip.length).toBeGreaterThanOrEqual(10);
    expect(siblingsText.gossip.length).toBeLessThanOrEqual(12);
    const ids = (siblings.tuningOverrides as { levelGossip: { id: string }[] }).levelGossip.map((g) => g.id);
    expect(siblingsText.gossip.map((g) => g.id)).toEqual(ids);
    for (const g of siblingsText.gossip) expect(g.text).toContain('{name}');
    for (const b of siblingsText.members.bios) expect(b.text.length, b.id).toBeLessThanOrEqual(110);
    for (const q of siblingsText.members.quotes) for (const v of [q.happy, q.neutral, q.fedUp]) expect(v.length, q.id).toBeLessThanOrEqual(70);
  });
  it('has four level-only events, each with words for every choice', () => {
    const deck = deckForScenario(scenarioById('level-3'))!;
    expect(deck.extra.length).toBe(4);
    const mine = allEvents(deck).filter((e) => deck.extra.some((x) => x.id === e.id));
    expect(mine.length).toBe(4);
    const templates = Object.fromEntries(mine.map((e) => [eventKind(e.id), { choices: e.choices }]));
    expect(validateDecisionText((siblingsText as unknown as { decisions: { kinds: unknown } }).decisions.kinds, templates)).toEqual([]);
    for (const e of mine) expect(e.choices.some((c) => c.id === e.default), e.id).toBe(true);
  });
  it('starts with the two siblings as listed, and the rest rolled', () => {
    const g = startingGame(7, { levelId: 'level-3' });
    expect(g.band.hype).toBe(25);
    expect(g.cash).toBe(4000);
    expect(g.band.members.length).toBe(5);
    const [leah, nell] = g.band.members;
    expect([leah.id, leah.role, leah.name, leah.skill]).toEqual(['start-0', 'vocals', 'Leah Murphy', 58]);
    expect([nell.id, nell.role, nell.name, nell.skill]).toEqual(['start-1', 'guitar', 'Nell Murphy', 60]);
    expect(leah.traits).toEqual(['betterLive', 'unpredictable', 'party_animal']);
    expect(nell.traits).toEqual(['betterStudio', 'purist', 'perfectionist']);
    expect(nell.locked).toBeUndefined();
    expect(bioText(nell)).toContain('Writes every song');
    expect(textAt('decisions.kinds.event_sibJumper.headline')).toContain('{name}');
    for (const m of g.band.members.slice(2)) { expect(m.skill).toBeGreaterThanOrEqual(40); expect(m.skill).toBeLessThanOrEqual(60); }
  });
  it('can be played to the end from a fixed seed, and runs the events deck', () => {
    for (const seed of [12345, 777]) {
      let s = startingGame(seed, { name: 'X', levelId: 'level-3' });
      let w = 0;
      while (!s.outcome && w < 30) { s = advanceWeek(s, ctxFor(s)).state; w++; }
      expect(s.outcome, String(seed)).toBeTruthy();
      expect(w).toBeLessThanOrEqual(20);
    }
  });
  it('keeps the banned words out', () => {
    const text = strings(siblingsText).join('\n').toLowerCase();
    for (const w of BANNED) expect(text.includes(w), w).toBe(false);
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
    const generic = tuning.gossip.filter((g) => !('trait' in g));
    expect([en.venues.length, en.songs.length, en.rivals.length, en.reviewHeadlines.length, generic.length, en.gifts.length]).toEqual([9, 12, 30, 40, 25, 10]);
    expect(en.gossip.filter((g) => g.kind === 'mood').length).toBeGreaterThan(0);
  });
  it('has gossip text that agrees with its tuning row on the kind', () => {
    for (const t of tuning.gossip) expect(en.gossip.find((g) => g.id === t.id)?.kind, t.id).toBe(t.kind);
  });
});

describe('member writing (g17)', () => {
  const traits = allTraitIds(BAND_RULES);
  const known = new Set<string>([...traits, ...ROLES, 'any']);
  const m = en.members;
  const tagged = (list: { tag: string }[], tag: string) => list.filter((l) => l.tag === tag).length;

  it('tags every line with a trait, a role or "any"', () => {
    for (const l of [...m.bios, ...m.quirks, ...m.quotes]) expect(known.has(l.tag), `${l.id}: ${l.tag}`).toBe(true);
    for (const g of tuning.gossip) if ('trait' in g) expect(traits, g.id).toContain(g.trait);
  });
  it('has writing for every trait, and something for a member with no traits', () => {
    for (const t of traits) {
      expect(tagged(m.bios, t), `bios ${t}`).toBeGreaterThanOrEqual(6);
      expect(tagged(m.quirks, t), `quirks ${t}`).toBeGreaterThanOrEqual(3);
      expect(tagged(m.quotes, t), `quotes ${t}`).toBeGreaterThanOrEqual(3);
      expect(tuning.gossip.filter((g) => 'trait' in g && g.trait === t).length, `gossip ${t}`).toBeGreaterThanOrEqual(2);
    }
    for (const r of ROLES) expect(tagged(m.bios, r) + tagged(m.bios, 'any'), `bios ${r}`).toBeGreaterThanOrEqual(2);
    expect(tagged(m.quirks, 'any')).toBeGreaterThanOrEqual(3);
    expect(tagged(m.quotes, 'any')).toBeGreaterThanOrEqual(3);
  });
  it('has every tagged gossip line written, with the {name} gap', () => {
    for (const g of tuning.gossip) {
      if (!('trait' in g)) continue;
      const line = en.gossip.find((x) => x.id === g.id);
      expect(line, g.id).toBeDefined();
      expect(line!.text, g.id).toContain('{name}');
    }
  });
  it('has a happy, a neutral and a fed-up version of every quote, all different', () => {
    for (const q of m.quotes) expect(new Set([q.happy, q.neutral, q.fedUp]).size, q.id).toBe(3);
  });
  it('never repeats an id or a line', () => {
    for (const list of [m.bios, m.quirks, m.quotes]) expect(new Set(list.map((l) => l.id)).size).toBe(list.length);
    const text = [...m.bios.map((b) => b.text), ...m.quirks.map((q) => q.text), ...m.quotes.flatMap((q) => [q.happy, q.neutral, q.fedUp])].map((s) => s.toLowerCase());
    expect(new Set(text).size).toBe(text.length);
  });
  it('keeps each line short enough for a phone card', () => {
    for (const b of m.bios) expect(b.text.length, b.id).toBeLessThanOrEqual(110);
    for (const q of m.quotes) for (const v of [q.happy, q.neutral, q.fedUp]) expect(v.length, q.id).toBeLessThanOrEqual(70);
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

describe('g39: pounds and wording', () => {
  it('has no dollar sign in any player-facing text', () => {
    for (const [name, doc] of Object.entries({ en, first: scenarioText, talent: talentText, siblings: siblingsText })) {
      expect(JSON.stringify(doc).includes('$'), name).toBe(false);
    }
  });
  it('shows money as whole pounds, rounded down', async () => {
    const { money } = await import('../src/components/MemberCard');
    expect(money(910)).toBe('£910');
    expect(money(4317.5)).toBe('£4,317');
    expect(money(-12.9)).toBe('-£12');
  });
  it('reads an ALL_OF brief as one sentence', async () => {
    const { objectiveLabel } = await import('../src/components/objectives');
    const o = { id: 'x', kind: 'ALL_OF', objectives: [
      { id: 'a', kind: 'CHART_PEAK', target: 10 }, { id: 'b', kind: 'BAND_INTACT' }, { id: 'c', kind: 'FESTIVAL_SLOT', minSlot: 'opening' }] };
    expect(objectiveLabel(o)).toBe('Get a single into the Top 10, keep the band together and play a festival (opening slot or better)');
  });
});

describe('welcome letters (g46)', () => {
  const TABS = ['band', 'studio', 'release', 'gigs', 'prFixer'];
  // each section a letter can point at, and the system a level must unlock for that section to show
  const SECTION_SYSTEM: Record<string, string> = {
    gigs: 'localGigs', merch: 'merch', festivals: 'festivals', scandals: 'scandals', interviews: 'interviews', rival: 'rival', rehab: 'rehab',
    tours: 'tours', crew: 'crew',
    hits: 'label',   // g58: on the Release tab, which the level 5 letter points at
  };

  it('every level has a valid letter, and the letter text is found for it', () => {
    for (const s of SCENARIOS) {
      const text = scenarioTextById(s.id) as { letter?: unknown } | undefined;
      expect(text?.letter, s.id).toBeDefined();
      expect(validateLetter(text?.letter), s.id).toEqual([]);
      expect(letterText(s.id), s.id).toBeDefined();
    }
  });

  it('every "Show me" points at a real tab and section, unlocked on that level', () => {
    for (const s of SCENARIOS) {
      for (const f of letterText(s.id)!.whatsNew) {
        if (f.section) expect(f.tab, `${s.id} ${f.title}`).toBeDefined();
        if (f.tab) {
          expect(TABS, `${s.id} ${f.title}`).toContain(f.tab);
          if (f.tab === 'prFixer') expect(s.unlockedSystems, `${s.id} ${f.title}`).toContain('prFixer');
        }
        if (f.section) {
          expect(Object.keys(SECTION_SYSTEM), `${s.id} ${f.title}`).toContain(f.section);
          expect(s.unlockedSystems, `${s.id} ${f.title}`).toContain(SECTION_SYSTEM[f.section]);
        }
      }
    }
  });

  it('a new game of each level starts with its letter unread, and reading it clears the badge', () => {
    for (const s of SCENARIOS) {
      const g = startingGame(1, { levelId: s.id });
      expect(g.letters).toEqual([{ id: s.id, read: false }]);
      expect(unreadLetterCount(g.letters)).toBe(1);
      const after = applyAction(g, { type: 'readLetter', args: { id: s.id } });
      expect(unreadLetterCount(after.letters)).toBe(0);
      expect(applyAction(after, { type: 'readLetter', args: { id: s.id } })).toBe(after);
    }
  });

  it('the validator rejects a letter with no how-to', () => {
    expect(validateLetter({ from: 'a', who: 'b', sign: 'c', opening: ['x'], whatsNew: [] }).length).toBeGreaterThan(0);
  });
});

describe('scenario 4: Christmas Number One (g52)', () => {
  it('is valid and has the agreed setup', () => {
    expect(validateScenario(christmas)).toEqual([]);
    expect(validateScenarioText(christmasText)).toEqual([]);
    expect(scenarioById('level-4')).toBe(SCENARIOS[3]);
    expect(christmas.turnLimitWeeks).toBe(20);
    expect(christmas.calendar).toEqual({ startDay: 10, startMonth: 8 });
    expect(christmas.startingCash).toBeGreaterThan(0);   // g55: the amount itself is tuning
    expect(christmas.startingHype).toBe(85);
    expect(christmas.objectives).toEqual([{ id: 'christmas-number-one', kind: 'CHART_NUMBER_ONE_BY_WEEK', week: 20 }]);
    expect(christmas.unlockedSystems).toEqual([...siblings.unlockedSystems.filter((x) => x !== 'festivals'), 'rehab']);   // g54: and rehab
    expect((christmas as { feud?: unknown }).feud).toBeUndefined();
    expect((christmas as { festivals?: unknown }).festivals).toBeUndefined();
  });
  it('points only at text keys that exist', () => {
    const keys = [christmas.titleKey, christmas.patronKey, christmas.briefingKey, christmas.winKey, ...Object.values(christmas.loseKeys),
      ...christmas.startingRoster.fixedMembers.map((f) => f.nameKey), ...Object.entries(christmas.rival).filter(([k]) => k.endsWith('Key')).map(([, v]) => v as string)];
    for (const k of keys) expect(typeof lookup(christmasText, k), k).toBe('string');
    for (const k of (christmas.tuningOverrides.band as { lockedSulkLines: string[] }).lockedSulkLines) expect(typeof lookup(christmasText, k), k).toBe('string');
    expect(christmasText.scenarios.christmas.pitch.length).toBeGreaterThan(0);
  });
  it('has five fixed, locked members: skill 70 to 85, ego 80 to 95, high star quality, one per role', () => {
    const r = christmas.startingRoster;
    expect(r.lockedMembers).toEqual(['start-0', 'start-1', 'start-2', 'start-3', 'start-4']);
    expect(r.roles).toEqual(['vocals', 'guitar', 'bass', 'drums', 'keys']);
    for (const f of r.fixedMembers) {
      expect(f.skill, f.id).toBeGreaterThanOrEqual(70); expect(f.skill, f.id).toBeLessThanOrEqual(85);
      expect(f.ego, f.id).toBeGreaterThanOrEqual(80); expect(f.ego, f.id).toBeLessThanOrEqual(95);
      expect(f.starQuality, f.id).toBeGreaterThanOrEqual(80);
    }
    const g = startingGame(7, { levelId: 'level-4' });
    expect(g.cash).toBe(christmas.startingCash);
    expect(g.band.hype).toBe(85);
    expect(g.band.members.map((m) => [m.name, m.role])).toEqual([
      ['Dane Valour', 'vocals'], ['Crispin Vole', 'guitar'], ['Big Tony Marl', 'bass'], ['Roxanne Thunder', 'drums'], ['Lady Jessamy Pike', 'keys'],
    ]);
    for (const m of g.band.members) { expect(m.locked, m.name).toBe(true); expect(m.ego, m.name).toBeGreaterThanOrEqual(80); expect(m.starQuality, m.name).toBeGreaterThanOrEqual(80); }
    expect(bioText(g.band.members[0])).toContain('biggest song');
  });
  it('eases the ego clash numbers for this level only', () => {
    const rules = rulesFor('level-4', 'normal');
    expect(rules.band.band.weekly.chemistryClashPenalty).toBe(0.02);
    expect(rules.band.mood.egoClashMoodPenalty).toBe(1);
    expect(rulesFor('level-3', 'normal').band.band.weekly.chemistryClashPenalty).toBe(0.08);
    expect(rulesFor('level-3', 'normal').band.mood.egoClashMoodPenalty).toBe(6);
  });
  it('has a word for every own venue, a season only on the seasonal ones, and room to play every week', () => {
    const own = christmas.venues as { id: string; fromWeek?: number; toWeek?: number }[];
    for (const v of own) expect(christmasText.venues.some((w) => w.id === v.id), v.id).toBe(true);
    const rules = rulesFor('level-4', 'normal');
    expect(rules.gigs.venues.length).toBe(7);
    for (const v of rules.gigs.venues) expect(v.blurb.length, v.id).toBeGreaterThan(0);
    const season = (id: string) => [own.find((v) => v.id === id)!.fromWeek, own.find((v) => v.id === id)!.toWeek];
    expect(season('bonfire-night')).toEqual([13, 13]);
    expect(season('lights-switch-on')).toEqual([15, 16]);
    expect(season('shopping-grotto')).toEqual([17, 19]);
    expect(season('office-party-circuit')).toEqual([17, 19]);
    expect(own.filter((v) => v.fromWeek === undefined).length).toBe(3);
  });
  it('has 12 gossip lines matched to the tuning rows, and short member lines', () => {
    expect(christmasText.gossip.length).toBe(12);
    const ids = (christmas.tuningOverrides as unknown as { levelGossip: { id: string }[] }).levelGossip.map((g) => g.id);
    expect(christmasText.gossip.map((g) => g.id)).toEqual(ids);
    for (const g of christmasText.gossip) expect(g.text).toContain('{name}');
    for (const b of christmasText.members.bios) expect(b.text.length, b.id).toBeLessThanOrEqual(110);
    for (const q of christmasText.members.quotes) for (const v of [q.happy, q.neutral, q.fedUp]) expect(v.length, q.id).toBeLessThanOrEqual(70);
    for (const f of christmas.startingRoster.fixedMembers) {
      expect(christmasText.members.bios.some((b) => b.id === f.bio), f.bio).toBe(true);
      expect(christmasText.members.quirks.some((b) => b.id === f.quirk), f.quirk).toBe(true);
      expect(christmasText.members.quotes.some((b) => b.id === f.quote), f.quote).toBe(true);
    }
  });
  it('has four level-only events, each with words for every choice', () => {
    const deck = deckForScenario(scenarioById('level-4'))!;
    expect(deck.extra.length).toBe(4);
    const mine = allEvents(deck).filter((e) => deck.extra.some((x) => x.id === e.id));
    expect(mine.length).toBe(4);
    const templates = Object.fromEntries(mine.map((e) => [eventKind(e.id), { choices: e.choices }]));
    expect(validateDecisionText((christmasText as unknown as { decisions: { kinds: unknown } }).decisions.kinds, templates)).toEqual([]);
    for (const e of mine) expect(e.choices.some((c) => c.id === e.default), e.id).toBe(true);
  });
  it('has a welcome letter that validates', () => {
    expect(validateLetter(christmasText.letter)).toEqual([]);
    expect(christmasText.letter.whatsNew.length).toBeGreaterThanOrEqual(3);
  });
  it('keeps the banned words out', () => {
    const text = strings(christmasText).join('\n').toLowerCase();
    for (const w of BANNED) expect(text.includes(w), w).toBe(false);
  });

  // The level, played as the app plays it: the level's own objectives, rules and week numbers.
  const levelCtx = (s: GameState): WeekContext => {
    const sc = scenarioById(s.scenarioId)!;
    return {
      tuning: tuningFor(mergeTuning(tuning as Tunable & typeof tuning, sc.tuningOverrides), difficultyOf(s)).week as WeekContext['tuning'],
      scenario: { turnLimitWeeks: sc.turnLimitWeeks, objectives: sc.objectives as never },
      rules: rulesFor(sc.id, difficultyOf(s)),
    };
  };
  const playOut = (s0: GameState): GameState => {
    let s = s0, w = 0;
    while (!s.outcome && w < 30) { s = advanceWeek(s, levelCtx(s)).state; w++; }
    return s;
  };

  it('can be played to a loss, and the loss has its own words', () => {
    for (const seed of [12345, 777]) {
      const s = playOut(startingGame(seed, { name: 'X', levelId: 'level-4' }));
      expect(s.outcome?.result, String(seed)).toBe('lost');
      expect(s.outcome!.week, String(seed)).toBeLessThanOrEqual(20);
      expect(typeof lookup(christmasText, christmas.loseKeys[s.outcome!.cause as 'bankrupt' | 'timeout' | 'bandCollapse']), String(seed)).toBe('string');
    }
  });
  it('can be played to a win: the band is number one in Christmas week', () => {
    // Nothing the favourite could sell beats a single that sells like this one, so only week 20's chart decides it.
    // g55: label marketing counts for nothing on this level, so the push comes from a radio session's extra airplay:
    // ten times the most any act on the level (the favourite's Christmas single included) could sell in a week.
    const XR = rulesFor('level-4', 'normal').chart;
    const fav = XR.rivalAct!.christmasSingle!;
    const strongest = Math.max(fav.popularity * fav.quality, ...XR.rivals.map((r) => (r.basePopularity + XR.rivalAct!.popularityBonus) * XR.rivalQualityMax));
    const boost = Math.ceil(10 * strongest * XR.rivalUnitsPerPopularity * (1 + XR.rivalWobble));
    const g = startingGame(12345, { name: 'X', levelId: 'level-4' });
    const rec = { id: 'rec-1', songId: 'song-1' };
    const info = { recordingId: 'rec-1', songId: 'song-1', bookingId: 'b1', studioTier: 'pro', week: 1, takeId: 't1', technicalScore: 10, productionScore: 10, hitPotential: 100, styleTag: 'rock', mixLevels: {} };
    const release = { id: 'release-1', recordingIds: ['rec-1'], type: 'single', title: 'Bells on the Bypass', labelId: 'self', coverAppeal: 100, releaseWeek: 19, totalSales: 0, weeklySales: 0, peakChartPos: null, currentChartPos: null, hype: 100, royaltyRate: 1, marketingSupport: 1000, curve: 'bigLaunch', radioBoost: { units: boost, fromWeek: 19, untilWeek: 20 } };
    let s = { ...g, week: 19, band: { ...g.band, hype: 100 }, recordings: [rec], recordingInfo: { 'rec-1': info }, releases: [release] } as unknown as GameState;
    s = playOut(s);
    expect(s.outcome?.result).toBe('won');
    expect(s.outcome?.week).toBe(20);
    expect(s.outcome?.objectiveId).toBe('christmas-number-one');
    expect(s.releases[0].currentChartPos).toBe(1);
  });
});

describe('scenario 5: Final World Tour (g58)', () => {
  const r = worldTour.startingRoster;
  it('is valid, and points only at text keys that exist', () => {
    expect(validateScenario(worldTour)).toEqual([]);
    expect(validateScenarioText(worldTourText)).toEqual([]);
    expect(scenarioById('level-5')).toBe(SCENARIOS[4]);
    const keys = [worldTour.titleKey, worldTour.patronKey, worldTour.briefingKey, worldTour.winKey, ...Object.values(worldTour.loseKeys), 'scenarios.worldTour.pitch', 'scenarios.worldTour.loseTourLoss',
      ...r.fixedMembers.map((f) => f.nameKey), ...worldTour.backCatalogue.map((h) => h.titleKey), ...Object.entries(worldTour.rival).filter(([k]) => k.endsWith('Key')).map(([, v]) => v)];
    for (const k of keys) expect(typeof lookup(worldTourText, k), k).toBe('string');
  });
  it('has four founders, each rusty, one per role, and nobody to hire', () => {
    expect(r.roles).toEqual(['vocals', 'guitar', 'bass', 'drums']);
    expect(r.fixedMembers.map((f) => f.id)).toEqual(['start-0', 'start-1', 'start-2', 'start-3']);
    const g = startingGame(7, { levelId: 'level-5' });
    expect(g.band.members.map((m) => m.name)).toEqual(['Duke Merriweather', 'Gordon Thrupp', 'Barry Plume', 'Mona Eliza']);
    for (const m of g.band.members) {
      expect(m.founder, m.name).toBe(true); expect(m.locked, m.name).toBeUndefined();
      expect(m.skill, m.name).toBeLessThan(m.peakSkill!);
    }
    expect(rulesFor('level-5', 'normal').band.band.maxMembers).toBe(4);
    expect(worldTour.unlockedSystems).not.toContain('hiring');
    for (const x of ['scandals', 'rehab', 'festivals']) expect(worldTour.unlockedSystems).not.toContain(x);
    expect((worldTour as { calendar?: unknown }).calendar).toBeUndefined();
  });
  it('has its own words for every founder, venue, gossip line and event', () => {
    const ids = (list: { id: string }[]) => list.map((x) => x.id);
    for (const f of r.fixedMembers) {
      expect(ids(worldTourText.members.bios)).toContain(f.bio);
      expect(ids(worldTourText.members.quirks)).toContain(f.quirk);
      expect(ids(worldTourText.members.quotes)).toContain(f.quote);
      const words = (worldTourText.founders as Record<string, Record<string, string>>)[f.id];
      for (const k of ['short', 'moodLabel', 'headline', 'story']) expect(words[k], `${f.id}.${k}`).toBeTruthy();
    }
    for (const b of worldTourText.members.bios) expect(b.text.length, b.id).toBeLessThanOrEqual(110);
    for (const q of worldTourText.members.quotes) for (const v of [q.happy, q.neutral, q.fedUp]) expect(v.length, q.id).toBeLessThanOrEqual(70);
    expect(ids(worldTourText.venues)).toEqual(ids(worldTour.venues));
    expect(worldTourText.gossip.length).toBe(12);
    expect(ids(worldTourText.gossip)).toEqual(ids(worldTour.tuningOverrides.levelGossip));
    for (const g of worldTourText.gossip) expect(g.text).toContain('{name}');
    const deck = deckForScenario(scenarioById('level-5'))!;
    const mine = allEvents(deck).filter((e) => deck.extra.some((x) => x.id === e.id));
    expect(mine.length).toBe(8);   // g58's four, and g60's four that only happen on tour
    const templates = Object.fromEntries(mine.map((e) => [eventKind(e.id), { choices: e.choices }]));
    expect(validateDecisionText(worldTourText.decisions.kinds, templates)).toEqual([]);
    for (const e of mine) expect(e.choices.some((c) => c.id === e.default), e.id).toBe(true);
  });
  it('has a welcome letter, and keeps the banned words out', () => {
    expect(validateLetter(worldTourText.letter)).toEqual([]);
    const text = strings(worldTourText).join('\n').toLowerCase();
    for (const w of BANNED) expect(text.includes(w), w).toBe(false);
  });
  it('the validator catches a bad old hit, a best below the skill now, and founders with no words for leaving', () => {
    const broken = (over: object) => validateScenario({ ...worldTour, ...over });
    expect(broken({ backCatalogue: [{ ...worldTour.backCatalogue[0], style: 'polka' }] }).length).toBe(1);
    expect(broken({ backCatalogue: [worldTour.backCatalogue[0], worldTour.backCatalogue[0]] })).toEqual([expect.stringContaining('used twice')]);
    expect(broken({ startingRoster: { ...r, fixedMembers: [{ ...r.fixedMembers[0], peakSkill: 1 }] } })).toEqual([expect.stringContaining('peakSkill')]);
    expect(broken({ loseKeys: { ...worldTour.loseKeys, founderLeft: undefined } })[0]).toContain('founderLeft');
  });
});

describe('scenario 6: Rags to Riches (g64)', () => {
  const rags = scenarioById('level-6')!;
  const words = scenarioTextById('level-6') as any;

  it('accepts an empty roster, and still wants roles for anybody else', () => {
    expect(validateScenario(rags)).toEqual([]);
    expect(validateScenarioText(words)).toEqual([]);
    expect(rags.startingRoster).toMatchObject({ size: 0, roles: [] });
    expect(validateScenario({ ...rags, startingRoster: { ...rags.startingRoster, roles: ['drums'] } }).length).toBeGreaterThan(0);
    expect(validateScenario({ ...rags, startingRoster: { ...rags.startingRoster, size: 1 } }).length).toBeGreaterThan(0);
  });

  it('has every word the level points at', () => {
    const keys = [rags.titleKey, rags.patronKey, rags.briefingKey, rags.winKey, ...Object.values(rags.loseKeys), 'scenarios.ragsToRiches.pitch', 'scenarios.ragsToRiches.winHeadline',
      ...Object.entries(rags.rival!).filter(([k]) => k.endsWith('Key')).map(([, v]) => v as string)];
    for (const k of keys) expect(typeof lookup(words, k), k).toBe('string');
    expect(words.venues.map((v: { id: string }) => v.id)).toEqual(rags.venues.map((v) => (v as { id: string }).id));
    expect(words.gossip.map((g: { id: string }) => g.id)).toEqual((rags.tuningOverrides.levelGossip as { id: string }[]).map((g) => g.id));
    for (const g of words.gossip) expect(levelGossipText(g.id)).toBe(g.text);
  });

  it('has enough lines for a band of strangers, for every job', () => {
    for (const k of ['bios', 'quirks', 'quotes']) expect(words.members[k].length, k).toBeGreaterThanOrEqual(20);
    for (const role of ROLES) for (const k of ['bios', 'quirks', 'quotes']) expect(words.members[k].some((l: { tag: string }) => l.tag === role), `${role} ${k}`).toBe(true);
    for (const b of words.members.bios) expect(b.text.length, b.id).toBeLessThanOrEqual(110);
    for (const q of words.members.quotes) for (const v of [q.happy, q.neutral, q.fedUp]) expect(v.length, q.id).toBeLessThanOrEqual(70);
  });

  it('has its own events with words for every choice, and draws nothing while there is nobody', () => {
    const deck = deckForScenario(rags)!;
    const mine = allEvents(deck).filter((e) => e.id.startsWith('rags'));
    expect(mine).toHaveLength(4);
    const templates = Object.fromEntries(mine.map((e) => [eventKind(e.id), { choices: e.choices }]));
    expect(validateDecisionText(words.decisions.kinds, templates)).toEqual([]);
    for (const e of mine) expect(e.choices.some((c) => c.id === e.default), e.id).toBe(true);
    const g = { ...startingGame(7, { levelId: 'level-6' }), week: 8 };
    for (const e of allEvents(deck)) expect(isEligible(e, g, deck, { gigPlayed: false }), e.id).toBe(false);
  });

  it('starts with nobody, and keeps the banned words out', () => {
    const g = startingGame(7, { levelId: 'level-6' });
    expect(g.band.members).toEqual([]);
    expect(g.band.chemistry).toBe(0);
    expect(g.songs).toEqual([]);
    expect(g.cash).toBe(rags.startingCash);
    expect(g.band.hype).toBe(rags.startingHype);
    const text = strings(words).join('\n').toLowerCase();
    for (const w of BANNED) expect(text.includes(w), w).toBe(false);
  });
});
