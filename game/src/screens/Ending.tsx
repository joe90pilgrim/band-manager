// Ending.tsx -- the score screen (design 11 and 12, g44 and g48): the level, difficulty and result, the score in big
// numbers, a "New personal best" stamp (or the best to beat), then a taped receipt of how it added up. Buttons: after
// a win Next level, Keep playing and Back to title; after running out of time Keep playing and Back to title; after
// going bust or the band splitting, Back to title only. The win or loss moment itself is in WeekSummary.tsx.

import en from '../content/en.json';
import tuning from '../content/tuning.json';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import { fmt, money } from '../components/MemberCard';
import { bestChartPosition } from '../components/objectives';
import type { GameState } from '../state/types';
import { difficultyOf } from '../sim/difficulty';
import { ActionBar } from '../components/ActionBar';
import { levelTitle } from './LevelSelect';

const t = en.frame.ending;
const CASH_CAP = tuning.score.cashCap * tuning.score.cashPerPoint;

export function Ending({ state, newBest = false, oldBest = null, onNext, onKeep, onTitle }: {
  state: GameState;
  newBest?: boolean;
  /** g48: the best score for this level and difficulty before this run, or null if there was none */
  oldBest?: number | null;
  /** kept for callers; the approved score screen has no Retry (design 11 and 12) */
  onRetry?: () => void;
  /** g45: opens the next level; given only after a win, when there is a next level */
  onNext?: () => void;
  /** g45: carries on in free play; given only when keeping playing is allowed */
  onKeep?: () => void;
  onTitle: () => void;
}) {
  const out = state.outcome;
  if (!out) return null;
  const won = out.result === 'won';
  const scenario = scenarioById(state.scenarioId) ?? FIRST_SCENARIO;
  const diff = t.difficultyNames[difficultyOf(state)];
  const n = (x: number): string => x.toLocaleString('en-GB');
  const plus = (x: number): string => (x > 0 ? `+${n(x)}` : '0');
  const parts = state.score?.breakdown;
  const total = state.score?.total ?? 0;
  const best = bestChartPosition(state);
  // g53: on a level with trouble the first part is clean weeks, win or lose, with its own label
  const clean = parts?.cleanWeeks;
  const rows: [string, string, string][] = parts ? [
    clean !== undefined
      ? [t.scoreCleanWeeks, clean === 1 ? t.noteCleanWeeksOne : fmt(t.noteCleanWeeks, { n: clean }), plus(parts.weeks)]
      : [t.scoreWeeks, won ? fmt(t.noteWeeks, { week: out.week, limit: scenario.turnLimitWeeks }) : t.noteWeeksLost, plus(parts.weeks)],
    [t.scoreChart, best === null ? t.noteChartNone : `#${best}`, plus(parts.chart)],
    [t.scoreCash, state.cash > 0 ? fmt(t.noteCash, { cash: money(state.cash), cap: money(CASH_CAP) }) : t.noteCashNone, plus(parts.cash)],
    [t.scoreMargin, parts.margin > 0 ? t.noteMargin : t.noteMarginNone, plus(parts.margin)],
  ] : [];
  const subtotal = parts ? parts.weeks + parts.chart + parts.cash + parts.margin : 0;
  const keepPrimary = !won && !!onKeep;
  return (
    <section class="frame-screen ending score-screen" data-result={out.result}>
      <p class="rm-label">{fmt(t.scoreLabel, { level: levelTitle(state.scenarioId), difficulty: diff, result: won ? t.resultWon : t.resultLost })}</p>
      <div class="score-top">
        <h1 class="score-heading">{t.yourScore}</h1>
        <p class="score-num">{n(total)}</p>
        {newBest
          ? <div class="score-best"><p class="score-pb">{t.newBest}</p>{oldBest !== null && <p class="note">{fmt(t.wasBest, { n: n(oldBest), difficulty: diff })}</p>}</div>
          : oldBest !== null && <p class="note">{fmt(t.yourBest, { difficulty: diff, n: n(oldBest) })}</p>}
      </div>
      {parts && (
        <section class="receipt" aria-label={t.receiptLabel}>
          <span class="receipt-tape" aria-hidden="true" />
          <p class="rm-label">{t.receiptHeading}</p>
          {rows.map(([k, note, v]) => (
            <div class="receipt-row" key={k}><p>{k}<span class="note">{note}</span></p><b>{v}</b></div>
          ))}
          <div class="receipt-row receipt-sub"><p><b>{t.subtotal}</b></p><b>{n(subtotal)}</b></div>
          <div class="receipt-row"><p>{t.difficulty}<span class="note">{diff}</span></p><b>×{parts.multiplier}</b></div>
          <div class="receipt-total"><span>{t.scoreTotal}</span><b>{n(total)}</b></div>
        </section>
      )}
      {!won && parts && <p class="note">{clean !== undefined ? t.scoreLossNoteClean : t.scoreLossNote}</p>}
      <ActionBar>
        {onNext && <button type="button" class="btn primary rm-actionbar__full" onClick={onNext}>{t.nextLevel}</button>}
        {onKeep && <button type="button" class={`btn${keepPrimary ? ' primary' : ''} rm-actionbar__half`} onClick={onKeep}>{t.keepPlaying}</button>}
        <button type="button" class={`btn ${onNext || onKeep ? 'rm-actionbar__half' : 'rm-actionbar__full'}`} onClick={onTitle}>{t.toTitle}</button>
      </ActionBar>
    </section>
  );
}
