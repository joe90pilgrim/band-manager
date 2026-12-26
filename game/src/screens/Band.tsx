// Band.tsx -- the Band tab: the lineup, the hire market, and what you can do for each member.
// g65: on a level that hires by advert, the adverts take the market's place (sim/adverts.ts).
// Hire, fire, rest, train and gifts all live in sim/band.ts; this screen only asks for them.
//
// The screen reads one shared game store. Until the new-game flow (g10) exists it starts its own
// Scenario 1 game, so the tab works on its own; g10 passes the real store in.

import { useEffect, useRef, useState } from 'preact/hooks';
import en from '../content/en.json';
import { toast } from '../components/Toast';
import tuning from '../content/tuning.json';
import { scenarioById, scenarioTextById, FIRST_SCENARIO } from '../content/scenarios';
import { Sheet } from '../components/Sheet';
import { TabTitle, backWords, memberWords as tourMemberWords } from '../components/Tour';
import { awayLeg, backIsOut, homeWeek, legEnd } from '../sim/tour';
import { CREW_JOBS, crewWages, hasCrew, hireCrewRefusal, letGoRefusal, type CrewJob, type CrewRules } from '../sim/crew';
import { Sections, type SectionDef } from '../components/Section';
import { MemberCard, Meter, RustBar, bioText, fmt, money, quirkText, roleName } from '../components/MemberCard';
import { createStore, newGame, type Store } from '../state/store';
import { gameStream, intIn } from '../state/rng';
import type { BandRole, Difficulty, GameState } from '../state/types';
import { difficultyOf, rulesFor, rulesForState, startingCashFor } from '../sim/difficulty';
import {
  fireMember, giftMember, hireMember, restMember, rustStage, severanceFor, startBand, trainMember,
  type ActionResult, type Refusal,
} from '../sim/band';
import { feudOf, feudSetupFor, noteGift, peaceTalks, stateIndex, type FeudSetup, type TalksRefusal } from '../sim/feud';
import type { BandMember, FeudState } from '../state/types';
import { keepBusyRefusal, riskView, taskById, type KeepBusyRefusal, type RiskView, type TroubleRules } from '../sim/trouble';
import {
  bedsFree, isAway, nextBedWeek, occupied, overallRefusal, sendRefusal, stayCount, stayWeeks, backWeekIf, type RehabRules, type SendRefusal,
} from '../sim/rehab';
import { venueById } from '../sim/gigs';
import {
  closeGap, lessonOf, lessonRefusal, lessonsThisWeek, memberLessonRefusal, teacherById, type LessonRules,
} from '../sim/lessons';
import { advertFor, advertRefusal, joiningMembers, placeById, roleRefusal, runningAdverts, withoutMarket, type AdvertRules } from '../sim/adverts';
import { advertWords, firstName, placeWords, whoFor } from '../components/ApplicantCard';
import {
  changeLook, hypeLimit, imageOf, imageWord, lookPrice, lookRefusal, soundOf, suitsSound, type ImageRules, type LookChoice,
} from '../sim/image';
import charityShopArt from '../assets/looks/look-charity-shop.svg';
import leatherStudsArt from '../assets/looks/look-leather-and-studs.svg';
import shoulderPadsArt from '../assets/looks/look-shoulder-pads.svg';
import frillsEyelinerArt from '../assets/looks/look-frills-and-eyeliner.svg';
import safetyPinsArt from '../assets/looks/look-safety-pins.svg';
import matchingJumpersArt from '../assets/looks/look-matching-jumpers.svg';
import { startCatalogue } from '../sim/catalogue';
import { dateForWeek, formatDate } from '../sim/calendar';
import './band.css';

/** g34: a gift to a feuding sibling is remembered, so a gift to both in one week calms the feud. */
const withGiftNoted = (r: ActionResult, memberId: string): ActionResult => (r.error ? r : { ...r, state: noteGift(r.state, memberId) });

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
  const fixedMembers = scenario.startingRoster.fixedMembers?.map((f) => ({ id: f.id, name: word(f.nameKey), traits: f.traits, skill: f.skill, ...(f.ego !== undefined ? { ego: f.ego } : {}), ...(f.starQuality !== undefined ? { starQuality: f.starQuality } : {}), ...(f.stamina !== undefined ? { stamina: f.stamina } : {}), ...(f.peakSkill !== undefined ? { peakSkill: f.peakSkill } : {}), ...(f.founder ? { founder: true } : {}), bio: f.bio, quirk: f.quirk, quote: f.quote }));
  const roster = {
    roles: scenario.startingRoster.roles, skillRange: scenario.startingRoster.skillRange as [number, number], lockedMembers: scenario.startingRoster.lockedMembers,
    ...(fixedMembers ? { fixedMembers } : {}),
  };
  const rules = rulesFor(scenario.id, difficulty);
  const hired = startBand({ ...base, actionsLeft: { ...tuning.week.actionsPerHub } }, roster, rules.band);
  const cast = rules.adverts ? withoutMarket(hired) : hired;   // g65
  const seeded = rules.catalogue ? startCatalogue(cast, rules.catalogue) : cast;   // g58: the old hits
  const started = scenario.startingHype > 0 ? { ...seeded, band: { ...seeded.band, hype: scenario.startingHype } } : seeded;
  // Normal is stored as "no difficulty" so a Normal game is byte-for-byte the game it always was.
  return difficulty === 'normal' ? started : { ...started, difficulty };
}

/** Shared with the other tabs (Studio, g06) so they all see one game until g10 passes the real store in. */
export const defaultStore = createStore(startingGame());

// ---- g64: a level that starts with nobody ----

const nb = en.noBand;

/** True while a level that hires by advert has nobody in the band: each tab says what's missing instead of its usual contents. */
export const noBandYet = (s: GameState): boolean => s.band.members.length === 0 && !!rulesForState(s).adverts;

/** The closed note on the other tabs: what's missing, and the way to the Band tab. */
export function NoBandNote({ tab, onJump }: { tab: 'studio' | 'release' | 'gigs' | 'prFixer'; onJump?: (tab: string) => void }) {
  return (
    <div class="rm-closed no-band" role="note">
      <span class="rm-tag">{nb.tag}</span>
      <h3>{nb[tab].title}</h3>
      <p>{nb[tab].line}</p>
      <button type="button" class="btn primary" onClick={() => onJump?.('band')}>{nb.go}</button>
    </div>
  );
}

/** The five jobs and their line icons (design/g63 screen 01). */
const PLACES: readonly (readonly [string, preact.JSX.Element])[] = [
  ['vocals', <><circle cx="24" cy="11" r="7.5" /><path d="M18.5 7.5L27.5 16.5M17.5 14.5L5 28l3 3 13.5-12.5" /></>],
  ['guitar', <path d="M30 4l-14 14M27 3l6 6M16 17c-3-3-6 0-6 3-5 0-8 5-5 9 3 5 9 3 10-2 4 0 6-4 3-7z" />],
  ['bass', <path d="M33 3L15 21M27 4l5 5M24 7l5 5M15 19c-4-2-7 1-7 4-4 1-6 5-3 8 3 4 8 2 9-2 4-1 5-5 1-10z" />],
  ['drums', <><ellipse cx="18" cy="16" rx="13" ry="5"/><path d="M5 16v11c0 3 6 5 13 5s13-2 13-5V16M3 3l12 11M33 3L21 14"/></>],
  ['keys', <path d="M3 11h30v15H3zM10 11v8M16 11v8M23 11v8M29 11v8M6 26v6M30 26v6" />],
];

// ---- g65: adverts (design/g63 screens 01 and 03 to 06) ----

const at = en.adverts;
const weeksLeft = (n: number): string => (n === 1 ? at.running.week : fmt(at.running.weeks, { n }));

/**
 * The places nobody has filled. One with an advert running is solid, with where it went and how long it has left. Once
 * somebody has joined, running adverts come first and every empty place gets its own Advertise button.
 */
function Places({ state, rules, onAdvertise }: { state: GameState; rules: AdvertRules; onAdvertise: (role: string) => void }) {
  const started = state.band.members.length > 0;
  const open = PLACES.filter(([role]) => !state.band.members.some((m) => m.role === role));
  const shown = started ? [...open.filter(([r]) => advertFor(state, r)), ...open.filter(([r]) => !advertFor(state, r))] : open;
  if (shown.length === 0) return null;
  return (
    <ul class="places">
      {shown.map(([role, icon]) => {
        const ad = advertFor(state, role);
        const joining = joiningMembers(state).find((m) => m.role === role);   // g72: taken on while the band is away
        return (
          <li class={`place${ad ? ' place--ad' : ''}`} key={role}>
            <svg class="place-ico" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">{icon}</svg>
            {ad ? (
              <div class="place-body">
                <div class="place-top"><h3>{roleName(role)}</h3><span class="rm-tape rm-tape--outline">{at.running.tag}</span></div>
                <p class="place-where">{placeWords(state, ad.placeId).name}</p>
                <div class="place-weeks">
                  <span class="weeks" aria-hidden="true">{Array.from({ length: rules.weeks }, (_, i) => <span key={i} class={i < ad.weeksLeft ? 'on' : ''} />)}</span>
                  <span class="rm-label">{weeksLeft(ad.weeksLeft)}</span>
                </div>
                {ad.week === state.week ? <p>{at.running.fresh}</p> : ad.quiet && <p>{at.running.quiet}</p>}
              </div>
            ) : (
              <>
                <div class="place-body"><h3>{roleName(role)}</h3><p>{joining ? fmt(at.applicant.joining, { name: firstName(joining.name), week: homeWeek(state) ?? state.week }) : nb.nobody}</p></div>
                {started && !joining && <button type="button" class="btn" aria-label={fmt(at.advertiseLabel, { who: whoFor(role) })} onClick={() => onAdvertise(role)}>{at.advertise}</button>}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "a singer", "a singer and a drummer", "a singer, a bassist and a drummer" */
const listOf = (roles: readonly string[]): string => {
  const w = roles.map(whoFor);
  return w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')}${at.and}${w[w.length - 1]}`;
};

/** "Place an advert": who you're after, where it goes with what each place costs, and Place it in a footer that stays put. */
function AdvertSheet({ state, store, rules, start, onClose }: { state: GameState; store: Store; rules: AdvertRules; start: string; onClose: () => void }) {
  const s = at.sheet;
  const roles = PLACES.map(([role]) => role);
  const offBy = (why: string) => roles.filter((r) => roleRefusal(state, r) === why);
  const [role, setRole] = useState<string | null>([start, ...roles].find((r) => roleRefusal(state, r) === null) ?? null);
  const dear = rules.places.filter((p) => p.price > state.cash);
  const [placeId, setPlaceId] = useState<string | null>(rules.places.find((p) => p.price <= state.cash)?.id ?? null);
  const place = placeId === null ? undefined : placeById(rules, placeId);
  const why = role === null || !place ? 'none' : advertRefusal(state, { role, placeId: place.id }, rules);
  const numbers = en.rehab.numbers;

  function put() {
    if (why || role === null || !place) return;
    const before = store.get();
    if (store.dispatch({ type: 'placeAdvert', args: { role: role as BandRole, placeId: place.id } }) === before) return;
    onClose();
    toast(store, s.slip, fmt(s.slipDetail, { who: (en.trouble.who as Record<string, string>)[role], place: placeWords(state, place.id).inside }));
  }

  return (
    <Sheet title={s.title} onClose={onClose}>
      <div class="advert-q" role="radiogroup" aria-label={s.who}>
        <p class="advert-ask">{s.who}</p>
        <div class="advert-roles">
          {roles.map((r) => {
            const off = roleRefusal(state, r) !== null;
            return <button type="button" key={r} class="advert-role" role="radio" aria-checked={role === r} disabled={off} onClick={() => setRole(r)}>{roleName(r)}</button>;
          })}
        </div>
        {offBy('running').length > 0 && <p class="lesson-note">{fmt(s.isRunning, { who: listOf(offBy('running')) })}</p>}
        {offBy('roleTaken').length > 0 && <p class="lesson-note">{fmt(s.isFilled, { who: listOf(offBy('roleTaken')) })}</p>}
      </div>
      <div class="advert-q lesson-choices" role="radiogroup" aria-label={s.where}>
        <p class="advert-ask">{s.where}</p>
        {rules.places.map((p) => {
          const words = placeWords(state, p.id);
          const short = p.price - state.cash;
          return (
            <button type="button" key={p.id} class="choice-row rm-choice--cost" role="radio" aria-checked={placeId === p.id} aria-disabled={short > 0}
              onClick={() => { if (short <= 0) setPlaceId(p.id); }}>
              <span class="lesson-radio" aria-hidden="true" />
              <span class="choice-title">{words.name}</span>
              <span class="rm-choice__cost">{short > 0 ? <span class="lesson-short">{fmt(s.short, { amount: money(short) })}</span> : money(p.price)}</span>
              <span class="choice-hint">{words.hint}</span>
            </button>
          );
        })}
      </div>
      {dear.length > 0 && (
        <p class="lesson-note">
          <b>{fmt(s.have, { cash: money(state.cash) })}</b> {dear.length === rules.places.length ? s.haveNone : dear.length === rules.places.length - 1 ? advertWords(state).onlyOne : ''}
        </p>
      )}
      <p class="lesson-note">{rules.weeks === 1 ? s.noteOne : fmt(s.note, { weeks: numbers[rules.weeks] ?? rules.weeks })}</p>
      <div class="rm-sheet__foot">
        <span class="lesson-sum">
          <span class="rm-label">{role === null ? s.allDone : why === 'noActions' ? s.noActions : fmt(rules.actions === 1 ? s.foot : s.footMany, { n: rules.actions })}</span>
          {place && <b>{money(place.price)}</b>}
        </span>
        <button type="button" class="btn primary rm-sheet__main" disabled={why !== null} onClick={put}>{s.button}</button>
      </div>
    </Sheet>
  );
}

// ---- g66: the look and Image (design/g63 screens 10 to 15) ----

const im = en.image;
const LOOK_ART: Record<string, string> = {
  charityShop: charityShopArt, leatherStuds: leatherStudsArt, shoulderPads: shoulderPadsArt,
  frillsEyeliner: frillsEyelinerArt, safetyPins: safetyPinsArt, matchingJumpers: matchingJumpersArt,
};
interface LookWords { name: string; line: string; good: string; bad: string; glorious: string }
const imageText = (s: GameState) => scenarioTextById(s.scenarioId)?.image as { looks: Record<string, LookWords>; stylist: string[] } | undefined;
const lookWords = (s: GameState, id: string): LookWords => imageText(s)?.looks[id] ?? { name: id, line: '', good: '', bad: '', glorious: '' };

/** The box that says the limit is what's holding hype back. Also used by the week review. */
export function HeldBackLine({ limit }: { limit: number }) {
  return <p class="limit limit--on"><b>{fmt(im.heldLead, { limit })}</b> {im.held}</p>;
}

/** Image and Hype, always one above the other, and what one does to the other. Used here and in the brief sheet. */
export function ImageHypePair({ state, rules }: { state: GameState; rules: ImageRules }) {
  const image = imageOf(state, rules);
  const hype = Math.round(state.band.hype);
  const limit = hypeLimit(image, rules);
  const word = im.words[imageWord(image, rules)];
  const stops = limit === null ? im.noLimit : fmt(im.stopsAt, { n: limit });
  const [before, after] = im.notYet.split('{limit}');
  const row = (label: string, value: number, note: string, end: number | null) => (
    <div class="pair__row" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}
      aria-valuetext={fmt(im.meterImage, { n: value, word: note })}>
      <div class="pair__head"><span class="rm-label">{label}</span><span class="pair__word">{note}</span><b>{value}</b></div>
      <div class="pair__track" aria-hidden="true">
        <span class="pair__now" style={{ width: `${value}%` }} />
        {end !== null && end < 100 && <><span class="pair__shut" style={{ left: `${end}%` }} /><span class="pair__stop" style={{ left: `${end}%` }} /></>}
      </div>
    </div>
  );
  return (
    <>
      <div class="pair">
        {row(im.image, image, word, null)}
        {row(im.hype, hype, stops, limit)}
      </div>
      {limit === null ? <p class="limit">{fmt(im.clear, { n: rules.noLimitFrom })}</p>
        : hype >= limit ? <HeldBackLine limit={limit} />
          : <p class="limit">{before}<b>{limit}</b>{after}</p>}
    </>
  );
}

/** The picture of the look, or two dashed outlines before there is one. */
function LookPicture({ id, name }: { id: string | undefined; name: string }) {
  return (
    <div class={`look__pic${id ? '' : ' look__pic--none'}`}>
      {id ? <img src={LOOK_ART[id]} alt={name} /> : (
        <svg viewBox="0 0 100 124" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="5 4" stroke-linejoin="round">
          <circle cx="27" cy="26" r="11" /><path d="M12 120V48Q27 38 42 48V120" /><circle cx="73" cy="26" r="11" /><path d="M58 120V48Q73 38 88 48V120" />
        </svg>
      )}
    </div>
  );
}

function LookSection({ state, rules, onSort }: { state: GameState; rules: ImageRules; onSort: () => void }) {
  const id = state.image?.look;
  const words = id ? lookWords(state, id) : null;
  return (
    <div class="rm-card">
      <div class="look">
        <LookPicture id={id} name={words?.name ?? ''} />
        <div class="look__body">
          <p class="rm-label">{im.wearing}</p>
          <h3>{words?.name ?? im.none}</h3>
          <p>{words?.line ?? im.noneLine}</p>
        </div>
      </div>
      <ImageHypePair state={state} rules={rules} />
      <button type="button" class={words ? 'btn' : 'btn primary'} onClick={onSort}>{words ? im.change : im.sortOut}</button>
    </div>
  );
}

/** "Sort out the look": a stylist or yourself, and if it's yourself, one of the pictures. */
function LookSheet({ state, store, rules, onClose }: { state: GameState; store: Store; rules: ImageRules; onClose: () => void }) {
  const t = im.sheet;
  const hows = ['stylist', 'diy'] as const;
  const [how, setHow] = useState<LookChoice['how'] | null>(hows.find((h) => lookPrice(h, rules) <= state.cash) ?? null);
  const [lookId, setLookId] = useState<string | null>(null);
  const sound = soundOf(state);
  const soundName = (s: string): string => (im.sound as Record<string, string>)[s] ?? s;
  const choice: LookChoice | null = how === 'stylist' ? { how } : how === 'diy' && lookId ? { how, lookId } : null;
  const why = choice ? lookRefusal(state, choice, rules) : 'noLook';
  const wearing = state.image?.look;
  const price = how ? money(lookPrice(how, rules)) : '';
  const actions = rules.actions === 1 ? t.action : fmt(t.actions, { n: rules.actions });
  const noActions = state.actionsLeft.band < rules.actions;

  function go() {
    if (!choice || why) return;
    const from = imageOf(state, rules);
    const out = changeLook(state, choice, rules);   // the same draw the store makes, so the pop-up can say how it went
    const before = store.get();
    if (store.dispatch({ type: 'changeLook', args: choice }) === before) return;
    const to = out.state.image!.value;
    const limit = hypeLimit(to, rules);
    const stylist = imageText(state)?.stylist ?? [];
    const words = lookWords(state, out.state.image!.look);
    const line = out.result === 'stylist' ? stylist[state.week % Math.max(1, stylist.length)] ?? '' : words[out.result!];
    onClose();
    toast(store, im.slip, `${fmt(limit === null ? im.slipClear : to >= from ? im.slipUp : im.slipDown, { from, to, limit: limit ?? '' })} ${line}`);
  }

  const hint = (h: LookChoice['how']): string => (h === 'stylist'
    ? fmt(how === h ? t.stylistHintOn : t.stylistHint, { lo: rules.stylist.image[0], hi: rules.stylist.image[1] })
    : how === h ? fmt(t.diyHintOn, { lo: rules.diy.suits[0], hi: rules.diy.suits[1], otherLo: rules.diy.other[0], otherHi: rules.diy.other[1] }) : t.diyHint);

  return (
    <Sheet title={t.title} onClose={onClose}>
      {wearing && (
        <div class="look">
          <LookPicture id={wearing} name={lookWords(state, wearing).name} />
          <div class="look__body">
            <p class="rm-label">{im.wearingNow}</p>
            <h3>{lookWords(state, wearing).name}</h3>
            <p>{fmt(im.slipping, { n: imageOf(state, rules), fade: rules.fade })}</p>
          </div>
        </div>
      )}
      <div class="lesson-choices" role="radiogroup" aria-label={t.how}>
        {hows.map((h) => {
          const short = lookPrice(h, rules) - state.cash;
          return (
            <button type="button" key={h} class="choice-row rm-choice--cost" role="radio" aria-checked={how === h} aria-disabled={short > 0}
              onClick={() => { if (short <= 0) setHow(h); }}>
              <span class="lesson-radio" aria-hidden="true" />
              <span class="choice-title">{h === 'stylist' ? t.stylist : t.diy}</span>
              <span class="rm-choice__cost">{short > 0 ? <span class="lesson-short">{fmt(t.short, { amount: money(short) })}</span> : money(lookPrice(h, rules))}</span>
              <span class="choice-hint">{hint(h)}</span>
            </button>
          );
        })}
      </div>
      {how === 'diy' && (
        <>
          <p class="look-sound"><b>{fmt(t.yourSound, { sound: soundName(sound) })}</b> {fmt(t.glorious, { n: en.rehab.numbers[Math.round(1 / rules.diy.gloriousChance)] ?? Math.round(1 / rules.diy.gloriousChance) })}</p>
          <div class="lookgrid" role="radiogroup" aria-label={t.pick}>
            {rules.looks.map((l) => {
              const name = lookWords(state, l.id).name;
              const suits = suitsSound(l, sound);
              const fit = suits ? t.suitsYou : fmt(t.suits, { styles: l.suits.map(soundName).join(', ') });
              return (
                <button type="button" key={l.id} class="lookpick" role="radio" aria-checked={lookId === l.id} aria-label={fmt(t.lookLabel, { name, fit })}
                  onClick={() => setLookId(l.id)}>
                  <img src={LOOK_ART[l.id]} alt="" />
                  <b>{name}</b>
                  <span class={suits ? 'lookpick__fit' : undefined}>{fit}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
      <p class="lesson-note">{t.replaces}{how === 'diy' || !wearing ? ` ${fmt(t.slips, { fade: rules.fade })}` : ''}</p>
      <div class="rm-sheet__foot">
        <span class="lesson-sum">
          <span class="rm-label">{noActions ? t.noActions : how === 'diy' ? fmt(t.cost, { price, actions }) : actions}</span>
          {how === 'stylist' && <b>{price}</b>}
          {how === 'diy' && <b>{lookId ? lookWords(state, lookId).name : t.noLook}</b>}
        </span>
        <button type="button" class="btn primary rm-sheet__main" disabled={why !== null} onClick={go}>{how === 'stylist' ? t.hire : t.wear}</button>
      </div>
    </Sheet>
  );
}

// ---- A bottom sheet ----

// g19a: the one Sheet now lives in components/Sheet.tsx. Re-exported so the other screens' imports still work.
export { Sheet };

type SheetState =
  | { kind: 'market' }
  | { kind: 'advert'; role: string }
  | { kind: 'look' }
  | { kind: 'member'; id: string }
  | { kind: 'gift'; id: string }
  | { kind: 'fire'; id: string }
  | { kind: 'busy'; id: string }
  | { kind: 'rehab'; id: string }
  | { kind: 'lesson'; id: string }
  | { kind: 'crewHire'; job: CrewJob }
  | { kind: 'crewLetGo'; job: CrewJob };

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

// ---- g34: the sibling feud ----

const ft = en.feud;
const feudStateName = (id: string): string => (ft.states as Record<string, string>)[id] ?? id;

/** The four-block meter. `state` is 0 to 3; `fresh` marks the block that has just filled (it grows in, with motion on). */
export function FeudBlocks({ state, fresh = false, label }: { state: number; fresh?: boolean; label?: string }) {
  const name = feudStateName(['gettingOn', 'bickering', 'rows', 'edge'][state] ?? '');
  const blocks = [0, 1, 2, 3].map((i) => <span key={i} class={`rm-meter__seg${i <= state ? ' on' : ''}${fresh && i === state ? ' newseg' : ''}`} />);
  return label
    ? <div class="rm-meter" data-state={state} role="meter" aria-label={label} aria-valuemin={1} aria-valuemax={4} aria-valuenow={state + 1} aria-valuetext={name}>{blocks}</div>
    : <div class="rm-meter" data-state={state} aria-hidden="true">{blocks}</div>;
}

/** The feud as the screens show it: which state, the two siblings by name, and who is away. */
export function feudView(state: GameState): { setup: FeudSetup; feud: FeudState; idx: number; id: string; names: [string, string] } | null {
  const setup = feudSetupFor(state.scenarioId, difficultyOf(state));
  const feud = feudOf(state, setup);
  if (!setup || !feud || feud.left) return null;
  const idx = stateIndex(feud.level, setup.rules);
  const nameOf = (id: string): string => state.band.members.find((m) => m.id === id)?.name ?? '';
  return { setup, feud, idx, id: setup.rules.states[idx].id, names: [nameOf(feud.members[0]), nameOf(feud.members[1])] };
}

const talksRefusal = (e: TalksRefusal, week: number): string =>
  e === 'doneThisWeek' ? fmt(ft.talks.doneThisWeek, { week: week + 1 }) : ft.talks.refusal[e];

function FeudCard({ state, store }: { state: GameState; store: Store }) {
  const v = feudView(state);
  if (!v) return null;
  const { setup, feud, idx, id, names } = v;
  const talks = setup.rules.peaceTalks;
  const dry = peaceTalks(state).error;
  const awayName = feud.away ? state.band.members.find((m) => m.id === feud.away!.memberId)?.name ?? '' : '';
  const fromIdx = feud.talksWeek === state.week && feud.talksFrom ? setup.rules.states.findIndex((st) => st.id === feud.talksFrom) : -1;
  const downFrom = fromIdx > idx ? feud.talksFrom! : null;
  const label = fmt(ft.label, { a: names[0], b: names[1] });

  function talk() {
    const r = peaceTalks(store.get());
    if (r.error) return;
    store.replace(r.state);
    const nameOf = (mid?: string): string => r.state.band.members.find((m) => m.id === mid)?.name ?? '';
    const to = feudStateName(r.toState ?? '');
    const crossed = r.toState !== r.fromState;
    const detail = r.outcome === 'talkedOut'
      ? fmt(r.backId ? ft.talks.goodBack : crossed ? ft.talks.goodCross : ft.talks.goodSame, { a: names[0], b: names[1], name: nameOf(r.backId), state: to })
      : fmt(crossed ? ft.talks.badCross : ft.talks.badSame, { name: nameOf(r.walkerId), state: to });
    store.announce({ verb: r.outcome === 'talkedOut' ? ft.talks.slipGood : ft.talks.slipBad, detail });
  }

  return (
    <section class="feud-card" aria-label={label}>
      <div class="feud-top">
        <span class="feud-label">{label}</span>
        {downFrom && <span class="feud-tape">{fmt(ft.talks.downFrom, { state: feudStateName(downFrom) })}</span>}
      </div>
      <p class="feud-state" data-state={idx}>{feudStateName(id)}</p>
      <FeudBlocks state={idx} label={ft.meterLabel} />
      <div class="feud-names" data-state={idx} aria-hidden="true">
        {setup.rules.states.map((st, i) => <span key={st.id} class={i === idx ? 'now' : ''}>{feudStateName(st.id)}</span>)}
      </div>
      <p class="feud-feel">{feud.away ? fmt(ft.awayFeel, { name: awayName }) : (ft.feel as Record<string, string>)[id]}</p>
      <div class="feud-talks">
        {dry && dry !== 'noCash' && dry !== 'noActions'
          ? <span class="why">{talksRefusal(dry, state.week)}</span>
          : <span class="feud-cost">{fmt(talks.actions === 1 ? ft.talks.cost : ft.talks.costMany, { actions: talks.actions, cost: money(talks.cost) })}</span>}
        <button type="button" class="btn primary" disabled={dry !== null} onClick={talk}>{ft.talks.button}</button>
      </div>
      {(dry === 'noCash' || dry === 'noActions') && <p class="why">{talksRefusal(dry, state.week)}</p>}
    </section>
  );
}

/** A sibling who has stormed off: no bars and no Manage, when she's due back and what it means. */
function AwayCard({ m, untilWeek, week }: { m: BandMember; untilWeek: number; week: number }) {
  const left = untilWeek - week + 1;
  return (
    <article class="rm-card--away" aria-label={m.name}>
      <header class="member-head">
        <span class="role-stamp">{roleName(m.role)}</span>
        <h3 class="member-name">{m.name}</h3>
        <span class="feud-tag">{ft.away.tag}</span>
      </header>
      <p class="away-story">{ft.away.story}</p>
      <div class="away-boxes">
        <div class="away-box"><span>{ft.away.dueBack}</span><strong>{fmt(ft.away.dueWeek, { week: untilWeek + 1 })}</strong></div>
        <div class="away-box"><span>{ft.away.awayFor}</span><strong>{left === 1 ? ft.away.week1 : fmt(ft.away.weeks, { n: left })}</strong></div>
      </div>
      <p class="away-meaning">{fmt(ft.away.meaning, { name: m.name })}</p>
    </article>
  );
}

// ---- g53: scandal risk and keeping egos busy (design/g51 screens 01 to 04) ----

const tt = en.trouble;
const rt = en.rehab;
const riskWord = (v: RiskView): string => tt.risk.states[v.level];
const busyRefusal = (e: KeepBusyRefusal): string => tt.keepBusy.refusal[e];

/** Why the marker says what it does, from only what the roll uses: ego, traits and what they're doing this week. */
export function riskWhy(m: BandMember, v: RiskView, rules: TroubleRules): string {
  const r = tt.risk;
  if (v.doing.kind === 'away') return '';
  if (v.doing.kind === 'busy') return fmt(r.why.busy, { doing: (r.doing as Record<string, string>)[v.doing.what] ?? v.doing.what });
  if (v.freshUntil !== null) return fmt(rt.fresh.why, { week: v.freshUntil });   // g54: the effect is wearing off
  const words = m.traits.filter((t) => (rules.traits[t] ?? 0) > 0).map((t) => (r.traitWords as Record<string, string>)[t] ?? t);
  const lead = words.length === 0 ? fmt(r.lead, { ego: m.ego })
    : words.length === 1 ? fmt(r.leadOne, { ego: m.ego, a: words[0] })
    : fmt(r.leadTwo, { ego: m.ego, a: words[0], b: words[1] });
  const d = v.doing.kind;
  const line = d === 'gig' || d === 'studio' ? r.why[d][v.level as 'trouble' | 'restless' | 'behaving'] : r.why[d];
  return fmt(line, { lead });
}

/** "Next week's paper": the state in words, three blocks and one line saying why. A block that fills grows in from the left. */
export function RiskBox({ m, v, rules }: { m: BandMember; v: RiskView; rules: TroubleRules }) {
  const before = useRef(v.blocks);
  const from = v.blocks > before.current ? before.current : v.blocks;
  useEffect(() => { before.current = v.blocks; });
  const word = riskWord(v);
  return (
    <div class={`rm-risk rm-risk--${v.level}`}>
      <div class="rm-risk__top">
        <span class="rm-label">{tt.risk.label}</span>
        {v.freshUntil !== null && <span class="rm-tape rm-tape--outline">{rt.fresh.tape}</span>}
      </div>
      <div class="rm-risk__row">
        <p class="rm-risk__word">{word}</p>
        <div class="rm-risk__segs" role="meter" aria-label={tt.risk.meterLabel} aria-valuemin={0} aria-valuemax={3} aria-valuenow={v.blocks} aria-valuetext={word}>
          {[0, 1, 2].map((i) => <span key={i} class={`rm-meter__seg${i < v.blocks ? ' on' : ''}${i >= from && i < v.blocks ? ' newseg' : ''}`} />)}
        </div>
      </div>
      <p class="rm-risk__why">{riskWhy(m, v, rules)}</p>
    </div>
  );
}

/** The Lineup's summary on a level with trouble: the worst news first. */
export function lineupSummary(views: readonly RiskView[]): string {
  const away = views.filter((v) => v.level === 'away').length;
  if (away > 0) return fmt(rt.summaryAway, { n: away });   // g54: someone in a bed is the news
  const trouble = views.filter((v) => v.level === 'trouble').length;
  if (trouble > 0) return fmt(tt.risk.summaryTrouble, { n: trouble });
  const restless = views.filter((v) => v.level === 'restless').length;
  return restless > 0 ? fmt(tt.risk.summaryRestless, { n: restless }) : tt.risk.summaryBehaving;
}

/** "Keep them busy": the four tasks as radio rows with their price, and Book it in a footer that stays put. */
function BusySheet({ state, store, m, rules, onClose }: { state: GameState; store: Store; m: BandMember; rules: TroubleRules; onClose: () => void }) {
  const refusal = (id: string) => keepBusyRefusal(state, { memberId: m.id, taskId: id }, rules);
  const [pick, setPick] = useState<string | null>(rules.tasks.find((t) => refusal(t.id) === null)?.id ?? null);
  const chosen = pick !== null && refusal(pick) === null ? taskById(rules, pick) : undefined;
  const price = (cost: number): string => (cost === 0 ? tt.keepBusy.free : money(cost));
  const title = fmt(tt.keepBusy.title, { name: m.name });
  const blocked = rules.tasks.map((t) => refusal(t.id)).find((e) => e !== null && e !== 'noCash');

  function book() {
    if (!chosen) return;
    const before = store.get();
    const after = store.dispatch({ type: 'keepBusy', args: { memberId: m.id, taskId: chosen.id } });
    if (after === before) return;
    onClose();
    toast(store, tt.keepBusy.slipVerb, fmt(tt.keepBusy.slipDetail, { name: m.name, doing: (tt.tasks as Record<string, { doing: string }>)[chosen.id]?.doing ?? chosen.id }));
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <p class="busy-intro">{fmt(tt.keepBusy.intro, { name: m.name })}</p>
      <div class="busy-tasks" role="radiogroup" aria-label={title}>
        {rules.tasks.map((t) => {
          const words = (tt.tasks as Record<string, { name: string; hint: string }>)[t.id] ?? { name: t.id, hint: '' };
          const off = refusal(t.id) !== null;
          const short = t.cost - state.cash;
          return (
            <button type="button" key={t.id} class="choice-row rm-choice--cost" role="radio" aria-checked={chosen?.id === t.id} aria-disabled={off}
              onClick={() => { if (!off) setPick(t.id); }}>
              <span class="choice-title">{words.name}</span>
              <span class="rm-choice__cost">{price(t.cost)}{short > 0 && <small>{fmt(tt.keepBusy.short, { amount: money(short) })}</small>}</span>
              <span class="choice-hint">{words.hint}</span>
            </button>
          );
        })}
      </div>
      <div class="rm-sheet__foot">
        <span class="busy-foot">{blocked ? busyRefusal(blocked) : chosen ? fmt(rules.taskActions === 1 ? tt.keepBusy.foot : tt.keepBusy.footMany, { cost: price(chosen.cost), n: rules.taskActions }) : busyRefusal('noCash')}</span>
        <button type="button" class="btn primary rm-sheet__main" disabled={!chosen} onClick={book}>{tt.keepBusy.book}</button>
      </div>
    </Sheet>
  );
}

// ---- g54: rehab (design/g51 screens 05 to 09) ----

interface RehabText { clinic?: string; blurb?: string; short?: Record<string, string>; in?: Record<string, string> }
const rehabText = (s: GameState): RehabText => (scenarioTextById(s.scenarioId)?.rehab as RehabText | undefined) ?? {};
const shortName = (s: GameState, m: BandMember): string => rehabText(s).short?.[m.id] ?? m.name;
const clinicName = (s: GameState): string => rehabText(s).clinic ?? rt.clinic;
const numberWord = (n: number): string => (rt.numbers as string[])[n] ?? String(n);
/** "23 Nov" for a week on a level with a calendar, otherwise nothing. */
const dateOfWeek = (s: GameState, week: number): string | null => {
  const calendar = scenarioById(s.scenarioId)?.calendar;
  return calendar ? formatDate(dateForWeek(calendar, week), en.status.months) : null;
};
const roleNoun = (m: BandMember): string => ((tt.who as Record<string, string>)[m.role] ?? roleName(m.role)).toLowerCase();

/** Why someone can't go, in the words the confirm step and the Manage sheet share. */
function rehabWords(s: GameState, e: SendRefusal, m: BandMember, rules: RehabRules): string {
  const r = rt.refusal as Record<string, string>;
  const cant = fmt(rt.sheet.cantGo, { names: shortName(s, m) });
  if (e === 'busy') return `${cant} ${fmt(rt.sheet.busyUntil, { week: s.week + 1 })}`;
  if (e === 'resting') return `${cant} ${rt.sheet.restingNow}`;
  if (e === 'bedsFull') return fmt(r.bedsFull, { week: nextBedWeek(s, rules) ?? 0 });
  return r[e] ?? e;
}

/** The bed, drawn with the colours from the theme: empty, or someone asleep in an eye mask. */
function BedArt({ taken }: { taken: boolean }) {
  return (
    <svg class="bed-art" viewBox="0 0 140 62" aria-hidden="true">
      <g class="bed-line">
        <path d="M8 8v48M132 26v30" fill="none" />
        {taken ? (
          <>
            <path class="bed-ink" d="M8 38h124v10H8z" />
            <path class="bed-tape" d="M36 38c4-16 22-15 34-13 16 2 26-6 38 0 10 4 14 8 16 13z" />
            <rect class="bed-card" x="13" y="25" width="24" height="13" />
            <circle class="bed-card" cx="29" cy="20" r="9" />
            <path class="bed-ink" d="M21 18h16v6H21z" />
          </>
        ) : (
          <>
            <path class="bed-card" d="M8 38h124v10H8z" />
            <rect class="bed-card" x="13" y="25" width="28" height="13" />
            <path class="bed-card" d="M52 32h72v6H52z" />
          </>
        )}
      </g>
      {taken && <path class="bed-zzz" d="M50 12h8l-8 9h8M66 4h6l-6 7h6" fill="none" />}
    </svg>
  );
}

/** The Rehab section: the clinic, its beds, and Send someone. */
function RehabSection({ state, rules, onSend }: { state: GameState; rules: RehabRules; onSend: () => void }) {
  const stays = occupied(state);
  const text = rehabText(state);
  const overall = overallRefusal(state, rules);
  const anyone = state.band.members.some((m) => sendRefusal(state, { memberId: m.id }, rules) === null);
  const off = overall !== null || !anyone;
  const reason = overall === 'bedsFull' ? fmt(rt.refusal.bedsFull, { week: nextBedWeek(state, rules) ?? 0 })
    : overall !== null ? (rt.refusal as Record<string, string>)[overall] : rt.refusal.nobody;
  return (
    <>
      <article class="rm-card rehab-clinic" aria-label={clinicName(state)}>
        <div class="rehab-head">
          <p class="rm-label">{rt.clinicLabel}</p>
          <h3 class="rehab-name">{clinicName(state)}</h3>
          <p class="rehab-note">{text.blurb ?? rt.blurb}</p>
        </div>
        <div class="beds">
          {Array.from({ length: rules.beds }, (_, i) => {
            const stay = stays[i];
            const who = stay ? state.band.members.find((m) => m.id === stay.memberId) : undefined;
            const back = stay ? stay.untilWeek + 1 : 0;
            const date = stay ? dateOfWeek(state, back) : null;
            return (
              <div key={i} class={`bed${stay ? ' bed--taken' : ''}`}>
                <span class="rm-label">{fmt(rt.bed, { n: i + 1 })}</span>
                <BedArt taken={!!stay} />
                <p class="bed-who">{stay ? who?.name ?? '' : rt.free}</p>
                <p class="rehab-note">
                  {stay
                    ? <>{rt.backLine} <b>{fmt(rt.backWeek, { week: back })}</b>{date ? fmt(rt.backDate, { date }) : ''}</>
                    : rt.freeLine}
                </p>
              </div>
            );
          })}
        </div>
        <div class="rehab-send">
          {off
            ? <p class="rehab-note">{reason}</p>
            : <p class="rehab-note">{fmt(rules.actions === 1 ? rt.cost : rt.costMany, { actions: rules.actions, fee: money(rules.fee) })}<br />{fmt(rt.awayFor, { weeks: rules.weeks })}</p>}
          <button type="button" class="btn primary" disabled={off} onClick={onSend}>{rt.send}</button>
        </div>
      </article>
      <p class="rehab-note">{fmt(rt.foot, { weeks: numberWord(rules.freshWeeks) })}</p>
    </>
  );
}

/** A member in a bed: the away card, with their own line about the clinic, when they're back and what the band is missing. */
function RehabAwayCard({ state, m, untilWeek }: { state: GameState; m: BandMember; untilWeek: number }) {
  const left = untilWeek - state.week + 1;
  const a = rt.away;
  const story = rehabText(state).in?.[m.id] ?? fmt(a.story, { clinic: clinicName(state) });
  return (
    <article class="rm-card--away" aria-label={m.name}>
      <header class="member-head">
        <span class="role-stamp">{roleName(m.role)}</span>
        <h3 class="member-name">{m.name}</h3>
        <span class="feud-tag">{a.tag}</span>
      </header>
      <p class="away-story">{story}</p>
      <div class="away-boxes">
        <div class="away-box"><span>{a.dueBack}</span><strong>{fmt(a.dueWeek, { week: untilWeek + 1 })}</strong></div>
        <div class="away-box"><span>{a.awayFor}</span><strong>{left === 1 ? a.week1 : fmt(a.weeks, { n: left })}</strong></div>
      </div>
      <p class="away-meaning">{fmt(a.meaning, { role: roleNoun(m) })}</p>
    </article>
  );
}

/** The confirm step: who's going, what it costs, what the band will miss, and no early exit. */
function RehabSheet({ state, store, rules, trouble, start, onClose }: {
  state: GameState; store: Store; rules: RehabRules; trouble: TroubleRules | undefined; start: string; onClose: () => void;
}) {
  const members = state.band.members;
  const sh = rt.sheet;
  const refusal = (m: BandMember): SendRefusal | null => sendRefusal(state, { memberId: m.id }, rules);
  const personOff = (m: BandMember): boolean => { const e = refusal(m); return e === 'away' || e === 'resting' || e === 'busy'; };
  const eligible = members.filter((m) => !personOff(m));
  const riskChance = (m: BandMember): number => (trouble ? riskView(state, m, trouble).chance : 0);
  const best = [...eligible].sort((a, b) => riskChance(b) - riskChance(a))[0];
  const [pick, setPick] = useState<string>(eligible.find((m) => m.id === start)?.id ?? best?.id ?? '');
  const who = eligible.find((m) => m.id === pick);
  const overall = overallRefusal(state, rules);
  const name = who ? shortName(state, who) : '';
  const back = who ? backWeekIf(state, who.id, rules) : 0;
  const away = who ? stayWeeks(state, who.id, rules) : rules.weeks;
  const cannot = members.filter(personOff);
  const reasonOf = (e: SendRefusal | null): string => (e === 'busy' ? fmt(sh.busyUntil, { week: state.week + 1 }) : sh.restingNow);
  const groups = (['busy', 'resting'] as const).map((e) => ({ e, list: cannot.filter((m) => refusal(m) === e) })).filter((g) => g.list.length > 0);
  const gigs = rulesForState(state).gigs;
  const booked = who
    ? state.bookings.filter((b) => !b.result && b.week >= state.week && b.week < back).sort((a, b) => a.week - b.week).map((b) => (b.kind === 'gig'
      ? fmt(b.festival ? sh.bookedFestival : sh.bookedGig, { venue: venueById(gigs, b.venueId ?? '')?.name ?? b.venueId ?? '', week: b.week })
      : fmt(sh.bookedStudio, { week: b.week })))
    : [];
  const smallOf = (m: BandMember): string => {
    const e = refusal(m);
    if (e === 'busy') return sh.busy;
    if (e === 'resting') return sh.resting;
    const n = stayCount(state, m.id);
    if (n > 0) return n === 1 ? sh.beenOnce : fmt(sh.beenMany, { n });
    return trouble ? tt.risk.states[riskView(state, m, trouble).level] : '';
  };

  function send() {
    if (!who || overall !== null) return;
    const before = store.get();
    const after = store.dispatch({ type: 'sendToRehab', args: { memberId: who.id } });
    if (after === before) return;
    onClose();
    toast(store, rt.slipVerb, fmt(rt.slipDetail, { name, clinic: clinicName(state), week: back }));
  }

  return (
    <Sheet title={sh.title} onClose={onClose}>
      <div class="rehab-who">
        <p class="rm-label">{sh.who}</p>
        <div class="rehab-chips" role="radiogroup" aria-label={sh.whoLabel}>
          {members.map((m) => {
            const off = personOff(m);
            const small = smallOf(m);
            return (
              <button type="button" key={m.id} class="rehab-chip" role="radio" aria-checked={m.id === who?.id} disabled={off}
                aria-label={off ? rehabWords(state, refusal(m)!, m, rules) : undefined}
                onClick={() => setPick(m.id)}>
                <span>{shortName(state, m)}</span>
                {small && <small>{small}</small>}
              </button>
            );
          })}
        </div>
        {groups.map((g) => (
          <p class="rehab-note" key={g.e}><b>{fmt(sh.cantGo, { names: g.list.map((m) => shortName(state, m)).join(sh.and) })}</b> {reasonOf(g.e)}</p>
        ))}
      </div>
      <div class="rm-boxes">
        <div class="rm-box"><span class="rm-label">{sh.fee}</span><b>{money(rules.fee)}</b></div>
        <div class="rm-box"><span class="rm-label">{sh.away}</span><b>{fmt(sh.weeks, { n: away })}</b></div>
        <div class="rm-box"><span class="rm-label">{sh.back}</span><b>{who ? fmt(sh.wk, { week: back }) : '–'}</b></div>
      </div>
      {who && (
        <div class="rm-card rehab-while">
          <p class="rehab-while__title">{fmt(sh.while, { name })}</p>
          <ul class="rehab-facts">
            <li><b>{fmt(sh.missing, { role: roleNoun(who) })}</b> {sh.missingGo}</li>
            {booked.length > 0 && <li><b>{sh.booked}</b> {booked.join(sh.bookedJoin)}.</li>}
            <li>{fmt(sh.cant, { wage: money(who.weeklyWage) })}</li>
          </ul>
        </div>
      )}
      {who && <p class="rehab-exit"><b>{sh.noExit}</b> {fmt(sh.noExitLine, { name, week: back })}</p>}
      {overall !== null && <p class="why">{overall === 'bedsFull' ? fmt(rt.refusal.bedsFull, { week: nextBedWeek(state, rules) ?? 0 }) : (rt.refusal as Record<string, string>)[overall]}</p>}
      <div class="rm-sheet__foot rehab-foot">
        <button type="button" class="btn" onClick={onClose}>{sh.notNow}</button>
        <button type="button" class="btn primary rm-sheet__main" disabled={!who || overall !== null} onClick={send}>{who ? fmt(sh.confirm, { name }) : fmt(sh.confirm, { name: '' }).trim()}</button>
      </div>
    </Sheet>
  );
}

// ---- g59: lessons (design/g57 screens 03 to 05) ----

const lt = en.lessons;
interface LessonText {
  teachers?: Record<string, { name: string; with: string; catch: string }>;
  members?: Record<string, { short: string; subject: string; object: string; possessive: string }>;
}
const lessonText = (s: GameState): LessonText => (scenarioTextById(s.scenarioId)?.lessons as LessonText | undefined) ?? {};
const teacherWords = (s: GameState, id: string): { name: string; with: string; catch: string } =>
  lessonText(s).teachers?.[id] ?? { name: id, with: id, catch: '' };
const memberWords = (s: GameState, m: BandMember) =>
  lessonText(s).members?.[m.id] ?? { short: m.name, subject: 'they', object: 'them', possessive: 'their' };

/** Why the Lesson button is off, as the bold lead and the rest of the line. */
function lessonWhy(s: GameState, m: BandMember, rules: LessonRules): { lead: string; text: string } | null {
  const e = memberLessonRefusal(s, m.id, rules);
  if (e !== 'atBest' && e !== 'booked' && e !== 'resting' && e !== 'noActions' && e !== 'onTour') return null;
  const w = memberWords(s, m);
  const booked = lessonOf(s, m.id);
  const line = lt.why[e];
  return {
    lead: line.lead,
    text: fmt(line.text, { ...w, teacher: booked ? teacherWords(s, booked.teacherId).with : '', week: homeWeek(s) ?? s.week }),
  };
}

/** g60 (design/g57 screen 21): a member who has put their back out: how, how many shows they miss, and when they're fine. */
function BackOutCard({ state, m }: { state: GameState; m: BandMember }) {
  const b = en.tour.band;
  const w = tourMemberWords(state, m);
  const words = backWords(state, m.id);
  const leg = awayLeg(state)!;
  const left = state.bookings.filter((x) => x.tour?.leg === leg.id && !x.result).length;
  const subject = w.subject.charAt(0).toUpperCase() + w.subject.slice(1);
  return (
    <article class="rm-card--away" aria-label={m.name}>
      <header class="member-head">
        <span class="role-stamp">{roleName(m.role)}</span>
        <h3 class="member-name">{m.name}</h3>
        <span class="rm-tag">{b.tag}</span>
      </header>
      <p class="back-out">{fmt(b.back, w)}</p>
      <p class="away-story">{fmt(b.line, { how: words?.card ?? '', subject })}</p>
      <div class="away-boxes">
        <div class="away-box"><span>{b.misses}</span><strong>{left === 1 ? b.showOne : fmt(b.shows, { n: left })}</strong></div>
        <div class="away-box"><span>{b.backBox}</span><strong>{fmt(en.status.weekShort, { week: legEnd(leg) + 1 })}</strong></div>
      </div>
      {words && <p class="away-story">{words.plays}</p>}
    </article>
  );
}

/** "Book a lesson": who, how rusty, the three teachers as radio rows, and Book it in a footer that stays put. */
function LessonSheet({ state, store, m, rules, halfwayFrom, onClose }: {
  state: GameState; store: Store; m: BandMember; rules: LessonRules; halfwayFrom: number; onClose: () => void;
}) {
  const refusal = (teacherId: string) => lessonRefusal(state, { memberId: m.id, teacherId }, rules);
  const [pick, setPick] = useState<string | null>(rules.teachers.find((t) => refusal(t.id) === null)?.id ?? null);
  const chosen = pick !== null && refusal(pick) === null ? teacherById(rules, pick) : undefined;
  const w = memberWords(state, m);
  const after = (share: number): number => Math.round(closeGap(m, share, rules.snapWithin));
  const dear = rules.teachers.filter((t) => refusal(t.id) === 'noCash');
  const cost = chosen?.price ?? Math.min(...rules.teachers.map((t) => t.price));

  function book() {
    if (!chosen) return;
    const before = store.get();
    if (store.dispatch({ type: 'bookLesson', args: { memberId: m.id, teacherId: chosen.id } }) === before) return;
    onClose();
    toast(store, lt.slipVerb, fmt(lt.slipDetail, { name: w.short, teacher: teacherWords(state, chosen.id).with }));
  }

  return (
    <Sheet title={lt.title} onClose={onClose}>
      <div class="lesson-who">
        <span class="role-stamp">{roleName(m.role)}</span>
        <h3 class="member-name">{m.name}</h3>
      </div>
      <RustBar member={m} rust={{ halfwayFrom }} />
      <p class="lesson-intro">{lt.intro}</p>
      <div class="lesson-choices" role="radiogroup" aria-label={lt.teacherLabel}>
        {rules.teachers.map((t) => {
          const words = teacherWords(state, t.id);
          const off = refusal(t.id) !== null;
          const short = t.price - state.cash;
          return (
            <button type="button" key={t.id} class="choice-row rm-choice--cost" role="radio" aria-checked={chosen?.id === t.id} aria-disabled={off}
              onClick={() => { if (!off) setPick(t.id); }}>
              <span class="lesson-radio" aria-hidden="true" />
              <span class="choice-title">{words.name}</span>
              <span class="rm-choice__cost">{short > 0 ? <span class="lesson-short">{fmt(lt.short, { amount: money(short) })}</span> : money(t.price)}</span>
              <span class="choice-hint">{fmt(lt.gives, { n: after(t.share) - Math.round(m.skill), pct: Math.round(t.share * 100), catch: words.catch })}</span>
            </button>
          );
        })}
      </div>
      {dear.length > 0
        ? dear.map((t) => (
          <p class="lesson-note" key={t.id}><b>{teacherWords(state, t.id).name}:</b> {fmt(lt.cantAfford, { cash: money(state.cash), price: money(t.price) })}</p>
        ))
        : chosen && <p class="lesson-note">{fmt(lt.forecast, { from: Math.round(m.skill), to: after(chosen.share) })}</p>}
      <div class="rm-sheet__foot lesson-foot">
        <span class="lesson-sum">
          <span class="rm-label">{fmt(rules.actions === 1 ? lt.foot : lt.footMany, { cost: money(cost), n: rules.actions })}</span>
          <b>{w.short}</b>
        </span>
        <button type="button" class="btn primary rm-sheet__main" disabled={!chosen} onClick={book}>{lt.book}</button>
      </div>
    </Sheet>
  );
}

// ---- g61: the tour crew (design/g57 screens 07 to 11) ----

const ct = en.crew;
interface CrewMember { name: string; short: string; subject: string; object: string; history: string; extra: string; busy: string; hired: string; letGo: string }
const crewMember = (s: GameState, job: CrewJob): CrewMember =>
  (scenarioTextById(s.scenarioId) as { crew?: Record<CrewJob, CrewMember> } | undefined)?.crew?.[job]
  ?? { name: ct.jobs[job].title, short: ct.jobs[job].title, subject: 'they', object: 'them', history: '', extra: '', busy: '', hired: '', letGo: '' };
const weekly = (wage: number): string => fmt(ct.perWeek, { wage: money(wage) });

/** What a job does, in words that carry the level's numbers. */
function crewDoes(job: CrewJob, rules: CrewRules): string {
  const off = rules.roadie.travelOff;
  const near = (x: number): boolean => Math.abs(off - x) < 0.005;
  const f = ct.fractions;
  const share = near(1 / 4) ? f.quarter : near(1 / 3) ? f.third : near(1 / 2) ? f.half : fmt(f.other, { pct: Math.round(off * 100) });
  return fmt(ct.jobs[job].does, { pct: Math.round(rules.manager.lessTired * 100), skill: rules.sound.skill, share });
}

export const crewSummary = (s: Pick<GameState, 'crew'>): string => {
  const n = s.crew?.length ?? 0;
  return n === 0 ? ct.summary.none : n === CREW_JOBS.length ? ct.summary.all : fmt(ct.summary.some, { n, of: CREW_JOBS.length });
};

/** The Crew section: what it costs, then one slot for each job, hired or not. */
function CrewSection({ state, rules, onHire, onLetGo }: { state: GameState; rules: CrewRules; onHire: (job: CrewJob) => void; onLetGo: (job: CrewJob) => void }) {
  return (
    <div class="crew-list">
      {state.crew?.length
        ? <p class="crew-line">{ct.wagesBefore} <b>{weekly(crewWages(state, rules))}</b>{ct.wagesAfter}</p>
        : <p class="crew-warn"><span class="crew-warn__mark">{ct.noCrew}</span><span>{ct.warn}</span></p>}
      {CREW_JOBS.map((job) => {
        const on = hasCrew(state, job);
        const who = crewMember(state, job);
        const title = ct.jobs[job].title;
        const no = on ? letGoRefusal(state, { job }, rules) : hireCrewRefusal(state, { job }, rules);
        const why = no === 'onTour' || no === 'legBooked' || no === 'noActions' ? ct.why[no] : null;
        const vars = { busy: who.busy, subject: who.subject, object: who.object };
        return (
          <article key={job} class={`crew ${on ? 'rm-card' : 'crew--empty'}`} aria-label={title}>
            <div class="crew__job">
              <h3>{title}</h3>
              {on ? <span class="rm-tape">{ct.hired}</span> : <span class="rm-label">{ct.nobody}</span>}
            </div>
            {on && <><p class="crew__name">{who.name}</p><p class="crew__history">{who.history}</p></>}
            <p class="crew-line">{crewDoes(job, rules)}</p>
            <div class="crew__foot">
              <b>{weekly(rules[job].wage)}</b>
              <button type="button" class="btn" disabled={no !== null} aria-label={on ? fmt(ct.letGoLabel, { name: who.name }) : fmt(ct.hireLabel, { job: title.toLowerCase() })}
                onClick={() => (on ? onLetGo : onHire)(job)}>
                {on ? ct.letGo : ct.hire}
              </button>
            </div>
            {why && <p class="why"><b>{why.lead}</b> {fmt(why.text, vars)}</p>}
          </article>
        );
      })}
    </div>
  );
}

/** The confirm step: who they are, what they do and what it costs. */
function CrewHireSheet({ state, store, job, rules, onClose }: { state: GameState; store: Store; job: CrewJob; rules: CrewRules; onClose: () => void }) {
  const sh = ct.sheet;
  const who = crewMember(state, job);
  const why = hireCrewRefusal(state, { job }, rules);

  function hire() {
    const before = store.get();
    if (store.dispatch({ type: 'hireCrew', args: { job } }) === before) return;
    onClose();
    toast(store, ct.hiredSlip, who.hired);
  }

  return (
    <Sheet title={ct.jobs[job].hireTitle} onClose={onClose}>
      <p class="rm-label crew-sheet__job">{ct.jobs[job].title}</p>
      <h3 class="crew-sheet__name">{who.name}</h3>
      <p class="crew__history">{who.history}</p>
      <div class="rm-boxes">
        <div class="rm-box"><span class="rm-label">{sh.wage}</span><b>{weekly(rules[job].wage)}</b></div>
        <div class="rm-box"><span class="rm-label">{sh.starts}</span><b>{fmt(en.status.weekShort, { week: state.week })}</b></div>
        <div class="rm-box"><span class="rm-label">{sh.costs}</span><b>{fmt(rules.actions === 1 ? sh.action : sh.actions, { n: rules.actions })}</b></div>
      </div>
      <div class="crew-what">
        <h4>{fmt(sh.does, { subject: who.subject })}</h4>
        <p class="crew-line">{crewDoes(job, rules)} {who.extra}</p>
        <h4>{sh.costsHead}</h4>
        <p class="crew-line">{fmt(sh.costsText, { wage: money(rules[job].wage), object: who.object })}</p>
      </div>
      <div class="rm-sheet__foot crew-foot">
        <button type="button" class="btn" onClick={onClose}>{sh.notNow}</button>
        <button type="button" class="btn primary rm-sheet__main" disabled={why !== null} onClick={hire}>{fmt(sh.hire, { name: who.short })}</button>
      </div>
    </Sheet>
  );
}

function CrewLetGoSheet({ state, store, job, rules, onClose }: { state: GameState; store: Store; job: CrewJob; rules: CrewRules; onClose: () => void }) {
  const l = ct.let;
  const who = crewMember(state, job);
  const why = fmt(`${ct.why.onTour.lead} ${ct.why.onTour.text}`, { busy: who.busy, object: who.object });

  function letGo() {
    const before = store.get();
    if (store.dispatch({ type: 'letCrewGo', args: { job } }) === before) return;
    onClose();
    toast(store, l.slip, fmt(l.slipDetail, { name: who.name }));
  }

  return (
    <Sheet title={l.title} onClose={onClose}>
      <h3 class="crew-sheet__name">{fmt(l.ask, { name: who.name })}</h3>
      <div class="rm-boxes rm-boxes--two">
        <div class="rm-box"><span class="rm-label">{l.saves}</span><b>{weekly(rules[job].wage)}</b></div>
        <div class="rm-box"><span class="rm-label">{l.costs}</span><b>{l.nothing}</b></div>
      </div>
      <p class="crew-line">{ct.jobs[job].goes} {who.letGo}</p>
      <p class="why crew-rule"><b>{l.lead}</b> {fmt(l.mid, { why })}</p>
      <div class="rm-sheet__foot crew-foot">
        <button type="button" class="btn" onClick={onClose}>{fmt(l.keep, { object: who.object })}</button>
        <button type="button" class="btn primary rm-sheet__main" onClick={letGo}>{fmt(l.go, { object: who.object })}</button>
      </div>
    </Sheet>
  );
}

/** g58: the Lineup's summary on a level with rust: how many still aren't at their best. */
export function rustSummary(members: readonly BandMember[], halfwayFrom: number): string {
  const n = members.filter((m) => { const stage = rustStage(m, { halfwayFrom }); return stage !== null && stage !== 'best'; }).length;
  const r = en.band.rust;
  return n === 0 ? r.summaryNone : n === members.length ? fmt(r.summaryAll, { n: numberWord(n) }) : fmt(r.summarySome, { n });
}

// ---- The screen ----

export function Band({ store = defaultStore }: { store?: Store } = {}) {
  const state = store.state.value;
  // g13a: wages, hire fees and the hire pool as this game's level sets them
  const levelRules = rulesForState(state);
  const rules = levelRules.band;
  const trouble = levelRules.trouble;   // g53: scandal risk and tasks, on levels with trouble
  const rehab = levelRules.rehab;   // g54: the clinic, on levels with rehab
  const rust = rules.band.rust;   // g58: rust bars, on a level about getting back to their best
  const lessons = levelRules.lessons;   // g59: lessons take the place of training
  const crew = levelRules.crew;   // g61: the tour crew, a section of its own
  const booked = lessons ? lessonsThisWeek(state).length : 0;
  const outNow = state.band.members.filter((m) => backIsOut(state, m.id)).length;   // g60: bad backs on tour
  const adverts = levelRules.adverts;   // g65: hiring by advert, so no hire market
  const image = levelRules.image;   // g66: the look and Image, a section of its own once somebody has joined
  const canHire = !adverts && (scenarioById(state.scenarioId) ?? FIRST_SCENARIO).unlockedSystems.includes('hiring');
  const empty = noBandYet(state);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [note, setNote] = useState('');

  const members = state.band.members;
  const open = sheet && 'id' in sheet ? members.find((m) => m.id === sheet.id) ?? null : null;
  const close = () => setSheet(null);

  /** Runs an action: on success saves the new state and says what happened, otherwise says why not. */
  function run(res: ActionResult, done: (r: ActionResult) => string, then?: () => void, verb: string = en.slip.verbs.done) {
    if (res.error) { setNote(refusalText(res.error)); return; }
    store.replace(res.state);
    setNote('');
    toast(store, verb, done(res));   // g48: what happened shows as a pop-up, not a line on the page
    then?.();
  }

  const noteLine = note && <p class="note" role="status">{note}</p>;

  // g34: on a level with a feud the meter comes first, then the two siblings joined to it, then everyone else
  const feud = feudView(state)?.feud ?? null;
  const sibs = feud ? feud.members.map((id) => members.find((m) => m.id === id)).filter((m): m is BandMember => !!m) : [];
  const others = members.filter((m) => !sibs.includes(m));
  const views = trouble ? new Map(members.map((m) => [m.id, riskView(state, m, trouble)])) : null;
  const manage = (m: BandMember) => (
    <button type="button" class="btn" aria-label={fmt(en.band.manageLabel, { name: m.name })}
      onClick={() => { setNote(''); setSheet({ kind: 'member', id: m.id }); }}>
      {en.band.manage}
    </button>
  );
  /** g53: Keep busy (wide) and Manage. Switched off when they're already busy, resting or there are no Band actions. */
  const busyActions = (m: BandMember, t: TroubleRules) => {
    const free = [...t.tasks].sort((a, b) => a.cost - b.cost)[0];
    const dry = free ? keepBusyRefusal(state, { memberId: m.id, taskId: free.id }, t) : 'noTask';
    const off = dry !== null && dry !== 'noCash';
    return (
      <>
        <button type="button" class="btn" disabled={off}
          aria-label={fmt(dry === 'busy' ? tt.keepBusy.busyLabel : tt.keepBusy.label, { name: m.name })}
          onClick={() => { setNote(''); setSheet({ kind: 'busy', id: m.id }); }}>
          {tt.keepBusy.button}
        </button>
        {manage(m)}
        {(dry === 'noActions' || dry === 'resting') && <p class="why">{busyRefusal(dry)}</p>}
      </>
    );
  };
  /** g59: Lesson (wide) and Manage, with the reason underneath when it's off. */
  const lessonActions = (m: BandMember, r: LessonRules) => {
    const why = lessonWhy(state, m, r);
    return (
      <>
        <button type="button" class="btn" disabled={why !== null} aria-label={fmt(lt.buttonLabel, { name: m.name })}
          onClick={() => { setNote(''); setSheet({ kind: 'lesson', id: m.id }); }}>
          {lt.button}
        </button>
        {manage(m)}
        {why && <p class="why"><b>{why.lead}</b> {why.text}</p>}
      </>
    );
  };
  /** g65: Train (wide), Rest and Manage, with the reason underneath when one is off (design/g63 screen 06). */
  const quickActions = (m: BandMember) => {
    const train = trainMember(state, { memberId: m.id }, rules).error;
    const rest = restMember(state, { memberId: m.id }, rules).error;
    const why = rest ?? train;
    return (
      <>
        <button type="button" class="btn" disabled={train !== null} aria-label={fmt(at.trainLabel, { name: m.name, cost: money(rules.band.training.cost) })}
          onClick={() => run(trainMember(state, { memberId: m.id }, rules), (r) => fmt(en.band.done.trained, { name: m.name, gain: r.gain ?? 0 }), undefined, en.slip.verbs.trained)}>
          {fmt(at.train, { cost: money(rules.band.training.cost) })}
        </button>
        <button type="button" class="btn" disabled={rest !== null} aria-label={fmt(at.restLabel, { name: m.name })}
          onClick={() => run(restMember(state, { memberId: m.id }, rules), () => fmt(en.band.done.resting, { name: m.name }), undefined, en.slip.verbs.resting)}>
          {at.rest}
        </button>
        {manage(m)}
        {why === 'onTour'
          ? <p class="why"><b>{en.tour.stopAnywhere.off.lead}</b> {fmt(en.tour.stopAnywhere.off.text, { week: homeWeek(state) ?? state.week })}</p>
          : why && <p class="why">{refusalText(why)}</p>}
      </>
    );
  };
  const card = (m: BandMember, sibling: boolean) => backIsOut(state, m.id) ? <BackOutCard key={m.id} state={state} m={m} /> : rehab && isAway(state, m.id) ? (
    <RehabAwayCard key={m.id} state={state} m={m} untilWeek={state.rehab!.stays.find((x) => x.memberId === m.id)!.untilWeek} />
  ) : (
    <MemberCard
      key={m.id}
      member={m}
      lowMood={rules.mood.lowMood}
      footer={<>{money(m.weeklyWage)}{en.band.perWeek}</>}
      rust={rust}
      risk={trouble && views ? <RiskBox m={m} v={views.get(m.id)!} rules={trouble} /> : undefined}
      tape={lessons && lessonOf(state, m.id) ? lt.tape : undefined}
      wideActions={!!trouble || !!lessons || !!adverts}
      actions={trouble ? busyActions(m, trouble) : lessons ? lessonActions(m, lessons) : adverts ? quickActions(m) : (
        <>
          {sibling && <span class="feud-tape">{ft.sibling}</span>}
          {manage(m)}
        </>
      )}
    />
  );

  const lineup = (
    <>
      {members.length === 0 && <p class="blurb">{en.band.empty}</p>}
      <div class="lineup">
        {feud && <FeudCard state={state} store={store} />}
        {sibs.map((m, i) => (
          <div class={`sib-wrap${i === sibs.length - 1 ? ' last' : ''}`} key={m.id}>
            <div class="sib-rail" aria-hidden="true" />
            <div class="sib-tick" aria-hidden="true" />
            {feud!.away?.memberId === m.id ? <AwayCard m={m} untilWeek={feud!.away.untilWeek} week={state.week} /> : card(m, true)}
          </div>
        ))}
        {others.map((m) => card(m, false))}
      </div>
    </>
  );
  // g54: with rehab the tab has two sections, Lineup and Rehab, with a jump row
  const lineupAside = views ? lineupSummary([...views.values()])
    : rust && members.length > 0
      ? (outNow > 0 ? fmt(en.tour.band.out, { n: outNow }) : booked > 0 ? fmt(booked === 1 ? lt.summaryOne : lt.summaryMany, { n: booked }) : rustSummary(members, rust.halfwayFrom))
      : null;
  // g61: with a crew the tab has Lineup and Crew, the same way
  // g65: with adverts it's one section: whoever has joined, then the places still to fill
  const advertise = (role: string) => { setNote(''); setSheet({ kind: 'advert', role }); };
  const adsOut = runningAdverts(state).length;
  const sections: SectionDef[] = adverts ? [{
    id: 'lineup', system: 'band', title: en.band.lineupHeading,
    summary: fmt(adsOut === 0 ? nb.count : adsOut === 1 ? at.summaryOne : at.summaryMany, { n: members.length, total: PLACES.length, adverts: adsOut }),
    body: (
      <>
        {!empty && <div class="lineup">{others.map((m) => card(m, false))}</div>}
        <Places state={state} rules={adverts} onAdvertise={advertise} />
        {empty && adsOut > 0 && adsOut < PLACES.length && <button type="button" class="btn primary" onClick={() => advertise('')}>{at.another}</button>}
      </>
    ),
  }, ...(image && !empty ? [{
    id: 'look', system: 'band', title: im.title, summary: fmt(im.summary, { n: imageOf(state, image) }),
    body: <LookSection state={state} rules={image} onSort={() => { setNote(''); setSheet({ kind: 'look' }); }} />,
  }] : [])] : crew ? [
    { id: 'lineup', system: 'band', title: en.band.lineupHeading, summary: lineupAside ?? undefined, body: lineup },
    {
      id: 'crew', system: 'band', title: ct.title, summary: crewSummary(state),
      body: <CrewSection state={state} rules={crew} onHire={(job) => { setNote(''); setSheet({ kind: 'crewHire', job }); }} onLetGo={(job) => { setNote(''); setSheet({ kind: 'crewLetGo', job }); }} />,
    },
  ] : rehab && views ? [
    { id: 'lineup', system: 'band', title: en.band.lineupHeading, summary: lineupSummary([...views.values()]), body: lineup },
    {
      id: 'rehab', system: 'band', title: rt.title,
      summary: bedsFree(state, rehab) === 0 ? rt.summaryFull : bedsFree(state, rehab) === 1 ? rt.summaryBed : fmt(rt.summaryBeds, { n: bedsFree(state, rehab) }),
      body: <RehabSection state={state} rules={rehab} onSend={() => { setNote(''); setSheet({ kind: 'rehab', id: '' }); }} />,
    },
  ] : [];

  return (
    <section class={`band-screen${adverts ? ' band-screen--adverts' : ''}`}>
      <TabTitle title={en.screens.band.title} state={state}
        aside={adverts ? <span class="rm-label">{state.actionsLeft.band === 1 ? nb.actionsOne : fmt(nb.actionsMany, { n: state.actionsLeft.band })}</span> : undefined} />

      {adverts ? (
        <>
          {empty && adsOut === 0 && (
            <div class="rm-card band-lead">
              <h2>{nb.heading}</h2>
              <p>{nb.blurb}</p>
              <button type="button" class="btn primary" onClick={() => advertise('')}>{at.place}</button>
              <p class="band-lead__cost">{fmt(adverts.actions === 1 ? at.from : at.fromMany, { price: money(Math.min(...adverts.places.map((p) => p.price))), n: adverts.actions })}</p>
            </div>
          )}
          {!empty && (
            <dl class="rm-boxes advert-boxes">
              <div class="rm-box"><dt class="rm-label">{at.boxes.chemistry}</dt><dd>{Math.round(state.band.chemistry * 100)}</dd></div>
              <div class="rm-box"><dt class="rm-label">{at.boxes.wages}</dt><dd>{money(members.reduce((n, m) => n + m.weeklyWage, 0))}{en.band.perWeek}</dd></div>
              <div class="rm-box"><dt class="rm-label">{at.boxes.members}</dt><dd>{fmt(nb.count, { n: members.length, total: PLACES.length })}</dd></div>
            </dl>
          )}
          {!sheet && noteLine}
          <Sections defs={sections} unlocked={['band']} />
        </>
      ) : (<>
      <div class="band-summary">
        <div class="stat-line"><span>{en.band.cash}</span><strong>{money(state.cash)}</strong></div>
        <div class="stat-line"><span>{en.band.actionsLeft}</span><strong>{state.actionsLeft.band}</strong></div>
        <Meter label={en.band.chemistry} value={state.band.chemistry * 100} />
      </div>

      {sections.length > 0 ? (
        <>
          {!sheet && noteLine}
          <Sections defs={sections} unlocked={['band']} />
        </>
      ) : (
        <>
          <div class="row">
            <h2 class="section">{en.band.lineupHeading}</h2>
            {lineupAside !== null
              ? <span class="lineup-aside">{lineupAside}</span>
              : canHire && (
                <button type="button" class="btn primary" onClick={() => { setNote(''); setSheet({ kind: 'market' }); }}>
                  {en.band.openMarket}
                </button>
              )}
          </div>

          {!sheet && noteLine}

          {lineup}
        </>
      )}
      </>)}

      {sheet?.kind === 'look' && image && <LookSheet state={state} store={store} rules={image} onClose={close} />}
      {sheet?.kind === 'advert' && adverts && <AdvertSheet state={state} store={store} rules={adverts} start={sheet.role} onClose={close} />}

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
                      onClick={() => run(hireMember(state, { candidateId: c.id }, rules), (r) => fmt(en.band.done.hired, { name: r.member!.name }), undefined, en.slip.verbs.hired)}>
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
          <MemberCard member={open} lowMood={rules.mood.lowMood} rust={rust} footer={<>{money(open.weeklyWage)}{en.band.perWeek}</>} />
          {(bioText(open) || quirkText(open)) && (
            <div class="member-bio">
              {bioText(open) && <p>{bioText(open)}</p>}
              {quirkText(open) && <p><strong>{en.members.quirkLabel}</strong> {quirkText(open)}</p>}
            </div>
          )}
          {lessons && lessonOf(state, open.id) ? (
            <div class="action-row">
              <button type="button" class="btn big" disabled>{en.band.rest}</button>
              <span class="why">{lt.restBooked}</span>
            </div>
          ) : (
            <ActionButton
              label={en.band.rest} hint={en.band.restBlurb}
              error={restMember(state, { memberId: open.id }, rules).error}
              onClick={() => run(restMember(state, { memberId: open.id }, rules), () => fmt(en.band.done.resting, { name: open.name }), undefined, en.slip.verbs.resting)}
            />
          )}
          {!lessons && (
            <ActionButton
              label={`${en.band.train} (${money(rules.band.training.cost)})`} hint={en.band.trainBlurb}
              error={trainMember(state, { memberId: open.id }, rules).error}
              onClick={() => run(trainMember(state, { memberId: open.id }, rules), (r) => fmt(en.band.done.trained, { name: open.name, gain: r.gain ?? 0 }), undefined, en.slip.verbs.trained)}
            />
          )}
          {rehab && (() => {
            const err = sendRefusal(state, { memberId: open.id }, rehab);
            return (
              <div class="action-row">
                <button type="button" class="btn big" disabled={err !== null} onClick={() => { setNote(''); setSheet({ kind: 'rehab', id: open.id }); }}>{rt.sheet.manage}</button>
                <span class="why">{err ? rehabWords(state, err, open, rehab) : rt.sheet.manageHint}</span>
              </div>
            );
          })()}
          <ActionButton
            label={en.band.gift} hint={en.band.giftBlurb}
            error={state.actionsLeft.band < rules.band.actionCost.gift ? 'noActions' : null}
            onClick={() => { setNote(''); setSheet({ kind: 'gift', id: open.id }); }}
          />
          {open.locked || open.founder
            ? <p class="note">{fmt(open.locked ? en.band.lockedNote : en.band.founderNote, { name: open.name })}</p>
            : (
              <ActionButton
                label={`${en.band.fire} (${money(severanceFor(open, rules))})`} danger
                error={fireMember(state, { memberId: open.id }, rules).error}
                onClick={() => { setNote(''); setSheet({ kind: 'fire', id: open.id }); }}
              />
            )}
        </Sheet>
      )}

      {sheet?.kind === 'busy' && open && trouble && (
        <BusySheet key={open.id} state={state} store={store} m={open} rules={trouble} onClose={close} />
      )}

      {sheet?.kind === 'lesson' && open && lessons && (
        <LessonSheet key={open.id} state={state} store={store} m={open} rules={lessons} halfwayFrom={rust?.halfwayFrom ?? 0} onClose={close} />
      )}

      {sheet?.kind === 'rehab' && rehab && (
        <RehabSheet key={sheet.id} state={state} store={store} rules={rehab} trouble={trouble} start={sheet.id} onClose={close} />
      )}

      {sheet?.kind === 'crewHire' && crew && <CrewHireSheet state={state} store={store} job={sheet.job} rules={crew} onClose={close} />}
      {sheet?.kind === 'crewLetGo' && crew && <CrewLetGoSheet state={state} store={store} job={sheet.job} rules={crew} onClose={close} />}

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
                    withGiftNoted(giftMember(state, { memberId: open.id, giftId: g.id }, rules), open.id),
                    (r) => fmt(en.band.done[r.reaction === 'loved' ? 'giftLoved' : r.reaction === 'liked' ? 'giftLiked' : 'giftMeh'], { name: open.name }),
                    () => setSheet({ kind: 'member', id: open.id }),
                    en.slip.verbs.gift,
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
              onClick={() => run(fireMember(state, { memberId: open.id }, rules), (r) => fmt(en.band.done.fired, { name: r.member!.name }), close, en.slip.verbs.fired)}>
              {en.band.fireYes}
            </button>
            <button type="button" class="btn big" onClick={() => setSheet({ kind: 'member', id: open.id })}>{en.band.fireNo}</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
