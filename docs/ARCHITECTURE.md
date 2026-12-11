# Architecture

## Stack

Electron (main process = all network/storage) + React 19 renderer (Vite) + TypeScript.
Main/preload bundled with esbuild to CJS; renderer bundled by Vite. No state library, no CSS framework — design tokens in `src/renderer/theme.css`.

Why Electron over Tauri: target laptop has no Rust toolchain and limited disk/RAM (see STATUS.md). The provider layer is plain TypeScript behind IPC, so a future Tauri port only replaces `src/main/` + `src/preload/`.

## Folder map

```
src/main/main.ts          window + IPC wiring
src/main/settings.ts      API key (safeStorage) get/set/clear + masked info
src/main/store.ts         snapshots/saved assets JSON store (userData/stockpulse-data.json)
src/main/providers/
  router.ts               free-first fallback chain (the ONLY entry the IPC handlers call)
  freeAdobe.ts            SSR search (hidden BrowserWindow) + GraphQL enrichment
  apify.ts                Apify actor runs (user token) + dataset fetch + mapping
src/preload/preload.ts    contextBridge: window.stockPulseAPI
src/shared/types.ts       Asset, inputs, DataResult, ProgressEvent, StockPulseAPI contract
src/shared/logic.ts       pure logic: pace, growth, sorts, CSV, age/NEW, Apify mapping
src/renderer/App.tsx      shell, sidebar, page state, Track deep-link seed
src/renderer/features/    one file per page
src/renderer/components/  AssetCard.tsx
src/renderer/theme.css    tokens + all component classes
scripts/dev.mjs           vite + build:main + electron with ELECTRON_DEV_URL
scripts/probe-free.mjs    live free GraphQL check
tests/logic.test.mjs      node:test against src/shared/logic.ts (type stripping)
```

## Data flow

Renderer (no network) ──IPC──▶ main router ──▶ provider ──▶ normalized `Asset[]` ──▶ renderer

Progress: providers call `ProgressFn` → main sends `data:progress` IPC → preload `onProgress` → page checklist UI.

## IPC contract

Defined once in `src/shared/types.ts` (`StockPulseAPI`). Channels:
`data:trackContributor`, `data:keywordResearch`, `settings:get|setApiKey|clearApiKey`,
`store:listSnapshots|saveSnapshot|deleteSnapshot|listSavedAssets|saveAsset|deleteSavedAsset`,
`shell:openExternal`, event `data:progress` (main → renderer).

## Adding a page/feature

Follow AGENTS.md checklist: types → logic+test → provider/IPC → feature UI → docs/STATUS → build+test → commit+push.
