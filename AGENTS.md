# AGENTS.md — StockPulseAI

> Mandatory reading for any AI coding agent working on this repo. Keep this file and `STATUS.md` updated in every commit.

## What is this app?

**StockPulseAI** is a Windows desktop app (Electron + React + TypeScript) for Adobe Stock contributors:

1. **Contributor Asset Tracker** — enter any contributor ID/profile link, see all files with **exact download counts**, portfolio growth, top keywords, copy title/tags, CSV export.
2. **Keyword Research** — scan a keyword, see best sellers sorted by download pace, jump to any creator's tracker with one click.

Repo: https://github.com/sarkerCode/stockPulseAI.git · Local path: `E:\Web_Development\Tools\AdobeStock-Tracker`

## READ FIRST (every session)

1. `STATUS.md` — current state, what works, what's next, known issues. **Update it before every commit.**
2. `docs/ARCHITECTURE.md` — folder map, IPC contract, how data flows.
3. `docs/DATA_PROVIDERS.md` — free-first provider design (READ before touching providers).
4. `docs/FEATURES.md` — exact UI/sort specs for both features. Do not invent different sorts.

## Commands

```bash
npm install
npm run dev          # Vite (:5173) + Electron window
npm run build        # typecheck + esbuild main/preload + vite build
npm run start        # run built app (electron .)
npm test             # node:test pure-logic tests (tests/logic.test.mjs)
npm run probe:free   # verify free Adobe GraphQL path live (expects asset 2236186922 downloads=5)
npx electron scripts/probe-ssr.cjs  # verify free SSR search order in Electron Chromium (contributor 213628749)
npm run dist         # build + electron-builder --win --dir (dir build, not yet a signed installer)
```

## Architecture in one screen

```
src/main/            Electron main process (Node). ALL network calls live here.
  main.ts            Window + IPC registration only.
  settings.ts        API keys storage — Apify / Google Trends alpha / SerpApi are SEPARATE keys (safeStorage encrypted, masked tail only). A SerpApi key does not work in the Apify field and vice versa.
  store.ts           Snapshots + saved assets JSON in Electron userData.
  providers/
    router.ts        Free-first fallback chain. NEVER call providers from renderer.
    freeAdobe.ts     FREE provider: SSR search pages (hidden BrowserWindow) + GraphQL enrichment.
    apify.ts         API-key fallback provider (ClearPath Adobe actor + BatuWeb Trends actor, user's own token).
    trendsFree.ts / trendsOfficial.ts / trendsSerpApi.ts   Google Trends providers (direct widget flow / official alpha / SerpApi).
  niche.ts           Niche Research orchestration: provider chain + cache + Adobe competition enrichment.
src/preload/         contextBridge -> window.stockPulseAPI (typed, see src/shared/types.ts).
src/renderer/        React UI only. No Node, no direct fetch to Adobe/Apify.
  App.tsx            Sidebar shell + page switching + Track deep-link state.
  features/          ContributorTracker.tsx, KeywordResearch.tsx, AuditPage.tsx, NicheResearchPage.tsx, SavedPage.tsx, SettingsPage.tsx
  components/        AssetCard.tsx (shared by both features)
  theme.css          Design tokens — unique StockPulseAI palette. Do NOT copy ProContributor/Gtrik colors.
src/shared/          types.ts + logic.ts + audit.ts (profile-audit rules) + trends.ts (niche scoring/parsers) — pure, erasable-types only, imported by main AND renderer.
                     logic.ts is unit-tested with node --test (Node type stripping). No enums/namespaces there.
scripts/             dev.mjs (dev runner), probe-free.mjs (live GraphQL check), probe-ssr.cjs (Electron SSR check)
tests/               logic.test.mjs
docs/                ARCHITECTURE.md, DATA_PROVIDERS.md, FEATURES.md
```

## Hard rules

1. **Free first, API key fallback.** Every scan goes through `providers/router.ts`. Free Adobe provider is tried first; only on failure (and only if a key is saved) fall back to Apify. Never fake download numbers: if a count is unknown use `null` → UI shows `—`.
2. **Exact sorts are spec** (see `docs/FEATURES.md`):
   - Contributor Tracker sort: `Most Downloaded` / `Newest First` / `Relevance`.
   - Keyword Research sort: `Relevance` / `Most downloads` / `🔥 Recent downloads` (downloads-per-day pace, default) / `Newest first`.
3. **Renderer never calls the network.** All Adobe/Apify calls in `src/main/providers/*` behind IPC (`src/shared/types.ts` is the contract — update it first when adding a call).
4. **No new heavy dependencies** without updating STATUS.md. Target laptop is old (i5-3210M, 8 GB RAM): keep deps minimal, lazy-load thumbnails, paginate at 50/page, no native modules.
5. **API keys never leave main process**, never log, UI only shows masked tail (`••••1234`).
6. **Update `STATUS.md` + this file/docs in the same commit** as the change they describe.
7. **Commit small, push per step.** Conventional commits (`feat:`, `fix:`, `docs:`, `chore:`). One feature = one or two commits. Verify `npm run build` + `npm test` before committing.

## How to add a feature (checklist)

1. Add/extend types in `src/shared/types.ts`.
2. Put pure logic in `src/shared/logic.ts` + add a test in `tests/logic.test.mjs`.
3. Add provider/IPC method in `src/main/providers/*` + wire in `main.ts` + preload.
4. Build UI in `src/renderer/features/<Feature>.tsx`, reuse `components/AssetCard.tsx`.
5. Update `docs/FEATURES.md` (spec) and `STATUS.md`.
6. `npm run build && npm test`, commit, push.

## Adding a third data provider

Implement the same `DataResult` return shape, register it in `router.ts` chain (free → … → apify last), document it in `docs/DATA_PROVIDERS.md`. The UI must not change.

## Known fragile points

- Adobe SSR pages are behind DataDome: plain Node `fetch` to stock.adobe.com search pages gets 403. The free provider therefore loads search pages in a hidden Electron `BrowserWindow` (real Chromium passes the check) and reads `#image-detail-json`.
- Adobe GraphQL gateway (`https://stock.adobe.com/graphql`) accepts the public web key `AdobeStockClient2` and returns exact `metrics { downloads views }`, `creationDate`, `keywords`, `category`, `contributor`. Verified live (asset 2236186922 → downloads 5). If Adobe rotates this, `npm run probe:free` fails and router falls back to API key. See `docs/DATA_PROVIDERS.md`.
- Electron GUI cannot be screenshot-tested headless on the dev laptop; verify with `npm run build`, `npm test`, `npm run probe:free`, and manual `npm run dev` by the owner.
