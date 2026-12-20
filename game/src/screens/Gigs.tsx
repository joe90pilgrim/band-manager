// Gigs.tsx -- the Gigs tab (SPEC-gameplay.md section 4.4): venues with their style badge, the crowd and
// payout to expect, booking a date and a ticket price, and the gig reports once the night has been played.
//
// Rules live in sim/gigs.ts; this screen only asks for them. There is no audio at gigs. It shares the Band
// tab's game store until the new-game flow (g10) passes the real one in.

import { useState } from 'preact/hooks';
import en from '../content/en.json';
import tuning from '../content/tuning.json';
import scenario from '../content/scenarios/first-steps.json';
import { defaultStore } from './Band';
import type { Store } from '../state/store';
import type { GameState } from '../state/types';
import { Sections, type SectionDef } from '../components/Section';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import { PlanStrip } from '../components/PlanStrip';
import { VenueCard } from '../components/VenueCard';
import { GigReport } from '../components/GigReport';
import { fmt, money, styleName } from '../components/MemberCard';
import {
  bookGig, bookRefusal, forecast, leadSong, openVenues, playedGigs, upcomingGigs, venueById,
  type GigRefusal, type GigVenue,
} from '../sim/gigs';
import { rulesForState } from '../sim/difficulty';
import './band.css';
import './studio.css';
import './release.css';
import './gigs.css';

const refusalText = (e: GigRefusal): string => (en.gigs.refusal as Record<string, string>)[e] ?? e;
const REPORTS_SHOWN = 3;


const dateLabel = (state: GameState, week: number): string =>
  week === state.week ? fmt(en.gigs.dateThis, { week }) : fmt(en.gigs.dateLater, { week });

export function Gigs({ store = defaultStore }: { store?: Store } = {}) {
  const state: GameState = store.state.value;
  // g13a: venue fees as this game's level sets them, so the forecast matches what the gig pays
  const rules = rulesForState(state).gigs;
  const [note, setNote] = useState('');
  const [date, setDate] = useState<number | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});

  // A date picked in an earlier week falls back to this week.
  const week = date !== null && date >= state.week && date <= state.week + rules.bookAheadWeeks ? date : state.week;
  const weeks = Array.from({ length: rules.bookAheadWeeks + 1 }, (_, i) => state.week + i);
  const priceOf = (v: GigVenue): number => prices[v.id] ?? rules.tiers[v.tier].fairPrice;

  const lead = leadSong(state);
  const venueName = (id: string): string => venueById(rules, id)?.name ?? id;
  const members = state.band.members;
  const upcoming = upcomingGigs(state);
  const reports = playedGigs(state).slice(0, REPORTS_SHOWN);

  function book(v: GigVenue) {
    const res = bookGig(state, { venueId: v.id, week, price: priceOf(v) }, rules);
    if (res.error) { setNote(refusalText(res.error)); return; }
    store.replace(res.state);
    setNote('');
    store.announce({ verb: en.slip.verbs.booked, detail: fmt(en.gigs.done.booked, { venue: v.name, week }) });
  }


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
        {openVenues(rules).map((v) => {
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
                  {dry && <span class="why">{refusalText(dry)}</span>}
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
    { id: 'gigs', system: 'localGigs', title: en.sections.gigs.title, summary: en.sections.gigs.summary, body: gigsBody },
  ];

  return (
    <section class="gigs-screen band-screen">
      <h1 class="stamp">{en.screens.gigs.title}</h1>

      <div class="band-summary">
        <div class="stat-line"><span>{en.gigs.cash}</span><strong>{money(state.cash)}</strong></div>
        <div class="stat-line"><span>{en.gigs.hype}</span><strong>{Math.round(state.band.hype)}</strong></div>
        <div class="stat-line"><span>{en.gigs.actionsLeft}</span><strong>{state.actionsLeft.gigs}</strong></div>
      </div>

      <PlanStrip lines={upcoming.map((b) => fmt(en.plan.gig, { venue: venueName(b.venueId ?? ''), week: b.week }))} />

      {note && <p class="note" role="status">{note}</p>}

      <Sections defs={sections} unlocked={unlocked} />
    </section>
  );
}
