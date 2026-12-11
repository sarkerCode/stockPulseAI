# Feature specs (exact — do not change sorts without updating this file)

## 1. Contributor Asset Tracker

Input: contributor ID (digits) or profile URL (`/contributor/<id>/...`). Type filter: All Types / Photo / Illustration / Vector / Video. AI filter: All (AI + Non-AI) / AI only / Non-AI only. Files limit: 20 / 30 / 50 / 100 / 200 / All (default 50).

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

Input: keyword text. Type dropdown (Gtrik style): All types / Photo only / Illustration only / Vector only / Video only. AI filter as above. Result count (default 10).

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

## 3. Saved

Snapshots (tracker scans + keyword scans, max 50, newest first) and single saved assets. View snapshot renders its asset grid; delete per item. Stored in Electron userData JSON (`stockpulse-data.json`).

## 4. Settings

API key (Apify token) input, masked status (`••••1234`), Save/Remove. Explanation: free-first, key only used on free failure. Stored encrypted with Electron `safeStorage` (Windows DPAPI); plain fallback only if safeStorage unavailable.
