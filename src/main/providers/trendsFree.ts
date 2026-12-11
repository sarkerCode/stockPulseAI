import { BrowserWindow } from 'electron';
import { parseRisingValue, parseWidgetTimeline } from '../../shared/trends.ts';
import type { RelatedQuery, TermTrend, TrendRegion } from '../../shared/types.ts';

// FREE direct Google Trends client (unofficial widget API, pytrends-style flow).
// Runs fetches inside a hidden Electron window on trends.google.com (same-origin, real
// Chromium). Google frequently rate-limits (429) — callers fall back to Apify/cache.
// Values are relative interest (0-100), never absolute search volume.

interface RawWidgetResponse {
  error?: string;
  statuses?: Record<string, number>;
  timeline?: { default?: { timelineData?: Array<{ time?: string; value?: unknown }> } } | null;
  related?: unknown;
  geo?: { default?: { geoMapData?: Array<Record<string, unknown>> } } | null;
}

function parseRelated(raw: unknown, terms: string[]): Map<string, { top: RelatedQuery[]; rising: RelatedQuery[] }> {
  const out = new Map<string, { top: RelatedQuery[]; rising: RelatedQuery[] }>();
  const rankedLists: unknown[] = [];
  const collect = (node: unknown, depth: number) => {
    if (depth > 6 || node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) {
        const rec = item as Record<string, unknown>;
        if (Array.isArray(rec.rankedKeyword)) rankedLists.push(rec.rankedKeyword);
        collect(item, depth + 1);
      }
      return;
    }
    for (const v of Object.values(node as Record<string, unknown>)) collect(v, depth + 1);
  };
  collect(raw, 0);

  rankedLists.forEach((list, listIdx) => {
    const term = terms[Math.floor(listIdx / 2)] ?? terms[0];
    if (!term) return;
    const rising = listIdx % 2 === 1;
    const items = (list as Array<Record<string, unknown>>).map((e) => {
      const formatted = typeof e.formattedValue === 'string' ? e.formattedValue : null;
      const parsed = rising ? parseRisingValue(formatted) : { pct: null, breakout: false };
      return {
        query: String(e.query ?? ''),
        value: typeof e.value === 'number' ? e.value : null,
        rising,
        breakout: parsed.breakout,
        pct: parsed.pct,
      } satisfies RelatedQuery;
    });
    const cur = out.get(term) ?? { top: [], rising: [] };
    if (rising) cur.rising = items;
    else cur.top = items;
    out.set(term, cur);
  });
  return out;
}

export class TrendsSession {
  private win: BrowserWindow;

  constructor() {
    this.win = new BrowserWindow({
      show: false,
      width: 1100,
      height: 800,
      webPreferences: { partition: 'persist:stockpulseai-trends' },
    });
  }

  close(): void {
    if (!this.win.isDestroyed()) this.win.destroy();
  }

  async fetchBundle(terms: string[], geo: string, timeframe: string): Promise<TermTrend[]> {
    await this.ensureOrigin();
    const script = `(async () => {
      const terms = ${JSON.stringify(terms)};
      const geo = ${JSON.stringify(geo)};
      const timeframe = ${JSON.stringify(timeframe)};
      const strip = (t) => (t.startsWith(')]') ? t.slice(t.indexOf('\\n') + 1) : t);
      const ft = (u) => fetch(u, { signal: (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) ? AbortSignal.timeout(25000) : undefined });
      const out = { statuses: {} };
      try {
        const ep = await ft('https://trends.google.com/trends/explore?hl=en-US&tz=-60');
        out.statuses.explore = ep.status;
        const html = await ep.text();
        if (ep.status === 429 || html.toLowerCase().includes('too many requests')) {
          return { error: 'Google Trends rate-limited this connection (429). Try again later, or set an API key in Settings.' };
        }
        const m1 = html.match(/"(?:token|TOKEN)"\\s*:\\s*"([^"]+)"/);
        const m2 = html.match(/token\\\\":\\\\"([^\\\\"]+)\\\\"/);
        const m3 = html.match(/xsrfToken\\s*=\\s*"([^"]+)"/);
        const token = [m1, m2, m3].map((m) => (m ? m[1] : null)).find((t) => t && t !== 'xsrfToken');
        if (!token) return { error: 'Trends token not found (Google may be blocking this connection). Try again later or set an API key.' };
        const req = { comparisonItem: terms.map((keyword) => ({ keyword, geo, time: timeframe })), category: 0, property: '' };
        const wr = await ft('https://trends.google.com/trends/api/explore?hl=en-US&tz=-60&req=' + encodeURIComponent(JSON.stringify(req)) + '&token=' + encodeURIComponent(token));
        out.statuses.widgets = wr.status;
        if (!wr.ok) return { error: 'Trends widgets HTTP ' + wr.status };
        const widgets = JSON.parse(strip(await wr.text())).widgets || [];
        const fetchWidget = async (id, path) => {
          const w = widgets.find((x) => x.id === id);
          if (!w) return null;
          try {
            const r = await ft('https://trends.google.com/trends/api/widgetdata/' + path + '?hl=en-US&tz=-60&req=' + encodeURIComponent(JSON.stringify(w.request)) + '&token=' + encodeURIComponent(w.token));
            out.statuses[id] = r.status;
            if (!r.ok) return null;
            return JSON.parse(strip(await r.text()));
          } catch { return null; }
        };
        out.timeline = await fetchWidget('TIMESERIES', 'multiline');
        out.related = await fetchWidget('RELATED_QUERIES', 'relatedsearches');
        out.geo = await fetchWidget('GEO_MAP', 'comparative');
        return out;
      } catch (e) {
        return { error: String(e) };
      }
    })()`;
    const raw = (await this.win.webContents.executeJavaScript(script)) as RawWidgetResponse;
    if (raw?.error) throw new Error(raw.error);

    const timeline = raw.timeline?.default?.timelineData ?? [];
    if (timeline.length === 0) throw new Error('Google Trends returned no timeline data (rate-limited or empty terms).');
    const parsed = parseWidgetTimeline(timeline, terms);
    const related = parseRelated(raw.related, terms);
    const geoRows = raw.geo?.default?.geoMapData ?? [];

    return parsed.map((p, termIdx) => {
      const regions: TrendRegion[] = geoRows
        .map((row) => {
          const value = Array.isArray(row.value) ? Number(row.value[termIdx]) : Number(row.value);
          return { code: String(row.geoCode ?? ''), name: String(row.geoName ?? row.geoCode ?? ''), value };
        })
        .filter((r) => Number.isFinite(r.value))
        .sort((a, b) => b.value - a.value)
        .slice(0, 15);
      const avg = p.points.length ? p.points.reduce((s, x) => s + x.v, 0) / p.points.length : null;
      return {
        term: p.term,
        avgInterest: avg,
        points: p.points,
        regions,
        relatedTop: related.get(p.term)?.top ?? [],
        relatedRising: related.get(p.term)?.rising ?? [],
        trendsUrl: `https://trends.google.com/trends/explore?q=${terms.map(encodeURIComponent).join(',')}&geo=${geo}&date=${encodeURIComponent(timeframe)}`,
      };
    });
  }

  private async ensureOrigin(): Promise<void> {
    void this.win.loadURL('https://trends.google.com/trends/explore?hl=en-US&tz=-60').catch(() => undefined);
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      try {
        const host = await this.win.webContents.executeJavaScript('location.hostname');
        if (host === 'trends.google.com') return;
      } catch {
        // navigating — keep waiting
      }
      await new Promise((r) => setTimeout(r, 600));
    }
    throw new Error('Could not open Google Trends page in app browser within 20s.');
  }
}
