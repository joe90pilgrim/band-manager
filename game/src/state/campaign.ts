// campaign.ts -- campaign progress: which levels are won (with the best result), and which systems the player
// has already been introduced to (g25 reads that). It lives under its own storage key, in the same backend the
// saves use, and never inside a save slot.

import type { KV } from './save';
import type { Difficulty, GameState } from './types';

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
  /** g44: the best score for each level and difficulty (wins and losses both count). Missing in older progress. */
  bests?: Record<string, Partial<Record<Difficulty, number>>>;
  /** g45: the player has started a game at least once (so the title says Levels, not New game). Missing in older progress. */
  started?: boolean;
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

/** The best score stored for a level on a difficulty, or null. */
export const bestScore = (progress: CampaignProgress, levelId: string, difficulty: Difficulty): number | null =>
  progress.bests?.[levelId]?.[difficulty] ?? null;

/** True when this finished run beats the stored best for its level and difficulty (or is the first). */
export function isNewBest(progress: CampaignProgress, state: GameState): boolean {
  const score = state.score?.total;
  if (score === undefined) return false;
  const old = bestScore(progress, state.scenarioId, state.difficulty ?? 'normal');
  return old === null || score > old;
}

/** The progress with this run's score filed, if it is a best for its level and difficulty. Pure. */
export function withScore(progress: CampaignProgress, state: GameState): CampaignProgress {
  if (!isNewBest(progress, state)) return progress;
  const level = state.scenarioId;
  const bests = progress.bests ?? {};
  return { ...progress, bests: { ...bests, [level]: { ...bests[level], [state.difficulty ?? 'normal']: state.score!.total } } };
}

/** g45: has the player ever started a game? Older progress with any win or score counts too. */
export const hasStarted = (p: CampaignProgress): boolean =>
  p.started === true || Object.keys(p.won).length > 0 || Object.keys(p.bests ?? {}).length > 0;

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
    /** g44: records a finished run, win or loss: the win (if any) and the score. Says whether the score is a new best. Callers skip this in debug mode. */
    recordRun: async (state: GameState): Promise<{ progress: CampaignProgress; newBest: boolean }> => {
      const old = await load();
      const newBest = isNewBest(old, state);
      return { progress: await write(withScore(withWin(old, state), state)), newBest };
    },
    /** g45: remembers that the player has started a game. */
    markStarted: async (): Promise<CampaignProgress> => {
      const p = await load();
      return p.started ? p : write({ ...p, started: true });
    },
    /** Remembers that the player has been introduced to a system. */
    markIntroduced: async (system: string): Promise<CampaignProgress> => {
      const p = await load();
      return p.introduced.includes(system) ? p : write({ ...p, introduced: [...p.introduced, system] });
    },
  };
}

export type Campaign = ReturnType<typeof createCampaign>;
