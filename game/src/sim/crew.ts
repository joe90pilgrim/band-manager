// crew.ts -- g61: the tour crew, on levels that switch them on ("crew": { "on": true } in their tuningOverrides; Final
// World Tour). Three jobs, one person each: a tour manager, a sound engineer and a roadie.
//
// Hiring takes a Band action. Wages are paid every week from then on, at home and away (sim/steps/payUpkeep.ts); only the
// weeks away go in the tour's accounts. Letting someone go is free, but not once a leg is booked: they stay until it's over.
//
// What each one does is applied where it matters: tiredness and travel in sim/tour.ts, the playing on tour shows in
// sim/steps/runGigs.ts. Numbers come from tuning.json "crew", words from en.json "crew" and the level's text file.
// Pure functions only. A level without a crew never gets anything written to its saves.

import type { CrewJob, GameState } from '../state/types';

export type { CrewJob };
export const CREW_JOBS: readonly CrewJob[] = ['manager', 'sound', 'roadie'];

export interface CrewRules {
  on: boolean;
  /** Band actions a hire takes */
  actions: number;
  /** `lessTired` is the share of a week's tiredness on tour that they save */
  manager: { wage: number; lessTired: number };
  /** `skill` is how much better everyone plays on tour shows */
  sound: { wage: number; skill: number };
  /** `travelOff` is the share of the travel money they save */
  roadie: { wage: number; travelOff: number };
}

type Crewed = Pick<GameState, 'crew'>;

export const hasCrew = (s: Crewed, job: CrewJob): boolean => s.crew?.includes(job) === true;

/** What the crew costs a week. */
export const crewWages = (s: Crewed, rules: CrewRules | undefined): number => (rules ? (s.crew ?? []).reduce((n, job) => n + rules[job].wage, 0) : 0);

export const lessTired = (s: Crewed, rules: CrewRules | undefined): number => (rules && hasCrew(s, 'manager') ? rules.manager.lessTired : 0);
export const soundSkill = (s: Crewed, rules: CrewRules | undefined): number => (rules && hasCrew(s, 'sound') ? rules.sound.skill : 0);
export const travelOff = (s: Crewed, rules: CrewRules | undefined): number => (rules && hasCrew(s, 'roadie') ? rules.roadie.travelOff : 0);

/** The band as they sound with whoever is at the desk. For playing a tour show only: nothing of this is ever saved. */
export function withSoundEngineer(s: GameState, rules: CrewRules | undefined): GameState {
  const bonus = soundSkill(s, rules);
  return bonus === 0 ? s : { ...s, band: { ...s.band, members: s.band.members.map((m) => ({ ...m, skill: Math.min(100, m.skill + bonus) })) } };
}

export type HireRefusal = 'gameOver' | 'notCrew' | 'hired' | 'noActions';

export function hireCrewRefusal(s: GameState, a: { job: CrewJob }, rules: CrewRules | undefined): HireRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!rules?.on || !CREW_JOBS.includes(a.job)) return 'notCrew';
  if (hasCrew(s, a.job)) return 'hired';
  return s.actionsLeft.band < rules.actions ? 'noActions' : null;
}

export function hireCrew(s: GameState, a: { job: CrewJob }, rules: CrewRules | undefined): { state: GameState; error: HireRefusal | null } {
  const error = hireCrewRefusal(s, a, rules);
  if (error) return { state: s, error };
  return {
    state: {
      ...s, crew: CREW_JOBS.filter((job) => job === a.job || hasCrew(s, job)),
      actionsLeft: { ...s.actionsLeft, band: s.actionsLeft.band - rules!.actions },
    },
    error: null,
  };
}

export type LetGoRefusal = 'gameOver' | 'notCrew' | 'notHired' | 'onTour' | 'legBooked';

/** Why this one can't be let go, or null: `onTour` in the middle of a leg, `legBooked` when one is booked and still to start. */
export function letGoRefusal(s: GameState, a: { job: CrewJob }, rules: CrewRules | undefined): LetGoRefusal | null {
  if (s.outcome) return 'gameOver';
  if (!rules?.on) return 'notCrew';
  if (!hasCrew(s, a.job)) return 'notHired';
  const open = s.tour?.legs.find((l) => !l.done);
  return !open ? null : open.start <= s.week ? 'onTour' : 'legBooked';
}

export function letCrewGo(s: GameState, a: { job: CrewJob }, rules: CrewRules | undefined): { state: GameState; error: LetGoRefusal | null } {
  const error = letGoRefusal(s, a, rules);
  if (error) return { state: s, error };
  const left = s.crew!.filter((job) => job !== a.job);
  const state: GameState = { ...s, crew: left };
  if (left.length === 0) delete state.crew;
  return { state, error: null };
}
