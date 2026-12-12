import { BrowserWindow } from 'electron';
import { matchesFormat, sortContributorAssets, sortKeywordAssets } from '../../shared/logic.ts';
import type {
  Asset,
  DataResult,
  KeywordResearchInput,
  ProgressEvent,
  TrackContributorInput,
  TypeFilter,
} from '../../shared/types.ts';

type ProgressFn = (event: ProgressEvent) => void;

// Free Adobe web client id used by stock.adobe.com itself for its GraphQL gateway.
// It is rotatable by Adobe; if it stops working the router falls back to the API-key provider.
const GRAPHQL_URL = 'https://stock.adobe.com/graphql';
const WEB_API_KEY = 'AdobeStockClient2';

interface SsrAsset {
  id: string;
  title: string;
  thumbnailUrl: string | null;
  url: string;
  creatorName: string;
  creatorId: string;
  categoryName: string | null;
  mediaType: string;
  orderKey: number;
  format: string | null;
  fileExtension: string | null;
}

interface SsrPage {
  assets: SsrAsset[];
  totalEstimate: number | null;
}

interface GraphqlAssetInfo {
  downloads: number | null;
  views: number | null;
  keywords: string[];
  createdAt: string | null;
  categoryName: string | null;
  creatorName: string | null;
  creatorId: string | null;
  title: string | null;
  thumbnailUrl: string | null;
  isGenerativeAi: boolean | null;
  hasReleases: boolean | null;
  isEditorial: boolean | null;
  fileExtension: string | null;
  mimeType: string | null;
}

// Exact download/view counts, keywords, upload date and category from Adobe's own GraphQL.
// Verified live: asset 2236186922 -> downloads 5 (matches Apify/CSV), creator 213628749.
export async function graphqlEnrich(ids: string[]): Promise<Map<string, GraphqlAssetInfo>> {
  const out = new Map<string, GraphqlAssetInfo>();
  const chunkSize = 20;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const query =
      'query { getAssetDetails(_ids:[' +
      chunk.map((id) => `"${id}"`).join(',') +
      ']) { _id metadata { _id title creationDate assetType isGentech hasReleases isEditorial fileExtension mimeType ' +
      'metrics { downloads views } keywords category { id name } contributor { id name } } } }';
    const resp = await fetch(GRAPHQL_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': WEB_API_KEY, 'user-agent': 'StockPulseAI/0.1' },
      body: JSON.stringify({ query }),
    });
    const text = await resp.text();
    if (!resp.ok) throw new Error(`Adobe GraphQL HTTP ${resp.status}: ${text.slice(0, 300)}`);
    const json = JSON.parse(text) as {
      data?: { getAssetDetails?: Array<{ _id?: string; metadata?: Record<string, unknown> }> };
      errors?: Array<{ message?: string }>;
    };
    if (json.errors?.length) throw new Error(`Adobe GraphQL: ${json.errors.map((e) => e.message).join('; ').slice(0, 300)}`);
    for (const item of json.data?.getAssetDetails ?? []) {
      const md = (item.metadata ?? {}) as Record<string, unknown>;
      const id = String(md._id ?? item._id ?? '');
      if (!id) continue;
      const metrics = (md.metrics ?? {}) as Record<string, unknown>;
      const contributor = (md.contributor ?? {}) as Record<string, unknown>;
      const category = (md.category ?? {}) as Record<string, unknown>;
      const thumb = (md.thumbnail240 ?? {}) as Record<string, unknown>;
      const creation = md.creationDate != null ? Number(md.creationDate) : NaN;
      out.set(id, {
        downloads: typeof metrics.downloads === 'number' ? metrics.downloads : null,
        views: typeof metrics.views === 'number' ? metrics.views : null,
        keywords: Array.isArray(md.keywords) ? md.keywords.map((k) => String(k)) : [],
        createdAt: Number.isFinite(creation) ? new Date(Math.round(creation * 1000)).toISOString() : null,
        categoryName: typeof category.name === 'string' ? category.name : null,
        creatorName: typeof contributor.name === 'string' ? contributor.name : null,
        creatorId: contributor.id != null ? String(contributor.id) : null,
        title: typeof md.title === 'string' ? md.title : null,
        thumbnailUrl: typeof thumb.url === 'string' ? thumb.url : null,
        isGenerativeAi: typeof md.isGentech === 'boolean' ? md.isGentech : null,
        hasReleases: typeof md.hasReleases === 'boolean' ? md.hasReleases : null,
        isEditorial: typeof md.isEditorial === 'boolean' ? md.isEditorial : null,
        fileExtension: typeof md.fileExtension === 'string' ? md.fileExtension : null,
        mimeType: typeof md.mimeType === 'string' ? md.mimeType : null,
      });
    }
  }
  return out;
}

function contentTypeFilters(type: TypeFilter): string {
  const flag = (name: string, on: boolean) => `filters%5Bcontent_type%3A${name}%5D=${on ? 1 : 0}`;
  const images = {
    photo: type === 'all' || type === 'photo',
    illustration: type === 'all' || type === 'illustration',
    zip_vector: type === 'all' || type === 'vector',
  };
  const parts = [
    flag('photo', images.photo),
    flag('illustration', images.illustration),
    flag('zip_vector', images.zip_vector),
    flag('video', type === 'video'),
    flag('template', false),
    flag('3d', false),
    flag('audio', false),
    'filters%5Binclude_stock_enterprise%5D=0',
    'filters%5Bis_editorial%5D=0',
    flag('image', type !== 'video'),
    'filters%5Bfree_collection%5D=0',
    'filters%5Bfetch_excluded_assets%5D=1',
  ];
  return parts.join('&');
}

function buildSearchUrl(opts: {
  creatorId?: string;
  keyword?: string;
  type: TypeFilter;
  order: 'relevance' | 'creation' | 'nb_downloads';
  page: number;
}): string {
  const isVideo = opts.type === 'video';
  const base = isVideo ? 'https://stock.adobe.com/search/videos' : 'https://stock.adobe.com/search/images';
  const params: string[] = [];
  if (opts.creatorId) params.push(`creator_id=${encodeURIComponent(opts.creatorId)}`);
  if (opts.keyword) params.push(`k=${encodeURIComponent(opts.keyword)}`);
  params.push(contentTypeFilters(opts.type));
  params.push(`order=${opts.order}`, 'price%5B%24%5D=1', 'limit=100', `search_page=${opts.page}`, 'get_facets=0');
  return `${base}?${params.join('&')}`;
}

// Load Adobe search pages in ONE hidden Electron window reused for the whole scan
// (real Chromium passes Adobe's DataDome check; plain Node fetch does not).
// Robustness: Adobe/DataDome often aborts the first navigation (ERR_ABORTED) and redirects,
// so a failed/aborted load is NOT fatal — we poll for the server-rendered JSON and retry once.
// (This was the intermittent "Adobe page failed to load" bug, worse on 200/All multi-page scans.)
class SsrSession {
  private win: BrowserWindow;

  constructor() {
    this.win = new BrowserWindow({
      show: false,
      width: 1100,
      height: 800,
      webPreferences: { partition: 'persist:stockpulseai-adobe' },
    });
  }

  close(): void {
    if (!this.win.isDestroyed()) this.win.destroy();
  }

  async loadSearchPage(url: string): Promise<SsrPage> {
    let lastError = '';
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        // Ignore navigation promise rejection (ERR_ABORTED during DataDome redirect is normal).
        void this.win.loadURL(url).catch(() => undefined);
        const deadline = Date.now() + 30000;
        while (Date.now() < deadline) {
          try {
            const parsed = (await this.win.webContents.executeJavaScript(
              `(() => {
                const el = document.getElementById('image-detail-json');
                if (!el) return null;
                try {
                  const data = JSON.parse(el.textContent);
                  const assets = Object.values(data).filter(a => a && a.content_id).map(a => ({
                    id: String(a.content_id),
                    title: a.title || '',
                    thumbnailUrl: a.thumbnail_url_webp || a.thumbnail_url || a.content_thumb_large_url || null,
                    url: a.content_url || '',
                    creatorName: a.creator || a.author || '',
                    creatorId: String(a.creator_id || ''),
                    categoryName: a.category && a.category.name ? a.category.name : null,
                    mediaType: a.media_type_label || a.asset_type || 'File',
                    orderKey: Number(a.order_key || 0),
                    format: a.format || null,
                    fileExtension: a.file_extension || null,
                  }));
                  const text = document.body ? document.body.innerText : '';
                  const m = text.match(/([\\d,]+)\\s+results/i);
                  return { assets, totalEstimate: m ? parseInt(m[1].replace(/,/g, ''), 10) : null };
                } catch { return null; }
              })()`,
            )) as SsrPage | null;
            if (parsed && parsed.assets.length > 0) {
              parsed.assets.sort((a, b) => a.orderKey - b.orderKey);
              return parsed;
            }
          } catch {
            // Navigation/disposal races while the page redirects — keep polling.
          }
          await new Promise((r) => setTimeout(r, 700));
        }
        lastError = 'search data not found on page after load';
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }
    throw new Error(`Adobe page failed to load after retry (${lastError}). Adobe may be throttling right now — try again in a moment.`);
  }
}

function mergeAssets(ssr: SsrAsset[], info: Map<string, GraphqlAssetInfo>, source: Asset['source']): Asset[] {
  return ssr.map((s, idx) => {
    const g = info.get(s.id);
    return {
      id: s.id,
      stockId: null,
      title: g?.title || s.title,
      url: s.url || `https://stock.adobe.com/images/x/${s.id}`,
      thumbnailUrl: s.thumbnailUrl || g?.thumbnailUrl || null,
      mediaType: s.mediaType,
      assetType: s.mediaType,
      categoryName: g?.categoryName || s.categoryName,
      creatorName: g?.creatorName || s.creatorName,
      creatorId: g?.creatorId || s.creatorId,
      downloads: g?.downloads ?? null,
      views: g?.views ?? null,
      keywords: g?.keywords ?? [],
      createdAt: g?.createdAt ?? null,
      isGenerativeAi: g?.isGenerativeAi ?? null,
      isFireflyGenerated: null,
      hasReleases: g?.hasReleases ?? null,
      isEditorial: g?.isEditorial ?? null,
      format: s.format,
      fileExtension: g?.fileExtension || s.fileExtension,
      mimeType: g?.mimeType || null,
      rank: idx + 1,
      source,
    };
  });
}

function applyAiFilter(assets: Asset[], ai: TrackContributorInput['ai']): Asset[] {
  if (ai === 'ai') return assets.filter((a) => a.isGenerativeAi === true);
  if (ai === 'non-ai') return assets.filter((a) => a.isGenerativeAi !== true);
  return assets;
}

async function fetchSsrPages(
  session: SsrSession,
  makeUrl: (page: number) => string,
  maxPages: number,
  progress: ProgressFn,
  stagePrefix: string,
  stageLabel: string,
): Promise<{ assets: SsrAsset[]; totalEstimate: number | null }> {
  const all: SsrAsset[] = [];
  const seen = new Set<string>();
  let totalEstimate: number | null = null;
  for (let page = 1; page <= maxPages; page++) {
    progress({ stage: `${stagePrefix}-${page}`, label: `${stageLabel} (page ${page})…`, done: false });
    const result = await session.loadSearchPage(makeUrl(page));
    if (page === 1) totalEstimate = result.totalEstimate;
    let added = 0;
    for (const a of result.assets) {
      if (!seen.has(a.id)) {
        seen.add(a.id);
        all.push(a);
        added++;
      }
    }
    progress({ stage: `${stagePrefix}-${page}`, label: `${stageLabel} (page ${page})`, done: true });
    if (added === 0 || result.assets.length < 100) break;
  }
  return { assets: all, totalEstimate };
}

export async function trackContributorFree(input: TrackContributorInput, progress: ProgressFn): Promise<DataResult> {
  const creatorId = input.creatorId.replace(/\D/g, '');
  if (!creatorId) throw new Error('Invalid contributor ID.');
  const order = input.sort === 'most-downloaded' ? 'nb_downloads' : input.sort === 'newest' ? 'creation' : 'relevance';
  const maxPages = input.limit <= 0 ? 20 : Math.max(1, Math.ceil(input.limit / 100));
  const warnings: string[] = [];

  const session = new SsrSession();
  let ssrResult: { assets: SsrAsset[]; totalEstimate: number | null };
  try {
    ssrResult = await fetchSsrPages(
      session,
      (page) => buildSearchUrl({ creatorId, type: input.type, order, page }),
      maxPages,
      progress,
      'track-page',
      'Contributor scan',
    );
  } finally {
    session.close();
  }
  const { assets: ssr, totalEstimate } = ssrResult;
  if (ssr.length === 0) throw new Error('Adobe returned no assets for this contributor (blocked or empty portfolio).');

  const sliced = input.limit > 0 ? ssr.slice(0, input.limit) : ssr;
  progress({ stage: 'enrich', label: 'Loading exact downloads, keywords and dates…', done: false });
  const info = await graphqlEnrich(sliced.map((a) => a.id));
  progress({ stage: 'enrich', label: 'Loading exact downloads, keywords and dates…', done: true });

  let assets = mergeAssets(sliced, info, 'free');
  if (assets.every((a) => a.downloads == null)) throw new Error('Free provider returned no download counts from Adobe.');
  assets = applyAiFilter(assets, input.ai);
  if (input.ai !== 'all') warnings.push('Free AI filter uses Adobe isGentech flag; API provider has exact AI/Firefly flags.');
  if (input.format && input.format !== 'all') {
    assets = assets.filter((a) => matchesFormat(a, input.format));
    if (input.format === 'png' && input.type === 'photo') warnings.push('PNG files are illustrations on Adobe Stock, not Photos.');
  }
  assets = sortContributorAssets(assets, input.sort);

  return { source: 'free', assets, totalEstimate, warnings, tookMs: 0 };
}

export async function keywordResearchFree(input: KeywordResearchInput, progress: ProgressFn): Promise<DataResult> {
  const warnings: string[] = [];
  const format = input.format ?? 'all';
  if (format === 'png' && input.type === 'photo') {
    return {
      source: 'free',
      assets: [],
      totalEstimate: 0,
      warnings: ['PNG files are illustrations on Adobe Stock, not Photos (Adobe shows these as "JPEG and PNG"). Use Illustration only or All types with PNG format.'],
      tookMs: 0,
    };
  }
  let typesToScan: { type: TypeFilter; label: string }[] =
    input.type === 'all'
      ? [
          { type: 'photo', label: 'Photo scan' },
          { type: 'vector', label: 'Vector scan' },
          { type: 'illustration', label: 'Illustration scan' },
          { type: 'video', label: 'Video scan' },
        ]
      : [{ type: input.type, label: `${input.type[0].toUpperCase()}${input.type.slice(1)} scan` }];
  if (format === 'png' && input.type === 'all') {
    typesToScan = typesToScan.filter((t) => t.type === 'illustration' || t.type === 'vector');
    warnings.push('PNG format: scanned Illustration + Vector only (PNG assets live there, not in Photos).');
  }

  const order = input.sort === 'newest' ? 'creation' : input.sort === 'relevance' ? 'relevance' : 'nb_downloads';
  const poolPerType = Math.min(200, Math.max(input.count * 3, 100));
  // PNG assets are a small subset deep in pools — page deeper when PNG-only is requested.
  const pagesPerType = format === 'png' ? 5 : Math.max(1, Math.ceil(poolPerType / 100));

  const merged: SsrAsset[] = [];
  const seen = new Set<string>();
  let totalEstimate: number | null = null;

  const session = new SsrSession();
  try {
  for (const scan of typesToScan) {
    try {
      const { assets, totalEstimate: typeTotal } = await fetchSsrPages(
        session,
        (page) => buildSearchUrl({ keyword: input.keyword, type: scan.type, order, page }),
        pagesPerType,
        progress,
        `kw-${scan.type}`,
        scan.label,
      );
      if (totalEstimate == null && typeTotal != null) totalEstimate = typeTotal;
      for (const a of assets) {
        if (!seen.has(a.id)) {
          seen.add(a.id);
          merged.push(a);
        }
      }
    } catch (err) {
      warnings.push(`${scan.label} failed in free mode (${err instanceof Error ? err.message : String(err)}).`);
      progress({ stage: `kw-${scan.type}-1`, label: scan.label, done: true });
    }
  }
  } finally {
    session.close();
  }

  if (merged.length === 0) throw new Error('Free keyword scan returned no results (Adobe may have blocked the page).');
  warnings.push('Recent downloads sorts a fetched pool by downloads-per-day pace; it is not a full-catalogue pace ranking.');

  progress({ stage: 'enrich', label: 'Loading exact downloads, keywords and dates…', done: false });
  const info = await graphqlEnrich(merged.map((a) => a.id));
  progress({ stage: 'enrich', label: 'Loading exact downloads, keywords and dates…', done: true });

  let assets = mergeAssets(merged, info, 'free');
  if (assets.every((a) => a.downloads == null)) throw new Error('Free provider returned no download counts from Adobe.');
  assets = applyAiFilter(assets, input.ai);
  if (format !== 'all') {
    assets = assets.filter((a) => matchesFormat(a, format));
    if (assets.length === 0) warnings.push(`No ${format.toUpperCase()} assets found in the fetched pool for this keyword.`);
  }
  assets = sortKeywordAssets(assets, input.sort).slice(0, input.count);

  return { source: 'free', assets, totalEstimate, warnings, tookMs: 0 };
}
