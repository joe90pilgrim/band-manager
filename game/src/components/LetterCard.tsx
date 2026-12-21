// LetterCard.tsx -- g46: a welcome letter in the inbox. An in-character opening, then a plain "What's new" part with a
// short how-to and a "Show me" button for each feature. No choices and no deadline: that is what tells it from a
// decision. g48 applies the design (design 19): a letter taped into a scrapbook, then a plain sunken "What's new" box.
// The words live in the level's text file under "letter".

import en from '../content/en.json';
import { scenarioTextById } from '../content/scenarios';
import type { Letter } from '../state/types';

export interface LetterFeature { title: string; text: string; tab?: string; section?: string }
export interface LetterText { from: string; who: string; opening: string[]; sign: string; whatsNew: LetterFeature[] }

/** A level's welcome letter text, or undefined when the level has none. */
export const letterText = (levelId: string): LetterText | undefined =>
  (scenarioTextById(levelId) as { letter?: LetterText } | undefined)?.letter;

/** The letters that have words, so a stray or old id never shows an empty card. Pure. */
export const knownLetters = (letters: readonly Letter[] | undefined): Letter[] => (letters ?? []).filter((l) => letterText(l.id) !== undefined);

export const unreadLetterCount = (letters: readonly Letter[] | undefined): number => knownLetters(letters).filter((l) => !l.read).length;

const t = en.letters;

export function LetterCard({ letter, onGotIt, onShowMe }: {
  letter: Letter; onGotIt: () => void; onShowMe: (tab: string, section?: string) => void;
}) {
  const text = letterText(letter.id);
  if (!text) return null;
  return (
    <article class="letter-card rm-letter" aria-label={`${t.from} ${text.from}`}>
      <span class="rm-letter__tape" aria-hidden="true" />
      <div class="rm-letter__head">
        <div class="letter-head-text">
          <p class="letter-from">{t.from}</p>
          <h3 class="letter-name">{text.from}</h3>
          <p class="letter-who">{text.who}</p>
        </div>
        {!letter.read && <span class="rm-tape rm-tape--outline">{t.unread}</span>}
      </div>
      <div class="rm-read">
        {text.opening.map((line, i) => <p key={i}>{line}</p>)}
      </div>
      <p class="rm-letter__sign">{text.sign}</p>
      <div class="rm-new">
        <h4 class="letter-new-title">{t.whatsNew}</h4>
        {text.whatsNew.map((f, i) => (
          <div key={i} class="rm-new__row">
            <h5 class="letter-new-head">{i + 1}. {f.title}</h5>
            <p class="letter-new-text">{f.text}</p>
            {f.tab && <button type="button" class="btn" onClick={() => onShowMe(f.tab as string, f.section)}>{t.showMe} ›</button>}
          </div>
        ))}
      </div>
      {!letter.read && <button type="button" class="btn primary letter-gotit" onClick={onGotIt}>{t.gotIt}</button>}
    </article>
  );
}
