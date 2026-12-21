// Inbox.tsx -- g22: the decisions waiting for an answer, as a Sheet with the cards stacked (the next card's edge shows
// behind). Swipe, or tap the edge, to move between them. Answering shows a ResultSlip and the card leaves the inbox;
// it is carried out when the week ends. Unanswered cards take their "If ignored" choice once their week ends.

import { useRef, useState } from 'preact/hooks';
import en from '../content/en.json';
import type { Store } from '../state/store';
import { waitingDecisions } from '../sim/decisions';
import { DecisionCard, decisionText } from './DecisionCard';
import { LetterCard, knownLetters } from './LetterCard';
import type { Decision, Letter } from '../state/types';
import { Sheet } from './Sheet';
import { fmt } from './MemberCard';

const t = en.decisions;
const SWIPE_PX = 40;

type Card = { kind: 'letter'; letter: Letter } | { kind: 'decision'; d: Decision };

/** g46: unread letters first, then decisions waiting for an answer, then letters already read (kept to look things up). */
export function inboxCards(s: ReturnType<Store['get']>): Card[] {
  const letters = knownLetters(s.letters);
  return [
    ...letters.filter((l) => !l.read).map((letter): Card => ({ kind: 'letter', letter })),
    ...waitingDecisions(s).filter((d) => d.answer === undefined).map((d): Card => ({ kind: 'decision', d })),
    ...letters.filter((l) => l.read).map((letter): Card => ({ kind: 'letter', letter })),
  ];
}

export function Inbox({ store, onClose, onJump }: { store: Store; onClose: () => void; onJump?: (tab: string, section?: string) => void }) {
  const cards = inboxCards(store.state.value);
  const needAttention = cards.filter((c) => c.kind === 'decision' || !c.letter.read).length;
  const [at, setAt] = useState(0);
  const touchX = useRef<number | null>(null);
  const i = Math.min(at, Math.max(0, cards.length - 1));
  const card = cards[i];
  const next = cards[i + 1];
  const go = (n: number) => setAt(Math.max(0, Math.min(cards.length - 1, n)));

  const answer = (choice: string) => {
    if (card?.kind !== 'decision') return;
    const d = card.d;
    store.dispatch({ type: 'answerDecision', args: { id: d.id, choice } });
    store.announce({ verb: t.answerSlip, detail: fmt(t.answered, { choice: decisionText(d, `choices.${choice}.title`) }) });
    if (needAttention <= 1) onClose();
  };
  const kindOf = (c: Card): string => (c.kind === 'letter' ? en.letters.kind : decisionText(c.d, 'tag').toLowerCase());
  const readLetter = (id: string) => store.dispatch({ type: 'readLetter', args: { id } });

  return (
    <Sheet title={fmt(t.inboxTitle, { n: needAttention })} onClose={onClose}>
      {!card && <p class="blurb">{t.empty}</p>}
      {card && (
        <div class="inbox-stack"
          onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
          onTouchEnd={(e) => {
            const from = touchX.current; touchX.current = null;
            const to = e.changedTouches[0]?.clientX;
            if (from === null || to === undefined || Math.abs(to - from) < SWIPE_PX) return;
            go(to < from ? i + 1 : i - 1);
          }}>
          {next && <button type="button" class="inbox-edge" aria-label={t.next} onClick={() => go(i + 1)} />}
          {card.kind === 'decision'
            ? <DecisionCard key={card.d.id} decision={card.d} onAnswer={answer} />
            : <LetterCard key={card.letter.id} letter={card.letter}
                onGotIt={() => { readLetter(card.letter.id); if (needAttention <= 1) onClose(); }}
                onShowMe={(tab, section) => { readLetter(card.letter.id); onClose(); onJump?.(tab, section); }} />}
        </div>
      )}
      {cards.length > 1 && (
        <div class="inbox-nav">
          <button type="button" class="btn" aria-label={t.prev} disabled={i === 0} onClick={() => go(i - 1)}>‹</button>
          <p class="inbox-position">
            {fmt(t.position, { n: i + 1, total: cards.length })}
            {next && ` · ${fmt(t.swipeFor, { kind: kindOf(next) })}`}
          </p>
          <button type="button" class="btn" aria-label={t.next} disabled={!next} onClick={() => go(i + 1)}>›</button>
        </div>
      )}
    </Sheet>
  );
}
