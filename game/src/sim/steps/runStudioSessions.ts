// Step 2: the studio side of the week (SPEC-gameplay.md section 4.2).
//
// Sessions are recorded the moment they are booked (the player hears and mixes the takes during the week),
// so this step only tidies up: a session the player never mastered goes out with its best take at the
// default mix, and band originals whose time is up become songs. Pure, like every step.

import type { WeekStep } from '../advanceWeek';
import type { WeekEvent } from '../events';
import { STUDIO_RULES, autoMaster, finishWriting, type StudioRules } from '../studio';

export function makeRunStudioSessions(rules: StudioRules = STUDIO_RULES): WeekStep {
  return (state) => {
    const events: WeekEvent[] = [];

    const mastered = autoMaster(state, rules);
    for (const info of mastered.made) {
      const title = mastered.state.songs.find((x) => x.id === info.songId)?.title ?? info.songId;
      events.push({ type: 'recordingMade', recordingId: info.recordingId, songId: info.songId, title, hitPotential: info.hitPotential, auto: true });
    }

    const written = finishWriting(mastered.state);
    for (const song of written.done) {
      events.push({ type: 'songWritten', songId: song.id, title: song.title, hookPotential: written.state.songInfo![song.id].hookPotential });
    }

    return { state: written.state, events };
  };
}

export const runStudioSessions: WeekStep = makeRunStudioSessions();
