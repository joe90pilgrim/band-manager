// Types for the round 2/3 synth renderer, which is plain JavaScript. Only what audio/preview.ts uses.
// Goes away with the preview stub once m6's AudioPreviewService lands.

declare module '@music/render/synth.mjs' {
  export interface SynthBus { kind: string; out: GainNode }
  export interface SynthEngine {
    master: GainNode;
    buildBuses(plan: unknown): Record<string, SynthBus>;
  }
  export function createEngine(ctx: BaseAudioContext, voices?: Record<string, string>): SynthEngine;
  export class LivePlayer {
    constructor(ctx: BaseAudioContext, voices?: Record<string, string>, engine?: ((ctx: BaseAudioContext) => SynthEngine) | null);
    loop: boolean;
    onend: (() => void) | null;
    start(plan: unknown): void;
    stop(): void;
  }
}
