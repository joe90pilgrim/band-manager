// studio.test.ts -- g06: the score maths, buying and writing songs, booking a session, printing the master,
// a recording replaying exactly after save and load, and the studio's part of Advance Week.

import { describe, it, expect } from 'vitest';
import { playRecording } from '@music/gen/songs.mts';
import { sha256 } from '@music/gen/sha256.mts';
import { styleDistance } from '@music/gen/review.mts';
import type { MemberReport } from '@music/gen/types.mts';
import { newGame } from '../src/state/store';
import { createSaves, memoryBackend } from '../src/state/save';
import type { BandMember, GameState } from '../src/state/types';
import { advanceWeek, type WeekContext } from '../src/sim/advanceWeek';
import { chemistryOf, BAND_RULES } from '../src/sim/band';
import {
  STUDIO_RULES as R, autoMaster, bestTake, bookRefusal, bookSession, catalogueSong, hitPotential, licenseRefusal,
  licenseSong, masterScores, masterSession, mixDistance, normaliseMix, openSession, originalHook, productionScore, startOriginal,
  studioAdded, studioMoodChange, technicalScore,
} from '../src/sim/studio';

const WEEK: WeekContext = {
  tuning: { actionsPerHub: { band: 2, studio: 2, release: 1, gigs: 2, prFixer: 1 }, overheadsPerWeek: 50, hypeDecayPerWeek: 2, minBandMembers: 3, bandCollapseWeeks: 2 },
  scenario: { turnLimitWeeks: 24, objectives: [{ id: 'cash', kind: 'CASH_TARGET', target: 10_000_000 }] },
};

function member(id: string, role: BandMember['role'], over: Partial<BandMember> = {}): BandMember {
  return {
    id, name: `Member ${id}`, role, primaryStyle: 'rock', skill: 50, starQuality: 50, ego: 40, stamina: 70, mood: 60,
    weeklyWage: 100, traits: [], favoriteGift: 'spa-day', ...over,
  };
}

const TRIO = [member('v', 'vocals'), member('g', 'guitar'), member('d', 'drums')];

function game(members: BandMember[] = TRIO, over: Partial<GameState> = {}): GameState {
  const base = newGame({ seed: 42, scenarioId: 'first-steps', bandName: 'The Test Pilots', style: 'rock', cash: 5000, actionsPerHub: 2 });
  return { ...base, band: { ...base.band, members, chemistry: chemistryOf(members, BAND_RULES) }, ...over };
}

const report = (ideal: number, wrong: number, dropped: number): MemberReport =>
  ({ ideal, played: ideal - dropped, dropped, wrong, droppedBars: [], effectiveSkill: 50, pressure: 0, form: 0, traits: [] });

/** A game that owns catalogue song-01 (rock) and has booked the Indie Basement for it. */
function inSession(): GameState {
  const owned = licenseSong(game(), { songId: 'song-01' });
  expect(owned.error).toBeNull();
  const booked = bookSession(owned.state, { songId: 'song-01', tier: 'indie' });
  expect(booked.error).toBeNull();
  return booked.state;
}

// ---- Score maths ----

describe('score maths', () => {
  it('technical score is the playing part of a gig review, capped by the studio', () => {
    // 5 wrong in 100 is an error rate of 0.05; with 0.25 for zero that is 10 * (1 - 0.2) = 8
    expect(technicalScore({ a: report(60, 3, 0), b: report(40, 1, 1) }, 10)).toBe(8);
    expect(technicalScore({ a: report(100, 5, 0) }, R.tiers.garage.fidelityCap)).toBe(6.5);
    expect(technicalScore({ a: report(100, 0, 0) }, 10)).toBe(10);
    expect(technicalScore({ a: report(100, 30, 0) }, 10)).toBe(0);
    expect(technicalScore({}, 10)).toBe(0);
  });

  it('the mix is snapped to half a dB and kept within plus or minus 12', () => {
    expect(normaliseMix({ drums: 0.3, bass: 13, guitar: -20, keys: -0.1 })).toEqual({ drums: 0.5, bass: 12, guitar: -12, keys: 0, vocals: 0 });
    expect(Object.is(normaliseMix({ keys: -0.1 }).keys, -0)).toBe(false);
    expect(mixDistance({ drums: 6, bass: -4 })).toBe(2);
    expect(mixDistance(undefined)).toBe(0);
  });

  it('production combines take, tier and polish, loses points for a wild mix, and never beats the tier cap', () => {
    // indie: 0.6 * 6 + 0.4 * 8.5 + 0.5 = 7.5
    expect(productionScore({ technical: 6, tier: 'indie' })).toBe(7.5);
    // a small tweak (within 2 dB on average) is free
    expect(productionScore({ technical: 6, tier: 'indie', mixLevels: { drums: 5, bass: -5 } })).toBe(7.5);
    // every fader at +12: (12 - 2) * 0.35 = 3.5 off
    expect(productionScore({ technical: 6, tier: 'indie', mixLevels: normaliseMix({ drums: 12, bass: 12, guitar: 12, keys: 12, vocals: 12 }) })).toBe(4);
    // a perfect take still can't beat the room
    expect(productionScore({ technical: 10, tier: 'garage' })).toBe(R.tiers.garage.fidelityCap);
    expect(productionScore({ technical: 10, tier: 'indie' })).toBe(R.tiers.indie.fidelityCap);
    expect(productionScore({ technical: 10, tier: 'pro' })).toBe(10);
  });

  it('hit potential weighs hook, playing and production, then style fit and style appeal', () => {
    // 0.5 * 60 + 0.2 * 80 + 0.3 * 80 = 70, rock in a rock band, rock appeal 1
    expect(hitPotential({ hook: 60, technical: 8, production: 8, songStyle: 'rock', bandStyle: 'rock' })).toBe(70);
    expect(hitPotential({ hook: 60, technical: 8, production: 8, songStyle: 'pop', bandStyle: 'pop' })).toBe(77);
    const clash = Math.round(70 * (1 - R.hit.styleClashPenalty * styleDistance('rock', 'metal')));
    expect(hitPotential({ hook: 60, technical: 8, production: 8, songStyle: 'rock', bandStyle: 'metal' })).toBe(clash);
    expect(hitPotential({ hook: 100, technical: 10, production: 10, songStyle: 'pop', bandStyle: 'pop' })).toBe(100);
  });

  it("an original's hook comes from average skill, the biggest star and how well styles match", () => {
    const band = [member('a', 'vocals', { skill: 40, starQuality: 80 }), member('b', 'guitar', { skill: 60, starQuality: 20 })];
    // 0.4 * 50 + 0.35 * 80 + 0.25 * 100 * 1 = 73
    expect(originalHook(band, 'rock', 0)).toBe(73);
    expect(originalHook(band, 'rock', 4)).toBe(77);
    const mixed = [band[0], { ...band[1], primaryStyle: 'pop' as const }];
    expect(originalHook(mixed, 'rock', 0)).toBe(Math.round(20 + 28 + 25 * ((1 + 1 - styleDistance('pop', 'rock')) / 2)));
    expect(originalHook([], 'rock', 0)).toBe(1);
  });
});

// ---- Songs ----

describe('songs', () => {
  it('buying a catalogue song pays the fee and gives the song made from its content seed', () => {
    const s = game();
    const entry = R.catalogue.find((c) => c.id === 'song-03')!;
    const res = licenseSong(s, { songId: 'song-03' });
    expect(res.error).toBeNull();
    expect(res.state.cash).toBe(s.cash - entry.fee);
    expect(res.state.songs).toEqual([catalogueSong(entry)]);
    expect(res.state.songs[0]).toMatchObject({ id: 'song-03', seed: entry.seed, style: entry.style, title: entry.title });
    expect(res.state.songInfo!['song-03']).toEqual({ songId: 'song-03', source: 'licensed', hookPotential: entry.hookPotential, week: 1 });
    expect(licenseSong(res.state, { songId: 'song-03' }).error).toBe('owned');
    expect(licenseRefusal(game(TRIO, { cash: 10 }), 'song-03')).toBe('noCash');
    expect(licenseSong(s, { songId: 'nope' }).error).toBe('unknownSong');
  });

  it('a band original is free, takes 1-2 weeks, and is the same song for the same seed', () => {
    const s = game();
    const a = startOriginal(s);
    expect(a.error).toBeNull();
    expect(a.state.cash).toBe(s.cash);
    expect(a.state.actionsLeft.studio).toBe(s.actionsLeft.studio - R.actionCost.write);
    const job = a.state.writing![0];
    expect(job.readyWeek - job.startedWeek).toBeGreaterThanOrEqual(R.original.minWeeks);
    expect(job.readyWeek - job.startedWeek).toBeLessThanOrEqual(R.original.maxWeeks);
    expect(job.style).toBe('rock');
    expect(startOriginal(s).state.writing).toEqual(a.state.writing);   // seeded: same game, same song
    expect(startOriginal(game(TRIO, { seed: 7 })).state.writing![0].seed).not.toBe(job.seed);
    expect(startOriginal(a.state).error).toBe('alreadyWriting');
  });

  it('a band original is ready once its weeks have passed', () => {
    const started = startOriginal(game()).state;
    const job = started.writing![0];
    let s = started;
    for (let week = started.week; week < job.readyWeek; week++) {
      expect(s.songs.find((x) => x.id === job.id)).toBeUndefined();
      const out = advanceWeek(s, WEEK);
      s = out.state;
      const done = out.summary.events.filter((e) => e.type === 'songWritten');
      expect(done.length).toBe(week === job.readyWeek - 1 ? 1 : 0);
    }
    expect(s.week).toBe(job.readyWeek);
    const song = s.songs.find((x) => x.id === job.id)!;
    expect(song).toMatchObject({ title: job.title, seed: job.seed, style: job.style });
    expect(s.songInfo![job.id]).toMatchObject({ source: 'original', hookPotential: job.hookPotential });
    expect(s.writing).toEqual([]);
  });
});

// ---- Sessions ----

describe('sessions', () => {
  it('booking uses a Studio action and the fee, and records one take per take the tier allows', () => {
    const owned = licenseSong(game(), { songId: 'song-01' }).state;
    const res = bookSession(owned, { songId: 'song-01', tier: 'indie' });
    expect(res.error).toBeNull();
    expect(res.state.cash).toBe(owned.cash - R.tiers.indie.price);
    expect(res.state.actionsLeft.studio).toBe(owned.actionsLeft.studio - 1);
    const session = openSession(res.state)!;
    expect(session).toMatchObject({ kind: 'studio', week: 1, songId: 'song-01', studioTier: 'indie' });
    const takes = session.takes!;
    expect(takes).toHaveLength(R.tiers.indie.takes);
    expect(new Set(takes.map((t) => t.takeId)).size).toBe(takes.length);
    expect(new Set(takes.map((t) => t.record.planHash)).size).toBe(takes.length);   // each take is a new performance
    for (const t of takes) {
      expect(t.technicalScore).toBeGreaterThanOrEqual(0);
      expect(t.technicalScore).toBeLessThanOrEqual(R.tiers.indie.fidelityCap);
      expect(t.record.context).toEqual({ kind: 'studio', id: t.takeId });
    }
    // the same game books the same takes
    expect(bookSession(owned, { songId: 'song-01', tier: 'indie' }).state.bookings).toEqual(res.state.bookings);
  });

  it('the tiers give 2, 3 and 5 takes', () => {
    const owned = licenseSong(game(), { songId: 'song-01' }).state;
    expect(openSession(bookSession(owned, { songId: 'song-01', tier: 'garage' }).state)!.takes).toHaveLength(2);
    expect(openSession(bookSession(owned, { songId: 'song-01', tier: 'pro' }).state)!.takes).toHaveLength(5);
  });

  it('booking is refused without a song, cash, actions or anyone to play, or with a session still open', () => {
    const owned = licenseSong(game(), { songId: 'song-01' }).state;
    expect(bookRefusal(game(), { songId: 'song-01', tier: 'indie' })).toBe('noSong');
    expect(bookRefusal({ ...owned, cash: 100 }, { songId: 'song-01', tier: 'indie' })).toBe('noCash');
    expect(bookRefusal({ ...owned, actionsLeft: { ...owned.actionsLeft, studio: 0 } }, { songId: 'song-01', tier: 'garage' })).toBe('noActions');
    const missed = { ...owned, band: { ...owned.band, members: owned.band.members.map((m, i) => (i === 0 ? { ...m, missedRehearsal: true } : m)) } };
    expect(bookRefusal({ ...missed, actionsLeft: { ...owned.actionsLeft, studio: 1 } }, { songId: 'song-01', tier: 'garage' })).toBe('noActions');
    const resting = { ...owned, band: { ...owned.band, members: owned.band.members.map((m) => ({ ...m, resting: true })) } };
    expect(bookRefusal(resting, { songId: 'song-01', tier: 'garage' })).toBe('noBand');
    expect(bookSession(inSession(), { songId: 'song-01', tier: 'garage' }).error).toBe('sessionOpen');
  });

  it('recording the master stores the RecordingRecord with its mix and scores', () => {
    const s = inSession();
    const session = openSession(s)!;
    const take = session.takes![1];
    const res = masterSession(s, { bookingId: session.id, takeId: take.takeId, mixLevels: { vocals: 3, drums: -1.5 } });
    expect(res.error).toBeNull();
    expect(res.state.recordings).toEqual([take.record]);
    const info = res.state.recordingInfo![take.record.id];
    expect(info.mixLevels).toEqual({ drums: -1.5, bass: 0, guitar: 0, keys: 0, vocals: 3 });
    expect(info).toMatchObject({ songId: 'song-01', studioTier: 'indie', takeId: take.takeId, technicalScore: take.technicalScore, styleTag: 'rock' });
    expect(info.productionScore).toBe(productionScore({ technical: take.technicalScore, tier: 'indie', mixLevels: info.mixLevels }));
    expect(info.hitPotential).toBe(hitPotential({
      hook: R.catalogue[0].hookPotential, technical: take.technicalScore, production: info.productionScore, songStyle: 'rock', bandStyle: 'rock',
      hookBonus: R.tiers.indie.hookBonus,   // g16: the Indie Basement's producer
    }));
    expect(openSession(res.state)).toBeUndefined();
    expect(masterSession(res.state, { bookingId: session.id, takeId: take.takeId }).error).toBe('alreadyMastered');
    expect(masterSession(s, { bookingId: session.id, takeId: 'nope' }).error).toBe('noTake');
  });

  it('a recording replays with the same plan hash after save and load', async () => {
    const s = inSession();
    const session = openSession(s)!;
    const mastered = masterSession(s, { bookingId: session.id, takeId: bestTake(session.takes!)!.takeId, mixLevels: { guitar: 4 } }).state;

    const saves = createSaves(memoryBackend(), { now: () => '2026-12-07T00:00:00Z' });
    await saves.save('slot1', mastered);
    const loaded = await saves.load('slot1');
    if (!loaded.ok) throw new Error(loaded.message);
    const rec = loaded.state.recordings[0];
    const song = loaded.state.songs.find((x) => x.id === rec.songId)!;
    expect(rec).toEqual(mastered.recordings[0]);
    expect(loaded.state.recordingInfo![rec.id].mixLevels.guitar).toBe(4);
    const plan = playRecording(song, rec);   // throws if it no longer regenerates identically
    expect(sha256(JSON.stringify(plan))).toBe(rec.planHash);
  });

  it('a session nobody mastered goes out with its best take at the default mix when the week ends', () => {
    const s = inSession();
    const best = bestTake(openSession(s)!.takes!)!;
    expect(autoMaster(s).made.map((m) => m.takeId)).toEqual([best.takeId]);

    const out = advanceWeek(s, WEEK);
    expect(out.state.recordings).toEqual([best.record]);
    const info = out.state.recordingInfo![best.record.id];
    expect(info).toMatchObject({ auto: true, mixLevels: normaliseMix({}) });
    expect(out.summary.events).toContainEqual(expect.objectContaining({ type: 'recordingMade', recordingId: best.record.id, auto: true }));
  });

  it('a mastered session is left alone by the week step', () => {
    const s = inSession();
    const session = openSession(s)!;
    const mastered = masterSession(s, { bookingId: session.id, takeId: session.takes![0].takeId }).state;
    const out = advanceWeek(mastered, WEEK);
    expect(out.state.recordings).toHaveLength(1);
    expect(out.summary.events.some((e) => e.type === 'recordingMade')).toBe(false);
  });
});

// ---- g16: what the tiers give besides extra takes ----

describe('studio tiers (g16)', () => {
  const tierRun = (tier: 'garage' | 'indie' | 'pro', members: BandMember[] = TRIO) => {
    const owned = licenseSong(game(members), { songId: 'song-01' }).state;
    const s = bookSession(owned, { songId: 'song-01', tier }).state;
    const b = openSession(s)!;
    return { s, b, sc: masterScores(s, b, bestTake(b.takes!)!, undefined, R) };
  };

  it('the tuning keeps the garage as it was and gives the better rooms real perks', () => {
    expect(R.tiers.garage).toMatchObject({ price: 120, takes: 2, fidelityCap: 6.5, polish: 0, skillBoost: 0, hookBonus: 0, moodDelta: -2 });
    expect(R.tiers.indie).toMatchObject({ skillBoost: 6, hookBonus: 3, moodDelta: 2 });
    expect(R.tiers.pro).toMatchObject({ skillBoost: 15, hookBonus: 26, moodDelta: 5 });
  });

  it('the producer adds to the hook: more hit potential for the same take, never past 100', () => {
    const a = { hook: 50, technical: 8, production: 8, songStyle: 'rock' as const, bandStyle: 'rock' as const };
    expect(hitPotential({ ...a, hookBonus: 8 })).toBe(hitPotential({ ...a, hook: 58 }));
    expect(hitPotential({ ...a, hookBonus: 8 })).toBeGreaterThan(hitPotential(a));
    expect(hitPotential({ ...a, hook: 99, hookBonus: 8 })).toBe(hitPotential({ ...a, hook: 100 }));
  });

  it('the same band and song score higher at indie, and higher again at pro', () => {
    const g = tierRun('garage').sc.hit, i = tierRun('indie').sc.hit, p = tierRun('pro').sc.hit;
    expect(i).toBeGreaterThan(g);
    expect(p).toBeGreaterThan(i);
    expect(p / g).toBeGreaterThan(1.4);
  });

  it('the engineer lifts the band for the session, so the take is played at a higher skill than the band has', () => {
    const lineup = (tier: 'garage' | 'pro') => tierRun(tier).b.takes![0].record.lineup.members.map((m) => m.skill);
    const base = lineup('garage');
    expect(lineup('pro')).toEqual(base.map((x) => Math.min(100, x + R.tiers.pro.skillBoost)));
  });

  it('studioAdded says what the room contributed', () => {
    expect(studioAdded({ tier: 'garage', technical: 6 })).toEqual({ production: 0, hook: 0 });
    // the same playing: indie 0.6 * 6 + 0.4 * 8.5 + 0.5 = 7.5, against the garage's 0.6 * 6 + 0.4 * 6.5 = 6.2
    expect(studioAdded({ tier: 'indie', technical: 6 })).toEqual({ production: 1.3, hook: 3 });
    // a take that reaches the pro cap of 10, against the garage's 6.5
    expect(studioAdded({ tier: 'pro', technical: 10 })).toEqual({ production: 3.5, hook: 26 });
  });

  it('mood changes by tier, with the perfectionist and purist exceptions', () => {
    expect(studioMoodChange([], 'garage')).toEqual({ delta: -2, reason: 'studioGarage' });
    expect(studioMoodChange([], 'indie')).toEqual({ delta: 2, reason: 'studioIndie' });
    expect(studioMoodChange([], 'pro')).toEqual({ delta: 5, reason: 'studioPro' });
    expect(studioMoodChange(['perfectionist'], 'garage')).toEqual({ delta: -7, reason: 'studioPerfectionist' });
    expect(studioMoodChange(['perfectionist'], 'pro').delta).toBe(5);   // only the garage bothers them
    expect(studioMoodChange(['purist'], 'pro')).toEqual({ delta: 2, reason: 'studioPurist' });
    expect(studioMoodChange(['purist'], 'garage').delta).toBe(-2);
  });

  it('the week step moves the band mood by what the session was like, and tells the player why', () => {
    const members = [member('v', 'vocals'), member('g', 'guitar', { traits: ['perfectionist'] }), member('d', 'drums', { resting: true })];
    const garage = advanceWeek(tierRun('garage', members).s, WEEK);
    const moodChanges = (out: ReturnType<typeof advanceWeek>, id: string) =>
      out.summary.events.filter((e) => e.type === 'moodChange' && e.memberId === id && e.reasonKey.startsWith('band.moodReason.studio'));
    expect(moodChanges(garage, 'v')).toMatchObject([{ from: 60, to: 58, reasonKey: 'band.moodReason.studioGarage' }]);
    expect(moodChanges(garage, 'g')).toMatchObject([{ from: 60, to: 53, reasonKey: 'band.moodReason.studioPerfectionist' }]);
    expect(moodChanges(garage, 'd')).toEqual([]);   // resting: they weren't there

    const pro = advanceWeek(tierRun('pro', members).s, WEEK);
    expect(moodChanges(pro, 'v')).toMatchObject([{ from: 60, to: 65, reasonKey: 'band.moodReason.studioPro' }]);
  });
});
