// WeekSummary.tsx -- the week in review as a stack of zine cards, one per group of events.
// Tap or swipe to move on. With reduced motion the stack becomes one plain list. It only shows the
// events the resolver wrote down (sim/events.ts); it works nothing out. g48: when the week decided the level, the win
// or loss moment comes first, then the cards, then the score screen.

import { useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import en from '../content/en.json';
import { scenarioById, scenarioTextById, FIRST_SCENARIO } from '../content/scenarios';
import { GigReport } from '../components/GigReport';
import { ActionBar } from '../components/ActionBar';
import { decisionText } from '../components/DecisionCard';
import { fmt, money } from '../components/MemberCard';
import { bestChartPosition, levelGossipText, objectiveFraction, objectiveLabel, textAt, videoWords, withHmmTv } from '../components/objectives';
import { ChartMove } from '../components/SalesGraph';
import { releasePhase } from '../sim/release';
import hmmtvLogo from '../assets/hmmtv-logo.svg';
import hmmtvOnInk from '../assets/hmmtv-logo-on-ink.svg';
import shoulderPadsArt from '../assets/looks/look-shoulder-pads.svg';
import frillsArt from '../assets/looks/look-frills-and-eyeliner.svg';
import { difficultyOf } from '../sim/difficulty';
import { canKeepPlaying } from '../state/store';
import { venueById } from '../sim/gigs';
import { rulesForState } from '../sim/difficulty';
import type { WeekEvent, WeekSummary as Summary } from '../sim/events';
import type { GameState } from '../state/types';
import { FeudBlocks, HeldBackLine, noBandYet } from './Band';
import { advertWords, numberWord, placeWords } from '../components/ApplicantCard';
import { ignoreCost, isTroubleScandal } from '../sim/trouble';
import { rustStage } from '../sim/band';
import { legDefById, legsDone, tourOver, tourTotal } from '../sim/tour';
import { tourGoal } from '../sim/steps/checkObjectives';
import type { ObjectiveDef } from '../sim/advanceWeek';
import { backWords, legTitle, memberWords, signedMoney, tourText } from '../components/Tour';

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

  // g64: a week with nobody in the band says so first
  const nobody = noBandYet(after);

  // g65 (design/g63 screen 09): did anybody answer the adverts? It comes first: it's what the player is waiting to hear.
  const replies = of('advertReply');
  if (replies.length > 0) {
    const r = en.adverts.review;
    const wrote = replies.reduce((n, e) => n + e.replies, 0);   // g70: an advert can bring several
    const lines = advertWords(after).nobodyWrote;
    cards.push({
      id: 'adverts', title: r.title,
      body: (
        <div class="advert-review">
          <h3 class="decision-headline">{wrote ? r.post : r.nobody}</h3>
          <p class="rm-read">{wrote > 1 ? fmt(r.postLineMany, { n: numberWord(wrote) }) : wrote === 1 ? r.postLine : lines[sum.week % Math.max(1, lines.length)]}</p>
          <div>
            {replies.map((e) => (
              <div class="advert-row" key={e.role}>
                <p>
                  {(en.trouble.who as Record<string, string>)[e.role]}
                  <span>{placeWords(after, e.placeId).short}{wrote ? `. ${e.replies > 1 ? fmt(r.wroteMany, { n: numberWord(e.replies) }) : e.replies === 1 ? r.wrote : r.quiet}.` : ''}</span>
                </p>
                <b>{e.weeksLeft === 0 ? r.over : e.weeksLeft === 1 ? r.week : fmt(r.weeks, { n: e.weeksLeft })}</b>
              </div>
            ))}
          </div>
          {replies.some((e) => e.weeksLeft === 0) && <p class="note-line">{r.again}</p>}
        </div>
      ),
    });
  }
  if (nobody) cards.push({ id: 'noBand', title: en.noBand.review.title, body: <p class="rm-read">{en.noBand.review.line}</p> });

  // g53: on a level with trouble the review opens with the paper: this week's scandals, or a clean week
  const trouble = rulesForState(after).trouble;
  if (trouble && after.trouble && sum.week >= trouble.fromWeek) {
    const tr = en.trouble.review;
    const fresh = (after.decisions ?? []).filter((d) => isTroubleScandal(d) && d.week === sum.week + 1);
    const mast = (page: string) => <div class="clip-mast"><span class="rm-label clip-paper">{en.trouble.front.paper}</span><span class="rm-label">{page}</span></div>;
    if (fresh.length > 0) {
      cards.push({
        id: 'paper', title: tr.title,
        body: (
          <div class="paper-card">
            {fresh.map((d, i) => (
              <div class="clip" key={d.id}>
                {mast(i === 0 ? tr.pageOne : fmt(tr.pageMore, { n: i + 1 }))}
                <h3 class="clip-head">{decisionText(d, 'headline')}</h3>
                <p class="clip-line">{decisionText(d, 'story')}</p>
              </div>
            ))}
            <div class="paper-cost"><span>{fresh.length === 1 ? tr.ignoreOne : tr.ignoreMany}</span><b>{fmt(tr.lossHype, { hype: `\u2212${-ignoreCost(fresh)}` })}</b></div>
            <p class="paper-when">{fmt(fresh.length === 1 ? tr.answerOne : tr.answerMany, { week: sum.week + 1 })}</p>
          </div>
        ),
      });
    } else {
      const pages = ((scenarioTextById(after.scenarioId) as { trouble?: { cleanPages?: { headline: string; line: string }[] } } | undefined)?.trouble?.cleanPages) ?? [];
      const page = pages.length > 0 ? pages[sum.week % pages.length] : null;
      const clean = after.trouble.cleanWeeks;
      cards.push({
        id: 'paper', title: tr.title,
        body: (
          <div class="paper-card">
            {page && <div class="clip">{mast(tr.pageOne)}<h3 class="clip-head">{page.headline}</h3><p class="clip-line">{page.line}</p></div>}
            <h3 class="clip-head">{tr.clean}</h3>
            <p class="rm-read">{textAt('trouble.suspicious')}</p>
            <dl class="rm-boxes rm-boxes--two">
              <div class="rm-box"><dt class="rm-label">{tr.cleanWeeks}</dt><dd>{fmt(tr.cleanOf, { n: clean, weeks: sum.week - trouble.fromWeek + 1 })}</dd></div>
              <div class="rm-box"><dt class="rm-label">{tr.worth}</dt><dd>{fmt(tr.worthPoints, { points: (clean * trouble.cleanWeekPoints).toLocaleString('en-GB') })}</dd></div>
            </dl>
          </div>
        ),
      });
    }
  }

  // g60 (design/g57 screen 23): a leg has ended: its money line by line, and who asked for theirs back
  const tour = rulesForState(after).tour;
  const legMoney = of('tourMoney')[0];
  if (legMoney && tour) {
    const r = en.tour.review;
    const a = legMoney.accounts;
    const def = legDefById(tour, legMoney.legId)!;
    const city = (stop: number): string => def.stops[stop]?.city ?? '';
    const list = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${en.tour.and} ${xs[xs.length - 1]}`);
    const row = (name: string, n: number, note?: string, loss = false) => (
      <div class="receipt-row"><p>{name}{note && <span class="tour-note">{note}</span>}</p><b class={loss ? 'loss' : undefined}>{signedMoney(n)}</b></div>
    );
    const goal = tourGoal((scenarioById(after.scenarioId)?.objectives ?? []) as ObjectiveDef[]);   // g72: not every tour has one
    const worst = [...legMoney.refunds].sort((x, y) => y.amount - x.amount)[0];
    const quotes = tourText(after)?.refundQuotes ?? [];
    cards.push({
      id: 'tour', title: r.tag,
      body: (
        <div class="tour-review">
          <article class="receipt">
            <div class="tour-row"><span class="rm-tag" aria-hidden="true">{r.tag}</span><p class="rm-label">{legTitle(tour, def.id)}</p></div>
            {row(r.tickets, a.tickets, a.shows === 1 ? r.showOne : fmt(r.shows, { n: a.shows }))}
            {row(r.merch, a.merch)}
            {a.refunds > 0 && row(r.refunds, -a.refunds, fmt(r.refundNote, { list: list(legMoney.refunds.map((x) => fmt(r.refundItem, { city: city(x.stop), score: x.score.toFixed(1) }))) }), true)}
            {row(r.travel, -a.travel, legMoney.paidWeek === undefined ? r.travelNote : fmt(r.travelNoteWeek, { week: legMoney.paidWeek }))}
            {a.crew > 0 && row(r.crewWages, -a.crew, fmt(legMoney.weeks === 1 ? r.crewWeek : r.crewWeeks, { n: legMoney.weeks, crew: after.crew?.length ?? 0 }))}
            {row(r.bandWages, -a.wages, legMoney.weeks === 1 ? r.weekOne : fmt(r.weeks, { n: legMoney.weeks }))}
            {a.pulled > 0 && row(legMoney.pulled.length === 1 ? r.pulledOne : r.pulled, -a.pulled, list(legMoney.pulled.map(city)))}
            <div class="receipt-total"><span>{r.thisLeg}</span><b class={a.total < 0 ? 'loss' : undefined}>{signedMoney(a.total)}</b></div>
            <div class="receipt-row receipt-after"><p>{r.soFar}<span class="tour-note">{goal ? fmt(r.must, { target: money(goal.target) }) : en.tour.stopAnywhere.noTarget}</span></p><b class={legMoney.tourTotal < 0 ? 'loss' : undefined}>{signedMoney(legMoney.tourTotal)}</b></div>
          </article>
          {worst && (
            <article class="rm-card refund-card">
              <div class="tour-row"><span class="refund-stamp">{r.refundStamp}</span><b class="refund-sum loss">{signedMoney(-a.refunds)}</b></div>
              {quotes.length > 0 && <p class="rm-read">{fmt(en.members.quoteFormat, { quote: quotes[(tour.legs.indexOf(def) + legMoney.refunds.length) % quotes.length] })}</p>}
              <p class="tour-note">{fmt(r.holder, { city: city(worst.stop), from: tour.refund.from, all: tour.refund.all })}</p>
            </article>
          )}
        </div>
      ),
    });
  }

  // g61: the last leg is done: a word from each of the crew about the last night
  const crewText = (scenarioTextById(after.scenarioId) as { crew?: Record<string, { name: string; lastNight: string }> } | undefined)?.crew;
  if (legMoney && tour && tourOver(after, tour) && after.crew?.length) {
    cards.push({
      id: 'crew', title: en.crew.lastNight.title,
      body: (
        <>
          <p class="rm-label">{en.crew.lastNight.heading}</p>
          {after.crew.map((job) => (
            <div class="back-row" key={job}>
              <p class="tour-small"><b>{crewText?.[job]?.name}</b></p>
              <p class="rm-read">{fmt(en.members.quoteFormat, { quote: crewText?.[job]?.lastNight ?? '' })}</p>
            </div>
          ))}
        </>
      ),
    });
  }

  // g60: somebody has put their back out on tour
  const backs = of('backOut');
  if (backs.length > 0) {
    const r = en.tour.review;
    cards.push({
      id: 'backs', title: r.backTitle,
      body: backs.map((e) => {
        const who = after.band.members.find((x) => x.id === e.memberId) ?? { id: e.memberId, name: nameOf(e.memberId) };
        const w = memberWords(after, who);
        const shows = e.misses === 1 ? en.tour.band.showOne : fmt(en.tour.band.shows, { n: e.misses });
        return (
          <div class="back-row" key={e.memberId}>
            <p class="rm-read">{backWords(after, e.memberId)?.review ?? fmt(en.tour.band.back, w)}</p>
            <p class="tour-note">{fmt(r.backLine, { subject: w.subject.charAt(0).toUpperCase() + w.subject.slice(1), shows, week: e.homeWeek })}</p>
          </div>
        );
      }),
    });
  }

  const gigs = of('gigReview');
  if (gigs.length > 0) {
    cards.push({
      id: 'gigs', title: t.gigs,
      body: gigs.map((g) => (
        <GigReport key={g.bookingId} result={g.review} venueName={venueById(rulesForState(before).gigs, g.venueId)?.name ?? g.venueId} week={sum.week} members={before.band.members} />
      )),
    });
  }

  // g59: what the lessons brought back, and what a show added on top
  const taught = of('lesson');
  const practised = of('showPractice');
  if (taught.length > 0 || practised.length > 0) {
    const lr = en.lessons.review;
    const words = scenarioTextById(after.scenarioId)?.lessons as {
      teachers: Record<string, { with: string }>;
      members: Record<string, Record<'veryRusty' | 'halfway' | 'best', string>>;
      closing: string[];
    } | undefined;
    const rules = rulesForState(after).band.band.rust;
    const back = rules ? after.band.members.filter((x) => rustStage(x, rules) !== 'veryRusty').length : 0;
    cards.push({
      id: 'lessons', title: lr.tag,
      body: (
        <div class="lesson-review">
          <p class="rm-label">{lr.heading}</p>
          <div>
            {taught.map((e) => (
              <div class="lesson-row" key={e.memberId}>
                <div class="lesson-row__top">
                  <p class="lesson-row__who"><strong>{nameOf(e.memberId)}</strong><span>{fmt(lr.with, { teacher: words?.teachers[e.teacherId]?.with ?? e.teacherId })}</span></p>
                  <b>{fmt(lr.change, { from: Math.round(e.from), to: Math.round(e.to) })}</b>
                </div>
                <p class="lesson-row__line">
                  {words?.members[e.memberId] ? fmt(en.members.quoteFormat, { quote: words.members[e.memberId][e.stage] }) : ''}{e.moodDrop ? ` ${lr.moodDropped}` : ''}
                </p>
              </div>
            ))}
            {practised.map((e) => {
              const gains = e.gains.map((g) => Math.round(g.to) - Math.round(g.from));
              const min = Math.min(...gains);
              const max = Math.max(...gains);
              return (
                <div class="lesson-row" key={e.bookingId}>
                  <div class="lesson-row__top">
                    <p class="lesson-row__who">
                      <strong>{fmt(lr.show, { venue: venueById(rulesForState(before).gigs, e.venueId)?.name ?? e.venueId })}</strong>
                      <span>{lr.onStage}</span>
                    </p>
                    <b>{max === 0 ? lr.eachSmall : min === max ? fmt(lr.each, { n: max }) : fmt(lr.eachRange, { min, max })}</b>
                  </div>
                </div>
              );
            })}
          </div>
          {words && <p class="rm-read">{words.closing[Math.min(back, words.closing.length - 1)]}</p>}
        </div>
      ),
    });
  }

  // g67 (design/g63 screen 22): a video's first night on HmmTv, and what it did for the single
  for (const e of of('videoNight')) {
    const r = en.videos.review;
    const words = videoWords(after);
    const rules = rulesForState(after).videos;
    const now = after.releases.find((x) => x.id === e.releaseId);
    const was = before.releases.find((x) => x.id === e.releaseId);
    const links = words?.ideas[e.idea]?.links ?? [];
    const night = e.place === null ? 'out' : e.place <= (rules?.bigNight ?? 0) ? 'big' : 'in';
    const phase = now ? releasePhase(now, sum.week) : 'ended';
    cards.push({
      id: `video-${e.releaseId}`, title: r.tag,
      body: (
        <div class="first-night">
          <img class="first-night__logo" src={hmmtvLogo} alt={en.videos.title} />
          <div class="first-night__top">
            <div><p class="rm-label">{r.yourVideo}</p><h3 class="decision-headline">{e.title}</h3></div>
            <span class={`rm-tape${e.place === null ? ' rm-tape--outline' : ''}`}>{e.place === null ? r.outside : fmt(r.newAt, { n: e.place })}</span>
          </div>
          <p class="rm-read">{fmt(words?.firstNight[night] ?? '', { link: links[sum.week % Math.max(1, links.length)] ?? '', presenter: words?.presenter ?? '' })}</p>
          <div>
            {phase === 'live' && now ? (
              <>
                <div class="receipt-row">
                  <p>{r.copies}<span class="note-line">{(now.salesByWeek?.length ?? 0) > 1 ? fmt(r.lastWeek, { n: (was?.weeklySales ?? 0).toLocaleString('en-GB') }) : r.firstWeek}</span></p>
                  <b>{now.weeklySales.toLocaleString('en-GB')}</b>
                </div>
                <div class="receipt-row"><p>{r.chart}</p>{now.currentChartPos === null ? <b>{r.notIn}</b> : <ChartMove from={was?.currentChartPos ?? null} to={now.currentChartPos} ended={false} />}</div>
              </>
            ) : <div class="receipt-row"><p>{r.notOut}</p><b>{phase === 'scheduled' && now ? fmt(r.outWeek, { week: now.releaseWeek }) : r.finished}</b></div>}
            <div class="receipt-row"><p>{r.hype}{of('hypeChange').some((x) => x.reason === 'image') && <span class="note-line">{r.held}</span>}</p><b>+{e.hype}</b></div>
          </div>
          {phase !== 'ended' && <p class="note-line">{r.note}</p>}
        </div>
      ),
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
  // g58: the old hits' royalties, all in one line
  const royalties = of('royalties')[0];
  if (royalties) chartLines.push(fmt(t.oldHitsLine, { money: money(royalties.total), lift: royalties.lift }));
  if (chartLines.length > 0) cards.push({ id: 'chart', title: t.chart, body: <ul class="line-list">{chartLines.map((l, i) => <li key={i}>{l}</li>)}</ul> });

  const postLines: string[] = [];
  for (const e of of('songWritten')) postLines.push(fmt(t.songWritten, { title: e.title }));
  for (const e of of('recordingMade')) postLines.push(fmt(e.auto ? t.recordedAuto : t.recorded, { title: e.title }));
  for (const e of of('videoDone')) {
    const words = videoWords(after);
    postLines.push(fmt(en.videos.review.done, { title: e.title, who: words?.budgets[e.budget]?.results[e.result] ?? '', what: words?.ideas[e.idea]?.results[e.result] ?? '' }));
  }
  for (const e of of('labelOffer')) postLines.push(fmt(t.labelOffer, { label: labelName(e.labelId), title: e.title, advance: money(e.advanceCash) }));
  for (const e of of('labelReject')) postLines.push(fmt(t.labelReject, { label: labelName(e.labelId), title: e.title }));
  for (const e of of('dealEnded')) postLines.push(fmt(t.dealEnded, { label: labelName(e.labelId) }));
  if (postLines.length > 0) cards.push({ id: 'studio', title: t.studio, body: <ul class="line-list">{postLines.map((l, i) => <li key={i}>{l}</li>)}</ul> });

  const wage = of('wage')[0];
  const gigNet = gigs.reduce((n, g) => n + g.review.netProfit, 0);
  const paid = of('sale').reduce((n, e) => n + (e.paid ?? 0), 0);
  const rows: [string, string][] = [[t.cashBefore, money(sum.cashBefore)]];
  if (wage) {
    if (!nobody || wage.wages !== 0) rows.push([t.wages, signed(-wage.wages)]);
    if (wage.crew) rows.push([t.crewWages, signed(-wage.crew)]);
    rows.push([t.overheads, signed(-(wage.overheads + wage.loanInterest))]);
  }
  if (gigs.length > 0) rows.push([t.gigNet, signed(gigNet)]);
  if (paid !== 0) rows.push([t.sales, signed(paid)]);
  const shopMoney = shop.reduce((n, e) => n + e.revenue, 0);
  if (shopMoney !== 0) rows.push([en.merch.summary.shopRow, signed(shopMoney)]);
  if (royalties) rows.push([t.oldHits, signed(royalties.total)]);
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
  // g66: the week the look held hype back says so
  const held = hype.find((e) => e.reason === 'image');
  if (moodLines.length > 0) cards.push({ id: 'mood', title: t.mood, body: <><ul class="line-list">{moodLines.map((l, i) => <li key={i}>{l}</li>)}</ul>{held && <HeldBackLine limit={held.to} />}</> });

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
                <h3>{def ? withHmmTv(objectiveLabel(def)) : o.objectiveId}</h3>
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

// ---- g48: the win and loss moments (design 09 and 10) ----

const m = t.moment;
type FounderWords = { short: string; moodLabel: string; headline: string; story: string };
type LevelWords = { headline: string; disc: string; caption: string; edition?: string; line?: string; pictureAria?: string };

// g53: the Christmas edition (design/g51 section 7). The picture's words are fixed, so it is drawn for this level only.
// Colours come from the theme through classes (f-* fills, s-* strokes); the markup is fixed, so it is set as it is.
const XMAS_PICTURE = "<defs><pattern id=\"xmas-dots\" width=\"6\" height=\"6\" patternUnits=\"userSpaceOnUse\" patternTransform=\"rotate(30)\"><circle cx=\"3\" cy=\"3\" r=\"1.4\" class=\"f-ink\"/></pattern></defs><rect width=\"320\" height=\"226\" class=\"f-card\"/><rect width=\"320\" height=\"226\" fill=\"url(#xmas-dots)\"/><path d=\"M0 14q40 26 80 0t80 0 80 0 80 0\" fill=\"none\" stroke-width=\"3\" class=\"s-ink\"/><path d=\"M11 21h18l-9 18z\" stroke-width=\"2.5\" stroke-linejoin=\"round\" class=\"f-accent s-ink\"/><path d=\"M49 21h18l-9 18z\" stroke-width=\"2.5\" stroke-linejoin=\"round\" class=\"f-tape s-ink\"/><path d=\"M91 21h18l-9 18z\" stroke-width=\"2.5\" stroke-linejoin=\"round\" class=\"f-card s-ink\"/><path d=\"M129 21h18l-9 18z\" stroke-width=\"2.5\" stroke-linejoin=\"round\" class=\"f-accent s-ink\"/><path d=\"M171 21h18l-9 18z\" stroke-width=\"2.5\" stroke-linejoin=\"round\" class=\"f-tape s-ink\"/><path d=\"M209 21h18l-9 18z\" stroke-width=\"2.5\" stroke-linejoin=\"round\" class=\"f-card s-ink\"/><path d=\"M251 21h18l-9 18z\" stroke-width=\"2.5\" stroke-linejoin=\"round\" class=\"f-accent s-ink\"/><path d=\"M289 21h18l-9 18z\" stroke-width=\"2.5\" stroke-linejoin=\"round\" class=\"f-tape s-ink\"/><rect x=\"90\" y=\"126\" width=\"16\" height=\"50\" stroke-width=\"3\" class=\"f-card s-ink\"/><path d=\"M58 226c0-46 14-78 40-78s40 32 40 78z\" class=\"f-ink\"/><ellipse cx=\"98\" cy=\"104\" rx=\"23\" ry=\"28\" stroke-width=\"3.5\" class=\"f-card s-ink\"/><circle cx=\"96\" cy=\"102\" r=\"2.6\" class=\"f-ink\"/><circle cx=\"112\" cy=\"102\" r=\"2.6\" class=\"f-ink\"/><path d=\"M84 94l11 3M112 94l-11 3\" stroke-width=\"3\" class=\"s-ink\"/><path d=\"M93.0 118q8 -6 16 0\" fill=\"none\" stroke-width=\"3\" stroke-linecap=\"round\" class=\"s-ink\"/><g fill=\"none\" stroke-width=\"3\" class=\"s-ink\"><circle cx=\"92\" cy=\"102\" r=\"8\"/><circle cx=\"111\" cy=\"102\" r=\"8\"/></g><path d=\"M73 84 L70 57 L83 70 L90 53 L99 69 L108 53 L114 70 L126 57 L123 84 Z\" transform=\"rotate(-5 98 84)\" stroke-width=\"3.5\" stroke-linejoin=\"round\" class=\"f-card s-ink\"/><g stroke-width=\"3.5\" class=\"f-tape s-ink\"><circle cx=\"196\" cy=\"100\" r=\"15\"/><circle cx=\"248\" cy=\"100\" r=\"15\"/></g><rect x=\"214\" y=\"126\" width=\"16\" height=\"50\" stroke-width=\"3\" class=\"f-card s-ink\"/><path d=\"M182 226c0-46 14-78 40-78s40 32 40 78z\" class=\"f-ink\"/><ellipse cx=\"222\" cy=\"104\" rx=\"23\" ry=\"28\" stroke-width=\"3.5\" class=\"f-card s-ink\"/><circle cx=\"208\" cy=\"102\" r=\"2.6\" class=\"f-ink\"/><circle cx=\"224\" cy=\"102\" r=\"2.6\" class=\"f-ink\"/><path d=\"M208 94l11 3M236 94l-11 3\" stroke-width=\"3\" class=\"s-ink\"/><path d=\"M211.0 118q8 -6 16 0\" fill=\"none\" stroke-width=\"3\" stroke-linecap=\"round\" class=\"s-ink\"/><path d=\"M197 84 L194 57 L207 70 L214 53 L223 69 L232 53 L238 70 L250 57 L247 84 Z\" transform=\"rotate(6 222 84)\" stroke-width=\"3.5\" stroke-linejoin=\"round\" class=\"f-accent s-ink\"/><path d=\"M12 128c-4-40 56-44 52 0z\" class=\"f-ink\"/><rect x=\"30\" y=\"152\" width=\"16\" height=\"50\" stroke-width=\"3\" class=\"f-card s-ink\"/><path d=\"M-2 226c0-46 14-52 40-52s40 6 40 52z\" class=\"f-ink\"/><ellipse cx=\"38\" cy=\"130\" rx=\"23\" ry=\"28\" stroke-width=\"3.5\" class=\"f-card s-ink\"/><circle cx=\"23\" cy=\"128\" r=\"2.6\" class=\"f-ink\"/><circle cx=\"39\" cy=\"128\" r=\"2.6\" class=\"f-ink\"/><path d=\"M24 120l11 3M52 120l-11 3\" stroke-width=\"3\" class=\"s-ink\"/><path d=\"M26.5 144q8 -6 16 0\" fill=\"none\" stroke-width=\"3\" stroke-linecap=\"round\" class=\"s-ink\"/><path d=\"M20 122h16v9H22zM40 122h16l-2 9H40z\" class=\"f-ink\"/><path d=\"M20 123h36\" stroke-width=\"3\" class=\"s-ink\"/><path d=\"M13 108 L10 81 L23 94 L30 77 L39 93 L48 77 L54 94 L66 81 L63 108 Z\" transform=\"rotate(-8 38 108)\" stroke-width=\"3.5\" stroke-linejoin=\"round\" class=\"f-tape s-ink\"/><path d=\"M254 160v-30c0-44 56-44 56 0v30z\" stroke-width=\"3.5\" class=\"f-accent s-ink\"/><rect x=\"274\" y=\"152\" width=\"16\" height=\"50\" stroke-width=\"3\" class=\"f-card s-ink\"/><path d=\"M242 226c0-46 14-52 40-52s40 6 40 52z\" class=\"f-ink\"/><ellipse cx=\"282\" cy=\"130\" rx=\"23\" ry=\"28\" stroke-width=\"3.5\" class=\"f-card s-ink\"/><circle cx=\"281\" cy=\"128\" r=\"2.6\" class=\"f-ink\"/><circle cx=\"297\" cy=\"128\" r=\"2.6\" class=\"f-ink\"/><path d=\"M268 120l11 3M296 120l-11 3\" stroke-width=\"3\" class=\"s-ink\"/><path d=\"M277.5 144q8 -6 16 0\" fill=\"none\" stroke-width=\"3\" stroke-linecap=\"round\" class=\"s-ink\"/><path d=\"M268 176q14 12 28 0\" fill=\"none\" stroke-width=\"6\" stroke-dasharray=\"1 7\" stroke-linecap=\"round\" class=\"s-card\"/><path d=\"M257 108 L254 81 L267 94 L274 77 L283 93 L292 77 L298 94 L310 81 L307 108 Z\" transform=\"rotate(7 282 108)\" stroke-width=\"3.5\" stroke-linejoin=\"round\" class=\"f-card s-ink\"/><rect x=\"152\" y=\"114\" width=\"16\" height=\"50\" stroke-width=\"3\" class=\"f-card s-ink\"/><path d=\"M120 226c0-46 14-90 40-90s40 44 40 90z\" class=\"f-ink\"/><ellipse cx=\"160\" cy=\"92\" rx=\"23\" ry=\"28\" stroke-width=\"3.5\" class=\"f-card s-ink\"/><circle cx=\"152\" cy=\"90\" r=\"2.6\" class=\"f-ink\"/><circle cx=\"168\" cy=\"90\" r=\"2.6\" class=\"f-ink\"/><path d=\"M146 82l11 3M174 82l-11 3\" stroke-width=\"3\" class=\"s-ink\"/><path d=\"M152.0 108q8 -6 16 0\" fill=\"none\" stroke-width=\"3\" stroke-linecap=\"round\" class=\"s-ink\"/><path d=\"M160 100c-6-6-18-2-21 8 8 2 16 0 21-4 5 4 13 6 21 4-3-10-15-14-21-8z\" class=\"f-ink\"/><path d=\"M135 70 L132 43 L145 56 L152 39 L161 55 L170 39 L176 56 L188 43 L185 70 Z\" transform=\"rotate(3 160 70)\" stroke-width=\"3.5\" stroke-linejoin=\"round\" class=\"f-tape s-ink\"/><circle cx=\"160\" cy=\"180\" r=\"50\" class=\"f-ink\"/><circle cx=\"160\" cy=\"180\" r=\"47\" class=\"f-tape\"/><circle cx=\"160\" cy=\"180\" r=\"24\" fill=\"none\" stroke-width=\"1.3\" class=\"s-ink\"/><circle cx=\"160\" cy=\"180\" r=\"28\" fill=\"none\" stroke-width=\"1.3\" class=\"s-ink\"/><circle cx=\"160\" cy=\"180\" r=\"32\" fill=\"none\" stroke-width=\"1.3\" class=\"s-ink\"/><circle cx=\"160\" cy=\"180\" r=\"36\" fill=\"none\" stroke-width=\"1.3\" class=\"s-ink\"/><circle cx=\"160\" cy=\"180\" r=\"40\" fill=\"none\" stroke-width=\"1.3\" class=\"s-ink\"/><circle cx=\"160\" cy=\"180\" r=\"44\" fill=\"none\" stroke-width=\"1.3\" class=\"s-ink\"/><path d=\"M128 160a38 38 0 0 1 20-15\" stroke-width=\"5\" fill=\"none\" class=\"s-card\"/><circle cx=\"160\" cy=\"180\" r=\"21\" stroke-width=\"3\" class=\"f-accent s-ink\"/><text x=\"160\" y=\"188\" text-anchor=\"middle\" class=\"f-ink x-text\">N°1</text><rect y=\"214\" width=\"320\" height=\"12\" class=\"f-ink\"/><g transform=\"rotate(-8 262 208)\" stroke-width=\"3\" stroke-linejoin=\"round\" class=\"s-ink\"><path d=\"M234 200l-14-8v24l14-8zM290 200l14-8v24l-14-8z\" class=\"f-tape\"/><rect x=\"234\" y=\"198\" width=\"56\" height=\"12\" class=\"f-accent\"/></g>";
const XMAS_SNOW = "<g class=\"fall\"><g transform=\"translate(19 428) rotate(11)\"><rect x=\"-3.0\" y=\"-3.0\" width=\"5.9\" height=\"5.9\" class=\"f-card\"/></g><g transform=\"translate(257 273) rotate(14)\"><rect x=\"-2.0\" y=\"-2.0\" width=\"3.9\" height=\"3.9\" class=\"f-tape\"/></g><g transform=\"translate(233 64) rotate(38)\"><path d=\"M-4.1 0H4.1M0 -4.1V4.1\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(217 367) rotate(45)\"><rect x=\"-3.6\" y=\"-3.6\" width=\"7.1\" height=\"7.1\" class=\"f-card\"/></g><g transform=\"translate(206 170) rotate(85)\"><path d=\"M-5.9 0H5.9M0 -5.9V5.9\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(394 667) rotate(15)\"><path d=\"M-4.9 0H4.9M-2.4 -4.2L2.4 4.2M2.4 -4.2L-2.4 4.2\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(213 355) rotate(32)\"><circle r=\"2.2\" class=\"f-card\"/></g><g transform=\"translate(346 689) rotate(67)\"><path d=\"M-3.1 0H3.1M0 -3.1V3.1\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(347 540) rotate(85)\"><rect x=\"-2.2\" y=\"-2.2\" width=\"4.4\" height=\"4.4\" class=\"f-accent\"/></g><g transform=\"translate(233 101) rotate(8)\"><rect x=\"-3.9\" y=\"-3.9\" width=\"7.9\" height=\"7.9\" class=\"f-accent\"/></g><g transform=\"translate(36 688) rotate(45)\"><rect x=\"-3.3\" y=\"-3.3\" width=\"6.6\" height=\"6.6\" class=\"f-card\"/></g><g transform=\"translate(418 713) rotate(32)\"><rect x=\"-2.7\" y=\"-2.7\" width=\"5.4\" height=\"5.4\" class=\"f-accent\"/></g><g transform=\"translate(180 183) rotate(12)\"><path d=\"M0 -3.5L3.5 2.4L-2.8 1.7Z\" class=\"f-accent\"/></g><g transform=\"translate(127 412) rotate(4)\"><path d=\"M-7.5 0H7.5M-3.8 -6.6L3.8 6.6M3.8 -6.6L-3.8 6.6\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(303 574) rotate(72)\"><path d=\"M0 -5.5L5.5 3.8L-4.4 2.7Z\" class=\"f-card\"/></g><g transform=\"translate(420 236) rotate(48)\"><path d=\"M-5.7 0H5.7M0 -5.7V5.7\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(165 597) rotate(25)\"><rect x=\"-2.8\" y=\"-2.8\" width=\"5.5\" height=\"5.5\" class=\"f-tape\"/></g><g transform=\"translate(148 325) rotate(77)\"><path d=\"M-7.2 0H7.2M-3.6 -6.2L3.6 6.2M3.6 -6.2L-3.6 6.2\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(13 91) rotate(72)\"><path d=\"M-5.0 0H5.0M0 -5.0V5.0\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(112 241) rotate(39)\"><rect x=\"-1.7\" y=\"-1.7\" width=\"3.3\" height=\"3.3\" class=\"f-tape\"/></g><g transform=\"translate(32 169) rotate(0)\"><rect x=\"-3.9\" y=\"-3.9\" width=\"7.7\" height=\"7.7\" class=\"f-card\"/></g><g transform=\"translate(397 707) rotate(44)\"><rect x=\"-2.8\" y=\"-2.8\" width=\"5.6\" height=\"5.6\" class=\"f-tape\"/></g><g transform=\"translate(116 287) rotate(46)\"><circle r=\"1.4\" class=\"f-card\"/></g><g transform=\"translate(242 415) rotate(78)\"><path d=\"M-4.4 0H4.4M0 -4.4V4.4\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(75 750) rotate(28)\"><path d=\"M-6.9 0H6.9M-3.5 -6.0L3.5 6.0M3.5 -6.0L-3.5 6.0\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(121 328) rotate(41)\"><circle r=\"1.5\" class=\"f-card\"/></g><g transform=\"translate(136 23) rotate(62)\"><rect x=\"-3.1\" y=\"-3.1\" width=\"6.2\" height=\"6.2\" class=\"f-accent\"/></g><g transform=\"translate(346 153) rotate(3)\"><path d=\"M-3.7 0H3.7M0 -3.7V3.7\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(256 412) rotate(75)\"><path d=\"M-7.1 0H7.1M0 -7.1V7.1\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(374 358) rotate(31)\"><path d=\"M-6.0 0H6.0M0 -6.0V6.0\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(171 160) rotate(75)\"><rect x=\"-3.0\" y=\"-3.0\" width=\"6.0\" height=\"6.0\" class=\"f-card\"/></g><g transform=\"translate(41 591) rotate(75)\"><rect x=\"-2.7\" y=\"-2.7\" width=\"5.4\" height=\"5.4\" class=\"f-card\"/></g><g transform=\"translate(70 731) rotate(28)\"><rect x=\"-3.1\" y=\"-3.1\" width=\"6.3\" height=\"6.3\" class=\"f-card\"/></g><g transform=\"translate(418 624) rotate(86)\"><path d=\"M0 -5.4L5.4 3.8L-4.3 2.7Z\" class=\"f-accent\"/></g><g transform=\"translate(400 192) rotate(4)\"><rect x=\"-3.3\" y=\"-3.3\" width=\"6.5\" height=\"6.5\" class=\"f-tape\"/></g><g transform=\"translate(225 387) rotate(70)\"><path d=\"M0 -4.9L4.9 3.5L-4.0 2.5Z\" class=\"f-card\"/></g><g transform=\"translate(420 154) rotate(43)\"><rect x=\"-1.7\" y=\"-1.7\" width=\"3.3\" height=\"3.3\" class=\"f-card\"/></g><g transform=\"translate(247 287) rotate(36)\"><circle r=\"2.2\" class=\"f-card\"/></g><g transform=\"translate(30 73) rotate(82)\"><rect x=\"-2.7\" y=\"-2.7\" width=\"5.4\" height=\"5.4\" class=\"f-card\"/></g><g transform=\"translate(41 635) rotate(65)\"><rect x=\"-3.0\" y=\"-3.0\" width=\"6.0\" height=\"6.0\" class=\"f-card\"/></g><g transform=\"translate(282 128) rotate(4)\"><path d=\"M-3.0 0H3.0M-1.5 -2.6L1.5 2.6M1.5 -2.6L-1.5 2.6\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(294 315) rotate(51)\"><rect x=\"-2.3\" y=\"-2.3\" width=\"4.6\" height=\"4.6\" class=\"f-card\"/></g><g transform=\"translate(175 418) rotate(34)\"><circle r=\"1.8\" class=\"f-card\"/></g><g transform=\"translate(103 142) rotate(71)\"><path d=\"M-5.8 0H5.8M-2.9 -5.0L2.9 5.0M2.9 -5.0L-2.9 5.0\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(373 551) rotate(47)\"><rect x=\"-3.7\" y=\"-3.7\" width=\"7.4\" height=\"7.4\" class=\"f-card\"/></g><g transform=\"translate(211 573) rotate(6)\"><path d=\"M-5.9 0H5.9M-2.9 -5.1L2.9 5.1M2.9 -5.1L-2.9 5.1\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(36 736) rotate(36)\"><rect x=\"-1.9\" y=\"-1.9\" width=\"3.8\" height=\"3.8\" class=\"f-card\"/></g><g transform=\"translate(276 142) rotate(57)\"><path d=\"M-4.7 0H4.7M-2.4 -4.1L2.4 4.1M2.4 -4.1L-2.4 4.1\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(94 385) rotate(26)\"><rect x=\"-3.8\" y=\"-3.8\" width=\"7.6\" height=\"7.6\" class=\"f-tape\"/></g><g transform=\"translate(421 564) rotate(73)\"><rect x=\"-3.2\" y=\"-3.2\" width=\"6.4\" height=\"6.4\" class=\"f-card\"/></g></g><g class=\"fall\"><g transform=\"translate(10 702) rotate(4)\"><rect x=\"-3.1\" y=\"-3.1\" width=\"6.2\" height=\"6.2\" class=\"f-card\"/></g><g transform=\"translate(155 357) rotate(75)\"><rect x=\"-3.7\" y=\"-3.7\" width=\"7.4\" height=\"7.4\" class=\"f-card\"/></g><g transform=\"translate(35 308) rotate(11)\"><rect x=\"-2.8\" y=\"-2.8\" width=\"5.6\" height=\"5.6\" class=\"f-card\"/></g><g transform=\"translate(24 311) rotate(87)\"><path d=\"M-4.9 0H4.9M-2.4 -4.2L2.4 4.2M2.4 -4.2L-2.4 4.2\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(57 181) rotate(68)\"><rect x=\"-3.7\" y=\"-3.7\" width=\"7.4\" height=\"7.4\" class=\"f-card\"/></g><g transform=\"translate(382 597) rotate(27)\"><path d=\"M-5.3 0H5.3M0 -5.3V5.3\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(370 203) rotate(64)\"><rect x=\"-3.5\" y=\"-3.5\" width=\"7.0\" height=\"7.0\" class=\"f-accent\"/></g><g transform=\"translate(221 561) rotate(3)\"><rect x=\"-3.0\" y=\"-3.0\" width=\"6.0\" height=\"6.0\" class=\"f-accent\"/></g><g transform=\"translate(138 82) rotate(63)\"><path d=\"M0 -7.8L7.8 5.5L-6.3 3.9Z\" class=\"f-card\"/></g><g transform=\"translate(96 419) rotate(75)\"><path d=\"M-6.2 0H6.2M-3.1 -5.4L3.1 5.4M3.1 -5.4L-3.1 5.4\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(115 543) rotate(3)\"><path d=\"M0 -3.6L3.6 2.5L-2.9 1.8Z\" class=\"f-accent\"/></g><g transform=\"translate(111 47) rotate(39)\"><rect x=\"-2.2\" y=\"-2.2\" width=\"4.4\" height=\"4.4\" class=\"f-accent\"/></g><g transform=\"translate(25 341) rotate(70)\"><rect x=\"-3.8\" y=\"-3.8\" width=\"7.6\" height=\"7.6\" class=\"f-card\"/></g><g transform=\"translate(170 15) rotate(64)\"><rect x=\"-3.2\" y=\"-3.2\" width=\"6.4\" height=\"6.4\" class=\"f-card\"/></g><g transform=\"translate(419 86) rotate(54)\"><path d=\"M-5.8 0H5.8M-2.9 -5.1L2.9 5.1M2.9 -5.1L-2.9 5.1\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(343 156) rotate(16)\"><rect x=\"-2.7\" y=\"-2.7\" width=\"5.4\" height=\"5.4\" class=\"f-tape\"/></g><g transform=\"translate(390 512) rotate(50)\"><circle r=\"2.7\" class=\"f-card\"/></g><g transform=\"translate(36 291) rotate(55)\"><path d=\"M0 -5.2L5.2 3.7L-4.2 2.6Z\" class=\"f-card\"/></g><g transform=\"translate(297 157) rotate(36)\"><path d=\"M-7.5 0H7.5M-3.7 -6.5L3.7 6.5M3.7 -6.5L-3.7 6.5\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(72 570) rotate(63)\"><rect x=\"-2.7\" y=\"-2.7\" width=\"5.4\" height=\"5.4\" class=\"f-card\"/></g><g transform=\"translate(27 708) rotate(66)\"><rect x=\"-3.1\" y=\"-3.1\" width=\"6.1\" height=\"6.1\" class=\"f-accent\"/></g><g transform=\"translate(66 496) rotate(38)\"><rect x=\"-3.9\" y=\"-3.9\" width=\"7.7\" height=\"7.7\" class=\"f-tape\"/></g><g transform=\"translate(109 425) rotate(1)\"><rect x=\"-2.5\" y=\"-2.5\" width=\"4.9\" height=\"4.9\" class=\"f-card\"/></g><g transform=\"translate(209 450) rotate(80)\"><rect x=\"-3.7\" y=\"-3.7\" width=\"7.4\" height=\"7.4\" class=\"f-accent\"/></g><g transform=\"translate(223 570) rotate(45)\"><path d=\"M-8.0 0H8.0M0 -8.0V8.0\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(385 92) rotate(1)\"><rect x=\"-4.0\" y=\"-4.0\" width=\"8.0\" height=\"8.0\" class=\"f-card\"/></g><g transform=\"translate(414 445) rotate(52)\"><rect x=\"-2.8\" y=\"-2.8\" width=\"5.6\" height=\"5.6\" class=\"f-card\"/></g><g transform=\"translate(304 104) rotate(81)\"><rect x=\"-2.4\" y=\"-2.4\" width=\"4.7\" height=\"4.7\" class=\"f-card\"/></g><g transform=\"translate(266 161) rotate(2)\"><path d=\"M0 -7.0L7.0 4.9L-5.6 3.5Z\" class=\"f-tape\"/></g><g transform=\"translate(152 218) rotate(32)\"><rect x=\"-2.5\" y=\"-2.5\" width=\"5.0\" height=\"5.0\" class=\"f-accent\"/></g><g transform=\"translate(353 58) rotate(87)\"><path d=\"M-7.3 0H7.3M0 -7.3V7.3\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(100 222) rotate(40)\"><rect x=\"-1.6\" y=\"-1.6\" width=\"3.1\" height=\"3.1\" class=\"f-accent\"/></g><g transform=\"translate(247 336) rotate(25)\"><path d=\"M0 -4.4L4.4 3.1L-3.5 2.2Z\" class=\"f-tape\"/></g><g transform=\"translate(345 261) rotate(86)\"><path d=\"M-4.3 0H4.3M-2.2 -3.7L2.2 3.7M2.2 -3.7L-2.2 3.7\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(43 87) rotate(56)\"><rect x=\"-3.5\" y=\"-3.5\" width=\"6.9\" height=\"6.9\" class=\"f-card\"/></g><g transform=\"translate(336 206) rotate(31)\"><rect x=\"-3.6\" y=\"-3.6\" width=\"7.2\" height=\"7.2\" class=\"f-card\"/></g><g transform=\"translate(92 499) rotate(23)\"><path d=\"M0 -6.8L6.8 4.8L-5.5 3.4Z\" class=\"f-card\"/></g><g transform=\"translate(388 24) rotate(41)\"><rect x=\"-3.6\" y=\"-3.6\" width=\"7.2\" height=\"7.2\" class=\"f-card\"/></g><g transform=\"translate(265 115) rotate(37)\"><path d=\"M0 -3.5L3.5 2.5L-2.8 1.8Z\" class=\"f-card\"/></g><g transform=\"translate(49 149) rotate(11)\"><rect x=\"-3.9\" y=\"-3.9\" width=\"7.8\" height=\"7.8\" class=\"f-card\"/></g><g transform=\"translate(53 745) rotate(53)\"><path d=\"M-4.1 0H4.1M-2.0 -3.5L2.0 3.5M2.0 -3.5L-2.0 3.5\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(385 486) rotate(18)\"><rect x=\"-2.9\" y=\"-2.9\" width=\"5.8\" height=\"5.8\" class=\"f-card\"/></g><g transform=\"translate(71 194) rotate(54)\"><rect x=\"-2.7\" y=\"-2.7\" width=\"5.4\" height=\"5.4\" class=\"f-card\"/></g><g transform=\"translate(54 113) rotate(47)\"><rect x=\"-1.6\" y=\"-1.6\" width=\"3.3\" height=\"3.3\" class=\"f-card\"/></g><g transform=\"translate(295 330) rotate(68)\"><path d=\"M-3.4 0H3.4M0 -3.4V3.4\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(269 377) rotate(64)\"><rect x=\"-2.9\" y=\"-2.9\" width=\"5.7\" height=\"5.7\" class=\"f-card\"/></g><g transform=\"translate(26 433) rotate(28)\"><rect x=\"-3.1\" y=\"-3.1\" width=\"6.2\" height=\"6.2\" class=\"f-card\"/></g><g transform=\"translate(52 748) rotate(40)\"><circle r=\"2.2\" class=\"f-card\"/></g><g transform=\"translate(81 505) rotate(49)\"><rect x=\"-1.6\" y=\"-1.6\" width=\"3.1\" height=\"3.1\" class=\"f-card\"/></g><g transform=\"translate(329 579) rotate(10)\"><rect x=\"-3.9\" y=\"-3.9\" width=\"7.8\" height=\"7.8\" class=\"f-card\"/></g><g transform=\"translate(34 260) rotate(71)\"><path d=\"M-7.9 0H7.9M0 -7.9V7.9\" stroke-width=\"2\" class=\"s-card\"/></g><g transform=\"translate(101 240) rotate(15)\"><path d=\"M0 -3.7L3.7 2.6L-2.9 1.8Z\" class=\"f-tape\"/></g><g transform=\"translate(32 452) rotate(85)\"><path d=\"M-5.7 0H5.7M0 -5.7V5.7\" stroke-width=\"2\" class=\"s-card\"/></g></g>";

/** Five egos in paper hats round the gold disc, under the bunting. */
const PaperHats = ({ label }: { label: string }) =>
  <svg class="moment-hats" viewBox="0 0 320 226" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: XMAS_PICTURE }} />;

/** g60 (design/g57 screen 25): all four on a big stage under the lights, drawn for this level only. Colours come from the theme. */
const FAREWELL_PICTURE = `<rect width="300" height="200" class="f-ink"/>`
  + '<g class="f-tape" opacity=".35"><polygon points="40,0 80,0 120,170 20,170"/><polygon points="130,0 170,0 200,170 100,170"/><polygon points="220,0 260,0 280,170 180,170"/></g>'
  + `<rect x="60" y="12" width="180" height="24" class="f-accent"/><text x="150" y="30" text-anchor="middle" class="x-text f-ink">${m.tour.banner}</text>`
  + '<rect x="128" y="92" width="44" height="30" class="f-card"/><circle cx="150" cy="128" r="22" class="f-ink s-card" stroke-width="4"/>'
  + '<g fill="none" class="s-card" stroke-width="3"><circle cx="114" cy="118" r="10"/><circle cx="186" cy="118" r="10"/></g>'
  + '<g class="f-card"><circle cx="150" cy="70" r="8.8"/><path d="M138.8 122.8 L141.2 81.2 Q150 77.2 158.8 81.2 L161.2 122.8 Z"/>'
  + '<circle cx="70" cy="100" r="11"/><path d="M56 166 L59 114 Q70 109 81 114 L84 166 Z"/>'
  + '<circle cx="230" cy="100" r="11"/><path d="M216 166 L219 114 Q230 109 241 114 L244 166 Z"/>'
  + '<circle cx="150" cy="104" r="11"/><path d="M136 170 L139 118 Q150 113 161 118 L164 170 Z"/><rect x="163" y="98" width="10" height="8"/></g>'
  + '<line x1="168" y1="104" x2="168" y2="172" class="s-card" stroke-width="3"/>'
  + '<g class="f-accent"><path d="M52 140 L96 118 L102 124 L60 150 Z"/><circle cx="60" cy="146" r="10"/><path d="M248 140 L200 116 L196 122 L240 150 Z"/><circle cx="241" cy="146" r="10"/><rect y="170" width="300" height="30"/></g>'
  + `<g class="f-ink">${[8, 44, 80, 116, 152, 188, 224, 260, 296].map((x) => `<rect x="${x}" y="176" width="14" height="6"/>`).join('')}</g>`;
const LastNight = ({ label }: { label: string }) =>
  <svg class="moment-stage" viewBox="0 0 300 200" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: FAREWELL_PICTURE }} />;

/** Zine snow behind the page: torn paper, crosses and asterisks. It falls once and stays put; with reduced motion it's simply there. */
const ZineSnow = () =>
  <svg class="moment-snow" viewBox="0 0 430 844" preserveAspectRatio="xMidYMin slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: XMAS_SNOW }} />;

/** The gold disc in its frame, engraved with what the band did. Drawn in the poster style; colours from the theme. */
function GoldDisc({ disc }: { disc: string }) {
  const rings = [40, 46, 52, 58, 64, 70, 76, 82, 88, 94];
  return (
    <svg class="moment-disc" viewBox="0 0 300 236" role="img" aria-label={fmt(m.discAria, { disc })}>
      <rect class="d-card" width="300" height="236" />
      <rect class="d-ink" x="44" y="6" width="212" height="224" />
      <rect class="d-card" x="54" y="16" width="192" height="204" />
      <circle class="d-ink" cx="150" cy="118" r="100" />
      <circle class="d-gold" cx="150" cy="118" r="96" />
      {rings.map((r) => <circle key={r} class="d-ring" cx="150" cy="118" r={r} />)}
      <path class="d-shine" d="M90 70 A76 76 0 0 1 150 42" />
      <circle class="d-red" cx="150" cy="118" r="34" />
      <text class="d-text" x="150" y="124" text-anchor="middle">{disc}</text>
      <rect class="d-ink" x="104" y="200" width="92" height="16" />
      <text class="d-small" x="150" y="212" text-anchor="middle">{m.presented}</text>
    </svg>
  );
}

// g67 (design/g63 screen 23): the studio behind them: red and yellow rays, a floor with tape marks and a big number one.
const TELLY_SET = '<rect width="320" height="238" class="f-accent"/><g class="f-tape">'
  + [-150, -82, -14, 54, 122, 190, 258, 326, 394].map((x) => `<path d="M160 60L${x} 280L${x + 34} 280Z"/>`).join('')
  + '</g><rect y="206" width="320" height="34" class="f-ink"/><g class="f-card">'
  + [6, 46, 86, 126, 166, 206, 246, 286].map((x) => `<rect x="${x}" y="222" width="16" height="5"/>`).join('')
  + '</g><circle cx="160" cy="66" r="46" class="f-card s-ink" stroke-width="5"/><text x="160" y="89" text-anchor="middle" class="x-text">1</text>';

/** The win on the last level: an old television with the band on it. The picture is the same whatever the band wears. */
function Telly({ words, band, week }: { words: LevelWords; band: string; week: number }) {
  return (
    <article class="telly" role="alert">
      <svg class="telly__aerial" viewBox="0 0 170 52" aria-hidden="true"><path d="M74 49L42 14L14 22M96 49L132 6L158 4" /></svg>
      <div class="telly__screen">
        <svg class="telly__picture" viewBox="0 0 320 236" role="img" aria-label={words.pictureAria}>
          <g dangerouslySetInnerHTML={{ __html: TELLY_SET }} />
          <image href={frillsArt} x="-2" y="44" width="153" height="182.4" />
          <image href={shoulderPadsArt} x="164" y="44" width="153" height="182.4" />
        </svg>
        <div class="telly__bug"><img src={hmmtvOnInk} alt={en.videos.title} /></div>
        <div class="telly__bar">
          <p class="rm-label">{fmt(m.telly.when, { week })}</p>
          <h1 id="moment-head" class="splash-head">{words.headline}</h1>
          <p>{fmt(words.line ?? '', { band })}</p>
        </div>
      </div>
      <div class="telly__panel" aria-hidden="true"><span class="telly__knob" /><span class="telly__knob telly__knob--turned" /><span class="telly__grille" /></div>
      <p class="splash-stamp" aria-hidden="true">{m.won}</p>
    </article>
  );
}

export function Moment({ state, onDone }: { state: GameState; onDone: () => void }) {
  const out = state.outcome;
  if (!out) return null;
  const scenario = scenarioById(state.scenarioId) ?? FIRST_SCENARIO;
  const difficulty = en.frame.ending.difficultyNames[difficultyOf(state)];
  const when = fmt(m.when, { week: out.week, limit: scenario.turnLimitWeeks, difficulty });
  const action = <ActionBar><button type="button" class="btn primary rm-actionbar__full" onClick={onDone}>{m.seeWeek}</button></ActionBar>;
  const best = bestChartPosition(state);

  if (out.result === 'won') {
    const words: LevelWords = (m.levels as Record<string, LevelWords>)[state.scenarioId] ?? m.fallback;
    const top = [...state.releases].filter((r) => r.peakChartPos !== null).sort((a, b) => (a.peakChartPos ?? 99) - (b.peakChartPos ?? 99))[0];
    if (scenario.winMoment === 'telly') {
      return (
        <section class="frame-screen moment moment--won moment--telly" aria-labelledby="moment-head">
          <Telly words={words} band={state.band.name} week={out.week} />
          <p class="moment-line">{m.won}<span>{when}</span></p>
          {action}
        </section>
      );
    }
    const xmas = scenario.winMoment === 'christmas';   // g53: this level's own front page
    const farewell = scenario.winMoment === 'farewell';   // g60: and this one's
    return (
      <section class={`frame-screen moment moment--won${xmas ? ' moment--xmas' : farewell ? ' moment--farewell' : ''}`} aria-labelledby="moment-head">
        {xmas && <ZineSnow />}
        <article class="splash" role="alert">
          <header class="splash-mast"><h2>{m.paper}</h2><span class="rm-label">{m.price}</span></header>
          <div class="splash-sub"><span class="rm-label">{fmt(m.edition, { week: out.week })}</span><span class="rm-label">{words.edition ?? m.late}</span></div>
          <span class="rm-tape splash-tape">{m.exclusive}</span>
          <h1 id="moment-head" class="splash-head">{words.headline}</h1>
          {farewell && <p class="splash-line">{words.line}</p>}
          <figure class="splash-photo">
            {xmas ? <PaperHats label={words.pictureAria ?? words.caption} /> : farewell ? <LastNight label={words.pictureAria ?? words.caption} /> : <GoldDisc disc={words.disc} />}
            <figcaption>{words.caption}</figcaption>
            {farewell && <p class="splash-stamp splash-stamp--photo" aria-hidden="true">{m.won}</p>}
          </figure>
          {!farewell && <p class="splash-line">{top ? fmt(xmas && words.line ? words.line : m.bandLine, { title: top.title, peak: top.peakChartPos ?? 0 }) : m.bandLineNone}</p>}
          {!farewell && <p class={`splash-stamp${xmas ? ' splash-stamp--corner' : ''}`} aria-hidden="true">{m.won}</p>}
        </article>
        <p class="moment-line">{m.won}<span>{farewell ? fmt(m.tour.profit, { money: signedMoney(tourTotal(state)), word: (en.tour.numbers as string[])[state.band.members.length] }) : when}</span></p>
        {action}
      </section>
    );
  }

  // g58 (design/g57 screen 26): a founder walked out: the paper names them, and the boxes say who and how they felt
  if (out.cause === 'founderLeft' && out.left) {
    const f = (scenarioTextById(state.scenarioId) as { founders?: Record<string, FounderWords> } | undefined)?.founders?.[out.left.memberId];
    const story = f?.story ?? textAt((scenario.loseKeys as Record<string, string>).founderLeft);
    const c = m.clipFounder;
    return (
      <section class="frame-screen moment moment--lost" aria-labelledby="moment-head">
        <p class="lost-stamp" aria-hidden="true">{m.lost}</p>
        <article class="clipping clipping--flat">
          <header class="clipping-mast"><span class="rm-label">{m.paper}</span><span class="rm-label">{c.page}</span></header>
          <h1 id="moment-head" class="clipping-head">{f?.headline ?? m.lostHeadlines.founderLeft}</h1>
          <p class="rm-read">{fmt(story, { name: out.left.name, week: out.week })}</p>
        </article>
        <dl class="rm-boxes rm-boxes--two">
          <div class="rm-box"><dt class="rm-label">{c.who}</dt><dd>{f?.short ?? out.left.name}</dd></div>
          <div class="rm-box"><dt class="rm-label">{f?.moodLabel ?? c.mood}</dt><dd>{Math.round(out.left.mood)}</dd></div>
        </dl>
        <p class="clipping-note">{c.note}</p>
        {action}
      </section>
    );
  }

  // g60 (design/g57 screen 27): the tour came home at a loss: how short, and what it needed
  const goal = tourGoal(scenario.objectives as ObjectiveDef[]);
  if (out.cause === 'tourLoss' && goal) {
    const c = m.tour;
    const total = tourTotal(state);
    const under = goal.target - total;
    return (
      <section class="frame-screen moment moment--lost" aria-labelledby="moment-head">
        <p class="lost-stamp" aria-hidden="true">{m.lost}</p>
        <article class="clipping clipping--flat">
          <header class="clipping-mast"><span class="rm-label">{m.paper}</span><span class="rm-label">{c.page}</span></header>
          <h1 id="moment-head" class="clipping-head">{under > 0 ? fmt(c.short, { money: money(under) }) : c.even}</h1>
          <p class="rm-read">{textAt((scenario.loseKeys as Record<string, string>).tourLoss)}</p>
        </article>
        <dl class="rm-boxes rm-boxes--two">
          <div class="rm-box"><dt class="rm-label">{c.money}</dt><dd class={total < 0 ? 'loss' : undefined}>{signedMoney(total)}</dd></div>
          <div class="rm-box"><dt class="rm-label">{c.needed}</dt><dd>{fmt(c.above, { target: money(goal.target) })}</dd></div>
        </dl>
        <p class="clipping-note">{c.note}</p>
        {action}
      </section>
    );
  }

  const main = scenario.objectives[0];
  const key = (scenario.loseKeys as Record<string, string>)[out.cause];
  return (
    <section class="frame-screen moment moment--lost" aria-labelledby="moment-head">
      <p class="lost-stamp" aria-hidden="true">{m.lost}</p>
      <article class="clipping">
        <p class="rm-label">{m.clipFrom}</p>
        <h1 id="moment-head" class="clipping-head">{(m.lostHeadlines as Record<string, string>)[out.cause] ?? m.lostHeadlines.objective}</h1>
        {key && <p class="rm-read">{textAt(key)}</p>}
      </article>
      <p class="moment-when">{m.lost} · {when}</p>
      <dl class="rm-boxes rm-boxes--two">
        <div class="rm-box"><dt class="rm-label">{m.needed}</dt><dd>{main ? withHmmTv(objectiveLabel(main)) : ''}</dd></div>
        {goal
          ? <div class="rm-box"><dt class="rm-label">{m.tour.legs}</dt><dd>{fmt(m.tour.legsOf, { n: legsDone(state), of: rulesForState(state).tour?.legs.length ?? 0 })}</dd></div>
          : <div class="rm-box"><dt class="rm-label">{m.bestPlace}</dt><dd>{best === null ? m.nonePlace : `#${best}`}</dd></div>}
      </dl>
      {canKeepPlaying(state) && <p class="note">{m.keepNote}</p>}
      {action}
    </section>
  );
}

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function WeekSummary(props: { summary: Summary; before: GameState; after: GameState; onDone: () => void }) {
  const { summary, before, after, onDone } = props;
  const cards = buildCards(summary, before, after);
  const [i, setI] = useState(0);
  // g48: the week that decided the level opens with the win or loss moment, before its review cards
  const [moment, setMoment] = useState(summary.outcome !== null && !before.freePlay);
  const reduced = useRef(prefersReducedMotion()).current;
  const startX = useRef<number | null>(null);
  const ended = summary.outcome !== null;
  const doneLabel = ended ? t.finish : fmt(t.done, { week: after.week });

  const heading = <h1 class="stamp">{fmt(t.title, { week: summary.week })}</h1>;
  if (moment) return <Moment state={after} onDone={() => setMoment(false)} />;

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
