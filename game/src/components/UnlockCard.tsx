// UnlockCard.tsx -- the "something new" card (design/g21-notes.md, design/system/components.md "UnlockCard").
// Over the scrim at the start of a level, one card per new system. Got it closes it; Show me closes it, switches
// tab and opens the section. The words live in en.json under unlock.systems.

import { useEffect, useRef } from 'preact/hooks';
import en from '../content/en.json';
import { fmt } from './MemberCard';

export interface UnlockInfo { name: string; text: string; tab: string; section: string }

/** The systems this level brings in that the player hasn't been introduced to, and that have a card. Pure. */
export function pendingIntros(unlocked: readonly string[], introduced: readonly string[]): string[] {
  const known = en.unlock.systems as Record<string, UnlockInfo>;
  return unlocked.filter((s) => known[s] !== undefined && !introduced.includes(s));
}

export const unlockInfo = (system: string): UnlockInfo | undefined => (en.unlock.systems as Record<string, UnlockInfo>)[system];

export function UnlockCard({ system, index, total, onGotIt, onShowMe }: {
  system: string; index: number; total: number; onGotIt: () => void; onShowMe: () => void;
}) {
  const info = unlockInfo(system);
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onGotIt);
  close.current = onGotIt;
  useEffect(() => {
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!info) return null;
  return (
    <div class="unlock-backdrop">
      <div class="unlock-card" role="dialog" aria-modal="true" aria-labelledby="unlock-title" tabIndex={-1} ref={panel}>
        <span class="unlock-tape">{en.unlock.tape}</span>
        <svg class="unlock-art" width="120" height="104" viewBox="0 0 120 104" fill="none" stroke="currentColor"
          stroke-width="4" stroke-linejoin="round" aria-hidden="true">
          <path d="M38 6 L14 18 L4 44 L24 50 L28 40 L28 98 L92 98 L92 40 L96 50 L116 44 L106 18 L82 6 C78 16 70 22 60 22 C50 22 42 16 38 6 Z" />
          <path class="unlock-art-line" d="M44 58 h32 M48 70 h24" />
        </svg>
        <h2 id="unlock-title" class="unlock-name">{info.name}</h2>
        <p class="unlock-text">{info.text}</p>
        <div class="unlock-actions">
          <button type="button" class="btn" onClick={onGotIt}>{en.unlock.gotIt}</button>
          <button type="button" class="btn primary" onClick={onShowMe}>{en.unlock.showMe}</button>
        </div>
        <p class="unlock-count">{fmt(en.unlock.count, { n: index + 1, total })}</p>
      </div>
    </div>
  );
}
