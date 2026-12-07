import en from '../content/en.json';
import tuning from '../content/tuning.json';

const s = tuning.shell;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div class="stat">
      <span class="stat-label">{label}</span>
      <span class="stat-value">{value}</span>
    </div>
  );
}

export function StatusBar() {
  return (
    <header class="status-bar">
      <Stat label={en.status.week} value={`${s.week}/${s.totalWeeks}`} />
      <Stat label={en.status.cash} value={`$${s.cash.toLocaleString('en-GB')}`} />
      <Stat label={en.status.hype} value={String(s.hype)} />
      <Stat label={en.status.chart} value={s.topChart === null ? '–' : `#${s.topChart}`} />
      <button class="objective-btn" type="button" aria-label={en.status.objectivesLabel}>
        {en.status.objectives}
      </button>
    </header>
  );
}
