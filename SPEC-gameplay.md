# Charts & Chumps (Rock Manager Remake) — Gameplay & Core Loop Specification

**Document ID:** `SPEC-gameplay.md`  
**Target Platform:** Mobile-first Progressive Web App (PWA), portrait-first responsive layout  
**Implementation Target:** Claude Code (Vertical Slice -> Full Scenario Campaign)  
**Companion Spec:** `SPEC-music-system.md` (Audio engine, sample/loop playback, performance & style-fit scoring)

---

## 1. Product Vision & Tone

An original, mobile-first reimagining of the 2001 PC music-management sim *Rock Manager* (blending its scenario-driven campaign, dark music-industry satire, and backstage drama with tight turn/week pacing).

- **Original IP Mandate:** Copy mechanics and satirical spirit only. Do **not** use original *Rock Manager* code, artwork, audio, character portraits, brand names, or exact script text. Invent original bands, venues, media outlets, labels, and shady contacts.
- **Tone:** Cynical, humorous, story-driven industry satire. Hype, bribery, ego clashes, press manipulation, and genre mismatch matter just as much as raw musical talent.
- **Core Design Rule ("Gameplay First"):** Audio is a supporting layer behind a clean interface (`playSongPreview(band, song, context)`). Do not block UI or scenario progression on complex audio synthesis.

---

## 2. Campaign & Scenario Structure

Rather than an aimless sandbox, the game is structured around **hand-crafted scenarios (missions)** with escalating stakes, distinct starting conditions, deadlines, and win/loss triggers.

### 2.1 Scenario Anatomy (`ScenarioDefinition`)
Every scenario defines:
- `id`, `title`, `briefingText`, `clientOrPatron` (e.g., broke pub landlord, deluded rich parent, desperate indie label, washed-up rocker, corporate rival).
- `startingCash`: Initial budget (e.g., `$5,000` in early scenarios up to `$150,000+` for world tours).
- `turnLimitWeeks`: Hard or soft deadline in game weeks (e.g., 16–52 weeks).
- `startingRoster` / `lockedMembers`: Optional pre-assigned musicians who cannot be fired (e.g., a talentless "princess" or family member you are paid to make famous).
- `unlockedSystems`: Progressive feature gating, read from the scenario (not from global tuning). Each level adds two or three systems; see §2.2 for which. Locked sections are hidden, not greyed out. The first time a system unlocks, a one-off "something new" card explains it.
- `venues`: The scenario's own venue list (seasonal and themed venues are encouraged).
- `tuningOverrides`: Optional per-scenario changes to `tuning.json` numbers (e.g. starting hype, hype decay).
- Scenario text lives in its own content file (`content/scenarios/<id>.en.json`) alongside the shared `en.json`.
- `objectives`: One or more measurable win conditions:
  - `CHART_PEAK`: Reach Top $N$ on the Singles or Albums chart (e.g., Top 20, Top 10, #1).
  - `SALES_TARGET`: Sell $X$ total copies of a single or album.
  - `CASH_TARGET`: End with at least $\$X$ net cash.
  - `GIG_MILESTONE`: Complete a headline show/tour at a target venue tier with a minimum review score.
  - `SURVIVAL_FLAG`: Complete a special narrative event (e.g., out-chart a rival label's act, survive a scandal without the band breaking up).
- `failureConditions`: Bankruptcy (`cash < 0` at week end without a loan), `turnLimitWeeks` exceeded, or mandatory band member quitting/imploding.

### 2.2 Campaign: Six Levels (agreed 19 Dec 2026, revised 22 Dec 2026)
Levels unlock one after another: finishing a level unlocks the next. Campaign progress (which levels are unlocked and won) is stored separately from save slots. One band per level.

**Debug mode:** a URL parameter (e.g. `?debug=1`) unlocks every level on the level select screen, for testing. It never changes saved campaign progress.

Each level adds two or three new systems, each with an obvious reason to exist in that level:

1. **First Steps (built):** Form a band on a tight budget, license a song, record cheaply, sign a modest label deal and break into the Top 20. *Systems:* hiring, studio, label, local gigs, chart.
2. **Talent Show Winners:** A TV talent show act with loads of hype and almost no skill. Hype starts high and drains fast; the winner is a locked member who can't be fired. Studio tricks fake the talent; cash in before the hype collapses. *New:* the Press tab (interviews, small scandals), merch, locked members.
3. **Siblings:** A talented band built around two siblings who don't get on. Keep them together long enough to land a hit and a festival slot. The sibling who storms off may start the rival band. *New:* the decision inbox (§4.8), the sibling feud meter, the rival band, festivals.
4. **Christmas Number One:** Si Cawl, a TV mogul, has bought five of the most difficult people in music and called them a band. They have the talent, the money and the hype, and he wants the Christmas number one without any of them in the newspaper. Twenty weeks on a real calendar (week 1 is Monday 10 August, week 20 is Christmas week), and only week 20's chart counts. The favourite is this year's *Britain's Got Mediocre* winner, whose Christmas single comes out in a fixed week. Nobody can be sacked and nobody can leave; they sulk instead. *New:* calendar dates, seasonal venues, scandals that hurt, rehab. Licensing songs to TV and adverts is dropped.
5. **Final World Tour:** Ageing rockers chasing one last successful world tour. *New:* lessons, multi-week tours, crew, back-catalogue royalties. No albums.
6. **Rags to Riches:** *New:* adverts and applicants, outfits and Image, music videos and HmmTv.

No new audio is needed for these levels. Novelty and festive sounds wait until the planned sound remake.

New objective kinds the levels need: `CHART_NUMBER_ONE_BY_WEEK` (Christmas), `BAND_INTACT` (siblings), `FESTIVAL_SLOT`, `TOUR_PROFIT`.

---

## 3. Core Game Loop (Weekly Turn Cycle)

Time advances in **1-week turns**. Each week, the player allocates budget and actions across six hubs, then clicks **Advance Week** to resolve events, gigs, sales, chart movement, and weekly upkeep.

```
[Weekly Planning Phase]
  ├── 1. Band & Roster   (Hire, fire, train, manage mood/gifts/rest)
  ├── 2. Song & Studio   (License/write song, pick studio, mix stems, record)
  ├── 3. Label & Release (Pitch demo, negotiate deal, design cover, schedule release)
  ├── 4. Gigs & Tours    (Book venues, set ticket price, manage tour logistics)
  ├── 5. Press & Promo   (Book interviews, buy ads, send media gifts/bribes)
  └── 6. Shady Fixer     (Loans, fake hype, scandals, sabotage — high risk/reward)
          │
          ▼
[Week Resolution Phase]
  ├── Deduct weekly wages, loan interest & overhead
  ├── Execute scheduled studio sessions & gigs (compute technical + style-fit scores)
  ├── Resolve media coverage, ad decay & fixer blowback rolls
  ├── Update singles/albums sales & chart positions
  ├── Update member moods, relationships & random backstage events
  └── Check Scenario Win / Failure conditions
```

---

## 4. Detailed Subsystem Specifications

### 4.1 Band Members, Skills, Traits & Morale
- **Roles:** `vocals`, `guitar`, `bass`, `drums`, `keys` (bands require at least 3 roles; 4–5 roles unlock fuller arrangements and higher star ceiling).
- **Core Attributes (`0–100`):**
  - `skill`: Musical proficiency (governs recording cleanliness, live mistakes, and studio take quality).
  - `starQuality`: Charisma/stage presence (boosts crowd energy, press interest, and cover appeal).
  - `ego`: Increases wage demands, conflict chance with other high-ego members, and sensitivity to bad reviews.
  - `stamina`: Resistance to tour/gig fatigue.
- **Primary Genre (`style`):** `rock`, `metal`, `punk`, `pop`, `indie`. Mixing conflicting member genres creates friction in rehearsals and blurs band style identity unless managed.
- **Traits Registry (from Round 2/3 Spike):**
  - `reliable`: Halves gig pressure penalties and night-to-night variance.
  - `unpredictable`: High variance—can bomb easy gigs or pull off miraculous studio/live spikes.
  - `better_live`: $+12$ effective skill on stage.
  - `better_recording_artist`: $+12$ effective skill in the studio.
  - Additional gameplay traits: `party_animal` (boosts hype, high scandal/burnout risk), `perfectionist` (hates cheap studios, boosts song quality), `sellout` (loves pop/commercial deals, hates indie/punk), `purist` (hates commercial compromises).
- **Mood & Backstage Management (`0–100`):**
  - Mood shifts weekly based on wages paid, gig reviews, chart movement, tour fatigue, and interpersonal clashes.
  - **Actions:** *Send Gift* (personalised items—vintage pedals, spa day, arcade cabinet, luxury watch—with different effectiveness per personality; generic alcohol raises short-term mood at the cost of live reliability), *Book Training* ($+$skill, $-$mood if overworked), or *Rest Week* ($+$mood/stamina, no gigs/recording).
  - **Low Mood Consequences (`< 25`):** Missed rehearsals, onstage arguments, mid-gig walkouts, or quitting the band.

### 4.2 Songs, Studio Recording & Mixing
- **Song Acquisition:**
  - **License from Publisher:** Browse a catalog of pre-written tracks with fixed `style`, `hookPotential` (`1–100`), `complexity`, and upfront fee.
  - **Band Original:** Have the band write an original track (free, quality scales with member `skill` and `style` cohesion, takes 1–2 weeks).
- **Studios (Tiered):**
  - *Rehearsal Garage ($):* Low cost, high noise floor, max 2 takes, caps technical fidelity.
  - *Indie Basement ($$):* Balanced cost, clean capture, 3 takes, supports all 5 stems.
  - *Pro Analog/Digital Palace ($$$):* Expensive, high fidelity polish bonus, 5 takes, unlocks top production rating.
- **Interactive Mixer Mini-Panel:**
  - Player adjusts relative faders/emphasis (`Drums`, `Bass`, `Guitar`, `Keys`, `Vocals`) and production sheen before printing the master.
  - **Audio Integration:** Plays a **≤ 60-second** preview (`context: "studio"`) reflecting the chosen studio tier, member skills/traits, and mix balance.
  - **Output:** Produces a `RecordingRecord` (frozen lineup snapshot, `technicalScore`, `productionScore`, `styleTag`, and `hitPotential`) ready to pitch to labels or release as a single.

### 4.3 Record Labels, Cover Art & Releases
- **Label Deals:**
  - Pitch a recorded demo to 3–5 labels (e.g., *Rustbucket Indie*, *Voltage Rock*, *CandyPop Media*, *Global Megacorp*).
  - Labels evaluate **style match**, **band buzz**, and **demo quality**, offering deals with:
    - `advanceCash`: Paid upfront (recouped against royalties).
    - `royaltyRate`: Percentage of sales revenue paid to the band (`8%` major label up to `35%` indie).
    - `marketingSupport`: Weekly passive promo boost.
    - `creativeControl`: Majors may demand pop-friendly mixes or penalise non-commercial antics.
- **Cover Art Designer (Lightweight Mobile Builder):**
  - Select **Background**, **Band Pose/Visual**, **Filter/Effect**, and **Title Typography**.
  - Higher-tier art options cost more cash and add a `coverAppeal` modifier (`0–15%` sales boost; mismatching a pastel pop cover onto a death-metal single triggers press mockery).
- **Release Lifecycle (Singles & Albums):**
  - **Single Release:** 1 recorded track. Drives chart rank, radio play, and hype for 6–10 weeks before decaying.
  - **Album Release (Mid/Late Game):** Bundles 4–6 recorded tracks (including previously charted hit singles for bonus catalog lift). Higher production cost, bigger revenue tail.

### 4.4 Gigs, Venues & Crowd Style-Fit Scoring
*(Integrates the Round 2 Gig Pressure model and Round 3 Venue Style-Fit model.)*

- **Venue Tiers:**
  1. *Local Dive / Pub* (Cap: 80, Low demand `0.2`, forgiving crowd)
  2. *Specialist Genre Club* (Cap: 250, Demand `0.45`, strict genre expectations)
  3. *City Theatre / Academy* (Cap: 1,200, Demand `0.65`)
  4. *Arena* (Cap: 8,000, Demand `0.85`)
  5. *Major Genre Festival / Stadium* (Cap: 40,000, Demand `0.95`, massive payout & press reach)
- **Gig Resolution Formula:**
  1. **Technical Score (`0–10`):** Driven by member `skill`, traits (`reliable`, `better_live`), mood, and `gap = max(0, venueDemand - memberAbility)`. Large gaps cause missed notes, sloppy timing, and audio degradation in playback.
  2. **Style-Fit & Review Cap:** Compare band/song `style` against venue `crowdMix` using the 4-axis style distance (`mismatch` in `0.0–1.0`):
     - `reviewCap = 10 - 7.7 * (mismatch ^ 2)`
     - *Reference Anchor:* A flawless pop band (`technicalScore ~ 9.9`) playing a Metal Festival (`mismatch ~ 0.51`) is capped at **8.0 / 10** (`style_clash` flag), whereas playing a specialist Metal Club (`mismatch ~ 1.0`) caps around **2.3–3.5 / 10**.
  3. **Crowd & Final Review (`0–10`):**
     - `crowdScore`: Combines technical performance dampened by `mismatch`, plus `starQuality` and local `hype`.
     - `finalReviewOutOf10 = min(reviewCap, 0.6 * technicalScore + 0.4 * crowdScore)`
  4. **Gig Report UI:** Displays headline quote, score breakdown (`Playing`, `Crowd Fit`, `Overall`), standout member, weak-link member, ticket/merch net profit, and hype delta.

### 4.5 Press, Promotion & Shady Fixer (Dirty Tricks)
- **Media Outlets:**
  - *Underground Zines / Blogs* (cheap, boost indie/punk/metal credibility)
  - *Commercial Radio* (drives mainstream single sales and chart climb)
  - *Tabloids / Gossip Press* (boosts notoriety and star buzz regardless of music quality)
  - *Music TV / Streaming Playlists* (high-reach multiplier for top-tier releases)
- **PR Actions:**
  - *Buy Ad Campaign:* Direct cash-for-awareness boost over 2–4 weeks.
  - *Schedule Interview:* Free, outcome depends on frontperson `starQuality` and `mood` (an angry `unpredictable` singer can tank a live interview or accidentally go viral).
  - *Send Media Gift / Bribe:* Send tailored perks (backstage passes, rare vinyl, dinner, cash envelope) to improve an outlet's `relationship` score before a review drops.
- **The Fixer ("Uncle Vinnie" / Shady Promoter):**
  - Unlocked mid-campaign for high-risk shortcuts:
    - *Predatory Loan:* Instant cash with steep weekly interest and repo threats.
    - *Payola / Chart Rigging:* Buys bulk copies to force a chart jump; high risk of regulator fine and credibility crash if exposed.
    - *Staged Scandal / Paparazzi Leak:* Spikes tabloid hype and single sales while hurting band mood.
    - *Rival Sabotage:* Delays a rival band's release or cuts power at their showcase; risks arrest/lawsuit penalties.

### 4.6 Charts & Economy
- **Weekly Singles Chart (Top 40):**
  - Simulated competitor bands + player releases ranked weekly by `weeklyUnitsSold`, which is driven by:
    `baseAppeal * labelMarketing * (pressHype + radioAirplay + gigMomentum) * decayCurve`.
- **Cashflow Discipline:**
  - Income: Gig ticket/merch splits, label advances, single/album royalties, scenario milestone bonuses.
  - Expenses: Weekly band salaries, studio bookings, song licenses, cover art, ad spend, media gifts, tour transport.

### 4.7 Levels 2–6 Systems (summary; tickets hold the detail)
- **Merch (level 2):** One decision per release or tour: pick a range and an order size. Leftover stock is the risk. Sales show up as the existing merch line on gig reports.
- **Sibling feud meter (level 3):** One number for how the two siblings feel about each other, moved by events, gigs and choices. Not a full relationship web.
- **Rival band (level 3 on):** A named rival act in the chart that reacts to the player (stunts, taunts, release clashes), delivered through the decision inbox.
- **Festivals (level 3):** A one-week gig at a special venue, with an application deadline and a billing slot.
- **Calendar (level 4):** A level can carry `calendar: { startDay, startMonth }`, the Monday week 1 starts on. Dates come from plain arithmetic, never the device clock, and no year is ever shown. The status bar shows the date, and Christmas week is the week that holds 25 December.
- **Seasonal venues (level 4):** A venue can have `fromWeek` and `toWeek`. Before its season it's listed with when it opens; once it's over it's hidden. It can't be booked outside its season.
- **The favourite's Christmas single (level 4):** A level's rival can carry `christmasSingle: { week, popularity, quality }`: a single that always comes out that week, as strong as the level says.
- **Scandals that hurt, tasks and rehab (level 4):** Harsher press scandals, tasks to keep a member busy, and a clinic. These arrive in later tickets.
- **Lessons, tours and crew (level 5):** Lessons, multi-week tours, crew and back-catalogue royalties. No albums. See Tours and Crew below.
- **Adverts, outfits and music videos (level 6):** Adverts and applicants, outfits and Image, music videos and HmmTv.
- **Tours (level 5):** Commitments that run across several weeks: travel costs, tiredness building up through `stamina`, no studio time while away, shown on a calendar.
- **Crew (level 5):** Two or three hires, each with an effect you can feel on tour (e.g. sound engineer: fewer technical disasters at big venues; tour manager: less tiredness; security: calms scandals).

### 4.8 Decision Inbox
Random events, scandal responses, rival stunts, licensing offers and festival invites all use one card: what happened, two or three choices, a deadline, and a default if the player ignores it. This generalises the label promo card from g14. Choices and their outcomes are seeded like all game randomness, and all text lives in content files.

---

## 5. Core Data Models (TypeScript Target)

```ts
export type GenreStyle = "rock" | "metal" | "punk" | "pop" | "indie";
export type BandRole = "vocals" | "guitar" | "bass" | "drums" | "keys";

export interface BandMember {
  id: string;
  name: string;
  role: BandRole;
  primaryStyle: GenreStyle;
  skill: number;        // 0-100
  starQuality: number;  // 0-100
  ego: number;          // 0-100
  stamina: number;      // 0-100
  mood: number;         // 0-100
  weeklyWage: number;
  traits: string[];     // e.g. ["reliable", "better_live"]
  favoriteGift: string;
}

export interface SongRecord {
  id: string;
  title: string;
  seed: number;
  style: GenreStyle;
  hookPotential: number; // 0-100
  durationSec: number;   // <= 60
  audioRef: string;      // Reference to curated loop/stem pack or track ID
}

export interface RecordingRecord {
  id: string;
  songId: string;
  bandId: string;
  studioTier: "garage" | "indie" | "pro";
  lineupSnapshot: Array<Pick<BandMember, "id" | "role" | "skill" | "traits" | "primaryStyle">>;
  mixLevels: Record<BandRole, number>;
  technicalScore: number;  // 0-10
  productionScore: number; // 0-10
  style: GenreStyle;
  audioHash: string;
}

export interface Release {
  id: string;
  recordingIds: string[];
  type: "single" | "album";
  title: string;
  labelId: string;
  coverAppeal: number;     // 0-100
  releaseWeek: number;
  totalSales: number;
  weeklySales: number;
  peakChartPos: number | null;
  currentChartPos: number | null;
  hype: number;            // 0-100
}

export interface Venue {
  id: string;
  name: string;
  tier: "pub" | "club" | "theatre" | "arena" | "festival";
  capacity: number;
  demand: number;          // 0.0 - 1.0
  baseFee: number;
  ticketSplit: number;     // 0.0 - 1.0
  crowdStyleWeights: Partial<Record<GenreStyle, number>>;
  openness: number;        // 0.0 (purist club) - 1.0 (forgiving pub/festival)
}

export interface GigReviewResult {
  technicalScore: number;      // 0-10
  styleFitScore: number;       // 0-10
  crowdScore: number;          // 0-10
  reviewCap: number;           // 0-10
  finalReviewOutOf10: number;  // 0-10
  attendance: number;
  netProfit: number;
  hypeDelta: number;
  flags: string[];             // e.g. ["tight", "style_clash", "capped"]
  standoutMemberId: string;
  weakLinkMemberId: string;
}
```

---

## 6. Mobile-First UI & UX Architecture

Designed for **one-handed portrait mobile use** (`375px–430px` viewport) with instant PWA offline caching:

1. **Persistent Top Status Bar:**
   - Current Week (`Wk 4 / 24`), Cash (`$12,450`), Band Hype (`42`), Top Chart Pos (`#18`), and quick Scenario Objective drawer trigger.
2. **Bottom Tab Navigation (5 tabs; never more, at 375 px):** New features fit inside these tabs as sections, hidden until their level unlocks them.
   - **Band:** Lineup cards, mood meters, traits badges, hire market, gifts/training/rest actions; crew (level 5).
   - **Studio:** Song catalog, studio selector, 5-stem fader mixer, **Play ≤60s Preview** button, Record Master action.
   - **Release:** Label pitch cards, Cover Art mini-builder, active Singles/Albums chart tracker; licensing offers (level 4).
   - **Live** (was Gigs): Venue list showing **Style Match badge** (`Great Fit`, `Risky`, `Style Clash`) and expected payout before booking; merch (level 2), festivals (level 3), tours (level 5).
   - **Press** (was PR & Fixer): Interviews, ads and bribes, scandals, the rival band, and the Fixer.
   - The decision inbox shows as a badge and card stack reachable from every tab.
3. **End-of-Week Summary Modal:**
   - Crisp newspaper/zine-style card stack showing gig reviews, chart arrows (`▲ +6`), sales revenue, backstage gossip events, and objective progress.

---

## 7. Phased Implementation Plan for Claude Code

### Phase 1 — Playable Vertical Slice (Priority #1)
- Build core state store (`localStorage` / IndexedDB persistence) and weekly turn resolver.
- Implement Scenario 1 (*First Steps*) and Scenario 3 (*Flash in the Pan*).
- Implement Band hiring/mood, Song licensing + Studio recording, Label signing + Single release, Gig booking with Round 2/3 `technicalScore` + `styleFitScore` review engine, and Top 40 chart simulation.
- Wire a clean `AudioPreviewService` interface supporting real royalty-free loop/track playback with skill/pressure Web Audio filtering (no blocking audio R&D).

### Phase 2 — Campaign Foundations
- Scenarios drive unlocks, venues, tuning overrides and text (§2.1); split `en.json` into shared and per-level files.
- Campaign layer: level select, one-after-another unlocking, progress stored apart from saves, debug URL parameter; bump the save schema with a migration.
- Navigation regroup (§6), the "something new" unlock card, and the decision inbox (§4.8).
- Design pass (Claude Design) for the regrouped tabs, decision card, level select, unlock card and tour planner.

### Phase 3 — Levels 2 to 6, one at a time
- Build each level as its own slice: its new systems, its content, then a balance-bot run and playtest before the next level starts.
- Order: Talent Show Winners → Siblings → Christmas Number One → Final World Tour → Rags to Riches (§2.2).
- Cover Art customiser fits where a level needs it. There are no albums in level 5.
- Polish PWA manifest, service worker offline asset caching, and mobile haptics/audio unlock handling.