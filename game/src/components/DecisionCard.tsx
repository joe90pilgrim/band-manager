// DecisionCard.tsx -- g22: one card for every "something happened, what do you do?" moment (design/g21-notes.md
// "DecisionCard and Inbox"): kind tag, "Answer by week N" stamp, headline, story, then two or three choice rows, each
// with a one-line hint. The choice that happens if nobody answers carries an "If ignored" tape. Words come from
// decisions.kinds[kind] in the level's text file or en.json; the card works nothing out.

import en from '../content/en.json';
import type { Decision } from '../state/types';
import { fmt, money } from './MemberCard';
import { textAt } from './objectives';
import { isRivalStunt } from '../sim/rival';
import { hypeCostOf, isTroubleScandal } from '../sim/trouble';
import './decision.css';

const t = en.decisions;
const rt = en.rival;

/** A line of a decision's words, with its {placeholders} filled in. */
export const decisionText = (d: Pick<Decision, 'kind' | 'vars'>, path: string): string =>
  fmt(textAt(`decisions.kinds.${d.kind}.${path}`), d.vars ?? {});

const ft = en.trouble.front;
/** A signed number with a real minus sign, as the approved front page shows it: "−8". */
const minus = (n: number): string => (n < 0 ? `\u2212${-n}` : String(n));

/** What a scandal answer costs, exactly: its hype, or else its cash. */
function costOf(c: Decision['choices'][number]): { value: string; unit: string } | null {
  const hype = hypeCostOf(c);
  if (hype !== 0) return { value: minus(hype), unit: ft.hype };
  const cash = c.effects.reduce((sum, e) => sum + (e.kind === 'cash' ? e.amount : 0), 0);
  return cash !== 0 ? { value: money(Math.abs(cash)), unit: ft.cash } : null;
}

/**
 * g53: a scandal on a level with trouble, as a front page (design/g51 screen 10): Scandal tag and "Answer this week",
 * the masthead, the headline at 44 px, the story, the hype box above the choices, and each choice's exact cost.
 * `hype` is the band's hype before this answer; without it the box gives only the loss.
 */
function FrontPage({ decision: d, onAnswer, hype }: { decision: Decision; onAnswer: (choice: string) => void; hype?: number }) {
  const headId = `decision-${d.id}-head`;
  const fallback = d.choices.find((c) => c.id === d.defaultChoice) ?? d.choices[0];
  const loss = hypeCostOf(fallback);
  return (
    <article class="decision-card rm-front" aria-labelledby={headId}>
      <div class="decision-top">
        <span class="decision-tag">{decisionText(d, 'tag')}</span>
        <span class="decision-deadline">{d.answerBy === d.week ? ft.answerThisWeek : fmt(t.answerBy, { week: d.answerBy })}</span>
      </div>
      <div class="front-mast"><span class="front-paper">{ft.paper}</span><span class="rm-label">{ft.page}</span></div>
      <h3 class="front-headline" id={headId}>{decisionText(d, 'headline')}</h3>
      <p class="front-story">{decisionText(d, 'story')}</p>
      <div class="front-hype">
        <div class="front-hype-text">
          <span class="front-hype-label">{hype === undefined ? ft.hypeBoxNoFrom : ft.hypeBox}</span>
          {hype !== undefined && <span class="front-hype-move">{hype} → {Math.max(0, Math.min(100, hype + loss))}</span>}
        </div>
        <b class="front-hype-cost">{minus(loss)}</b>
      </div>
      <div class="decision-choices" role="radiogroup" aria-labelledby={headId}>
        {d.choices.map((c) => {
          const cost = costOf(c);
          return (
            <button type="button" key={c.id} class="choice-row rm-choice--cost" role="radio" aria-checked={d.answer === c.id} onClick={() => onAnswer(c.id)}>
              <span class="choice-title">
                {decisionText(d, `choices.${c.id}.title`)}
                {c.id === d.defaultChoice && <span class="choice-ignored">{t.ifIgnored}</span>}
              </span>
              {cost && <span class="rm-choice__cost">{cost.value}<small>{cost.unit}</small></span>}
              <span class="choice-hint">{decisionText(d, `choices.${c.id}.hint`)}</span>
            </button>
          );
        })}
      </div>
    </article>
  );
}

export function DecisionCard({ decision: d, onAnswer, hype }: { decision: Decision; onAnswer: (choice: string) => void; hype?: number }) {
  if (isTroubleScandal(d)) return <FrontPage decision={d} onAnswer={onAnswer} hype={hype} />;
  const headId = `decision-${d.id}-head`;
  const rival = isRivalStunt(d);   // g35: a rival stunt also says who it is from and carries a mocking pull-quote; the approved card has no story line
  return (
    <article class="decision-card" aria-labelledby={headId}>
      <div class="decision-top">
        <span class="decision-tag">{decisionText(d, 'tag')}</span>
        <span class="decision-deadline">{fmt(t.answerBy, { week: d.answerBy })}</span>
      </div>
      {rival && (
        <div class="decision-from">
          <span class="decision-from-label">{rt.from}</span>
          <span class="decision-from-name">{String(d.vars?.band ?? '')}</span>
        </div>
      )}
      <h3 class="decision-headline" id={headId}>{decisionText(d, 'headline')}</h3>
      {rival && (
        <figure class="decision-quote">
          <span class="decision-quote-mark" aria-hidden="true">“</span>
          <div class="decision-quote-text">
            <blockquote>{decisionText(d, 'quote')}</blockquote>
            <figcaption>{decisionText(d, 'quoteBy')}</figcaption>
          </div>
        </figure>
      )}
      {!rival && <p class="decision-story">{decisionText(d, 'story')}</p>}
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
