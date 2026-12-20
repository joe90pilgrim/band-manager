// campaign.ts -- campaign progress: which levels are won (with the best result), and which systems the player
// has already been introduced to (g25 reads that). It lives under its own storage key, in the same backend the
// saves use, and never inside a save slot.

import type { KV } from './save';
import type { GameState } from './types';

export const CAMPAIGN_KEY = 'campaign';

export interface LevelBest {
  /** fewest weeks taken to win */
  weeks: number;
  /** best (lowest) chart place reached in a winning run, or null if the win never charted */
  peak: number | null;
}

export interface CampaignProgress {
  version: 1;
  won: Record<string, LevelBest>;
  /** systems the player has been shown a "Something new" card for */
  introduced: string[];
}

export const emptyProgress = (): CampaignProgress => ({ version: 1, won: {}, introduced: [] });

/** Level 1 is always open; each later level opens when the one before it (in `order`) is won. */
export function isUnlocked(order: readonly string[], progress: CampaignProgress, id: string): boolean {
  const i = order.indexOf(id);
  if (i < 0) return false;
  return i === 0 || progress.won[order[i - 1]] !== undefined;
}

/** The best (lowest) chart place any release in the run reached, or null. */
const peakOf = (s: GameState): number | null =>
  s.releases.reduce<number | null>((m, r) => (r.peakChartPos !== null && (m === null || r.peakChartPos < m) ? r.peakChartPos : m), null);

/** The progress after a won run: keeps the better of the old and new weeks and chart place. Pure. */
export function withWin(progress: CampaignProgress, state: GameState): CampaignProgress {
  if (state.outcome?.result !== 'won') return progress;
  const old = progress.won[state.scenarioId];
  const weeks = state.outcome.week;
  const peak = peakOf(state);
  const best: LevelBest = {
    weeks: old ? Math.min(old.weeks, weeks) : weeks,
    peak: old?.peak == null ? (peak ?? old?.peak ?? null) : (peak === null ? old.peak : Math.min(old.peak, peak)),
  };
  return { ...progress, won: { ...progress.won, [state.scenarioId]: best } };
}

function parse(text: string | null): CampaignProgress {
  if (text === null) return emptyProgress();
  try {
    const p = JSON.parse(text);
    if (p && p.version === 1 && p.won && typeof p.won === 'object' && Array.isArray(p.introduced)) return p as CampaignProgress;
  } catch { /* fall through */ }
  return emptyProgress();
}

export function createCampaign(kv: KV) {
  const load = async (): Promise<CampaignProgress> => parse(await kv.get(CAMPAIGN_KEY));
  const write = async (p: CampaignProgress): Promise<CampaignProgress> => { await kv.set(CAMPAIGN_KEY, JSON.stringify(p)); return p; };
  return {
    load,
    /** Records a finished run. Does nothing for a loss. Callers skip this in debug mode. */
    recordWin: async (state: GameState): Promise<CampaignProgress> => write(withWin(await load(), state)),
    /** Remembers that the player has been introduced to a system. */
    markIntroduced: async (system: string): Promise<CampaignProgress> => {
      const p = await load();
      return p.introduced.includes(system) ? p : write({ ...p, introduced: [...p.introduced, system] });
    },
  };
}

export type Campaign = ReturnType<typeof createCampaign>;
