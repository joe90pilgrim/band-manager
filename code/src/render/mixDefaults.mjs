// mixDefaults.mjs -- the default mix for each genre, and how a player's Studio faders sit on top of it.
//
// Render-time only: the mix never enters a plan, so it can never change a song or a plan hash.
//
// Five faders, as the player sees them: drums, bass, guitar, keys, vocals. Each default is in dB and was
// set so that a song at the defaults has the same stem balance as the mix Joe approved in round 4
// (spikes/round4/mixer/joe-levels-2026-12-07b.json, heard as the "c" files), measured by test/calibrate_mix5.py.
// Two small in-group offsets keep what Joe did inside a group: the lead guitar against the rhythm guitar,
// and the backing vocal against the lead vocal.
//
// The player's offsets go on top of the defaults, from -12 to +12 dB in steps of 0.5.

export const FADERS = ['drums', 'bass', 'guitar', 'keys', 'vocals'];
export const PLAYER_MIN_DB = -12, PLAYER_MAX_DB = 12, PLAYER_STEP_DB = 0.5;

// dB at the engine's own part levels (0 = the part exactly as the sample engine, drum bank or vocal bank plays it).
export const DEFAULT_MIX = {
  // calibrated by test/calibrate_mix5.py
  metal: { drums: -6.5, bass: -40.0, guitar: -17.5, keys: -52.0, vocals: -2.0, lead: -2.5, backing: -9.0 },
  punk: { drums: -3.5, bass: -14.0, guitar: -17.5, keys: -32.5, vocals: 2.5, lead: -8.0, backing: -9.0 },
  rock: { drums: -5.5, bass: -36.0, guitar: -26.5, keys: -29.0, vocals: -5.0, lead: -5.0, backing: -9.0 },
  indie: { drums: -6.5, bass: -14.0, guitar: -13.5, keys: -41.5, vocals: 1.0, lead: 0.5, backing: -5.0 },
  pop: { drums: -2.5, bass: -22.5, guitar: -12.5, keys: -23.0, vocals: 11.5, lead: -14.5, backing: -9.0 },
};

/** Clamp a player offset to the legal range and snap it to half a dB. */
export function snapOffset(db) {
  const n = Number(db);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.min(PLAYER_MAX_DB, Math.max(PLAYER_MIN_DB, n)) / PLAYER_STEP_DB) * PLAYER_STEP_DB;
}

/** Part levels in dB for one style: the genre default plus the player's offsets (a recording without them plays at the defaults). */
export function resolveLevels(style, mixLevels = {}) {
  const d = DEFAULT_MIX[style] ?? DEFAULT_MIX.rock, o = (k) => snapOffset(mixLevels?.[k] ?? 0);
  return {
    drums: d.drums + o('drums'), bass: d.bass + o('bass'),
    rhythm: d.guitar + o('guitar'), lead: d.guitar + d.lead + o('guitar'),
    keys: d.keys + o('keys'),
    vocal: d.vocals + o('vocals'), backing: d.vocals + d.backing + o('vocals'),
  };
}
