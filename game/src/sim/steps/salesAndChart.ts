// Step 5: the magazines, then sales, then the chart (SPEC-gameplay.md 4.6, g09).
//
// 1. Reviews due this week come out first, so their stars move hype before the sales are worked out.
// 2. Each single on sale sells its units; the revenue goes through payRoyalty (the band's cut, with the
//    advance paid back first) into the cash, and a sale event records it.
// 3. This week's Top 40 is ranked against last week's. Each single of the band gets its position and peak,
//    and a chartMove event when it moved in, up, down or out.
//    g42: each single on sale records its week's copies in salesByWeek; a single on a life curve that has
//    tailed off (or reached the safety cap) gets this week as its lastWeek and a releaseEnded event.
//    g58: on a level with a back catalogue, the lift moves with this week's tour shows and the old hits pay.
// 4. g35: on a level with a rival band, the two acts' best singles are compared and the head-to-head updated.
// The week's cash is already logged by endWeek for the summary.

import type { WeekStep } from '../advanceWeek';
import type { GigReviewEvent, WeekEvent } from '../events';
import type { GameState, Release } from '../../state/types';
import { CHART_RULES, buildChart, playerUnits, positionIn, rivalsOnlyChart, tailedOff, type ChartRules } from '../chart';
import { MAGAZINE_RULES, publishReviews, type MagazineRules } from '../magazines';
import { payRoyalty } from '../labels';
import { releasePhase, weekOnSale } from '../release';
import { onlineSales, recordSale } from '../merch';
import { rivalBattle } from '../rival';
import { holdHype } from '../image';
import { videoWeek } from '../videos';
import { catalogueOf, nextCatalogue, royaltiesTotal } from '../catalogue';

const round2 = (x: number): number => Math.round(x * 100) / 100;

export function makeSalesAndChart(rules: ChartRules = CHART_RULES, mags: MagazineRules = MAGAZINE_RULES): WeekStep {
  return (start, ctx) => {
    const events: WeekEvent[] = [];

    const reviewed = publishReviews(start, mags);
    let state: GameState = reviewed.state;
    events.push(...reviewed.events);

    // g67: HmmTv's chart comes before the sales, so a video on air sells the single from its first night
    if (ctx.rules?.videos) {
      const shown = videoWeek(state, ctx.rules.videos);
      state = shown.state;
      events.push(...shown.events);
    }

    // singles on sale sell, and the band is paid; the chart needs each one's units, so they are kept
    const units = new Map<string, number>();
    for (const r of state.releases) {
      const copies = playerUnits(state, r, rules);
      units.set(r.id, copies);
      if (copies <= 0) continue;
      const revenue = round2(copies * rules.pricePerUnit);
      const paid = payRoyalty(state, { releaseId: r.id, revenue });
      state = paid.state;
      events.push({ type: 'sale', releaseId: r.id, title: r.title, copies, revenue, share: paid.share, recouped: paid.recouped, paid: paid.paid });
    }

    // g29: the online shop sells a little merch from hype alone (only when stock has been ordered)
    const shop = onlineSales(state);
    if (shop.units > 0) {
      state = recordSale({ ...state, cash: state.cash + shop.revenue }, shop);
      events.push({ type: 'merchSale', rangeId: state.merch?.rangeId ?? '', units: shop.units, revenue: shop.revenue, left: state.merch?.stock ?? 0 });
    }

    // g58: the old hits: this week's tour shows move the lift, then every song pays at it
    const old = ctx.rules?.catalogue;
    if (old) {
      const shows = ctx.events.filter((e): e is GigReviewEvent => e.type === 'gigReview')
        .flatMap((e) => (e.tourPlace === undefined ? [] : [{ place: e.tourPlace, score: e.review.finalReviewOutOf10 }]));
      const catalogue = nextCatalogue(catalogueOf(state), shows, state.week, old.lift);
      const total = royaltiesTotal(old, catalogue.lift);
      state = { ...state, cash: state.cash + total, catalogue };
      events.push({ type: 'royalties', total, lift: catalogue.lift });
    }

    // last week's chart: the one the state holds, or on the very first week a rivals-only one
    const last = state.chart.thisWeek.length > 0 ? state.chart.thisWeek : rivalsOnlyChart(state, rules);
    const thisWeek = buildChart(state, last, rules);

    const releases = state.releases.map((r): Release => {
      const copies = units.get(r.id) ?? 0;
      const pos = positionIn(thisWeek, r.id);
      const peak = pos !== null && (r.peakChartPos === null || pos < r.peakChartPos) ? pos : r.peakChartPos;
      const phase = releasePhase(r, state.week);
      if (phase === 'scheduled') return r;
      const next: Release = { ...r, weeklySales: copies, totalSales: r.totalSales + copies, currentChartPos: pos, peakChartPos: peak };
      if (phase !== 'live') return next;
      next.salesByWeek = [...(r.salesByWeek ?? []), copies];
      if (r.curve && r.lastWeek === undefined && tailedOff(rules, r.curve, weekOnSale(r, state.week) - 1, copies)) {
        next.lastWeek = state.week;
        events.push({ type: 'releaseEnded', releaseId: r.id, title: r.title });
      }
      return next;
    });
    for (const r of state.releases) {
      const from = r.currentChartPos;
      const to = positionIn(thisWeek, r.id);
      if (from !== to) events.push({ type: 'chartMove', releaseId: r.id, title: r.title, from, to });
    }

    const charted: GameState = { ...state, releases, chart: { thisWeek, lastWeek: last } };
    const battle = rivalBattle(charted, thisWeek);
    // g66: the reviews and the rival come after the look's hold in step 4, so hype is held again here
    const image = ctx.rules?.image;
    if (!image) return { state: battle.state, events: [...events, ...battle.events] };
    const held = holdHype(battle.state, image);
    return { state: held.state, events: [...events, ...battle.events, ...held.events] };
  };
}

const normalSalesAndChart = makeSalesAndChart();

/** g13a: units per hype point come from the level's chart rules when the week context carries them. */
export const salesAndChart: WeekStep = (state, ctx) =>
  (ctx.rules?.chart ? makeSalesAndChart(ctx.rules.chart) : normalSalesAndChart)(state, ctx);
