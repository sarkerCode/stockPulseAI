import { parseRisingValue } from '../../shared/trends.ts';
import type { RelatedQuery, TermTrend } from '../../shared/types.ts';
import { getGoogleBaseUrl, getGoogleKey } from '../settings.ts';

// Official Google Trends API (alpha) provider — used only when the user has applied,
// been approved, and saved their free alpha key (+ base URL) in Settings.
// Alpha access docs are distributed with the invite; the client defaults to POST
// {base}/searchInterest and parses flexibly. If Google's final endpoint differs,
// update ENDPOINT_PATH / the parser here — the router falls back gracefully meanwhile.
const ENDPOINT_PATH = '/searchInterest';

function asRecord(v: unknown): Record<string, unknown> {
  return v != null && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

function mapRelated(list: unknown, rising: boolean): RelatedQuery[] {
  if (!Array.isArray(list)) return [];
  return list.map((entry) => {
    const e = asRecord(entry);
    const formatted = typeof e.formattedValue === 'string' ? e.formattedValue : null;
    const parsed = rising ? parseRisingValue(formatted) : { pct: null, breakout: false };
    return {
      query: String(e.query ?? e.keyword ?? e.title ?? ''),
      value: typeof e.value === 'number' ? e.value : null,
      rising,
      breakout: parsed.breakout,
      pct: parsed.pct,
    };
  });
}

export async function getTrendsBundleOfficial(terms: string[], geo: string, timeframe: string): Promise<TermTrend[]> {
  const key = getGoogleKey();
  if (!key) throw new Error('No Google Trends API key configured.');
  const base = getGoogleBaseUrl();
  if (!base) {
    throw new Error(
      'Google Trends API key saved but no base URL configured. Paste the base URL from your alpha access docs in Settings (or remove the key to use free mode).',
    );
  }
  const url = `${base.replace(/\/+$/, '')}${ENDPOINT_PATH}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key, 'x-api-key': key },
    body: JSON.stringify({ terms, geo: geo || undefined, timeframe, aggregation: 'WEEKLY' }),
  });
  const text = await resp.text();
  if (!resp.ok) throw new Error(`Official Google Trends API HTTP ${resp.status}: ${text.slice(0, 300)}`);
  const json = JSON.parse(text) as Record<string, unknown> | unknown[];
  const itemsRaw = Array.isArray(json)
    ? json
    : ((json.terms ?? json.results ?? json.data ?? json.items) as unknown[] | undefined) ?? [];
  if (!Array.isArray(itemsRaw) || itemsRaw.length === 0) {
    throw new Error('Official Google Trends API returned an unexpected response shape (endpoint may differ from alpha docs — falling back).');
  }

  const out: TermTrend[] = [];
  itemsRaw.forEach((rawItem, idx) => {
    const item = asRecord(rawItem);
    const term = String(item.term ?? item.keyword ?? terms[idx] ?? '');
    if (!term) return;
    const pointsRaw =
      (item.points as unknown[]) ??
      (item.timeline as unknown[]) ??
      ((asRecord(item.interestOverTime).points as unknown[]) ?? []);
    const points = (Array.isArray(pointsRaw) ? pointsRaw : [])
      .map((p) => {
        const rec = asRecord(p);
        const values = asRecord(rec.values);
        const v = typeof rec.value === 'number' ? rec.value : Number(values[term] ?? values[terms[idx] ?? '']);
        return { t: Date.parse(String(rec.date ?? rec.time ?? '')), v };
      })
      .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
    const regionsRaw = (item.regions as unknown[]) ?? (asRecord(item.interestByRegion).regions as unknown[]) ?? [];
    const regions = (Array.isArray(regionsRaw) ? regionsRaw : [])
      .map((r) => {
        const rec = asRecord(r);
        const values = asRecord(rec.values);
        const v = typeof rec.value === 'number' ? rec.value : Number(values[term] ?? NaN);
        return { code: String(rec.geoCode ?? rec.code ?? ''), name: String(rec.geoName ?? rec.name ?? rec.geoCode ?? ''), value: v };
      })
      .filter((r) => Number.isFinite(r.value))
      .sort((a, b) => b.value - a.value)
      .slice(0, 15);
    const related = asRecord(item.relatedQueries);
    const relForTerm = asRecord(related[term] ?? related[terms[idx] ?? '']);
    out.push({
      term,
      avgInterest:
        typeof item.averageInterest === 'number'
          ? item.averageInterest
          : points.length
            ? points.reduce((s, p) => s + p.v, 0) / points.length
            : null,
      points,
      regions,
      relatedTop: mapRelated(relForTerm.top, false),
      relatedRising: mapRelated(relForTerm.rising, true),
      trendsUrl: typeof item.trendsUrl === 'string' ? item.trendsUrl : null,
    });
  });
  if (out.length === 0) throw new Error('Official Google Trends API returned no usable term data (falling back).');
  return out;
}
