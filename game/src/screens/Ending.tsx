// Ending.tsx -- the win or loss card: the cause, a few stats, and Retry / Back to title.

import en from '../content/en.json';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import { fmt, money } from '../components/MemberCard';
import { bestChartPosition, bestSales, textAt } from '../components/objectives';
import type { GameState } from '../state/types';

const t = en.frame.ending;
const CAUSES: Record<string, string> = {
  objective: t.causeObjective, bankrupt: t.causeBankrupt, timeout: t.causeTimeout, bandCollapse: t.causeBandCollapse,
};

export function Ending({ state, onRetry, onTitle }: { state: GameState; onRetry: () => void; onTitle: () => void }) {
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
      <div class="frame-actions">
        <button type="button" class="btn primary big" onClick={onRetry}>{t.retry}</button>
        <button type="button" class="btn big" onClick={onTitle}>{t.toTitle}</button>
      </div>
    </section>
  );
}
