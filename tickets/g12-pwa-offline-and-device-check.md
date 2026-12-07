# Ticket: Offline PWA (service worker, audio bank caching) and the real-phone check

## Summary
- **Status:** Ready once g01 and m6 are done. Run it before the first playtest on a phone.
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code, and Joe for the phone runs
- **Depends on:** g01, m6. Closes round 3's still-open T4 device gate.

## Target Files
- `game/public/sw.js` or `vite-plugin-pwa` config in `game/vite.config.ts`
- `game/src/app/install.ts` (new): the install prompt and the update toast.
- `device-test/` (read-only reference for the audio-unlock and interruption handling)
- `game/test/ui/offline.spec.ts`
- **Do not touch:** the music banks' contents. They are cached as they are.

## Scope
**Goal:** the game installs on a phone, works offline after the first load, and audio behaves well.

- **Precache:** the app shell.
- **Runtime cache:** audio banks, cache-first by their hash-named URLs. Cache only the banks a run needs, plus the current scenario's.
- **Updates:** when a new version is waiting, show a "New version: reload" toast. Never force a reload mid-week.
- **Audio session:** unlock on the first tap, pause when hidden, recover after a phone call or a lock. Follow `device-test/`.
- **Joe's phone check** (iPhone Safari, and installed to the Home Screen):
  - install
  - play the studio preview
  - lock the phone and unlock it
  - go to airplane mode and continue the run
  - note memory warnings or reloads

**Done when:**
- The Playwright offline test passes: load, go offline, reload, play a week, play a cached preview.
- Joe's phone results are pasted into `game/reports/device-check.md`.

**Decisions needed from Joe:**
- The phone run itself.

## Execution Rules
- Read only the Target Files first, plus the `device-test/` README.
- Run Playwright in a subagent and report pass/fail.
