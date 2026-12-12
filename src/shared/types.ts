// Shared types used by Electron main, preload and renderer.
// Keep this file erasable-types only (no enums/namespaces) so Node type-stripping tests can import it.

export type AssetSource = 'free' | 'apify';

export interface Asset {
  id: string;
  stockId: string | null;
  title: string;
  url: string;
  thumbnailUrl: string | null;
  mediaType: string; // Photo | Illustration | Vector | Video | ...
  assetType: string | null;
  categoryName: string | null;
  categoryId?: string | null;
  creatorName: string;
  creatorId: string;
  downloads: number | null;
  views: number | null;
  keywords: string[];
  createdAt: string | null; // ISO string
  isGenerativeAi: boolean | null;
  isFireflyGenerated: boolean | null;
  hasReleases?: boolean | null;
  isEditorial?: boolean | null;
  format?: string | null; // primary format from search (jpeg, ai/eps, svg, ...)
  fileExtension?: string | null; // authoritative download extension (png assets show "JPEG and PNG" on Adobe)
  mimeType?: string | null;
  rank: number | null; // SSR relevance/search order (1-based) when known
  source: AssetSource;
}

export type ContributorSort = 'most-downloaded' | 'newest' | 'relevance';
export type KeywordSort = 'recent-downloads' | 'most-downloaded' | 'newest' | 'relevance';
export type TypeFilter = 'all' | 'photo' | 'illustration' | 'vector' | 'video';
export type AiFilter = 'all' | 'ai' | 'non-ai';

export type FormatFilter = 'all' | 'jpeg' | 'png' | 'vector';

export interface TrackContributorInput {
  creatorId: string; // numeric id or full contributor URL
  type: TypeFilter;
  ai: AiFilter;
  sort: ContributorSort;
  limit: number; // 0 = all
  format?: FormatFilter;
}

export interface KeywordResearchInput {
  keyword: string;
  type: TypeFilter;
  ai: AiFilter;
  sort: KeywordSort;
  count: number;
  format?: FormatFilter;
}

export interface DataResult {
  source: AssetSource;
  assets: Asset[];
  totalEstimate: number | null;
  warnings: string[];
  tookMs: number;
}

export interface ProgressEvent {
  stage: string; // e.g. 'photo-scan', 'enrich', 'apify-run'
  label: string;
  done: boolean;
}

export interface SettingsInfo {
  hasApiKey: boolean;
  maskedKey: string | null;
  hasGoogleKey: boolean;
  googleMaskedKey: string | null;
  googleBaseUrl: string | null;
  hasSerpApiKey: boolean;
  serpMaskedKey: string | null;
}

export type TrendSource = 'official' | 'direct' | 'serpapi' | 'apify';
export type TrendProviderName = TrendSource;

export interface TrendPoint {
  date: string; // ISO date yyyy-mm-dd
  values: Record<string, number>;
}

export interface TrendRegion {
  code: string;
  name: string;
  value: number;
}

export interface RelatedQuery {
  query: string;
  value: number | null;
  rising: boolean;
  breakout: boolean;
  pct: number | null; // parsed from "+250%" style values; null for Breakout/unknown
}

export interface TermTrend {
  term: string;
  avgInterest: number | null;
  points: { t: number; v: number }[];
  regions: TrendRegion[];
  relatedTop: RelatedQuery[];
  relatedRising: RelatedQuery[];
  trendsUrl: string | null;
}

export interface TrendBundle {
  source: TrendSource;
  geo: string;
  timeframe: string;
  terms: TermTrend[];
  fetchedAt: string;
}

export interface AdobeCompetition {
  keyword: string;
  supply: number | null;
  topDownloads: number | null;
  totalDownloadsTop10: number | null;
  topCreatorShare: number | null;
  topCategory: string | null;
  aiShare: number | null;
  fetchedAt: string;
}

export interface BestKeywordRow {
  rank: number;
  keyword: string;
  searchVolume: number | null; // monthly approx: RSS traffic bucket, or rough estimate from relative interest (see volumeKind)
  volumeKind: 'rss-traffic' | 'estimate' | null;
  avgInterest: number | null;
  deltaPct90: number | null;
  risingPct: number | null;
  breakout: boolean;
  peakMonth: number | null;
  topCountry: string | null;
  points: { t: number; v: number }[];
  adobe: AdobeCompetition | null;
  competition: 'low' | 'medium' | 'high' | 'unknown';
  opportunity: number | null;
  opportunityParts: { interest: number; trend: number; rising: number; demand: number; supplyPenalty: number } | null;
}

export interface NicheScanInput {
  seed: string;
  geos: string[]; // [] = worldwide, [code] = single country, [>=2 codes] = buyer-mean across selected
  timeframe: string; // today 3-m | today 12-m | today 5-y ...
}

export interface CountryScanInput {
  geos: string[];
}

export interface MonthScanInput {
  month: number; // 1-12
  geos: string[];
}

export interface NicheResult {
  mode: 'niche' | 'country' | 'month';
  source: TrendSource;
  label: string;
  geoLabel: string;
  rows: BestKeywordRow[];
  warnings: string[];
  tookMs: number;
}

export type AuditSeverity = 'high' | 'medium' | 'low';
export type AuditArea = 'ai' | 'title' | 'keywords' | 'category' | 'releases';

export interface AuditIssue {
  assetId: string;
  ruleId: string;
  label: string;
  area: AuditArea;
  severity: AuditSeverity;
  message: string;
}

export interface AuditProfile {
  id: string;
  label: string;
  creatorId: string;
  creatorName: string | null;
  type: TypeFilter;
  allAiMade: boolean;
  lastScanAt: string | null;
  lastScanIds: string[];
  lastAssetCount: number;
}

export interface AuditProfileInput {
  label: string;
  creatorId: string;
  type: TypeFilter;
  allAiMade: boolean;
}

export interface AuditReport {
  profileId: string;
  label: string;
  creatorId: string;
  creatorName: string;
  scannedAt: string;
  source: AssetSource;
  totalFiles: number;
  aiPresent: number;
  noAiMark: number;
  filesWithProblems: number;
  titleProblemFiles: number;
  keywordProblemFiles: number;
  categorySuspects: number;
  totalDownloads: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  grade: 'high' | 'medium' | 'low' | 'safe';
  issues: AuditIssue[];
}

export interface AuditScanResult {
  source: AssetSource;
  report: AuditReport;
  assets: Asset[]; // assets actually audited (subset when newOnly)
  allAssetsCount: number; // full portfolio size after scan
  newCount: number | null; // null when full scan
  fromCache: boolean;
  warnings: string[];
}

export interface Snapshot {
  id: string;
  kind: 'contributor' | 'keyword' | 'audit' | 'niche';
  nicheRows?: BestKeywordRow[];
  label: string;
  createdAt: string;
  source: AssetSource;
  assets: Asset[];
  totalDownloads: number;
}

export interface StockPulseAPI {
  trackContributor: (input: TrackContributorInput) => Promise<DataResult>;
  keywordResearch: (input: KeywordResearchInput) => Promise<DataResult>;
  getSettings: () => Promise<SettingsInfo>;
  setApiKey: (key: string) => Promise<SettingsInfo>;
  clearApiKey: () => Promise<SettingsInfo>;
  listSnapshots: () => Promise<Snapshot[]>;
  saveSnapshot: (snapshot: Omit<Snapshot, 'id' | 'createdAt'>) => Promise<Snapshot[]>;
  deleteSnapshot: (id: string) => Promise<Snapshot[]>;
  listSavedAssets: () => Promise<Asset[]>;
  saveAsset: (asset: Asset) => Promise<Asset[]>;
  deleteSavedAsset: (id: string) => Promise<Asset[]>;
  openExternal: (url: string) => Promise<void>;
  listProfiles: () => Promise<AuditProfile[]>;
  addProfile: (input: AuditProfileInput) => Promise<AuditProfile[]>;
  deleteProfile: (id: string) => Promise<AuditProfile[]>;
  scanProfile: (profileId: string, options: { fresh: boolean; newOnly: boolean }) => Promise<AuditScanResult>;
  setGoogleKey: (key: string, baseUrl: string) => Promise<SettingsInfo>;
  clearGoogleKey: () => Promise<SettingsInfo>;
  setSerpApiKey: (key: string) => Promise<SettingsInfo>;
  clearSerpApiKey: () => Promise<SettingsInfo>;
  cancelNicheScan: () => Promise<void>;
  nicheScan: (input: NicheScanInput) => Promise<NicheResult>;
  countryTrends: (input: CountryScanInput) => Promise<NicheResult>;
  monthTrends: (input: MonthScanInput) => Promise<NicheResult>;
  onProgress: (cb: (event: ProgressEvent) => void) => () => void;
}
