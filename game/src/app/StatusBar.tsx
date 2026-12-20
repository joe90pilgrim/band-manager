// StatusBar.tsx -- the black bar on every in-game screen: Menu, Wk, Cash, Hype, then End week.
// (g22 adds the inbox button between Hype and End week.)

import en from '../content/en.json';
import { money } from '../components/MemberCard';
import type { GameState } from '../state/types';

function Stat({ label, value, cash }: { label: string; value: string; cash?: boolean }) {
  return (
    <div class={`stat${cash ? ' stat--cash' : ''}`}>
      <span class="stat-label">{label}</span>
      <span class="stat-value">{value}</span>
    </div>
  );
}

export function StatusBar({ state, turnLimit, onMenu, onEndWeek }: {
  state: GameState;
  turnLimit: number;
  onMenu: () => void;
  onEndWeek: () => void;
}) {
  return (
    <header class="status-bar">
      <button type="button" class="menu-icon" aria-label={en.status.menu} onClick={onMenu}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square">
          <path d="M3 6h18M3 12h18M3 18h18" />
        </svg>
      </button>
      <Stat label={en.status.week} value={`${state.week}/${turnLimit}`} />
      <Stat label={en.status.cash} value={money(state.cash)} cash />
      <Stat label={en.status.hype} value={String(state.band.hype)} />
      <button type="button" class="end-week" onClick={onEndWeek}>{en.status.endWeek} ›</button>
    </header>
  );
}
