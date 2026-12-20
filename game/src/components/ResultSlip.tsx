// ResultSlip.tsx -- what the last action did, above the tab bar: a bold verb, one line of detail, then Undo (if the
// action can be undone) or an x. Stays 5 seconds or until the next action. One at a time.

import { useEffect } from 'preact/hooks';
import en from '../content/en.json';
import type { Store } from '../state/store';

export const SLIP_MS = 5000;

export function ResultSlip({ store }: { store: Store }) {
  const r = store.result.value;
  useEffect(() => {
    if (!r) return;
    const t = setTimeout(() => store.dismissResult(r.id), SLIP_MS);
    return () => clearTimeout(t);
  }, [r?.id]);
  if (!r) return null;
  return (
    <div class="result-slip" role="status" key={r.id}>
      <span class="slip-tick" aria-hidden="true">✓</span>
      <span class="slip-text">
        <b class="slip-verb">{r.verb}</b>
        <span class="slip-detail">{r.detail}</span>
      </span>
      {r.undo
        ? <button type="button" class="slip-btn" onClick={() => { r.undo?.(); store.dismissResult(r.id); }}>{en.slip.undo}</button>
        : <button type="button" class="slip-btn" aria-label={en.slip.dismiss} onClick={() => store.dismissResult(r.id)}>×</button>}
    </div>
  );
}
