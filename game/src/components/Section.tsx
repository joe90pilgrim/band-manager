// Section.tsx -- how a tab holds more than one system (design/g21-notes.md "Section and jump row").
// A section hides itself unless its system is unlocked. One section is open at a time. With two or more
// showing, a jump row of chips sits at the top; with one, there is no jump row and the header doesn't fold.
// Sections with something waiting for an answer come first.

import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { signal } from '@preact/signals';
import en from '../content/en.json';

export interface SectionDef {
  id: string;
  /** the system that must be unlocked for this section to show */
  system: string;
  title: string;
  /** g60: a shorter name for the jump row, when the header's is too long for a chip */
  chip?: string;
  /** g60: something to show above the header while the section is open */
  above?: ComponentChildren;
  /** the one-line summary on the right of the header */
  summary?: string;
  /** something here is waiting for an answer, so it goes first */
  waiting?: boolean;
  body: ComponentChildren;
}

/** A section another part of the app (the unlock card's "Show me") wants opened and scrolled to. */
export const sectionRequest = signal<string | null>(null);
export const requestSection = (id: string): void => { sectionRequest.value = id; };

/** The sections the level has unlocked, waiting ones first, otherwise in the order given. Pure. */
export function shownSections(defs: readonly SectionDef[], unlocked: readonly string[]): SectionDef[] {
  const open = defs.filter((d) => unlocked.includes(d.system));
  return [...open.filter((d) => d.waiting), ...open.filter((d) => !d.waiting)];
}

export function Sections({ defs, unlocked }: { defs: readonly SectionDef[]; unlocked: readonly string[] }) {
  const shown = shownSections(defs, unlocked);
  const [openId, setOpenId] = useState<string | null>(null);
  const request = sectionRequest.value;
  const current = shown.find((d) => d.id === openId) ?? shown[0];

  function open(id: string) {
    setOpenId(id);
    // wait for the folded section to close, then bring the header to the top
    setTimeout(() => {
      const el = document.getElementById(`section-${id}`);
      if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' });
    }, 0);
  }

  useEffect(() => {
    if (request && shown.some((d) => d.id === request)) { open(request); sectionRequest.value = null; }
  }, [request]);

  if (shown.length === 0) return null;
  if (shown.length === 1) {
    const only = shown[0];
    return (
      <div class="section-group">
        <div class="section-head" id={`section-${only.id}`}>
          <h2 class="section-title">{only.title}</h2>
          {only.summary && <span class="section-summary">{only.summary}</span>}
        </div>
        <div class="section-body">{only.body}</div>
      </div>
    );
  }

  return (
    <div class="section-group">
      <nav class="jump-row" aria-label={en.sections.jumpLabel}>
        {shown.map((d) => (
          <button key={d.id} type="button" class="jump-chip" aria-pressed={d.id === current.id} onClick={() => open(d.id)}>
            {d.chip ?? d.title}
          </button>
        ))}
      </nav>
      {shown.map((d) => {
        const isOpen = d.id === current.id;
        return (
          <div key={d.id} class="section-block">
            {isOpen && d.above}
            <button type="button" class="section-head" id={`section-${d.id}`} aria-expanded={isOpen}
              aria-controls={`section-body-${d.id}`} onClick={() => (isOpen ? setOpenId('') : open(d.id))}>
              <h2 class="section-title">{d.title}</h2>
              <span class="section-aside">
                {d.summary && <span class="section-summary">{d.summary}</span>}
                <span class="section-fold" aria-hidden="true">{isOpen ? '–' : '+'}</span>
              </span>
            </button>
            {isOpen && <div class="section-body" id={`section-body-${d.id}`}>{d.body}</div>}
          </div>
        );
      })}
    </div>
  );
}
