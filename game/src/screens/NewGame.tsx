// NewGame.tsx -- the step between the title and the briefing: name the band, pick how hard it is.
// The words are in en.json (frame.newGame). Tidying the name lives in Band.tsx (cleanBandName).

import { useState } from 'preact/hooks';
import en from '../content/en.json';
import { DIFFICULTIES } from '../sim/difficulty';
import { cleanBandName, randomBandName } from './Band';
import { fmt } from '../components/MemberCard';
import { levelTitle } from './LevelSelect';
import { ActionBar } from '../components/ActionBar';
import type { Difficulty } from '../state/types';
import './newgame.css';

const t = en.frame.newGame;

export function NewGame(props: { seed: number; levelId: string; onNext: (name: string, difficulty: Difficulty) => void; onBack: () => void }) {
  const [shuffles, setShuffles] = useState(0);
  const [name, setName] = useState(() => randomBandName(props.seed));
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');

  function shuffle() {
    const next = shuffles + 1;
    setShuffles(next);
    setName(randomBandName(props.seed, next));
  }

  return (
    <section class="frame-screen newgame">
      <h1 class="stamp">{t.title}</h1>
      <p class="blurb">{fmt(t.level, { title: levelTitle(props.levelId) })}</p>

      <label class="field-label" for="band-name">{t.nameLabel}</label>
      <div class="name-row">
        <input id="band-name" class="name-input" type="text" maxLength={32} value={name} autoComplete="off"
          onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        <button type="button" class="btn" onClick={shuffle}>{t.shuffle}</button>
      </div>

      <h2 class="frame-sub">{t.difficultyHeading}</h2>
      <div class="difficulty-list" role="radiogroup" aria-label={t.difficultyHeading}>
        {DIFFICULTIES.map((d) => (
          <button key={d} type="button" role="radio" aria-checked={difficulty === d}
            class={`btn difficulty-btn${difficulty === d ? ' primary' : ''}`} onClick={() => setDifficulty(d)}>
            <strong>{t[d].name}</strong>
            <span>{t[d].blurb}</span>
          </button>
        ))}
      </div>

      <ActionBar>
        <button type="button" class="btn rm-actionbar__back" onClick={props.onBack}>{t.back}</button>
        <button type="button" class="btn primary rm-actionbar__main"
          onClick={() => props.onNext(cleanBandName(name, randomBandName(props.seed)), difficulty)}>{t.next}</button>
      </ActionBar>
    </section>
  );
}
