// Mixer.tsx -- five faders (Drums, Bass, Guitar, Keys, Vocals) in dB around the genre default, plus Reset.
// Horizontal faders, one per row, so each is a full-width tap target on a 375 px phone.

import en from '../content/en.json';
import { MIX_STEMS, type MixLevels, type MixStem } from '../state/types';
import { fmt } from './MemberCard';

export interface MixerProps {
  levels: Required<MixLevels>;
  min: number;
  max: number;
  step: number;
  onChange: (levels: Required<MixLevels>) => void;
  onReset: () => void;
  disabled?: boolean;
}

const stemName = (k: MixStem): string => (en.studio.stem as Record<string, string>)[k] ?? k;
const signed = (v: number): string => (v > 0 ? `+${v}` : `${v}`);

export function Mixer(p: MixerProps) {
  return (
    <div class="mixer" role="group" aria-label={en.studio.mixerHeading}>
      {MIX_STEMS.map((k) => (
        <label class="fader" key={k}>
          <span class="fader-name">{stemName(k)}</span>
          <input
            type="range"
            min={p.min}
            max={p.max}
            step={p.step}
            value={p.levels[k]}
            disabled={p.disabled}
            aria-label={fmt(en.studio.faderLabel, { stem: stemName(k) })}
            aria-valuetext={fmt(en.studio.db, { value: signed(p.levels[k]) })}
            onInput={(e) => p.onChange({ ...p.levels, [k]: Number((e.currentTarget as HTMLInputElement).value) })}
          />
          {/* plain text, not <output>: that is a live region and would announce every nudge; the slider's
              aria-valuetext already says the level */}
          <span class="fader-value" aria-hidden="true">{fmt(en.studio.db, { value: signed(p.levels[k]) })}</span>
        </label>
      ))}
      <div class="mixer-foot">
        <button type="button" class="btn" disabled={p.disabled} onClick={p.onReset}>{en.studio.reset}</button>
      </div>
    </div>
  );
}
