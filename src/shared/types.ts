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
  rank: number | null; // SSR relevance/search order (1-based) when known
  source: AssetSource;
}

export type ContributorSort = 'most-downloaded' | 'newest' | 'relevance';
export type KeywordSort = 'recent-downloads' | 'most-downloaded' | 'newest' | 'relevance';
export type TypeFilter = 'all' | 'photo' | 'illustration' | 'vector' | 'video';
export type AiFilter = 'all' | 'ai' | 'non-ai';

export interface TrackContributorInput {
  creatorId: string; // numeric id or full contributor URL
  type: TypeFilter;
  ai: AiFilter;
  sort: ContributorSort;
  limit: number; // 0 = all
}

export interface KeywordResearchInput {
  keyword: string;
  type: TypeFilter;
  ai: AiFilter;
  sort: KeywordSort;
  count: number;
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
  kind: 'contributor' | 'keyword' | 'audit';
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
  onProgress: (cb: (event: ProgressEvent) => void) => () => void;
}
