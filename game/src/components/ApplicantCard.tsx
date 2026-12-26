// ApplicantCard.tsx -- g65 (design/g63 screens 07 and 08): somebody who answered an advert, as an inbox card. Who they are,
// what they want, their letter, then Take them on or Turn them down (which is also what happens if they're ignored).
// g72: while the band is away on tour, that they join when it's home. g70: several can write for one job, so the card says where this one is in the pile and what an answer does to the others.

import en from '../content/en.json';
import { scenarioTextById } from '../content/scenarios';
import type { Applicant, GameState } from '../state/types';
import { advertFor, pileFor, takeOnRefusal } from '../sim/adverts';
import { fireMember } from '../sim/band';
import { rulesForState } from '../sim/difficulty';
import { homeWeek } from '../sim/tour';
import { Meter, fmt, money, roleName, traitName } from './MemberCard';

const t = en.adverts.applicant;

/** A level's words for its adverts (its text file's "adverts"). */
export interface AdvertWords {
  places: Record<string, { name: string; inside: string; short: string; hint: string }>;
  onlyOne: string;
  letters: { id: string; tag: string; text: string }[];
  nobodyWrote: string[];
}
export const advertWords = (s: Pick<GameState, 'scenarioId'>): AdvertWords =>
  (scenarioTextById(s.scenarioId) as { adverts?: AdvertWords } | undefined)?.adverts ?? { places: {}, onlyOne: '', letters: [], nobodyWrote: [] };
export const placeWords = (s: Pick<GameState, 'scenarioId'>, id: string) => advertWords(s).places[id] ?? { name: id, inside: id, short: id, hint: '' };

/** "a drummer" */
export const whoFor = (role: string): string => (en.adverts.who as Record<string, string>)[role] ?? role;
/** "Drummer" */
export const jobName = (role: string): string => (en.trouble.who as Record<string, string>)[role] ?? role;
/** "three" */
export const numberWord = (n: number): string => (en.tour.numbers as string[])[n] ?? String(n);
/** What people call them: the name without the nickname. */
export const firstName = (name: string): string => name.split(' ')[0];

export function ApplicantCard({ state, applicant: a, onTakeOn, onTurnDown }: {
  state: GameState; applicant: Applicant; onTakeOn: () => void; onTurnDown: () => void;
}) {
  const m = a.member;
  const headId = `applicant-${m.id}`;
  const over = !advertFor(state, m.role);
  const why = takeOnRefusal(state, m.id);
  const holder = why === 'roleTaken' ? state.band.members.find((x) => x.role === m.role) : undefined;
  const stuck = !!holder && fireMember(state, { memberId: holder.id }, rulesForState(state).band).error === 'tooFewMembers';
  const home = homeWeek(state);   // g72: null unless they're away
  const pile = pileFor(state, a);
  const others = pile.length - 1;
  const letter = advertWords(state).letters.find((l) => l.id === a.letter)?.text;
  return (
    <article class="decision-card applicant" aria-labelledby={headId}>
      <div class="decision-top">
        <span class="decision-tag">{t.tag}</span>
        <span class="decision-deadline">{t.deadline}</span>
      </div>
      <div class="applicant-who">
        <div>
          {others > 0 && <p class="rm-label applicant-pile">{fmt(t.pile, { job: jobName(m.role), n: pile.findIndex((x) => x.member.id === m.id) + 1, total: pile.length })}</p>}
          <h3 class="decision-headline" id={headId}>{m.name}</h3>
          <p class="applicant-saw">{fmt(t.saw, { place: placeWords(state, a.placeId).inside })}</p>
        </div>
        <span class="role-stamp">{roleName(m.role)}</span>
      </div>
      <div class="applicant-meters">
        <Meter label={en.band.meter.skill} value={m.skill} />
        <Meter label={en.band.meter.star} value={m.starQuality} />
      </div>
      <dl class="rm-boxes rm-boxes--two">
        <div class="rm-box"><dt class="rm-label">{t.wants}</dt><dd>{money(m.weeklyWage)}{en.band.perWeek}</dd></div>
        <div class="rm-box"><dt class="rm-label">{t.known}</dt>{m.traits.length === 0 ? <dd>{t.knownNothing}</dd> : m.traits.map((x) => <dd key={x}>{traitName(x)}</dd>)}</div>
      </dl>
      {letter && <p class="applicant-letter">{fmt(en.members.quoteFormat, { quote: letter })}</p>}
      <div class="decision-choices" role="radiogroup" aria-label={t.answer}>
        <button type="button" class="choice-row" role="radio" aria-checked={false} aria-disabled={why !== null} onClick={() => { if (!why) onTakeOn(); }}>
          <span class="choice-title">{t.takeOn}</span>
          <span class="choice-hint">
            {holder
              ? <><b>{fmt(t.filled, { who: whoFor(m.role) })}</b> {fmt(stuck ? t.tooFew : t.letGo, { name: firstName(holder.name) })}</>
              : <>{home !== null ? fmt(over ? t.takeOnHintAwayOver : t.takeOnHintAway, { week: home }) : over ? t.takeOnHintOver : t.takeOnHint}{others > 0 && ` ${others === 1 ? t.othersOne : fmt(t.othersMany, { n: numberWord(others) })}`}</>}
          </span>
        </button>
        <button type="button" class="choice-row" role="radio" aria-checked={false} onClick={onTurnDown}>
          <span class="choice-title">{t.turnDown}</span>
          <span class="choice-ignored">{en.decisions.ifIgnored}</span>
          <span class="choice-hint">{holder ? t.turnDownHintFilled : others > 1 ? fmt(t.turnDownHintOthersMany, { n: numberWord(others) }) : others === 1 ? t.turnDownHintOthersOne : over ? t.turnDownHintOver : t.turnDownHint}</span>
        </button>
      </div>
    </article>
  );
}
