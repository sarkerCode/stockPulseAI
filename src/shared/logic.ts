// Pure shared logic: no Electron/DOM imports, erasable types only (unit-testable with node --test).
import type { Asset, ContributorSort, FormatFilter, KeywordSort } from './types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export function downloadsPerDay(asset: Asset, nowMs: number = Date.now()): number {
  if (asset.downloads == null || !asset.createdAt) return 0;
  const ageDays = Math.max((nowMs - new Date(asset.createdAt).getTime()) / DAY_MS, 1);
  return asset.downloads / ageDays;
}

export function isNew30(asset: Asset, nowMs: number = Date.now()): boolean {
  if (!asset.createdAt) return false;
  return nowMs - new Date(asset.createdAt).getTime() <= 30 * DAY_MS;
}

export function ageLabel(createdAt: string | null, nowMs: number = Date.now()): string {
  if (!createdAt) return 'Unknown date';
  const days = Math.floor((nowMs - new Date(createdAt).getTime()) / DAY_MS);
  if (days < 1) return 'Today';
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  const years = days / 365;
  return `${years >= 10 ? Math.round(years) : years.toFixed(1).replace(/\.0$/, '')} years ago`;
}

export interface GrowthBucket {
  count: number;
  changePct: number | null;
  label: string;
}

export interface PortfolioGrowth {
  pastWeek: GrowthBucket;
  pastMonth: GrowthBucket;
  past6Months: GrowthBucket;
  pastYear: GrowthBucket;
  total: number;
}

// Counts assets created inside each window, with % change vs. the equivalent previous window.
export function portfolioGrowth(assets: Asset[], nowMs: number = Date.now()): PortfolioGrowth {
  const times = assets
    .map((a) => (a.createdAt ? new Date(a.createdAt).getTime() : NaN))
    .filter((t) => !Number.isNaN(t));
  const bucket = (days: number, label: string): GrowthBucket => {
    const inWindow = (fromDaysAgo: number, toDaysAgo: number) =>
      times.filter((t) => nowMs - fromDaysAgo * DAY_MS <= t && t < nowMs - toDaysAgo * DAY_MS + DAY_MS).length;
    const current = times.filter((t) => t > nowMs - days * DAY_MS).length;
    const previous = inWindow(days * 2, days);
    const changePct = previous > 0 ? Math.round(((current - previous) / previous) * 1000) / 10 : null;
    return { count: current, changePct, label };
  };
  return {
    pastWeek: bucket(7, 'Past week'),
    pastMonth: bucket(30, 'Past month'),
    past6Months: bucket(182, 'Past 6 months'),
    pastYear: bucket(365, 'Past year'),
    total: assets.length,
  };
}

export function sortContributorAssets(assets: Asset[], sort: ContributorSort): Asset[] {
  const list = [...assets];
  if (sort === 'most-downloaded') {
    list.sort((a, b) => (b.downloads ?? -1) - (a.downloads ?? -1) || byCreatedDesc(a, b));
  } else if (sort === 'newest') {
    list.sort(byCreatedDesc);
  } else {
    list.sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER));
  }
  return list;
}

export function sortKeywordAssets(assets: Asset[], sort: KeywordSort, nowMs: number = Date.now()): Asset[] {
  const list = [...assets];
  if (sort === 'recent-downloads') {
    list.sort((a, b) => downloadsPerDay(b, nowMs) - downloadsPerDay(a, nowMs) || (b.downloads ?? 0) - (a.downloads ?? 0));
  } else if (sort === 'most-downloaded') {
    list.sort((a, b) => (b.downloads ?? -1) - (a.downloads ?? -1) || byCreatedDesc(a, b));
  } else if (sort === 'newest') {
    list.sort(byCreatedDesc);
  } else {
    list.sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER));
  }
  return list;
}

function byCreatedDesc(a: Asset, b: Asset): number {
  const ta = a.createdAt ? new Date(a.createdAt).getTime() : -Infinity;
  const tb = b.createdAt ? new Date(b.createdAt).getTime() : -Infinity;
  return tb - ta;
}

// File-format classification. Adobe detail page logic: "JPEG and PNG" = PNG download available
// (GraphQL fileExtension "png" even though preview format is jpeg); only "JPEG" = plain jpeg file.
export type FormatGroup = 'png' | 'jpeg' | 'vector' | 'other';

export function formatGroup(asset: Pick<Asset, 'fileExtension' | 'mimeType' | 'format' | 'mediaType'>): FormatGroup {
  const ext = (asset.fileExtension ?? '').trim().toLowerCase().replace(/^\./, '');
  const mime = (asset.mimeType ?? '').trim().toLowerCase();
  const fmt = (asset.format ?? '').trim().toLowerCase();
  if (ext === 'png' || mime === 'image/png') return 'png';
  if (ext === 'jpg' || ext === 'jpeg' || mime === 'image/jpeg') return 'jpeg';
  if (ext === 'svg' || fmt === 'svg') return 'vector';
  if (ext === 'ai' || ext === 'eps' || fmt.includes('eps') || fmt === 'ai') return 'vector';
  if (fmt === 'jpeg' || fmt === 'jpg') return 'jpeg';
  if (fmt === 'png') return 'png';
  const media = (asset.mediaType ?? '').toLowerCase();
  if (media === 'vector') return 'vector';
  if (media === 'photo') return 'jpeg';
  return 'other';
}

export function formatBadge(asset: Pick<Asset, 'fileExtension' | 'mimeType' | 'format' | 'mediaType'>): string | null {
  const group = formatGroup(asset);
  if (group === 'png') return 'PNG';
  if (group === 'jpeg') return 'JPG';
  if (group === 'vector') {
    const ext = (asset.fileExtension ?? '').toLowerCase();
    const fmt = (asset.format ?? '').toLowerCase();
    return ext === 'svg' || fmt === 'svg' ? 'SVG' : 'EPS';
  }
  return null;
}

export function matchesFormat(asset: Asset, filter: FormatFilter | undefined): boolean {
  if (!filter || filter === 'all') return true;
  return formatGroup(asset) === filter;
}

export function csvEscape(value: string | number | null | undefined): string {
  const s = value == null ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Same column order as the verified tracker CSV (213628749 sample).
export function buildTrackerCsv(assets: Asset[]): string {
  const header = 'Title,Downloads,Created,Type,Category,AI Mark,Keywords,Creator,Creator ID,Adobe URL';
  const lines = assets.map((a) =>
    [
      csvEscape(a.title),
      csvEscape(a.downloads ?? ''),
      csvEscape(a.createdAt ? new Date(a.createdAt).toISOString().replace('T', ' ').replace(/Z$/, '') : ''),
      csvEscape(a.mediaType),
      csvEscape(a.categoryName ?? ''),
      csvEscape(a.isGenerativeAi || a.isFireflyGenerated ? 'Yes' : 'No'),
      csvEscape(a.keywords.join('; ')),
      csvEscape(a.creatorName),
      csvEscape(a.creatorId),
      csvEscape(a.url),
    ].join(','),
  );
  return [header, ...lines].join('\n');
}

// Map one Apify (clearpath/adobe-stock-scraper) dataset item to the shared Asset model.
export function mapApifyItem(item: Record<string, unknown>): Asset {
  const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
  const keywords = Array.isArray(item.keywords) ? item.keywords.map((k) => String(k)) : [];
  const id = str(item.id ?? item.stockId ?? '');
  return {
    id,
    stockId: typeof item.stockId === 'string' ? item.stockId : null,
    title: str(item.title),
    url: str(item.url) || (id ? `https://stock.adobe.com/images/x/${id}` : ''),
    thumbnailUrl: typeof item.thumbnailUrl === 'string' ? item.thumbnailUrl : null,
    mediaType: str(item.mediaType) || str(item.assetType) || 'Unknown',
    assetType: typeof item.assetType === 'string' ? item.assetType : null,
    categoryName: str(item.categoryName) || null,
    creatorName: str(item.creatorName),
    creatorId: str(item.creatorId),
    downloads: num(item.downloads),
    views: num(item.views),
    keywords,
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : null,
    isGenerativeAi: bool(item.isGenerativeAi),
    isFireflyGenerated: bool(item.isFireflyGenerated),
    hasReleases: bool(item.hasReleases),
    isEditorial: bool(item.isEditorial),
    format: typeof item.fileFormat === 'string' ? item.fileFormat : typeof item.assetFormat === 'string' ? item.assetFormat : typeof item.format === 'string' ? item.format : null,
    fileExtension: typeof item.fileExtension === 'string' ? item.fileExtension : null,
    mimeType: typeof item.mimeType === 'string' ? item.mimeType : null,
    rank: num(item.position),
    source: 'apify',
  };
}

export function topKeywords(assets: Asset[], limit = 20): { keyword: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const a of assets) for (const k of a.keywords) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts.entries()]
    .map(([keyword, count]) => ({ keyword, count }))
    .sort((x, y) => y.count - x.count)
    .slice(0, limit);
}
