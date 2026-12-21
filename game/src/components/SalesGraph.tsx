// SalesGraph.tsx -- g48: a single's weekly sales as a row of bars (design/g38-notes.md, section 8). One bar a week
// since release; this week's bar is red with an ink outline, the best week carries a tape. No y-axis: it shows the
// shape (climbing, peaking, tailing off) and the exact numbers are in the boxes under it. Room for at least 8 weeks
// so a new single doesn't show one giant bar; past 16 weeks it shows the last 16. Reads only Release.salesByWeek.

import en from '../content/en.json';
import { fmt } from './MemberCard';
import type { Release } from '../state/types';

const MIN_SLOTS = 8;
const MAX_SLOTS = 16;
const t = en.release.graph;

export function SalesGraph({ release, live }: { release: Release; live: boolean }) {
  const all = release.salesByWeek ?? [];
  const from = Math.max(0, all.length - MAX_SLOTS);
  const weeks = all.slice(from);
  const top = weeks.reduce((m, n) => Math.max(m, n), 0);
  const best = weeks.indexOf(top);
  const slots = Math.max(MIN_SLOTS, weeks.length);
  const last = weeks.length - 1;
  const shape = !live ? t.shapeFinished
    : weeks.length < 2 ? t.shapeNew
    : weeks[last] > weeks[last - 1] ? t.shapeUp
    : weeks[last] < weeks[last - 1] ? t.shapeDown : t.shapeSame;
  const peak = release.peakChartPos;
  const label = weeks.length === 0 ? t.none : fmt(peak === null ? t.ariaNoPeak : t.aria, {
    from: from + 1, to: from + weeks.length, peak: peak ?? 0, best: from + best + 1, shape,
  });
  return (
    <div class="rm-graph" role="img" aria-label={label}>
      <div class="rm-graph__bars" style={{ '--slots': slots }}>
        {weeks.map((n, i) => (
          <span key={i} class={`rm-graph__bar${live && i === last ? ' rm-graph__bar--now' : ''}`}
            style={{ height: `${top > 0 ? Math.max(4, Math.round((n / top) * 100)) : 4}%` }}>
            {i === best && top > 0 && peak !== null && <span class="rm-graph__peak">{fmt(t.peak, { n: peak })}</span>}
          </span>
        ))}
      </div>
      {weeks.length > 0 && (
        <div class="rm-graph__weeks" aria-hidden="true">
          <span>{fmt(t.week, { n: from + 1 })}</span>
          {weeks.length > 1 && <span>{fmt(t.week, { n: from + weeks.length })}</span>}
        </div>
      )}
    </div>
  );
}

/** g48: this week's chart move in words, always with an arrow or symbol so it never relies on colour. */
export function ChartMove({ from, to, ended }: { from: number | null; to: number | null; ended: boolean }) {
  const m = en.release.move;
  if (to === null) return ended || from !== null ? <span class="rm-tag">{m.out}</span> : <span class="note">{m.notCharting}</span>;
  if (from === null) return <span class="rm-tape">{fmt(m.newEntry, { to })}</span>;
  if (to < from) return <p class="rm-move rm-move--up">{fmt(m.up, { n: from - to, to })}</p>;
  if (to > from) return <p class="rm-move rm-move--down">{fmt(m.down, { n: to - from, to })}</p>;
  return <p class="rm-move">{fmt(m.same, { to })}</p>;
}
