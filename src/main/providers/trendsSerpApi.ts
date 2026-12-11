import { parseSerpApiGeoMap, parseSerpApiRelated, parseSerpApiTimeline } from '../../shared/trends.ts';
import type { ProgressEvent, TermTrend } from '../../shared/types.ts';

type ProgressFn = (event: ProgressEvent) => void;

// SerpApi Google Trends provider (user's own SerpApi key, free tier = 100 searches/month).
// NOTE: a SerpApi key does NOT work in the Apify field and vice versa — separate keys/settings.
// Docs: https://serpapi.com/google-trends-api — data_type TIMESERIES (compare ≤5 terms),
// GEO_MAP (multi-term compared breakdown), GEO_MAP_0 (single), RELATED_QUERIES (single only).
// One bundle therefore uses up to 3 searches; results are cached 24h by the niche router.
async function serpGet(params: Record<string, string>, key: string): Promise<Record<string, unknown>> {
  const qs = new URLSearchParams({ engine: 'google_trends', api_key: key, output: 'json', ...params });
  const resp = await fetch(`https://serpapi.com/search?${qs.toString()}`);
  const text = await resp.text();
  if (!resp.ok) throw new Error(`SerpApi HTTP ${resp.status}: ${text.slice(0, 300)}`);
  const json = JSON.parse(text) as Record<string, unknown>;
  if (typeof json.error === 'string' && json.error) throw new Error(`SerpApi: ${json.error}`);
  return json;
}

export async function trendsSerpApi(
  terms: string[],
  geo: string,
  timeframe: string,
  key: string,
  progress: ProgressFn,
): Promise<TermTrend[]> {
  progress({ stage: 'serpapi-trends', label: `Google Trends via SerpApi: ${terms.join(', ')}…`, done: false });
  const baseParams: Record<string, string> = { q: terms.join(','), date: timeframe };
  if (geo) baseParams.geo = geo;

  const timeseries = await serpGet({ ...baseParams, data_type: 'TIMESERIES' }, key);
  const timelineByTerm = parseSerpApiTimeline(timeseries, terms);

  let geoByTerm = new Map<string, { code: string; name: string; value: number }[]>();
  try {
    const geoJson = await serpGet(
      { ...baseParams, data_type: terms.length > 1 ? 'GEO_MAP' : 'GEO_MAP_0' },
      key,
    );
    geoByTerm = parseSerpApiGeoMap(geoJson, terms);
  } catch {
    // Regions are optional enrichment — timeline alone is still useful.
  }

  let related = { top: [] as TermTrend['relatedTop'], rising: [] as TermTrend['relatedRising'] };
  if (terms.length === 1) {
    try {
      const relParams: Record<string, string> = { q: terms[0] ?? '', date: timeframe, data_type: 'RELATED_QUERIES' };
      if (geo) relParams.geo = geo;
      const relJson = await serpGet(relParams, key);
      related = parseSerpApiRelated(relJson);
    } catch {
      // Related queries optional.
    }
  }

  progress({ stage: 'serpapi-trends', label: `Google Trends via SerpApi: ${terms.join(', ')}`, done: true });
  return terms.map((term) => {
    const points = timelineByTerm.get(term) ?? [];
    return {
      term,
      avgInterest: points.length ? points.reduce((s, p) => s + p.v, 0) / points.length : null,
      points,
      regions: geoByTerm.get(term) ?? [],
      relatedTop: terms.length === 1 ? related.top : [],
      relatedRising: terms.length === 1 ? related.rising : [],
      trendsUrl: `https://trends.google.com/trends/explore?q=${terms.map(encodeURIComponent).join(',')}&geo=${geo}&date=${encodeURIComponent(timeframe)}`,
    };
  });
}
