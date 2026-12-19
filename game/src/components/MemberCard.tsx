// MemberCard.tsx -- one band member as a zine card: role stamp, name, meters and trait chips.
// Used for the lineup and for the hire market. All words come from content/en.json.

import type { ComponentChildren } from 'preact';
import { TRAITS } from '@music/gen/traits.mts';
import en from '../content/en.json';
import type { BandMember } from '../state/types';

/** Fills {name}-style gaps in a line of text. */
export const fmt = (text: string, vars: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));

export const money = (n: number): string => `$${n.toLocaleString('en-GB')}`;

const lookup = (table: object, key: string): string => (table as Record<string, string>)[key] ?? key;

export const roleName = (role: string): string => lookup(en.band.role, role);
export const styleName = (style: string): string => lookup(en.band.style, style);

/** Music traits keep the label the music system gives them; game-only traits are worded in en.json. */
export const traitName = (id: string): string => TRAITS[id]?.label ?? lookup(en.band.traits, id);

const METERS = ['skill', 'star', 'ego', 'stamina', 'mood'] as const;

function valueOf(m: BandMember, meter: (typeof METERS)[number]): number {
  return meter === 'star' ? m.starQuality : m[meter];
}

export function Meter({ label, value, low }: { label: string; value: number; low?: boolean }) {
  const v = Math.round(value);
  return (
    <div class={`meter${low ? ' meter-low' : ''}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
      <span class="meter-label">{label}</span>
      <span class="meter-track"><span class="meter-fill" style={{ width: `${Math.min(100, Math.max(0, v))}%` }} /></span>
      <span class="meter-num">{v}</span>
    </div>
  );
}

export interface MemberCardProps {
  member: BandMember;
  /** the line under the meters, e.g. the wage */
  footer?: ComponentChildren;
  /** buttons along the bottom of the card */
  actions?: ComponentChildren;
  /** the line that says how low mood is allowed to go before trouble starts */
  lowMood?: number;
}

export function MemberCard({ member: m, footer, actions, lowMood = 25 }: MemberCardProps) {
  return (
    <article class="member-card" aria-label={m.name}>
      <header class="member-head">
        <span class="role-stamp">{roleName(m.role)}</span>
        <h3 class="member-name">{m.name}</h3>
        <span class="member-style">{styleName(m.primaryStyle)}</span>
      </header>

      <div class="meters">
        {METERS.map((k) => (
          <Meter key={k} label={lookup(en.band.meter, k)} value={valueOf(m, k)} low={k === 'mood' && m.mood < lowMood} />
        ))}
      </div>

      <div class="chips">
        {m.traits.map((t) => <span key={t} class="chip trait">{traitName(t)}</span>)}
        {m.resting && <span class="chip status">{en.band.status.resting}</span>}
        {(m.nextGigPenalty ?? 0) > 0 && <span class="chip status">{en.band.status.hungover}</span>}
        {m.missedRehearsal && <span class="chip status">{en.band.status.missedRehearsal}</span>}
      </div>

      {footer && <p class="member-foot">{footer}</p>}
      {actions && <div class="member-actions">{actions}</div>}
    </article>
  );
}
