// merch.ts -- the merch table (g29): ordering stock, and selling it at gigs and online.
//
// The player orders one range (cheap tat, T-shirts or a box set) in a fixed size and pays for all of it up front.
// It uses one Live action. A new order replaces what is left: the old stock is written off, with no refund.
// On a level that has merch unlocked (gigRules.merch.stock), a gig sells out of the stock instead of the flat
// merchPerHead, so no stock means no merch money. A little also sells each week from hype alone (the online shop).
// Both depend on hype, so stock bought late in a fading level sits in the garage.
//
// Pure functions only. No randomness: sales follow from attendance, the night's score and hype. Numbers come from
// tuning.json "merch"; words from en.json "merch".

import tuningJson from '../content/tuning.json';
import type { GameState, MerchStock } from '../state/types';
import { scenarioById } from '../content/scenarios';

// ---- Rules (tuning.json) ----

export interface MerchRange {
  id: string;
  /** what one unit costs the band to order */
  cost: number;
  /** what one unit sells for */
  price: number;
  /** units sold per head at a gig, at full hype and a perfect night */
  gigRate: number;
  /** units sold online in a week, at full hype */
  onlineRate: number;
}

export interface MerchRules {
  /** the order sizes, in units */
  sizes: number[];
  ranges: MerchRange[];
  /** a night's score of 0 still sells this share of a perfect night */
  scoreFloor: number;
  /** Live actions an order uses */
  actionCost: number;
}

export const MERCH_RULES: MerchRules = (tuningJson as unknown as { merch: MerchRules }).merch;

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

export const rangeById = (id: string, rules: MerchRules = MERCH_RULES): MerchRange | undefined => rules.ranges.find((r) => r.id === id);

/** Stock on the shelf: zero when nothing has been ordered. */
export const stockLeft = (s: Pick<GameState, 'merch'>): number => s.merch?.stock ?? 0;

/** Is merch switched on for this level? */
export const merchUnlocked = (s: Pick<GameState, 'scenarioId'>): boolean =>
  scenarioById(s.scenarioId)?.unlockedSystems.includes('merch') ?? false;

// ---- Ordering ----

export type MerchRefusal = 'gameOver' | 'locked' | 'noRange' | 'badSize' | 'noActions' | 'noCash';
export interface MerchResult { state: GameState; error: MerchRefusal | null }

export const orderCost = (range: MerchRange, size: number): number => range.cost * size;

export function orderRefusal(s: GameState, a: { rangeId: string; size: number }, rules: MerchRules = MERCH_RULES): MerchRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!merchUnlocked(s)) return 'locked';
  const range = rangeById(a.rangeId, rules);
  if (!range) return 'noRange';
  if (!rules.sizes.includes(a.size)) return 'badSize';
  if (s.actionsLeft.gigs < rules.actionCost) return 'noActions';
  if (s.cash < orderCost(range, a.size)) return 'noCash';
  return null;
}

/** Orders stock: pays for all of it now, uses a Live action, and writes off whatever was left. */
export function orderMerch(s: GameState, a: { rangeId: string; size: number }, rules: MerchRules = MERCH_RULES): MerchResult {
  const error = orderRefusal(s, a, rules);
  if (error) return { state: s, error };
  const range = rangeById(a.rangeId, rules)!;
  const merch: MerchStock = {
    rangeId: range.id, ordered: a.size, stock: a.size, sold: 0, earned: 0, orderedWeek: s.week,
  };
  return {
    state: {
      ...s, cash: s.cash - orderCost(range, a.size), merch,
      actionsLeft: { ...s.actionsLeft, gigs: s.actionsLeft.gigs - rules.actionCost },
    },
    error: null,
  };
}

// ---- Selling ----

/** What a night sells out of the stock: from the crowd, the night's score and hype, never more than is left. */
export function gigSales(s: GameState, attendance: number, score: number, rules: MerchRules = MERCH_RULES): { units: number; revenue: number } {
  const range = s.merch ? rangeById(s.merch.rangeId, rules) : undefined;
  if (!s.merch || !range || s.merch.stock <= 0) return { units: 0, revenue: 0 };
  const night = rules.scoreFloor + (1 - rules.scoreFloor) * (clamp(score, 0, 10) / 10);
  const units = clamp(Math.round(attendance * range.gigRate * night * (s.band.hype / 100)), 0, s.merch.stock);
  return { units, revenue: units * range.price };
}

/** What the online shop sells in a week: it falls off faster than hype does (hype squared). */
export function onlineSales(s: GameState, rules: MerchRules = MERCH_RULES): { units: number; revenue: number } {
  const range = s.merch ? rangeById(s.merch.rangeId, rules) : undefined;
  if (!s.merch || !range || s.merch.stock <= 0) return { units: 0, revenue: 0 };
  const h = s.band.hype / 100;
  const units = clamp(Math.round(range.onlineRate * h * h), 0, s.merch.stock);
  return { units, revenue: units * range.price };
}

/** Takes sold units off the shelf and adds them to the running totals. */
export function recordSale(s: GameState, sale: { units: number; revenue: number }): GameState {
  if (!s.merch || sale.units === 0) return s;
  return {
    ...s,
    merch: {
      ...s.merch, stock: s.merch.stock - sale.units, sold: s.merch.sold + sale.units, earned: s.merch.earned + sale.revenue,
    },
  };
}

/** A rough "about N a week" for the stock card: the online shop plus two ordinary gigs' worth, at today's hype. */
export function weeklyGuess(s: GameState, rules: MerchRules = MERCH_RULES): number {
  const range = s.merch ? rangeById(s.merch.rangeId, rules) : undefined;
  if (!s.merch || !range) return 0;
  const h = s.band.hype / 100;
  return Math.round(range.onlineRate * h * h + 2 * 300 * range.gigRate * 0.65 * h);
}
