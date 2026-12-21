// labels.test.ts -- g07: the offer maths for each label, signing, recouping the advance, the self-release
// path, the release life, and the label side of Advance Week.

import { describe, it, expect } from 'vitest';
import tuning from '../src/content/tuning.json';
import { newGame } from '../src/state/store';
import type { BandMember, GameState } from '../src/state/types';
import { advanceWeek, type WeekContext } from '../src/sim/advanceWeek';
import { chemistryOf, BAND_RULES } from '../src/sim/band';
import { bestTake, bookSession, licenseSong, masterSession } from '../src/sim/studio';
import {
  LABEL_RULES as R, evaluate, expireReplies, isPitched, openOffers, payRoyalty, pitchRecording, pitchRefusal, liftLegacyPromo, promoDecision, rollPromo, scoreFor,
  signOffer, signRefusal, declineOffer, styleMatch, releasesFor, dealReleasesUsed, dealReleasesLeft, canReleaseThroughLabel, tickDeal, bluesFor,
} from '../src/sim/labels';
import { answerDecision } from '../src/sim/decisions';
import { RELEASE_RULES, SELF, liveReleases, releasePhase, scheduleRefusal, scheduleRelease, termsFor, weekOnSale } from '../src/sim/release';

const WEEK: WeekContext = {
  tuning: { actionsPerHub: { band: 2, studio: 2, release: 1, gigs: 2, prFixer: 1 }, overheadsPerWeek: 50, hypeDecayPerWeek: 2, minBandMembers: 3, bandCollapseWeeks: 2 },
  scenario: { turnLimitWeeks: 40, objectives: [{ id: 'cash', kind: 'CASH_TARGET', target: 10_000_000 }] },
};

function member(id: string, role: BandMember['role']): BandMember {
  return {
    id, name: `Member ${id}`, role, primaryStyle: 'rock', skill: 60, starQuality: 50, ego: 40, stamina: 70, mood: 60,
    weeklyWage: 100, traits: [], favoriteGift: 'spa-day',
  };
}
const TRIO = [member('v', 'vocals'), member('g', 'guitar'), member('d', 'drums')];

/** A game with a mastered recording of catalogue song-01 (rock), release action ready. */
function withRecording(hype = 0): { s: GameState; recordingId: string } {
  const base = newGame({ seed: 42, scenarioId: 'first-steps', bandName: 'The Test Pilots', style: 'rock', cash: 5000, actionsPerHub: 2 });
  let s: GameState = { ...base, band: { ...base.band, members: TRIO, chemistry: chemistryOf(TRIO, BAND_RULES), hype }, actionsLeft: { ...base.actionsLeft, release: 1 } };
  s = licenseSong(s, { songId: 'song-01' }).state;
  s = bookSession(s, { songId: 'song-01', tier: 'indie' }).state;
  const booking = s.bookings[0];
  const res = masterSession(s, { bookingId: booking.id, takeId: bestTake(booking.takes!)!.takeId });
  expect(res.error).toBeNull();
  return { s: res.state, recordingId: booking.takes![0].record.id };
}

/** Put a recording's hit potential and style where a test wants them. */
function tuned(s: GameState, recordingId: string, over: { hitPotential?: number; styleTag?: 'rock' | 'pop' | 'punk' | 'indie' | 'metal' }): GameState {
  return { ...s, recordingInfo: { ...s.recordingInfo, [recordingId]: { ...s.recordingInfo![recordingId], ...over } } };
}

/** Pitch, advance the week and return the game with offers on the table. */
function withOffers(over: { hitPotential?: number; hype?: number } = {}): { s: GameState; recordingId: string } {
  const { s: base, recordingId } = withRecording(over.hype ?? 40);
  const s0 = tuned(base, recordingId, { hitPotential: over.hitPotential ?? 80 });
  const pitched = pitchRecording(s0, { recordingId });
  expect(pitched.error).toBeNull();
  return { s: advanceWeek(pitched.state, WEEK).state, recordingId };
}

// ---- The offer maths, label by label ----

describe('offer maths', () => {
  it('style match is 1 for a favourite style and falls with distance from the nearest one', () => {
    expect(styleMatch('indie', R.labels.rustbucket)).toBe(1);
    expect(styleMatch('punk', R.labels.rustbucket)).toBe(1);
    expect(styleMatch('rock', R.labels.rustbucket)).toBeCloseTo(1 - 0.388, 6);   // punk is its nearest favourite
    expect(styleMatch('pop', R.labels.megacorp)).toBe(1);
    expect(styleMatch('metal', R.labels.megacorp)).toBe(0);
  });

  it('the score is 30% style, 30% buzz and 40% demo quality', () => {
    const sc = scoreFor(R.labels.voltage, { style: 'rock', hype: 50, hitPotential: 60 });
    expect(sc.styleMatch).toBe(1);
    expect(sc.bandBuzz).toBe(0.5);
    expect(sc.demoQuality).toBe(6);
    expect(sc.score).toBeCloseTo(0.3 + 0.15 + 0.24, 10);
  });

  it('Rustbucket (indie): small advance, a 30-35% cut, wants a demo of 3 or better', () => {
    const v = evaluate('rustbucket', { style: 'indie', hype: 40, hitPotential: 60 });
    expect(v.kind).toBe('offer');
    if (v.kind !== 'offer') return;
    expect(v.royaltyRate).toBeGreaterThanOrEqual(0.3);
    expect(v.royaltyRate).toBeLessThanOrEqual(0.35);
    expect(v.marketingSupport).toBe(2);
    // (200 + 6 * 40) * (0.7 + 0.6 * score), score = 0.3 + 0.12 + 0.24 = 0.66, rounded to 10
    expect(v.advanceCash).toBe(Math.round(((200 + 6 * 40) * (0.7 + 0.6 * 0.66)) / 10) * 10);
    expect(evaluate('rustbucket', { style: 'indie', hype: 90, hitPotential: 25 })).toMatchObject({ kind: 'reject', reason: 'demo' });
  });

  it('Voltage Rock (mid): about 18% of sales, a bigger advance, wants a demo of 5 or better', () => {
    const v = evaluate('voltage', { style: 'rock', hype: 40, hitPotential: 60 });
    expect(v.kind).toBe('offer');
    if (v.kind !== 'offer') return;
    expect(v.royaltyRate).toBeGreaterThanOrEqual(0.16);
    expect(v.royaltyRate).toBeLessThanOrEqual(0.2);
    expect(v.marketingSupport).toBe(5);
    expect(evaluate('voltage', { style: 'rock', hype: 100, hitPotential: 49 })).toMatchObject({ kind: 'reject', reason: 'demo' });
  });

  it('Global Megacorp (major): 8-12%, a huge advance, only for a polished pop-friendly demo', () => {
    const v = evaluate('megacorp', { style: 'pop', hype: 60, hitPotential: 90 });
    expect(v.kind).toBe('offer');
    if (v.kind !== 'offer') return;
    expect(v.royaltyRate).toBeGreaterThanOrEqual(0.08);
    expect(v.royaltyRate).toBeLessThanOrEqual(0.12);
    expect(v.advanceCash).toBeGreaterThan(3000);
    expect(evaluate('megacorp', { style: 'pop', hype: 100, hitPotential: 70 })).toMatchObject({ kind: 'reject', reason: 'demo' });
  });

  it('a recording the label doesn\'t suit is turned down even when the demo is fine', () => {
    // metal against Rustbucket: far from indie/punk, no buzz, a so-so demo
    expect(evaluate('rustbucket', { style: 'metal', hype: 0, hitPotential: 35 })).toMatchObject({ kind: 'reject', reason: 'score' });
  });

  it('every label pays more for more hype and a better demo, and the cut improves with the score', () => {
    for (const id of R.ids) {
      const best = R.labels[id].styleBonus[0];
      const lo = evaluate(id, { style: best, hype: 20, hitPotential: 80 });
      const hi = evaluate(id, { style: best, hype: 80, hitPotential: 100 });
      expect(lo.kind === 'offer' && hi.kind === 'offer').toBe(true);
      if (lo.kind !== 'offer' || hi.kind !== 'offer') continue;
      expect(hi.advanceCash).toBeGreaterThan(lo.advanceCash);
      expect(hi.royaltyRate).toBeGreaterThanOrEqual(lo.royaltyRate);
    }
  });

  it('the tiers are ordered: the bigger the label, the bigger the advance and the smaller the cut', () => {
    const input = { hype: 60, hitPotential: 95 };
    const get = (id: string, style: 'indie' | 'rock' | 'pop') => evaluate(id, { style, ...input });
    const a = get('rustbucket', 'indie'), b = get('voltage', 'rock'), c = get('megacorp', 'pop');
    if (a.kind !== 'offer' || b.kind !== 'offer' || c.kind !== 'offer') throw new Error('all three should offer');
    expect(c.advanceCash).toBeGreaterThan(b.advanceCash);
    expect(b.advanceCash).toBeGreaterThan(a.advanceCash);
    expect(c.royaltyRate).toBeLessThan(b.royaltyRate);
    expect(b.royaltyRate).toBeLessThan(a.royaltyRate);
  });
});

// ---- Pitching ----

describe('pitching', () => {
  it('uses the Release action and is answered next week by all three labels', () => {
    const { s, recordingId } = withRecording(40);
    expect(pitchRefusal(s, recordingId)).toBeNull();
    const p = pitchRecording(s, { recordingId });
    expect(p.error).toBeNull();
    expect(p.state.actionsLeft.release).toBe(0);
    expect(isPitched(p.state, recordingId)).toBe(true);
    expect(openOffers(p.state)).toEqual([]);   // nothing yet this week

    const { state: next, summary } = advanceWeek(p.state, WEEK);
    expect(isPitched(next, recordingId)).toBe(false);
    const replies = summary.events.filter((e) => e.type === 'labelOffer' || e.type === 'labelReject');
    expect(replies).toHaveLength(3);
    const offers = openOffers(next);
    expect(offers.length + (next.rejections ?? []).length).toBe(3);
    expect(offers.every((o) => o.fromWeek === next.week)).toBe(true);
  });

  it('refuses with no actions, an unknown recording, or a recording already being looked at', () => {
    const { s, recordingId } = withRecording();
    expect(pitchRecording({ ...s, actionsLeft: { ...s.actionsLeft, release: 0 } }, { recordingId }).error).toBe('noActions');
    expect(pitchRecording(s, { recordingId: 'nope' }).error).toBe('noRecording');
    const p = pitchRecording(s, { recordingId }).state;
    expect(pitchRefusal({ ...p, actionsLeft: { ...p.actionsLeft, release: 1 } }, recordingId)).toBe('alreadyPitched');
  });

  it('a label can turn you down with a quote from the content file', () => {
    const { s: base, recordingId } = withRecording(0);
    const poor = tuned(base, recordingId, { hitPotential: 20, styleTag: 'metal' });
    const next = advanceWeek(pitchRecording(poor, { recordingId }).state, WEEK).state;
    expect(openOffers(next)).toHaveLength(0);
    const rej = next.rejections ?? [];
    expect(rej).toHaveLength(3);
    for (const r of rej) {
      expect(r.quoteIndex).toBeGreaterThanOrEqual(0);
      expect(r.quoteIndex).toBeLessThan(R.quoteCount[r.labelId]);
      expect(R.quoteCount[r.labelId]).toBeGreaterThan(0);
    }
  });

  it('is deterministic: the same game and pitch give the same replies', () => {
    const a = withOffers().s, b = withOffers().s;
    expect(a.offers).toEqual(b.offers);
    expect(a.rejections).toEqual(b.rejections);
  });

  it('majors attach a creative control note; the others don\'t', () => {
    const { s } = withOffers({ hitPotential: 100, hype: 90 });
    const offers = openOffers(s);
    const major = offers.find((o) => o.labelId === 'megacorp');
    const indie = offers.find((o) => o.labelId === 'rustbucket');
    expect(indie).toBeDefined();
    expect(indie!.creativeControl).toBeUndefined();
    if (major) expect(['popMixes', 'noScandals']).toContain(major.creativeControl);
  });

  it('offers lapse after their time and rejections are tidied away too', () => {
    const { s } = withOffers();
    expect(openOffers(s).length).toBeGreaterThan(0);
    const life = R.offerLifeWeeks;
    let t = s;
    for (let i = 0; i < life; i++) t = advanceWeek(t, WEEK).state;
    expect(t.offers ?? []).toEqual([]);
    expect(t.rejections ?? []).toEqual([]);
    // expireReplies alone keeps what is still valid next week
    expect(expireReplies(s)).toBe(s);
  });
});

// ---- Signing and recouping ----

describe('signing a deal', () => {
  it('pays the advance now, starts the contract and withdraws the other offers for that recording', () => {
    const { s, recordingId } = withOffers();
    const offer = openOffers(s)[0];
    expect(signRefusal(s, offer.id)).toBeNull();
    const res = signOffer(s, { offerId: offer.id });
    expect(res.error).toBeNull();
    expect(res.state.cash).toBe(s.cash + offer.advanceCash);
    expect(res.state.labelDeal).toMatchObject({
      labelId: offer.labelId, advance: offer.advanceCash, royaltyRate: offer.royaltyRate, weeksLeft: R.dealWeeks, recordingId, recouped: 0,
    });
    expect(res.state.offers).toEqual([]);
  });

  it('allows only one deal at a time, and nothing for an offer that is gone', () => {
    const { s } = withOffers({ hitPotential: 90, hype: 60 });
    const [a, b] = openOffers(s);
    expect(b).toBeDefined();
    const signed = signOffer(s, { offerId: a.id }).state;
    // put the other offer back, as if from a second pitch, and try to sign it
    const again = { ...signed, offers: [b] };
    expect(signOffer(again, { offerId: b.id }).error).toBe('dealActive');
    expect(signOffer(s, { offerId: 'nope' }).error).toBe('noOffer');
  });

  it('g48: turning an offer down from the inbox removes just that offer, and leaving it alone lets it run out as before', () => {
    const { s } = withOffers({ hitPotential: 90, hype: 60 });
    const [a, b] = openOffers(s);
    const res = declineOffer(s, { offerId: a.id });
    expect(res.error).toBeNull();
    expect(res.state.offers).toEqual((s.offers ?? []).filter((o) => o.id !== a.id)); void b;
    expect(res.state.cash).toBe(s.cash);
    expect(res.state.labelDeal ?? null).toBe(s.labelDeal ?? null);
    expect(declineOffer(s, { offerId: 'nope' }).error).toBe('noOffer');
    // ignored: the same expiry as before, so "Turn down" is the default
    let t = s;
    for (let w = s.week; w <= a.expiresWeek; w++) t = advanceWeek(t, WEEK).state;
    expect(openOffers(t).some((o) => o.id === a.id)).toBe(false);
  });

  it('the contract runs out after the deal length', () => {
    const { s } = withOffers();
    let t = signOffer(s, { offerId: openOffers(s)[0].id }).state;
    const labelId = t.labelDeal!.labelId;
    let ended = false;
    for (let i = 0; i < R.dealWeeks; i++) {
      const r = advanceWeek(t, WEEK);
      t = r.state;
      if (r.summary.events.some((e) => e.type === 'dealEnded' && e.labelId === labelId)) ended = true;
    }
    expect(ended).toBe(true);
    expect(t.labelDeal).toBeNull();
  });
});

describe('recouping the advance', () => {
  function signedWithRelease() {
    const { s, recordingId } = withOffers({ hitPotential: 90, hype: 60 });
    const offer = openOffers(s).find((o) => o.labelId === 'voltage') ?? openOffers(s)[0];
    const signed = signOffer(s, { offerId: offer.id }).state;
    const sched = scheduleRelease(signed, { recordingId, leadWeeks: 1 });
    expect(sched.error).toBeNull();
    return { s: sched.state, offer, release: sched.state.releases[0] };
  }

  it('the band\'s share goes to paying back the advance before any of it reaches their pocket', () => {
    const { s, offer, release } = signedWithRelease();
    // revenue so that the band's share is exactly a quarter of the advance
    const revenue = (offer.advanceCash / 4) / offer.royaltyRate;
    const r1 = payRoyalty(s, { releaseId: release.id, revenue });
    expect(r1.share).toBeCloseTo(offer.advanceCash / 4, 1);
    expect(r1.recouped).toBeCloseTo(r1.share, 5);
    expect(r1.paid).toBe(0);
    expect(r1.state.cash).toBe(s.cash);
    expect(r1.state.labelDeal!.recouped).toBeCloseTo(offer.advanceCash / 4, 1);
  });

  it('once the advance is paid back, the whole share is the band\'s', () => {
    const { s, offer, release } = signedWithRelease();
    // a big week: the share is 1.5 times the advance
    const revenue = (offer.advanceCash * 1.5) / offer.royaltyRate;
    const big = payRoyalty(s, { releaseId: release.id, revenue });
    expect(big.recouped).toBe(offer.advanceCash);
    expect(big.paid).toBeCloseTo(offer.advanceCash * 0.5, 0);
    expect(big.state.labelDeal!.recouped).toBe(offer.advanceCash);
    expect(big.state.cash).toBeCloseTo(s.cash + big.paid, 5);
    // and the next week pays out in full
    const next = payRoyalty(big.state, { releaseId: release.id, revenue: 1000 });
    expect(next.recouped).toBe(0);
    expect(next.paid).toBeCloseTo(1000 * offer.royaltyRate, 5);
    expect(next.state.cash).toBeCloseTo(big.state.cash + next.paid, 5);
  });

  it('recoups over several weeks, and what the band is owed never goes below zero', () => {
    const { s, offer, release } = signedWithRelease();
    let t = s;
    let recouped = 0, paid = 0;
    const weekly = Math.ceil(offer.advanceCash / offer.royaltyRate / 8);   // pays the advance back in about eight weeks
    for (let i = 0; i < 12; i++) {
      const r = payRoyalty(t, { releaseId: release.id, revenue: weekly });
      t = r.state;
      recouped += r.recouped;
      paid += r.paid;
      expect(r.paid).toBeGreaterThanOrEqual(0);
    }
    expect(recouped).toBeCloseTo(offer.advanceCash, 1);
    expect(recouped + paid).toBeCloseTo(12 * weekly * offer.royaltyRate, 1);
  });

  it('does nothing for no revenue or a release that doesn\'t exist', () => {
    const { s, release } = signedWithRelease();
    expect(payRoyalty(s, { releaseId: release.id, revenue: 0 }).state).toBe(s);
    expect(payRoyalty(s, { releaseId: 'nope', revenue: 500 }).state).toBe(s);
  });
});

// ---- Releasing ----

describe('self-release', () => {
  it('needs no label: no advance, all the sales, weak marketing', () => {
    const { s, recordingId } = withRecording();
    expect(termsFor(s, recordingId)).toEqual({ labelId: SELF, royaltyRate: 1, marketingSupport: RELEASE_RULES.selfMarketing });
    const res = scheduleRelease(s, { recordingId, leadWeeks: 2 });
    expect(res.error).toBeNull();
    const r = res.state.releases[0];
    expect(r).toMatchObject({ labelId: SELF, royaltyRate: 1, type: 'single', releaseWeek: s.week + 2, recordingIds: [recordingId] });
    expect(r.marketingSupport).toBeLessThan(R.labels.rustbucket.marketingSupport);
    expect(res.state.cash).toBe(s.cash);
    expect(res.state.labelDeal).toBeNull();
    expect(res.state.actionsLeft.release).toBe(0);

    // every penny of the sales is the band's
    const pay = payRoyalty(res.state, { releaseId: r.id, revenue: 1234.5 });
    expect(pay.paid).toBe(1234.5);
    expect(pay.recouped).toBe(0);
    expect(pay.state.cash).toBe(s.cash + 1234.5);
  });

  it('is scheduled one or two weeks ahead, and refuses anything else', () => {
    const { s, recordingId } = withRecording();
    expect(scheduleRelease(s, { recordingId, leadWeeks: 1 }).state.releases[0].releaseWeek).toBe(s.week + 1);
    expect(scheduleRefusal(s, { recordingId, leadWeeks: 0 })).toBe('badLead');
    expect(scheduleRefusal(s, { recordingId, leadWeeks: 3 })).toBe('badLead');
    expect(scheduleRefusal(s, { recordingId, leadWeeks: 1.5 })).toBe('badLead');
    expect(scheduleRefusal({ ...s, actionsLeft: { ...s.actionsLeft, release: 0 } }, { recordingId, leadWeeks: 1 })).toBe('noActions');
    expect(scheduleRefusal(s, { recordingId: 'nope', leadWeeks: 1 })).toBe('noRecording');
  });

  it('can\'t release a recording twice, or pitch one that is already out', () => {
    const { s, recordingId } = withRecording();
    const out = scheduleRelease(s, { recordingId, leadWeeks: 1 }).state;
    const fresh = { ...out, actionsLeft: { ...out.actionsLeft, release: 1 } };
    expect(scheduleRefusal(fresh, { recordingId, leadWeeks: 1 })).toBe('released');
    expect(pitchRefusal(fresh, recordingId)).toBe('released');
  });
});

describe('a label release', () => {
  it('goes out on the signed deal\'s terms, and only for the recording the deal was signed for', () => {
    const { s, recordingId } = withOffers({ hitPotential: 90, hype: 60 });
    const offer = openOffers(s)[0];
    const signed = signOffer(s, { offerId: offer.id }).state;
    expect(termsFor(signed, recordingId)).toEqual({ labelId: offer.labelId, royaltyRate: offer.royaltyRate, marketingSupport: offer.marketingSupport });
    expect(termsFor(signed, 'some-other-recording').labelId).toBe(SELF);
    const r = scheduleRelease(signed, { recordingId, leadWeeks: 1 }).state.releases[0];
    expect(r).toMatchObject({ labelId: offer.labelId, royaltyRate: offer.royaltyRate, marketingSupport: offer.marketingSupport });
  });

  it('can\'t be pitched again while the deal for it stands', () => {
    const { s, recordingId } = withOffers();
    const signed = signOffer(s, { offerId: openOffers(s)[0].id }).state;
    expect(pitchRefusal({ ...signed, actionsLeft: { ...signed.actionsLeft, release: 1 } }, recordingId)).toBe('hasDeal');
  });
});

describe('release life', () => {
  // g42: no fixed window any more; a single gets a life curve and stays on sale until its sales tail off
  it('has no fixed life: a curve is drawn from the seed and the last week is left open', () => {
    const { s, recordingId } = withRecording();
    for (let seed = 1; seed <= 20; seed++) {
      const r = scheduleRelease({ ...s, seed }, { recordingId, leadWeeks: 1 }).state.releases[0];
      expect(r.lastWeek).toBeUndefined();
      expect(r.curve).toBeDefined();
    }
    const a = scheduleRelease(s, { recordingId, leadWeeks: 1 }).state.releases[0];
    const b = scheduleRelease(s, { recordingId, leadWeeks: 1 }).state.releases[0];
    expect(a).toEqual(b);
  });

  it('is scheduled, then live, then ended, and Advance Week says so', () => {
    const { s, recordingId } = withRecording();
    let t = scheduleRelease(s, { recordingId, leadWeeks: 2 }).state;
    const rel0 = t.releases[0];
    expect(releasePhase(rel0, t.week)).toBe('scheduled');
    expect(liveReleases(t)).toEqual([]);
    const live: number[] = [], ended: number[] = [];
    for (let i = 0; i < 24; i++) {
      const week = t.week;
      expect(liveReleases(t).length).toBe(releasePhase(t.releases[0], week) === 'live' ? 1 : 0);
      const r = advanceWeek(t, WEEK);
      if (r.summary.events.some((e) => e.type === 'releaseLive' && e.releaseId === rel0.id)) live.push(week);
      if (r.summary.events.some((e) => e.type === 'releaseEnded' && e.releaseId === rel0.id)) ended.push(week);
      t = r.state;
    }
    const rel = t.releases[0];
    expect(live).toEqual([rel.releaseWeek]);
    expect(ended).toEqual([rel.lastWeek]);
    expect(releasePhase(rel, rel.lastWeek! + 1)).toBe('ended');
    expect(weekOnSale(rel, rel.releaseWeek)).toBe(1);
  });
});

// ---- Saves ----

describe('saving', () => {
  it('everything the label side adds survives JSON', () => {
    const { s, recordingId } = withOffers({ hitPotential: 90, hype: 60 });
    let t = signOffer(s, { offerId: openOffers(s)[0].id }).state;
    t = scheduleRelease(t, { recordingId, leadWeeks: 1 }).state;
    t = payRoyalty(t, { releaseId: t.releases[0].id, revenue: 500 }).state;
    expect(JSON.parse(JSON.stringify(t))).toEqual(t);
  });
});

// ---- g14: hype holds steady, labels run promo ----

describe('hype and label promo (g14)', () => {
  const NOW = { ...WEEK, tuning: { ...WEEK.tuning, hypeDecayPerWeek: 0, hypeDecayAfterIdleWeeks: 3, hypeIdleDecayPerWeek: 1 } };
  const base = (): GameState => {
    const b = newGame({ seed: 7, scenarioId: 'first-steps', bandName: 'The Test Pilots', style: 'rock', cash: 5000, actionsPerHub: 2 });
    return { ...b, band: { ...b.band, members: TRIO, chemistry: chemistryOf(TRIO, BAND_RULES), hype: 30 } };
  };
  const signedWith = (labelId: string, week = 1): GameState => {
    const s = base();
    return {
      ...s, week,
      labelDeal: { labelId, signedWeek: 1, advance: 0, royaltyRate: 0.2, weeksLeft: 12, recordingId: 'r', marketingSupport: 1, recouped: 0 },
    };
  };
  const quiet = (s: GameState) => advanceWeek({ ...s, bookings: [] }, NOW);

  it('no label, no gigs: hype holds for the grace period, then drops 1 a week', () => {
    let s = base();
    const seen: number[] = [];
    for (let i = 0; i < 6; i++) { s = quiet(s).state; seen.push(s.band.hype); }
    expect(seen.slice(0, 2)).toEqual([30, 30]);
    expect(seen[5]).toBeLessThan(30);
    expect(seen[5]).toBeGreaterThanOrEqual(27);
  });

  it('an old save with no lastActiveWeek loads and gets a fresh grace period', () => {
    const s = base();
    expect(s.lastActiveWeek).toBeUndefined();
    const next = quiet(s).state;
    expect(next.band.hype).toBe(30);
    expect(next.lastActiveWeek).toBe(1);
  });

  const promoCount = (labelId: string, weeks = 400): { count: number; hype: number } => {
    let count = 0; let hype = 0;
    for (let w = 1; w <= weeks; w++) {
      const p = rollPromo({ ...signedWith(labelId, w), week: w });
      if (p) { count++; hype = p.hype; }
    }
    return { count, hype };
  };

  it('promo is offered at the tuned rate for each label and gives its hype', () => {
    // the rates and hype come from tuning.json (g18 rebalanced them); within 0.08 of the rate over 400 weeks
    for (const id of ['rustbucket', 'voltage', 'megacorp'] as const) {
      const want = tuning.labels[id].promo;
      const got = promoCount(id);
      expect(got.count / 400).toBeGreaterThan(want.chance - 0.08);
      expect(got.count / 400).toBeLessThan(want.chance + 0.08);
      expect(got.hype).toBe(want.hype);
    }
  });

  it('the week step lines a promo up for next week while a deal runs', () => {
    let week = 1;
    let out = advanceWeek(signedWith('megacorp', week), NOW);
    while (!out.state.decisions) { week++; out = advanceWeek(signedWith('megacorp', week), NOW); }
    const d = out.state.decisions[0];
    expect(d).toMatchObject({ kind: 'labelPromo', answerBy: week + 1, defaultChoice: 'accept', vars: { labelId: 'megacorp', hype: tuning.labels.megacorp.promo.hype } });
    expect(d.answer).toBeUndefined();
    expect(out.state.promo).toBeUndefined();
  });

  const withPromo = (choice?: 'accept' | 'refuse', members = TRIO): GameState => {
    const s = signedWith('megacorp');
    return { ...s, band: { ...s.band, members }, decisions: [promoDecision({ labelId: 'megacorp', stuntIndex: 0, hype: 5, ...(choice ? { choice } : {}) }, s.week)] };
  };
  const respond = (s: GameState, choice: 'accept' | 'refuse') => answerDecision(s, { id: s.decisions![0].id, choice });
  it('doing the promo raises hype, costs every member mood, and counts as busy', () => {
    const out = advanceWeek(respond(withPromo(), 'accept').state, NOW);
    const ev = out.summary.events;
    expect(ev.find((e) => e.type === 'hypeChange' && e.reason === 'label')).toMatchObject({ from: 30, to: 35 });
    const hits = ev.filter((e) => e.type === 'moodChange' && e.reasonKey === 'band.moodReason.labelPromo');
    expect(hits).toHaveLength(3);
    for (const h of hits) if (h.type === 'moodChange') expect(h.to - h.from).toBe(-4);
    expect(out.state.lastActiveWeek).toBe(1);
  });

  it('no answer counts as doing it', () => {
    const ev = advanceWeek(withPromo(), NOW).summary.events;
    expect(ev.find((e) => e.type === 'labelPromo')).toMatchObject({ hype: 5 });
    expect(ev.some((e) => e.type === 'hypeChange' && e.reason === 'label' && e.to > e.from)).toBe(true);
  });

  it('saying no costs the label\'s refuse hype, spares the moods and does not count as busy', () => {
    const s = respond(withPromo(), 'refuse').state;
    const out = advanceWeek(s, NOW);
    const ev = out.summary.events;
    expect(ev.find((e) => e.type === 'labelPromo')).toMatchObject({ refused: true, hype: 0 });
    expect(ev.find((e) => e.type === 'hypeChange' && e.reason === 'label')).toMatchObject({ from: 30, to: 27 });
    expect(ev.some((e) => e.type === 'moodChange' && e.reasonKey === 'band.moodReason.labelPromo')).toBe(false);
    expect(out.state.lastActiveWeek).toBe(1);   // set by the first-week grace, not by the refusal
    expect(out.state.decisions?.every((d) => d.answer === undefined) ?? true).toBe(true);   // last week's answer is gone
  });

  it('the promo answer can be changed until the week ends', () => {
    const once = respond(withPromo(), 'refuse').state;
    expect(respond(once, 'accept').state.decisions![0].answer).toBe('accept');
  });

  it('an old save with a pending promo in the old field moves it into the inbox and plays it the same', () => {
    const old: GameState = { ...signedWith('megacorp'), promo: { labelId: 'megacorp', stuntIndex: 0, hype: 5, choice: 'refuse' } };
    const lifted = liftLegacyPromo(old);
    expect(lifted.promo).toBeUndefined();
    expect(lifted.decisions).toHaveLength(1);
    expect(lifted.decisions![0].answer).toBe('refuse');
    const ev = advanceWeek(old, NOW).summary.events;
    expect(ev.find((e) => e.type === 'labelPromo')).toMatchObject({ refused: true, hype: 0 });
  });

  it('sellouts do not mind and purists take double', () => {
    const members = [{ ...TRIO[0], traits: ['sellout'] }, { ...TRIO[1], traits: ['purist'] }, TRIO[2]];
    const ev = advanceWeek(withPromo('accept', members), NOW).summary.events;
    const hit = (id: string) => ev.find((e) => e.type === 'moodChange' && e.memberId === id && e.reasonKey === 'band.moodReason.labelPromo');
    expect(hit('v')).toBeUndefined();
    expect(hit('g')).toMatchObject({ from: 60, to: 52 });
    expect(hit('d')).toMatchObject({ from: 60, to: 56 });
  });

  it('an old save with no promo field loads fine', () => {
    expect(advanceWeek(signedWith('voltage'), NOW).summary.week).toBe(1);
  });

  it('with no deal there is never a promo', () => {
    for (let w = 1; w <= 40; w++) {
      expect(advanceWeek({ ...base(), week: w }, NOW).state.decisions).toBeUndefined();
    }
  });
});

// ---- g43: deals covering several releases, self-releasing while signed, big-label blues ----

/** A second mastered recording in the same game. */
function addRecording(s0: GameState, songId: string): { s: GameState; recordingId: string } {
  let s = licenseSong({ ...s0, actionsLeft: { ...s0.actionsLeft, studio: 2 } }, { songId }).state;
  s = bookSession(s, { songId, tier: 'indie' }).state;
  const booking = s.bookings[s.bookings.length - 1];
  const res = masterSession(s, { bookingId: booking.id, takeId: bestTake(booking.takes!)!.takeId });
  expect(res.error).toBeNull();
  return { s: res.state, recordingId: booking.takes![0].record.id };
}

describe('g43: deals covering several releases', () => {
  const MR = R.multiRelease;
  it('only a high offer score covers more than one release, and the advance grows with each extra one', () => {
    expect(releasesFor(MR.twoAt - 0.01)).toBe(1);
    expect(releasesFor(MR.twoAt)).toBe(2);
    expect(releasesFor(MR.threeAt)).toBe(3);
    const low = evaluate('voltage', { style: 'rock', hype: 0, hitPotential: 60 });
    expect(low.kind === 'offer' && low.releases).toBe(1);
    const high = evaluate('voltage', { style: 'rock', hype: 100, hitPotential: 100 });
    expect(high.kind === 'offer' && high.releases).toBe(3);
    const flat = evaluate('voltage', { style: 'rock', hype: 100, hitPotential: 100 }, { ...R, multiRelease: { ...MR, twoAt: 2, threeAt: 2 } });
    expect(high.kind === 'offer' && flat.kind === 'offer' && high.advanceCash).toBeCloseTo(flat.kind === 'offer' ? flat.advanceCash * (1 + 2 * MR.advancePerExtra) : 0, -2);
  });

  it('a low-scoring offer stays a one-release deal', () => {
    const { s } = withOffers({ hitPotential: 60, hype: 0 });
    for (const o of openOffers(s)) expect(o.releases).toBeUndefined();
  });

  it('each label release uses one; the deal ends when they are all out and sold, or its weeks run out', () => {
    const { s: s0, recordingId } = withOffers({ hitPotential: 100, hype: 100 });
    const offer = openOffers(s0).find((o) => (o.releases ?? 1) === 3)!;
    expect(offer).toBeDefined();
    let s = signOffer(s0, { offerId: offer.id }).state;
    expect(s.labelDeal).toMatchObject({ releasesAllowed: 3, releasesUsed: 0 });
    s = scheduleRelease(s, { recordingId, leadWeeks: 1 }).state;
    expect(dealReleasesUsed(s)).toBe(1);
    const second = addRecording({ ...s, actionsLeft: { ...s.actionsLeft, release: 1 } }, 'song-02');
    expect(canReleaseThroughLabel(second.s, second.recordingId)).toBe(true);
    const out = scheduleRelease(second.s, { recordingId: second.recordingId, leadWeeks: 1, route: 'label' });
    expect(out.error).toBeNull();
    expect(out.state.releases[1].labelId).toBe(offer.labelId);
    expect(dealReleasesLeft(out.state)).toBe(1);
    // all three used and none still selling: the deal ends at the next tick, weeks or no weeks
    const used: GameState = {
      ...out.state, labelDeal: { ...out.state.labelDeal!, releasesUsed: 3 },
      releases: out.state.releases.map((r) => ({ ...r, lastWeek: out.state.week - 1 })),
    };
    expect(tickDeal(used).state.labelDeal).toBeNull();
    // still selling: it runs on
    expect(tickDeal({ ...used, releases: out.state.releases }).state.labelDeal).not.toBeNull();
    // weeks run out first
    expect(tickDeal({ ...out.state, labelDeal: { ...out.state.labelDeal!, weeksLeft: 1 } }).state.labelDeal).toBeNull();
  });

  it('a one-release deal has nothing left for another recording, which can still go out as a self-release', () => {
    const { s: s0, recordingId } = withOffers({ hitPotential: 60, hype: 0 });
    let s = signOffer(s0, { offerId: openOffers(s0)[0].id }).state;
    const other = addRecording(s, 'song-02');
    expect(canReleaseThroughLabel(other.s, other.recordingId)).toBe(false);
    expect(scheduleRefusal(other.s, { recordingId: other.recordingId, leadWeeks: 1, route: 'label' })).toBe('noDealRelease');
    const self = scheduleRelease(other.s, { recordingId: other.recordingId, leadWeeks: 1, route: 'self' });
    expect(self.error).toBeNull();
    expect(self.state.releases[0].labelId).toBe(SELF);
    expect(self.state.labelDeal).toMatchObject({ releasesUsed: 0 });
    // the signed-for recording can't be self-released
    const again: GameState = { ...self.state, actionsLeft: { ...self.state.actionsLeft, release: 1 } };
    expect(scheduleRefusal(again, { recordingId, leadWeeks: 1, route: 'self' })).toBe('hasDeal');
    s = scheduleRelease(again, { recordingId, leadWeeks: 1 }).state;
    expect(s.releases[1].labelId).not.toBe(SELF);
  });

  it('a second label is refused while signed', () => {
    const { s: s0 } = withOffers({ hitPotential: 90, hype: 60 });
    const [a, b] = openOffers(s0);
    const s = signOffer(s0, { offerId: a.id }).state;
    const other = { ...b, id: 'x', recordingId: 'other' };
    const s2 = { ...s, offers: [...(s.offers ?? []), other] };
    expect(signRefusal(s2, 'x')).toBe('dealActive');
  });

  it('an older one-release deal counts what already went out', () => {
    const { s: s0, recordingId } = withOffers({ hitPotential: 60, hype: 0 });
    const signed = signOffer(s0, { offerId: openOffers(s0)[0].id }).state;
    const { releasesAllowed: _a, releasesUsed: _u, ...oldDeal } = signed.labelDeal!;
    const old = scheduleRelease({ ...signed, labelDeal: oldDeal }, { recordingId, leadWeeks: 1 }).state;
    expect(dealReleasesUsed({ ...old, labelDeal: oldDeal })).toBe(1);
    expect(dealReleasesLeft({ ...old, labelDeal: oldDeal })).toBe(0);
    expect(tickDeal({ ...old, labelDeal: oldDeal }).state.labelDeal?.weeksLeft).toBe(oldDeal.weeksLeft - 1);
  });

  it('big-label blues by tier and trait', () => {
    const B = R.blues;
    expect(bluesFor('indie', [])).toBe(B.perWeek.indie);
    expect(bluesFor('mid', [])).toBe(B.perWeek.mid);
    expect(bluesFor('major', [])).toBe(B.perWeek.major);
    expect(bluesFor('major', ['purist'])).toBe(B.perWeek.major * 2);
    expect(bluesFor('major', ['sellout'])).toBe(0);
  });
});
