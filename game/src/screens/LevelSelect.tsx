// LevelSelect.tsx -- the list of levels, in order (g20). Four looks: won, playable, locked, coming soon.
// Which levels are open comes from the campaign progress; ?debug=1 opens every level that has files.
// The words are in en.json (frame.levelSelect), the level titles in each level's own text file.

import { useEffect, useState } from 'preact/hooks';
import en from '../content/en.json';
import { LEVELS } from '../content/scenarios';
import type { ScenarioDefinition } from '../content/schema';
import { textAt } from '../components/objectives';
import { fmt } from '../components/MemberCard';
import { bestScore, emptyProgress, isUnlocked, type CampaignProgress } from '../state/campaign';
import { ActionBar } from '../components/ActionBar';
import './levelselect.css';

const t = en.frame.levelSelect;

interface Slot { id: string; title?: string; pitch: string }
const SLOTS = t.levels as Slot[];

/** What a level adds on top of the one before it, worked out from the levels' own files so a new system can't be forgotten. */
const hasTag = (sc: ScenarioDefinition | undefined, tag: (typeof t.newTags)[number]): boolean =>
  !!sc && (tag.id === 'feud' ? !!sc.feud : tag.systems.some((x) => sc.unlockedSystems.includes(x)));
export const newTagsFor = (id: string): string[] => {
  const i = SLOTS.findIndex((s) => s.id === id);
  const now = filesFor(id);
  if (!now) return [t.newUnknown];
  const before = i > 0 ? filesFor(SLOTS[i - 1].id) : undefined;
  if (!before) return [];
  return t.newTags.filter((tag) => hasTag(now, tag) && !hasTag(before, tag)).map((tag) => tag.name);
};
/** The level's one or two line description: from its own text file if it has one, else the line in en.json. */
export const levelPitch = (id: string): string => {
  const f = filesFor(id);
  const key = f?.titleKey.replace(/\.title$/, '.pitch');
  const own = key ? textAt(key) : '';
  return own && own !== key ? own : (SLOTS.find((s) => s.id === id)?.pitch ?? '');
};

const filesFor = (id: string) => LEVELS.find((l) => l.scenario.id === id)?.scenario;
/** The level's title: from its own files if it has them, else the placeholder in en.json. */
export const levelTitle = (id: string): string => {
  const f = filesFor(id);
  return f ? textAt(f.titleKey) : (SLOTS.find((s) => s.id === id)?.title ?? id);
};

const newTag = (id: string) => {
  const tags = newTagsFor(id);
  return tags.length > 0 ? <span class="ls-new">{fmt(t.new, { systems: tags.join(', ') })}</span> : null;
};

export function LevelSelect(props: {
  load: () => Promise<CampaignProgress>;
  debug: boolean;
  onPlay: (id: string) => void;
  onBack: () => void;
}) {
  const [progress, setProgress] = useState<CampaignProgress>(emptyProgress);
  useEffect(() => { void props.load().then(setProgress); }, []);
  const order = LEVELS.map((l) => l.scenario.id);

  return (
    <section class="frame-screen levelselect" aria-label={t.title}>
      <div class="ls-head">
        <h1 class="stamp">{t.title}</h1>
        {props.debug && <span class="ls-debug-stamp">{t.debugStamp}</span>}
      </div>
      <p class="blurb ls-intro">{t.intro}</p>
      <ol class="ls-list">
        {SLOTS.map((slot, i) => {
          const title = levelTitle(slot.id);
          const num = <span class="ls-num" aria-hidden="true">{i + 1}</span>;
          const hasFiles = filesFor(slot.id) !== undefined;
          if (!hasFiles) {
            return (
              <li key={slot.id} class="ls-row ls-locked" data-state="soon">
                {num}
                <div class="ls-body"><h2 class="ls-title">{title}</h2><p class="ls-note">{levelPitch(slot.id)}</p>{newTag(slot.id)}</div>
              </li>
            );
          }
          const best = progress.won[slot.id];
          const open = props.debug || isUnlocked(order, progress, slot.id);
          if (!open) {
            const prev = levelTitle(order[order.indexOf(slot.id) - 1]);
            return (
              <li key={slot.id} class="ls-row ls-locked" data-state="locked">
                {num}
                <div class="ls-body">
                  <h2 class="ls-title">{title}</h2>
                  <p class="ls-note"><svg class="ls-lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3h1v10H6V11h1zm2 0h6V8a3 3 0 0 0-6 0v3z" fill="currentColor" /></svg>{fmt(t.locked, { previous: prev })}</p>
                  {newTag(slot.id)}
                </div>
              </li>
            );
          }
          return (
            <li key={slot.id} class="ls-row ls-open" data-state={best ? 'won' : 'playable'}>
              {num}
              <div class="ls-body">
                <div class="ls-title-row">
                  <h2 class="ls-title">{title}</h2>
                  {best && <span class="rm-tape">{t.won}</span>}
                </div>
                {!best && <p class="ls-pitch">{levelPitch(slot.id)}</p>}
                {/* g48 (design 13): the best score for each difficulty; losses count too */}
                <div class="ls-bests" role="group" aria-label={t.bestScoreHeading}>
                  {(['easy', 'normal', 'hard'] as const).map((d) => {
                    const v = bestScore(progress, slot.id, d);
                    const name = en.frame.ending.difficultyNames[d];
                    return (
                      <div key={d} class={`rm-box ls-score${v === null ? ' ls-score--none' : ''}`}
                        role="group" aria-label={v === null ? fmt(t.bestNotPlayed, { difficulty: name }) : fmt(t.bestFor, { difficulty: name, n: v.toLocaleString('en-GB') })}>
                        <span class="rm-label" aria-hidden="true">{name}</span>
                        <b aria-hidden="true">{v === null ? t.bestScoreNone : v.toLocaleString('en-GB')}</b>
                      </div>
                    );
                  })}
                </div>
                <div class="ls-actions">
                  <button type="button" class={`btn${best ? '' : ' primary'}`}
                    aria-label={fmt(best ? t.playAgainLabel : t.playLabel, { title })} onClick={() => props.onPlay(slot.id)}>
                    {best ? t.playAgain : t.play}
                  </button>
                  {!best && newTag(slot.id)}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {props.debug && <p class="ls-debug-line">{t.debugLine}</p>}
      <ActionBar><button type="button" class="btn rm-actionbar__back" onClick={props.onBack}>{t.back}</button></ActionBar>
    </section>
  );
}
