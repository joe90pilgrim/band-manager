// PrFixer.tsx -- the Press tab (g25 shell, g28 content): Scandals, then Interviews (design/g21 "08-press-tab").
// Scandals are the decision cards waiting in the g22 inbox, shown as compact rows that open the card. Interviews:
// an outlet (2 x 2 grid), who goes (member chips), a one-line odds note and Book interview. The rules live in
// sim/press.ts; this screen only asks for them.

import { useState } from 'preact/hooks';
import en from '../content/en.json';
import { Sections, type SectionDef } from '../components/Section';
import { Inbox } from '../components/Inbox';
import { decisionText } from '../components/DecisionCard';
import { fmt } from '../components/MemberCard';
import { defaultStore } from './Band';
import type { Store } from '../state/store';
import type { GameState } from '../state/types';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import {
  PRESS_RULES, UNPREDICTABLE, bookInterview, interviewRefusal, isScandal, oddsFor, queuedInterviews, type InterviewOdds, type InterviewRefusal,
} from '../sim/press';
import './band.css';
import './press.css';

const t = en.press;
type OutletId = keyof typeof t.outlets;

/** The one-line odds note: what is most likely, then how bad a disaster could be. Pure. */
export function oddsNote(o: InterviewOdds, unpredictable: boolean): { lead: string; rest: string } {
  const lead = o.viral >= 0.15 ? t.odds.lead.viral : o.good >= o.flat && o.good >= 0.4 ? t.odds.lead.good : o.flat > o.good && o.flat >= 0.4 ? t.odds.lead.flat : t.odds.lead.even;
  const risk = o.disaster < 0.05 ? t.odds.disaster.none : o.disaster < 0.15 ? t.odds.disaster.small : o.disaster < 0.3 ? t.odds.disaster.fair : t.odds.disaster.big;
  return { lead, rest: unpredictable ? `${risk} ${t.odds.wild}` : risk };
}

const refusalText = (e: InterviewRefusal): string => (t.refusal as Record<string, string>)[e] ?? e;

export function PrFixer({ store = defaultStore }: { store?: Store } = {}) {
  const state: GameState = store.state.value;
  const unlocked = (scenarioById(state.scenarioId) ?? FIRST_SCENARIO).unlockedSystems;
  const [inbox, setInbox] = useState(false);
  const [outletId, setOutletId] = useState<string>(PRESS_RULES.outlets[0].id);
  const [memberId, setMemberId] = useState<string>('');
  const members = state.band.members;
  const who = members.find((m) => m.id === memberId) ?? members[0];
  const outlet = PRESS_RULES.outlets.find((o) => o.id === outletId) ?? PRESS_RULES.outlets[0];
  const left = state.actionsLeft.prFixer;
  const nameOf = (id: string): string => members.find((m) => m.id === id)?.name ?? '';

  // ---- Scandals ----
  const scandals = (state.decisions ?? []).filter(isScandal).sort((a, b) => a.answerBy - b.answerBy);
  const toAnswer = scandals.filter((d) => d.answer === undefined).length;
  const scandalBody = scandals.length === 0 ? <p class="blurb">{t.noScandals}</p> : (
    <div class="scandal-list">
      {scandals.map((d) => (
        <article class="scandal-row" key={d.id} data-answered={d.answer !== undefined}>
          <div class="scandal-text">
            <h3 class="scandal-headline">{decisionText(d, 'headline')}</h3>
            <p class="scandal-deadline">
              {d.answer === undefined
                ? fmt(t.answerBy, { week: d.answerBy, choice: decisionText(d, `choices.${d.defaultChoice}.title`) })
                : fmt(t.answered, { choice: decisionText(d, `choices.${d.answer}.title`) })}
            </p>
          </div>
          {d.answer === undefined && (
            <button type="button" class="btn" aria-label={`${t.answer}: ${decisionText(d, 'headline')}`} onClick={() => setInbox(true)}>{t.answer} ›</button>
          )}
        </article>
      ))}
    </div>
  );

  // ---- Interviews ----
  const refusal = who ? interviewRefusal(state, { outletId: outlet.id, memberId: who.id }) : 'noMember';
  const odds = who ? oddsNote(oddsFor(outlet, who), who.traits.includes(UNPREDICTABLE)) : null;
  const outletText = (id: string) => t.outlets[id as OutletId];

  function book() {
    if (!who) return;
    const res = bookInterview(state, { outletId: outlet.id, memberId: who.id });
    if (res.error) return;
    store.replace(res.state);
    store.announce({ verb: t.slip, detail: fmt(t.done, { name: who.name, outlet: outletText(outlet.id).name }) });
  }

  const queued = queuedInterviews(state);
  const interviewBody = (
    <div class="interview-card">
      <div class="outlet-grid" role="radiogroup" aria-label={t.outletsLabel}>
        {PRESS_RULES.outlets.map((o) => {
          const text = outletText(o.id);
          return (
            <button type="button" key={o.id} class="outlet-choice" role="radio" aria-checked={o.id === outlet.id} onClick={() => setOutletId(o.id)}>
              <span class="outlet-name">{text.name}</span>
              <span class="outlet-kind">{text.kind} · {text.risk}</span>
            </button>
          );
        })}
      </div>

      <p class="who-label" id="who-goes">{t.whoLabel}</p>
      {members.length === 0 && <p class="why">{t.noMembers}</p>}
      <div class="who-chips" role="radiogroup" aria-labelledby="who-goes">
        {members.map((m) => (
          <button type="button" key={m.id} class="who-chip" role="radio" aria-checked={who?.id === m.id} onClick={() => setMemberId(m.id)}>
            <span class="who-name">{m.name}</span>
            <span class="who-star">{fmt(t.star, { n: m.starQuality })}</span>
          </button>
        ))}
      </div>

      {odds && <p class="odds-note" aria-live="polite"><strong>{odds.lead}</strong> {odds.rest}</p>}
      <button type="button" class="btn primary big book-interview" disabled={refusal !== null}
        aria-label={who ? fmt(t.bookLabel, { outlet: outletText(outlet.id).name, name: who.name }) : t.book} onClick={book}>
        {t.book}
      </button>
      {refusal && refusal !== 'noMember' && <p class="why">{refusalText(refusal)}</p>}
      {queued.map((b) => (
        <p class="booked-here" key={b.id}>{fmt(t.queued, { name: nameOf(b.memberId), outlet: outletText(b.outletId).name })}</p>
      ))}
    </div>
  );

  const defs: SectionDef[] = [
    {
      id: 'scandals', system: 'scandals', title: en.sections.scandals.title, waiting: toAnswer > 0,
      summary: toAnswer > 0 ? fmt(t.toAnswer, { n: toAnswer }) : scandals.length > 0 ? t.answeredCount : en.sections.scandals.summary,
      body: scandalBody,
    },
    { id: 'interviews', system: 'interviews', title: en.sections.interviews.title, summary: en.sections.interviews.summary, body: interviewBody },
  ];
  return (
    <section class="band-screen press-screen">
      <div class="press-head">
        <h1 class="stamp">{en.screens.prFixer.title}</h1>
        <span class="press-actions">{fmt(left === 1 ? t.actionsLeft : t.actionsLeftMany, { n: left })}</span>
      </div>
      <Sections defs={defs} unlocked={unlocked} />
      {inbox && <Inbox store={store} onClose={() => setInbox(false)} />}
    </section>
  );
}
