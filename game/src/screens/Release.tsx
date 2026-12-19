// Release.tsx -- the Release tab (SPEC-gameplay.md section 4.3, without the cover designer): pitch a
// recording to the labels, read the offers, sign one, and put a single out.
//
// Rules live in sim/labels.ts and sim/release.ts and sound goes through audio/preview.ts; this screen only
// asks for them. It shares the Band tab's game store until the new-game flow (g10) passes the real one in.

import { useEffect, useRef, useState } from 'preact/hooks';
import en from '../content/en.json';
import tuning from '../content/tuning.json';
import scenario from '../content/scenarios/first-steps.json';
import { defaultStore } from './Band';
import type { Store } from '../state/store';
import type { GameState, LabelOffer, RecordingInfo } from '../state/types';
import { SongCard } from '../components/SongCard';
import { ChartTable } from '../components/ChartTable';
import { OfferCard, percent } from '../components/OfferCard';
import { fmt, money } from '../components/MemberCard';
import {
  LABEL_RULES, isPitched, openOffers, pitchRecording, pitchRefusal, releaseActionsLeft, respondPromo, signOffer, signRefusal,
} from '../sim/labels';
import {
  RELEASE_RULES, isSelfRelease, releasePhase, scheduleRelease, scheduleRefusal, termsFor, weekOnSale,
} from '../sim/release';
import { bookPromo, promoOptions, PROMO_RULES, type PromoOption } from '../sim/promo';
import { STUDIO_RULES, songById } from '../sim/studio';
import {
  onStatus, playRecording, stopPreview, unlock, type AudioStatus, type PreviewHandle,
} from '../audio/preview';
import './band.css';
import './studio.css';
import './release.css';

const refusalText = (e: string): string => (en.release.refusal as Record<string, string>)[e] ?? (en.promo.refusal as Record<string, string>)[e] ?? e;
const labelName = (id: string): string => LABEL_RULES.names[id] ?? en.release.selfReleased;
const labelInfo = (id: string) => en.labels.find((l) => l.id === id);
const PREVIEW_SECONDS = 60;


function bylineFor(s: GameState, songId: string): string {
  if (s.songInfo?.[songId]?.source === 'original') return en.studio.bandOriginal;
  const entry = STUDIO_RULES.catalogue.find((c) => c.id === songId);
  return entry ? fmt(en.studio.by, { writer: entry.writer }) : '';
}

function Scores(p: { info: RecordingInfo }) {
  return (
    <dl class="scores">
      <div><dt>{en.studio.score.technical}</dt><dd>{p.info.technicalScore.toFixed(1)}</dd></div>
      <div><dt>{en.studio.score.production}</dt><dd>{p.info.productionScore.toFixed(1)}</dd></div>
      <div><dt>{en.studio.score.hit}</dt><dd>{p.info.hitPotential}</dd></div>
    </dl>
  );
}

const leadText = (n: number): string => (n === 1 ? en.release.leadOne : fmt(en.release.leadMany, { n }));

export function Release({ store = defaultStore }: { store?: Store } = {}) {
  const state: GameState = store.state.value;
  const [note, setNote] = useState('');
  const [schedulingId, setSchedulingId] = useState<string | null>(null);
  const [lead, setLead] = useState<number>(RELEASE_RULES.lead.min);
  const [audio, setAudio] = useState<AudioStatus>('ready');
  const [demo, setDemo] = useState(false);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const handle = useRef<PreviewHandle | null>(null);
  const unlocked = useRef(false);

  useEffect(() => onStatus((s) => {
    setAudio(s);
    if (s === 'loading') setDemo(false);
    if (s === 'fallback') setDemo(true);
  }), []);
  useEffect(() => () => stopPreview(), []);

  /** Runs a release action: on success stores the new state and says what happened, otherwise says why not. */
  function run(res: { state: GameState; error: string | null }, done: () => string, then?: () => void) {
    if (res.error) { setNote(refusalText(res.error)); return; }
    store.replace(res.state);
    setNote(done());
    then?.();
  }

  /** Starts (or, tapped again, stops) one sound. Never waits on audio before the UI updates. */
  function play(key: string, go: () => Promise<PreviewHandle>) {
    unlock();
    if (playingKey === key) { stopPreview(); setPlayingKey(null); handle.current = null; return; }
    setPlayingKey(key);
    void go().then((h) => {
      handle.current = h;
      void h.ended.then(() => {
        setPlayingKey((k) => (k === key ? null : k));
        if (handle.current === h) handle.current = null;
      });
    });
  }

  const recordingTitle = (recordingId: string): string => {
    const info = state.recordingInfo?.[recordingId];
    return songById(state, info?.songId ?? '')?.title ?? recordingId;
  };

  function playButton(recordingId: string) {
    const info = state.recordingInfo?.[recordingId];
    const rec = state.recordings.find((r) => r.id === recordingId);
    const song = songById(state, info?.songId ?? '');
    if (!info || !rec || !song) return null;
    const key = `rec:${recordingId}`;
    const on = playingKey === key;
    return (
      <button type="button" class="btn" aria-pressed={on} aria-label={fmt(on ? en.release.stopLabel : en.release.playLabel, { title: song.title })}
        onClick={() => play(key, () => playRecording(song, rec, { mixLevels: info.mixLevels, maxSeconds: PREVIEW_SECONDS }))}>
        {on ? en.release.stop : en.release.play}
      </button>
    );
  }

  const week = state.week;
  const actionsLeft = releaseActionsLeft(state);
  const offers = openOffers(state);
  const maxAdvance = offers.reduce((m, o) => Math.max(m, o.advanceCash), 0);
  const rejections = (state.rejections ?? []).filter((r) => r.fromWeek <= week && week <= r.expiresWeek);
  const deal = state.labelDeal;

  // Recordings that haven't gone out yet, and the singles that have (or are about to)
  const ready = state.recordings
    .map((rec) => ({ rec, info: state.recordingInfo?.[rec.id] }))
    .filter((x): x is { rec: typeof x.rec; info: RecordingInfo } => !!x.info && !state.releases.some((r) => r.recordingIds.includes(x.rec.id)));
  const singles = [...state.releases].reverse();
  const promoChoices = promoOptions(state);

  // ---- Scheduling panel ----
  const scheduling = schedulingId ? ready.find((x) => x.rec.id === schedulingId) : undefined;
  let schedulePanel = null;
  if (scheduling) {
    const title = recordingTitle(scheduling.rec.id);
    const terms = termsFor(state, scheduling.rec.id);
    const dry = scheduleRefusal(state, { recordingId: scheduling.rec.id, leadWeeks: lead });
    const leads: number[] = [];
    for (let n = RELEASE_RULES.lead.min; n <= RELEASE_RULES.lead.max; n++) leads.push(n);
    schedulePanel = (
      <div class="panel schedule" aria-label={en.release.scheduleHeading}>
        <h2 class="section">{en.release.scheduleHeading}</h2>
        <p class="panel-sub">{fmt(en.release.scheduleFor, { title })}</p>
        <p class="blurb">
          {isSelfRelease({ labelId: terms.labelId })
            ? en.release.selfTerms
            : fmt(en.release.labelTerms, { label: labelName(terms.labelId), pct: percent(terms.royaltyRate), marketing: terms.marketingSupport })}
        </p>
        <h3 class="sub">{en.release.leadHeading}</h3>
        <div class="tiers lead" role="radiogroup" aria-label={en.release.leadHeading}>
          {leads.map((n) => (
            <label class={`tier-card${lead === n ? ' on' : ''}`} key={n}>
              <input type="radio" name="lead" value={n} checked={lead === n} onChange={() => setLead(n)} aria-label={leadText(n)} />
              <span class="tier-name">{leadText(n)}</span>
              <span class="tier-meta">{fmt(en.release.outInWeek, { week: week + n })}</span>
            </label>
          ))}
        </div>
        <div class="action-row">
          <button type="button" class="btn primary big" disabled={dry !== null}
            onClick={() => run(
              scheduleRelease(state, { recordingId: scheduling.rec.id, leadWeeks: lead }),
              () => fmt(en.release.done.scheduled, { title, week: week + lead }),
              () => setSchedulingId(null),
            )}>
            {en.release.schedule}
          </button>
          <button type="button" class="btn big" onClick={() => setSchedulingId(null)}>{en.release.cancel}</button>
          {dry && <span class="why">{refusalText(dry)}</span>}
        </div>
      </div>
    );
  }

  // ---- Offers ----
  const offerCard = (o: LabelOffer) => {
    const info = labelInfo(o.labelId);
    const why = signRefusal(state, o.id);
    const name = labelName(o.labelId);
    return (
      <OfferCard key={o.id} labelName={name} tier={(LABEL_RULES.labels[o.labelId]?.tier ?? 'indie')}
        personality={info?.personality ?? ''} title={recordingTitle(o.recordingId)}
        advanceCash={o.advanceCash} royaltyRate={o.royaltyRate} marketingSupport={o.marketingSupport}
        maxAdvance={maxAdvance} expiresWeek={o.expiresWeek}
        control={o.creativeControl ? (en.release.controlNote as Record<string, string>)[o.creativeControl] : undefined}
        actions={(
          <>
            <button type="button" class="btn primary big" disabled={why !== null} aria-label={fmt(en.release.signLabel, { label: name })}
              onClick={() => run(signOffer(state, { offerId: o.id }), () => fmt(en.release.done.signed, { label: name, advance: money(o.advanceCash) }))}>
              {en.release.sign}
            </button>
            {why && <span class="why">{refusalText(why)}</span>}
          </>
        )} />
    );
  };


  // ---- Push it yourself (self-released singles only) ----
  const promoPanel = (releaseId: string, title: string, options: PromoOption[]) => {
    if (options.length === 0) return null;
    const rules = PROMO_RULES;
    return (
      <div class="push-it" role="group" aria-label={en.promo.heading}>
        <h4 class="sub">{en.promo.heading}</h4>
        <p class="blurb">{en.promo.blurb}</p>
        {options.map((o) => {
          const meta = o.kind === 'youtube'
            ? fmt(en.promo.youtubeMeta, { cost: money(o.cost), min: rules.youtube.hypeMin, max: rules.youtube.hypeMax })
            : fmt(en.promo.radioMeta, { cost: money(o.cost), min: rules.radio.hypeMin, max: rules.radio.hypeMax, weeks: rules.radio.boostWeeks });
          return (
            <div class="push-row" key={o.kind}>
              <button type="button" class="btn" disabled={o.refusal !== null} data-promo={o.kind}
                aria-label={fmt(o.kind === 'youtube' ? en.promo.youtubeLabel : en.promo.radioLabel, { title })}
                onClick={() => run(bookPromo(state, { kind: o.kind, releaseId }), () => fmt(en.promo.done[o.kind], { title }))}>
                {o.kind === 'youtube' ? en.promo.youtube : en.promo.radio}
              </button>
              <span class="why">{o.refusal === 'alreadyBooked' ? en.promo.booked : o.refusal ? refusalText(o.refusal) : meta}</span>
            </div>
          );
        })}
      </div>
    );
  };

  const noteLine = note && <p class="note" role="status">{note}</p>;

  return (
    <section class="release-screen band-screen" onPointerDown={() => { if (!unlocked.current) { unlocked.current = true; unlock(); } }}>
      <h1 class="stamp">{en.screens.release.title}</h1>

      <div class="band-summary">
        <div class="stat-line"><span>{en.release.cash}</span><strong>{money(state.cash)}</strong></div>
        <div class="stat-line"><span>{en.release.actionsLeft}</span><strong>{actionsLeft}</strong></div>
        <div class="stat-line"><span>{en.status.week}</span><strong>{week}</strong></div>
      </div>

      {noteLine}
      {schedulePanel}

      {/* ---- Offers ---- */}
      <h2 class="section spaced">{en.release.offersHeading}</h2>
      {offers.length === 0 && <p class="blurb">{en.release.noOffers}</p>}
      {offers.map(offerCard)}
      {offers.length > 0 && <p class="blurb">{en.release.selfCut}</p>}
      {rejections.length > 0 && <h3 class="sub">{en.release.rejectedHeading}</h3>}
      {rejections.map((r) => (
        <blockquote class="rejection" key={r.id}>
          <p>{(en.release.rejections as Record<string, string[]>)[r.labelId]?.[r.quoteIndex] ?? ''}</p>
          <footer>
            <span>{labelName(r.labelId)}</span>
            <span class="chip">{(en.release.reason as Record<string, string>)[r.reason]}</span>
            <span class="chip">{recordingTitle(r.recordingId)}</span>
          </footer>
        </blockquote>
      ))}

      {/* ---- This week's promo ---- */}
      {state.promo && (
        <div class="deal-card" aria-label={en.release.promoHeading}>
          <h2 class="section">{en.release.promoHeading}</h2>
          <p class="blurb">{fmt(en.release.promoLine, { label: labelName(state.promo.labelId), stunt: (en.labelPromo as Record<string, string[]>)[state.promo.labelId]?.[state.promo.stuntIndex] ?? '' })}</p>
          <p class="blurb">{fmt(en.release.promoGood, { hype: state.promo.hype, mood: -LABEL_RULES.promoMood.default })}</p>
          <p class="blurb">{fmt(en.release.promoBad, { cost: LABEL_RULES.labels[state.promo.labelId]?.promo?.refuseHype ?? 0 })}</p>
          <div class="action-row">
            <button type="button" class="btn primary big" aria-pressed={state.promo.choice !== 'refuse'}
              onClick={() => run(respondPromo(state, { choice: 'accept' }), () => en.release.done.promoAccepted)}>{en.release.promoDo}</button>
            <button type="button" class="btn big" aria-pressed={state.promo.choice === 'refuse'}
              onClick={() => run(respondPromo(state, { choice: 'refuse' }), () => en.release.done.promoRefused)}>{en.release.promoNo}</button>
          </div>
          {!state.promo.choice && <p class="why">{en.release.promoDefault}</p>}
        </div>
      )}

      {/* ---- Deal ---- */}
      {deal && (
        <div class="deal-card" aria-label={en.release.dealHeading}>
          <h2 class="section">{en.release.dealHeading}</h2>
          <p class="panel-sub"><strong>{labelName(deal.labelId)}</strong></p>
          <p class="blurb">{fmt(en.release.dealLine, { label: labelName(deal.labelId), pct: percent(deal.royaltyRate) })}</p>
          {deal.recordingId && <p class="blurb">{fmt(en.release.dealForSong, { title: recordingTitle(deal.recordingId) })}</p>}
          <p class="blurb">
            {(deal.recouped ?? 0) >= deal.advance
              ? en.release.dealRecoupedDone
              : fmt(en.release.dealRecouped, { recouped: money(deal.recouped ?? 0), advance: money(deal.advance) })}
          </p>
          <p class="blurb">{fmt(en.release.dealWeeksLeft, { n: deal.weeksLeft })}</p>
        </div>
      )}

      {/* ---- Recordings ready to go ---- */}
      <h2 class="section spaced">{en.release.recordingsHeading}</h2>
      {ready.length === 0 && <p class="blurb">{state.recordings.length === 0 ? en.release.noRecordings : en.release.allOut}</p>}
      <div class="song-list">
        {ready.map(({ rec, info }) => {
          const song = songById(state, info.songId);
          if (!song) return null;
          const pitchWhy = pitchRefusal(state, rec.id);
          const pitched = isPitched(state, rec.id);
          const waiting = offers.some((o) => o.recordingId === rec.id) || rejections.some((r) => r.recordingId === rec.id);
          const signed = deal?.recordingId === rec.id;
          const chips = [
            en.studio.tierShort[info.studioTier],
            ...(pitched ? [en.release.pitchWaiting] : []),
            ...(waiting ? [en.release.hasOffers] : []),
            ...(signed ? [en.release.dealSigned] : []),
          ];
          return (
            <SongCard key={rec.id} title={song.title} byline={bylineFor(state, song.id)}
              style={info.styleTag} chips={chips}
              data={{ 'recording-id': rec.id }}
              actions={(
                <>
                  {playButton(rec.id)}
                  <button type="button" class="btn" disabled={pitchWhy !== null} aria-label={fmt(en.release.pitchLabel, { title: song.title })}
                    onClick={() => run(pitchRecording(state, { recordingId: rec.id }), () => fmt(en.release.done.pitched, { title: song.title }))}>
                    {en.release.pitch}
                  </button>
                  <button type="button" class="btn primary" aria-label={fmt(en.release.releaseLabel, { title: song.title })}
                    onClick={() => { setNote(''); setSchedulingId(rec.id); setLead(RELEASE_RULES.lead.min); }}>
                    {en.release.release}
                  </button>
                  {pitchWhy && pitchWhy !== 'alreadyPitched' && <span class="why">{refusalText(pitchWhy)}</span>}
                  {!pitchWhy && <span class="why">{en.release.pitchHint}</span>}
                </>
              )}>
              <Scores info={info} />
            </SongCard>
          );
        })}
      </div>
      {(audio === 'loading' && playingKey) && <p class="why" role="status">{en.studio.loading}</p>}
      {demo && playingKey && <p class="why"><span class="chip demo">{en.release.demoSound}</span></p>}

      {/* ---- Singles ---- */}
      <h2 class="section spaced">{en.release.singlesHeading}</h2>
      {singles.length === 0 && <p class="blurb">{en.release.noSingles}</p>}
      {singles.map((r) => {
        const phase = releasePhase(r, week);
        const status = phase === 'scheduled'
          ? fmt(en.release.outInWeek, { week: r.releaseWeek })
          : phase === 'live'
            ? fmt(en.release.outNow, { n: weekOnSale(r, week), total: (r.lastWeek ?? r.releaseWeek) - r.releaseWeek + 1 })
            : en.release.ended;
        const chart = r.currentChartPos === null ? en.release.notCharting : fmt(en.release.chartPos, { pos: r.currentChartPos });
        return (
          <article class="single-card" key={r.id} aria-label={r.title} data-release-id={r.id} data-phase={phase}>
            <header class="single-head">
              <h3 class="single-title">{r.title}</h3>
              <span class="chip">{status}</span>
            </header>
            <div class="chips">
              <span class="chip">{isSelfRelease(r) ? en.release.selfReleased : fmt(en.release.viaLabel, { label: labelName(r.labelId) })}</span>
              <span class="chip">{percent(r.royaltyRate ?? 1)}</span>
            </div>
            <dl class="single-stats">
              <div><dt>{en.release.chart}</dt><dd>{chart}</dd></div>
              <div><dt>{en.release.peak}</dt><dd>{r.peakChartPos === null ? '–' : `#${r.peakChartPos}`}</dd></div>
              <div><dt>{en.release.sold}</dt><dd>{r.totalSales.toLocaleString('en-GB')}</dd></div>
            </dl>
            {(r.reviews ?? []).length > 0 && (
              <ul class="single-reviews">
                {(r.reviews ?? []).map((rv) => (
                  <li key={rv.magazineId}>
                    <div class="review-head">
                      <span>{en.magazines.find((m) => m.id === rv.magazineId)?.name ?? rv.magazineId}</span>
                      <span class="review-stars" role="img" aria-label={`${rv.stars}/5`}>{'★'.repeat(rv.stars)}{'☆'.repeat(5 - rv.stars)}</span>
                    </div>
                    <p class="review-line">{en.songReviews.find((l) => l.id === rv.lineId)?.text ?? ''}</p>
                  </li>
                ))}
              </ul>
            )}
            <div class="song-actions">{playButton(r.recordingIds[0])}</div>
            {promoPanel(r.id, r.title, promoChoices.filter((o) => o.release.id === r.id))}
          </article>
        );
      })}

      {/* ---- The chart ---- */}
      {state.chart.thisWeek.length > 0 && (
        <>
          <h2 class="section spaced">{en.release.chart}</h2>
          <ChartTable entries={state.chart.thisWeek} last={state.chart.lastWeek} bandName={state.band.name}
            own={Object.fromEntries(state.releases.map((r) => [r.id, { peak: r.peakChartPos }]))}
            action={(e) => {
              const mine = state.releases.find((r) => r.id === e.releaseId);
              return mine ? playButton(mine.recordingIds[0]) : null;
            }} />
        </>
      )}

    </section>
  );
}
