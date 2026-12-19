// SongCard.tsx -- one song as a zine card: title, who wrote it, style, hook meter, and room for buttons.
// Used for the catalogue, the band's songs and the mastered recordings. All words come from content/en.json.

import type { ComponentChildren } from 'preact';
import { Meter, styleName } from './MemberCard';
import en from '../content/en.json';

export interface SongCardProps {
  title: string;
  /** "by Someone" or "Band original" */
  byline: string;
  style: string;
  /** 1-100; left out when the card shows scores instead */
  hook?: number;
  /** small tape chips: "Owned", "Picked", "Ready in week 3" */
  chips?: string[];
  /** extra lines under the meters (scores, a duration) */
  children?: ComponentChildren;
  actions?: ComponentChildren;
  picked?: boolean;
  /** extra attributes for tests and tools, e.g. the recording's plan hash */
  data?: Record<string, string>;
}

export function SongCard(p: SongCardProps) {
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(p.data ?? {})) data[`data-${k}`] = v;
  return (
    <article class={`song-card${p.picked ? ' picked' : ''}`} aria-label={p.title} {...data}>
      <header class="song-head">
        <span class="style-stamp">{styleName(p.style)}</span>
        <h3 class="song-title">{p.title}</h3>
      </header>
      <p class="song-by">{p.byline}</p>
      {(p.chips?.length ?? 0) > 0 && (
        <div class="chips">{p.chips!.map((c) => <span class="chip" key={c}>{c}</span>)}</div>
      )}
      {p.hook !== undefined && <div class="song-meters"><Meter label={en.studio.hook} value={p.hook} /></div>}
      {p.children}
      {p.actions && <div class="song-actions">{p.actions}</div>}
    </article>
  );
}
