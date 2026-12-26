// Inbox.tsx -- g22: the decisions waiting for an answer, as a Sheet with the cards stacked (the next card's edge shows
// behind). Swipe, or tap the edge, to move between them. Answering shows a ResultSlip and the card leaves the inbox;
// it is carried out when the week ends. Unanswered cards take their "If ignored" choice once their week ends.
// g48: label offers arrive here too, as a DecisionCard-style card (design 17) with Sign or Turn down. Signing takes
// g65: and so does anybody who answered an advert (ApplicantCard); taking them on or turning them down happens at once.
// effect at once (the same signOffer the Release tab used); an ignored offer runs out at its week's end, as before.

import { useRef, useState } from 'preact/hooks';
import en from '../content/en.json';
import type { Store } from '../state/store';
import { waitingDecisions } from '../sim/decisions';
import { DecisionCard, decisionText } from './DecisionCard';
import { LetterCard, knownLetters } from './LetterCard';
import { ApplicantCard, firstName, jobName, numberWord, whoFor } from './ApplicantCard';
import { advertFor, openApplicants, pileFor } from '../sim/adverts';
import { homeWeek } from '../sim/tour';
import type { Applicant, Decision, LabelOffer, Letter } from '../state/types';
import { LABEL_RULES, declineOffer, openOffers, signOffer, signRefusal } from '../sim/labels';
import { percent } from './OfferCard';
import { songById } from '../sim/studio';
import { fmt, money } from './MemberCard';
import { Sheet } from './Sheet';
import { hypeCostOf, ignoreCost, isTroubleScandal } from '../sim/trouble';

const t = en.decisions;
const SWIPE_PX = 40;

type Card = { kind: 'letter'; letter: Letter } | { kind: 'decision'; d: Decision } | { kind: 'offer'; o: LabelOffer } | { kind: 'applicant'; a: Applicant };
const o = t.offer;
const labelName = (id: string): string => LABEL_RULES.names[id] ?? id;

/** g48: a label's offer as an inbox card: tag, deadline, who it's from, the terms, then Sign or Turn down (the default). */
export function OfferInboxCard({ state, offer, onSign, onTurnDown }: {
  state: ReturnType<Store['get']>; offer: LabelOffer; onSign: () => void; onTurnDown: () => void;
}) {
  const headId = `offer-${offer.id}-head`;
  const name = labelName(offer.labelId);
  const tier = LABEL_RULES.labels[offer.labelId]?.tier ?? 'indie';
  const n = offer.releases ?? 1;
  const info = state.recordingInfo?.[offer.recordingId];
  const title = songById(state, info?.songId ?? '')?.title ?? '';
  const why = signRefusal(state, offer.id);
  const signHint = fmt(tier === 'indie' ? o.signHint : o.signHintBlues, { advance: money(offer.advanceCash), pct: percent(offer.royaltyRate) });
  return (
    <article class="decision-card" aria-labelledby={headId} data-offer-id={offer.id}>
      <div class="decision-top">
        <span class="decision-tag">{o.tag}</span>
        <span class="decision-deadline">{fmt(t.answerBy, { week: offer.expiresWeek })}</span>
      </div>
      <div class="decision-from">
        <span class="decision-from-label">{o.from}</span>
        <span class="decision-from-name">{name}</span>
      </div>
      <h3 class="decision-headline" id={headId}>{n > 1 ? fmt(o.headlineMany, { label: name, n }) : fmt(o.headlineOne, { label: name, title })}</h3>
      <p class="decision-story">{en.labels.find((l) => l.id === offer.labelId)?.personality ?? ''}{n > 1 && title ? ` ${fmt(o.for, { title })}` : ''}</p>
      <dl class="rm-boxes rm-boxes--two">
        <div class="rm-box"><dt class="rm-label">{o.advance}</dt><dd>{money(offer.advanceCash)}</dd></div>
        <div class="rm-box"><dt class="rm-label">{o.releases}</dt><dd>{n > 1 ? fmt(o.releasesMany, { n }) : o.releasesOne}</dd></div>
        <div class="rm-box"><dt class="rm-label">{o.cut}</dt><dd>{percent(offer.royaltyRate)}</dd></div>
        <div class="rm-box"><dt class="rm-label">{o.lasts}</dt><dd>{fmt(o.lastsWeeks, { n: LABEL_RULES.dealWeeks })}</dd></div>
      </dl>
      <div class="decision-choices" role="radiogroup" aria-labelledby={headId}>
        <button type="button" class="choice-row" role="radio" aria-checked={false} disabled={why !== null}
          aria-label={fmt(o.signLabel, { label: name })} onClick={onSign}>
          <span class="choice-title">{o.sign}</span>
          <span class="choice-hint">{why ? (en.release.refusal as Record<string, string>)[why] ?? why : signHint}</span>
        </button>
        <button type="button" class="choice-row" role="radio" aria-checked={false} onClick={onTurnDown}>
          <span class="choice-title">{o.turnDown}</span>
          <span class="choice-ignored">{t.ifIgnored}</span>
          <span class="choice-hint">{o.turnDownHint}</span>
        </button>
      </div>
    </article>
  );
}

const clampHype = (n: number): number => Math.max(0, Math.min(100, n));

/**
 * g56 (design/g51 screen 11): the hype each scandal's front page starts from. It starts from the band's hype, less
 * whatever the scandals already answered this week will cost, and each card after the first starts where ignoring
 * the ones before it would leave you. Also the hype if every unanswered scandal is ignored.
 */
export function scandalHype(s: ReturnType<Store['get']>, cards: readonly Card[]): { from: Map<string, number>; start: number; ignoreAll: number; count: number } {
  const scandals = waitingDecisions(s).filter(isTroubleScandal);
  const spent = scandals.filter((d) => d.answer !== undefined)
    .reduce((t, d) => t + hypeCostOf(d.choices.find((c) => c.id === d.answer) ?? d.choices[0]), 0);
  const start = clampHype(s.band.hype + spent);
  const from = new Map<string, number>();
  let at = start;
  for (const c of cards) {
    if (c.kind !== 'decision' || !isTroubleScandal(c.d)) continue;
    from.set(c.d.id, at);
    at = clampHype(at + ignoreCost([c.d]));
  }
  return { from, start, ignoreAll: at, count: from.size };
}

/** g46: unread letters first, then decisions waiting for an answer, then letters already read (kept to look things up). */
export function inboxCards(s: ReturnType<Store['get']>): Card[] {
  const letters = knownLetters(s.letters);
  return [
    ...letters.filter((l) => !l.read).map((letter): Card => ({ kind: 'letter', letter })),
    // decisions, offers and applicants together, the nearest deadline first
    ...[
      ...waitingDecisions(s).filter((d) => d.answer === undefined).map((d): [number, Card] => [d.answerBy, { kind: 'decision', d }]),
      ...openOffers(s).map((x): [number, Card] => [x.expiresWeek, { kind: 'offer', o: x }]),
      ...openApplicants(s).map((x): [number, Card] => [x.week, { kind: 'applicant', a: x }]),   // g65
    ].sort((a, b) => a[0] - b[0]).map(([, c]) => c),
    ...letters.filter((l) => l.read).map((letter): Card => ({ kind: 'letter', letter })),
  ];
}

export function Inbox({ store, onClose, onJump }: { store: Store; onClose: () => void; onJump?: (tab: string, section?: string) => void }) {
  const cards = inboxCards(store.state.value);
  const unanswered = (cs: readonly Card[]): number => cs.filter((c) => c.kind !== 'letter' || !c.letter.read).length;
  const needAttention = unanswered(cards);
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
  /** What the line under the cards says is next. */
  const swipeFor = (c: Card, same: boolean): string => {
    if (c.kind === 'applicant' && card?.kind === 'applicant' && card.a.member.role === c.a.member.role) return fmt(en.adverts.applicant.swipeForSame, { job: jobName(c.a.member.role).toLowerCase() });
    if (c.kind === 'applicant') return fmt(en.adverts.applicant.swipeFor, { who: whoFor(c.a.member.role) });
    const kind = c.kind === 'letter' ? en.letters.kind : c.kind === 'offer' ? o.kind : decisionText(c.d, 'tag').toLowerCase();
    return fmt(same ? t.swipeForOther : t.swipeFor, { kind });
  };
  /** g48: sign or turn down an offer. It happens at once; the pop-up says so. */
  const settle = (offer: LabelOffer, sign: boolean) => {
    const s = store.get();
    const res = sign ? signOffer(s, { offerId: offer.id }) : declineOffer(s, { offerId: offer.id });
    if (res.error) return;
    store.replace(res.state);
    const name = labelName(offer.labelId);
    store.announce(sign
      ? { verb: en.slip.verbs.signed, detail: fmt(en.release.done.signed, { label: name, advance: money(offer.advanceCash) }) }
      : { verb: en.slip.verbs.turnedDown, detail: fmt(o.turnedDown, { label: name }) });
    if (needAttention <= 1) onClose();
  };
  /** g65: take an applicant on, or turn them down. It happens at once; the pop-up says so, and what it means for the others after the job. */
  const reply = (a: Applicant, join: boolean) => {
    const before = store.get();
    if (store.dispatch({ type: join ? 'takeOn' : 'turnDown', args: { applicantId: a.member.id } }) === before) return;
    const w = en.adverts.applicant;
    const others = pileFor(before, a).length - 1;
    const home = homeWeek(before);   // g72: with the band away, they join when it's home
    const words = join ? (home === null ? [w.hired, w.hiredOthersOne, w.hiredOthersMany] : [w.hiredAway, w.hiredAwayOthersOne, w.hiredAwayOthersMany])
      : [advertFor(before, a.member.role) ? w.turnedDown : w.turnedDownOver, w.turnedDownOthersOne, w.turnedDownOthersMany];
    store.announce({
      verb: join ? en.slip.verbs.hired : en.slip.verbs.turnedDown,
      detail: fmt(words[Math.min(others, 2)], { name: firstName(a.member.name), n: numberWord(others), week: home ?? before.week }),
    });
    // their whole pile has gone, so what followed it comes up next
    if (join) go(cards.findIndex((c) => c.kind === 'applicant' && c.a.member.role === a.member.role));
    if (unanswered(inboxCards(store.get())) === 0) onClose();
  };
  const readLetter = (id: string) => store.dispatch({ type: 'readLetter', args: { id } });
  const hype = scandalHype(store.state.value, cards);
  const sameKind = (a: Card | undefined, b: Card | undefined): boolean =>
    a?.kind === 'decision' && b?.kind === 'decision' && isTroubleScandal(a.d) && isTroubleScandal(b.d);

  return (
    <Sheet title={fmt(t.inboxTitle, { n: needAttention })} onClose={onClose}>
      {!card && <p class="blurb">{t.empty}</p>}
      {hype.count > 1 && (
        <p class="inbox-total">
          {hype.count === 2 ? t.scandalsTwo : fmt(t.scandalsMany, { n: hype.count })} <b>{hype.start} → {hype.ignoreAll}</b>.
        </p>
      )}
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
            ? <DecisionCard key={card.d.id} decision={card.d} onAnswer={answer} hype={hype.from.get(card.d.id)} />
            : card.kind === 'offer'
            ? <OfferInboxCard key={card.o.id} state={store.state.value} offer={card.o} onSign={() => settle(card.o, true)} onTurnDown={() => settle(card.o, false)} />
            : card.kind === 'applicant'
            ? <ApplicantCard key={card.a.member.id} state={store.state.value} applicant={card.a} onTakeOn={() => reply(card.a, true)} onTurnDown={() => reply(card.a, false)} />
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
            {next && ` · ${swipeFor(next, sameKind(card, next))}`}
          </p>
          <button type="button" class="btn" aria-label={t.next} disabled={!next} onClick={() => go(i + 1)}>›</button>
        </div>
      )}
    </Sheet>
  );
}
