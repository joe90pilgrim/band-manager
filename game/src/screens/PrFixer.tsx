// PrFixer.tsx -- the Press tab (g25 shell, g28 content): Scandals, then Interviews (design/g21 "08-press-tab").
// Scandals are the decision cards waiting in the g22 inbox, shown as compact rows that open the card. Interviews:
// an outlet (2 x 2 grid), who goes (member chips), a one-line odds note and Book interview. The rules live in
// sim/press.ts; this screen only asks for them.

import { useState } from 'preact/hooks';
import en from '../content/en.json';
import { Sections, type SectionDef } from '../components/Section';
import { TabTitle } from '../components/Tour';
import { Inbox } from '../components/Inbox';
import { decisionText } from '../components/DecisionCard';
import { fmt } from '../components/MemberCard';
import { defaultStore, NoBandNote, noBandYet } from './Band';
import type { Store } from '../state/store';
import type { GameState } from '../state/types';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import { rivalView, type RivalView } from '../sim/rival';
import {
  PRESS_RULES, UNPREDICTABLE, bookInterview, interviewRefusal, restingUntil, isScandal, oddsFor, queuedInterviews, type InterviewOdds, type InterviewRefusal,
} from '../sim/press';
import './band.css';
import './press.css';

const t = en.press;
const rt = en.rival;
type OutletId = keyof typeof t.outlets;

/** The one-line odds note: what is most likely, then how bad a disaster could be. Pure. */
export function oddsNote(o: InterviewOdds, unpredictable: boolean): { lead: string; rest: string } {
  const lead = o.viral >= 0.15 ? t.odds.lead.viral : o.good >= o.flat && o.good >= 0.4 ? t.odds.lead.good : o.flat > o.good && o.flat >= 0.4 ? t.odds.lead.flat : t.odds.lead.even;
  const risk = o.disaster < 0.05 ? t.odds.disaster.none : o.disaster < 0.15 ? t.odds.disaster.small : o.disaster < 0.3 ? t.odds.disaster.fair : t.odds.disaster.big;
  return { lead, rest: unpredictable ? `${risk} ${t.odds.wild}` : risk };
}

/** g35: how far a single moved since last week, in words ("up 6", "down 2", "new in", or nothing for a single that is staying put). */
function moveText(moved: number | null): string {
  if (moved === null) return rt.new;
  if (moved === 0) return '';
  return fmt(moved > 0 ? rt.up : rt.down, { n: Math.abs(moved) });
}

/** The rivalry meter: four blocks that stay ink at every level (orange and red are kept for the sibling feud). */
function RivalryBlocks({ idx, states }: { idx: number; states: { id: string }[] }) {
  const name = (id: string): string => (rt.states as Record<string, string>)[id] ?? id;
  return (
    <div class="rival-meter">
      <div class="rival-meter-head">
        <span class="rival-label">{rt.rivalry}</span>
        <strong class="rival-level">{name(states[idx].id)}</strong>
      </div>
      <div class="rm-meter" role="meter" aria-label={rt.meterLabel} aria-valuemin={1} aria-valuemax={states.length} aria-valuenow={idx + 1} aria-valuetext={name(states[idx].id)}>
        {states.map((st, i) => <span key={st.id} class={`rm-meter__seg${i <= idx ? ' on' : ''}`} />)}
      </div>
      <div class="feud-names" aria-hidden="true">
        {states.map((st, i) => <span key={st.id} class={i === idx ? 'now' : ''}>{name(st.id)}</span>)}
      </div>
    </div>
  );
}

/** The Rival band card: the two latest singles side by side, the head to head and the rivalry level (design/g31 screen 05). */
function RivalCard({ v }: { v: RivalView }) {
  const { wins, losses } = v.rival;
  const tape = wins > losses ? rt.ahead : wins < losses ? rt.behind : rt.level;
  const place = (p: number): string => fmt(rt.place, { n: p });
  return (
    <section class="rival-card" aria-label={v.name}>
      <div class="rival-top">
        <div>
          <span class="rival-label">{rt.label}</span>
          <h3 class="rival-name">{v.name}</h3>
          <p class="rival-blurb">{v.blurb}</p>
        </div>
        <span class="feud-tape">{tape}</span>
      </div>
      <div class="rival-boxes">
        <div class="rival-box">
          <span class="rival-label">{rt.you}</span>
          <span class="rival-single">{v.mine?.title ?? '–'}</span>
          {v.mine
            ? <span class="rival-place"><strong>{place(v.mine.position)}</strong><span>{moveText(v.mine.moved)}</span></span>
            : <span class="rival-none">{rt.notCharting}</span>}
        </div>
        <div class="rival-box rival-box--them">
          <span class="rival-label">{rt.them}</span>
          <span class="rival-single">{v.single}</span>
          {v.theirs
            ? <span class="rival-place"><strong>{place(v.theirs.position)}</strong><span>{moveText(v.theirs.moved)}</span></span>
            : <span class="rival-none">{rt.notCharting}</span>}
        </div>
      </div>
      <div class="rival-h2h">
        <span class="rival-label">{rt.headToHead}</span>
        <p class="rival-score" aria-label={fmt(rt.scoreAria, { a: wins, b: losses })}>{fmt(rt.score, { a: wins, b: losses })}</p>
      </div>
      <p class="rival-note">{wins + losses === 0 ? rt.noBattles : rt.note}</p>
      <RivalryBlocks idx={v.idx} states={v.setup.rules.states} />
    </section>
  );
}

const refusalText = (e: InterviewRefusal, week?: number): string => fmt((t.refusal as Record<string, string>)[e] ?? e, { week: week ?? 0 });

export function PrFixer({ store = defaultStore, onJump }: { store?: Store; onJump?: (tab: string, section?: string) => void } = {}) {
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

  // ---- Rival band (g35) ----
  const rival = rivalView(state);
  const stunt = rival?.waiting ?? null;
  const rivalBody = rival && (
    <div class="rival-body">
      {stunt && (
        <article class="scandal-row rival-stunt" key={stunt.id}>
          <div class="scandal-text">
            <span class="rival-label">{fmt(rt.stuntLabel, { band: rival.name })}</span>
            <h3 class="scandal-headline">{decisionText(stunt, 'headline')}</h3>
            <p class="scandal-deadline">{fmt(rt.answerBy, { week: stunt.answerBy, choice: decisionText(stunt, `choices.${stunt.defaultChoice}.title`) })}</p>
          </div>
          <button type="button" class="btn" aria-label={`${rt.answer}: ${decisionText(stunt, 'headline')}`} onClick={() => setInbox(true)}>{rt.answer} ›</button>
        </article>
      )}
      <RivalCard v={rival} />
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
              {restingUntil(state, o.id) !== null && <span class="outlet-kind">{fmt(t.refusal.outletResting, { week: restingUntil(state, o.id) ?? 0 })}</span>}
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
      {refusal && refusal !== 'noMember' && <p class="why">{refusalText(refusal, restingUntil(state, outlet.id) ?? undefined)}</p>}
      {queued.map((b) => (
        <p class="booked-here" key={b.id}>{fmt(t.queued, { name: nameOf(b.memberId), outlet: outletText(b.outletId).name })}</p>
      ))}
    </div>
  );

  const scandalsDef: SectionDef = {
      id: 'scandals', system: 'scandals', title: en.sections.scandals.title, waiting: toAnswer > 0,
      summary: toAnswer > 0 ? fmt(t.toAnswer, { n: toAnswer }) : scandals.length > 0 ? t.answeredCount : en.sections.scandals.summary,
      body: scandalBody,
  };
  // the rival section comes first in the jump row while a stunt waits for an answer; otherwise it follows Scandals
  const rivalDef: SectionDef[] = rival ? [{
    id: 'rival', system: 'rival', title: en.sections.rival.title, waiting: stunt !== null,
    summary: stunt ? fmt(rt.toAnswer, { n: 1 }) : en.sections.rival.summary, body: rivalBody,
  }] : [];
  const defs: SectionDef[] = [
    ...(stunt ? rivalDef : []),
    scandalsDef,
    ...(stunt ? [] : rivalDef),
    { id: 'interviews', system: 'interviews', title: en.sections.interviews.title, summary: en.sections.interviews.summary, body: interviewBody },
  ];
  // g64: nobody to put in the paper
  if (noBandYet(state)) {
    return (
      <section class="band-screen press-screen">
        <TabTitle title={en.screens.prFixer.title} state={state} aside={<span class="rm-label">{en.noBand.aside}</span>} />
        <NoBandNote tab="prFixer" onJump={onJump} />
      </section>
    );
  }

  return (
    <section class="band-screen press-screen">
      <div class="press-head">
        <TabTitle title={en.screens.prFixer.title} state={state} />
        <span class="press-actions">{fmt(left === 1 ? t.actionsLeft : t.actionsLeftMany, { n: left })}</span>
      </div>
      <Sections defs={defs} unlocked={unlocked} />
      {inbox && <Inbox store={store} onClose={() => setInbox(false)} />}
    </section>
  );
}
