# Ticket: Game app scaffold (Preact + Vite PWA shell, zine theme)

## Summary
- **Status:** Ready
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** nothing. Every other g-ticket builds on this one.

## Target Files
- `game/` (new): `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/app/App.tsx`, `src/app/StatusBar.tsx`, `src/app/TabBar.tsx`, `src/app/theme.css`, `src/screens/{Band,Studio,Release,Gigs}.tsx` (placeholders)
- `game/tsconfig.json` path alias `@music/*` → `../code/src/*`, so the game imports the music system directly.
- `CLAUDE.md`: commands section only, if anything changes.
- **Do not touch:** anything in `code/` (the music system), `tickets/`, and the spec files.

## Scope
**Goal:** an installable, mobile-first shell that later tickets fill in.

- **Stack:**
  - Preact + Vite + TypeScript (strict)
  - Vitest for unit tests
  - Playwright (Chrome) for UI tests
  - no CSS framework: plain CSS with custom properties
- **Layout** (`SPEC-gameplay.md` §6):
  - top status bar with week, cash, hype, top chart position and an objective drawer button
  - bottom tab bar with Band, Studio, Release and Gigs. The PR & Fixer tab exists in code but is hidden by a `unlockedSystems` flag.
  - portrait from 375 to 430 px, with tap targets of at least 44 px
- **Zine and gig-poster look:**
  - photocopy-paper background with grain from an inline SVG noise filter
  - black ink, one hot accent colour, gaffer-tape label chips, stamp-style headings
  - one display face (a Google condensed grotesk) plus one body face
  - tokens live in `theme.css`, with no colours hard-coded in components
  - respects `prefers-reduced-motion`
- **PWA:** a manifest and icons only. Offline caching is g12.
- **Scripts:** `npm run dev`, `npm run build`, `npm test`, `npm run test:ui`.

**Done when:**
- `npm run build` succeeds with no TypeScript errors.
- A Vitest smoke test renders `<App/>`.
- A Playwright test at 390×844 shows the 4 tabs, switches between them, has no console errors and no horizontal scroll.
- A screenshot is saved to `game/test/screens/shell.png`.

**Decisions needed from Joe:**
- Approve the look from the screenshot before g05–g10 build screens on it.

## Execution Rules
- Read only the Target Files first, plus `SPEC-gameplay.md` §6.
- Run installs, builds and Playwright in a subagent. Report pass/fail and the screenshot path only.
- Don't import from `code/` beyond checking the path alias resolves.
