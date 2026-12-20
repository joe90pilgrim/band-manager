// Saves.tsx -- the list of save slots, for saving ("Save here") or loading. It only lists and asks;
// the app owns the saves object and what happens to the game afterwards.

import { useEffect, useState } from 'preact/hooks';
import en from '../content/en.json';
import { fmt, money } from '../components/MemberCard';
import { MANUAL_SLOTS, type LoadResult, type Saves as SavesApi, type SlotId, type SlotInfo } from '../state/save';
import type { GameState } from '../state/types';
import { levelTitle } from './LevelSelect';

const t = en.frame.saves;

export function Saves(props: {
  mode: 'save' | 'load';
  saves: SavesApi;
  /** save mode: the game to write */
  state?: GameState;
  onLoad?: (state: GameState) => void;
  onSaved?: (slot: SlotId) => void;
}) {
  const { mode, saves } = props;
  const [slots, setSlots] = useState<SlotInfo[] | null>(null);
  const [note, setNote] = useState('');

  const refresh = () => saves.list().then(setSlots);
  useEffect(() => { void refresh(); }, [saves]);

  async function save(slot: SlotId) {
    if (!props.state) return;
    await saves.save(slot, props.state);
    setNote(fmt(t.saved, { n: slot.replace('slot', '') }));
    props.onSaved?.(slot);
    await refresh();
  }

  async function load(slot: SlotId) {
    const res: LoadResult = await saves.load(slot);
    if (!res.ok) { setNote(res.message); return; }
    props.onLoad?.(res.state);
  }

  const shown = (slots ?? []).filter((s) => mode === 'load' || MANUAL_SLOTS.includes(s.slot));
  return (
    <div class="saves">
      <ul class="slot-list" aria-label={mode === 'save' ? t.saveTitle : t.loadTitle}>
        {shown.map((s) => {
          const n = s.slot.replace('slot', '');
          const name = s.slot === 'auto' ? t.auto : fmt(t.slot, { n });
          const usable = s.meta !== null && !s.problem;
          return (
            <li key={s.slot} class="slot" data-slot={s.slot}>
              <div class="slot-info">
                <strong>{name}</strong>
                {s.meta ? <span>{s.meta.name}</span> : <span>{t.empty}</span>}
                {s.meta && <span>{levelTitle(s.meta.scenarioId)}</span>}
                {s.meta && <span>{fmt(t.line, { week: s.meta.week, cash: money(s.meta.cash) })}</span>}
                {s.problem && <span class="why">{s.problem === 'corrupt' ? t.problemCorrupt : t.problemFuture}</span>}
              </div>
              {mode === 'save' ? (
                <button type="button" class="btn" aria-label={fmt(t.saveLabel, { n })} onClick={() => void save(s.slot)}>{t.saveHere}</button>
              ) : (
                <button type="button" class="btn primary" disabled={!usable}
                  aria-label={s.slot === 'auto' ? t.loadAuto : fmt(t.loadLabel, { n })} onClick={() => void load(s.slot)}>{t.load}</button>
              )}
            </li>
          );
        })}
      </ul>
      {note && <p class="note" role="status">{note}</p>}
    </div>
  );
}
