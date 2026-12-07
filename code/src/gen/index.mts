// index.mts -- public surface of the music generator.
export * from './types.mjs';
export { STYLES, STEPS_PER_BAR, STEM_KINDS, SECTION_INTENSITY } from './styles.mjs';
export { TRAITS, combineTraits } from './traits.mjs';
export { PRESSURE, profile, rates } from './perform.mjs';
export { generatePlan, planSeconds, GENERATOR_VERSION, PLAN_SCHEMA } from './generator.mjs';
export { layerGains, intensityAtBar, indexByStep } from './layering.mjs';
export { bankRef, parseBankRef, resolveBank, GENERATORS, CURRENT_GENERATOR, LOOP_GENERATOR, regenerate, createSong, verifySong, fingerprint, createRecording, playRecording, livePerformance, referenceBand } from './songs.mjs';
export { sha256 } from './sha256.mjs';
export { generatePlan3, planSeconds3, GENERATOR_VERSION_3 } from './v3/generator3.mjs';
export { STYLES3, MAX_SECONDS } from './v3/styles3.mjs';
export { compose3 } from './v3/compose3.mjs';
export { reviewGig, styleFit, styleDistance, VENUES, STYLE_AXES, STYLE_DISTANCE, REVIEW } from './review.mjs';
export { generatePlan4, planSeconds4, GENERATOR_VERSION_4, ENGINE_4, LOOP_PERF, VENUE_TONE } from './v4/generator4.mjs';
export { compose4, TEMPLATES4, MAX_SECONDS4, MIN_SECONDS4 } from './v4/compose4.mjs';
export { LOOP_BANKS, DEFAULT_LOOP_BANK } from './v4/bankIndex4.mjs';
export type * from './v4/types4.mjs';
