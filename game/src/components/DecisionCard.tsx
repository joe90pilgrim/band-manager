// DecisionCard.tsx -- g22: one card for every "something happened, what do you do?" moment (design/g21-notes.md
// "DecisionCard and Inbox"): kind tag, "Answer by week N" stamp, headline, story, then two or three choice rows, each
// with a one-line hint. The choice that happens if nobody answers carries an "If ignored" tape. Words come from
// decisions.kinds[kind] in the level's text file or en.json; the card works nothing out.

import en from '../content/en.json';
import type { Decision } from '../state/types';
import { fmt } from './MemberCard';
import { textAt } from './objectives';
import './decision.css';

const t = en.decisions;

/** A line of a decision's words, with its {placeholders} filled in. */
export const decisionText = (d: Pick<Decision, 'kind' | 'vars'>, path: string): string =>
  fmt(textAt(`decisions.kinds.${d.kind}.${path}`), d.vars ?? {});

export function DecisionCard({ decision: d, onAnswer }: { decision: Decision; onAnswer: (choice: string) => void }) {
  const headId = `decision-${d.id}-head`;
  return (
    <article class="decision-card" aria-labelledby={headId}>
      <div class="decision-top">
        <span class="decision-tag">{decisionText(d, 'tag')}</span>
        <span class="decision-deadline">{fmt(t.answerBy, { week: d.answerBy })}</span>
      </div>
      <h3 class="decision-headline" id={headId}>{decisionText(d, 'headline')}</h3>
      <p class="decision-story">{decisionText(d, 'story')}</p>
      <div class="decision-choices" role="radiogroup" aria-labelledby={headId}>
        {d.choices.map((c) => (
          <button type="button" key={c.id} class="choice-row" role="radio" aria-checked={d.answer === c.id} onClick={() => onAnswer(c.id)}>
            <span class="choice-title">{decisionText(d, `choices.${c.id}.title`)}</span>
            {c.id === d.defaultChoice && <span class="choice-ignored">{t.ifIgnored}</span>}
            <span class="choice-hint">{decisionText(d, `choices.${c.id}.hint`)}</span>
          </button>
        ))}
      </div>
    </article>
  );
}
