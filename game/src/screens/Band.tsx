// Band.tsx -- the Band tab: the lineup, the hire market, and what you can do for each member.
// Hire, fire, rest, train and gifts all live in sim/band.ts; this screen only asks for them.
//
// The screen reads one shared game store. Until the new-game flow (g10) exists it starts its own
// Scenario 1 game, so the tab works on its own; g10 passes the real store in.

import { useState } from 'preact/hooks';
import en from '../content/en.json';
import tuning from '../content/tuning.json';
import { scenarioById, scenarioTextById, FIRST_SCENARIO } from '../content/scenarios';
import { Sheet } from '../components/Sheet';
import { MemberCard, Meter, bioText, fmt, money, quirkText } from '../components/MemberCard';
import { createStore, newGame, type Store } from '../state/store';
import { gameStream, intIn } from '../state/rng';
import type { Difficulty, GameState } from '../state/types';
import { rulesFor, rulesForState, startingCashFor } from '../sim/difficulty';
import {
  fireMember, giftMember, hireMember, restMember, severanceFor, startBand, trainMember,
  type ActionResult, type Refusal,
} from '../sim/band';
import './band.css';

const refusalText = (e: Refusal): string => (en.band.refusal as Record<string, string>)[e] ?? e;
const giftName = (id: string): { name: string; blurb: string } => en.gifts.find((g) => g.id === id) ?? { name: id, blurb: '' };

// ---- The game this screen starts with, until g10 supplies one ----

const DEV_SEED = 2001;

/** The random band name for a seed. Shuffle 0 is the name the game has always picked; each shuffle after it is a new one. */
export function randomBandName(seed: number, shuffle = 0): string {
  const r = shuffle === 0 ? gameStream(seed, 1, 'band-name') : gameStream(seed, 1, 'band-name', shuffle);
  const n = en.names.band;
  return n.patterns[intIn(r, 0, n.patterns.length - 1)]
    .replace('{a}', n.a[intIn(r, 0, n.a.length - 1)])
    .replace('{b}', n.b[intIn(r, 0, n.b.length - 1)]);
}

/** What the player typed, tidied: trimmed and cut to 32 characters. Blank gives back the fallback. */
export function cleanBandName(typed: string, fallback: string): string {
  const t = typed.trim().slice(0, 32).trim();
  return t === '' ? fallback : t;
}

/** A fresh game of the chosen level (First Steps when none is named) for the given seed (g10's New game and Retry use this). */
export function startingGame(seed: number = DEV_SEED, options: { name?: string; difficulty?: Difficulty; levelId?: string } = {}): GameState {
  const scenario = scenarioById(options.levelId ?? FIRST_SCENARIO.id) ?? FIRST_SCENARIO;
  const difficulty = options.difficulty ?? 'normal';
  const bandName = cleanBandName(options.name ?? '', randomBandName(seed));
  const base = newGame({
    seed, scenarioId: scenario.id, bandName, style: 'rock', cash: startingCashFor(tuning, difficulty, scenario.startingCash), actionsPerHub: 0,
  });
  const levelText = scenarioTextById(scenario.id) ?? {};
  const word = (key: string): string => key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), levelText) as string;
  const fixedMembers = scenario.startingRoster.fixedMembers?.map((f) => ({ id: f.id, name: word(f.nameKey), traits: f.traits, skill: f.skill, bio: f.bio, quirk: f.quirk, quote: f.quote }));
  const roster = {
    roles: scenario.startingRoster.roles, skillRange: scenario.startingRoster.skillRange as [number, number], lockedMembers: scenario.startingRoster.lockedMembers,
    ...(fixedMembers ? { fixedMembers } : {}),
  };
  const seeded = startBand({ ...base, actionsLeft: { ...tuning.week.actionsPerHub } }, roster, rulesFor(scenario.id, difficulty).band);
  const started = scenario.startingHype > 0 ? { ...seeded, band: { ...seeded.band, hype: scenario.startingHype } } : seeded;
  // Normal is stored as "no difficulty" so a Normal game is byte-for-byte the game it always was.
  return difficulty === 'normal' ? started : { ...started, difficulty };
}

/** Shared with the other tabs (Studio, g06) so they all see one game until g10 passes the real store in. */
export const defaultStore = createStore(startingGame());

// ---- A bottom sheet ----

// g19a: the one Sheet now lives in components/Sheet.tsx. Re-exported so the other screens' imports still work.
export { Sheet };

type SheetState =
  | { kind: 'market' }
  | { kind: 'member'; id: string }
  | { kind: 'gift'; id: string }
  | { kind: 'fire'; id: string };

/** A button that is switched off when the action wouldn't work, and says why. */
function ActionButton(props: { label: string; hint?: string; error: Refusal | null; onClick: () => void; danger?: boolean }) {
  return (
    <div class="action-row">
      <button type="button" class={`btn big${props.danger ? ' danger' : ''}`} disabled={props.error !== null} onClick={props.onClick}>
        {props.label}
      </button>
      <span class="why">{props.error ? refusalText(props.error) : props.hint}</span>
    </div>
  );
}

// ---- The screen ----

export function Band({ store = defaultStore }: { store?: Store } = {}) {
  const state = store.state.value;
  // g13a: wages, hire fees and the hire pool as this game's level sets them
  const rules = rulesForState(state).band;
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [note, setNote] = useState('');

  const members = state.band.members;
  const open = sheet && 'id' in sheet ? members.find((m) => m.id === sheet.id) ?? null : null;
  const close = () => setSheet(null);

  /** Runs an action: on success saves the new state and says what happened, otherwise says why not. */
  function run(res: ActionResult, done: (r: ActionResult) => string, then?: () => void) {
    if (res.error) { setNote(refusalText(res.error)); return; }
    store.replace(res.state);
    setNote(done(res));
    then?.();
  }

  const noteLine = note && <p class="note" role="status">{note}</p>;

  return (
    <section class="band-screen">
      <h1 class="stamp">{en.screens.band.title}</h1>

      <div class="band-summary">
        <div class="stat-line"><span>{en.band.cash}</span><strong>{money(state.cash)}</strong></div>
        <div class="stat-line"><span>{en.band.actionsLeft}</span><strong>{state.actionsLeft.band}</strong></div>
        <Meter label={en.band.chemistry} value={state.band.chemistry * 100} />
      </div>

      <div class="row">
        <h2 class="section">{en.band.lineupHeading}</h2>
        <button type="button" class="btn primary" onClick={() => { setNote(''); setSheet({ kind: 'market' }); }}>
          {en.band.openMarket}
        </button>
      </div>

      {!sheet && noteLine}

      {members.length === 0 && <p class="blurb">{en.band.empty}</p>}
      <div class="lineup">
        {members.map((m) => (
          <MemberCard
            key={m.id}
            member={m}
            lowMood={rules.mood.lowMood}
            footer={<>{money(m.weeklyWage)}{en.band.perWeek}</>}
            actions={
              <button type="button" class="btn" aria-label={fmt(en.band.manageLabel, { name: m.name })}
                onClick={() => { setNote(''); setSheet({ kind: 'member', id: m.id }); }}>
                {en.band.manage}
              </button>
            }
          />
        ))}
      </div>

      {sheet?.kind === 'market' && (
        <Sheet title={en.band.marketTitle} onClose={close}>
          <p class="blurb">{en.band.marketBlurb}</p>
          {noteLine}
          {state.market.hirePool.length === 0 && <p class="blurb">{en.band.marketEmpty}</p>}
          {state.market.hirePool.map((c) => {
            const dry = hireMember(state, { candidateId: c.id }, rules);
            return (
              <MemberCard
                key={c.id}
                member={c}
                lowMood={rules.mood.lowMood}
                footer={<>{money(c.weeklyWage)}{en.band.perWeek}</>}
                actions={
                  <div class="action-row">
                    <span class="hire-fee">{en.band.hireFee} {money(rules.wages.hireFee)}</span>
                    <button type="button" class="btn primary" disabled={dry.error !== null}
                      aria-label={fmt(en.band.hireLabel, { name: c.name })}
                      onClick={() => run(hireMember(state, { candidateId: c.id }, rules), (r) => fmt(en.band.done.hired, { name: r.member!.name }))}>
                      {en.band.hire}
                    </button>
                    {dry.error && <span class="why">{refusalText(dry.error)}</span>}
                  </div>
                }
              />
            );
          })}
        </Sheet>
      )}

      {sheet?.kind === 'member' && open && (
        <Sheet title={open.name} onClose={close}>
          {noteLine}
          <MemberCard member={open} lowMood={rules.mood.lowMood} footer={<>{money(open.weeklyWage)}{en.band.perWeek}</>} />
          {(bioText(open) || quirkText(open)) && (
            <div class="member-bio">
              {bioText(open) && <p>{bioText(open)}</p>}
              {quirkText(open) && <p><strong>{en.members.quirkLabel}</strong> {quirkText(open)}</p>}
            </div>
          )}
          <ActionButton
            label={en.band.rest} hint={en.band.restBlurb}
            error={restMember(state, { memberId: open.id }, rules).error}
            onClick={() => run(restMember(state, { memberId: open.id }, rules), () => fmt(en.band.done.resting, { name: open.name }))}
          />
          <ActionButton
            label={`${en.band.train} (${money(rules.band.training.cost)})`} hint={en.band.trainBlurb}
            error={trainMember(state, { memberId: open.id }, rules).error}
            onClick={() => run(trainMember(state, { memberId: open.id }, rules), (r) => fmt(en.band.done.trained, { name: open.name, gain: r.gain ?? 0 }))}
          />
          <ActionButton
            label={en.band.gift} hint={en.band.giftBlurb}
            error={state.actionsLeft.band < rules.band.actionCost.gift ? 'noActions' : null}
            onClick={() => { setNote(''); setSheet({ kind: 'gift', id: open.id }); }}
          />
          {open.locked
            ? <p class="note">{fmt(en.band.lockedNote, { name: open.name })}</p>
            : (
              <ActionButton
                label={`${en.band.fire} (${money(severanceFor(open, rules))})`} danger
                error={fireMember(state, { memberId: open.id }, rules).error}
                onClick={() => { setNote(''); setSheet({ kind: 'fire', id: open.id }); }}
              />
            )}
        </Sheet>
      )}

      {sheet?.kind === 'gift' && open && (
        <Sheet title={fmt(en.band.giftTitle, { name: open.name })} onClose={close}>
          {noteLine}
          {rules.gifts.map((g) => {
            const dry = giftMember(state, { memberId: open.id, giftId: g.id }, rules).error;
            const text = giftName(g.id);
            return (
              <div class="gift-row" key={g.id}>
                <div class="gift-text"><strong>{text.name}</strong><span>{text.blurb}</span></div>
                <button type="button" class="btn" disabled={dry !== null} aria-label={fmt(en.band.giveLabel, { gift: text.name })}
                  onClick={() => run(
                    giftMember(state, { memberId: open.id, giftId: g.id }, rules),
                    (r) => fmt(en.band.done[r.reaction === 'loved' ? 'giftLoved' : r.reaction === 'liked' ? 'giftLiked' : 'giftMeh'], { name: open.name }),
                    () => setSheet({ kind: 'member', id: open.id }),
                  )}>
                  {money(g.cost)}
                </button>
                {dry && <span class="why">{refusalText(dry)}</span>}
              </div>
            );
          })}
          <button type="button" class="btn" onClick={() => setSheet({ kind: 'member', id: open.id })}>{en.band.back}</button>
        </Sheet>
      )}

      {sheet?.kind === 'fire' && open && (
        <Sheet title={en.band.fire} onClose={close}>
          <p>{fmt(en.band.fireConfirm, { name: open.name, amount: money(severanceFor(open, rules)) })}</p>
          <div class="row">
            <button type="button" class="btn danger big"
              onClick={() => run(fireMember(state, { memberId: open.id }, rules), (r) => fmt(en.band.done.fired, { name: r.member!.name }), close)}>
              {en.band.fireYes}
            </button>
            <button type="button" class="btn big" onClick={() => setSheet({ kind: 'member', id: open.id })}>{en.band.fireNo}</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
