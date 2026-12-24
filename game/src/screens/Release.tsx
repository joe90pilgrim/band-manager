// Release.tsx -- the Release tab (SPEC-gameplay.md section 4.3, without the cover designer). g48 (design 16): a jump
// row, then Ready to release (pitch, or the two routes out), Your deal, and Your singles with their sales graphs.
// Label replies and offers arrive in the inbox (Inbox.tsx), not here.
//
// Rules live in sim/labels.ts and sim/release.ts and sound goes through audio/preview.ts; this screen only
// asks for them. It shares the Band tab's game store until the new-game flow (g10) passes the real one in.

import { useEffect, useRef, useState } from 'preact/hooks';
import en from '../content/en.json';
import tuning from '../content/tuning.json';
import scenario from '../content/scenarios/first-steps.json';
import { defaultStore, NoBandNote, noBandYet } from './Band';
import type { Store } from '../state/store';
import type { GameState, RecordingInfo } from '../state/types';
import { ChartTable } from '../components/ChartTable';
import { TabTitle } from '../components/Tour';
import { percent } from '../components/OfferCard';
import { SalesGraph, ChartMove } from '../components/SalesGraph';
import { toast } from '../components/Toast';
import { sectionRequest } from '../components/Section';
import { fmt, money } from '../components/MemberCard';
import {
  LABEL_RULES, canReleaseThroughLabel, dealReleasesAllowed, dealReleasesUsed, isPitched, pitchRecording, pitchRefusal, releaseActionsLeft,
} from '../sim/labels';
import {
  RELEASE_RULES, type ReleaseRoute, isSelfRelease, releasePhase, scheduleRelease, scheduleRefusal, termsFor, weekOnSale,
} from '../sim/release';
import { rulesForState } from '../sim/difficulty';
import { catalogueOf, royaltiesTotal, royaltyFor, type CatalogueRules } from '../sim/catalogue';
import { bookPromo, promoOptions, PROMO_RULES, type PromoOption } from '../sim/promo';
import { STUDIO_RULES, songById } from '../sim/studio';
import { levelWord, raceFor, type RaceSide, type RaceView } from '../components/race';
import {
  onStatus, playRecording, stopPreview, unlock, type AudioStatus, type PreviewHandle,
} from '../audio/preview';
import './band.css';
import './studio.css';
import './release.css';

const refusalText = (e: string): string => (en.release.refusal as Record<string, string>)[e] ?? (en.promo.refusal as Record<string, string>)[e] ?? e;
const labelName = (id: string): string => LABEL_RULES.names[id] ?? en.release.selfReleased;
const PREVIEW_SECONDS = 60;


function bylineFor(s: GameState, songId: string): string {
  if (s.songInfo?.[songId]?.source === 'original') return en.studio.bandOriginal;
  const entry = STUDIO_RULES.catalogue.find((c) => c.id === songId);
  return entry ? fmt(en.studio.by, { writer: entry.writer }) : '';
}


const leadText = (n: number): string => (n === 1 ? en.release.leadOne : fmt(en.release.leadMany, { n }));

const rw = en.release.race;

/** g56: how a race entry moved this week, in the card's short words ("▲ Up 3", "New in"). */
const moveText = (m: NonNullable<RaceSide['move']>): string => (m.kind === 'up' || m.kind === 'down' ? fmt(rw.move[m.kind], { n: m.n }) : rw.move[m.kind]);

/** g56: one half of the race card: who, the single, its place (44 px), then a bold line and a plain one. */
function raceSide(label: string, title: string, place: preact.ComponentChildren, bold: preact.ComponentChildren, plain: string | null) {
  return (
    <div class="race__side">
      <p class="rm-label">{label}</p>
      <h4>{title}</h4>
      {place}
      {bold}
      {plain && <p class="race__note">{plain}</p>}
    </div>
  );
}

/** g56 (design/g51 screens 15 to 17): the Christmas race card, from three weeks before Christmas week. */
function RaceCard({ state, race, ready, onReady, onStudio }: {
  state: GameState; race: RaceView; ready: number; onReady: () => void; onStudio: () => void;
}) {
  const { mine, rival } = race;
  const place = (pos: number) => <p class="race__place" aria-label={fmt(rw.placeLabel, { n: pos })}>{fmt(rw.place, { n: pos })}</p>;
  const words = (text: string) => <p class="race__place race__place--words">{text}</p>;
  const lead = (b: string, rest: string) => <p class="race-line"><b>{b}</b> {rest}</p>;
  const bold = (text: string, cls = 'race__note race__move') => <p class={cls}>{text}</p>;

  let line;
  let button = null;
  if (race.countdown.final) line = lead(rw.finalLead, rw.final);
  else if (!mine) {
    const late = state.week > race.lastBookWeek;
    line = <p class="race-line">{late ? rw.tooLate : ready === 0 ? rw.nothing : fmt(ready === 1 ? rw.readyOne : rw.readyMany, { n: ready, week: race.lastBookWeek })}</p>;
    if (!late) {
      button = ready > 0
        ? <button type="button" class="btn primary race-go" onClick={onReady}>{rw.seeReady}</button>
        : <button type="button" class="btn primary race-go" onClick={onStudio}>{rw.toStudio}</button>;
    }
  } else if (mine.pos !== null && rival.pos !== null) {
    line = mine.pos < rival.pos ? lead(rw.aheadLead, levelWord(state, 'raceAhead') ?? '') : lead(levelWord(state, 'raceBehindLead') ?? '', levelWord(state, 'raceBehind') ?? '');
  } else line = <p class="race-line">{levelWord(state, 'raceBlurb') ?? ''}</p>;

  // yours: in the chart, on its way, out but not charting, or nothing at all
  const you = !mine
    ? raceSide(rw.you, rw.noSingle, <p class="race__place race__place--none" aria-label={rw.noPlace}>–</p>, bold(rw.notIn, 'race__note race__none'), null)
    : mine.pos !== null
    ? raceSide(rw.you, mine.title, place(mine.pos), mine.move && bold(moveText(mine.move)), fmt(rw.weeksIn, { n: mine.weeksIn }))
    : mine.scheduled
    ? raceSide(rw.you, mine.title, <p class="race__place race__place--none" aria-label={rw.noPlace}>–</p>, bold(fmt(rw.outOn, { date: mine.outDate, week: mine.release.releaseWeek })), null)
    : raceSide(rw.you, mine.title, words(mine.weeksIn === 0 ? rw.outNow : rw.notCharting), mine.weeksIn === 0 ? bold(rw.chartsNext) : null, null);
  const his = rival.pos !== null
    ? raceSide(rival.name, rival.title, place(rival.pos), rival.move && bold(moveText(rival.move)), levelWord(state, 'raceNote'))
    : raceSide(rival.name, rival.title, words(rival.out ? rw.outNow : rw.notOutYet),
      bold(rival.out ? rw.chartsNext : fmt(rw.outOn, { date: rival.outDate, week: rival.outWeek })), levelWord(state, 'raceNote'));
  return (
    <article class="rm-card race-card" aria-label={rw.heading}>
      <div class="race-top">
        <p class="rm-label">{fmt(rw.decided, { date: race.decided })}</p>
        <span class={race.countdown.final ? 'rm-tag rm-count rm-count--final' : 'rm-tag rm-count'}>{race.countdown.text}</span>
      </div>
      <div class="race">
        {you}
        {his}
        <span class="race__v" aria-hidden="true">v</span>
      </div>
      {line}
      {button}
    </article>
  );
}

const ht = en.release.hits;
type HitMove = keyof typeof ht.move;
const moveOf = (now: number, before: number): HitMove => (now > before ? 'up' : now < before ? 'down' : 'same');

/** g58 (design/g57 screen 24): what the old hits pay this week, the lift they pay at and what lifted it. */
function OldHits({ state, rules }: { state: GameState; rules: CatalogueRules }) {
  const c = catalogueOf(state);
  const lift = moveOf(c.lift, c.lastLift);
  return (
    <article class="rm-card" aria-label={ht.heading}>
      <dl class="rm-boxes rm-boxes--two">
        <div class="rm-box"><dt class="rm-label">{ht.thisWeek}</dt><dd>{money(royaltiesTotal(rules, c.lift))}</dd></div>
        <div class="rm-box">
          <dt class="rm-label">{ht.lift}</dt>
          <dd>{fmt(ht.times, { n: c.lift })}{lift !== 'same' && <span role="img" aria-label={lift === 'up' ? ht.liftUp : ht.liftDown}> {lift === 'up' ? '▲' : '▼'}</span>}</dd>
        </div>
      </dl>
      <p class="hits-blurb">{ht.blurb}</p>
      {c.liftedBy && <p class="hits-note"><b>{ht.liftedBy}</b> {fmt(ht.liftedLine, { place: c.liftedBy.place, score: c.liftedBy.score })}</p>}
      <ol class="hits" aria-label={ht.heading}>
        {rules.hits.map((h) => {
          const pays = royaltyFor(h, c.lift);
          const move = moveOf(pays, royaltyFor(h, c.lastLift));
          return (
            <li class="hit" key={h.id}>
              <span class="hit__name"><b>{h.title}</b><span class="hits-note">{h.year}</span></span>
              <span class="hit__money"><b>{money(pays)}</b><span class={`mv${move === 'down' ? ' mv--down' : ''}`}>{ht.move[move]}</span></span>
            </li>
          );
        })}
      </ol>
    </article>
  );
}

export function Release({ store = defaultStore, onJump }: { store?: Store; onJump?: (tab: string, section?: string) => void } = {}) {
  const state: GameState = store.state.value;
  const [note, setNote] = useState('');
  const [schedulingId, setSchedulingId] = useState<string | null>(null);
  const [lead, setLead] = useState<number>(RELEASE_RULES.lead.min);
  const [route, setRoute] = useState<ReleaseRoute>('label');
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
  function run(res: { state: GameState; error: string | null }, verb: string, done: () => string, then?: () => void) {
    if (res.error) { setNote(refusalText(res.error)); return; }
    store.replace(res.state);
    setNote('');
    toast(store, verb, done());   // g48: what happened shows as a pop-up from the bottom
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
  const deal = state.labelDeal;
  const pitchedCount = (state.pitches ?? []).length;

  // Recordings that haven't gone out yet, and the singles that have (or are about to)
  const ready = state.recordings
    .map((rec) => ({ rec, info: state.recordingInfo?.[rec.id] }))
    .filter((x): x is { rec: typeof x.rec; info: RecordingInfo } => !!x.info && !state.releases.some((r) => r.recordingIds.includes(x.rec.id)));
  const singles = [...state.releases].reverse();
  const promoChoices = promoOptions(state);
  const inChart = state.releases.filter((r) => r.currentChartPos !== null).length;
  const oldHits = rulesForState(state).catalogue;   // g58: only on a level with a back catalogue
  const race = raceFor(state, RELEASE_RULES.lead.min);   // g56: only on a level with a Christmas race, from week 17

  /** Opens the scheduling panel for a recording, with the route its button picked. */
  const openSchedule = (recordingId: string, r: ReleaseRoute) => {
    setSchedulingId(recordingId); setLead(RELEASE_RULES.lead.min); setRoute(r);
  };

  // ---- Scheduling panel ----
  const scheduling = schedulingId ? ready.find((x) => x.rec.id === schedulingId) : undefined;
  let schedulePanel = null;
  if (scheduling) {
    const title = recordingTitle(scheduling.rec.id);
    // g43: while signed with releases left, the player picks the route (g48: with the button they tapped); the
    // signed-for recording always goes through the label
    const choosable = !!deal && deal.recordingId !== scheduling.rec.id && canReleaseThroughLabel(state, scheduling.rec.id);
    const pick: ReleaseRoute | undefined = choosable ? route : undefined;
    const terms = termsFor(state, scheduling.rec.id, undefined, pick);
    const dry = scheduleRefusal(state, { recordingId: scheduling.rec.id, leadWeeks: lead, route: pick });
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
              scheduleRelease(state, { recordingId: scheduling.rec.id, leadWeeks: lead, route: pick }),
              en.slip.verbs.scheduled,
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
                onClick={() => run(bookPromo(state, { kind: o.kind, releaseId }), en.slip.verbs.booked, () => fmt(en.promo.done[o.kind], { title }))}>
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
  const jump = (id: string) => {
    const el = document.getElementById(`section-${id}`);
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' });
  };
  // g58: the welcome letter's "Show me" for the old hits lands here
  const wanted = sectionRequest.value === 'hits' && !!oldHits;
  useEffect(() => { if (wanted) { jump('hits'); sectionRequest.value = null; } }, [wanted]);
  const head = (id: string, title: string, summary: string) => (
    <div class="section-head" id={`section-${id}`}>
      <h2 class="section-title">{title}</h2>
      <span class="section-summary">{summary}</span>
    </div>
  );

  // ---- 1. Ready to release ----
  const readyCard = ({ rec, info }: { rec: { id: string }; info: RecordingInfo }) => {
    const song = songById(state, info.songId);
    if (!song) return null;
    const pitchWhy = pitchRefusal(state, rec.id);
    const pitched = isPitched(state, rec.id);
    const withLabel = !!deal && canReleaseThroughLabel(state, rec.id);
    const signedFor = deal?.recordingId === rec.id;
    const word = [...en.release.qualityWords].reverse().find((q) => info.hitPotential >= q.min)?.text ?? '';
    return (
      <article class="rm-card release-ready" key={rec.id} data-recording-id={rec.id} aria-label={song.title}>
        <div class="single-top">
          <div class="single-top-text">
            <h3 class="single-name">{song.title}</h3>
            <p class="note">{fmt(en.release.recordedWeek, { week: info.week })}{bylineFor(state, song.id) && ` · ${bylineFor(state, song.id)}`}</p>
          </div>
          <span class="rm-tape">{pitched ? en.release.pitchWaiting : en.release.readyTape}</span>
        </div>
        <div class="quality">
          <div class="quality-row"><span class="rm-label">{en.release.quality}</span><span class="rm-label quality-word">{word}</span></div>
          <div class="bar" role="progressbar" aria-label={en.release.quality} aria-valuemin={0} aria-valuemax={100} aria-valuenow={info.hitPotential}>
            <span style={{ width: `${info.hitPotential}%` }} />
          </div>
        </div>
        <div class="song-actions">{playButton(rec.id)}</div>
        {withLabel && deal && (
          <div class="route">
            <button type="button" class="btn primary" aria-label={fmt(en.release.routeWithLabel, { title: song.title, label: labelName(deal.labelId) })}
              onClick={() => openSchedule(rec.id, 'label')}>
              {fmt(en.release.routeLabel, { label: labelName(deal.labelId) })}
            </button>
            <p class="note">{signedFor ? en.release.routeSignedNote : fmt(en.release.routeLabelNote, { n: dealReleasesUsed(state) + 1, total: dealReleasesAllowed(deal) })}</p>
          </div>
        )}
        {!deal && (
          <div class="route">
            <button type="button" class="btn primary" disabled={pitchWhy !== null} aria-label={fmt(en.release.pitchLabel, { title: song.title })}
              onClick={() => run(pitchRecording(state, { recordingId: rec.id }), en.slip.verbs.pitched, () => fmt(en.release.done.pitched, { title: song.title }))}>
              {en.release.pitch}
            </button>
            <p class="note">{pitchWhy && pitchWhy !== 'alreadyPitched' ? refusalText(pitchWhy) : pitched ? en.release.repliesInbox : en.release.pitchNote}</p>
          </div>
        )}
        {!signedFor && (
          <div class="route">
            <button type="button" class="btn" aria-label={fmt(en.release.routeSelfLabel, { title: song.title })}
              onClick={() => openSchedule(rec.id, 'self')}>
              {en.release.routeSelf}
            </button>
            <p class="note">{en.release.routeSelfNote}</p>
          </div>
        )}
        {schedulingId === rec.id && schedulePanel}
      </article>
    );
  };

  // ---- 2. Your deal ----
  let dealBody;
  let dealSummary: string;
  if (deal) {
    const used = dealReleasesUsed(state);
    const total = dealReleasesAllowed(deal);
    const tier = LABEL_RULES.labels[deal.labelId]?.tier ?? 'indie';
    dealSummary = fmt(en.release.dealUsed, { used, total });
    const blocks = [];
    for (let i = 0; i < total; i++) blocks.push(<span key={i} class={`rm-meter__seg${i < used ? ' on' : ''}`} />);
    dealBody = (
      <article class="rm-card release-deal" aria-label={en.release.dealHeading}>
        <div class="single-top">
          <div class="single-top-text">
            <p class="rm-label">{en.release.signedTo}</p>
            <h3 class="single-name">{labelName(deal.labelId)}</h3>
          </div>
          <span class="rm-tag">{(en.release.tierTag as Record<string, string>)[tier]}</span>
        </div>
        <div class="deal-releases">
          <div class="quality-row"><span class="rm-label">{en.release.releasesBox}</span><b class="deal-used">{dealSummary}</b></div>
          <div class="rm-meter" role="meter" aria-label={en.release.releasesBox} aria-valuemin={0} aria-valuemax={total} aria-valuenow={used}
            aria-valuetext={fmt(en.release.dealMeter, { used, total })}>{blocks}</div>
        </div>
        <dl class="rm-boxes">
          <div class="rm-box"><dt class="rm-label">{en.release.royalty}</dt><dd>{percent(deal.royaltyRate)}</dd></div>
          <div class="rm-box"><dt class="rm-label">{en.release.dealEnds}</dt><dd>{fmt(en.release.dealEndsWeek, { week: week + deal.weeksLeft })}</dd></div>
          <div class="rm-box"><dt class="rm-label">{en.release.advance}</dt><dd>{money(deal.advance)}</dd></div>
        </dl>
        <p class="note">
          {(deal.recouped ?? 0) >= deal.advance
            ? en.release.dealRecoupedDone
            : fmt(en.release.dealRecouped, { recouped: money(deal.recouped ?? 0), advance: money(deal.advance) })}
        </p>
        {tier !== 'indie' && <p class="note warn-note">{en.release.dealBlues}</p>}
      </article>
    );
  } else {
    dealSummary = en.release.noDealSummary;
    dealBody = (
      <article class="rm-card release-deal" aria-label={en.release.dealHeading}>
        <h3 class="single-name">{en.release.noDeal}</h3>
        {pitchedCount > 0
          ? (
            <>
              <div class="deal-pitched"><b>{fmt(en.release.pitchedTo, { n: LABEL_RULES.ids.length })}</b><span class="rm-tape rm-tape--outline">{en.release.waitingTape}</span></div>
              <p class="note">{en.release.repliesInbox}</p>
            </>
          )
          : <p class="note">{en.release.noDealNote}</p>}
      </article>
    );
  }

  // ---- 3. Your singles ----
  const singleCard = (r: (typeof singles)[number]) => {
    const phase = releasePhase(r, week);
    const how = isSelfRelease(r) ? en.release.selfReleased : labelName(r.labelId);
    const sold = r.salesByWeek ?? [];
    const out = phase === 'scheduled' ? fmt(en.release.outSoon, { week: r.releaseWeek, how })
      : phase === 'ended' ? fmt(en.release.outFinished, { from: r.releaseWeek, to: r.lastWeek ?? r.releaseWeek + sold.length - 1 })
      : weekOnSale(r, week) === 1 ? fmt(en.release.outThisWeek, { how })
      : fmt(en.release.outWeek, { week: r.releaseWeek, how });
    const from = state.chart.lastWeek.find((e) => e.releaseId === r.id)?.position ?? null;
    const peaked = r.peakChartPos !== null && r.currentChartPos !== r.peakChartPos;
    const boxes: [string, string][] = phase === 'ended'
      ? [[en.release.sold, r.totalSales.toLocaleString('en-GB')], [en.release.peak, r.peakChartPos === null ? '–' : `#${r.peakChartPos}`], [en.release.weeks, String(sold.length)]]
      : [[en.release.thisWeek, r.weeklySales.toLocaleString('en-GB')], [en.release.total, r.totalSales.toLocaleString('en-GB')],
        peaked ? [en.release.peak, `#${r.peakChartPos}`] : [en.release.weeksOut, String(phase === 'scheduled' ? 0 : weekOnSale(r, week))]];
    return (
      <article class={`rm-card single-card${phase === 'ended' ? ' rm-card--muted' : ''}`} key={r.id} aria-label={r.title} data-release-id={r.id} data-phase={phase}>
        <div class="single-top">
          <div class="single-top-text">
            <h3 class="single-name">{r.title}</h3>
            <p class="note">{out}</p>
          </div>
          <span class="rm-place" aria-label={r.currentChartPos === null ? en.release.notCharting : fmt(en.release.chartPos, { pos: r.currentChartPos })}>
            {r.currentChartPos === null ? '–' : `#${r.currentChartPos}`}
          </span>
        </div>
        {phase !== 'scheduled' && (
          <>
            <div class="quality-row">
              <ChartMove from={from} to={r.currentChartPos} ended={phase === 'ended'} />
              <span class="rm-label">{en.release.weeklySales}</span>
            </div>
            <SalesGraph release={r} live={phase === 'live'} />
          </>
        )}
        <dl class="rm-boxes">
          {boxes.map(([k, v]) => <div class="rm-box" key={k}><dt class="rm-label">{k}</dt><dd>{v}</dd></div>)}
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
  };

  // g64: nobody, and nothing left over to sell or follow in the chart
  if (noBandYet(state) && state.recordings.length === 0 && state.releases.length === 0) {
    return (
      <section class="release-screen band-screen">
        <TabTitle title={en.screens.release.title} state={state} aside={<span class="rm-label">{en.noBand.aside}</span>} />
        <NoBandNote tab="release" onJump={onJump} />
      </section>
    );
  }

  return (
    <section class="release-screen band-screen" onPointerDown={() => { if (!unlocked.current) { unlocked.current = true; unlock(); } }}>
      <TabTitle title={en.screens.release.title} state={state} />

      <div class="band-summary">
        <div class="stat-line"><span>{en.release.cash}</span><strong>{money(state.cash)}</strong></div>
        <div class="stat-line"><span>{en.release.actionsLeft}</span><strong>{actionsLeft}</strong></div>
        <div class="stat-line"><span>{en.status.week}</span><strong>{week}</strong></div>
      </div>

      {noteLine}

      <nav class="jump-row" aria-label={en.sections.jumpLabel}>
        {([...(race ? ['race'] as const : []), 'ready', 'deal', 'singles', ...(oldHits ? ['hits'] as const : [])] as const).map((id) => (
          <button key={id} type="button" class="jump-chip" onClick={() => jump(id)}>{en.release.jump[id]}</button>
        ))}
      </nav>

      {race && head('race', rw.heading, race.mine?.pos != null ? fmt(rw.summaryPlace, { n: race.mine.pos })
        : race.mine && (race.mine.scheduled || race.mine.weeksIn === 0) ? fmt(rw.summaryComing, { week: race.mine.release.releaseWeek })
        : race.mine ? rw.summaryOutside : rw.summaryNone)}
      {race && <RaceCard state={state} race={race} ready={ready.length} onReady={() => jump('ready')} onStudio={() => onJump?.('studio')} />}

      {head('ready', en.release.recordingsHeading, fmt(en.release.readySummary, { n: ready.length }))}
      {ready.length === 0 && <p class="blurb">{state.recordings.length === 0 ? en.release.noRecordings : en.release.allOut}</p>}
      <div class="release-list">{ready.map(readyCard)}</div>
      {(audio === 'loading' && playingKey) && <p class="why" role="status">{en.studio.loading}</p>}
      {demo && playingKey && <p class="why"><span class="chip demo">{en.release.demoSound}</span></p>}

      {head('deal', en.release.dealHeading, dealSummary)}
      {dealBody}

      {head('singles', en.release.singlesHeading, fmt(en.release.singlesSummary, { n: inChart }))}
      {singles.length === 0 && <p class="blurb">{en.release.noSingles}</p>}
      <div class="release-list">{singles.map(singleCard)}</div>

      {oldHits && head('hits', ht.heading, fmt(ht.summary, { money: money(royaltiesTotal(oldHits, catalogueOf(state).lift)) }))}
      {oldHits && <OldHits state={state} rules={oldHits} />}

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
