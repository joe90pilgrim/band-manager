// Toast.tsx -- g48: the pop-up an action shows. It is the ResultSlip (same look, same class), so the game keeps one
// way to show a result (design/g38-notes.md, section 6). Screens call toast() instead of writing a message on the page.

import type { Store } from '../state/store';

export { ResultSlip as Toast } from './ResultSlip';

/** Shows a pop-up: a bold verb first ("Pitched"), then one line. Replaces any pop-up already showing. */
export const toast = (store: Store, verb: string, detail: string): void => store.announce({ verb, detail });
