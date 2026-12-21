// promo.test.ts -- g15: YouTube videos and local radio sessions for self-released singles.
// Booking costs cash and a Release action, the result is rolled from a seeded stream when the week ends,
// and a single that went out through a label can't use any of it.

import { describe, it, expect } from 'vitest';
import { ACTIONS, applyAction, newGame } from '../src/state/store';
import type { BandMember, GameState, PromoBooking } from '../src/state/types';
import { advanceWeek, type WeekContext } from '../src/sim/advanceWeek';
import { chemistryOf, BAND_RULES } from '../src/sim/band';
import { bestTake, bookSession, licenseSong, masterSession } from '../src/sim/studio';
import { scheduleRelease } from '../src/sim/release';
import { radioBoostUnits } from '../src/sim/chart';
import { PROMO_RULES as R, bookPromo, promoOptions, promoRefusal, resolvePromos } from '../src/sim/promo';
import { validateTuning } from '../src/content/schema';
import tuning from '../src/content/tuning.json';
import en from '../src/content/en.json';

const NOW: WeekContext = {
  tuning: {
    actionsPerHub: { band: 2, studio: 2, release: 3, gigs: 2, prFixer: 1 }, overheadsPerWeek: 50, hypeDecayPerWeek: 0,
    hypeDecayAfterIdleWeeks: 3, hypeIdleDecayPerWeek: 1, minBandMembers: 3, bandCollapseWeeks: 2,
  },
  scenario: { turnLimitWeeks: 40, objectives: [{ id: 'cash', kind: 'CASH_TARGET', target: 10_000_000 }] },
};

function member(id: string, role: BandMember['role'], mood = 60): BandMember {
  return {
    id, name: `Member ${id}`, role, primaryStyle: 'rock', skill: 60, starQuality: 50, ego: 40, stamina: 70, mood,
    weeklyWage: 100, traits: [], favoriteGift: 'spa-day',
  };
}
const TRIO = [member('v', 'vocals'), member('g', 'guitar'), member('d', 'drums')];

/** A band with one single scheduled for next week: self-released, or through a label when `signed` is set. */
function withSingle(signed = false): { s: GameState; releaseId: string } {
  const base = newGame({ seed: 42, scenarioId: 'first-steps', bandName: 'The Test Pilots', style: 'rock', cash: 5000, actionsPerHub: 2 });
  let s: GameState = { ...base, band: { ...base.band, members: TRIO, chemistry: chemistryOf(TRIO, BAND_RULES), hype: 30 }, actionsLeft: { ...base.actionsLeft, release: 1 } };
  s = licenseSong(s, { songId: 'song-01' }).state;
  s = bookSession(s, { songId: 'song-01', tier: 'indie' }).state;
  const booking = s.bookings[0];
  s = masterSession(s, { bookingId: booking.id, takeId: bestTake(booking.takes!)!.takeId }).state;
  const recordingId = booking.takes![0].record.id;
  if (signed) {
    s = { ...s, labelDeal: { labelId: 'voltage', signedWeek: 1, advance: 0, royaltyRate: 0.3, weeksLeft: 12, recordingId, marketingSupport: 2, recouped: 0 } };
  }
  const res = scheduleRelease(s, { recordingId, leadWeeks: 1 });
  expect(res.error).toBeNull();
  // plenty of Release actions to play with
  return { s: { ...res.state, actionsLeft: { ...res.state.actionsLeft, release: 3 } }, releaseId: res.state.releases[0].id };
}

const events = (s: GameState) => advanceWeek(s, NOW);

describe('booking (g15)', () => {
  it('costs the tuned cash and one Release action, and queues the promo', () => {
    const { s, releaseId } = withSingle();
    const out = bookPromo(s, { kind: 'youtube', releaseId });
    expect(out.error).toBeNull();
    expect(out.state.cash).toBe(s.cash - R.youtube.cost);
    expect(out.state.actionsLeft.release).toBe(s.actionsLeft.release - 1);
    expect(out.state.promoQueue).toHaveLength(1);
    const radio = bookPromo(out.state, { kind: 'radio', releaseId });
    expect(radio.state.cash).toBe(out.state.cash - R.radio.cost);
    expect(radio.state.promoQueue?.map((b) => b.kind)).toEqual(['youtube', 'radio']);
  });

  it('the tuned costs are about £150 and £60', () => {
    expect(R.youtube.cost).toBe(150);
    expect(R.radio.cost).toBe(60);
  });

  it('allows each option once per single (g41): refused a second time, now or in a later week', () => {
    const { s, releaseId } = withSingle();
    const once = bookPromo(s, { kind: 'radio', releaseId }).state;
    expect(promoRefusal(once, { kind: 'radio', releaseId })).toBe('alreadyDone');
    const again = bookPromo(once, { kind: 'radio', releaseId });
    expect(again.error).toBe('alreadyDone');
    expect(again.state).toBe(once);
    expect(promoRefusal(once, { kind: 'youtube', releaseId })).toBeNull();
    // next week, after the promo has been carried out, it is still done
    const later = { ...once, week: once.week + 1, promoQueue: undefined, actionsLeft: { ...once.actionsLeft, release: 3 } };
    expect(promoRefusal(later, { kind: 'radio', releaseId })).toBe('alreadyDone');
  });

  it('allows the same option again for a new single (g41)', () => {
    const { s, releaseId } = withSingle();
    const once = bookPromo(s, { kind: 'radio', releaseId }).state;
    const first = once.releases[0];
    const second = { ...first, id: 'single-two', promoUsed: undefined };
    const both = { ...once, releases: [...once.releases, second], actionsLeft: { ...once.actionsLeft, release: 3 } };
    expect(promoRefusal(both, { kind: 'radio', releaseId: 'single-two' })).toBeNull();
    expect(promoRefusal(both, { kind: 'radio', releaseId })).toBe('alreadyDone');
  });

  it('an old save with no promoUsed field means nothing used (g41)', () => {
    const { s, releaseId } = withSingle();
    expect(s.releases[0].promoUsed).toBeUndefined();
    expect(promoRefusal(s, { kind: 'youtube', releaseId })).toBeNull();
    expect(promoRefusal(s, { kind: 'radio', releaseId })).toBeNull();
  });

  it('refuses with no Release action, no cash, a finished game, or an unknown single', () => {
    const { s, releaseId } = withSingle();
    expect(promoRefusal({ ...s, actionsLeft: { ...s.actionsLeft, release: 0 } }, { kind: 'radio', releaseId })).toBe('noActions');
    expect(promoRefusal({ ...s, cash: R.radio.cost - 1 }, { kind: 'radio', releaseId })).toBe('noCash');
    expect(promoRefusal({ ...s, cash: R.radio.cost }, { kind: 'radio', releaseId })).toBeNull();
    expect(promoRefusal({ ...s, outcome: { result: 'lost', cause: 'timeout', week: 1 } }, { kind: 'radio', releaseId })).toBe('gameOver');
    expect(promoRefusal(s, { kind: 'radio', releaseId: 'nope' })).toBe('noRelease');
  });

  it('refuses once the single has finished its run', () => {
    const { s, releaseId } = withSingle();
    const done = { ...s, week: 40, releases: s.releases.map((r) => ({ ...r, lastWeek: 12 })) };
    expect(promoRefusal(done, { kind: 'youtube', releaseId })).toBe('ended');
  });

  it('a signed release cannot use either kind of promo', () => {
    const { s, releaseId } = withSingle(true);
    expect(s.releases[0].labelId).toBe('voltage');
    for (const kind of ['youtube', 'radio'] as const) {
      expect(promoRefusal(s, { kind, releaseId })).toBe('notSelfRelease');
      const out = bookPromo(s, { kind, releaseId });
      expect(out.error).toBe('notSelfRelease');
      expect(out.state).toBe(s);
    }
    expect(promoOptions(s)).toEqual([]);
  });

  it('offers both kinds for each self-released single that is scheduled or on sale', () => {
    const { s, releaseId } = withSingle();
    const opts = promoOptions(s);
    expect(opts.map((o) => `${o.release.id}:${o.kind}`)).toEqual([`${releaseId}:youtube`, `${releaseId}:radio`]);
    expect(opts.every((o) => o.refusal === null)).toBe(true);
  });

  it('is on the action list, and an impossible booking leaves the state alone', () => {
    const { s, releaseId } = withSingle();
    expect(ACTIONS.bookPromo).toBeTypeOf('function');
    expect(applyAction(s, { type: 'bookPromo', args: { kind: 'youtube', releaseId } }).promoQueue).toHaveLength(1);
    const broke = { ...s, cash: 0 };
    expect(applyAction(broke, { type: 'bookPromo', args: { kind: 'youtube', releaseId } })).toBe(broke);
  });
});

describe('the week step (g15)', () => {
  const queueOf = (s: GameState, releaseId: string, kinds: ('youtube' | 'radio')[]): GameState => ({
    ...s,
    promoQueue: kinds.map((kind, i): PromoBooking => ({ id: `promo-w${s.week}-${i + 1}`, kind, releaseId, week: s.week })),
  });

  it('a booked video raises hype by 2 to 4 (or 10 if it goes viral), cheers the band up and is reported', () => {
    const { s, releaseId } = withSingle();
    const booked = bookPromo(s, { kind: 'youtube', releaseId }).state;
    const out = events(booked);
    const ev = out.summary.events;
    const promo = ev.find((e) => e.type === 'selfPromo');
    expect(promo).toMatchObject({ type: 'selfPromo', kind: 'youtube', releaseId });
    const hype = ev.find((e) => e.type === 'hypeChange' && e.reason === 'promo');
    expect(hype).toBeDefined();
    if (hype?.type === 'hypeChange') expect([2, 3, 4, 10]).toContain(hype.to - hype.from);
    expect(out.state.band.hype).toBeGreaterThanOrEqual(32);
    const moods = ev.filter((e) => e.type === 'moodChange' && e.reasonKey === 'band.moodReason.selfPromo');
    expect(moods).toHaveLength(3);
    expect(out.state.promoQueue).toBeUndefined();
  });

  it('a booked radio session gives steady buzz and boosts that single\'s radio units for 2 weeks', () => {
    const { s, releaseId } = withSingle();
    const booked = bookPromo(s, { kind: 'radio', releaseId }).state;
    const out = events(booked);
    const e = out.summary.events.find((x) => x.type === 'selfPromo');
    expect(e).toMatchObject({ kind: 'radio' });
    if (e?.type === 'selfPromo') expect(e.hype).toBeGreaterThanOrEqual(2);
    if (e?.type === 'selfPromo') expect(e.hype).toBeLessThanOrEqual(3);
    // no mood change for a radio session
    expect(out.summary.events.some((x) => x.type === 'moodChange' && x.reasonKey === 'band.moodReason.selfPromo')).toBe(false);
    const rel = out.state.releases[0];
    expect(rel.radioBoost).toEqual({ units: R.radio.radioUnits, fromWeek: 2, untilWeek: 3 });
    // the boost counts in weeks 2 and 3 only
    expect(radioBoostUnits({ ...out.state, week: 1 }, rel)).toBe(0);
    expect(radioBoostUnits({ ...out.state, week: 2 }, rel)).toBe(R.radio.radioUnits);
    expect(radioBoostUnits({ ...out.state, week: 3 }, rel)).toBe(R.radio.radioUnits);
    expect(radioBoostUnits({ ...out.state, week: 4 }, rel)).toBe(0);
  });

  it('the same state and seed always give the same result', () => {
    const { s, releaseId } = withSingle();
    const booked = bookPromo(bookPromo(s, { kind: 'youtube', releaseId }).state, { kind: 'radio', releaseId }).state;
    expect(JSON.stringify(events(booked))).toBe(JSON.stringify(events(booked)));
  });

  it('video buzz is 2-4 about nineteen times in twenty, and goes viral for +10 about one time in twenty', () => {
    const { s, releaseId } = withSingle();
    let viral = 0; const seen = new Set<number>();
    const N = 4000;
    for (let seed = 1; seed <= N; seed++) {
      const out = resolvePromos(queueOf({ ...s, seed }, releaseId, ['youtube']));
      const e = out.events.find((x) => x.type === 'selfPromo');
      if (e?.type !== 'selfPromo') throw new Error('no promo event');
      seen.add(e.hype);
      if (e.viral) { viral++; expect(e.hype).toBe(R.youtube.viralHype); } else {
        expect(e.hype).toBeGreaterThanOrEqual(R.youtube.hypeMin); expect(e.hype).toBeLessThanOrEqual(R.youtube.hypeMax);
      }
      expect(e.lineIndex).toBeGreaterThanOrEqual(0);
      expect(e.lineIndex).toBeLessThan(e.viral ? en.promo.outcomes.youtubeViral.length : en.promo.outcomes.youtube.length);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([2, 3, 4, 10]);
    expect(viral / N).toBeGreaterThan(0.03);
    expect(viral / N).toBeLessThan(0.07);
  });

  it('radio buzz is always between the tuned least and most, and both come up', () => {
    const { s, releaseId } = withSingle();
    const seen = new Set<number>();
    for (let seed = 1; seed <= 500; seed++) {
      const out = resolvePromos(queueOf({ ...s, seed }, releaseId, ['radio']));
      const e = out.events.find((x) => x.type === 'selfPromo');
      if (e?.type === 'selfPromo') seen.add(e.hype);
    }
    const every = Array.from({ length: R.radio.hypeMax - R.radio.hypeMin + 1 }, (_, i) => R.radio.hypeMin + i);
    expect([...seen].sort()).toEqual(every);
  });

  it('hype never goes past 100, and mood never past its top', () => {
    const { s, releaseId } = withSingle();
    const hot = { ...queueOf(s, releaseId, ['youtube', 'radio']), band: { ...s.band, hype: 99, members: TRIO.map((m) => ({ ...m, mood: 100 })) } };
    const out = resolvePromos(hot);
    expect(out.state.band.hype).toBe(100);
    expect(out.state.band.members.every((m) => m.mood === 100)).toBe(true);
    expect(out.events.some((e) => e.type === 'moodChange')).toBe(false);
  });

  it('a promo counts as the band being busy, so hype does not start to cool', () => {
    const { s, releaseId } = withSingle();
    const quiet = { ...s, week: 6, lastActiveWeek: 1, releases: s.releases.map((r) => ({ ...r, releaseWeek: 8, lastWeek: 15 })) };
    const idle = events({ ...quiet, promoQueue: undefined } as GameState).state;
    expect(idle.band.hype).toBe(29);                       // quiet for 5 weeks: cools by 1
    const busy = events(bookPromo(quiet, { kind: 'radio', releaseId }).state);
    expect(busy.state.lastActiveWeek).toBe(6);
    const hype = busy.summary.events.filter((e) => e.type === 'hypeChange');
    expect(hype.every((e) => e.type === 'hypeChange' && e.reason === 'promo')).toBe(true);
  });

  it('with nothing booked there is no promo event, and an old save with no queue loads fine', () => {
    const { s } = withSingle();
    expect(s.promoQueue).toBeUndefined();
    const out = events(s);
    expect(out.summary.events.some((e) => e.type === 'selfPromo')).toBe(false);
    expect(out.state.promoQueue).toBeUndefined();
  });

  it('survives a save: the queue is plain data', () => {
    const { s, releaseId } = withSingle();
    const booked = bookPromo(s, { kind: 'youtube', releaseId }).state;
    expect(JSON.parse(JSON.stringify(booked))).toEqual(booked);
  });
});

describe('content (g15)', () => {
  it('the promo numbers pass the tuning check', () => {
    expect(validateTuning(tuning)).toEqual([]);
  });

  it('there are result lines for every outcome', () => {
    expect(en.promo.outcomes.youtube.length).toBeGreaterThanOrEqual(3);
    expect(en.promo.outcomes.youtubeViral.length).toBeGreaterThanOrEqual(2);
    expect(en.promo.outcomes.radio.length).toBeGreaterThanOrEqual(3);
  });
});
