// GigReport.tsx -- the gig report card: a headline, Playing / Crowd Fit / Overall, who stood out and who
// let the side down, the night's money and the hype change. The Gigs tab shows it, and so will the week
// summary (g10), which is why it takes plain data and no store. All words come from content/en.json.

import en from '../content/en.json';
import { fmt, money } from './MemberCard';
import { LEVELS } from '../content/scenarios';
import type { GigReviewResult } from '../state/types';

export interface GigReportProps {
  result: GigReviewResult;
  venueName: string;
  week: number;
  /** who was in the band, to turn the standout and weak-link ids into names */
  members: readonly { id: string; name: string }[];
}

/** g60: a tour show's line comes from its level's text file */
const tourLines = LEVELS.flatMap((l) => (l.text.tour as { reports?: { id: string; text: string }[] } | undefined)?.reports ?? []);
const headlineText = (id: string | undefined): string => (en.reviewHeadlines.find((h) => h.id === id) ?? tourLines.find((h) => h.id === id))?.text ?? '';
const signed = (n: number): string => (n > 0 ? `+${n}` : `${n}`);
const flagName = (f: string): string => (en.gigs.report.flag as Record<string, string>)[f] ?? f;

export function GigReport({ result: r, venueName, week, members }: GigReportProps) {
  const nameOf = (id: string): string => members.find((m) => m.id === id)?.name ?? '';
  const standout = nameOf(r.standoutMemberId);
  const weak = nameOf(r.weakLinkMemberId);
  const headline = headlineText(r.headlineId);
  const net = r.netProfit;
  return (
    <article class="gig-report" aria-label={fmt(en.gigs.report.at, { venue: venueName, week })} data-score={r.finalReviewOutOf10}>
      <p class="report-where">{fmt(en.gigs.report.at, { venue: venueName, week })}</p>
      {headline && <h3 class="report-headline">{headline}</h3>}

      <dl class="report-scores">
        <div><dt>{en.gigs.report.playing}</dt><dd>{r.technicalScore.toFixed(1)}</dd></div>
        <div><dt>{en.gigs.report.crowdFit}</dt><dd>{r.styleFitScore.toFixed(1)}</dd></div>
        <div class="overall"><dt>{en.gigs.report.overall}</dt><dd>{r.finalReviewOutOf10.toFixed(1)}</dd></div>
      </dl>

      {r.flags.length > 0 && (
        <div class="chips">{r.flags.map((f) => <span class="chip" key={f}>{flagName(f)}</span>)}</div>
      )}

      <p class="report-line">{fmt(en.gigs.report.attendance, { n: r.attendance.toLocaleString('en-GB') })}</p>
      {standout || weak ? (
        <ul class="report-members">
          {standout && <li><strong>{en.gigs.report.standout}:</strong> {standout}</li>}
          {weak && <li><strong>{en.gigs.report.weakLink}:</strong> {weak}</li>}
        </ul>
      ) : <p class="report-line">{en.gigs.report.nobody}</p>}

      <dl class="report-money">
        {r.fee !== undefined && <div><dt>{en.gigs.report.fee}</dt><dd>{money(r.fee)}</dd></div>}
        {r.ticketIncome !== undefined && <div><dt>{en.gigs.report.tickets}</dt><dd>{money(r.ticketIncome)}</dd></div>}
        {r.merch !== undefined && <div><dt>{en.gigs.report.merch}</dt><dd>{money(r.merch)}</dd></div>}
        {r.costs !== undefined && <div><dt>{en.gigs.report.costs}</dt><dd>−{money(r.costs)}</dd></div>}
        {r.refund !== undefined && <div><dt>{en.tour.review.refunds}</dt><dd>−{money(r.refund)}</dd></div>}
        <div class="net"><dt>{en.gigs.report.money}</dt><dd class="net-money">{net < 0 ? `−${money(-net)}` : money(net)}</dd></div>
        <div class="net"><dt>{en.gigs.report.hype}</dt><dd class="net-hype">{signed(r.hypeDelta)}</dd></div>
      </dl>
    </article>
  );
}
