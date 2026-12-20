// Inbox.tsx -- g22: the decisions waiting for an answer, as a Sheet with the cards stacked (the next card's edge shows
// behind). Swipe, or tap the edge, to move between them. Answering shows a ResultSlip and the card leaves the inbox;
// it is carried out when the week ends. Unanswered cards take their "If ignored" choice once their week ends.

import { useRef, useState } from 'preact/hooks';
import en from '../content/en.json';
import type { Store } from '../state/store';
import { waitingDecisions } from '../sim/decisions';
import { DecisionCard, decisionText } from './DecisionCard';
import { Sheet } from './Sheet';
import { fmt } from './MemberCard';

const t = en.decisions;
const SWIPE_PX = 40;

export function Inbox({ store, onClose }: { store: Store; onClose: () => void }) {
  const cards = waitingDecisions(store.state.value).filter((d) => d.answer === undefined);
  const [at, setAt] = useState(0);
  const touchX = useRef<number | null>(null);
  const i = Math.min(at, Math.max(0, cards.length - 1));
  const d = cards[i];
  const next = cards[i + 1];
  const go = (n: number) => setAt(Math.max(0, Math.min(cards.length - 1, n)));

  const answer = (choice: string) => {
    store.dispatch({ type: 'answerDecision', args: { id: d.id, choice } });
    store.announce({ verb: t.answerSlip, detail: fmt(t.answered, { choice: decisionText(d, `choices.${choice}.title`) }) });
    if (cards.length <= 1) onClose();
  };

  return (
    <Sheet title={fmt(t.inboxTitle, { n: cards.length })} onClose={onClose}>
      {!d && <p class="blurb">{t.empty}</p>}
      {d && (
        <div class="inbox-stack"
          onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
          onTouchEnd={(e) => {
            const from = touchX.current; touchX.current = null;
            const to = e.changedTouches[0]?.clientX;
            if (from === null || to === undefined || Math.abs(to - from) < SWIPE_PX) return;
            go(to < from ? i + 1 : i - 1);
          }}>
          {next && <button type="button" class="inbox-edge" aria-label={t.next} onClick={() => go(i + 1)} />}
          <DecisionCard key={d.id} decision={d} onAnswer={answer} />
        </div>
      )}
      {cards.length > 1 && (
        <div class="inbox-nav">
          <button type="button" class="btn" aria-label={t.prev} disabled={i === 0} onClick={() => go(i - 1)}>‹</button>
          <p class="inbox-position">
            {fmt(t.position, { n: i + 1, total: cards.length })}
            {next && ` · ${fmt(t.swipeFor, { kind: decisionText(next, 'tag').toLowerCase() })}`}
          </p>
          <button type="button" class="btn" aria-label={t.next} disabled={!next} onClick={() => go(i + 1)}>›</button>
        </div>
      )}
    </Sheet>
  );
}
