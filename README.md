# StockPulseAI

Adobe Stock **Contributor Asset Tracker** + **Keyword Research** desktop app for Windows.

See what actually sells: enter any contributor ID and get their files ranked by real download counts, portfolio growth, top keywords and winning titles. Then research any keyword and jump straight into any top creator's tracker.

## Download & Install (Windows users — no coding needed)

**Requirements:** Windows 10 or 11 (64-bit) and an internet connection. No Node.js or coding setup is needed for the installer.

### Option A — Installer (recommended)

1. Go to the **[Releases page](https://github.com/sarkerCode/stockPulseAI/releases)** and download `StockPulseAI Setup 0.1.0.exe` (~88 MB).
2. Double-click the downloaded file and finish the setup wizard (Next → Install → Finish).
3. If Windows SmartScreen says *"Windows protected your PC"*, click **More info → Run anyway**. This is expected because the app is unsigned — it is not a virus warning.
4. Open **StockPulseAI** from the Desktop or Start menu shortcut.

### Option B — Portable folder (no install)

If you received the app as a `win-unpacked` folder (or a zip of it):

1. Extract/keep the **whole folder together** — do not copy only the `.exe` file on its own, it needs the files next to it.
2. Double-click `StockPulseAI.exe` inside the folder.

### First setup

1. Open **Settings** (left sidebar). API keys are optional — the app works in free mode without any key.
2. Optional keys (each stored encrypted on this computer only, never uploaded anywhere else):
   - **Apify token** — fallback data provider on your own Apify credit ([apify.com](https://apify.com), free $5/month credit).
   - **SerpApi key** — free tier **250 searches/month**, no card needed ([serpapi.com](https://serpapi.com)). Use this if Google Trends rate-limits your connection.
   - **Google Trends API (Alpha) key** — free, apply at [developers.google.com/search/apis/trends](https://developers.google.com/search/apis/trends); if approved, also paste the base URL from the invite docs.
3. Provider order in Niche Research: **Official Google API (if key set) → Apify → SerpApi → Free direct → cache**.
4. Saved profiles, cached portfolios and snapshots are stored per computer (in the app's local data folder) — they do not sync between PCs.

### Uninstall

Windows **Settings → Apps → StockPulseAI → Uninstall** (or the uninstall shortcut in the Start menu).

### Troubleshooting

- **SmartScreen warning:** see step 3 above (More info → Run anyway).
- **Scan stuck or fails:** check your internet connection and press the button again — Adobe/Google sometimes rate-limit; results are cached, so a second try is usually instant. In Profile Audit, enable **Scan fresh** to ignore cache.
- **Google Trends says rate-limited:** wait a while, or add a SerpApi/Apify key in Settings — Niche Research automatically falls back, and the Adobe block still works.
- **Blank window:** close and reopen the app; if it persists, reinstall with the installer above.

## Features

- **Contributor Asset Tracker** — ID/link → ranked files with exact downloads & views, upload dates, categories, keywords. Sort: Most Downloaded / Newest First / Relevance. Portfolio growth stats, top keywords, Copy Title/Tags, CSV export.
- **Keyword Research** — scan a keyword across Photo/Vector/Illustration/Video. Sort by 🔥 Recent downloads (downloads-per-day pace), Most downloads, Newest, or Relevance. NEW badge for files uploaded in the last 30 days. **Track ›** opens that creator in the tracker.
- **Profile Audit** — check a portfolio against Adobe's official title/keyword/category/generative-AI rules (AI mark, ~70-char titles, ≤49 keywords, brand names, category mismatch, releases). Profiles are cached locally; "New files only" audits just what was added since last scan. Files + issues CSV export.
- **Niche Research** — Google Trends by niche (seed → related top/rising), country (15 buyer countries, trending now) or month (seasonal). Best-50 metrics table with search volume, trend, rising/Breakout and opportunity score. **Research this** deep-links into Keyword Research.
- **Free first** — exact counts come from Adobe's own GraphQL (no paid scraping needed). If Adobe ever blocks that path, the app automatically falls back to your own API key (Apify) if you set one in Settings.
- **Dark & Light themes** — toggle in the header (top-right), choice is remembered.
- **Saved** — snapshots and single assets stored locally on your laptop.

## Run it (dev)

```bash
npm install
npm run dev
```

## Build

```bash
npm run build   # typecheck + production build
npm run dist    # Windows dir build via electron-builder (release/win-unpacked/)
npx electron-builder --win nsis   # one-click installer (release/StockPulseAI Setup <version>.exe)
npm test        # pure-logic unit tests
npm run probe:free  # check the free Adobe data path live
```

## For developers / AI agents

Start with [`AGENTS.md`](AGENTS.md) and [`STATUS.md`](STATUS.md). Architecture, data-provider design and exact feature specs live in [`docs/`](docs/).

> StockPulseAI is an independent productivity tool. Not affiliated with Adobe Inc. Adobe Stock is a trademark of Adobe Inc.
