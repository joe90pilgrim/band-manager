// ChartTable.tsx -- the Top 40 as a zine list. The band's own single is highlighted and stamped with the
// band's name, and carries a play button. Rows are plain list items (no sticky cells, no per-row state) so
// 40 of them draw quickly on a phone. Words come from content/en.json; the arrows are symbols.

import type { ComponentChildren } from 'preact';
import en from '../content/en.json';
import type { ChartEntry } from '../state/types';
import { movement } from '../sim/chart';
import { fmt } from './MemberCard';
import './chart.css';

export interface ChartTableProps {
  entries: readonly ChartEntry[];
  /** last week's chart, for the arrows */
  last: readonly ChartEntry[];
  /** the band's name, stamped on its own rows */
  bandName: string;
  /** which rows are the band's own, and the best place each has reached */
  own: Record<string, { peak: number | null }>;
  /** extra buttons for the band's own rows, such as play */
  action?: (entry: ChartEntry) => ComponentChildren;
}

const ARROW = { up: '▲', down: '▼', same: '=', new: '✦', reentry: '↺' } as const;

function Arrow({ entry, last }: { entry: ChartEntry; last: readonly ChartEntry[] }) {
  const kind = entry.status ?? movement(entry, last) ?? 'same';
  return <span class={`chart-move ${kind}`} data-move={kind} aria-hidden="true">{ARROW[kind]}</span>;
}

export function ChartTable(p: ChartTableProps) {
  return (
    <ol class="chart-table">
      {p.entries.map((e) => {
        const mine = p.own[e.releaseId];
        return (
          <li class={`chart-row${mine ? ' mine' : ''}`} key={e.releaseId} data-position={e.position} data-release-id={e.releaseId}
            aria-label={`${fmt(en.release.chartPos, { pos: e.position })} ${e.title}`}>
            <span class="chart-pos">{e.position}</span>
            <Arrow entry={e} last={p.last} />
            <span class="chart-title">
              <span class="chart-name">{e.title}</span>
              {mine && <span class="chart-stamp">{p.bandName}</span>}
            </span>
            <span class="chart-units">{e.weeklySales.toLocaleString('en-GB')}</span>
            {mine && (
              <span class="chart-extra">
                {mine.peak !== null && <span class="chart-peak">{en.release.peak} {fmt(en.release.chartPos, { pos: mine.peak })}</span>}
                {p.action?.(e)}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
