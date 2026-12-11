// Niche Research scoring + reference data. Pure, erasable types only (node --test friendly).
// Google Trends values are RELATIVE interest (0-100 per comparison request), never absolute volume.
import type { BestKeywordRow, RelatedQuery, TermTrend } from './types.ts';

export const BUYER_COUNTRIES: { code: string; name: string }[] = [
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'IT', name: 'Italy' },
  { code: 'ES', name: 'Spain' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'JP', name: 'Japan' },
  { code: 'IN', name: 'India' },
  { code: 'BR', name: 'Brazil' },
  { code: 'MX', name: 'Mexico' },
  { code: 'KR', name: 'South Korea' },
  { code: 'BD', name: 'Bangladesh' },
];

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// Seasonal candidate keywords per month (events/holidays/seasons buyers search for).
export const SEASONAL_KEYWORDS: Record<number, string[]> = {
  1: ['new year resolution', 'winter sale', 'valentines day', 'lunar new year', 'snow', 'fitness workout', 'healthy diet', 'winter fashion', 'cozy home', 'hot chocolate', 'ski', 'ice skating', 'planner calendar', 'business goals', 'january sale'],
  2: ["valentine's day", 'love', 'romance', 'hearts', 'roses', 'chocolate', 'wedding', 'galentine', 'winter', 'snow day', "presidents' day", 'carnival', 'chinese new year', 'couples', 'self love'],
  3: ["st patrick's day", 'easter', 'spring', "mother's day", "women's day", 'spring cleaning', 'garden', 'flowers', 'pastel', 'bunny', 'egg hunt', 'allergy season', 'spring fashion', 'rain', 'spring break'],
  4: ['easter', 'spring', 'earth day', 'april fools', 'picnic', 'garden flowers', 'spring wedding', 'baseball', 'cycling', 'outdoor living', 'pastel decor', 'cherry blossom', 'marathon', 'spring cleaning', 'rainy day'],
  5: ["mother's day", 'wedding', 'summer', 'memorial day', 'graduation', 'garden', 'flowers', 'picnic', 'travel planning', 'bbq', 'spring fashion', 'teacher appreciation', "nurses' day", 'cinco de mayo', 'beach'],
  6: ["father's day", 'summer', 'pride', 'summer wedding', 'beach', 'vacation', 'ice cream', 'sunglasses', 'summer solstice', 'graduation', 'bbq party', 'travel', 'ocean', 'watermelon', 'camping'],
  7: ['independence day', 'summer vacation', 'beach', 'bbq', 'fireworks', 'swimming', 'camping', 'travel', 'ice cream', 'summer sale', 'road trip', 'watermelon', 'outdoor party', 'heat wave', 'summer fashion'],
  8: ['back to school', 'summer', 'beach', 'vacation', 'wedding', 'bbq', 'labor day', 'school supplies', 'teacher', 'autumn decor', 'summer sale', 'camping', 'hiking', 'hurricane season', 'late summer'],
  9: ['back to school', 'fall autumn', 'halloween', 'thanksgiving canada', 'labor day', 'football', 'pumpkin spice', 'sweater weather', 'fall wedding', 'school', 'halloween decor', 'harvest', 'autumn leaves', 'cozy fall', 'college'],
  10: ['halloween', 'fall autumn', 'pumpkin', 'spooky', 'costumes', 'horror', 'autumn leaves', 'diwali', 'fall wedding', 'cozy', 'harvest festival', 'sweater', 'halloween party', 'candy', 'thanksgiving'],
  11: ['christmas', 'thanksgiving', 'black friday', 'cyber monday', 'diwali', 'remembrance day', 'fall', 'winter preparation', 'gift ideas', 'holiday decor', 'thanksgiving dinner', 'sale', 'christmas shopping', 'cozy winter', 'autumn'],
  12: ['christmas', 'new year', 'winter', 'holiday', 'santa', 'snow', 'gift wrapping', 'christmas tree', "new year's eve", 'winter sale', 'ski vacation', 'cozy winter', 'holiday party', 'xmas', 'festive'],
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Mean interest across selected country codes from a term's region breakdown.
// Region codes may be sub-regions ('US-CA') — a code matches its country prefix.
export function buyerMeanInterest(
  regions: { code: string; name: string; value: number }[],
  geos: string[],
): { mean: number | null; topName: string | null } {
  if (geos.length === 0 || regions.length === 0) return { mean: null, topName: null };
  const selected = regions.filter((r) => geos.some((g) => r.code === g || r.code.startsWith(`${g}-`)));
  if (selected.length === 0) return { mean: null, topName: null };
  const sorted = [...selected].sort((a, b) => b.value - a.value);
  return { mean: selected.reduce((s, r) => s + r.value, 0) / selected.length, topName: sorted[0].name };
}

export function geoLabelFor(geos: string[], countryNames: Map<string, string>): string {
  if (geos.length === 0) return 'Worldwide';
  if (geos.length === 1) return countryNames.get(geos[0]) ?? geos[0];
  const names = geos.map((g) => countryNames.get(g) ?? g);
  return geos.length >= 15 ? `All ${geos.length} buyer countries` : names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3} more` : '');
}

// Rough monthly-search anchor volumes for a term at interest=100, by country (order-of-magnitude only).
// Google Trends publishes no absolute volume; estimates are labelled "~" in the UI.
const GEO_BASE_VOLUME: Record<string, number> = {
  US: 10_000_000, IN: 8_000_000, BR: 5_000_000, JP: 4_000_000, DE: 3_000_000, GB: 2_500_000,
  FR: 2_500_000, MX: 2_000_000, BD: 2_000_000, KR: 1_500_000, CA: 1_500_000, AU: 1_200_000,
  ES: 1_500_000, IT: 1_500_000, NL: 800_000,
};
const WORLDWIDE_BASE_VOLUME = 25_000_000;

export function estimateSearchVolume(avgInterest: number | null, geos: string[]): number | null {
  if (avgInterest == null || avgInterest <= 0) return null;
  let base: number;
  if (geos.length === 0) base = WORLDWIDE_BASE_VOLUME;
  else if (geos.length === 1) base = GEO_BASE_VOLUME[geos[0]] ?? 1_000_000;
  else base = Math.min(WORLDWIDE_BASE_VOLUME, geos.reduce((s, g) => s + (GEO_BASE_VOLUME[g] ?? 1_000_000), 0));
  return Math.round((avgInterest / 100) * base);
}

export function formatVolume(n: number | null, kind: 'rss-traffic' | 'estimate' | null | undefined): string {
  if (n == null) return '—';
  const fmt = (v: number): string => {
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    if (v >= 1_000) return `${Math.round(v / 1_000)}K`;
    return String(v);
  };
  return kind === 'rss-traffic' ? `${fmt(n)}+` : `~${fmt(n)}`;
}

export function clamp01to100(n: number): number {
  return Math.max(0, Math.min(100, n));
}

// Parse Apify/Trends rising formatted values: "Breakout", "+250%", "250%" etc.
export function parseRisingValue(formatted: string | null | undefined): { pct: number | null; breakout: boolean } {
  if (!formatted) return { pct: null, breakout: false };
  const t = formatted.trim().toLowerCase();
  if (t.includes('breakout')) return { pct: null, breakout: true };
  const m = t.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*%/);
  return { pct: m ? Number(m[1]) : null, breakout: false };
}

export function risingScore(risingPct: number | null, breakout: boolean): number {
  if (breakout) return 100;
  if (risingPct == null) return 0;
  return clamp01to100(risingPct / 5); // +250% -> 50, +500% -> 100
}

// ---- Provider item mappers (pure, fixture-tested) ----

function lookupKey(obj: Record<string, unknown>, term: string): string | undefined {
  if (term in obj) return term;
  const lower = term.toLowerCase();
  return Object.keys(obj).find((k) => k.toLowerCase() === lower);
}

// Map one Apify google-trends actor result item (batuweb/google-trends-scraper) to TermTrend[].
export function mapApifyTrendItem(item: Record<string, unknown>): TermTrend[] {
  const terms: string[] = Array.isArray(item.terms) ? item.terms.map((t) => String(t)) : [];
  const pointsRaw = ((item.interestOverTime as Record<string, unknown> | undefined)?.points as Array<Record<string, unknown>>) ?? [];
  const avgObj = (item.averageInterest as Record<string, unknown> | undefined) ?? {};
  const regionsRaw = ((item.interestByRegion as Record<string, unknown> | undefined)?.regions as Array<Record<string, unknown>>) ?? [];
  const relatedObj = (item.relatedQueries as Record<string, unknown> | undefined) ?? {};

  const mapRelated = (list: unknown, rising: boolean): RelatedQuery[] => {
    if (!Array.isArray(list)) return [];
    return list.map((entry) => {
      const e = entry as Record<string, unknown>;
      const formatted = typeof e.formattedValue === 'string' ? e.formattedValue : null;
      const parsed = rising ? parseRisingValue(formatted) : { pct: null, breakout: false };
      return {
        query: String(e.query ?? ''),
        value: typeof e.value === 'number' ? e.value : null,
        rising,
        breakout: parsed.breakout,
        pct: parsed.pct,
      };
    });
  };

  return terms.map((term) => {
    const points = pointsRaw
      .map((p) => {
        const values = (p.values as Record<string, unknown> | undefined) ?? {};
        const key = lookupKey(values, term);
        const v = key != null ? Number(values[key]) : NaN;
        const t = Date.parse(String(p.date ?? ''));
        return { t, v };
      })
      .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
    const regions = regionsRaw
      .map((r) => {
        const values = (r.values as Record<string, unknown> | undefined) ?? {};
        const key = lookupKey(values, term);
        return { code: String(r.geoCode ?? ''), name: String(r.geoName ?? r.geoCode ?? ''), value: key != null ? Number(values[key]) : NaN };
      })
      .filter((r) => Number.isFinite(r.value))
      .sort((a, b) => b.value - a.value)
      .slice(0, 15);
    const relKey = lookupKey(relatedObj, term);
    const rel = (relKey != null ? (relatedObj[relKey] as Record<string, unknown>) : {}) ?? {};
    const avgKey = lookupKey(avgObj, term);
    return {
      term,
      avgInterest: avgKey != null && typeof avgObj[avgKey] === 'number' ? (avgObj[avgKey] as number) : points.length ? points.reduce((s, p) => s + p.v, 0) / points.length : null,
      points,
      regions,
      relatedTop: mapRelated(rel.top, false),
      relatedRising: mapRelated(rel.rising, true),
      trendsUrl: typeof item.trendsUrl === 'string' ? item.trendsUrl : null,
    };
  });
}

// Parse a Trends widget timelineData array into per-term points (values are parallel arrays).
export function parseWidgetTimeline(
  timeline: Array<{ time?: string; value?: unknown }>,
  terms: string[],
): { term: string; points: { t: number; v: number }[] }[] {
  return terms.map((term, idx) => ({
    term,
    points: timeline
      .map((row) => {
        const t = Date.parse(String(row.time ?? ''));
        const raw = Array.isArray(row.value) ? row.value[idx] : row.value;
        return { t, v: Number(raw) };
      })
      .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v)),
  }));
}

// ---- SerpApi Google Trends parsers (pure, fixture-tested) ----
// TIMESERIES response: interest_over_time.timeline_data[] = {date, timestamp, values:[{query, extracted_value}]}
// GEO_MAP / GEO_MAP_0 response: interest_by_region.geo_map_data[] = {geo, geo_name, extracted_value}
//   or compared entries with values:[{query, extracted_value}].
// RELATED_QUERIES response: related_queries.{rising,top}[] = {query, value, extracted_value}

export function parseSerpApiTimeline(json: Record<string, unknown>, terms: string[]): Map<string, { t: number; v: number }[]> {
  const timeline = ((json.interest_over_time as Record<string, unknown> | undefined)?.timeline_data as Array<Record<string, unknown>>) ?? [];
  const out = new Map<string, { t: number; v: number }[]>();
  for (const term of terms) out.set(term, []);
  for (const row of timeline) {
    const t = row.timestamp != null ? Number(row.timestamp) * 1000 : Date.parse(String(row.date ?? ''));
    if (!Number.isFinite(t)) continue;
    const values = (row.values as Array<Record<string, unknown>>) ?? [];
    for (const entry of values) {
      const q = String(entry.query ?? '');
      const found = terms.find((term) => term.toLowerCase() === q.toLowerCase());
      if (!found) continue;
      const v = typeof entry.extracted_value === 'number' ? entry.extracted_value : Number(entry.value);
      if (Number.isFinite(v)) out.get(found)?.push({ t, v });
    }
  }
  return out;
}

export function parseSerpApiGeoMap(json: Record<string, unknown>, terms: string[]): Map<string, { code: string; name: string; value: number }[]> {
  const geoData = ((json.interest_by_region as Record<string, unknown> | undefined)?.geo_map_data as Array<Record<string, unknown>>) ??
    (json.geo_map_data as Array<Record<string, unknown>>) ?? [];
  const out = new Map<string, { code: string; name: string; value: number }[]>();
  for (const term of terms) out.set(term, []);
  for (const entry of geoData) {
    const code = String(entry.geo ?? entry.geo_code ?? '');
    const name = String(entry.geo_name ?? entry.name ?? entry.geo ?? '');
    const values = entry.values as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(values) && values.length > 0) {
      for (const v of values) {
        const q = String(v.query ?? '');
        const found = terms.find((term) => term.toLowerCase() === q.toLowerCase());
        const num = typeof v.extracted_value === 'number' ? v.extracted_value : Number(v.value);
        if (found && Number.isFinite(num)) out.get(found)?.push({ code, name, value: num });
      }
    } else if (terms.length === 1) {
      const num = typeof entry.extracted_value === 'number' ? entry.extracted_value : Number(entry.value);
      if (Number.isFinite(num)) out.get(terms[0])?.push({ code, name, value: num });
    }
  }
  for (const list of out.values()) list.sort((a, b) => b.value - a.value);
  return out;
}

export function parseSerpApiRelated(json: Record<string, unknown>): { top: RelatedQuery[]; rising: RelatedQuery[] } {
  const rel = (json.related_queries as Record<string, unknown> | undefined) ?? {};
  const mapList = (list: unknown, rising: boolean): RelatedQuery[] => {
    if (!Array.isArray(list)) return [];
    return list.map((entry) => {
      const e = entry as Record<string, unknown>;
      const rawValue = e.value;
      const parsed = rising ? parseRisingValue(typeof rawValue === 'string' ? rawValue : null) : { pct: null, breakout: false };
      return {
        query: String(e.query ?? ''),
        value: typeof e.extracted_value === 'number' ? e.extracted_value : null,
        rising,
        breakout: parsed.breakout,
        pct: parsed.pct,
      };
    });
  };
  return { top: mapList(rel.top, false), rising: mapList(rel.rising, true) };
}

// Percent change of average interest: last windowDays vs the window before it (from the series end).
export function deltaPct(points: { t: number; v: number }[], windowDays = 90): number | null {
  if (points.length < 4) return null;
  const end = points[points.length - 1].t;
  const avg = (from: number, to: number) => {
    const inWindow = points.filter((p) => p.t > from && p.t <= to);
    if (inWindow.length === 0) return null;
    return inWindow.reduce((s, p) => s + p.v, 0) / inWindow.length;
  };
  const current = avg(end - windowDays * DAY_MS, end);
  const previous = avg(end - windowDays * 2 * DAY_MS, end - windowDays * DAY_MS);
  if (current == null || previous == null || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function monthlyAverages(points: { t: number; v: number }[]): Map<number, number> {
  const sums = new Map<number, { sum: number; count: number }>();
  for (const p of points) {
    const month = new Date(p.t).getUTCMonth() + 1;
    const cur = sums.get(month) ?? { sum: 0, count: 0 };
    cur.sum += p.v;
    cur.count++;
    sums.set(month, cur);
  }
  const out = new Map<number, number>();
  for (const [month, { sum, count }] of sums) out.set(month, sum / count);
  return out;
}

export function peakMonth(points: { t: number; v: number }[]): number | null {
  const avgs = monthlyAverages(points);
  let best: number | null = null;
  let bestVal = -Infinity;
  for (const [month, avg] of avgs) {
    if (avg > bestVal) {
      bestVal = avg;
      best = month;
    }
  }
  return best;
}

// How seasonal is this term in the given month: avg interest in that month / overall avg.
export function monthScore(points: { t: number; v: number }[], month: number): number | null {
  if (points.length === 0) return null;
  const overall = points.reduce((s, p) => s + p.v, 0) / points.length;
  if (overall === 0) return null;
  const monthAvg = monthlyAverages(points).get(month);
  if (monthAvg == null) return null;
  return Math.round((monthAvg / overall) * 1000) / 1000;
}

function percentileRank(values: number[], target: number): number {
  if (values.length === 0) return 0;
  const below = values.filter((v) => v < target).length;
  const equal = values.filter((v) => v === target).length;
  return ((below + equal / 2) / values.length) * 100;
}

function log10p1(n: number): number {
  return Math.log10(Math.max(0, n) + 1);
}

// Score rows in place (returns new ranked array). Transparent weights documented in FEATURES.md.
export function scoreRows(rows: BestKeywordRow[]): BestKeywordRow[] {
  const interests = rows.map((r) => r.avgInterest).filter((v): v is number => v != null);
  const deltas = rows.map((r) => r.deltaPct90).filter((v): v is number => v != null);
  const demands = rows.map((r) => r.adobe?.totalDownloadsTop10 ?? r.adobe?.topDownloads ?? null).filter((v): v is number => v != null);
  const supplies = rows.map((r) => r.adobe?.supply ?? null).filter((v): v is number => v != null);
  const hasAdobe = demands.length > 0;

  const scored = rows.map((r) => {
    const interest = r.avgInterest != null ? percentileRank(interests, r.avgInterest) : 0;
    const trend = r.deltaPct90 != null ? percentileRank(deltas, r.deltaPct90) : 0;
    const rising = risingScore(r.risingPct, r.breakout);
    const demandRaw = r.adobe?.totalDownloadsTop10 ?? r.adobe?.topDownloads ?? null;
    const demand = demandRaw != null ? percentileRank(demands, demandRaw) : 0;
    const supplyPenalty = r.adobe?.supply != null ? percentileRank(supplies.map(log10p1), log10p1(r.adobe.supply)) : 0;
    const opportunity = hasAdobe
      ? clamp01to100(Math.round(0.38 * interest + 0.17 * trend + 0.1 * rising + 0.35 * demand - 0.2 * supplyPenalty))
      : clamp01to100(Math.round(0.55 * interest + 0.25 * trend + 0.2 * rising));
    const competition: BestKeywordRow['competition'] =
      r.adobe?.supply == null ? 'unknown' : supplyPenalty < 34 ? 'low' : supplyPenalty < 67 ? 'medium' : 'high';
    return {
      ...r,
      competition,
      opportunity,
      opportunityParts: { interest: Math.round(interest), trend: Math.round(trend), rising: Math.round(rising), demand: Math.round(demand), supplyPenalty: Math.round(supplyPenalty) },
    };
  });

  scored.sort((a, b) => (b.opportunity ?? -1) - (a.opportunity ?? -1) || (b.avgInterest ?? -1) - (a.avgInterest ?? -1));
  return scored.map((r, i) => ({ ...r, rank: i + 1 }));
}
