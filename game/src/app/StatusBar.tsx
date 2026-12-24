// StatusBar.tsx -- the black bar on every in-game screen: Menu, Wk, Cash, Hype, the inbox (g22), then End week.
// The inbox button carries a badge with the number of decisions waiting for an answer and opens the Inbox sheet.

import { useState } from 'preact/hooks';

import en from '../content/en.json';
import { fmt, money } from '../components/MemberCard';
import type { GameState } from '../state/types';
import type { Store } from '../state/store';
import { defaultStore } from '../screens/Band';
import { Inbox } from '../components/Inbox';
import { unreadLetterCount } from '../components/LetterCard';
import { unansweredCount } from '../sim/decisions';
import { openOffers } from '../sim/labels';
import { openApplicants } from '../sim/adverts';
import { scenarioById } from '../content/scenarios';
import { dateForWeek, formatDate } from '../sim/calendar';

function Stat({ label, value, cash }: { label: string; value: string; cash?: boolean }) {
  return (
    <div class={`stat${cash ? ' stat--cash' : ''}`}>
      <span class="stat-label">{label}</span>
      <span class="stat-value">{value}</span>
    </div>
  );
}

export function StatusBar({ state, turnLimit, onMenu, onEndWeek, onJump, store = defaultStore }: {
  state: GameState;
  onJump?: (tab: string, section?: string) => void;
  store?: Store;
  turnLimit: number;
  onMenu: () => void;
  onEndWeek: () => void;
}) {
  const [inbox, setInbox] = useState(false);
  // g52: a level on a real calendar shows the date big and the week small (design/g51-notes.md section 5); no year, and no "/20"
  const calendar = scenarioById(state.scenarioId)?.calendar;
  const date = calendar ? formatDate(dateForWeek(calendar, state.week), en.status.months) : null;
  const waiting = unansweredCount(state) + unreadLetterCount(state.letters) + openOffers(state).length + openApplicants(state).length;   // g48: offers wait in the inbox too; g65: and applicants
  return (
    <header class={`status-bar${date ? ' status-bar--dated' : ''}`}>
      <button type="button" class="menu-icon" aria-label={en.status.menu} onClick={onMenu}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square">
          <path d="M3 6h18M3 12h18M3 18h18" />
        </svg>
      </button>
      {date
        ? <Stat label={fmt(en.status.weekShort, { week: state.week })} value={date} />
        : <Stat label={en.status.week} value={state.freePlay ? String(state.week) : `${state.week}/${turnLimit}`} />}
      <Stat label={en.status.cash} value={money(state.cash)} cash />
      <Stat label={en.status.hype} value={String(state.band.hype)} />
      <button type="button" class="inbox-btn" aria-label={fmt(en.decisions.inboxLabel, { n: waiting })} onClick={() => setInbox(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round">
          <path d="M3 13l3-8h12l3 8v6H3z" /><path d="M3 13h5l1 3h6l1-3h5" />
        </svg>
        {waiting > 0 && <span class="inbox-badge" aria-hidden="true">{waiting}</span>}
      </button>
      <button type="button" class="end-week" onClick={onEndWeek}>{en.status.endWeek}</button>
      {inbox && <Inbox store={store} onClose={() => setInbox(false)} onJump={onJump} />}
    </header>
  );
}
