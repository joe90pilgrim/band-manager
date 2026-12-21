// ActionBar.tsx -- the bar fixed to the bottom of every screen that isn't a tab (g38/g47): the screen's main buttons,
// always in the same place, clear of the phone's own buttons. Back sits on the left, the main button fills the rest.
// With only Back, the right stays empty so the thumb finds Back in the same spot. Children are the buttons; give each
// one of the classes rm-actionbar__back, __main, __full or __half (design/g38-notes.md, section 2).

import type { ComponentChildren } from 'preact';
import en from '../content/en.json';

export function ActionBar({ children }: { children: ComponentChildren }) {
  return <footer class="rm-actionbar" aria-label={en.frame.actionBar}>{children}</footer>;
}
