# Data providers (free first)

All scans go through `src/main/providers/router.ts`. Priority:

1. **Free Adobe provider** (`freeAdobe.ts`) — no key, no paid scraping.
2. **API-key provider** (`apify.ts`) — only if free fails **and** the user saved an API key in Settings.

The UI always labels the source (`Free (Adobe)` / `API key`) and never shows invented counts (`null` downloads render as `—`).

## Free provider — how it works (verified 2026-12-11)

Two steps, because Adobe splits the data:

### Step A — search page (IDs, order, thumbnails)

Adobe search pages are server-rendered with a `#image-detail-json` script containing asset id/title/thumbnail/creator/category/order. Plain Node fetch gets HTTP 403 (DataDome), so the Electron main process loads the page in a **hidden BrowserWindow** (real Chromium passes the check), waits for `did-finish-load`, then reads that JSON via `executeJavaScript`.

Search URL pattern (images):

```
/search/images?creator_id=<ID>&k=<keyword>&filters[content_type:photo]=1&...&order=<relevance|creation|nb_downloads>&limit=100&search_page=<N>&get_facets=0
```

Video uses `/search/videos` with `content_type:video=1`. `order=nb_downloads` makes Adobe rank by downloads server-side (verified: relevance #1 Handgun asset drops to #5; Eucalyptus asset rises to #1).

### Step B — GraphQL enrichment (exact downloads etc.)

`POST https://stock.adobe.com/graphql`, header `x-api-key: AdobeStockClient2` (Adobe's own public web client id):

```graphql
query {
  getAssetDetails(_ids: ["2236186922"]) {
    _id
    metadata {
      _id title creationDate assetType isGentech thumbnail240 { url }
      metrics { downloads views }
      keywords
      category { id name }
      contributor { id name }
    }
  }
}
```

Verified response for `2236186922`: `downloads: 5, views: 0`, `creationDate: "1793174203.627011"` (= CSV `2026-10-28 08:56:43.627011`), keywords/category exactly matching the Apify CSV sample for contributor `213628749`.

Caveats:
- The web key is Adobe-controlled and may rotate. `npm run probe:free` checks the path; the router falls back to API provider on failure. If this breaks, first re-check the key in Adobe's current web bundle (`js-page-config` → `SUSI.CLIENT_ID`), then update `WEB_API_KEY` in `freeAdobe.ts`.
- Introspection on this GraphQL endpoint is disabled; field discovery was done via frontend bundle fragments (`metrics { downloads }` on ImageMetadata/Vector/etc. types) + validation-error probing.
- AI filter in free mode uses `isGentech` (approximate). Exact `isGenerativeAi`/`isFireflyGenerated` come from the API provider.

## API-key provider (Apify fallback)

Actor: `clearpath/adobe-stock-scraper` (Adobe Stock Scraper & Analyzer: Downloads, Views, Keywords), run via REST with the user's token:

- `POST /v2/acts/clearpath~adobe-stock-scraper/runs?token=…&waitForFinish=180`, poll `GET /v2/actor-runs/{id}` if still running, then `GET /v2/datasets/{defaultDatasetId}/items`.
- Contributor: `{ creatorIds: ["https://stock.adobe.com/contributor/<id>"], sortBy, maxItems, contentTypes, aiGenerated }`
- Keyword: `{ searchQueries: [kw], sortBy, maxItems, contentTypes, aiGenerated }`
- Items mapped by `mapApifyItem()` in `src/shared/logic.ts` (tested).
- Pricing (actor page): ≈ $0.99 per 1,000 assets on Apify Free plan + small start fee. The user pays on **their own** Apify account/credit (BYOK, like Gtrik iT Checker). Token stored encrypted via Electron `safeStorage`; UI shows only masked tail.

## Router semantics

```
try free ── success with ≥1 non-null download count ──▶ return (source: free)
   └─ throws / all counts null ──▶ API key saved? ──▶ apify (source: apify, warning appended)
                                  └─ no key ──▶ throw with instructions to add key in Settings
```

## Verification

- `npm run probe:free` — Node GraphQL check (expects downloads=5 for 2236186922).
- Compare any contributor against the sample CSV (213628749): order must match `order=nb_downloads` SSR order; first asset 5 downloads, next nine 1 each.
