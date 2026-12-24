// App.tsx -- the frame of a run: title, briefing, the game, the week summary and the ending.
// The game state lives in the one shared store (screens/Band.tsx's defaultStore), which every tab already reads.

import { useEffect, useState } from 'preact/hooks';
import en from '../content/en.json';
import credits from '../content/credits.json';
import tuning from '../content/tuning.json';
import { scenarioById, FIRST_SCENARIO, SCENARIOS } from '../content/scenarios';
import { StatusBar } from './StatusBar';
import { TabBar, visibleTabs, type TabId } from './TabBar';
import { Band, defaultStore, startingGame } from '../screens/Band';
import { Sheet } from '../components/Sheet';
import { UnlockCard, pendingIntros, unlockInfo } from '../components/UnlockCard';
import { requestSection } from '../components/Section';
import { BriefStrip } from '../components/BriefStrip';
import { ResultSlip } from '../components/ResultSlip';
import type { ObjectiveShape } from '../components/objectives';
import { Studio } from '../screens/Studio';
import { Release } from '../screens/Release';
import { Gigs } from '../screens/Gigs';
import { PrFixer } from '../screens/PrFixer';
import { Briefing } from '../screens/Briefing';
import { NewGame } from '../screens/NewGame';
import { LevelSelect } from '../screens/LevelSelect';
import { bestScore, createCampaign, emptyProgress, hasStarted, type Campaign } from '../state/campaign';
import { tuningFor, mergeTuning, difficultyOf, rulesFor, type Tunable } from '../sim/difficulty';
import { WeekSummary } from '../screens/WeekSummary';
import { Ending, type LevelScore } from '../screens/Ending';
import { Saves } from '../screens/Saves';
import { levelTitle } from '../screens/LevelSelect';
import { ActionBar } from '../components/ActionBar';
import posterArt from '../assets/poster-guitar-head.svg';
import { fmt } from '../components/MemberCard';
import { advanceWeek, type ObjectiveDef, type WeekContext, type WeekTuning } from '../sim/advanceWeek';
import type { WeekSummary as Summary } from '../sim/events';
import { canKeepPlaying } from '../state/store';
import { createSaves, memoryBackend, openBackend, type KV, type Saves as SavesApi } from '../state/save';
import type { Difficulty, GameState } from '../state/types';
import './frame.css';

/** g56: a screen can send the player to another tab (the race card's "Go to the Studio"). */
const SCREENS: Record<TabId, (p: { store?: undefined; onJump?: (tab: string, section?: string) => void }) => preact.JSX.Element> = {
  band: Band,
  studio: Studio,
  release: Release,
  gigs: Gigs,
  prFixer: PrFixer,
};

/** The level a game is on. An id nobody knows (an old save) plays as the first level. */
const scenarioOf = (s: GameState) => scenarioById(s.scenarioId) ?? FIRST_SCENARIO;

/** The week's context for a game: the level's overrides, then that game's difficulty (Normal is untouched). */
const weekContextFor = (s: GameState): WeekContext => {
  const scenario = scenarioOf(s);
  const rules = rulesFor(scenario.id, difficultyOf(s));
  return {
  tuning: tuningFor(mergeTuning(tuning as Tunable & typeof tuning, scenario.tuningOverrides), difficultyOf(s)).week as WeekTuning,
  scenario: { turnLimitWeeks: scenario.turnLimitWeeks, objectives: scenario.objectives as ObjectiveDef[] },
  rules,
  };
};

const store = defaultStore;

// ---- Saves: opened once, on first use ----

let backendPromise: Promise<KV> | null = null;
const getBackend = (): Promise<KV> => (backendPromise ??= openBackend().catch(() => memoryBackend()));
const getSaves = (): Promise<SavesApi> => getBackend().then(createSaves);
/** Campaign progress: same storage as the saves, its own key. */
const getCampaign = (): Promise<Campaign> => getBackend().then(createCampaign);

/** ?debug=1 opens every level that has files, and stops wins being recorded. */
const isDebug = (): boolean => new URLSearchParams(window.location.search).get('debug') === '1';
/** The "something new" cards stay quiet in debug mode unless ?debug=1&intro=1. */
const showsIntros = (): boolean => !isDebug() || new URLSearchParams(window.location.search).get('intro') === '1';

// ---- The seed for a new game: ?seed=N makes a run repeatable (tests use it); otherwise it is different each time ----

function pickSeed(): number {
  const fromUrl = Number(new URLSearchParams(window.location.search).get('seed'));
  if (Number.isInteger(fromUrl) && fromUrl > 0) return fromUrl;
  return (Date.now() % 1_000_000_000) + 1;
}

type Phase = 'title' | 'loadMenu' | 'credits' | 'levels' | 'setup' | 'briefing' | 'game' | 'summary' | 'ending';
interface Review { summary: Summary; before: GameState }

/** Actions the player could still spend this week, on the tabs they can see. */
function unusedActions(s: GameState): number {
  return visibleTabs(scenarioOf(s).unlockedSystems).reduce((n, t) => n + (s.actionsLeft[t.id] ?? 0), 0);
}

/** g45: the level after this one that has files, or null. */
const nextLevelId = (id: string): string | null => SCENARIOS[SCENARIOS.findIndex((s) => s.id === id) + 1]?.id ?? null;

/** g47: the line under Continue, saying what it continues: the next level after a win, else the level and week. */
function continueLine(s: GameState): string {
  const t = en.frame.title;
  const next = s.outcome?.result === 'won' && !s.freePlay ? nextLevelId(s.scenarioId) : null;
  if (next) return fmt(t.continueNext, { level: levelTitle(next) });
  return fmt(t.continueLine, { level: levelTitle(s.scenarioId), week: s.week, limit: scenarioOf(s).turnLimitWeeks });
}

/** g47: the title poster (design/g38, option B: the guitar head). Load a game only shows when there are saves. */
function Title(props: { continueFrom: GameState | null; hasSaves: boolean; started: boolean; onContinue: () => void; onNew: () => void; onLoad: () => void; onCredits: () => void }) {
  const t = en.frame.title;
  const [a, and, b] = en.app.titleWords;
  const levels = <button type="button" class={`btn${props.continueFrom ? '' : ' primary'}`} onClick={props.onNew}>{props.started ? t.levels : t.newGame}</button>;
  const load = props.hasSaves && <button type="button" class="btn" onClick={props.onLoad}>{t.load}</button>;
  return (
    <section class="frame-screen title-screen">
      <figure class="poster">
        <span class="poster-tape poster-tape--left" aria-hidden="true" />
        <span class="poster-tape poster-tape--right" aria-hidden="true" />
        <img class="poster-art" src={posterArt} alt={t.posterAlt} />
        <div class="poster-words">
          <h1 class="poster-title"><span>{a}</span> <span class="sr-only">{and}</span> <span>{b}</span></h1>
          <span class="poster-amp" aria-hidden="true">&amp;</span>
          <p class="poster-strap">{en.app.strapline}</p>
          <p class="poster-small">{t.posterSmall}</p>
        </div>
      </figure>
      <nav class="title-buttons" aria-label={t.menu}>
        {props.continueFrom && <>
          <button type="button" class="btn primary" onClick={props.onContinue}>{t.continue}</button>
          <p class="title-note">{continueLine(props.continueFrom)}</p>
        </>}
        {props.continueFrom && load ? <div class="title-pair">{levels}{load}</div> : <>{levels}{load}</>}
        <button type="button" class="btn" onClick={props.onCredits}>{t.credits}</button>
      </nav>
    </section>
  );
}

export function App() {
  const [phase, setPhase] = useState<Phase>('title');
  const [tab, setTab] = useState<TabId>('band');
  const [review, setReview] = useState<Review | null>(null);
  const [canContinue, setCanContinue] = useState(false);
  /** g47: the autosave, for the line under Continue, and whether any save exists (Load a game hides without one) */
  const [continueState, setContinueState] = useState<GameState | null>(null);
  const [hasSaves, setHasSaves] = useState(false);
  /** g45: the player has started a game before, so the title offers Levels instead of New game */
  const [started, setStarted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [menu, setMenu] = useState<null | 'menu' | 'save' | 'load'>(null);
  const [seed, setSeed] = useState(0);
  const [levelId, setLevelId] = useState(FIRST_SCENARIO.id);
  /** systems whose "something new" card is still to show at the start of this level */
  const [intros, setIntros] = useState<string[]>([]);
  const [introTotal, setIntroTotal] = useState(0);
  /** After Show me: the tab the player was sent to. Remaining cards wait until they leave it. */
  const [holdTab, setHoldTab] = useState<string | null>(null);
  /** g44: the run that just ended beat the stored best score for its level and difficulty */
  const [newBest, setNewBest] = useState(false);
  const [oldBest, setOldBest] = useState<number | null>(null);
  /** g67: every level's best score at any difficulty, for the end of the campaign */
  const [levelScores, setLevelScores] = useState<LevelScore[]>([]);
  const state = store.state.value;

  useEffect(() => { if (holdTab !== null && tab !== holdTab) setHoldTab(null); }, [tab, holdTab]);

  useEffect(() => {
    if (phase !== 'title') return;
    void getSaves().then(async (s) => {
      const l = await s.list();
      const auto = l.some((x) => x.slot === 'auto' && x.meta !== null && !x.problem);
      setCanContinue(auto);
      setHasSaves(l.some((x) => x.meta !== null && !x.problem));
      const r = auto ? await s.load('auto') : null;
      setContinueState(r?.ok ? r.state : null);
    });
  }, [phase]);

  useEffect(() => {
    void getCampaign().then((c) => c.load()).then((p) => setStarted(hasStarted(p))).catch(() => undefined);
  }, []);

  // g67: winning the last level ends the campaign: the score screen adds up the best from each level
  const finished = phase === 'ending' && state.outcome?.result === 'won' && nextLevelId(state.scenarioId) === null;
  useEffect(() => {
    if (!finished) return;
    void getCampaign().then((c) => c.load()).catch(emptyProgress).then((p) => setLevelScores(SCENARIOS.map(({ id }) => {
      const scores = Object.values(p.bests?.[id] ?? {});
      if (id === state.scenarioId && state.score) scores.push(state.score.total);   // debug mode doesn't file this run's
      return { id, best: scores.length > 0 ? Math.max(...scores) : null };
    })));
  }, [finished]);

  function begin(s: GameState) {
    store.replace(s);
    setTab('band');
    setMenu(null);
    setPhase(s.outcome ? 'ending' : 'game');
    setIntros([]);
    setHoldTab(null);
    if (!s.outcome && showsIntros()) {
      const unlocked = scenarioOf(s).unlockedSystems;
      void getCampaign().then((c) => c.load()).then((p) => { const list = pendingIntros(unlocked, p.introduced); setIntroTotal(list.length); setIntros(list); }).catch(() => {});
    }
  }

  /** Closes the card for the first waiting system, remembers it was shown, and optionally goes to its section. */
  function dismissIntro(showMe: boolean) {
    const system = intros[0];
    if (!system) return;
    setIntros(intros.slice(1));
    if (!isDebug()) void getCampaign().then((c) => c.markIntroduced(system));
    const info = unlockInfo(system);
    if (showMe && info) { setTab(info.tab as TabId); requestSection(info.section); setHoldTab(info.tab); }
  }

  function startNew(withSeed: number) {
    setSeed(withSeed);
    setPhase('levels');
  }

  /** g45: Continue. A level that was won (and not carried on in free play) goes on to the next level's setup. */
  function continueFrom(s: GameState) {
    const next = s.outcome?.result === 'won' && !s.freePlay ? nextLevelId(s.scenarioId) : null;
    if (next) { setSeed(pickSeed()); setLevelId(next); setPhase('setup'); } else begin(s);
  }

  /** g45: Keep playing after the ending. Free play saves like any game. */
  function keepPlaying() {
    store.dispatch({ type: 'keepPlaying', args: {} });
    void getSaves().then((s) => s.autosave(store.get()));
    setTab('band');
    setPhase('game');
  }

  function chooseLevel(id: string) {
    setLevelId(id);
    setPhase('setup');
  }

  function setUp(name: string, difficulty: Difficulty) {
    store.replace(startingGame(seed, { name, difficulty, levelId }));
    setStarted(true);
    if (!isDebug()) void getCampaign().then((c) => c.markStarted()).catch(() => undefined);
    setPhase('briefing');
  }

  function advance() {
    setConfirming(false);
    const before = store.get();
    const res = advanceWeek(before, weekContextFor(before));
    store.replace(res.state);
    setNewBest(false);
    setOldBest(null);
    // g48: the score screen also shows the best this run had to beat
    if (res.state.outcome && !res.state.freePlay && !isDebug()) {
      void getCampaign().then(async (c) => {
        const old = bestScore(await c.load(), res.state.scenarioId, difficultyOf(res.state));
        const r = await c.recordRun(res.state);
        setOldBest(old); setNewBest(r.newBest);
      }).catch(() => undefined);
    }
    void getSaves().then((s) => s.autosave(res.state));
    setCanContinue(true);
    setReview({ summary: res.summary, before });
    setPhase('summary');
  }

  const unused = unusedActions(state);
  const startAdvance = () => (unused > 0 ? setConfirming(true) : advance());

  if (phase === 'credits') {
    const c = en.frame.credits;
    return (
      <div class="shell">
        <main class="screen">
          <section class="frame-screen">
            <h1 class="stamp">{c.title}</h1>
            <h2>{c.audioHeading}</h2>
            <p class="blurb">{c.audioIntro}</p>
            <ul class="credits-list">
              {(credits as string[]).map((line) => <li key={line}>{line}</li>)}
            </ul>
            <ActionBar><button type="button" class="btn rm-actionbar__back" onClick={() => setPhase('title')}>{c.back}</button></ActionBar>
          </section>
        </main>
      </div>
    );
  }

  if (phase === 'title' || phase === 'loadMenu') {
    return (
      <div class="shell">
        <main class="screen">
          {phase === 'title' ? (
            <Title
              continueFrom={canContinue ? continueState : null}
              hasSaves={hasSaves}
              started={started || canContinue}
              onContinue={() => void getSaves().then((s) => s.continueGame()).then((r) => { if (r.ok) continueFrom(r.state); })}
              onNew={() => startNew(pickSeed())}
              onLoad={() => setPhase('loadMenu')}
              onCredits={() => setPhase('credits')}
            />
          ) : (
            <section class="frame-screen">
              <h1 class="stamp">{en.frame.saves.loadTitle}</h1>
              <SavesLoader onLoad={begin} />
              <ActionBar><button type="button" class="btn rm-actionbar__back" onClick={() => setPhase('title')}>{en.frame.saves.back}</button></ActionBar>
            </section>
          )}
        </main>
      </div>
    );
  }

  if (phase === 'levels') {
    return (
      <div class="shell"><main class="screen">
        <LevelSelect load={() => getCampaign().then((c) => c.load()).catch(emptyProgress)} debug={isDebug()}
          onPlay={chooseLevel} onBack={() => setPhase('title')} />
      </main></div>
    );
  }

  if (phase === 'setup') {
    return (
      <div class="shell"><main class="screen">
        <NewGame seed={seed} levelId={levelId} onNext={setUp} onBack={() => setPhase('levels')} />
      </main></div>
    );
  }

  if (phase === 'briefing') {
    return (
      <div class="shell"><main class="screen">
        <Briefing levelId={state.scenarioId} onStart={() => begin(store.get())} onBack={() => setPhase('title')} />
      </main></div>
    );
  }

  if (phase === 'summary' && review) {
    return (
      <div class="shell"><main class="screen">
        <WeekSummary summary={review.summary} before={review.before} after={state}
          onDone={() => setPhase(state.outcome ? 'ending' : 'game')} />
      </main></div>
    );
  }

  if (phase === 'ending') {
    return (
      <div class="shell"><main class="screen">
        <Ending state={state} newBest={newBest} oldBest={oldBest} allSix={finished ? levelScores : undefined} onRetry={() => { store.replace(startingGame(state.seed, { name: state.band.name, difficulty: difficultyOf(state), levelId: state.scenarioId })); setSeed(state.seed); begin(store.get()); }}
          onNext={state.outcome?.result === 'won' && nextLevelId(state.scenarioId) ? () => { setSeed(pickSeed()); setLevelId(nextLevelId(state.scenarioId)!); setPhase('setup'); } : undefined}
          onKeep={canKeepPlaying(state) ? keepPlaying : undefined}
          onTitle={() => setPhase('title')} />
      </main></div>
    );
  }

  const Screen = SCREENS[tab];
  return (
    <div class="shell" data-seed={seed || undefined}>
      <StatusBar state={state} turnLimit={scenarioOf(state).turnLimitWeeks} onMenu={() => setMenu('menu')} onEndWeek={startAdvance}
        onJump={(to, section) => { setTab(to as TabId); if (section) requestSection(section); }} />
      <BriefStrip state={state} actionsLeft={unused} onTitle={() => setPhase('title')}
        onJump={(to, section) => { setTab(to as TabId); if (section) requestSection(section); }}
        objectives={scenarioOf(state).objectives as ObjectiveShape[]}
        secondary={((scenarioOf(state) as { secondaryObjectives?: ObjectiveShape[] }).secondaryObjectives ?? [])} />
      <main class="screen" role="tabpanel">
        <Screen onJump={(to, section) => { setTab(to as TabId); if (section) requestSection(section); }} />
      </main>
      <ResultSlip store={store} />
      <TabBar active={tab} unlocked={scenarioOf(state).unlockedSystems} onSelect={setTab} />

      {intros.length > 0 && (holdTab === null || tab !== holdTab) && (
        <UnlockCard key={intros[0]} system={intros[0]} index={introTotal - intros.length} total={introTotal}
          onGotIt={() => dismissIntro(false)} onShowMe={() => dismissIntro(true)} />
      )}

      {confirming && (
        <Sheet title={fmt(en.frame.advance.confirmTitle, { week: state.week })} onClose={() => setConfirming(false)}>
          <p>{unused === 1 ? en.frame.advance.unusedOne : fmt(en.frame.advance.unused, { n: unused })}</p>
          <div class="frame-actions">
            <button type="button" class="btn" onClick={() => setConfirming(false)}>{en.frame.advance.keep}</button>
            <button type="button" class="btn primary big" onClick={advance}>{en.frame.advance.go}</button>
          </div>
        </Sheet>
      )}

      {menu === 'menu' && (
        <Sheet title={en.frame.saves.menuTitle} onClose={() => setMenu(null)}>
          <div class="menu-list">
            <button type="button" class="btn" onClick={() => setMenu('save')}>{en.frame.saves.saveTitle}</button>
            <button type="button" class="btn" onClick={() => setMenu('load')}>{en.frame.saves.loadAnother}</button>
            <button type="button" class="btn" onClick={() => { setMenu(null); setPhase('title'); }}>{en.frame.saves.toTitle}</button>
          </div>
        </Sheet>
      )}
      {menu === 'save' && (
        <Sheet title={en.frame.saves.saveTitle} onClose={() => setMenu('menu')}>
          <SavesSaver state={state} />
        </Sheet>
      )}
      {menu === 'load' && (
        <Sheet title={en.frame.saves.loadTitle} onClose={() => setMenu('menu')}>
          <SavesLoader onLoad={begin} />
        </Sheet>
      )}
    </div>
  );
}

/** Waits for the saves to open, then shows the slots. */
function useSaves(): SavesApi | null {
  const [saves, setSaves] = useState<SavesApi | null>(null);
  useEffect(() => { void getSaves().then(setSaves); }, []);
  return saves;
}

function SavesLoader({ onLoad }: { onLoad: (s: GameState) => void }) {
  const saves = useSaves();
  return saves ? <Saves mode="load" saves={saves} onLoad={onLoad} /> : null;
}

function SavesSaver({ state }: { state: GameState }) {
  const saves = useSaves();
  return saves ? <Saves mode="save" saves={saves} state={state} /> : null;
}
