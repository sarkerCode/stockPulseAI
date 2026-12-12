import { mapApifyItem, matchesFormat, sortContributorAssets, sortKeywordAssets } from '../../shared/logic.ts';
import { mapApifyTrendItem } from '../../shared/trends.ts';
import type {
  Asset,
  DataResult,
  KeywordResearchInput,
  ProgressEvent,
  TermTrend,
  TrackContributorInput,
  TypeFilter,
} from '../../shared/types.ts';

type ProgressFn = (event: ProgressEvent) => void;

// API-key fallback provider: ClearPath "Adobe Stock Scraper & Analyzer" on Apify.
// Uses the user's own Apify token/credit (BYOK). Actor id (from its public .md page): dICmPp9XWOBDH7U1b
const ACTOR_ID = 'clearpath~adobe-stock-scraper';
const API_BASE = 'https://api.apify.com/v2';

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function contentTypesFor(type: TypeFilter): string[] {
  switch (type) {
    case 'photo':
      return ['photo'];
    case 'illustration':
      return ['illustration'];
    case 'vector':
      return ['vector'];
    case 'video':
      return ['video'];
    default:
      return [];
  }
}

function aiGeneratedFor(ai: TrackContributorInput['ai']): string {
  return ai === 'ai' ? 'only' : ai === 'non-ai' ? 'exclude' : 'all';
}

async function runActorItems(
  actorId: string,
  inputBody: Record<string, unknown>,
  token: string,
  progress: ProgressFn,
  stage = 'apify-run',
): Promise<Record<string, unknown>[]> {
  progress({ stage, label: 'Running API scan on your Apify credit…', done: false });
  const runUrl = `${API_BASE}/acts/${actorId}/runs?token=${encodeURIComponent(token)}&waitForFinish=180`;
  const resp = await fetch(runUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(inputBody),
  });
  const text = await resp.text();
  if (!resp.ok) throw new Error(`Apify run failed HTTP ${resp.status}: ${text.slice(0, 400)}`);
  const runJson = JSON.parse(text) as { data?: { id?: string; status?: string; defaultDatasetId?: string } };
  let run = runJson.data;
  if (!run?.id) throw new Error('Apify did not return a run id.');
  const runId = run.id;

  // Poll if the synchronous wait timed out while the actor is still running.
  const deadline = Date.now() + 10 * 60 * 1000;
  while (run && (run.status === 'RUNNING' || run.status === 'READY') && Date.now() < deadline) {
    progress({ stage, label: 'API scan running…', done: false });
    await new Promise((r) => setTimeout(r, 5000));
    const pollResp = await fetch(`${API_BASE}/actor-runs/${runId}?token=${encodeURIComponent(token)}`);
    if (!pollResp.ok) throw new Error(`Apify poll failed HTTP ${pollResp.status}`);
    run = ((await pollResp.json()) as { data?: typeof run }).data;
  }
  if (run?.status !== 'SUCCEEDED') throw new Error(`Apify run ended with status ${run?.status ?? 'unknown'}.`);
  const datasetId = run.defaultDatasetId;
  if (!datasetId) throw new Error('Apify run has no dataset.');

  const itemsResp = await fetch(`${API_BASE}/datasets/${datasetId}/items?token=${encodeURIComponent(token)}&format=json&clean=true`);
  if (!itemsResp.ok) throw new Error(`Apify dataset fetch failed HTTP ${itemsResp.status}`);
  const items = (await itemsResp.json()) as Record<string, unknown>[];
  progress({ stage, label: 'API scan complete', done: true });
  return items;
}

async function runActor(
  inputBody: Record<string, unknown>,
  token: string,
  progress: ProgressFn,
): Promise<Asset[]> {
  const items = await runActorItems(ACTOR_ID, inputBody, token, progress);
  return items.map(mapApifyItem);
}

export async function trackContributorApify(
  input: TrackContributorInput,
  token: string,
  progress: ProgressFn,
): Promise<DataResult> {
  const creatorId = input.creatorId.replace(/\D/g, '');
  progress({ stage: 'apify-track', label: 'Contributor scan (API)…', done: false });
  let assets: Asset[];
  try {
    assets = await runActor(
      {
        creatorIds: [`https://stock.adobe.com/contributor/${creatorId}`],
        sortBy: input.sort === 'most-downloaded' ? 'downloads' : input.sort === 'newest' ? 'newest' : 'relevance',
        maxItems: input.limit > 0 ? input.limit : 0,
        contentTypes: contentTypesFor(input.type),
        aiGenerated: aiGeneratedFor(input.ai),
      },
      token,
      progress,
    );
  } catch (err) {
    throw new Error(`API provider failed: ${errMsg(err)}`);
  }
  progress({ stage: 'apify-track', label: 'Contributor scan (API)', done: true });
  if (input.format && input.format !== 'all') assets = assets.filter((a) => matchesFormat(a, input.format));
  assets = sortContributorAssets(assets, input.sort);
  return {
    source: 'apify',
    assets,
    totalEstimate: assets.length,
    warnings: assets.length === 0 ? ['API provider returned no items for this contributor.'] : [],
    tookMs: 0,
  };
}

export async function keywordResearchApify(
  input: KeywordResearchInput,
  token: string,
  progress: ProgressFn,
): Promise<DataResult> {
  progress({ stage: 'apify-kw', label: 'Keyword scan (API)…', done: false });
  const pool = input.format === 'png' ? 200 : Math.min(200, Math.max(input.count * 3, input.count));
  let assets: Asset[];
  try {
    assets = await runActor(
      {
        searchQueries: [input.keyword],
        sortBy: input.sort === 'newest' ? 'newest' : input.sort === 'relevance' ? 'relevance' : 'downloads',
        maxItems: pool,
        contentTypes: contentTypesFor(input.type),
        aiGenerated: aiGeneratedFor(input.ai),
      },
      token,
      progress,
    );
  } catch (err) {
    throw new Error(`API provider failed: ${errMsg(err)}`);
  }
  progress({ stage: 'apify-kw', label: 'Keyword scan (API)', done: true });
  if (input.format && input.format !== 'all') assets = assets.filter((a) => matchesFormat(a, input.format));
  assets = sortKeywordAssets(assets, input.sort).slice(0, input.count);
  return {
    source: 'apify',
    assets,
    totalEstimate: assets.length,
    warnings: assets.length === 0 ? ['API provider returned no items for this keyword.'] : [],
    tookMs: 0,
  };
}

const TRENDS_ACTOR_ID = 'batuweb~google-trends-scraper';

// Google Trends via Apify actor (user's own token/credit, ~$0.002 per search line that returns data).
// Input: searchTerms lines are "term1, term2, ..." comparisons (max 5 terms — one charged result).
export async function trendsApify(
  terms: string[],
  geo: string,
  timeframe: string,
  token: string,
  progress: ProgressFn,
): Promise<TermTrend[]> {
  let items: Record<string, unknown>[];
  try {
    items = await runActorItems(
      TRENDS_ACTOR_ID,
      {
        searchTerms: [terms.join(', ')],
        geo,
        timeframe,
        gprop: 'web',
        category: 0,
        language: 'en-US',
        includeInterestOverTime: true,
        includeInterestByRegion: true,
        includeRelatedQueries: true,
        includeRelatedTopics: false,
        regionResolution: 'AUTO',
      },
      token,
      progress,
      'apify-trends',
    );
  } catch (err) {
    throw new Error(`Apify Trends provider failed: ${errMsg(err)}`);
  }
  const results = items.filter((i) => i.type === 'result');
  if (results.length === 0) {
    const rateLimited = items.some((i) => String(i.type ?? '').toUpperCase().includes('RATE_LIMITED'));
    throw new Error(rateLimited ? 'Apify Trends actor was rate-limited by Google (free retry record, not charged). Try again later.' : 'Apify Trends actor returned no result for these terms.');
  }
  return results.flatMap(mapApifyTrendItem);
}

// Multi-line variant: ONE Apify run for many comparison lines (much faster than per-batch runs).
// Returns a map from line key (terms joined with ', ') to that line's TermTrend[].
export async function trendsApifyLines(
  lines: string[][],
  geo: string,
  timeframe: string,
  token: string,
  progress: ProgressFn,
): Promise<Map<string, TermTrend[]>> {
  const searchTerms = lines.map((terms) => terms.join(', '));
  let items: Record<string, unknown>[];
  try {
    items = await runActorItems(
      TRENDS_ACTOR_ID,
      {
        searchTerms,
        geo,
        timeframe,
        gprop: 'web',
        category: 0,
        language: 'en-US',
        includeInterestOverTime: true,
        includeInterestByRegion: true,
        includeRelatedQueries: true,
        includeRelatedTopics: false,
        regionResolution: 'AUTO',
      },
      token,
      progress,
      'apify-trends',
    );
  } catch (err) {
    throw new Error(`Apify Trends provider failed: ${errMsg(err)}`);
  }
  const out = new Map<string, TermTrend[]>();
  for (const item of items) {
    if (item.type !== 'result') continue;
    const input = String(item.input ?? '');
    out.set(input, mapApifyTrendItem(item));
  }
  if (out.size === 0) {
    const rateLimited = items.some((i) => String(i.type ?? '').toUpperCase().includes('RATE_LIMITED'));
    throw new Error(rateLimited ? 'Apify Trends actor was rate-limited by Google (not charged). Try again later.' : 'Apify Trends actor returned no results.');
  }
  return out;
}
