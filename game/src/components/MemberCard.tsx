// MemberCard.tsx -- one band member as a zine card: role stamp, name, meters and trait chips.
// Used for the lineup and for the hire market. All words come from content/en.json.

import type { ComponentChildren } from 'preact';
import { TRAITS } from '@music/gen/traits.mts';
import en from '../content/en.json';
import { LEVELS } from '../content/scenarios';
import type { BandMember } from '../state/types';
import { BAND_RULES, quoteMood, rustStage, type RustTuning } from '../sim/band';

/** Fills {name}-style gaps in a line of text. */
export const fmt = (text: string, vars: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));

export const money = (n: number): string => `${n < 0 ? '-' : ''}£${Math.floor(Math.abs(n)).toLocaleString('en-GB')}`;

const lookup = (table: object, key: string): string => (table as Record<string, string>)[key] ?? key;

export const roleName = (role: string): string => lookup(en.band.role, role);
export const styleName = (style: string): string => lookup(en.band.style, style);

/** Music traits keep the label the music system gives them; game-only traits are worded in en.json. */
export const traitName = (id: string): string => TRAITS[id]?.label ?? lookup(en.band.traits, id);

// g17: a member's bio, quirk and quote. Older saves have none of them, and then nothing is shown.
// A level's own lines (its text file's "members") are looked up before en.json's.
const ownLines = (k: 'bios' | 'quirks' | 'quotes'): unknown[] => LEVELS.flatMap((l) => ((l.text.members as Record<string, unknown[]> | undefined)?.[k] ?? []));
const lineById = <T extends { id: string }>(k: 'bios' | 'quirks' | 'quotes', shared: readonly T[], id: string | undefined): T | undefined =>
  id === undefined ? undefined : ((ownLines(k) as T[]).find((x) => x.id === id) ?? shared.find((x) => x.id === id));
export const bioText = (m: BandMember): string | undefined => lineById('bios', en.members.bios, m.bio)?.text;
export const quirkText = (m: BandMember): string | undefined => lineById('quirks', en.members.quirks, m.quirk)?.text;

/** Their quote in the version that fits their mood today, in quote marks. */
export function quoteText(m: BandMember): string | undefined {
  const q = lineById('quotes', en.members.quotes, m.quote);
  return q && fmt(en.members.quoteFormat, { quote: q[quoteMood(m.mood, BAND_RULES.band.personality)] });
}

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

/**
 * g58 (design/g57 screens 01 and 02): how rusty they are. Ink up to their skill now, stripes from there to their best,
 * and a tall line at their best. The stage is always in words. The ink grows when their skill does (CSS).
 */
export function RustBar({ member: m, rust }: { member: BandMember; rust: RustTuning }) {
  const stage = rustStage(m, rust);
  if (stage === null) return null;
  const r = en.band.rust;
  const now = Math.round(m.skill);
  const best = Math.round(m.peakSkill ?? now);
  return (
    <div class="rm-rust" data-stage={stage} role="meter" aria-label={r.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={now}
      aria-valuetext={fmt(r.aria, { now, best, stage: r.stages[stage] })}>
      <div class="rm-rust__head">
        <span class="rm-rust__nums"><span class="rm-label">{r.label}</span><b>{now}</b><span class="rm-label">{fmt(r.best, { n: best })}</span></span>
        <span class={stage === 'best' ? 'rm-tape' : 'rm-rust__state'}>{r.stages[stage]}</span>
      </div>
      <div class="rm-rust__track" aria-hidden="true">
        {stage !== 'best' && <span class="rm-rust__gap" style={{ width: `${best}%` }} />}
        <span class="rm-rust__now" style={{ width: `${now}%` }} />
        <span class="rm-rust__peak" style={{ left: `${best}%` }} />
      </div>
      <div class="rm-rust__key" aria-hidden="true">
        <span><i class="now" />{r.now}</span><span><i class="gap" />{r.gap}</span><span>{r.peak}</span>
      </div>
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
  /** g53: the scandal risk box, under the quote and above the bars (levels with trouble only) */
  risk?: ComponentChildren;
  /** g58: on a level with rust, the rust bar takes the place of the Skill bar */
  rust?: RustTuning;
  /** g53: the buttons take a row of their own, under the traits */
  wideActions?: boolean;
  /** g59: an outlined tape under the name, such as "Lesson this week" */
  tape?: string;
}

export function MemberCard({ member: m, footer, actions, lowMood = 25, risk, rust, tape, wideActions = false }: MemberCardProps) {
  const quote = quoteText(m);
  const rusty = rust !== undefined && m.peakSkill !== undefined;
  return (
    <article class="member-card" aria-label={m.name}>
      <header class="member-head">
        <span class="role-stamp">{roleName(m.role)}</span>
        <h3 class="member-name">{m.name}</h3>
        {footer && <span class="member-wage">{footer}</span>}
      </header>
      {tape && <span class="rm-tape rm-tape--outline member-tape">{tape}</span>}
      {quote && <p class="member-quote">{quote}</p>}
      {risk}
      {rusty && <RustBar member={m} rust={rust} />}

      <div class="meters">
        {METERS.filter((k) => !(rusty && k === 'skill')).map((k) => (
          <Meter key={k} label={lookup(en.band.meter, k)} value={valueOf(m, k)} low={k === 'mood' && m.mood < lowMood} />
        ))}
      </div>

      <div class="member-base">
        <div class="chips">
          <span class="member-style">{styleName(m.primaryStyle)}</span>
          {m.traits.map((t) => <span key={t} class="chip trait">{traitName(t)}</span>)}
          {m.locked && <span class="chip">{en.band.status.locked}</span>}
          {m.founder && <span class="chip">{en.band.status.founder}</span>}
          {m.resting && <span class="chip status">{en.band.status.resting}</span>}
          {(m.nextGigPenalty ?? 0) > 0 && <span class="chip status">{en.band.status.hungover}</span>}
          {(m.nextGigBoost ?? 0) > 0 && <span class="chip status">{en.band.status.buzzing}</span>}
          {m.missedRehearsal && <span class="chip status">{en.band.status.missedRehearsal}</span>}
        </div>
        {actions && <div class={`member-actions${wideActions ? ' member-actions--wide' : ''}`}>{actions}</div>}
      </div>
    </article>
  );
}
