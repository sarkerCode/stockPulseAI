import { keywordResearchWithFallback } from './providers/router.ts';
import { trendsApify } from './providers/apify.ts';
import { getTrendsBundleOfficial } from './providers/trendsOfficial.ts';
import { TrendsSession } from './providers/trendsFree.ts';
import { getApiKey, getGoogleKey, getSerpApiKey } from './settings.ts';
import { trendsSerpApi } from './providers/trendsSerpApi.ts';
import { getNicheCache, setNicheCache } from './store.ts';
import {
  BUYER_COUNTRIES,
  MONTH_NAMES,
  SEASONAL_KEYWORDS,
  deltaPct,
  monthlyAverages,
  peakMonth,
  scoreRows,
} from '../shared/trends.ts';
import type {
  AdobeCompetition,
  BestKeywordRow,
  CountryScanInput,
  MonthScanInput,
  NicheResult,
  NicheScanInput,
  ProgressEvent,
  TermTrend,
  TrendBundle,
  TrendSource,
} from '../shared/types.ts';

type ProgressFn = (event: ProgressEvent) => void;

const DAY_MS = 24 * 60 * 60 * 1000;
const BUNDLE_TTL_MS = 24 * 60 * 60 * 1000;
const ADOBE_CACHE_TTL_MS = 7 * DAY_MS;

interface BundleOutcome {
  bundle: TrendBundle;
  warnings: string[];
}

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

interface TrendsSessionHolder {
  current: TrendsSession | null;
}

async function getBundle(
  terms: string[],
  geo: string,
  timeframe: string,
  progress: ProgressFn,
  holder: TrendsSessionHolder,
): Promise<BundleOutcome> {
  const cacheKey = `bundle:${terms.join('|')}|${geo}|${timeframe}`;
  const cacheEntry = getNicheCache(cacheKey);
  const cachedBundle = (cacheEntry?.data as TrendBundle | undefined) ?? null;
  const cachedAt = cacheEntry?.fetchedAt;
  const fresh = cachedBundle && cachedAt && Date.now() - new Date(cachedAt).getTime() < BUNDLE_TTL_MS;
  if (fresh && cachedBundle) {
    return { bundle: cachedBundle, warnings: [] };
  }

  const errors: string[] = [];
  // Provider order (owner decision 2026-12-12): Google alpha (if key) → Apify (if key) →
  // SerpApi (if key) → free direct widget flow → stale cache. Apify fails fast on expired
  // credit / run errors, then SerpApi is tried. Direct window is created lazily only if reached.
  const attempts: { name: string; run: () => Promise<TermTrend[]> }[] = [];
  if (getGoogleKey()) {
    attempts.push({ name: 'official', run: () => getTrendsBundleOfficial(terms, geo, timeframe) });
  }
  const apifyToken = getApiKey();
  if (apifyToken) {
    attempts.push({
      name: 'apify',
      run: async () => {
        const termTrends = await trendsApify(terms, geo, timeframe, apifyToken, progress);
        return termTrends;
      },
    });
  }
  const serpKey = getSerpApiKey();
  if (serpKey) {
    attempts.push({
      name: 'serpapi',
      run: async () => {
        const termTrends = await trendsSerpApi(terms, geo, timeframe, serpKey, progress);
        return termTrends;
      },
    });
  }
  attempts.push({
    name: 'direct',
    run: async () => {
      holder.current ??= new TrendsSession();
      return holder.current.fetchBundle(terms, geo, timeframe);
    },
  });

  for (const attempt of attempts) {
    progress({ stage: 'trends-fetch', label: `Google Trends (${attempt.name}): ${terms.join(', ')}…`, done: false });
    try {
      const termTrends = await attempt.run();
      if (termTrends.length === 0) throw new Error('empty result');
      const bundle: TrendBundle = {
        source: attempt.name as TrendSource,
        geo,
        timeframe,
        terms: termTrends,
        fetchedAt: new Date().toISOString(),
      };
      setNicheCache(cacheKey, bundle);
      progress({ stage: 'trends-fetch', label: `Google Trends (${attempt.name})`, done: true });
      return { bundle, warnings: [] };
    } catch (err) {
      errors.push(`${attempt.name}: ${err instanceof Error ? err.message : String(err)}`);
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

async function enrichAdobe(rows: BestKeywordRow[], progress: ProgressFn, topN = 20): Promise<void> {
  const preliminary = [...rows].sort((a, b) => (b.avgInterest ?? -1) - (a.avgInterest ?? -1) || (b.deltaPct90 ?? -999) - (a.deltaPct90 ?? -999));
  const targets = preliminary.slice(0, topN);
  for (const row of targets) {
    const cacheKey = `adobe:${row.keyword.toLowerCase()}`;
    const cached = getNicheCache(cacheKey);
    if (cached && Date.now() - new Date(cached.fetchedAt).getTime() < ADOBE_CACHE_TTL_MS) {
      row.adobe = cached.data as AdobeCompetition;
      continue;
    }
    progress({ stage: `adobe-${row.keyword}`, label: `Adobe competition: ${row.keyword}…`, done: false });
    try {
      const result = await keywordResearchWithFallback(
        { keyword: row.keyword, type: 'all', ai: 'all', sort: 'most-downloaded', count: 10 },
        () => undefined,
      );
      const assets = result.assets;
      const totalTop = assets.reduce((s, a) => s + (a.downloads ?? 0), 0);
      const byCreator = new Map<string, number>();
      const byCategory = new Map<string, number>();
      for (const a of assets) {
        byCreator.set(a.creatorName, (byCreator.get(a.creatorName) ?? 0) + (a.downloads ?? 0));
        if (a.categoryName) byCategory.set(a.categoryName, (byCategory.get(a.categoryName) ?? 0) + 1);
      }
      const topCategory = [...byCategory.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      const comp: AdobeCompetition = {
        keyword: row.keyword,
        supply: result.totalEstimate,
        topDownloads: assets[0]?.downloads ?? null,
        totalDownloadsTop10: totalTop,
        topCreatorShare: totalTop > 0 ? Math.max(...byCreator.values()) / totalTop : null,
        topCategory,
        aiShare: assets.length ? assets.filter((a) => a.isGenerativeAi === true).length / assets.length : null,
        fetchedAt: new Date().toISOString(),
      };
      setNicheCache(cacheKey, comp);
      row.adobe = comp;
    } catch (err) {
      row.adobe = null;
      progress({ stage: `adobe-${row.keyword}`, label: `Adobe competition failed: ${row.keyword} (${err instanceof Error ? err.message : String(err)})`, done: true });
      continue;
    }
    progress({ stage: `adobe-${row.keyword}`, label: `Adobe competition: ${row.keyword}`, done: true });
  }
}

function buildRow(keyword: string, tt: TermTrend, risingMap: Map<string, { pct: number | null; breakout: boolean }>): BestKeywordRow {
  const rising = risingMap.get(keyword.toLowerCase());
  return {
    rank: 0,
    keyword,
    avgInterest: tt.avgInterest,
    deltaPct90: deltaPct(tt.points, 90),
    risingPct: rising?.pct ?? null,
    breakout: rising?.breakout ?? false,
    peakMonth: peakMonth(tt.points),
    topCountry: tt.regions[0]?.name ?? null,
    points: tt.points,
    adobe: null,
    competition: 'unknown',
    opportunity: null,
    opportunityParts: null,
  };
}

export async function nicheScan(input: NicheScanInput, progress: ProgressFn): Promise<NicheResult> {
  const started = Date.now();
  const seed = input.seed.trim();
  if (!seed) throw new Error('Enter a seed keyword first.');
  const holder: TrendsSessionHolder = { current: null };
  const warnings: string[] = [];
  try {
    const seedOutcome = await getBundle([seed], input.geo, input.timeframe, progress, holder);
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

    const rows: BestKeywordRow[] = [buildRow(seed, seedTrend, risingMap)];
    const seedAvgSolo = seedTrend.avgInterest;
    for (let i = 0; i < candidates.length; i += 4) {
      const batch = candidates.slice(i, i + 4);
      const outcome = await getBundle([seed, ...batch], input.geo, input.timeframe, progress, holder);
      warnings.push(...outcome.warnings);
      const seedInBatch = findTerm(outcome.bundle.terms, seed);
      const scale =
        seedAvgSolo != null && seedAvgSolo > 0 && seedInBatch?.avgInterest != null && seedInBatch.avgInterest > 0
          ? seedAvgSolo / seedInBatch.avgInterest
          : 1;
      for (const keyword of batch) {
        const tt = findTerm(outcome.bundle.terms, keyword);
        if (tt) rows.push(buildRow(keyword, scaledTerm(tt, scale), risingMap));
      }
    }

    if (input.enrichAdobe) await enrichAdobe(rows, progress);
    const scored = scoreRows(rows).slice(0, 50);
    return {
      mode: 'niche',
      source: seedOutcome.bundle.source,
      label: seed,
      rows: scored,
      warnings: [...new Set(warnings)],
      tookMs: Date.now() - started,
    };
  } finally {
    holder.current?.close();
  }
}

async function fetchDailyTrendingRss(geo: string): Promise<string[]> {
  try {
    const resp = await fetch(`https://trends.google.com/trends/trendingsearches/daily/rss?geo=${encodeURIComponent(geo)}`, {
      headers: { 'user-agent': 'StockPulseAI/0.1' },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) return [];
    const text = await resp.text();
    const titles = [...text.matchAll(/<item>[\s\S]*?<title>([^<]+)<\/title>/g)].map((m) => m[1].trim()).filter(Boolean);
    return titles;
  } catch {
    return [];
  }
}

export async function countryTrends(input: CountryScanInput, progress: ProgressFn): Promise<NicheResult> {
  const started = Date.now();
  const geos = input.geos.length ? input.geos : ['US'];
  const holder: TrendsSessionHolder = { current: null };
  const warnings: string[] = [];
  const byKeyword = new Map<string, BestKeywordRow & { countries: string[] }>();
  let mainSource: TrendBundle['source'] = 'direct';
  try {
    for (const geo of geos) {
      const countryName = BUYER_COUNTRIES.find((c) => c.code === geo)?.name ?? geo;
      progress({ stage: `country-${geo}`, label: `${countryName} trends…`, done: false });
      const rssTitles = await fetchDailyTrendingRss(geo);
      if (rssTitles.length >= 5) {
        for (const title of rssTitles.slice(0, 25)) {
          const key = title.toLowerCase();
          const existing = byKeyword.get(key);
          if (existing) {
            if (!existing.countries.includes(countryName)) existing.countries.push(countryName);
          } else {
            byKeyword.set(key, {
              ...buildRow(title, { term: title, avgInterest: null, points: [], regions: [], relatedTop: [], relatedRising: [], trendsUrl: null }, new Map()),
              countries: [countryName],
            });
          }
        }
        progress({ stage: `country-${geo}`, label: `${countryName} trends`, done: true });
        continue;
      }
      // Fallback: score this month's seasonal terms inside this country (one compare batch).
      const month = new Date().getUTCMonth() + 1;
      const terms = SEASONAL_KEYWORDS[month].slice(0, 8);
      try {
        const first = await getBundle(terms.slice(0, 5), geo, 'today 3-m', progress, holder);
        mainSource = first.bundle.source;
        warnings.push(...first.warnings);
        const anchor = terms[0];
        const anchorAvg = findTerm(first.bundle.terms, anchor)?.avgInterest ?? null;
        const mergeTerm = (tt: TermTrend) => {
          const key = tt.term.toLowerCase();
          const existing = byKeyword.get(key);
          const row = buildRow(tt.term, tt, new Map());
          row.topCountry = countryName;
          if (existing) {
            if ((row.avgInterest ?? -1) > (existing.avgInterest ?? -1)) {
              const countries = existing.countries.includes(countryName) ? existing.countries : [...existing.countries, countryName];
              byKeyword.set(key, { ...row, countries });
            } else if (!existing.countries.includes(countryName)) {
              existing.countries.push(countryName);
            }
          } else {
            byKeyword.set(key, { ...row, countries: [countryName] });
          }
        };
        first.bundle.terms.forEach(mergeTerm);
        if (terms.length > 5) {
          const second = await getBundle([anchor, ...terms.slice(5)], geo, 'today 3-m', progress, holder);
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
    holder.current?.close();
  }

  const rows = [...byKeyword.values()].map((r) => ({ ...r, topCountry: r.countries.slice(0, 3).join(', ') }));
  if (input.enrichAdobe) await enrichAdobe(rows, progress);
  const scored = scoreRows(rows).slice(0, 50);
  return {
    mode: 'country',
    source: mainSource,
    label: geos.map((g) => BUYER_COUNTRIES.find((c) => c.code === g)?.name ?? g).join(', '),
    rows: scored,
    warnings: [...new Set(warnings)],
    tookMs: Date.now() - started,
  };
}

export async function monthTrends(input: MonthScanInput, progress: ProgressFn): Promise<NicheResult> {
  const started = Date.now();
  const candidates = SEASONAL_KEYWORDS[input.month] ?? [];
  const holder: TrendsSessionHolder = { current: null };
  const warnings: string[] = [];
  let mainSource: TrendBundle['source'] = 'direct';
  try {
    const anchor = candidates[0];
    const rows: BestKeywordRow[] = [];
    let anchorAvg: number | null = null;
    for (let i = 0; i < candidates.length; i += 4) {
      const isFirst = i === 0;
      const batch = isFirst ? candidates.slice(0, 5) : [anchor, ...candidates.slice(i, i + 4)];
      const outcome = await getBundle(batch, input.geo, 'today 5-y', progress, holder);
      mainSource = outcome.bundle.source;
      warnings.push(...outcome.warnings);
      if (isFirst) anchorAvg = findTerm(outcome.bundle.terms, anchor)?.avgInterest ?? null;
      const anchorInBatch = findTerm(outcome.bundle.terms, anchor)?.avgInterest ?? null;
      const scale = !isFirst && anchorAvg != null && anchorAvg > 0 && anchorInBatch != null && anchorInBatch > 0 ? anchorAvg / anchorInBatch : 1;
      for (const ttRaw of outcome.bundle.terms) {
        if (!isFirst && ttRaw.term.toLowerCase() === anchor.toLowerCase()) continue;
        const tt = scaledTerm(ttRaw, scale);
        const monthAvg = monthlyAverages(tt.points).get(input.month) ?? tt.avgInterest;
        const row = buildRow(tt.term, tt, new Map());
        row.avgInterest = monthAvg;
        rows.push(row);
      }
    }
    rows.sort((a, b) => (b.avgInterest ?? -1) - (a.avgInterest ?? -1));
    if (input.enrichAdobe) await enrichAdobe(rows, progress);
    const scored = scoreRows(rows).slice(0, 50);
    return {
      mode: 'month',
      source: mainSource,
      label: `${MONTH_NAMES[input.month - 1]} seasonal keywords`,
      rows: scored,
      warnings: [...new Set(warnings)],
      tookMs: Date.now() - started,
    };
  } finally {
    holder.current?.close();
  }
}
