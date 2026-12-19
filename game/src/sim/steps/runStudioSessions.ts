// Step 2: the studio side of the week (SPEC-gameplay.md section 4.2).
//
// Sessions are recorded the moment they are booked (the player hears and mixes the takes during the week),
// so this step only tidies up: a session the player never mastered goes out with its best take at the
// default mix, and band originals whose time is up become songs. Pure, like every step.

import type { WeekStep } from '../advanceWeek';
import type { WeekEvent } from '../events';
import type { BandMember } from '../../state/types';
import { BAND_RULES, type BandRules } from '../band';
import { STUDIO_RULES, autoMaster, finishWriting, studioMoodChange, type StudioRules } from '../studio';

export function makeRunStudioSessions(rules: StudioRules = STUDIO_RULES, bandRules: BandRules = BAND_RULES): WeekStep {
  return (state) => {
    const events: WeekEvent[] = [];

    // How the band feels about this week's sessions: damp garage walls bring them down, a proper studio lifts them.
    // Members on a rest week weren't there. Stamina is already handled per session in step 6.
    const sessions = state.bookings.filter((b) => b.kind === 'studio' && b.week === state.week && (b.takes?.length ?? 0) > 0);
    let bandAfter = state.band;
    if (sessions.length > 0) {
      const { min, max } = bandRules.mood;
      const members = state.band.members.map((m): BandMember => {
        if (m.resting) return m;
        let mood = m.mood, top: { delta: number; reason: string } | null = null;
        for (const b of sessions) {
          const change = studioMoodChange(m.traits, b.studioTier ?? 'garage', rules);
          mood = Math.min(max, Math.max(min, mood + change.delta));
          if (!top || Math.abs(change.delta) > Math.abs(top.delta)) top = change;
        }
        if (mood !== m.mood && top) events.push({ type: 'moodChange', memberId: m.id, from: m.mood, to: mood, reasonKey: `band.moodReason.${top.reason}` });
        return { ...m, mood };
      });
      bandAfter = { ...state.band, members };
    }

    const mastered = autoMaster({ ...state, band: bandAfter }, rules);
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
