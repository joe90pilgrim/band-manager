// lessons.ts -- g59: lessons, on levels that switch them on in their tuningOverrides ("lessons": { "on": true }; Final World Tour).
//
// A lesson closes a share of the gap between a member's skill now and their best (peakSkill), so skill comes back quickly
// at first and then slowly, and never goes past the best. Booking is one Band action and the teacher's price, one lesson
// per member a week. It costs a little stamina straight away; the skill (and any mood knock) arrives when the week ends
// (step 6), so a gig that week is played at the old skill. Every show also closes a small share for everyone on stage
// (step 3). Once the gap left is under `snapWithin` points they're counted as back to their best.
//
// Skill keeps two decimals here (the screens show whole numbers), otherwise a small share of a small gap would be lost.
// Numbers come from tuning.json "lessons". Nothing draws a random number. Pure functions only. Other levels never call
// any of this and nothing is written to their saves.

import type { BandMember, GameState, LessonsState } from '../state/types';
import { rustStage, type RustTuning } from './band';
import type { WeekEvent } from './events';
import { isOnTour } from './tour';

export interface Teacher {
  id: string;
  price: number;
  /** the share of the gap one lesson closes */
  share: number;
  /** added to their mood when the lesson finishes (0 or less) */
  mood: number;
}

export interface LessonRules {
  on: boolean;
  /** Band actions a booking takes */
  actions: number;
  /** stamina it costs, taken when it's booked */
  stamina: number;
  /** the share of the gap every show closes, for everyone on stage */
  showShare: number;
  /** a gap left under this many points is closed: they're back to their best */
  snapWithin: number;
  teachers: Teacher[];
}

export const lessonRulesFrom = (t: { lessons: LessonRules }): LessonRules => t.lessons;

export const teacherById = (rules: LessonRules, id: string): Teacher | undefined => rules.teachers.find((t) => t.id === id);

/** A member's skill after closing `share` of the gap to their best. Never past it; unchanged without a best. */
export function closeGap(m: Pick<BandMember, 'skill' | 'peakSkill'>, share: number, snapWithin: number): number {
  const peak = m.peakSkill;
  if (peak === undefined || m.skill >= peak) return m.skill;
  const next = m.skill + (peak - m.skill) * share;
  return peak - next < snapWithin ? peak : Math.round(next * 100) / 100;
}

/** This week's booking for a member, if they have one. */
export const lessonOf = (s: Pick<GameState, 'lessons' | 'week'>, memberId: string) =>
  s.lessons?.booked.find((b) => b.memberId === memberId && b.week === s.week);

export const lessonsThisWeek = (s: Pick<GameState, 'lessons' | 'week'>) => (s.lessons?.booked ?? []).filter((b) => b.week === s.week);

// ---- Booking ----

export type LessonRefusal = 'gameOver' | 'notLessons' | 'noMember' | 'noTeacher' | 'onTour' | 'atBest' | 'booked' | 'resting' | 'noActions' | 'noCash';

/** Why this member can't have any lesson this week, whoever the teacher is; null if they can. */
export function memberLessonRefusal(s: GameState, memberId: string, rules: LessonRules | undefined): Exclude<LessonRefusal, 'noTeacher' | 'noCash'> | null {
  if (s.outcome) return 'gameOver';
  if (!rules?.on) return 'notLessons';
  const m = s.band.members.find((x) => x.id === memberId);
  if (!m) return 'noMember';
  if (isOnTour(s)) return 'onTour';   // g60: no teachers on the road
  if (m.peakSkill === undefined || m.skill >= m.peakSkill) return 'atBest';
  if (lessonOf(s, m.id)) return 'booked';
  if (m.resting) return 'resting';
  if (s.actionsLeft.band < rules.actions) return 'noActions';
  return null;
}

export function lessonRefusal(s: GameState, a: { memberId: string; teacherId: string }, rules: LessonRules | undefined): LessonRefusal | null {
  const why = memberLessonRefusal(s, a.memberId, rules);
  if (why) return why;
  const teacher = teacherById(rules!, a.teacherId);
  if (!teacher) return 'noTeacher';
  return s.cash < teacher.price ? 'noCash' : null;
}

/** Books a lesson for this week: the price, the Band action and the stamina go now. Unchanged (with the reason) if it can't be done. */
export function bookLesson(s: GameState, a: { memberId: string; teacherId: string }, rules: LessonRules | undefined): { state: GameState; error: LessonRefusal | null } {
  const error = lessonRefusal(s, a, rules);
  if (error) return { state: s, error };
  const r = rules!;
  const teacher = teacherById(r, a.teacherId)!;
  const members = s.band.members.map((m) => (m.id === a.memberId ? { ...m, stamina: Math.max(0, m.stamina - r.stamina) } : m));
  const lessons: LessonsState = { booked: [...lessonsThisWeek(s), { memberId: a.memberId, teacherId: teacher.id, week: s.week }] };
  return {
    state: { ...s, cash: s.cash - teacher.price, actionsLeft: { ...s.actionsLeft, band: s.actionsLeft.band - r.actions }, band: { ...s.band, members }, lessons },
    error: null,
  };
}

// ---- The weekly moves ----

/** Step 3: a show brings a little back for everyone who was on stage. */
export function showPractice(
  members: readonly BandMember[], onStage: ReadonlySet<string>, rules: LessonRules,
): { members: BandMember[]; gains: { memberId: string; from: number; to: number }[] } {
  const gains: { memberId: string; from: number; to: number }[] = [];
  const next = members.map((m) => {
    if (!onStage.has(m.id)) return m;
    const to = closeGap(m, rules.showShare, rules.snapWithin);
    if (to === m.skill) return m;
    gains.push({ memberId: m.id, from: m.skill, to });
    return { ...m, skill: to };
  });
  return { members: next, gains };
}

/** Step 6: this week's lessons finish. Skill comes back; the mood knock is applied by the mood step, from `moodOf`. */
export function finishLessons(
  s: GameState, members: readonly BandMember[], rules: LessonRules, rust: RustTuning,
): { members: BandMember[]; events: WeekEvent[] } {
  const events: WeekEvent[] = [];
  let out = [...members];
  for (const b of lessonsThisWeek(s)) {
    const teacher = teacherById(rules, b.teacherId);
    const m = out.find((x) => x.id === b.memberId);
    if (!teacher || !m) continue;
    const next = { ...m, skill: closeGap(m, teacher.share, rules.snapWithin) };
    out = out.map((x) => (x.id === m.id ? next : x));
    events.push({ type: 'lesson', memberId: m.id, teacherId: teacher.id, from: m.skill, to: next.skill, stage: rustStage(next, rust) ?? 'best', moodDrop: teacher.mood < 0 });
  }
  return { members: out, events };
}

/** What this week's lesson does to a member's mood (0 with none). */
export function lessonMood(s: GameState, memberId: string, rules: LessonRules): number {
  const b = lessonOf(s, memberId);
  return b ? teacherById(rules, b.teacherId)?.mood ?? 0 : 0;
}
