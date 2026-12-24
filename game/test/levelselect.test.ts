// Level select (g40): every level card is complete, and the NEW tags are worked out from each level's unlocks.
import { describe, expect, it } from 'vitest';
import en from '../src/content/en.json';
import { LEVELS } from '../src/content/scenarios';
import { levelPitch, levelTitle, newTagsFor } from '../src/screens/LevelSelect';

const slots = en.frame.levelSelect.levels;

describe('level select cards', () => {
  it('has six cards, and every level with files has a card in the same order', () => {
    expect(slots).toHaveLength(6);
    expect(LEVELS.map((l) => l.scenario.id)).toEqual(slots.slice(0, LEVELS.length).map((s) => s.id));
  });

  it('gives every card a real title and a description', () => {
    for (const s of slots) {
      const title = levelTitle(s.id);
      expect(title, s.id).not.toMatch(/\[|^level-|\./);
      expect(title.length, s.id).toBeGreaterThan(0);
      expect(levelPitch(s.id).length, s.id).toBeGreaterThan(0);
    }
  });

  it('names level 3 Sibling Squabbles everywhere', () => {
    expect(levelTitle('level-3')).toBe('Sibling Squabbles');
    expect(JSON.stringify(LEVELS.map((l) => l.text))).not.toContain('Two Sisters');
  });

  it('works out the NEW tags from what each level unlocks', () => {
    expect(newTagsFor('first-steps')).toEqual([]);
    expect(newTagsFor('talent-show-winners')).toEqual(['Press', 'Merch']);
    expect(newTagsFor('level-3')).toEqual(['Events', 'Feud', 'Rival', 'Festivals']);
  });

  it('names level 4 Christmas Number One, with its own pitch', () => {
    expect(levelTitle('level-4')).toBe('Christmas Number One');
    expect(levelPitch('level-4')).toContain('Christmas number one');
    expect(en.frame.levelSelect.intro).toContain('Six jobs');
  });

  it('names level 5 Final World Tour, with its own pitch', () => {
    expect(levelTitle('level-5')).toBe('Final World Tour');
    expect(levelPitch('level-5')).toContain('four old rockers');
    expect(newTagsFor('level-5')).not.toContain('???');
  });

  it('names level 6 Rags to Riches, with its own pitch', () => {
    expect(levelTitle('level-6')).toBe('Rags to Riches');
    expect(levelPitch('level-6')).toContain('No band, no money');
    expect(newTagsFor('level-6')).not.toContain('???');
    expect(newTagsFor('level-6')).toContain('Adverts');   // g65
  });
});
