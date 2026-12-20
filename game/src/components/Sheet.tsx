// Sheet.tsx -- the one pop-up pattern (design/g21-notes.md "Sheet"): slides up from the bottom over the scrim,
// a tape header with the title and Close, a body that scrolls. Scrim tap and Escape close it. Focus moves in and
// returns to what had it before. Its look is in screens/band.css (.sheet*) and app/frame.css (the slide).

import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import en from '../content/en.json';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (before && document.contains(before)) before.focus();
    };
  }, []);

  return (
    <div class="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
        <header class="sheet-head">
          <h2 class="sheet-title">{title}</h2>
          <button type="button" class="btn" onClick={onClose}>{en.band.close}</button>
        </header>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  );
}
