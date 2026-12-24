// Studio.tsx -- the Studio tab (SPEC-gameplay.md section 4.2): your songs, the song catalogue, band
// originals, booking a studio, the takes, the mixer, the preview and printing the master.
//
// Rules live in sim/studio.ts and sound goes through audio/preview.ts; this screen only asks for them.
// It shares the Band tab's game store until the new-game flow (g10) passes the real one in.

import { useEffect, useRef, useState } from 'preact/hooks';
import en from '../content/en.json';
import { defaultStore, NoBandNote, noBandYet } from './Band';
import { Sheet } from '../components/Sheet';
import { PlanStrip } from '../components/PlanStrip';
import type { Store } from '../state/store';
import type { Booking, GameState, MixLevels, RecordingInfo, StudioTake, StudioTier } from '../state/types';
import { SongCard } from '../components/SongCard';
import { ClosedNote, TabTitle } from '../components/Tour';
import { isOnTour } from '../sim/tour';
import { rulesForState } from '../sim/difficulty';
import { toMusicBand } from '../sim/band';
import { Mixer } from '../components/Mixer';
import { fmt, money } from '../components/MemberCard';
import {
  STUDIO_RULES, STUDIO_TIERS, bestTake, bookRefusal, bookSession, licenseRefusal, licenseSong, masterScores, masterSession, normaliseMix,
  openSession, songById, startOriginal, studioActionsAvailable, studioAdded, type StudioRefusal, type StudioResult,
} from '../sim/studio';
import {
  onStatus, playRecording, playSongPreview, preload, stopPreview, unlock, type AudioStatus, type PreviewHandle,
} from '../audio/preview';
import './band.css';
import './studio.css';

const rules = STUDIO_RULES;
const refusalText = (e: StudioRefusal): string => (en.studio.refusal as Record<string, string>)[e] ?? e;
const tierText = (t: StudioTier): { name: string; blurb: string } => en.studio.tier[t];
const ZERO_MIX = normaliseMix({});

/** The plain-words perks a tier gives: only the ones its tuning actually switches on. */
function perksFor(t: StudioTier): string[] {
  const tt = rules.tiers[t];
  const words = (en.studio.tier[t] as { perks?: Record<string, string> }).perks ?? {};
  const on: [string, boolean][] = [
    ['skill', tt.skillBoost > 0], ['hook', tt.hookBonus > 0], ['mood', tt.moodDelta !== 0],
    ['perfectionist', !!rules.traitMood.perfectionist?.[t]], ['purist', !!rules.traitMood.purist?.[t]],
  ];
  return on.filter(([key, yes]) => yes && words[key]).map(([key]) => words[key]);
}

/** "Studio added +1.2 to production" style lines for a finished recording. */
function addedLines(a: { tier: StudioTier; technical: number; mixLevels?: MixLevels }): string[] {
  const added = studioAdded(a, rules);
  return [
    ...(added.production > 0 ? [fmt(en.studio.addedProduction, { n: added.production.toFixed(1) })] : []),
    ...(added.hook > 0 ? [fmt(en.studio.addedHook, { n: added.hook })] : []),
  ];
}

function Scores(p: { technical: number; production: number; hit: number }) {
  return (
    <dl class="scores">
      <div><dt>{en.studio.score.technical}</dt><dd>{p.technical.toFixed(1)}</dd></div>
      <div><dt>{en.studio.score.production}</dt><dd>{p.production.toFixed(1)}</dd></div>
      <div><dt>{en.studio.score.hit}</dt><dd>{p.hit}</dd></div>
    </dl>
  );
}

function bylineFor(s: GameState, songId: string): string {
  if (s.songInfo?.[songId]?.source === 'original') return en.studio.bandOriginal;
  const entry = rules.catalogue.find((c) => c.id === songId);
  return entry ? fmt(en.studio.by, { writer: entry.writer }) : '';
}

export function Studio({ store = defaultStore, onJump }: { store?: Store; onJump?: (tab: string, section?: string) => void } = {}) {
  const state = store.state.value;
  const empty = noBandYet(state);   // g64
  const [sheet, setSheet] = useState<'catalogue' | null>(null);
  const [note, setNote] = useState('');
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [tier, setTier] = useState<StudioTier>('garage');
  const [takeId, setTakeId] = useState<string | null>(null);
  const [mix, setMix] = useState<Required<MixLevels>>(ZERO_MIX);
  const [audio, setAudio] = useState<AudioStatus>('ready');
  const [demo, setDemo] = useState(false);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const handle = useRef<PreviewHandle | null>(null);
  const unlocked = useRef(false);

  const session: Booking | undefined = openSession(state);

  useEffect(() => onStatus((s) => {
    setAudio(s);
    if (s === 'loading') setDemo(false);
    if (s === 'fallback') setDemo(true);
  }), []);
  useEffect(() => () => stopPreview(), []);
  // A new session starts on its best take at the genre's default mix, with the sound warmed up.
  useEffect(() => {
    if (!session) return;
    setTakeId(null);
    setMix(ZERO_MIX);
    void preload(songById(state, session.songId ?? ''));
  }, [session?.id]);

  /** Runs a studio action: on success stores the new state and says what happened, otherwise says why not. */
  function run(res: StudioResult, verb: string, done: () => string, then?: () => void) {
    if (res.error) { setNote(refusalText(res.error)); return; }
    store.replace(res.state);
    setNote('');
    store.announce({ verb, detail: done() });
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

  function changeMix(levels: Required<MixLevels>) {
    setMix(levels);
    handle.current?.setMixLevels?.(levels);
  }

  const noteLine = note && <p class="note" role="status">{note}</p>;
  const picked = pickedId ? songById(state, pickedId) : undefined;
  const actionsLeft = studioActionsAvailable(state);

  // ---- The open session ----
  let sessionPanel = null;
  if (session) {
    const song = songById(state, session.songId ?? '')!;
    const takes = session.takes ?? [];
    const best = bestTake(takes)!;
    const take: StudioTake = takes.find((t) => t.takeId === takeId) ?? best;
    const sc = masterScores(state, session, take, mix, rules);
    const sTier = session.studioTier ?? 'garage';
    sessionPanel = (
      <div class="panel session" aria-label={en.studio.sessionHeading}>
        <h2 class="section">{en.studio.sessionHeading}</h2>
        <p class="panel-sub"><strong>{song.title}</strong> · {tierText(sTier).name}</p>

        <h3 class="sub">{en.studio.takesHeading}</h3>
        <div class="takes" role="radiogroup" aria-label={en.studio.takesHeading}>
          {takes.map((t, i) => (
            <label class={`take${t === take ? ' on' : ''}`} key={t.takeId}>
              <input type="radio" name="take" checked={t === take} aria-label={fmt(en.studio.useTake, { n: i + 1 })}
                onChange={() => setTakeId(t.takeId)} />
              <span class="take-name">{fmt(en.studio.take, { n: i + 1 })}</span>
              {t === best && <span class="chip">{en.studio.best}</span>}
              <span class="take-score">{t.technicalScore.toFixed(1)}</span>
            </label>
          ))}
        </div>

        <h3 class="sub">{en.studio.mixerHeading}</h3>
        <Mixer levels={mix} min={rules.mixer.minDb} max={rules.mixer.maxDb} step={rules.mixer.stepDb}
          onChange={changeMix} onReset={() => changeMix(ZERO_MIX)} />

        <div class="audio-line" data-audio-status={audio}>
          <button type="button" class="btn primary" aria-pressed={playingKey === 'preview'}
            onClick={() => play('preview', () => playSongPreview(
              take.record.lineup, song,
              { kind: 'studio', studioTier: sTier, mixLevels: mix, takeId: take.takeId },
              { maxSeconds: rules.previewMaxSeconds },
            ))}>
            {playingKey === 'preview' ? en.studio.stop : en.studio.preview}
          </button>
          {playingKey && audio === 'loading' && <span class="why" role="status">{en.studio.loading}</span>}
          {demo && <span class="chip demo" title={en.studio.demoSoundHint}>{en.studio.demoSound}</span>}
          {audio === 'error' && <span class="why">{en.studio.audioError}</span>}
        </div>

        <h3 class="sub">{en.studio.expected}</h3>
        <Scores technical={sc.technical} production={sc.production} hit={sc.hit} />
        {addedLines({ tier: sTier, technical: sc.technical, mixLevels: mix }).map((l) => <p class="tier-added" key={l}>{l}</p>)}

        <button type="button" class="btn primary big wide"
          onClick={() => run(
            masterSession(state, { bookingId: session.id, takeId: take.takeId, mixLevels: mix }, rules),
            en.slip.verbs.recorded,
            () => fmt(en.studio.done.recorded, { title: song.title, hit: sc.hit }),
            () => { stopPreview(); setPlayingKey(null); setPickedId(null); },
          )}>
          {en.studio.record}
        </button>
      </div>
    );
  }

  // ---- Booking a studio for the picked song ----
  let bookPanel = null;
  if (!session && picked) {
    const dry = bookRefusal(state, { songId: picked.id, tier }, rules);
    bookPanel = (
      <div class="panel book">
        <h2 class="section">{en.studio.bookHeading}</h2>
        <p class="panel-sub">{fmt(en.studio.bookFor, { title: picked.title })}</p>
        <div class="tiers" role="radiogroup" aria-label={en.studio.bookHeading}>
          {STUDIO_TIERS.map((t) => {
            const tt = rules.tiers[t];
            return (
              <label class={`tier-card${tier === t ? ' on' : ''}`} key={t}>
                <input type="radio" name="tier" value={t} checked={tier === t} onChange={() => setTier(t)}
                  aria-label={`${tierText(t).name}, ${money(tt.price)}`} />
                <span class="tier-name">{tierText(t).name}</span>
                <span class="tier-meta">{money(tt.price)} · {fmt(en.studio.takes, { n: tt.takes })}</span>
                <span class="tier-blurb">{tierText(t).blurb}</span>
                {perksFor(t).map((p) => <span class="tier-perk" key={p}>{p}</span>)}
              </label>
            );
          })}
        </div>
        <div class="action-row">
          <button type="button" class="btn primary big" disabled={dry !== null}
            onClick={() => run(
              bookSession(state, { songId: picked.id, tier }, rules),
              en.slip.verbs.booked,
              () => fmt(en.studio.done.booked, { tier: tierText(tier).name, n: rules.tiers[tier].takes }),
            )}>
            {fmt(en.studio.book, { tier: tierText(tier).name, price: money(rules.tiers[tier].price) })}
          </button>
          {dry && <span class="why">{refusalText(dry)}</span>}
        </div>
      </div>
    );
  }

  // g60 (design/g57 screen 22): away on tour the studio is shut, but the songs can still be listened to
  const away = isOnTour(state);
  const level = rulesForState(state);
  const hits = level.catalogue?.hits ?? [];
  const at = en.tour.studio;
  const awaySongs = away && (
    <>
      <ClosedNote state={state} title={at.shut} line={at.line} />
      <div class="row studio-songs-head">
        <h2 class="section">{at.songs}</h2>
        <span class="lineup-aside">{hits.length > 0 && hits.length === state.songs.length ? fmt(at.oldHits, { n: hits.length }) : fmt(at.songsSummary, { n: state.songs.length })}</span>
      </div>
      <div class="song-list">
        {state.songs.map((s) => {
          const key = `song:${s.id}`;
          const hit = hits.find((h) => h.id === s.id);
          return (
            <article class="rm-card listen-row" key={s.id} aria-label={s.title}>
              <div><h3 class="song-title">{s.title}</h3><p class="tour-note">{hit ? fmt(at.year, { year: hit.year }) : bylineFor(state, s.id)}</p></div>
              <button type="button" class="btn" aria-pressed={playingKey === key} aria-label={fmt(playingKey === key ? en.studio.stopLabel : at.listenLabel, { title: s.title })}
                onClick={() => play(key, () => playSongPreview(toMusicBand(state, 'studio', level.band), s, { kind: 'studio', studioTier: 'garage', takeId: 'listen' }, { maxSeconds: rules.previewMaxSeconds }))}>
                {playingKey === key ? en.studio.stop : at.listen}
              </button>
            </article>
          );
        })}
      </div>
    </>
  );

  const writeError = startOriginal(state, rules).error;
  const recordings = state.recordings
    .map((rec) => ({ rec, info: state.recordingInfo?.[rec.id] }))
    .filter((x): x is { rec: typeof x.rec; info: RecordingInfo } => !!x.info);

  return (
    <section class="studio-screen band-screen" onPointerDown={() => { if (!unlocked.current) { unlocked.current = true; unlock(); } }}>
      <TabTitle title={en.screens.studio.title} state={state} aside={empty ? <span class="rm-label">{en.noBand.aside}</span> : undefined} />

      {empty ? <NoBandNote tab="studio" onJump={onJump} /> : away ? awaySongs : <>
      <div class="band-summary">
        <div class="stat-line"><span>{en.studio.cash}</span><strong>{money(state.cash)}</strong></div>
        <div class="stat-line"><span>{en.studio.actionsLeft}</span><strong>{actionsLeft}</strong></div>
      </div>

      <PlanStrip lines={[
        ...(session ? [fmt(en.plan.studio, { title: songById(state, session.songId ?? '')?.title ?? '', tier: tierText(session.studioTier ?? 'garage').name })] : []),
        ...(state.writing ?? []).map((j) => fmt(en.studio.done.writing, { week: j.readyWeek })),
      ]} />
      {!sheet && noteLine}
      {sessionPanel}
      {bookPanel}

      <div class="row studio-songs-head">
        <h2 class="section">{en.studio.songsHeading}</h2>
        <button type="button" class="btn primary" onClick={() => { setNote(''); setSheet('catalogue'); }}>{en.studio.openCatalogue}</button>
      </div>
      <div class="action-row studio-write">
        <button type="button" class="btn big" disabled={writeError !== null}
          onClick={() => run(startOriginal(state, rules), en.slip.verbs.booked, () => fmt(en.studio.done.writing, {
            week: (store.get().writing ?? []).slice(-1)[0]?.readyWeek ?? '',
          }))}>
          {en.studio.write}
        </button>
        <span class="why">{writeError ? refusalText(writeError) : en.studio.writeBlurb}</span>
      </div>

      {state.songs.length === 0 && (state.writing?.length ?? 0) === 0 && <p class="blurb">{en.studio.noSongs}</p>}
      <div class="song-list">
        {(state.writing ?? []).map((j) => (
          <SongCard key={j.id} title={j.title} byline={en.studio.bandOriginal} style={j.style}
            chips={[en.studio.writing, fmt(en.studio.readyWeek, { week: j.readyWeek })]} />
        ))}
        {state.songs.map((s) => (
          <SongCard key={s.id} title={s.title} byline={bylineFor(state, s.id)} style={s.style}
            hook={state.songInfo?.[s.id]?.hookPotential} picked={pickedId === s.id}
            chips={pickedId === s.id ? [en.studio.picked] : []}
            actions={
              <button type="button" class="btn" disabled={!!session} aria-label={fmt(en.studio.pickLabel, { title: s.title })}
                onClick={() => { setNote(''); setPickedId(s.id); }}>
                {en.studio.pick}
              </button>
            } />
        ))}
      </div>
      </>}

      {(!empty || recordings.length > 0) && <>
      <h2 class="section spaced">{en.studio.recordingsHeading}</h2>
      {recordings.length === 0 && <p class="blurb">{en.studio.noRecordings}</p>}
      <div class="song-list">
        {recordings.map(({ rec, info }) => {
          const song = songById(state, info.songId);
          if (!song) return null;
          const key = `rec:${rec.id}`;
          return (
            <SongCard key={rec.id} title={song.title} byline={bylineFor(state, song.id)} style={info.styleTag}
              chips={[en.studio.tierShort[info.studioTier], ...(info.auto ? [en.studio.auto] : [])]}
              data={{ 'recording-id': rec.id, 'plan-hash': rec.planHash }}
              actions={
                <button type="button" class="btn" aria-pressed={playingKey === key} aria-label={fmt(playingKey === key ? en.studio.stopLabel : en.studio.playLabel, { title: song.title })}
                  onClick={() => play(key, () => playRecording(song, rec, { mixLevels: info.mixLevels, maxSeconds: rules.previewMaxSeconds }))}>
                  {playingKey === key ? en.studio.stop : en.studio.play}
                </button>
              }>
              <Scores technical={info.technicalScore} production={info.productionScore} hit={info.hitPotential} />
              {addedLines({ tier: info.studioTier, technical: info.technicalScore, mixLevels: info.mixLevels }).map((l) => <p class="tier-added" key={l}>{l}</p>)}
            </SongCard>
          );
        })}
      </div>
      </>}

      {sheet === 'catalogue' && (
        <Sheet title={en.studio.catalogueTitle} onClose={() => setSheet(null)}>
          <p class="blurb">{en.studio.catalogueBlurb}</p>
          {noteLine}
          {rules.catalogue.map((c) => {
            const owned = !!songById(state, c.id);
            const dry = licenseRefusal(state, c.id, rules);
            return (
              <SongCard key={c.id} title={c.title} byline={fmt(en.studio.by, { writer: c.writer })} style={c.style}
                hook={c.hookPotential} chips={owned ? [en.studio.owned] : []}
                actions={owned ? null : (
                  <div class="action-row">
                    <button type="button" class="btn primary" disabled={dry !== null} aria-label={fmt(en.studio.licenseLabel, { title: c.title })}
                      onClick={() => run(licenseSong(state, { songId: c.id }, rules), en.slip.verbs.bought, () => fmt(en.studio.done.licensed, { title: c.title }), () => setPickedId(c.id))}>
                      {en.studio.license} {money(c.fee)}
                    </button>
                    {dry && <span class="why">{refusalText(dry)}</span>}
                  </div>
                )} />
            );
          })}
        </Sheet>
      )}
    </section>
  );
}
