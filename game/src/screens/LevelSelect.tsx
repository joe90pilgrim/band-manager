// LevelSelect.tsx -- the list of levels, in order (g20). Four looks: won, playable, locked, coming soon.
// Which levels are open comes from the campaign progress; ?debug=1 opens every level that has files.
// The words are in en.json (frame.levelSelect), the level titles in each level's own text file.

import { useEffect, useState } from 'preact/hooks';
import en from '../content/en.json';
import { LEVELS } from '../content/scenarios';
import { textAt } from '../components/objectives';
import { fmt } from '../components/MemberCard';
import { emptyProgress, isUnlocked, type CampaignProgress } from '../state/campaign';
import './levelselect.css';

const t = en.frame.levelSelect;

interface Slot { id: string; title?: string; pitch: string; new: string[] }
const SLOTS = t.levels as Slot[];

const filesFor = (id: string) => LEVELS.find((l) => l.scenario.id === id)?.scenario;
/** The level's title: from its own files if it has them, else the placeholder in en.json. */
export const levelTitle = (id: string): string => {
  const f = filesFor(id);
  return f ? textAt(f.titleKey) : (SLOTS.find((s) => s.id === id)?.title ?? id);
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
                <div class="ls-body"><h2 class="ls-title">{title}</h2><p class="ls-note">{t.comingSoon}</p></div>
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
                </div>
              </li>
            );
          }
          return (
            <li key={slot.id} class="ls-row ls-open" data-state={best ? 'won' : 'playable'}>
              {num}
              <div class="ls-body">
                <h2 class="ls-title">{title}</h2>
                {best ? (
                  <p class="ls-result">
                    <span class="ls-won">{t.won}</span>
                    {fmt(t.best, { weeks: best.weeks })}{best.peak !== null && ` · ${fmt(t.peaked, { peak: best.peak })}`}
                  </p>
                ) : <p class="ls-pitch">{slot.pitch}</p>}
                <div class="ls-actions">
                  <button type="button" class={`btn${best ? '' : ' primary'}`}
                    aria-label={fmt(best ? t.playAgainLabel : t.playLabel, { title })} onClick={() => props.onPlay(slot.id)}>
                    {best ? t.playAgain : t.play}
                  </button>
                  {!best && slot.new.length > 0 && <span class="ls-new">{fmt(t.new, { systems: slot.new.join(', ') })}</span>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {props.debug && <p class="ls-debug-line">{t.debugLine}</p>}
      <div class="frame-actions"><button type="button" class="btn" onClick={props.onBack}>{t.back}</button></div>
    </section>
  );
}
