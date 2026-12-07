// types3.mts -- v3 additions to the shared types (the shared file stays untouched for v1/v2).
import type { PlanEvent as BaseEvent, DrumId as BaseDrum } from '../types.mjs';
export type DrumId3 = BaseDrum | 'r';
export interface PlanEvent3 extends Omit<BaseEvent, 'drum'> {
  drum?: DrumId3;
  /** glide into this note from the previous one (vocals) */
  gl?: 1;
}
