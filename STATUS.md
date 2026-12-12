# STATUS.md — StockPulseAI

> Living status file. Update this in **every** commit. Any agent: read this first.

Last updated: 2026-12-11 (build session 1)
Branch: `main` · Repo: https://github.com/sarkerCode/stockPulseAI.git

## What this app is

StockPulseAI — Windows desktop app (Electron + React + TS):
1. **Contributor Asset Tracker** — any contributor ID → files with exact download counts, portfolio growth, top keywords, copy title/tags, CSV export.
2. **Keyword Research** — keyword scan sorted by download pace, Track button deep-links into the contributor tracker.

Owner laptop constraints: i5-3210M (2c/4t), 8 GB RAM, Intel HD 4000, Windows 10, C: nearly full (work on E:). Hence Electron (no Rust/Tauri yet), minimal deps, no native modules.

## Verified facts (evidence, not guesses)

- Adobe public web JSON has **no** download count, keywords, or upload date per asset.
- Adobe search sort `order=nb_downloads` works server-side (ranking only, no numbers).
- **Free exact counts WORK via Adobe GraphQL**: `POST https://stock.adobe.com/graphql`, header `x-api-key: AdobeStockClient2`, query `getAssetDetails(_ids:[...]) { metadata { creationDate metrics { downloads views } keywords category { name } contributor { id name } } }`.
  - Verified live: asset `2236186922` → `downloads: 5, views: 0`, keywords/category/creationDate all match the Apify CSV sample for contributor `213628749` exactly.
  - `npm run probe:free` re-verifies this from plain Node.
- Apify fallback actor: `clearpath/adobe-stock-scraper` ("Adobe Stock Scraper & Analyzer: Downloads, Views, Keywords"), pay-per-event ≈ $0.99/1000 assets on Free plan + start fee. Output fields mapped in `src/shared/logic.ts: mapApifyItem`.
- Sample contributor for testing: `213628749` (Mstpiara, 226 assets). Top asset `2236186922` = 5 downloads; next 9 assets = 1 download each (per CSV).
- Free GraphQL also returns `isGentech` (AI mark: known AI asset 2259178550 → `true`, non-AI → `null`), `hasReleases`, `isEditorial`. Fields `isGenerativeAi`/`isFireflyGenerated`/release-detail fields do NOT exist on AssetMetadata (validation-probed). Apify actor has exact AI flags.
- File-format detection verified live: asset 2185916618 (Adobe detail FILE TYPE "JPEG and PNG", green "Transparent PNG available") → GraphQL `fileExtension: "png"`, `mimeType: "image/png"` while SSR format is `jpeg`. Plain photos → `fileExtension: "jpg"`. Photo-only search results are 100% JPEG (Adobe Photo = JPEG; PNG assets live under Illustration/Vector subtypes) — hence FORMAT filter (All/JPEG/PNG/Vector) + card badge instead of splitting Photo into JPEG/PNG sections.
- Adobe official rules checked 2026-12-11 (helpx.adobe.com): title ideally <70 chars, keywords ≤49 with first-10 most important, no brand/artist/famous-person names in titles/keywords/prompts, GenAI "Created using generative AI tools" checkbox required for ALL AI content, GenAI cannot be Illustrative Editorial, type must match visual characteristics, no multiple same-prompt iterations (spam).

## Verification evidence (2026-12-11, this laptop)

- `npm run build` — PASS (tsc + esbuild main/preload + vite renderer)
- `npm test` — PASS 6/6 (pace, NEW30, growth, recent-sort, CSV, Apify mapping)
- `npm run probe:free` — PASS from plain Node: asset 2236186922 downloads=5, views=0, 34 keywords, creationDate matches CSV exactly
- `npx electron scripts/probe-ssr.cjs` — PASS in Electron Chromium: contributor 213628749 `nb_downloads` order 2236186922 → 2253352600 → 2253351908 → 2253351243 → 2239959866 (matches CSV/Apify order)
- Multi-page SSR probe (pages 1–3, reused window): PASS 100 / 100 / 26 assets — this is the 200/All path
- `npm run dist` — PASS: `release/win-unpacked/StockPulseAI.exe` (193 MB, unsigned, default Electron icon)
- NSIS installer — PASS: `release/StockPulseAI Setup 0.1.0.exe` (88 MB, one-click per-user, unsigned → SmartScreen "More info → Run anyway" on other PCs). Desktop shortcut created on dev laptop pointing at win-unpacked exe. Rebuilt 2026-12-12 with latest code (saved-key marks + tracker responsive filter).
- Packaged exe launched OK on this laptop (window opens, ~258 MB total working set across Electron processes)
- Dark/Light theme toggle added (header right-side button, persisted in localStorage `stockpulseai-theme`, light tokens in theme.css `[data-theme="light"]`); rebuild + dist + relaunch verified 2026-12-11
- Sidebar brand block: `Created by sarkerCode` line below `Adobe Stock intelligence` (verified in rebuilt exe)
- Contributor Tracker FILES limit options now include 20 and 30 (20 / 30 / 50 / 100 / 200 / All, default 50); rebuilt exe relaunched OK
- Audit: `npm run build` PASS, `npm test` PASS 20/20 (14 audit rule tests with official-Adobe-rule fixtures), dist rebuild + relaunch OK
- NOT yet verified: clicking through the actual StockPulseAI GUI flows (owner manual test) — incl. audit scan of profile 213645786 vs Gtrik screenshot summary (81 files; numbers may drift over time), keyword Video sub-scan endpoint, Apify fallback with a real token

## Current state

- [x] Scaffold: Electron + React + Vite + TS, esbuild main/preload, dev runner
- [x] Docs system: AGENTS.md, README.md, docs/*.md, this STATUS.md
- [x] Unique dark theme (charcoal-teal + mint/amber), app shell sidebar
- [x] Shared types + pure logic (pace, growth, CSV, sorts, Apify mapping) + unit tests
- [x] Settings: API key stored encrypted (safeStorage), masked tail in UI
- [x] Store: snapshots + saved assets (JSON in userData)
- [x] Free provider: SSR search via hidden BrowserWindow + GraphQL enrichment (downloads/views/keywords/date/category)
- [x] API provider: Apify run + dataset polling, used only as fallback
- [x] Router: free-first → API-key fallback, source labelled in UI
- [x] Contributor Tracker UI (ProContributor-style sorts) + growth stats + top keywords + CSV export
- [x] Keyword Research UI (Gtrik-style sorts, per-type scan progress, NEW badge, Track deep-link, Save all)
- [x] Saved page (snapshots + saved assets)
- [x] Profile Audit backend: rule engine (`shared/audit.ts`, 14 tests), profiles + portfolio cache store, scan IPC with cache / fresh / new-files-only semantics
- [x] Profile Audit UI: profiles panel (add/delete, all-AI flag), scan one/all, report header + grade badge + stat cards, top keywords, filters (All/Problems/No AI mark/Downloaded), grouped guideline findings, audit file cards, files+issues CSVs, save report snapshot. Both themes supported, header toggle unchanged.
- [x] Niche Research: Niche/Country/Month tabs, Best-50 opportunity scoring, competition detail, sparkline, CSV + save list, "Research this" deep-link to Keyword Research. Provider chain (owner-decided): **official Google alpha (user key, ready) → Apify (expired credit falls through) → SerpApi (separate key field, 250 free searches/month) → free direct widget flow → cache.** Direct flow currently 429-limited on this IP (verified), so keyed paths are the reliable ones until Google cools down or alpha access lands.
- [x] Niche speed fix (2026-12-12): Apify candidate batches now run as ONE multi-line run, provider failures memoized per scan, sticky preferred provider, direct fetches timed out at 25s, cooperative Cancel button. Adobe enrichment **removed from Niche Research** (owner decision) — it serially scanned 20 keywords × 4 types and caused the 30-minute hangs. Shared multi-country picker across modes (all-15 buyer-mean / single-country / worldwide) and a **Search volume column** next to keyword (RSS traffic bucket where available, otherwise labelled rough estimate — Trends has no absolute volume).

## Not done / next steps

- [ ] Manual GUI test by owner (app exe already launches): track contributor `213628749`, keyword scan all-types incl. Video endpoint
- [ ] NSIS installer + app icon + code signing decision (dir build already works; unsigned SmartScreen warning expected)
- [ ] Possible: Tauri migration later (provider layer is portable; renderer unchanged)
- [ ] Possible: scheduled re-scan / download-gained tracking (needs local history table; Apify actor has trackChanges)

## Known issues / risks

- Free GraphQL web key (`AdobeStockClient2`) is Adobe-controlled and can rotate; `probe:free` detects it; router then needs an API key.
- Free keyword "Recent downloads" sorts a fetched pool (≤200/type) by pace — not a full-catalogue pace ranking. Documented in UI warning + FEATURES.md.
- Free AI filter uses GraphQL `isGentech` (approximate); Apify provider has exact `isGenerativeAi`/`isFireflyGenerated`.
- Adobe SSR via hidden window adds a few seconds/page; progress events show per-page/per-type status.
- FIXED 2026-12-11: intermittent "Adobe page failed to load" on 200/All scans. Cause: loader rejected on the first `did-fail-load` (ERR_ABORTED during DataDome redirect, empty description). Fix in `freeAdobe.ts` (`SsrSession`): one reused hidden window per scan, aborted navigations ignored, poll for `#image-detail-json` up to 30s, one retry, navigation-race errors caught. Verified by multi-page probe above.

## Commit log

1. `feat: StockPulseAI v1 — free Adobe contributor tracker + keyword research` (scaffold, theme/UI, providers, docs, tests — all verified above)
2. `test: electron SSR probe for free search order` (scripts/probe-ssr.cjs + STATUS update)
3. `docs: record dist build and launch verification in STATUS`
4. `feat(theme): dark/light header toggle + created-by credit`
5. `feat(contributor): add 20/30 files limit options`
6. `fix(free): robust SSR page loading for multi-page (200/All) scans`
7. `feat(audit): rule engine, profiles cache and scan IPC`
8. `feat(audit): profile audit page UI (profiles, report, CSVs)`
9. `feat(niche): trends providers (official-ready, free direct, apify) + scoring`
10. `feat(niche): niche research page UI + SerpApi provider and key field`
11. `fix(niche): provider order official -> apify -> serpapi -> free direct`
12. `fix(niche): fast scans (single apify run, no adobe enrichment, cancel), shared countries, volume column, serpapi 250`
13. `docs: record NSIS installer build`
14. `docs: user installation guide in README (installer, portable, keys, troubleshooting)`
15. `feat(format): file-format detection (PNG/JPEG/vector) + FORMAT filter and badges`
16. `feat(ui): PNG auto-switches type to Illustration + compact one-line filter bars`
17. `fix(ui): responsive filter bars — shrinkable fields, wrap below 1280px, no horizontal overflow`
18. `feat(settings): clear saved-key marks (green pill + saved note, blank when not saved)`
19. `fix(ui): contributor tracker filter responsive like keyword research (grouped actions, fixed files field)`
20. `feat(ui): sidebar toggle menu — header hamburger, icon rail on narrow screens, persisted state`

## How to run

```bash
npm install
npm run dev        # desktop window for manual test
npm test           # logic unit tests
npm run probe:free # live free-provider check (expects downloads=5)
npm run build      # production build check
```
