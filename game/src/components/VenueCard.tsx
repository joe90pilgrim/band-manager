// VenueCard.tsx -- one venue as a zine card: name, tier and size, the style badge, the crowd and payout
// to expect, the ticket price stepper and the Book button. All words come from content/en.json.

import type { ComponentChildren } from 'preact';
import en from '../content/en.json';
import { fmt, money } from './MemberCard';
import type { GigForecast, GigVenue, StyleBadge } from '../sim/gigs';

export const badgeName = (b: StyleBadge): string => en.gigs.badge[b];

export function Badge({ badge }: { badge: StyleBadge }) {
  return <span class={`style-badge badge-${badge}`} data-badge={badge} title={en.gigs.badgeHint[badge]}>{badgeName(badge)}</span>;
}

export interface VenueCardProps {
  venue: GigVenue;
  forecast: GigForecast;
  price: number;
  priceMin: number;
  priceMax: number;
  priceStep: number;
  onPrice: (price: number) => void;
  /** the button along the bottom (Book, with its reason when it is switched off) */
  actions?: ComponentChildren;
}

export function VenueCard({ venue: v, forecast: f, price, priceMin, priceMax, priceStep, onPrice, actions }: VenueCardProps) {
  const priceText = price === 0 ? en.gigs.priceFree : money(price);
  return (
    <article class="venue-card" aria-label={v.name} data-venue={v.id} data-badge={f.badge}>
      <header class="venue-head">
        <h3 class="venue-name">{v.name}</h3>
        <Badge badge={f.badge} />
      </header>
      <p class="venue-meta">{en.gigs.tier[v.tier]} · {fmt(en.gigs.holds, { n: v.capacity.toLocaleString('en-GB') })}</p>
      <p class="venue-blurb">{v.blurb}</p>
      <p class="venue-hint">{en.gigs.badgeHint[f.badge]}</p>

      <dl class="venue-facts">
        <div>
          <dt>{en.gigs.crowdLabel}</dt>
          <dd class="crowd-range">{fmt(en.gigs.crowdRange, { low: f.attendance.low.toLocaleString('en-GB'), high: f.attendance.high.toLocaleString('en-GB') })}</dd>
        </div>
        <div>
          <dt>{en.gigs.payoutLabel}</dt>
          <dd class="payout-range">{fmt(en.gigs.payoutRange, { low: money(f.payout.low), high: money(f.payout.high) })}</dd>
        </div>
      </dl>

      <div class="price-row" role="group" aria-label={`${en.gigs.priceLabel}, ${v.name}`}>
        <span class="price-label">{en.gigs.priceLabel}</span>
        <button type="button" class="btn step" aria-label={en.gigs.priceLower} disabled={price <= priceMin}
          onClick={() => onPrice(Math.max(priceMin, price - priceStep))}>−</button>
        {/* plain text, not <output>: that is a live region and would announce every tap on + and - */}
        <span class="price-value" data-testid="price">{priceText}</span>
        <button type="button" class="btn step" aria-label={en.gigs.priceHigher} disabled={price >= priceMax}
          onClick={() => onPrice(Math.min(priceMax, price + priceStep))}>+</button>
      </div>

      {actions && <div class="venue-actions">{actions}</div>}
    </article>
  );
}
