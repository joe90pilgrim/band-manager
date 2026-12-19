// preview.ts -- the game's one door to sound (CLAUDE.md rule 6). Screens call only what this file exports.
//
// This is a thin re-export of the music system's AudioPreviewService (code/src/audio). It decodes only the current
// song's audio, falls back to the round 3 sound with a `fallback` status if a bank is missing, and never blocks
// the UI: every failure becomes a status. The banks are served at <base>/bank/ (see vite.config.ts).

import { configure } from '@music/audio/AudioPreviewService.mts';

configure({ bankUrl: `${import.meta.env.BASE_URL}bank/` });

export {
  playSongPreview, playRecording, preload, unloadAll, stopPreview, unlock, onStatus, currentStatus,
  type AudioStatus, type PreviewContext, type StudioPreviewContext, type LivePreviewContext, type PreviewOptions, type PreviewHandle,
} from '@music/audio/AudioPreviewService.mts';
