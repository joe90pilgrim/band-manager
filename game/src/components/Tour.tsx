// Tour.tsx -- g60: the tour's screens (design/g57 screens 12 to 16, 18 to 20 and 22): the tour card and its legs, booking a
// leg, the dates while they're on the road, pulling a show, how tired everybody will be, and the note that says what's shut
// while they're away. Rules live in sim/tour.ts; these only ask for them. Words come from en.json "tour", and the places
// and people from the level's text file. g72: a tour that can be stopped after any leg has words of its own ("stopAnywhere").

import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import en from '../content/en.json';
import { scenarioTextById } from '../content/scenarios';
import type { Store } from '../state/store';
import type { BandMember, Booking, GameState, TourRoomId } from '../state/types';
import { rulesForState } from '../sim/difficulty';
import { venueById } from '../sim/gigs';
import {
  awayLeg, bookLeg, homeWeek, isOnTour, latestStart, legAccounts, legClashes, legClosed, legDates, legDefById, legEnd, legRefusal, legStops,
  legsDone, nextLeg, openLeg, pullRefusal, pullStamina, roomForecasts, startWeeks, tiredForecast, tiredWord, tourAccounts, tourOver, tourSkill, travelCost,
  type LegPlan, type RoomForecast, type TiredRow, type TourDate, type TourLegDef, type TourRules, type TourWords,
} from '../sim/tour';
import { hasCrew } from '../sim/crew';
import { ActionBar } from './ActionBar';
import { Sheet } from './Sheet';
import { firstName } from './ApplicantCard';
import { fmt, money } from './MemberCard';
import { weeksLeft } from './objectives';

const tt = en.tour;
const own = tt.stopAnywhere;

// ---- Small words ----

/** Pounds with a sign: "+£9,200", "−£4,100", and plain "£0". */
export const signedMoney = (n: number): string => (n === 0 ? money(0) : `${n > 0 ? '+' : '\u2212'}${money(Math.abs(n))}`);
const minus = (n: number): string => `\u2212${money(n)}`;
/** "£11k", or the full figure under a thousand */
const short = (n: number): string => (Math.abs(n) < 1000 ? money(n) : `${n < 0 ? '\u2212' : ''}£${Math.round(Math.abs(n) / 1000)}k`);
/** a forecast is a guess, so it's shown in round hundreds, or round thousands once it's big */
const roundly = (n: number): number => { const to = Math.abs(n) >= 10000 ? 1000 : 100; return Math.round(n / to) * to; };
const word = (n: number): string => (tt.numbers as string[])[n] ?? String(n);
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "2 weeks", in figures */
const WEEKS = { one: tt.weeks.one.replace('{word}', '{n}'), many: tt.weeks.many.replace('{word}', '{n}') };
const count = (n: number, w: { one: string; many: string }): string => fmt(n === 1 ? w.one : w.many, { n, word: word(n) });

/** What a member is called, and their pronouns, from the level's text file. */
export type MemberWords = { short: string; subject: string; object: string; possessive: string };
type Back = { review: string; card: string; without: string; plays: string };
type LevelTour = TourWords & { backs?: Record<string, Back>; refundQuotes?: string[] };
export const tourText = (s: Pick<GameState, 'scenarioId'>): LevelTour | undefined => (scenarioTextById(s.scenarioId) as { tour?: LevelTour } | undefined)?.tour;
export const memberWords = (s: Pick<GameState, 'scenarioId'>, m: Pick<BandMember, 'id' | 'name'>): MemberWords =>
  (scenarioTextById(s.scenarioId) as { lessons?: { members?: Record<string, MemberWords> } } | undefined)?.lessons?.members?.[m.id]
  ?? { short: firstName(m.name), subject: firstName(m.name), object: 'them', possessive: 'their' };   // g72: a name, so "Kev misses the rest" reads right
/** How somebody put their back out: their own line or (g72, where anybody can be in the band) the one for their job, with their name in it. */
export function backWords(s: Pick<GameState, 'scenarioId' | 'band'>, id: string): Back | undefined {
  const backs = tourText(s)?.backs;
  const m = s.band.members.find((x) => x.id === id);
  const b = backs?.[id] ?? (m && backs?.[m.role]);
  return b && m ? { ...b, review: fmt(b.review, { name: firstName(m.name) }) } : b;
}

// ---- Being away ----

/** A tab's title, with the black "On tour" tag beside it while they're away. */
export function TabTitle({ title, state, aside }: { title: string; state: GameState; aside?: ComponentChildren }) {
  const tag = aside ?? (isOnTour(state) ? <span class="rm-tag">{tt.tag}</span> : null);
  const h = <h1 class="stamp">{title}</h1>;
  return tag ? <div class="stamp-row">{h}{tag}</div> : h;
}

/** What's shut while they're away, and when it opens again. */
export function ClosedNote({ state, title, line }: { state: GameState; title: string; line: string }) {
  const week = homeWeek(state);
  if (week === null) return null;
  return (
    <div class="rm-closed" role="note">
      <div class="tour-row"><span class="rm-tag">{tt.tag}</span><span class="rm-label">{fmt(tt.homeWeek, { week })}</span></div>
      <h3>{title}</h3>
      <p class="tour-small">{fmt(line, { week })}</p>
    </div>
  );
}

// ---- Tiredness ----

function TiredRows({ state, rows, rules, home }: { state: GameState; rows: readonly TiredRow[]; rules: TourRules; home: number }) {
  return (
    <div class="tired">
      {rows.map((r) => {
        const m = state.band.members.find((x) => x.id === r.memberId)!;
        const w = memberWords(state, m);
        const id = tiredWord(r.to, rules);
        const bad = r.out || id === 'doneIn';
        const text = fmt(r.out ? tt.tired.out : tt.tired[id], { ...w, below: rules.back.below, week: home });
        const [from, to] = [Math.round(r.from), Math.round(r.to)];
        return [
          <span class="rm-label" key={`${r.memberId}-n`}>{w.short}</span>,
          <div class="tired-bar" key={`${r.memberId}-b`} role="meter" aria-label={fmt(tt.tired.label, w)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={to}
            aria-valuetext={fmt(tt.tired.aria, { name: w.short, from, to, text })}><span class={bad ? 'low' : undefined} style={{ width: `${to}%` }} /></div>,
          <span class="n" key={`${r.memberId}-t`}>{fmt(tt.tired.change, { from, to })}</span>,
          <p class={bad ? 'w bad' : 'w'} key={`${r.memberId}-w`}>{text}</p>,
        ];
      })}
    </div>
  );
}

// ---- The tour card and the legs ----

const roomName = (id: TourRoomId): { many: string; one: string } => tt.rooms[id];

function Boxes({ rows }: { rows: [string, string][] }) {
  return <dl class="rm-boxes">{rows.map(([k, v]) => <div class="rm-box" key={k}><dt class="rm-label">{k}</dt><dd>{v}</dd></div>)}</dl>;
}

/** The line beside the tour money. */
function moneyNote(s: GameState, rules: TourRules, total: number): string {
  if (rules.stopAnywhere) {
    const o = own.note;
    if (tourOver(s, rules)) return total > 0 ? o.overUp : o.overDown;
    return legsDone(s) === 0 ? o.before : total > 0 ? o.up : o.down;
  }
  const n = tt.note;
  if (tourOver(s, rules)) {
    const legs = s.tour!.legs;
    const early = rules.lastWeek - legEnd(legs[legs.length - 1]);
    const all = s.band.members.length;
    if (total <= 0) return n.overLoss;
    return `${early > 0 ? capital(fmt(n.overEarly, { weeks: count(early, tt.weeks) })) : n.overLast} ${fmt(n.overAll, { word: word(all) })}`;
  }
  if (legsDone(s) === 0) return n.before;
  const left = rules.legs.length - legsDone(s);
  const next = rules.legs[legsDone(s)];
  const long = left > 1 && rules.legs.slice(legsDone(s) + 1).every((l) => l.weeks < next.weeks);
  return `${total > 0 ? n.up : n.down} ${capital(count(left, n.legsLeft))}${long ? n.longNext : ''}.`;
}

/** g72: the three boxes on a tour that can be stopped anywhere: how many legs they've done, and the last week the next one could set off. */
function ownBoxes(s: GameState, rules: TourRules): [string, string][] {
  const b = own.boxes;
  const open = openLeg(s);
  const def = open ? legDefById(rules, open.id)! : nextLeg(s, rules)!;
  const latest = latestStart(s, rules);
  return [
    [b.legs, String(legsDone(s))],
    [open ? b.away : b.next, count(def.weeks, WEEKS)],
    open ? [b.off, fmt(tt.boxes.week, { week: open.start })]
      : [b.setOffBy, legClosed(s, rules) === 'tooLate' ? b.tooLate : Number.isFinite(latest) ? fmt(tt.boxes.week, { week: latest }) : tt.boxes.noLimit],
  ];
}

/** g72: why the tour's shut while they're home, in the box used for everything that's off: too few of them, or no time for the next leg. */
function TourShut({ state, rules, why }: { state: GameState; rules: TourRules; why: 'fewMembers' | 'tooLate' }) {
  const leg = nextLeg(state, rules)!;
  const [w, vars] = why === 'fewMembers'
    ? [own.few, { word: word(rules.minMembers), has: word(state.band.members.length) }]
    : [own.late, { leg: leg.name, weeks: count(leg.weeks, WEEKS), last: rules.lastWeek }];
  return <div class="rm-closed" role="note"><h3>{fmt(w.title, vars)}</h3><p class="tour-small">{fmt(w.line, vars)}</p></div>;
}

/** Home: the money, the legs in order, and booking the next one. */
export function TourHome({ state, rules, onBook }: { state: GameState; rules: TourRules; onBook: () => void }) {
  const a = tourAccounts(state);
  const done = legsDone(state);
  const over = tourOver(state, rules);
  const next = nextLeg(state, rules);
  const open = openLeg(state);
  const latest = latestStart(state, rules);
  const limited = Number.isFinite(latest);
  const refunds = state.bookings.filter((b) => b.tour && (b.result?.refund ?? 0) > 0).length;
  const legs = fmt(tt.boxes.of, { n: done, of: rules.legs.length });
  const any = rules.stopAnywhere;   // g72
  const closed = legClosed(state, rules);
  const shut = closed === 'fewMembers' || closed === 'tooLate' ? closed : null;
  return (
    <div class="tour-home">
      <article class="rm-card">
        <div class="acct">
          <div><p class="rm-label">{tt.moneySoFar}</p><b class={a.total < 0 ? 'loss' : undefined}>{signedMoney(a.total)}</b></div>
          <p class="tour-note">{moneyNote(state, rules, a.total)}</p>
        </div>
        <Boxes rows={over
          ? [[tt.boxes.legs, legs], [tt.boxes.shows, String(a.shows)], [tt.boxes.refunds, String(refunds)]]
          : any ? ownBoxes(state, rules) : [
            [tt.boxes.legs, legs],
            done === 0 ? [tt.boxes.weeksAway, String(rules.legs.reduce((n, l) => n + l.weeks, 0))] : [tt.boxes.weeksLeft, limited ? String(weeksLeft(state)) : tt.boxes.noLimit],
            [tt.boxes.finishBy, limited ? fmt(tt.boxes.week, { week: rules.lastWeek }) : tt.boxes.noLimit],
          ]} />
      </article>

      {open ? (
        <p class="tour-small"><b>{fmt(tt.booked.lead, { leg: legDefById(rules, open.id)?.name ?? '' })}</b> {fmt(any ? own.booked : tt.booked.text, { week: open.start, home: legEnd(open) + 1 })}</p>
      ) : shut ? (
        <TourShut state={state} rules={rules} why={shut} />
      ) : !over && done === 0 && limited ? (
        <p class="tour-small"><b>{(any ? own : tt).latest.lead}</b> {fmt((any ? own : tt).latest.text, { week: latest })}</p>
      ) : !over && done > 0 ? (
        <p class="tour-small"><b>{(any ? own : tt).between.lead}</b> {(any ? own : tt).between.text}</p>
      ) : null}

      <ol class="legs" aria-label={fmt(tt.legsLabel, { word: word(rules.legs.length) })}>
        {rules.legs.map((l, i) => {
          const leg = state.tour?.legs[i];
          const kind = leg?.done ? 'done' : leg || (l === next && !open && closed !== 'tooLate') ? 'next' : 'todo';
          const total = leg?.done ? legAccounts(state, leg).total : 0;
          return [
            i > 0 && <li class="hop" key={`${l.id}-hop`} aria-hidden="true" />,
            <li class={`leg leg--${kind}`} key={l.id}>
              <span class="leg__n" aria-hidden="true">{i + 1}</span>
              <div class="leg__body">
                <h3>{l.name}</h3>
                <p class="tour-note">{fmt(tt.legLine, { weeks: fmt(l.weeks === 1 ? tt.weeks.one : tt.weeks.many, { word: l.weeks }), travel: tt.travel[l.travel] })}</p>
                {l === next && !open && !shut && done > 0 && limited && <p class="tour-small">{tt.setOff.before} <b>{fmt(tt.setOff.week, { week: latest })}</b> {any ? own.setOffAfter : tt.setOff.after}</p>}
              </div>
              <div class="leg__right">
                {leg?.done ? <><span class="rm-tag">{tt.states.done}</span><span class={`leg__money${total < 0 ? ' loss' : ''}`}>{signedMoney(total)}</span></>
                  : leg ? <span class="rm-tape">{tt.states.booked}</span>
                    : l === next && !open ? closed === 'tooLate' ? <span class="rm-label">{own.noTime}</span> : <span class="rm-tape">{tt.states.next}</span>
                      : <span class="rm-label">{!any ? tt.states.toCome : closed === 'tooLate' ? '' : own.toCome}</span>}
              </div>
            </li>,
          ];
        })}
      </ol>
      {next && !open && !shut && <button type="button" class="btn primary big tour-wide" onClick={onBook}>{fmt(tt.bookLeg, { leg: next.name })}</button>}
    </div>
  );
}

/** The section's one-line summary. */
export function tourSummary(s: GameState, rules: TourRules): string {
  const away = awayLeg(s);
  if (away) return fmt(tt.summary.week, { n: s.week - away.start + 1, of: away.weeks });
  if (tourOver(s, rules)) return fmt(tt.summary.all, { n: rules.legs.length });
  if (rules.stopAnywhere && legsDone(s) > 0) return fmt(legsDone(s) === 1 ? own.summary.one : own.summary.many, { n: legsDone(s) });
  return legsDone(s) === 0 ? (s.tour ? tt.states.booked : tt.summary.none) : fmt(tt.summary.some, { n: legsDone(s), of: rules.legs.length });
}

/** "Europe · leg 2 of 4" or, on a tour that can be stopped anywhere (g72), "Europe · leg 2" */
export const legTitle = (rules: TourRules, id: string): string =>
  fmt((rules.stopAnywhere ? own : tt).legOf, { leg: legDefById(rules, id)?.name ?? '', n: rules.legs.findIndex((l) => l.id === id) + 1, of: rules.legs.length });

/** The section's heading: the tour at home, the leg while they're on it. */
export function tourHeading(s: GameState, rules: TourRules): string {
  const away = awayLeg(s);
  return away ? legTitle(rules, away.id) : (rules.stopAnywhere ? own : tt).title;
}

/** Where the band is, for the Live tab's title row. */
export function whereTape(s: GameState, rules: TourRules): ComponentChildren {
  if (isOnTour(s)) return <span class="rm-tag">{tt.tag}</span>;
  if (tourOver(s, rules)) return <span class="rm-tape">{tt.tapes.done}</span>;
  if (legsDone(s) > 0) return <span class="rm-tape">{tt.tapes.home}</span>;
  return <span class="rm-label">{fmt(s.actionsLeft.gigs === 1 ? tt.actionOne : tt.actionsMany, { n: s.actionsLeft.gigs })}</span>;
}

// ---- On the road ----

export function OnTourStrip({ state, rules }: { state: GameState; rules: TourRules }) {
  const leg = awayLeg(state);
  return leg ? (
    <div class="tour-strip"><span>{fmt(tt.strip, { leg: legDefById(rules, leg.id)?.name ?? '' })}</span><span class="rm-label">{fmt(tt.homeWeek, { week: homeWeek(state)! })}</span></div>
  ) : null;
}

const dayShort = (d: number): string => tt.days[d].slice(0, 3);
const showMoney = (b: Booking): number => (b.result!.fee ?? 0) + (b.result!.ticketIncome ?? 0) + (b.result!.merch ?? 0) - (b.result!.costs ?? 0) - (b.result!.refund ?? 0);

function DateRow({ d, capacity, without, onPull }: { d: TourDate; capacity: number; without: string[]; onPull: () => void }) {
  const r = d.booking?.result;
  const kind = d.pulled ? ' date--pulled' : r ? ' date--played' : '';
  return (
    <li class={`date${kind}`}>
      <span class="date__when">{fmt(en.status.weekShort, { week: d.week })}<span>{dayShort(d.def.day)}</span></span>
      <span class="date__what">
        <b>{d.def.city}</b>
        <span class="tour-note">{fmt(tt.venueLine, { venue: d.def.venue, n: capacity.toLocaleString('en-GB') })}</span>
        {r?.refund ? <span class="tour-note">{fmt(tt.refundLine, { amount: minus(r.refund) })}</span> : null}
        {!r && !d.pulled && without.map((w) => <span class="tour-note" key={w}>{w}</span>)}
      </span>
      <span class="date__right">
        {d.pulled ? <span class="rm-tag">{tt.states.pulled}</span>
          : r ? <><span class="date__score">{fmt(tt.score, { score: r.finalReviewOutOf10.toFixed(1) })}</span><b>{signedMoney(showMoney(d.booking!))}</b></>
            : <button type="button" class="btn" aria-label={fmt(tt.pull.label, { city: d.def.city })} onClick={onPull}>{tt.pull.button}</button>}
      </span>
    </li>
  );
}

/** The leg they're on: money, dates and tiredness, and what comes after it. */
export function OnTheRoad({ state, store, rules, onBook }: { state: GameState; store: Store; rules: TourRules; onBook: () => void }) {
  const [pulling, setPulling] = useState<TourDate | null>(null);
  const leg = awayLeg(state)!;
  const dates = legDates(state, leg, rules);
  const capacity = rules.rooms.find((r) => r.id === leg.room)?.capacity ?? 0;
  const band = rulesForState(state).band;
  const played = dates.filter((d) => d.booking?.result);
  const takings = played.reduce((n, d) => n + showMoney(d.booking!), 0);
  const without = (leg.out ?? []).flatMap((id) => {
    const m = state.band.members.find((x) => x.id === id);
    return m ? [fmt(tt.without, { name: memberWords(state, m).short, what: backWords(state, id)?.without ?? '' })] : [];
  });
  const next = nextLeg(state, rules);
  const after = openLeg(state);
  return (
    <div class="tour-road">
      <Boxes rows={[
        [tt.boxes.takings, signedMoney(takings)], [tt.boxes.tourSoFar, signedMoney(tourAccounts(state).total)],
        [tt.boxes.shows, fmt(tt.boxes.of, { n: played.length, of: dates.length })],
      ]} />
      <ol class="dates" aria-label={tt.datesLabel}>
        {dates.map((d, i) => [
          i > 0 && <li class="travel" key={`${d.stop}-travel`}><i /><span>{d.travel}</span></li>,
          <DateRow key={d.stop} d={d} capacity={capacity} without={without} onPull={() => setPulling(d)} />,
        ])}
      </ol>
      <div class="fc">
        <h3>{tt.tired.title}</h3>
        <p class="rm-label">{tt.tired.sub}</p>
        <TiredRows state={state} rows={tiredForecast(state, { tour: rules, band })} rules={rules} home={legEnd(leg) + 1} />
      </div>
      {after && after !== leg
        ? <p class="tour-small">{fmt(tt.straightOn.booked, { leg: legDefById(rules, after.id)?.name ?? '', week: after.start })}</p>
        : next && legClosed(state, rules) === null && (
          <>
            <p class="tour-small">{fmt(tt.straightOn.text, { leg: next.name })}</p>
            <button type="button" class="btn big tour-wide" onClick={onBook}>{fmt(tt.bookLeg, { leg: next.name })}</button>
          </>
        )}
      {pulling && <PullSheet state={state} store={store} rules={rules} d={pulling} onClose={() => setPulling(null)} />}
    </div>
  );
}

function PullSheet({ state, store, rules, d, onClose }: { state: GameState; store: Store; rules: TourRules; d: TourDate; onClose: () => void }) {
  const p = tt.pull;
  const id = d.booking?.id ?? '';
  const why = pullRefusal(state, { bookingId: id }, rules);
  const pull = () => {
    const before = store.get();
    if (store.dispatch({ type: 'pullShow', args: { bookingId: id } }) === before) return;
    onClose();
    store.announce({ verb: p.slip, detail: fmt(p.slipDetail, { city: d.def.city }) });
  };
  return (
    <Sheet title={p.title} onClose={onClose}>
      <h3 class="tour-ask">{fmt(p.ask, { city: d.def.city })}</h3>
      <p class="tour-small">{fmt(p.where, { day: tt.days[d.def.day], week: d.week, venue: d.def.venue })}</p>
      <Boxes rows={[
        [p.fee, money(rules.pull.fee)], [p.hype, `\u2212${rules.pull.hype}`],
        [p.stamina, fmt(p.each, { n: pullStamina(state, { tour: rules, band: rulesForState(state).band }) })],
      ]} />
      <p class="tour-small">{p.after}</p>
      {why === 'noCash' && <p class="why">{fmt(p.noCash, { fee: money(rules.pull.fee) })}</p>}
      <div class="rm-sheet__foot tour-foot">
        <button type="button" class="btn" onClick={onClose}>{p.keep}</button>
        <button type="button" class="btn primary rm-sheet__main" disabled={why !== null} onClick={pull}>{p.go}</button>
      </div>
    </Sheet>
  );
}

// ---- Booking a leg ----

/** "10 and 11", or "10, 11 and 12" */
const weekList = (from: number, n: number): string => {
  const all = Array.from({ length: n }, (_, i) => String(from + i));
  return all.length === 1 ? all[0] : `${all.slice(0, -1).join(', ')} ${tt.and} ${all[all.length - 1]}`;
};

function roomHint(f: RoomForecast, skill: number): string {
  const h = tt.hints;
  const vars = { room: roomName(f.room.id).one, needs: f.room.needs, skill: Math.round(skill) };
  if (f.fit === 'no') return fmt(f.room.id === 'club' ? h.noClub : h.no, vars);
  if (f.fit === 'just') return fmt(h.just, vars);
  return fmt(f.room.id === 'club' ? h.easyClub : h.easy, vars);
}

/** The full screen for booking the next leg (design screens 15 and 16). Everything on it follows the choices as they change. */
export function BookLeg({ state, store, rules, onClose, onHireCrew }: { state: GameState; store: Store; rules: TourRules; onClose: () => void; onHireCrew: () => void }) {
  const level = rulesForState(state);
  const both = { tour: rules, gigs: level.gigs };
  const b = tt.book;
  const def: TourLegDef | undefined = nextLeg(state, rules);
  const weeks = startWeeks(state, rules);
  const latest = latestStart(state, rules);
  const rooms = roomForecasts(state, both);
  const fits = rooms.filter((r) => r.fit !== 'no');
  const [start, setStart] = useState(weeks[0]);
  const [room, setRoom] = useState<TourRoomId>((fits[fits.length - 1] ?? rooms[0])?.room.id ?? 'club');
  const [pace, setPace] = useState(rules.paces[0]);
  // a new screen starts at its top, wherever the tab was scrolled to
  const top = useRef<HTMLElement>(null);
  useLayoutEffect(() => { top.current?.closest('.screen')?.scrollTo(0, 0); }, []);
  if (!def) return null;
  const plan: LegPlan = { start, room, pace };
  const why = legRefusal(state, plan, rules);
  const clashes = legClashes(state, start, rules);
  const skill = tourSkill(state, rules);
  const noCrew = !!rules.crew && !state.crew?.length;   // g61
  const chosen = rooms.find((r) => r.room.id === room)!;
  const shows = legStops(def, start, pace).length;
  const cost = money(travelCost(state, def, rules));
  const [low, high] = [roundly(chosen.low * shows), roundly(chosen.high * shows)];
  const range = low === high ? money(low) : fmt(b.range, { low: money(low), high: money(high) });
  const place = (x: Booking): string => venueById(level.gigs, x.venueId ?? '')?.name ?? '';
  const reason = why === 'clash' ? fmt(b.why.clash, { venue: place(clashes[0]) }) : why ? fmt((rules.stopAnywhere ? (own.why as Record<string, string>)[why] : undefined) ?? (b.why as Record<string, string>)[why] ?? why, { cash: money(state.cash), cost, week: latest }) : '';

  const cancel = (x: Booking) => {
    store.dispatch({ type: 'cancelGig', args: { bookingId: x.id } });
    store.announce({ verb: b.cancelled, detail: fmt(b.cancelledDetail, { venue: place(x), week: x.week }) });
  };
  const book = () => {
    if (bookLeg(state, plan, both).error) return;
    store.dispatch({ type: 'bookLeg', args: plan });
    onClose();
    store.announce({ verb: en.slip.verbs.booked, detail: fmt(b.done, { leg: def.name, week: start }) });
  };
  const chips = <T extends number>(label: string, items: readonly T[], on: T, set: (x: T) => void, text: (x: T) => string, off?: (x: T) => boolean) => (
    <div class="tour-chips" role="group" aria-label={label}>
      {items.map((x) => <button type="button" key={x} class="tour-chip" aria-pressed={x === on} disabled={off?.(x)} onClick={() => set(x)}>{text(x)}</button>)}
    </div>
  );

  return (
    <section class="gigs-screen band-screen book-leg" ref={top}>
      <div>
        <p class="rm-label">{fmt(rules.stopAnywhere ? (rules.actions === 1 ? own.book : own.bookMany) : rules.actions === 1 ? b.leg : b.legMany, { n: rules.legs.indexOf(def) + 1, of: rules.legs.length, actions: rules.actions })}</p>
        <h1 class="stamp book-leg__title">{fmt(tt.bookLeg, { leg: def.name })}</h1>
      </div>

      <section class="book-leg__part">
        <h2 class="tour-sub">{b.when}</h2>
        {chips(b.when, weeks, start, setStart, (w) => fmt(en.status.weekShort, { week: w }), (w) => w > latest)}
        <p class="tour-small">{def.weeks === 1 ? b.awayOne : b.away} <b>{weekList(start, def.weeks)}</b>. {fmt(b.home, { week: start + def.weeks })}</p>
      </section>

      {clashes.map((x) => (
        <div class="fc fc--bad" key={x.id}>
          <p class="clash"><span class="clash__mark">{b.clash}</span><span><b>{fmt(b.clashGig, { venue: place(x), week: x.week })}</b> {b.clashText}</span></p>
          <button type="button" class="btn" onClick={() => cancel(x)}>{fmt(b.cancel, { venue: place(x) })}</button>
        </div>
      ))}

      <section class="book-leg__part">
        <h2 class="tour-sub">{b.where}</h2>
        <div class="lesson-choices tour-rooms" role="radiogroup" aria-label={b.sizeLabel}>
          {rooms.map((f) => (
            <button type="button" key={f.room.id} class="choice-row rm-choice--cost" role="radio" aria-checked={f.room.id === room} onClick={() => setRoom(f.room.id)}>
              <span class="lesson-radio" aria-hidden="true" />
              <span class="choice-title">{fmt(b.room, { rooms: roomName(f.room.id).many, n: f.room.capacity.toLocaleString('en-GB') })}</span>
              <span class="rm-choice__cost"><span class="tour-k">{short(f.night)}</span><small>{b.aNight}</small></span>
              <span class="choice-hint">{roomHint(f, skill)}</span>
            </button>
          ))}
        </div>
      </section>

      <section class="book-leg__part">
        <h2 class="tour-sub">{b.pace}</h2>
        {chips(b.pace, rules.paces, pace, setPace, (n) => fmt(n === 1 ? b.paceOne : b.paceMany, { n }))}
      </section>

      {noCrew ? (
        <div class="fc fc--none">
          <span class="rm-tag">{en.crew.book.tag}</span>
          <h3>{en.crew.book.title}</h3>
          <p class="tour-small">{en.crew.book.text}</p>
          <button type="button" class="btn primary" onClick={onHireCrew}>{en.crew.book.button}</button>
          <p class="tour-note">{en.crew.book.note}</p>
        </div>
      ) : (<>
      <div class="fc">
        <h3>{b.before}</h3>
        <dl class="fc-rows">
          <div><dt>{b.upFront}</dt><dd>{fmt(b.travel, { cost })}</dd></div>
          <div><dt>{b.shows}</dt><dd>{fmt(b.showsLine, { n: shows, word: word(pace) })}</dd></div>
          <div><dt>{b.takings}</dt><dd>{chosen.fit === 'no' ? fmt(b.beforeRefunds, { range }) : range}</dd></div>
          <div><dt>{b.good}</dt><dd class={chosen.fit === 'no' ? 'loss' : undefined}>
            {fmt(b.fit[chosen.fit], { skill: Math.round(skill), needs: chosen.room.needs, from: rules.refund.from, all: rules.refund.all })}
          </dd></div>
        </dl>
      </div>

      <div class="fc">
        <h3>{tt.tired.byLast}</h3>
        <TiredRows state={state} rows={tiredForecast(state, { tour: rules, band: level.band }, plan)} rules={rules} home={start + def.weeks} />
        {rules.crew && hasCrew(state, 'manager') && <p class="tour-note">{fmt(en.crew.forecast, { pct: Math.round(rules.crew.manager.lessTired * 100) })}</p>}
      </div>
      </>)}

      {why && <p class="tour-why"><b>{b.cantYet}</b> {reason}</p>}
      <ActionBar>
        <button type="button" class="btn rm-actionbar__back" onClick={onClose}>{b.back}</button>
        <button type="button" class="btn primary rm-actionbar__main" disabled={why !== null} onClick={book}>{fmt(b.go, { leg: def.name, cost })}</button>
      </ActionBar>
    </section>
  );
}
