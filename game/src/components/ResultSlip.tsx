// ResultSlip.tsx -- what the last action did, as a short pop-up from the bottom: a bold verb, one line of detail,
// then Undo (if the action can be undone) or an x. It goes by itself after 5 seconds (a thin line along its bottom
// edge shows the time left; hidden with reduced motion), or when tapped away or swiped down. One at a time: a new one
// replaces the old. On the tabs it sits above the tab bar; with `bar` it sits above a screen's action bar (g38, 6).

import { useEffect, useRef } from 'preact/hooks';
import en from '../content/en.json';
import type { Store } from '../state/store';

export const SLIP_MS = 5000;
const SWIPE_PX = 30;

export function ResultSlip({ store, bar = false }: { store: Store; bar?: boolean }) {
  const r = store.result.value;
  const startY = useRef<number | null>(null);
  useEffect(() => {
    if (!r) return;
    const t = setTimeout(() => store.dismissResult(r.id), SLIP_MS);
    return () => clearTimeout(t);
  }, [r?.id]);
  if (!r) return null;
  return (
    <div class={bar ? 'result-slip result-slip--bar' : 'result-slip'} role="status" key={r.id}
      onPointerDown={(e) => { startY.current = e.clientY; }}
      onPointerUp={(e) => {
        const from = startY.current; startY.current = null;
        if (from !== null && e.clientY - from > SWIPE_PX) store.dismissResult(r.id);
      }}>
      <span class="slip-tick" aria-hidden="true">✓</span>
      <span class="slip-text">
        <b class="slip-verb">{r.verb}</b>
        <span class="slip-detail">{r.detail}</span>
      </span>
      {r.undo
        ? <button type="button" class="slip-btn" onClick={() => { r.undo?.(); store.dismissResult(r.id); }}>{en.slip.undo}</button>
        : <button type="button" class="slip-btn" aria-label={en.slip.dismiss} onClick={() => store.dismissResult(r.id)}>×</button>}
      <span class="slip-timer" aria-hidden="true" />
    </div>
  );
}
