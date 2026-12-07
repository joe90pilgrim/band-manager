// OfferCard.tsx -- one label's offer, set like a stamped contract: the advance and the band's cut side by
// side, each with a bar against the other offers, and the sign button. All words come from content/en.json.

import type { ComponentChildren } from 'preact';
import en from '../content/en.json';
import { fmt, money } from './MemberCard';

export interface OfferCardProps {
  labelName: string;
  tier: 'indie' | 'mid' | 'major';
  personality: string;
  /** the recording's title */
  title: string;
  advanceCash: number;
  /** 0-1 */
  royaltyRate: number;
  marketingSupport: number;
  /** the biggest advance on the table, so the bars compare like with like */
  maxAdvance: number;
  /** the note a major attaches (already worded) */
  control?: string;
  expiresWeek: number;
  actions?: ComponentChildren;
}

export const percent = (rate: number): string => `${Math.round(rate * 100)}%`;

function Bar({ label, text, fill }: { label: string; text: string; fill: number }) {
  const w = Math.min(100, Math.max(0, Math.round(fill)));
  return (
    <div class="offer-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={w} aria-valuetext={text}>
      <span class="offer-bar-track"><span class="offer-bar-fill" style={{ width: `${w}%` }} /></span>
    </div>
  );
}

export function OfferCard(p: OfferCardProps) {
  return (
    <article class="offer-card" aria-label={p.labelName}>
      <header class="offer-head">
        <h3 class="offer-label">{p.labelName}</h3>
        <span class="offer-tier">{en.release.tier[p.tier]}</span>
      </header>
      <p class="offer-note">{p.personality}</p>
      <p class="offer-for">{fmt(en.release.offerFor, { title: p.title })}</p>

      <div class="offer-figures">
        <div class="offer-figure">
          <span class="offer-figure-label">{en.release.advance}</span>
          <strong class="offer-figure-num">{money(p.advanceCash)}</strong>
          <Bar label={en.release.advance} text={money(p.advanceCash)} fill={p.maxAdvance > 0 ? (100 * p.advanceCash) / p.maxAdvance : 0} />
          <span class="offer-figure-note">{en.release.advanceNote}</span>
        </div>
        <div class="offer-figure">
          <span class="offer-figure-label">{en.release.royalty}</span>
          <strong class="offer-figure-num">{percent(p.royaltyRate)}</strong>
          <Bar label={en.release.royalty} text={percent(p.royaltyRate)} fill={p.royaltyRate * 100} />
          <span class="offer-figure-note">{en.release.royaltyNote}</span>
        </div>
      </div>

      <p class="offer-line">{en.release.marketing}: {fmt(en.release.marketingNote, { n: p.marketingSupport })}</p>
      {p.control && <p class="offer-line offer-control"><strong>{en.release.control}:</strong> {p.control}</p>}
      <p class="offer-line offer-open">{fmt(en.release.openUntil, { week: p.expiresWeek })}</p>
      {p.actions && <div class="offer-actions">{p.actions}</div>}
    </article>
  );
}
