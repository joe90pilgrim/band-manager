// WeekSummary.tsx -- the week in review as a stack of zine cards, one per group of events.
// Tap or swipe to move on. With reduced motion the stack becomes one plain list. It only shows the
// events the resolver wrote down (sim/events.ts); it works nothing out.

import { useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import en from '../content/en.json';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import { GigReport } from '../components/GigReport';
import { ActionBar } from '../components/ActionBar';
import { decisionText } from '../components/DecisionCard';
import { fmt, money } from '../components/MemberCard';
import { levelGossipText, objectiveFraction, objectiveLabel, textAt } from '../components/objectives';
import { venueById } from '../sim/gigs';
import { rulesForState } from '../sim/difficulty';
import type { WeekEvent, WeekSummary as Summary } from '../sim/events';
import type { GameState } from '../state/types';
import { FeudBlocks } from './Band';

const t = en.frame.summary;
const t2 = en.decisions;

interface Card { id: string; title: string; body: ComponentChildren }

const labelName = (id: string): string => en.labels.find((l) => l.id === id)?.name ?? id;
const magazineName = (id: string): string => en.magazines.find((m) => m.id === id)?.name ?? id;
const lineText = (id: string): string => en.songReviews.find((l) => l.id === id)?.text ?? '';
const signed = (n: number): string => (n > 0 ? `+${money(n)}` : n < 0 ? `-${money(-n)}` : money(0));

function chartLine(e: Extract<WeekEvent, { type: 'chartMove' }>): string {
  // g42: "up 4 to #6", "down 2 to #11"
  const v = { title: e.title, from: e.from ?? 0, to: e.to ?? 0, n: Math.abs((e.from ?? 0) - (e.to ?? 0)) };
  if (e.to === null) return fmt(t.chartOut, v);
  if (e.from === null) return fmt(t.chartNew, v);
  if (e.to < e.from) return fmt(t.chartUp, v);
  if (e.to > e.from) return fmt(t.chartDown, v);
  return fmt(t.chartSame, v);
}

/** Splits the week's events into the cards, leaving out any card with nothing in it. */
export function buildCards(sum: Summary, before: GameState, after: GameState): Card[] {
  const ev = sum.events;
  const of = <T extends WeekEvent['type']>(type: T) => ev.filter((e): e is Extract<WeekEvent, { type: T }> => e.type === type);
  const nameOf = (id: string): string => before.band.members.find((m) => m.id === id)?.name ?? after.band.members.find((m) => m.id === id)?.name ?? '';
  const cards: Card[] = [];

  const gigs = of('gigReview');
  if (gigs.length > 0) {
    cards.push({
      id: 'gigs', title: t.gigs,
      body: gigs.map((g) => (
        <GigReport key={g.bookingId} result={g.review} venueName={venueById(rulesForState(before).gigs, g.venueId)?.name ?? g.venueId} week={sum.week} members={before.band.members} />
      )),
    });
  }

  const chartLines: string[] = [];
  for (const e of of('releaseLive')) chartLines.push(fmt(t.live, { title: e.title }));
  for (const e of of('chartMove')) chartLines.push(chartLine(e));
  for (const e of of('sale')) chartLines.push(fmt(t.salesLine, { title: e.title, copies: e.copies.toLocaleString('en-GB') }));
  for (const e of of('magazineReview')) chartLines.push(fmt(t.reviewLine, { magazine: magazineName(e.magazineId), title: e.title, stars: e.stars, text: lineText(e.lineId) }));
  for (const e of of('releaseEnded')) chartLines.push(fmt(t.ended, { title: e.title }));
  // g29: the online shop's merch sales
  const shop = of('merchSale');
  const itemOf = (id: string): string => (en.merch.ranges as Record<string, { item: string }>)[id]?.item ?? id;
  for (const e of shop) {
    chartLines.push(fmt(e.left === 0 ? en.merch.summary.onlineOut : en.merch.summary.online, { units: e.units.toLocaleString('en-GB'), item: itemOf(e.rangeId), money: money(e.revenue), left: e.left.toLocaleString('en-GB') }));
  }
  if (chartLines.length > 0) cards.push({ id: 'chart', title: t.chart, body: <ul class="line-list">{chartLines.map((l, i) => <li key={i}>{l}</li>)}</ul> });

  const postLines: string[] = [];
  for (const e of of('songWritten')) postLines.push(fmt(t.songWritten, { title: e.title }));
  for (const e of of('recordingMade')) postLines.push(fmt(e.auto ? t.recordedAuto : t.recorded, { title: e.title }));
  for (const e of of('labelOffer')) postLines.push(fmt(t.labelOffer, { label: labelName(e.labelId), title: e.title, advance: money(e.advanceCash) }));
  for (const e of of('labelReject')) postLines.push(fmt(t.labelReject, { label: labelName(e.labelId), title: e.title }));
  for (const e of of('dealEnded')) postLines.push(fmt(t.dealEnded, { label: labelName(e.labelId) }));
  if (postLines.length > 0) cards.push({ id: 'studio', title: t.studio, body: <ul class="line-list">{postLines.map((l, i) => <li key={i}>{l}</li>)}</ul> });

  const wage = of('wage')[0];
  const gigNet = gigs.reduce((n, g) => n + g.review.netProfit, 0);
  const paid = of('sale').reduce((n, e) => n + (e.paid ?? 0), 0);
  const rows: [string, string][] = [[t.cashBefore, money(sum.cashBefore)]];
  if (wage) {
    rows.push([t.wages, signed(-wage.wages)]);
    rows.push([t.overheads, signed(-(wage.overheads + wage.loanInterest))]);
  }
  if (gigs.length > 0) rows.push([t.gigNet, signed(gigNet)]);
  if (paid !== 0) rows.push([t.sales, signed(paid)]);
  const shopMoney = shop.reduce((n, e) => n + e.revenue, 0);
  if (shopMoney !== 0) rows.push([en.merch.summary.shopRow, signed(shopMoney)]);
  rows.push([t.cashAfter, money(sum.cashAfter)]);
  cards.push({
    id: 'money', title: t.money,
    body: (
      <dl class="money-rows" data-negative={sum.cashAfter < 0}>
        {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        <div class="total"><dt>{t.change}</dt><dd>{signed(sum.cashAfter - sum.cashBefore)}</dd></div>
      </dl>
    ),
  });

  const moodLines: string[] = [];
  // One net buzz line for the week, with what moved it. A gig's own +N stays on its report.
  const hype = of('hypeChange').filter((e) => e.from !== e.to);
  if (hype.length > 0) {
    const net = hype[hype.length - 1].to - hype[0].from;
    const sums = new Map<string, number>();
    for (const e of hype) sums.set(e.reason, (sums.get(e.reason) ?? 0) + (e.to - e.from));
    const parts = [...sums].filter(([, d]) => d !== 0)
      .map(([reason, d]) => `${(t.hypeReason as Record<string, string>)[reason] ?? reason} ${d > 0 ? '+' : '-'}${Math.abs(d)}`).join(', ');
    const line = net > 0 ? t.hypeUp : net < 0 ? t.hypeDown : t.hypeHeld;
    moodLines.push(fmt(line, { n: Math.abs(net), to: hype[hype.length - 1].to, parts }));
  }
  // g15: how the band's own promo went (a video or a radio session), as a short result line
  const outcomes = en.promo.outcomes as Record<string, string[]>;
  for (const e of of('selfPromo')) {
    const lines = outcomes[e.kind === 'youtube' && e.viral ? 'youtubeViral' : e.kind] ?? [];
    moodLines.push(fmt(lines[e.lineIndex] ?? '', { title: e.title }));
  }
  // g28: how each interview went, in the outlet's name
  const press = en.press;
  for (const e of of('interview')) {
    const text = fmt(press.outcomes[e.outcome][e.lineIndex] ?? '', { name: nameOf(e.memberId) });
    moodLines.push(fmt(press.lineNoHype, { outlet: press.outlets[e.outletId as keyof typeof press.outlets]?.name ?? e.outletId, text }));
  }
  // g22: decisions carried out this week: the player's answer, or the default when nobody answered
  for (const e of of('decisionResolved')) {
    const d = { kind: e.kind, vars: e.vars };
    moodLines.push(fmt(e.defaulted ? t2.ignoredLine : t2.resolvedLine, { headline: decisionText(d, 'headline'), choice: decisionText(d, `choices.${e.choice}.title`) }));
  }
  for (const e of of('labelPromo')) {
    moodLines.push(e.refused
      ? fmt(t.promoRefusedLine, { label: labelName(e.labelId) })
      : fmt(t.promoLine, { label: labelName(e.labelId), stunt: (en.labelPromo as Record<string, string[]>)[e.labelId]?.[e.stuntIndex] ?? '' }));
  }
  for (const e of of('moodChange')) {
    if (e.from !== e.to) moodLines.push(fmt(t.moodLine, { name: nameOf(e.memberId), from: e.from, to: e.to, reason: textAt(e.reasonKey) }));
  }
  for (const e of of('memberQuit')) moodLines.push(fmt(t.quitLine, { name: e.name, reason: textAt(e.reasonKey) }));
  for (const e of of('gossip')) {
    const id = e.textKey.replace(/^gossip\./, '');
    const text = en.gossip.find((g) => g.id === id)?.text ?? levelGossipText(id) ?? textAt(e.textKey);
    moodLines.push(fmt(text, { name: e.memberId ? nameOf(e.memberId) : '' }));
  }
  if (moodLines.length > 0) cards.push({ id: 'mood', title: t.mood, body: <ul class="line-list">{moodLines.map((l, i) => <li key={i}>{l}</li>)}</ul> });

  // g34: the sibling feud: crossing into a new state, storming off, coming back, leaving for good
  const feud = of('feud');
  if (feud.length > 0) {
    const fs = en.feud.summary;
    const stateName = (id: string): string => (en.feud.states as Record<string, string>)[id] ?? id;
    const order = ['gettingOn', 'bickering', 'rows', 'edge'];
    const pair = after.feud?.members ?? before.feud?.members ?? [];
    const names = { a: nameOf(pair[0] ?? ''), b: nameOf(pair[1] ?? '') };
    cards.push({
      id: 'feud', title: fs.tag,
      body: feud.map((e, i) => {
        if (e.kind === 'cross') {
          const worse = order.indexOf(e.toState) > order.indexOf(e.fromState);
          const story = (worse ? fs.storyWorse : fs.storyBetter) as Record<string, string>;
          return (
            <div class="feud-summary" key={i}>
              <div class="feud-summary-head">
                <span class="feud-tag">{fs.tag}</span>
                <p class="feud-cross">{fmt(fs.cross, { from: stateName(e.fromState), to: stateName(e.toState) })}</p>
                <span class="feud-tape">{worse ? fs.worse : fs.better}</span>
              </div>
              {story[e.toState] && <p class="rm-read">{fmt(story[e.toState], names)}</p>}
              <FeudBlocks state={order.indexOf(e.toState)} fresh={worse} label={en.feud.meterLabel} />
            </div>
          );
        }
        const line = e.kind === 'stormOff' ? fmt(fs.stormOff, { name: e.name ?? '', week: (e.untilWeek ?? sum.week) + 1 })
          : e.kind === 'back' ? fmt(fs.back, { name: e.name ?? '' })
          : fmt(fs.left, { name: e.name ?? '', band: textAt(e.bandKey ?? '') });
        return <p class="feud-summary" key={i}>{line}</p>;
      }),
    });
  }

  // g35: the chart battle with the rival band
  const battles = of('rival');
  if (battles.length > 0) {
    const rs = en.rival.summary;
    cards.push({
      id: 'rival', title: en.rival.tag,
      body: battles.map((e, i) => (
        <p class="rival-summary" key={i}>
          {fmt(e.won ? rs.won : rs.lost, { name: e.name, mine: e.mine, theirs: e.theirs, wins: e.wins, losses: e.losses })}
          {e.clash ? ` ${rs.clash}` : ''}
        </p>
      )),
    });
  }

  const objs = of('objective');
  if (objs.length > 0) {
    cards.push({
      id: 'objectives', title: t.objectives,
      body: (
        <ul class="objective-list">
          {objs.map((o) => {
            const scenario = scenarioById(after.scenarioId) ?? FIRST_SCENARIO;
            const def = [...scenario.objectives, ...scenario.secondaryObjectives].find((d) => d.id === o.objectiveId);
            const frac = def ? objectiveFraction(after, def) : 0;
            return (
              <li class="objective" key={o.objectiveId}>
                <h3>{def ? objectiveLabel(def) : o.objectiveId}</h3>
                <div class="bar" role="progressbar" aria-label={def ? objectiveLabel(def) : o.objectiveId}
                  aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)}><span style={{ width: `${Math.round(frac * 100)}%` }} /></div>
                <span class="chip">{o.done ? t.objectiveDone : t.objectiveGoing}</span>
              </li>
            );
          })}
        </ul>
      ),
    });
  }
  return cards;
}

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function WeekSummary(props: { summary: Summary; before: GameState; after: GameState; onDone: () => void }) {
  const { summary, before, after, onDone } = props;
  const cards = buildCards(summary, before, after);
  const [i, setI] = useState(0);
  const reduced = useRef(prefersReducedMotion()).current;
  const startX = useRef<number | null>(null);
  const ended = summary.outcome !== null;
  const doneLabel = ended ? t.finish : fmt(t.done, { week: after.week });

  const heading = <h1 class="stamp">{fmt(t.title, { week: summary.week })}</h1>;

  if (reduced) {
    return (
      <section class="frame-screen summary list" aria-label={fmt(t.title, { week: summary.week })}>
        {heading}
        {cards.map((c) => (
          <article class="zine-card" key={c.id} data-card={c.id}>
            <h2>{c.title}</h2>
            {c.body}
          </article>
        ))}
        <ActionBar><button type="button" class="btn primary rm-actionbar__full" onClick={onDone}>{doneLabel}</button></ActionBar>
      </section>
    );
  }

  const card = cards[i];
  const last = i === cards.length - 1;
  const go = (d: number) => setI((n) => Math.min(cards.length - 1, Math.max(0, n + d)));
  return (
    <section class="frame-screen summary stack" aria-label={fmt(t.title, { week: summary.week })}>
      {heading}
      <p class="card-count" aria-live="polite">{fmt(t.card, { n: i + 1, total: cards.length })}</p>
      <article
        class="zine-card" key={card.id} data-card={card.id}
        style={{ '--tilt': `${i % 2 === 0 ? -1 : 1}deg` }}
        onClick={() => { if (!last) go(1); }}
        onPointerDown={(e) => { startX.current = e.clientX; }}
        onPointerUp={(e) => {
          if (startX.current === null) return;
          const dx = e.clientX - startX.current;
          startX.current = null;
          if (dx < -40) go(1); else if (dx > 40) go(-1);
        }}
      >
        <h2>{card.title}</h2>
        {card.body}
      </article>
      <p class="why">{t.swipeHint}</p>
      <ActionBar>
        <button type="button" class="btn rm-actionbar__back" disabled={i === 0} onClick={() => go(-1)}>{t.prev}</button>
        {last
          ? <button type="button" class="btn primary rm-actionbar__main" onClick={onDone}>{doneLabel}</button>
          : <button type="button" class="btn primary rm-actionbar__main" onClick={() => go(1)}>{t.next}</button>}
      </ActionBar>
    </section>
  );
}
