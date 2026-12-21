// Ending.tsx -- the win or loss card: the cause, a few stats, and Next level / Keep playing / Retry / Back to title.

import en from '../content/en.json';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import { fmt, money } from '../components/MemberCard';
import { bestChartPosition, bestSales, textAt } from '../components/objectives';
import type { GameState } from '../state/types';
import { difficultyOf } from '../sim/difficulty';
import { ActionBar } from '../components/ActionBar';

const t = en.frame.ending;
const CAUSES: Record<string, string> = {
  objective: t.causeObjective, bankrupt: t.causeBankrupt, timeout: t.causeTimeout, bandCollapse: t.causeBandCollapse,
};

export function Ending({ state, newBest = false, onRetry, onNext, onKeep, onTitle }: {
  state: GameState;
  newBest?: boolean;
  onRetry: () => void;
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
  const key = won ? scenario.winKey : (scenario.loseKeys as Record<string, string>)[out.cause];
  const best = bestChartPosition(state);
  const gigs = state.bookings.filter((b) => b.kind === 'gig' && b.result).length;
  const stats: [string, string][] = [
    [t.statWeeks, String(out.week)],
    [t.statCash, money(state.cash)],
    [t.statChart, best === null ? t.none : `#${best}`],
    [t.statSales, bestSales(state).toLocaleString('en-GB')],
    [t.statGigs, String(gigs)],
    [t.statHype, String(state.band.hype)],
  ];
  const parts = state.score?.breakdown;
  const n = (x: number): string => x.toLocaleString('en-GB');
  return (
    <section class="frame-screen ending" data-result={out.result}>
      <h1 class="stamp">{won ? t.won : t.lost}</h1>
      <article class="letter">
        <p class="letter-from">{CAUSES[out.cause] ?? out.cause}</p>
        <p>{textAt(key)}</p>
      </article>
      <dl class="end-stats" aria-label={fmt('{band}', { band: state.band.name })}>
        {stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {state.score && parts && (
        <section class="end-score" aria-label={t.scoreHeading}>
          <h2 class="end-score-head">{t.scoreHeading}{newBest && <span class="end-score-best">{t.newBest}</span>}</h2>
          <dl class="end-score-list">
            {won && <div><dt>{t.scoreWeeks}</dt><dd>{n(parts.weeks)}</dd></div>}
            <div><dt>{t.scoreChart}</dt><dd>{n(parts.chart)}</dd></div>
            <div><dt>{t.scoreCash}</dt><dd>{n(parts.cash)}</dd></div>
            <div><dt>{t.scoreMargin}</dt><dd>{n(parts.margin)}</dd></div>
            <div><dt>{fmt(t.scoreMultiplier, { name: t.difficultyNames[difficultyOf(state)], n: String(parts.multiplier) })}</dt><dd /></div>
            <div class="end-score-total"><dt>{t.scoreTotal}</dt><dd>{n(state.score.total)}</dd></div>
          </dl>
          {!won && <p class="end-score-note">{t.scoreLossNote}</p>}
        </section>
      )}
      <ActionBar>
        {onNext && <button type="button" class="btn primary rm-actionbar__full" onClick={onNext}>{t.nextLevel}</button>}
        {onKeep && <button type="button" class="btn rm-actionbar__half" onClick={onKeep}>{t.keepPlaying}</button>}
        <button type="button" class={onNext ? 'btn rm-actionbar__half' : 'btn primary rm-actionbar__half'} onClick={onRetry}>{t.retry}</button>
        <button type="button" class="btn rm-actionbar__half" onClick={onTitle}>{t.toTitle}</button>
      </ActionBar>
    </section>
  );
}
