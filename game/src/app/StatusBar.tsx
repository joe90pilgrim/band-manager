import { useState } from 'preact/hooks';
import en from '../content/en.json';
import scenario from '../content/scenarios/first-steps.json';
import { Sheet } from '../screens/Band';
import { fmt, money } from '../components/MemberCard';
import {
  bestChartPosition, bestSales, currentChartPosition, objectiveFraction, objectiveLabel, weeksLeft,
} from '../components/objectives';
import type { GameState } from '../state/types';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div class="stat">
      <span class="stat-label">{label}</span>
      <span class="stat-value">{value}</span>
    </div>
  );
}

function Objective({ state, o, main }: { state: GameState; o: { id: string; kind: string; target: number }; main: boolean }) {
  const t = en.frame.objectives;
  const frac = objectiveFraction(state, o);
  const best = bestChartPosition(state);
  const done = frac >= 1 && (o.kind !== 'CASH_TARGET' || o.target > 0) || state.objectives[o.id]?.done === true;
  return (
    <li class="objective" data-main={main}>
      <h3>{objectiveLabel(o)}</h3>
      <dl class="objective-facts">
        {o.kind === 'CHART_PEAK' && (
          <div><dt>{t.best}</dt><dd>{best === null ? t.none : `#${best}`}</dd></div>
        )}
        {o.kind === 'SALES_TARGET' && (
          <div><dt>{t.sales}</dt><dd>{bestSales(state).toLocaleString('en-GB')}</dd></div>
        )}
        {o.kind === 'CASH_TARGET' && (
          <div><dt>{t.cash}</dt><dd>{money(state.cash)}</dd></div>
        )}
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

export function StatusBar({ state }: { state: GameState }) {
  const [open, setOpen] = useState(false);
  const chart = currentChartPosition(state);
  return (
    <header class="status-bar">
      <Stat label={en.status.week} value={`${state.week}/${scenario.turnLimitWeeks}`} />
      <Stat label={en.status.cash} value={money(state.cash)} />
      <Stat label={en.status.hype} value={String(state.band.hype)} />
      <Stat label={en.status.chart} value={chart === null ? '–' : `#${chart}`} />
      <button class="objective-btn" type="button" aria-label={en.status.objectivesLabel} onClick={() => setOpen(true)}>
        {en.status.objectives}
      </button>
      {open && (
        <Sheet title={en.frame.objectives.title} onClose={() => setOpen(false)}>
          <p class="frame-sub">{en.frame.objectives.main}</p>
          <ul class="objective-list">
            {scenario.objectives.map((o) => <Objective key={o.id} state={state} o={o} main />)}
          </ul>
          <p class="frame-sub">{en.frame.objectives.also}</p>
          <ul class="objective-list">
            {scenario.secondaryObjectives.map((o) => <Objective key={o.id} state={state} o={o} main={false} />)}
          </ul>
        </Sheet>
      )}
    </header>
  );
}
