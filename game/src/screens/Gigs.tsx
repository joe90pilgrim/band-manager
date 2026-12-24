// Gigs.tsx -- the Gigs tab (SPEC-gameplay.md section 4.4): venues with their style badge, the crowd and
// payout to expect, booking a date and a ticket price, and the gig reports once the night has been played.
//
// Rules live in sim/gigs.ts; this screen only asks for them. There is no audio at gigs. It shares the Band
// tab's game store until the new-game flow (g10) passes the real one in.

import { useState } from 'preact/hooks';
import en from '../content/en.json';
import tuning from '../content/tuning.json';
import scenario from '../content/scenarios/first-steps.json';
import { defaultStore, NoBandNote, noBandYet } from './Band';
import type { Store } from '../state/store';
import type { FestivalSlotId, GameState } from '../state/types';
import { Sections, type SectionDef } from '../components/Section';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import { PlanStrip } from '../components/PlanStrip';
import { VenueCard } from '../components/VenueCard';
import { BookLeg, ClosedNote, OnTheRoad, OnTourStrip, TabTitle, TourHome, tourHeading, tourSummary, whereTape } from '../components/Tour';
import { GigReport } from '../components/GigReport';
import { fmt, money, styleName } from '../components/MemberCard';
import {
  bookGig, bookRefusal, forecast, leadSong, listedVenues, playedGigs, upcomingGigs, venueById,
  type GigRefusal, type GigVenue,
} from '../sim/gigs';
import { rulesForState } from '../sim/difficulty';
import { dateForWeek, formatDate } from '../sim/calendar';
import { isOnTour } from '../sim/tour';
import {
  FESTIVAL_RULES, SLOT_IDS, anyChance, applicationFor, applyRefusal, chanceWord, festivalBooking, festivalDefs, festivalOn, festivalScore,
  festivalStatus, festivalWords, festivalsIn, lookParts, seasonWeeks, slotChance,
  type FestivalDef, type FestivalRefusal, type LookPart,
} from '../sim/festivals';
import { MERCH_RULES, orderCost, orderMerch, orderRefusal, rangeById, stockLeft, weeklyGuess, type MerchRefusal } from '../sim/merch';
import './band.css';
import './studio.css';
import './release.css';
import './gigs.css';

const refusalText = (e: GigRefusal, when = ''): string => fmt((en.gigs.refusal as Record<string, string>)[e] ?? e, { when });

/** g52: when a seasonal venue opens: its date on a level with a calendar ("Opens 16 Nov"), otherwise its week. */
function opensText(state: GameState, v: GigVenue): string {
  const calendar = scenarioById(state.scenarioId)?.calendar;
  const week = v.fromWeek ?? state.week;
  return calendar ? fmt(en.gigs.opens, { when: formatDate(dateForWeek(calendar, week), en.status.months) }) : fmt(en.gigs.opensWeek, { week });
}
const REPORTS_SHOWN = 3;
const mt = en.merch;
type RangeText = { tier: string; item: string; line: string };
const rangeText = (id: string): RangeText => (mt.ranges as Record<string, RangeText>)[id] ?? { tier: id, item: id, line: '' };
const merchRefusalText = (e: MerchRefusal): string => (mt.refusal as Record<string, string>)[e] ?? e;


const ft = en.festivals;
const slotName = (id: FestivalSlotId): string => ft.slots[id];
const slotWord = (id: FestivalSlotId): string => ft.slotWord[id];
const festivalRefusalText = (e: FestivalRefusal): string => (ft.refusal as Record<string, string>)[e] ?? e;
type LookText = { name: string; want: string; short: string; help: string; none?: string };
const lookText = (k: LookPart['key']): LookText => ft[k] as LookText;

/** "hype 50+", "a top 20 single" or "average 6 out of 10" */
const wantText = (p: LookPart): string => fmt(lookText(p.key).want, { n: p.want });
/** the band's own figure, or the word for "none yet" */
const valueText = (p: LookPart): string => p.value === null ? (lookText(p.key).none ?? '–') : fmt(ft.figure[p.key], { n: p.key === 'reviews' ? p.value.toFixed(1) : Math.round(p.value) });

const dateLabel = (state: GameState, week: number): string =>
  week === state.week ? fmt(en.gigs.dateThis, { week }) : fmt(en.gigs.dateLater, { week });

/** The Festivals section on the Live tab (design/g31 screens 07 and 08). */
function FestivalsBody({ state, store, setNote }: { state: GameState; store: Store; setNote: (s: string) => void }) {
  const defs = festivalDefs(state);
  const firstOpen = defs.find((d) => festivalStatus(state, d) === 'open')?.id ?? null;
  const [openId, setOpenId] = useState<string | null>(null);
  const [asks, setAsks] = useState<Record<string, FestivalSlotId>>({});
  const showing = openId !== null && defs.some((d) => d.id === openId && festivalStatus(state, d) === 'open') ? openId : firstOpen;

  function apply(d: FestivalDef, slot: FestivalSlotId) {
    const why = applyRefusal(state, { festivalId: d.id, slot });
    if (why) { setNote(festivalRefusalText(why)); return; }
    store.dispatch({ type: 'applyToFestival', args: { festivalId: d.id, slot } });
    setNote('');
    store.announce({
      verb: en.slip.verbs.applied,
      detail: fmt(ft.slip.applied, { festival: festivalWords(state, d).name, slot: slotWord(slot), week: d.answers }),
      undo: () => store.dispatch({ type: 'withdrawFestival', args: { festivalId: d.id } }),
    });
  }

  function withdraw(d: FestivalDef) {
    store.dispatch({ type: 'withdrawFestival', args: { festivalId: d.id } });
    store.announce({ verb: en.slip.verbs.withdrawn, detail: fmt(ft.slip.withdrawn, { festival: festivalWords(state, d).name }) });
  }

  return (
    <div class="festival-list">
      {defs.map((d) => {
        const words = festivalWords(state, d);
        const status = festivalStatus(state, d);
        const app = applicationFor(state, d.id);
        const booking = festivalBooking(state, d.id);
        const slot = booking?.festival?.slot ?? app?.answer?.slot ?? null;
        const where = fmt(ft.weekPlace, { week: d.week, place: words.place });
        const looks = lookParts(state, d);

        if (status === 'declined' || status === 'closed') {
          return (
            <section class="festival-card rm-card--away" key={d.id} aria-label={words.name}>
              <div class="festival-top">
                <div class="festival-id"><h3 class="festival-name">{words.name}</h3><p class="festival-where">{where}</p></div>
                <span class="feud-tag">{status === 'declined' ? ft.turnedDown : ft.closedTag}</span>
              </div>
              <p class="festival-line">
                {status === 'closed' ? fmt(ft.closedLine, { week: d.closes })
                  : app?.answer?.reason === 'cheek' ? ft.cheekReason : ft.lowReason}
              </p>
            </section>
          );
        }

        if (status === 'waiting') {
          return (
            <section class="festival-card" key={d.id} aria-label={words.name}>
              <div class="festival-top">
                <div class="festival-id"><h3 class="festival-name">{words.name}</h3><p class="festival-where">{where}</p></div>
                <span class="feud-tape feud-tape--outline">{ft.waiting}</span>
              </div>
              <p class="festival-line">{fmt(ft.waitingLine, { slot: slotWord(app!.slot), week: d.answers })}</p>
              <div class="festival-actions">
                <span class="festival-hint">{ft.withdrawNote}</span>
                <button type="button" class="btn big" aria-label={fmt(ft.withdrawLabel, { festival: words.name })} onClick={() => withdraw(d)}>{ft.withdraw}</button>
              </div>
            </section>
          );
        }

        if (status === 'accepted' || status === 'played') {
          const fee = FESTIVAL_RULES.slots.find((x) => x.id === slot)?.fee ?? 0;
          const fill = booking?.festival?.fillIn === true;
          return (
            <section class="festival-card" key={d.id} aria-label={words.name}>
              <div class="festival-top">
                <div class="festival-id"><h3 class="festival-name">{words.name}</h3><p class="festival-where">{where}</p></div>
                <span class="feud-tape">{status === 'played' ? fmt(ft.playedTape, { slot: slotName(slot!) }) : fill ? ft.fillInTape : ft.accepted}</span>
              </div>
              <div class="away-boxes">
                <div class="away-box"><span>{ft.yourSlot}</span><strong>{slotName(slot!)}</strong></div>
                <div class="away-box"><span>{ft.fee}</span><strong>{money(fee)}</strong></div>
              </div>
              <p class="festival-line">{status === 'played' ? fmt(ft.playedNote, { week: d.week }) : fmt(fill ? ft.fillInNote : ft.onPlan, { week: d.week })}</p>
            </section>
          );
        }

        // open: the full card for the one being looked at, a folded row for the rest
        if (d.id !== showing) {
          const names = looks.filter((p) => p.weight >= 0.3).map((p) => lookText(p.key).short);
          return (
            <section class="festival-card festival-card--folded" key={d.id} aria-label={words.name}>
              <div class="festival-id">
                <h3 class="festival-name">{words.name}</h3>
                <p class="festival-where">{fmt(ft.weekPlace, { week: d.week, place: words.place })}</p>
                <p class="festival-looks">{fmt(ft.looksFolded, { looks: names.join(ft.looksJoiner) })}</p>
                <p class="festival-deadline">{fmt(ft.applyBy, { week: d.closes })}</p>
              </div>
              <button type="button" class="btn primary big" aria-label={fmt(ft.openLabel, { festival: words.name })} onClick={() => setOpenId(d.id)}>{ft.applyMore}</button>
            </section>
          );
        }

        const ask = asks[d.id] ?? 'afternoon';
        const score = festivalScore(state, d);
        const word = chanceWord(anyChance(score, d, ask));
        const weakest = looks.filter((p) => !p.met).sort((a, b) => b.weight * (1 - b.frac) - a.weight * (1 - a.frac))[0];
        const why = applyRefusal(state, { festivalId: d.id, slot: ask });
        const hint = anyChance(score, d, ask) < slotChance(score, d, ask) ? ft.hintCheek
          : weakest ? fmt(ft.hintHelp, { thing: lookText(weakest.key).help }) : ft.hintFine;
        return (
          <section class="festival-card" key={d.id} aria-label={words.name}>
            <div class="festival-top">
              <div class="festival-id"><h3 class="festival-name">{words.name}</h3><p class="festival-where">{where}</p></div>
              <span class="festival-deadline">{fmt(ft.applyBy, { week: d.closes })}</span>
            </div>
            <p class="festival-label">{ft.looksFor}</p>
            <ul class="festival-looklist">
              {looks.map((p) => (
                <li key={p.key} class={p.met ? 'met' : 'unmet'}>
                  <span class="look-mark" role="img" aria-label={p.met ? ft.met : ft.notYet}>{p.met ? '✓' : '✕'}</span>
                  <span class="look-text"><strong>{lookText(p.key).name}</strong> · {wantText(p)}</span>
                  <strong class="look-value">{valueText(p)}</strong>
                </li>
              ))}
            </ul>
            <p class="festival-label" id={`ask-${d.id}`}>{ft.askingFor}</p>
            <div class="festival-slots" role="radiogroup" aria-labelledby={`ask-${d.id}`}>
              {SLOT_IDS.map((id) => (
                <button type="button" key={id} class="festival-slot" role="radio" aria-checked={id === ask} onClick={() => setAsks({ ...asks, [d.id]: id })}>
                  <strong>{slotName(id)}</strong>
                  <span>{(ft.chances as Record<string, string>)[chanceWord(slotChance(score, d, id))]}</span>
                </button>
              ))}
            </div>
            <p class="odds-note festival-odds" aria-live="polite">
              {fmt(ft.odds, { chance: (ft.chances as Record<string, string>)[word], hint, week: d.answers })}
            </p>
            <button type="button" class="btn primary big festival-apply" disabled={why !== null}
              aria-label={fmt(ft.applyLabel, { festival: words.name, slot: slotWord(ask) })} onClick={() => apply(d, ask)}>{ft.apply}</button>
            {why && <p class="why">{festivalRefusalText(why)}</p>}
          </section>
        );
      })}
    </div>
  );
}

export function Gigs({ store = defaultStore, onJump }: { store?: Store; onJump?: (tab: string, section?: string) => void } = {}) {
  const state: GameState = store.state.value;
  // g13a: venue fees as this game's level sets them, so the forecast matches what the gig pays
  const { gigs: rules, tour } = rulesForState(state);
  const away = isOnTour(state);   // g60: they're off round the world, so home gigs are shut
  const [bookingLeg, setBookingLeg] = useState(false);
  const [note, setNote] = useState('');
  const [date, setDate] = useState<number | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [rangeId, setRangeId] = useState<string>(MERCH_RULES.ranges[0].id);
  const [size, setSize] = useState<number>(MERCH_RULES.sizes[1]);

  // A date picked in an earlier week falls back to this week.
  const week = date !== null && date >= state.week && date <= state.week + rules.bookAheadWeeks ? date : state.week;
  const weeks = Array.from({ length: rules.bookAheadWeeks + 1 }, (_, i) => state.week + i);
  const priceOf = (v: GigVenue): number => prices[v.id] ?? rules.tiers[v.tier].fairPrice;

  const lead = leadSong(state);
  const venueName = (id: string): string => venueById(rules, id)?.name ?? id;
  const members = state.band.members;
  const upcoming = upcomingGigs(state).filter((b) => !b.tour);   // g60: tour dates have a list of their own
  const reports = playedGigs(state).slice(0, REPORTS_SHOWN);

  function book(v: GigVenue) {
    const res = bookGig(state, { venueId: v.id, week, price: priceOf(v) }, rules);
    if (res.error) { setNote(refusalText(res.error)); return; }
    store.replace(res.state);
    setNote('');
    store.announce({ verb: en.slip.verbs.booked, detail: fmt(en.gigs.done.booked, { venue: v.name, week }) });
  }


  // ---- Merch (g29) ----
  const merch = state.merch;
  const left = stockLeft(state);
  const chosen = rangeById(rangeId) ?? MERCH_RULES.ranges[0];
  const chosenText = rangeText(chosen.id);
  const orderDry = orderRefusal(state, { rangeId: chosen.id, size });
  const leftText = merch ? rangeText(merch.rangeId) : null;
  const pct = merch && merch.ordered > 0 ? Math.round((left / merch.ordered) * 100) : 0;

  function order() {
    const res = orderMerch(state, { rangeId: chosen.id, size });
    if (res.error) return;
    store.replace(res.state);
    store.announce({ verb: mt.slip, detail: fmt(mt.done, { n: size.toLocaleString('en-GB'), item: chosenText.item, cost: money(orderCost(chosen, size)) }) });
  }

  const merchBody = (
    <div class="merch-card">
      <div class="stock-card">
        <h3 class="merch-title">{mt.stockHeading}</h3>
        {merch && leftText ? (
          <>
            <p class="stock-count"><span>{mt.stockLeft}</span> <strong>{fmt(mt.stockOf, { left: left.toLocaleString('en-GB'), ordered: merch.ordered.toLocaleString('en-GB') })}</strong> {leftText.item}</p>
            <div class="bar" role="progressbar" aria-label={mt.barLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><span style={{ width: `${pct}%` }} /></div>
            <p class="merch-note">
              {merch.sold === 0 ? mt.soldNone
                : left === 0 ? fmt(mt.soldOut, { n: merch.sold.toLocaleString('en-GB'), money: money(merch.earned) })
                : fmt(mt.soldLine, { n: merch.sold.toLocaleString('en-GB'), money: money(merch.earned), rate: weeklyGuess(state) })}
            </p>
          </>
        ) : <p class="merch-note">{mt.noStock}</p>}
      </div>

      <h3 class="merch-title" id="merch-range-label">{mt.newOrder}</h3>
      <div class="range-list" role="radiogroup" aria-labelledby="merch-range-label">
        {MERCH_RULES.ranges.map((r) => {
          const text = rangeText(r.id);
          return (
            <button type="button" key={r.id} class="range-row" role="radio" aria-checked={r.id === chosen.id} onClick={() => setRangeId(r.id)}>
              <span class="range-main">
                <span class="range-name">{text.tier} · {text.item}</span>
                <span class="range-line">{text.line}</span>
              </span>
              <span class="range-price">{fmt(mt.unit, { cost: money(r.cost), price: money(r.price) })}</span>
            </button>
          );
        })}
      </div>

      <p class="merch-label" id="merch-size-label">{mt.sizesLabel}</p>
      <div class="size-chips" role="radiogroup" aria-labelledby="merch-size-label">
        {MERCH_RULES.sizes.map((n) => (
          <button type="button" key={n} class="size-chip" role="radio" aria-checked={n === size} onClick={() => setSize(n)}>{n.toLocaleString('en-GB')}</button>
        ))}
      </div>

      <p class="merch-cost" aria-live="polite">
        {fmt(mt.costLine, { cost: money(orderCost(chosen, size)) })}
        {left > 0 && leftText && <> {fmt(mt.writeOff, { left: left.toLocaleString('en-GB'), item: leftText.item })}</>}
      </p>
      <button type="button" class="btn primary big merch-order" disabled={orderDry !== null}
        aria-label={fmt(mt.orderLabel, { n: size.toLocaleString('en-GB'), item: chosenText.item })} onClick={order}>{mt.order}</button>
      {orderDry && <p class="why">{merchRefusalText(orderDry)}</p>}
    </div>
  );

  const season = seasonWeeks(state);
  const unlocked = (scenarioById(state.scenarioId) ?? FIRST_SCENARIO).unlockedSystems;
  const gigsBody = (
    <>
      <div class="panel" aria-label={en.gigs.leadHeading}>
        <h2 class="section">{en.gigs.leadHeading}</h2>
        {lead
          ? <p class="set-line">{fmt(en.gigs.leadLine, { title: lead.song.title, style: styleName(lead.song.style) })}</p>
          : <p class="set-line">{en.gigs.noSong}</p>}
        {state.band.members.some((m) => m.resting) && <p class="why">{en.gigs.restingWarning}</p>}
      </div>

      <h2 class="section spaced">{en.gigs.dateHeading}</h2>
      <div class="date-row" role="radiogroup" aria-label={en.gigs.dateHeading}>
        {weeks.map((w) => (
          <label class={`date-chip${w === week ? ' on' : ''}`} key={w}>
            <input type="radio" name="gig-date" value={w} checked={w === week} onChange={() => setDate(w)}
              aria-label={dateLabel(state, w)} />
            <span>{dateLabel(state, w)}</span>
          </label>
        ))}
      </div>

      <h2 class="section spaced">{en.gigs.venuesHeading}</h2>
      <div class="venue-list">
        {listedVenues(state.week, rules).map((v) => {
          const price = priceOf(v);
          const dry = bookRefusal(state, { venueId: v.id, week, price }, rules);
          // said on the card itself: the note at the top is usually scrolled out of sight by now
          const bookedHere = upcoming.filter((b) => b.venueId === v.id);
          return (
            <VenueCard key={v.id} venue={v} forecast={forecast(state, v, price, rules)} price={price}
              priceMin={rules.price.min} priceMax={rules.price.max} priceStep={rules.price.step}
              onPrice={(p) => setPrices({ ...prices, [v.id]: p })}
              actions={(
                <>
                  <button type="button" class="btn primary big" disabled={dry !== null}
                    aria-label={fmt(en.gigs.bookLabel, { venue: v.name, week })} onClick={() => book(v)}>
                    {en.gigs.book}
                  </button>
                  {dry && <span class="why">{refusalText(dry, dry === 'notOpenYet' ? opensText(state, v) : '')}</span>}
                  {bookedHere.map((b) => (
                    <p class="booked-here" key={b.id}>{fmt(en.gigs.done.booked, { venue: v.name, week: b.week })}</p>
                  ))}
                </>
              )} />
          );
        })}
      </div>

      <h2 class="section spaced">{en.gigs.reportsHeading}</h2>
      {reports.length === 0 && <p class="blurb">{en.gigs.noReports}</p>}
      <div class="report-list">
        {reports.map((b) => (
          <GigReport key={b.id} result={b.result!} venueName={venueName(b.venueId ?? '')} week={b.week} members={members} />
        ))}
      </div>
    </>
  );
  const sections: SectionDef[] = [
    ...(tour ? [{
      id: 'tours', system: 'tours', title: tourHeading(state, tour), chip: en.tour.chip, summary: tourSummary(state, tour),
      above: <OnTourStrip state={state} rules={tour} />,
      body: away ? <OnTheRoad state={state} store={store} rules={tour} onBook={() => setBookingLeg(true)} />
        : <TourHome state={state} rules={tour} onBook={() => setBookingLeg(true)} />,
    }] : []),
    away
      ? { id: 'gigs', system: 'localGigs', title: en.tour.homeGigs.title, chip: en.sections.gigs.title, summary: en.tour.homeGigs.summary, body: <ClosedNote state={state} title={en.tour.homeGigs.off} line={en.tour.homeGigs.line} /> }
      : { id: 'gigs', system: 'localGigs', title: en.sections.gigs.title, summary: en.sections.gigs.summary, body: gigsBody },
    {
      id: 'merch', system: 'merch', title: en.sections.merch.title,
      summary: merch && merch.stock > 0 ? fmt(mt.leftSummary, { n: left.toLocaleString('en-GB') }) : en.sections.merch.summary,
      body: merchBody,
    },
    ...(festivalOn(state) && season ? [{
      id: 'festivals', system: 'festivals', title: en.sections.festivals.title,
      summary: fmt(festivalsIn(state) > 0 ? ft.season : ft.seasonNone, { from: season.from, to: season.to, n: festivalsIn(state) }),
      body: <FestivalsBody state={state} store={store} setNote={setNote} />,
    }] : []),
  ];

  // g64: nobody to play: just the closed note
  if (noBandYet(state)) {
    return (
      <section class="gigs-screen band-screen">
        <TabTitle title={en.screens.gigs.title} state={state} aside={<span class="rm-label">{en.noBand.aside}</span>} />
        <NoBandNote tab="gigs" onJump={onJump} />
      </section>
    );
  }

  if (tour && bookingLeg) return <BookLeg state={state} store={store} rules={tour} onClose={() => setBookingLeg(false)} onHireCrew={() => onJump?.('band', 'crew')} />;

  return (
    <section class="gigs-screen band-screen">
      {tour ? <TabTitle title={en.screens.gigs.title} state={state} aside={whereTape(state, tour)} /> : <h1 class="stamp">{en.screens.gigs.title}</h1>}

      {!tour && (
        <div class="band-summary">
          <div class="stat-line"><span>{en.gigs.cash}</span><strong>{money(state.cash)}</strong></div>
          <div class="stat-line"><span>{en.gigs.hype}</span><strong>{Math.round(state.band.hype)}</strong></div>
          <div class="stat-line"><span>{en.gigs.actionsLeft}</span><strong>{state.actionsLeft.gigs}</strong></div>
        </div>
      )}

      <PlanStrip lines={upcoming.map((b) => (b.festival
        ? fmt(en.plan.festival, { name: venueName(b.venueId ?? ''), week: b.week, slot: slotWord(b.festival.slot) })
        : fmt(en.plan.gig, { venue: venueName(b.venueId ?? ''), week: b.week })))} />

      {note && <p class="note" role="status">{note}</p>}

      <Sections defs={sections} unlocked={unlocked} />
    </section>
  );
}
