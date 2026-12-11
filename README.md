# StockPulseAI

Adobe Stock **Contributor Asset Tracker** + **Keyword Research** desktop app for Windows.

See what actually sells: enter any contributor ID and get their files ranked by real download counts, portfolio growth, top keywords and winning titles. Then research any keyword and jump straight into any top creator's tracker.

## Features

- **Contributor Asset Tracker** — ID/link → ranked files with exact downloads & views, upload dates, categories, keywords. Sort: Most Downloaded / Newest First / Relevance. Portfolio growth stats, top keywords, Copy Title/Tags, CSV export.
- **Keyword Research** — scan a keyword across Photo/Vector/Illustration/Video. Sort by 🔥 Recent downloads (downloads-per-day pace), Most downloads, Newest, or Relevance. NEW badge for files uploaded in the last 30 days. **Track ›** opens that creator in the tracker.
- **Free first** — exact counts come from Adobe's own GraphQL (no paid scraping needed). If Adobe ever blocks that path, the app automatically falls back to your own API key (Apify) if you set one in Settings.
- **Saved** — snapshots and single assets stored locally on your laptop.

## Run it (dev)

```bash
npm install
npm run dev
```

## Build

```bash
npm run build   # typecheck + production build
npm run dist    # Windows dir build via electron-builder
npm test        # pure-logic unit tests
npm run probe:free  # check the free Adobe data path live
```

## For developers / AI agents

Start with [`AGENTS.md`](AGENTS.md) and [`STATUS.md`](STATUS.md). Architecture, data-provider design and exact feature specs live in [`docs/`](docs/).

> StockPulseAI is an independent productivity tool. Not affiliated with Adobe Inc. Adobe Stock is a trademark of Adobe Inc.
