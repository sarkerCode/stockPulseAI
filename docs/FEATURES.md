# Feature specs (exact — do not change sorts without updating this file)

## 1. Contributor Asset Tracker

Input: contributor ID (digits) or profile URL (`/contributor/<id>/...`). Type filter: All Types / Photo / Illustration / Vector / Video. AI filter: All (AI + Non-AI) / AI only / Non-AI only. Format filter: All formats / JPEG only / PNG only / Vector (EPS/AI/SVG). Files limit: 20 / 30 / 50 / 100 / 200 / All (default 50).

**Sort options (ProContributor style):**
| Option | Behavior |
|---|---|
| Most Downloaded (default) | downloads desc, creation desc tiebreak |
| Newest First | creationDate desc |
| Relevance | Adobe SSR search order (rank preserved) |

Results header: Portfolio growth cards — Past week / Past month / Past 6 months / Past year (count in window + % vs previous equivalent window) + Total assets. Total downloads of fetched files. Top keywords chips (frequency across fetched files).

Card: rank `#n`, thumbnail, TYPE badge (top-right), green downloads badge (bottom-right), title (2-line clamp), creator name, upload date, views pill (when known). Actions: **Title** (copy), **Tags** (copy keywords), **Save**, **View ↗** (Adobe page).

Buttons: **Download tracker CSV** (columns: Title, Downloads, Created, Type, Category, AI Mark, Keywords, Creator, Creator ID, Adobe URL — identical to verified sample CSV), **Save snapshot**.

Progress: per-page scan checklist + progress bar while loading.

## 2. Keyword Research

Input: keyword text. Type dropdown (Gtrik style): All types / Photo only / Illustration only / Vector only / Video only. Format dropdown: All formats / JPEG only / PNG only / Vector (EPS/AI/SVG) — classification by authoritative download extension (GraphQL `fileExtension`: `png` = Adobe "JPEG and PNG" transparent-PNG asset, `jpg` = JPEG file; SSR preview format alone is misleading). PNG+Photo combination returns an explanatory warning (PNGs are illustrations). AI filter as above. Result count (default 10). Cards show a format badge (PNG/JPG/EPS/SVG).

**Sort options (Gtrik style):**
| Option | Behavior |
|---|---|
| Relevance | Adobe search order |
| Most downloads | downloads desc |
| 🔥 Recent downloads (default) | download pace = downloads ÷ age-days (min 1 day), desc |
| Newest first | creationDate desc |

All-types scan runs per-type sub-scans (Photo / Vector / Illustration / Video) with checklist + elapsed timer, like Gtrik. Free provider fetches a pool per type (≥3× requested, ≤200/type) then pace-sorts — documented limitation, warning shown in UI.

Card: thumbnail, title, downloads pill, age pill (`2.6 years ago`, `5d ago`, `Today`), type badge, **NEW** badge if uploaded <30 days ago, creator bar (name + ID) with **Track ›** button (deep-links to Contributor Tracker and auto-runs), AI pill (AI/Non-AI), category pill, pace pill (`x.xx/day`, keyword variant), Save, View on Adobe.

**Save all results** button saves the result set as a snapshot.

Notes text in UI: "Adobe does not give download dates; NEW marks files uploaded in the last 30 days."

## 3. Profile Audit

Audit a contributor profile against Adobe's official submission/metadata rules (helpx.adobe.com contributor guidelines + generative-AI guidelines, checked 2026-12-11). Metadata-level only — image content (logos, faces, rights, quality) still needs a human eye (shown in UI).

**Profiles (local):** label, contributor ID/link, type filter, "All files AI-made" checkbox. **Scan this profile** / **Scan all profiles** (sequential). Options: Scan fresh (ignore cache), New files only (audit only asset IDs not in the cached portfolio; listing is refreshed, old files are not re-audited).

**Cache:** first scan caches the full portfolio (assets + IDs) in local store. Later scans without "fresh" reuse cache instantly (no network). Portfolio save = the cache itself + "Save report" snapshot in Saved.

**Rules** (pure engine `src/shared/audit.ts`, thresholds identical to Gtrik audit):
- AI: all-AI profile + no AI mark = High. AI content as Editorial = High (Adobe bars GenAI Illustrative Editorial).
- Title: empty = High; brand/artist/famous name = High; prompt/tool traces (incl. "generative AI", Midjourney, parameters, camera/file info, dates) = Medium; keyword-stuffed (commas ≥3 or >16 words) = Medium; duplicate/very-similar titles (same-prompt iterations) = Medium; >70 chars, ALL CAPS, <15 chars = Low.
- Keywords: brand/artist/famous name = High; 0 = Medium; duplicates = Medium; none of the title's core words in keywords ("irrelevant") = Medium; <10 or >49 = Low; core words absent from first 10 = Low (Adobe: first 10 keywords matter most).
- Category: empty = Medium; possible mismatch (topic hints vs category) = Low, labelled "possible — verify by eye"; content-type claim mismatch (title says vector/photo vs submitted type) = Low.
- Releases: person/property hints + `hasReleases=false` = Low "possible release needed" (AI: mention fictional checkbox option).

**AI mark data:** free GraphQL `isGentech` (verified: known AI asset → true, non-AI → null) + `hasReleases`, `isEditorial`. API provider has exact `isGenerativeAi`/`isFireflyGenerated`. Free `null` is treated as unknown except under an all-AI profile.

**Report:** grade badge (High/Medium/Low/**Safe** = highest severity present), stat cards (files scanned, AI mark present, no AI mark, files with problems, total downloads), top keywords, filters (All / Problems only / No AI mark only / Downloaded), grouped rule findings with affected files, file grid with AI/Title/Keywords/Category status dots + issue bullets + View on Adobe. Exports: files CSV (1 row/file), issues CSV (1 row/issue), and per-profile issues when scanning all. Save report → Saved snapshots (`kind: audit`).

## 4. Saved

Snapshots (tracker scans + keyword scans, max 50, newest first) and single saved assets. View snapshot renders its asset grid; delete per item. Stored in Electron userData JSON (`stockpulse-data.json`).

## 5. Niche Research

Three modes (Gtrik-style tabs, StockPulseAI theme): **Niche** (seed keyword), **Country** (15 buyer countries, all selected by default), **Month** (seasonal dictionary per month). Values are Google **relative interest (0–100)**, explicitly not absolute search volume.

**Provider chain** (`src/main/niche.ts`, owner-decided order): Official Google Trends API alpha (only if user saved a key + base URL in Settings) → **Apify** actor (`batuweb/google-trends-scraper`, ~$0.002/search, user's Apify key; expired credit/run failure falls through) → **SerpApi** (separate key field, free tier 250 searches/month; TIMESERIES + GEO_MAP + RELATED_QUERIES calls, cached 24h) → free direct widget flow in Electron Chromium (trendspyg/pytrends-style; persisted cookies = returning visitor; fails gracefully on 429) → stale cache. Apify and SerpApi keys are **not interchangeable** — separate Settings fields.

**Country selection (shared across all modes):** one multi-select picker (default: all 15 buyer countries). One country = that geo's bundle; ≥2 = worldwide bundle with buyer-mean interest across selected regions; none = Worldwide. Result label shows the selection.

**Best-50 metrics table:** candidates come from related top+rising (Niche), daily trending RSS per country with seasonal fallback (Country), or the month dictionary scored on 5-year data (Month). Google batches compare ≤5 terms with anchor stitching; Apify batches run as **one multi-line run**, SerpApi/official batches run with limited parallelism, failed providers are memoized per scan, and scans are cancellable. **No Adobe enrichment in Niche Research** (owner decision — use "Research this" → Keyword Research for Adobe supply/downloads). Opportunity score is Google-only: 0.55·interest + 0.25·trend(90d) + 0.20·rising percentiles. Columns are sortable (interest/trend/volume/opportunity).

**Search volume column (next to keyword):** Google Trends publishes no absolute volume. Country-mode RSS rows show Google's traffic bucket (e.g. `500K+`, `volumeKind: rss-traffic`); other rows show a rough monthly estimate (`~1.2M`, `volumeKind: estimate` = avgInterest/100 × geo anchor volume, see `estimateSearchVolume` in `shared/trends.ts`) — always labelled as estimate in UI, CSV (`SearchVolume,VolumeKind`) and this doc.

**UI:** metrics table (rank, keyword, **search volume**, interest for the selected countries, trend Δ%, rising/Breakout, peak month, top country, opportunity), detail panel with sparkline + Google-only score components, **Research this** deep-links to Keyword Research, CSV export, Save list to Saved (`kind: niche`, `nicheRows` table view).

## 6. Settings

API key (Apify token) input, masked status (`••••1234`), Save/Remove. Explanation: free-first, key only used on free failure. Stored encrypted with Electron `safeStorage` (Windows DPAPI); plain fallback only if safeStorage unavailable.
