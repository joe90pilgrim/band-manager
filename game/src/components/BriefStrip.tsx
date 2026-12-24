// BriefStrip.tsx -- the yellow strip under the status bar: the brief and its progress on the left, the actions
// left across every tab on the right. Tapping it opens the objectives drawer (a Sheet).

import { useState } from 'preact/hooks';
import en from '../content/en.json';
import { Sheet } from './Sheet';
import { fmt, money } from './MemberCard';
import {
  bestChartPosition, bestSales, isDone, objectiveFraction, objectiveLabel, objectiveLines, objectiveMissed, weeksLeft, withHmmTv, type ObjectiveShape,
} from './objectives';
import type { GameState } from '../state/types';
import { FeudBlocks, ImageHypePair, feudView } from '../screens/Band';
import { countdownFor, levelWord, raceFor } from './race';
import { RELEASE_RULES } from '../sim/release';
import { rulesForState } from '../sim/difficulty';
import { bestVideoPlace } from '../sim/videos';

function Objective({ state, o, main }: { state: GameState; o: ObjectiveShape; main: boolean }) {
  const t = en.frame.objectives;
  const frac = objectiveFraction(state, o);
  const best = bestChartPosition(state);
  const video = bestVideoPlace(state);
  const lines = objectiveLines(state, o);
  const missed = objectiveMissed(state, o);
  const done = state.objectives[o.id]?.done === true || (!lines && !missed && frac >= 1 && (o.kind !== 'CASH_TARGET' || (o.target ?? 0) > 0));
  return (
    <li class="objective" data-main={main}>
      <h3>{withHmmTv(objectiveLabel(o))}</h3>
      <dl class="objective-facts">
        {o.kind === 'CHART_PEAK' && (
          <div><dt>{rulesForState(state).videos ? t.bestSoFar : t.best}</dt><dd>{best === null ? t.none : `#${best}`}</dd></div>
        )}
        {o.kind === 'VIDEO_PEAK' && (
          <div><dt>{t.bestSoFar}</dt><dd>{video !== null ? `#${video}` : state.videos ? t.none : t.noVideo}</dd></div>
        )}
        {o.kind === 'SALES_TARGET' && (
          <div><dt>{t.sales}</dt><dd>{bestSales(state).toLocaleString('en-GB')}</dd></div>
        )}
        {o.kind === 'CASH_TARGET' && (
          <div><dt>{t.cash}</dt><dd>{money(state.cash)}</dd></div>
        )}
        {lines && <div><dt>{t.progress}</dt><dd>{lines.long}</dd></div>}
        <div><dt>{t.weeksLeft}</dt><dd>{weeksLeft(state)}</dd></div>
      </dl>
      <div class="bar" role="progressbar" aria-label={fmt(`${t.progress}: {name}`, { name: objectiveLabel(o) })}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)}>
        <span style={{ width: `${Math.round(frac * 100)}%` }} />
      </div>
      {done && <span class="chip">{t.met}</span>}
    </li>
  );
}

export function BriefStrip(props: {
  state: GameState;
  objectives: readonly ObjectiveShape[];
  secondary: readonly ObjectiveShape[];
  /** actions the player could still spend this week, across the tabs they can see */
  actionsLeft: number;
  /** g48: free play's card has a Back to title button */
  onTitle?: () => void;
  /** g66: the way to another tab, for the brief's "Sort out the look" */
  onJump?: (tab: string, section?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { state, objectives, secondary, actionsLeft } = props;
  const first = objectives[0];
  const best = bestChartPosition(state);
  const parts: string[] = [];
  // g56: a level on a calendar shows a countdown instead of the progress (design/g51-notes.md section 5): "Christmas No. 1",
  // then "· now #4" once the race is on and a single is charting
  const count = state.freePlay === true ? null : countdownFor(state);
  // g60: so does a level with a tour: its goal in its own words, "Farewell tour · in profit, all four"
  // g67: and one with videos, with how many are done: "No. 1 single, No. 1 video · 0 of 2"
  const videos = rulesForState(state).videos;
  const word = state.freePlay !== true && (rulesForState(state).tour || videos) ? levelWord(state, 'briefGoal') : null;
  const doneOf = word && videos && first ? objectiveLines(state, first)?.short : undefined;
  const ownGoal = word && doneOf ? `${word} · ${doneOf}` : word;
  if (ownGoal) parts.push(ownGoal);
  else if (first && count) {
    const pos = raceFor(state, RELEASE_RULES.lead.min)?.mine?.pos ?? null;
    parts.push(levelWord(state, 'briefGoal') ?? objectiveLabel(first));
    if (pos !== null) parts.push(fmt(en.brief.now, { n: pos }));
  } else if (first) {
    // a long brief shows only its first unfinished part, then "+N more", so the strip never cuts a word
    const list = first.kind === 'ALL_OF' && first.objectives?.length ? first.objectives : objectives;
    const todo = list.filter((k) => !isDone(state, k, []));
    const head = todo[0] ?? list[0] ?? first;
    parts.push(fmt(en.brief.line, { label: objectiveLabel(head) }) + (todo.length > 1 ? ` ${fmt(en.frame.objectives.more, { n: todo.length - 1 })}` : ''));
    const lines = objectiveLines(state, first);
    parts.push(lines ? lines.short : fmt(en.brief.progress, { pct: Math.round(objectiveFraction(state, first) * 100) }));
    if (first.kind === 'CHART_PEAK' && best !== null) parts.push(fmt(en.brief.best, { n: best }));
  }
  // g34: on a level with a feud the strip carries the compact meter, and the actions count gets shorter to make room
  const feud = feudView(state);
  const feudName = feud ? (en.feud.states as Record<string, string>)[feud.id] ?? feud.id : '';
  const left = feud ? fmt(en.feud.briefLeft, { n: actionsLeft }) : count || ownGoal ? fmt(en.brief.left, { n: actionsLeft }) : actionsLeft === 0 ? en.brief.actionsNone : actionsLeft === 1 ? en.brief.actionOne : fmt(en.brief.actionsLeft, { n: actionsLeft });
  const t = en.frame.objectives;
  const image = rulesForState(state).image;   // g66: Image and Hype are explained in the brief
  const free = state.freePlay === true;   // g45: the level is over; the strip says so
  const longLeft = actionsLeft === 0 ? en.brief.actionsNone : actionsLeft === 1 ? en.brief.actionOne : fmt(en.brief.actionsLeft, { n: actionsLeft });
  const aria = feud ? `${en.status.objectivesLabel} ${fmt(en.feud.compactAria, { state: feudName })}`
    : count && first ? fmt(en.brief.datedAria, { goal: objectiveLabel(first), count: count.text, left: longLeft, open: en.status.objectivesLabel })
    : ownGoal ? fmt(en.brief.goalAria, { goal: ownGoal, left: longLeft, open: en.status.objectivesLabel })
    : en.status.objectivesLabel;
  return (
    <>
      <button type="button" class={free ? 'brief-strip brief-strip--free' : count ? 'brief-strip brief-strip--dated' : 'brief-strip'} onClick={() => setOpen(true)}
        aria-label={aria}>
        {free && <span class="brief-free-tag">{en.brief.freePlay}</span>}
        <span class="brief-main">{free ? en.brief.freePlayLine : parts.map((p, i) => <span key={i}>{i > 0 && ' · '}<span class={i > 0 ? 'brief-part' : undefined}>{p}</span></span>)}</span>
        {feud && (
          <span class="brief-feud" aria-hidden="true">
            {feud.feud.crossedWeek === state.week - 1 && <span class="feud-tape feud-tape--outline">{en.feud.newTape}</span>}
            <span>{en.feud.compact}</span>
            <FeudBlocks state={feud.idx} />
          </span>
        )}
        {count && <span class={count.final ? 'rm-tag rm-count rm-count--final' : 'rm-tag rm-count'} aria-hidden="true">{count.text}</span>}
        <span class="brief-actions">{left} ›</span>
      </button>
      {open && free && (
        // g48 (design 20): in free play the strip opens a small card about the finished level, not the objectives
        <Sheet title={en.brief.freePlay} onClose={() => setOpen(false)}>
          <div class="free-card">
            <p class="frame-sub">{fmt(state.outcome?.result === 'won' ? en.brief.freeWon : en.brief.freeOver, { week: state.outcome?.week ?? state.week })}</p>
            {state.score && <p>{fmt(en.brief.freeScore, { n: state.score.total.toLocaleString('en-GB') })}</p>}
            <p>{en.brief.freeEnds}</p>
            {props.onTitle && <button type="button" class="btn" onClick={() => { setOpen(false); props.onTitle?.(); }}>{en.brief.freeTitle}</button>}
          </div>
        </Sheet>
      )}
      {open && !free && (
        <Sheet title={t.title} onClose={() => setOpen(false)}>
          <p class="frame-sub">{t.main}</p>
          <ul class="objective-list">
            {(videos ? objectives.flatMap((o) => o.objectives ?? [o]) : objectives).map((o) => <Objective key={o.id} state={state} o={o} main />)}
          </ul>
          <p class="frame-sub">{t.also}</p>
          <ul class="objective-list">
            {secondary.map((o) => <Objective key={o.id} state={state} o={o} main={false} />)}
          </ul>
          {image && (
            <div class="brief-image">
              <p class="frame-sub">{en.image.howYoureDoing}</p>
              <ImageHypePair state={state} rules={image} />
              {props.onJump && state.band.members.length > 0 && (
                <button type="button" class="btn brief-image__go" onClick={() => { setOpen(false); props.onJump!('band', 'look'); }}>
                  {en.image.sortOut} ›
                </button>
              )}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
