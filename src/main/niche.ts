import { trendsApify, trendsApifyLines } from './providers/apify.ts';
import { getTrendsBundleOfficial } from './providers/trendsOfficial.ts';
import { TrendsSession } from './providers/trendsFree.ts';
import { trendsSerpApi } from './providers/trendsSerpApi.ts';
import { getApiKey, getGoogleKey, getSerpApiKey } from './settings.ts';
import { getNicheCache, setNicheCache } from './store.ts';
import {
  BUYER_COUNTRIES,
  MONTH_NAMES,
  SEASONAL_KEYWORDS,
  buyerMeanInterest,
  deltaPct,
  estimateSearchVolume,
  geoLabelFor,
  monthlyAverages,
  peakMonth,
  scoreRows,
} from '../shared/trends.ts';
import type {
  BestKeywordRow,
  CountryScanInput,
  MonthScanInput,
  NicheResult,
  NicheScanInput,
  ProgressEvent,
  TermTrend,
  TrendBundle,
  TrendProviderName,
} from '../shared/types.ts';

type ProgressFn = (event: ProgressEvent) => void;

const DAY_MS = 24 * 60 * 60 * 1000;
const BUNDLE_TTL_MS = 24 * 60 * 60 * 1000;

// Cooperative cancellation: renderer Cancel button sets this; loops check between stages.
let cancelRequested = false;
export function cancelNicheScan(): void {
  cancelRequested = true;
}
function throwIfCancelled(): void {
  if (cancelRequested) throw new Error('Scan cancelled by user.');
}

interface ScanCtx {
  holder: { current: TrendsSession | null };
  failed: Set<string>;
  preferred?: TrendProviderName;
}

interface BundleOutcome {
  bundle: TrendBundle;
  warnings: string[];
}

const COUNTRY_NAMES = new Map(BUYER_COUNTRIES.map((c) => [c.code, c.name]));

function findTerm(terms: TermTrend[], term: string): TermTrend | undefined {
  const lower = term.toLowerCase();
  return terms.find((t) => t.term.toLowerCase() === lower);
}

function scaledTerm(tt: TermTrend, scale: number): TermTrend {
  if (scale === 1) return tt;
  return {
    ...tt,
    avgInterest: tt.avgInterest != null ? Math.round(tt.avgInterest * scale * 10) / 10 : null,
    points: tt.points.map((p) => ({ t: p.t, v: Math.round(p.v * scale * 10) / 10 })),
    regions: tt.regions.map((r) => ({ ...r, value: Math.round(r.value * scale * 10) / 10 })),
  };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, idx: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length) as R[];
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const idx = next++;
      out[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}

// Provider order (owner decision): official (if key) -> Apify (if key) -> SerpApi (if key) -> free direct -> stale cache.
// Failed providers are memoized for the rest of the scan; the first success becomes sticky-preferred.
async function getBundle(
  terms: string[],
  geo: string,
  timeframe: string,
  progress: ProgressFn,
  ctx: ScanCtx,
): Promise<BundleOutcome> {
  throwIfCancelled();
  const cacheKey = `bundle:${terms.join('|')}|${geo}|${timeframe}`;
  const cacheEntry = getNicheCache(cacheKey);
  const cachedBundle = (cacheEntry?.data as TrendBundle | undefined) ?? null;
  const cachedAt = cacheEntry?.fetchedAt;
  if (cachedBundle && cachedAt && Date.now() - new Date(cachedAt).getTime() < BUNDLE_TTL_MS) {
    return { bundle: cachedBundle, warnings: [] };
  }

  const apifyToken = getApiKey();
  const serpKey = getSerpApiKey();
  const canonical: TrendProviderName[] = [];
  if (getGoogleKey()) canonical.push('official');
  if (apifyToken) canonical.push('apify');
  if (serpKey) canonical.push('serpapi');
  canonical.push('direct');
  const order: TrendProviderName[] = [];
  if (ctx.preferred && canonical.includes(ctx.preferred) && !ctx.failed.has(ctx.preferred)) order.push(ctx.preferred);
  for (const name of canonical) {
    if (name !== ctx.preferred && !ctx.failed.has(name)) order.push(name);
  }

  const errors: string[] = [];
  for (const name of order) {
    throwIfCancelled();
    progress({ stage: 'trends-fetch', label: `Google Trends (${name}): ${terms.join(', ')}…`, done: false });
    try {
      let termTrends: TermTrend[];
      if (name === 'official') termTrends = await getTrendsBundleOfficial(terms, geo, timeframe);
      else if (name === 'apify') termTrends = await trendsApify(terms, geo, timeframe, apifyToken as string, progress);
      else if (name === 'serpapi') termTrends = await trendsSerpApi(terms, geo, timeframe, serpKey as string, progress);
      else {
        ctx.holder.current ??= new TrendsSession();
        termTrends = await ctx.holder.current.fetchBundle(terms, geo, timeframe);
      }
      if (termTrends.length === 0) throw new Error('empty result');
      const bundle: TrendBundle = { source: name, geo, timeframe, terms: termTrends, fetchedAt: new Date().toISOString() };
      setNicheCache(cacheKey, bundle);
      ctx.preferred = name;
      progress({ stage: 'trends-fetch', label: `Google Trends (${name})`, done: true });
      return { bundle, warnings: [] };
    } catch (err) {
      ctx.failed.add(name);
      errors.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (cachedBundle) {
    return {
      bundle: cachedBundle,
      warnings: [`Live Google Trends unavailable (${errors.join('; ')}). Showing cached data from ${cachedAt ?? 'earlier'}.`],
    };
  }
  throw new Error(
    `Google Trends is not answering right now (${errors.join('; ') || 'no provider available'}). Try again later — or add an API key in Settings.`,
  );
}

function buildRow(
  keyword: string,
  tt: TermTrend,
  risingMap: Map<string, { pct: number | null; breakout: boolean }>,
  geos: string[],
): BestKeywordRow {
  const rising = risingMap.get(keyword.toLowerCase());
  const multi = geos.length >= 2;
  const buyer = multi ? buyerMeanInterest(tt.regions, geos) : { mean: null, topName: null };
  return {
    rank: 0,
    keyword,
    searchVolume: null,
    volumeKind: null,
    avgInterest: multi && buyer.mean != null ? Math.round(buyer.mean * 10) / 10 : tt.avgInterest,
    deltaPct90: deltaPct(tt.points, 90),
    risingPct: rising?.pct ?? null,
    breakout: rising?.breakout ?? false,
    peakMonth: peakMonth(tt.points),
    topCountry: multi && buyer.topName ? buyer.topName : (tt.regions[0]?.name ?? null),
    points: tt.points,
    adobe: null,
    competition: 'unknown',
    opportunity: null,
    opportunityParts: null,
  };
}

function applyEstimatedVolumes(rows: BestKeywordRow[], geos: string[]): void {
  for (const row of rows) {
    if (row.volumeKind === 'rss-traffic') continue;
    row.searchVolume = estimateSearchVolume(row.avgInterest, geos);
    row.volumeKind = row.searchVolume != null ? 'estimate' : null;
  }
}

function bundleGeoFor(geos: string[]): string {
  return geos.length === 1 ? geos[0] : '';
}

export async function nicheScan(input: NicheScanInput, progress: ProgressFn): Promise<NicheResult> {
  const started = Date.now();
  cancelRequested = false;
  const seed = input.seed.trim();
  if (!seed) throw new Error('Enter a seed keyword first.');
  const geos = input.geos ?? [];
  const bundleGeo = bundleGeoFor(geos);
  const ctx: ScanCtx = { holder: { current: null }, failed: new Set() };
  const warnings: string[] = [];
  try {
    const seedOutcome = await getBundle([seed], bundleGeo, input.timeframe, progress, ctx);
    warnings.push(...seedOutcome.warnings);
    const seedTrend = findTerm(seedOutcome.bundle.terms, seed) ?? seedOutcome.bundle.terms[0];
    if (!seedTrend) throw new Error('Google Trends returned no data for this seed keyword.');

    const risingMap = new Map<string, { pct: number | null; breakout: boolean }>();
    for (const r of seedTrend.relatedRising) risingMap.set(r.query.toLowerCase(), { pct: r.pct, breakout: r.breakout });

    const candidates: string[] = [];
    const seen = new Set([seed.toLowerCase()]);
    for (const r of [...seedTrend.relatedTop.slice(0, 12), ...seedTrend.relatedRising.slice(0, 12)]) {
      const key = r.query.toLowerCase();
      if (!seen.has(key) && r.query.trim()) {
        seen.add(key);
        candidates.push(r.query);
      }
    }

    const rows: BestKeywordRow[] = [buildRow(seed, seedTrend, risingMap, geos)];
    const seedAvgSolo = seedTrend.avgInterest;
    const batches: string[][] = [];
    for (let i = 0; i < candidates.length; i += 4) batches.push(candidates.slice(i, i + 4));

    const appendBatch = (batch: string[], batchTerms: TermTrend[]) => {
      const seedInBatch = findTerm(batchTerms, seed);
      const scale =
        seedAvgSolo != null && seedAvgSolo > 0 && seedInBatch?.avgInterest != null && seedInBatch.avgInterest > 0
          ? seedAvgSolo / seedInBatch.avgInterest
          : 1;
      for (const keyword of batch) {
        const tt = findTerm(batchTerms, keyword);
        if (tt) rows.push(buildRow(keyword, scaledTerm(tt, scale), risingMap, geos));
      }
    };

    const apifyToken = getApiKey();
    if (seedOutcome.bundle.source === 'apify' && apifyToken && batches.length > 0) {
      // ONE Apify run for all batch lines instead of one run per batch.
      throwIfCancelled();
      const lines = batches.map((b) => [seed, ...b]);
      const byLine = await trendsApifyLines(lines, bundleGeo, input.timeframe, apifyToken, progress);
      batches.forEach((batch, i) => {
        const key = lines[i].join(', ');
        const terms = byLine.get(key) ?? [];
        if (terms.length) appendBatch(batch, terms);
      });
    } else if (seedOutcome.bundle.source === 'serpapi' || seedOutcome.bundle.source === 'official') {
      const outcomes = await mapLimit(batches, 3, async (batch) => {
        throwIfCancelled();
        return getBundle([seed, ...batch], bundleGeo, input.timeframe, progress, ctx);
      });
      outcomes.forEach((outcome, i) => {
        warnings.push(...outcome.warnings);
        appendBatch(batches[i], outcome.bundle.terms);
      });
    } else {
      for (const batch of batches) {
        throwIfCancelled();
        const outcome = await getBundle([seed, ...batch], bundleGeo, input.timeframe, progress, ctx);
        warnings.push(...outcome.warnings);
        appendBatch(batch, outcome.bundle.terms);
      }
    }

    applyEstimatedVolumes(rows, geos);
    const scored = scoreRows(rows).slice(0, 50);
    return {
      mode: 'niche',
      source: seedOutcome.bundle.source,
      label: seed,
      geoLabel: geoLabelFor(geos, COUNTRY_NAMES),
      rows: scored,
      warnings: [...new Set(warnings)],
      tookMs: Date.now() - started,
    };
  } finally {
    ctx.holder.current?.close();
  }
}

function parseTrafficMin(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d+(?:\.\d+)?)\s*([KM])?\+?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  const mult = m[2]?.toUpperCase() === 'M' ? 1_000_000 : m[2]?.toUpperCase() === 'K' ? 1_000 : 1;
  return Math.round(n * mult);
}

async function fetchDailyTrendingRss(geo: string): Promise<{ title: string; volumeMin: number | null }[]> {
  try {
    const resp = await fetch(`https://trends.google.com/trends/trendingsearches/daily/rss?geo=${encodeURIComponent(geo)}`, {
      headers: { 'user-agent': 'StockPulseAI/0.1' },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) return [];
    const text = await resp.text();
    const out: { title: string; volumeMin: number | null }[] = [];
    for (const m of text.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const block = m[1];
      const title = block.match(/<title>([^<]+)<\/title>/)?.[1]?.trim();
      if (!title) continue;
      const traffic = block.match(/approx_traffic>([^<]+)</)?.[1];
      out.push({ title, volumeMin: parseTrafficMin(traffic) });
    }
    return out;
  } catch {
    return [];
  }
}

export async function countryTrends(input: CountryScanInput, progress: ProgressFn): Promise<NicheResult> {
  const started = Date.now();
  cancelRequested = false;
  const geos = input.geos.length ? input.geos : ['US'];
  const ctx: ScanCtx = { holder: { current: null }, failed: new Set() };
  const warnings: string[] = [];
  const byKeyword = new Map<string, BestKeywordRow & { countries: string[] }>();
  let mainSource: TrendBundle['source'] = 'direct';
  try {
    // RSS per country in parallel (fast, no browser).
    const rssByGeo = new Map<string, { title: string; volumeMin: number | null }[]>();
    await Promise.all(
      geos.map(async (geo) => {
        rssByGeo.set(geo, await fetchDailyTrendingRss(geo));
      }),
    );

    for (const geo of geos) {
      throwIfCancelled();
      const countryName = COUNTRY_NAMES.get(geo) ?? geo;
      progress({ stage: `country-${geo}`, label: `${countryName} trends…`, done: false });
      const rssTitles = rssByGeo.get(geo) ?? [];
      if (rssTitles.length >= 5) {
        for (const entry of rssTitles.slice(0, 25)) {
          const title = entry.title;
          const key = title.toLowerCase();
          const existing = byKeyword.get(key);
          if (existing) {
            if (!existing.countries.includes(countryName)) existing.countries.push(countryName);
            if (existing.volumeKind !== 'rss-traffic' && entry.volumeMin != null) {
              existing.searchVolume = entry.volumeMin;
              existing.volumeKind = 'rss-traffic';
            }
          } else {
            byKeyword.set(key, {
              ...buildRow(title, { term: title, avgInterest: null, points: [], regions: [], relatedTop: [], relatedRising: [], trendsUrl: null }, new Map(), [geo]),
              searchVolume: entry.volumeMin,
              volumeKind: entry.volumeMin != null ? 'rss-traffic' : null,
              countries: [countryName],
            });
          }
        }
        progress({ stage: `country-${geo}`, label: `${countryName} trends`, done: true });
        continue;
      }
      // Fallback: score this month's seasonal terms inside this country.
      const month = new Date().getUTCMonth() + 1;
      const terms = SEASONAL_KEYWORDS[month].slice(0, 8);
      try {
        const first = await getBundle(terms.slice(0, 5), geo, 'today 3-m', progress, ctx);
        mainSource = first.bundle.source;
        warnings.push(...first.warnings);
        const anchor = terms[0];
        const anchorAvg = findTerm(first.bundle.terms, anchor)?.avgInterest ?? null;
        const mergeTerm = (tt: TermTrend) => {
          const key = tt.term.toLowerCase();
          const existing = byKeyword.get(key);
          const row = buildRow(tt.term, tt, new Map(), [geo]);
          if (existing) {
            const countries = existing.countries.includes(countryName) ? existing.countries : [...existing.countries, countryName];
            if ((row.avgInterest ?? -1) > (existing.avgInterest ?? -1)) {
              const merged = { ...row, countries };
              if (existing.volumeKind === 'rss-traffic') {
                merged.searchVolume = existing.searchVolume;
                merged.volumeKind = existing.volumeKind;
              }
              byKeyword.set(key, merged);
            } else existing.countries = countries;
          } else {
            byKeyword.set(key, { ...row, countries: [countryName] });
          }
        };
        first.bundle.terms.forEach(mergeTerm);
        if (terms.length > 5) {
          const second = await getBundle([anchor, ...terms.slice(5)], geo, 'today 3-m', progress, ctx);
          warnings.push(...second.warnings);
          const anchorInSecond = findTerm(second.bundle.terms, anchor)?.avgInterest ?? null;
          const scale = anchorAvg != null && anchorAvg > 0 && anchorInSecond != null && anchorInSecond > 0 ? anchorAvg / anchorInSecond : 1;
          for (const tt of second.bundle.terms) {
            if (tt.term.toLowerCase() === anchor.toLowerCase()) continue;
            mergeTerm(scaledTerm(tt, scale));
          }
        }
      } catch (err) {
        warnings.push(`${countryName}: ${err instanceof Error ? err.message : String(err)}`);
      }
      progress({ stage: `country-${geo}`, label: `${countryName} trends`, done: true });
    }
  } finally {
    ctx.holder.current?.close();
  }

  const rows = [...byKeyword.values()].map((r) => ({ ...r, topCountry: r.countries.slice(0, 3).join(', ') + (r.countries.length > 3 ? ` +${r.countries.length - 3}` : '') }));
  const scored = scoreRows(rows).slice(0, 50);
  return {
    mode: 'country',
    source: mainSource,
    label: geos.map((g) => COUNTRY_NAMES.get(g) ?? g).join(', '),
    geoLabel: geoLabelFor(geos, COUNTRY_NAMES),
    rows: scored,
    warnings: [...new Set(warnings)],
    tookMs: Date.now() - started,
  };
}

export async function monthTrends(input: MonthScanInput, progress: ProgressFn): Promise<NicheResult> {
  const started = Date.now();
  cancelRequested = false;
  const geos = input.geos ?? [];
  const bundleGeo = bundleGeoFor(geos);
  const candidates = SEASONAL_KEYWORDS[input.month] ?? [];
  const ctx: ScanCtx = { holder: { current: null }, failed: new Set() };
  const warnings: string[] = [];
  let mainSource: TrendBundle['source'] = 'direct';
  const rows: BestKeywordRow[] = [];
  try {
    const anchor = candidates[0];
    let anchorAvg: number | null = null;
    const appendBatch = (batchTerms: TermTrend[], isFirst: boolean) => {
      const anchorInBatch = findTerm(batchTerms, anchor)?.avgInterest ?? null;
      const scale =
        !isFirst && anchorAvg != null && anchorAvg > 0 && anchorInBatch != null && anchorInBatch > 0 ? anchorAvg / anchorInBatch : 1;
      for (const ttRaw of batchTerms) {
        if (!isFirst && ttRaw.term.toLowerCase() === anchor.toLowerCase()) continue;
        const tt = scaledTerm(ttRaw, scale);
        const monthAvg = monthlyAverages(tt.points).get(input.month) ?? tt.avgInterest;
        const row = buildRow(tt.term, tt, new Map(), geos);
        row.avgInterest = monthAvg;
        rows.push(row);
      }
      if (isFirst) anchorAvg = findTerm(batchTerms, anchor)?.avgInterest ?? null;
    };

    const firstBatch = candidates.slice(0, 5);
    const firstOutcome = await getBundle(firstBatch, bundleGeo, 'today 5-y', progress, ctx);
    mainSource = firstOutcome.bundle.source;
    warnings.push(...firstOutcome.warnings);
    appendBatch(firstOutcome.bundle.terms, true);

    const restBatches: string[][] = [];
    for (let i = 5; i < candidates.length; i += 4) restBatches.push(candidates.slice(i, i + 4));

    const apifyToken = getApiKey();
    if (restBatches.length > 0 && firstOutcome.bundle.source === 'apify' && apifyToken) {
      throwIfCancelled();
      const lines = restBatches.map((b) => [anchor, ...b]);
      const byLine = await trendsApifyLines(lines, bundleGeo, 'today 5-y', apifyToken, progress);
      restBatches.forEach((batch, i) => {
        const terms = byLine.get(lines[i].join(', ')) ?? [];
        if (terms.length) appendBatch(terms, false);
      });
    } else if (restBatches.length > 0) {
      const concurrency = firstOutcome.bundle.source === 'direct' ? 1 : 3;
      const outcomes = await mapLimit(restBatches, concurrency, async (batch) => {
        throwIfCancelled();
        return getBundle([anchor, ...batch], bundleGeo, 'today 5-y', progress, ctx);
      });
      outcomes.forEach((outcome) => {
        warnings.push(...outcome.warnings);
        appendBatch(outcome.bundle.terms, false);
      });
    }
  } finally {
    ctx.holder.current?.close();
  }

  const scored = scoreRows(rows).slice(0, 50);
  return {
    mode: 'month',
    source: mainSource,
    label: `${MONTH_NAMES[input.month - 1]} seasonal keywords`,
    geoLabel: geoLabelFor(geos, COUNTRY_NAMES),
    rows: scored,
    warnings: [...new Set(warnings)],
    tookMs: Date.now() - started,
  };
}
