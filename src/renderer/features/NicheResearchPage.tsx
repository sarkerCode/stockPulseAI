import { useEffect, useMemo, useState } from 'react';
import { BUYER_COUNTRIES, MONTH_NAMES } from '@shared/trends';
import type { BestKeywordRow, NicheResult, ProgressEvent } from '@shared/types';

interface Props {
  onResearchKeyword: (keyword: string) => void;
}

type Mode = 'niche' | 'country' | 'month';

function Sparkline({ points, width = 260, height = 52 }: { points: { t: number; v: number }[]; width?: number; height?: number }) {
  if (points.length < 2) return <div className="muted small">No timeline data</div>;
  const min = Math.min(...points.map((p) => p.v));
  const max = Math.max(...points.map((p) => p.v));
  const range = max - min || 1;
  const coords = points
    .map((p, i) => `${((i / (points.length - 1)) * width).toFixed(1)},${(height - 3 - ((p.v - min) / range) * (height - 6)).toFixed(1)}`)
    .join(' ');
  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} width={width} height={height} preserveAspectRatio="none" role="img" aria-label="Interest over time">
      <polyline points={coords} fill="none" stroke="var(--mint)" strokeWidth="2" />
    </svg>
  );
}

function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function buildRowsCsv(rows: BestKeywordRow[]): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = 'Rank,Keyword,InterestIndex,TrendDelta90Pct,RisingPct,Breakout,PeakMonth,TopCountry,AdobeSupply,AdobeTopDownloads,AdobeTotalTop10,Competition,Opportunity';
  const lines = rows.map((r) =>
    [
      r.rank,
      esc(r.keyword),
      r.avgInterest ?? '',
      r.deltaPct90 ?? '',
      r.risingPct ?? '',
      r.breakout ? 'Breakout' : '',
      r.peakMonth ? MONTH_NAMES[r.peakMonth - 1] : '',
      esc(r.topCountry ?? ''),
      r.adobe?.supply ?? '',
      r.adobe?.topDownloads ?? '',
      r.adobe?.totalDownloadsTop10 ?? '',
      r.competition,
      r.opportunity ?? '',
    ].join(','),
  );
  return [header, ...lines].join('\n');
}

export default function NicheResearchPage({ onResearchKeyword }: Props) {
  const api = window.stockPulseAPI;
  const [mode, setMode] = useState<Mode>('niche');
  const [seed, setSeed] = useState('');
  const [geo, setGeo] = useState('US');
  const [timeframe, setTimeframe] = useState('today 12-m');
  const [geos, setGeos] = useState<string[]>(BUYER_COUNTRIES.map((c) => c.code));
  const [month, setMonth] = useState(new Date().getUTCMonth() + 1);
  const [monthGeo, setMonthGeo] = useState('US');
  const [enrichAdobe, setEnrichAdobe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<NicheResult | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressEvent[]>([]);

  useEffect(() => {
    if (!api) return;
    return api.onProgress((event) => {
      setProgress((prev) => {
        const idx = prev.findIndex((p) => p.stage === event.stage);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = event;
          return next;
        }
        return [...prev, event];
      });
    });
  }, [api]);

  const selectedRow = useMemo(
    () => result?.rows.find((r) => r.keyword === selected) ?? result?.rows[0] ?? null,
    [result, selected],
  );

  const run = async () => {
    if (!api) {
      setError('Open this app in Electron (npm run dev) — browser preview has no data providers.');
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    setProgress([]);
    setSelected(null);
    try {
      let data: NicheResult;
      if (mode === 'niche') {
        if (!seed.trim()) throw new Error('Type a seed keyword first (e.g. valentine’s day).');
        data = await api.nicheScan({ seed: seed.trim(), geo, timeframe, enrichAdobe });
      } else if (mode === 'country') {
        if (geos.length === 0) throw new Error('Pick at least one country.');
        data = await api.countryTrends({ geos, enrichAdobe });
      } else {
        data = await api.monthTrends({ month, geo: monthGeo, enrichAdobe });
      }
      setResult(data);
      if (data.rows[0]) setSelected(data.rows[0].keyword);
      if (data.warnings.length) setNotice(data.warnings.join(' '));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const saveList = async () => {
    if (!api || !result) return;
    await api.saveSnapshot({
      kind: 'niche',
      label: `Niche: ${result.label}`,
      source: result.source === 'apify' ? 'apify' : 'free',
      assets: [],
      totalDownloads: result.rows.reduce((s, r) => s + (r.adobe?.totalDownloadsTop10 ?? 0), 0),
      nicheRows: result.rows,
    });
    setNotice('Best-50 list saved. Open the Saved page to view it.');
  };

  const sourceLabel = result
    ? result.source === 'official'
      ? 'Official Google Trends API'
      : result.source === 'direct'
        ? 'Google Trends (free direct)'
        : result.source === 'serpapi'
          ? 'SerpApi (free tier)'
          : 'Google Trends via API key (Apify)'
    : '';

  const oppClass = (n: number | null) => (n == null ? '' : n >= 70 ? 'opp-high' : n >= 45 ? 'opp-med' : 'opp-low');

  return (
    <section>
      <h1 className="page-title">Niche Research</h1>
      <p className="page-sub">
        Three separate researches — a niche, a country, or a month. Google interest is a relative index (0–100), not absolute volume;
        the Adobe block adds real supply + download demand. Provider order: official Google API (if key set) → Apify → SerpApi → free direct.
      </p>

      <div className="search-row" style={{ marginBottom: 14 }}>
        {(
          [
            ['niche', 'Niche'],
            ['country', 'Country'],
            ['month', 'Month'],
          ] as [Mode, string][]
        ).map(([value, text]) => (
          <button key={value} type="button" className={`btn btn-sm ${mode === value ? 'btn-amber' : 'btn-ghost'}`} onClick={() => setMode(value)}>
            {text}
          </button>
        ))}
        <label className="small" style={{ display: 'flex', gap: 7, alignItems: 'center', marginLeft: 8 }}>
          <input type="checkbox" checked={enrichAdobe} onChange={(e) => setEnrichAdobe(e.target.checked)} />
          Adobe competition analysis (top 20)
        </label>
      </div>

      {mode === 'niche' ? (
        <form
          className="panel search-panel"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <div className="search-row">
            <div className="field grow">
              <label htmlFor="niche-seed">Seed keyword / niche</label>
              <input id="niche-seed" className="input" placeholder="e.g. valentine's day" value={seed} onChange={(e) => setSeed(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="niche-geo">Country</label>
              <select id="niche-geo" className="select" value={geo} onChange={(e) => setGeo(e.target.value)}>
                <option value="">Worldwide</option>
                {BUYER_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="niche-tf">Time range</label>
              <select id="niche-tf" className="select" value={timeframe} onChange={(e) => setTimeframe(e.target.value)}>
                <option value="today 3-m">Last 3 months</option>
                <option value="today 12-m">Last 12 months</option>
                <option value="today 5-y">Last 5 years</option>
              </select>
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Searching…' : 'Search'}</button>
          </div>
          <div className="muted small">Expands the seed into related top + rising queries, scores them against Adobe supply/demand, and ranks the best opportunities.</div>
        </form>
      ) : null}

      {mode === 'country' ? (
        <form
          className="panel search-panel"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <div className="muted small">Pick countries — see what is trending there right now. All buyer countries are selected by default.</div>
          <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={geos.length === BUYER_COUNTRIES.length}
              onChange={(e) => setGeos(e.target.checked ? BUYER_COUNTRIES.map((c) => c.code) : ['US'])}
            />
            <b>All buyer countries ({BUYER_COUNTRIES.length})</b>
          </label>
          <div className="search-row">
            {BUYER_COUNTRIES.map((c) => (
              <label key={c.code} className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 130 }}>
                <input
                  type="checkbox"
                  checked={geos.includes(c.code)}
                  onChange={(e) => setGeos((prev) => (e.target.checked ? [...prev, c.code] : prev.filter((g) => g !== c.code)))}
                />
                {c.name}
              </label>
            ))}
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Searching…' : 'Search'}</button>
          </div>
          <div className="muted small">Trending searches come from Google Trends (free). Click Research this on any trend to check it on Adobe Stock.</div>
        </form>
      ) : null}

      {mode === 'month' ? (
        <form
          className="panel search-panel"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <div className="search-row">
            <div className="field">
              <label htmlFor="month-sel">Month</label>
              <select id="month-sel" className="select" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {MONTH_NAMES.map((name, i) => (
                  <option key={name} value={i + 1}>{name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="month-geo">Country</label>
              <select id="month-geo" className="select" value={monthGeo} onChange={(e) => setMonthGeo(e.target.value)}>
                <option value="">Worldwide</option>
                {BUYER_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Searching…' : 'Search'}</button>
          </div>
          <div className="muted small">Shows the seasonal keywords for the month, ranked by Google search interest in that month (5-year data), with top searching countries for the top keywords.</div>
        </form>
      ) : null}

      {loading && progress.length > 0 ? (
        <div className="progress-box mt">
          <b>Researching…</b>
          <div className="progress-bar">
            <div style={{ width: `${Math.round((progress.filter((p) => p.done).length / Math.max(progress.length, 1)) * 100)}%` }} />
          </div>
          {progress.map((p) => (
            <div key={p.stage} className={`check-line ${p.done ? 'done' : ''}`}>
              <span className="tick">{p.done ? '✓' : '…'}</span>
              {p.label}
            </div>
          ))}
        </div>
      ) : null}

      {error ? <div className="notice error mt">{error}</div> : null}
      {notice ? <div className="notice ok mt">{notice}</div> : null}

      {result ? (
        <>
          <div className="section-head">
            <div>
              <h2>{result.label}</h2>
              <div className="muted small">
                {result.rows.length} keyword(s) · source: {sourceLabel} · {Math.round(result.tookMs / 1000)}s · Interest is a relative 0–100 index, not absolute search volume.
              </div>
            </div>
            <div className="row-between">
              <button type="button" className="btn btn-sm" onClick={() => downloadCsv(`stockpulseai-niche-${result.mode}.csv`, buildRowsCsv(result.rows))}>
                Download CSV
              </button>
              <button type="button" className="btn btn-sm btn-amber" onClick={() => void saveList()}>Save list</button>
            </div>
          </div>

          {result.rows.length === 0 ? (
            <div className="empty mt">No keywords found for this research. Try a broader seed or another country.</div>
          ) : (
            <>
              <div className="panel" style={{ overflowX: 'auto', padding: 0 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>#</th><th>Keyword</th><th>Interest</th><th>Trend 90d</th><th>Rising</th>
                      <th>Peak</th><th>Top country</th><th>Adobe supply</th><th>Top downloads</th><th>Competition</th><th>Opportunity</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((r) => (
                      <tr key={r.keyword} className={selectedRow?.keyword === r.keyword ? 'row-selected' : ''} onClick={() => setSelected(r.keyword)}>
                        <td>{r.rank}</td>
                        <td className="kw-cell">{r.keyword}</td>
                        <td>{r.avgInterest != null ? Math.round(r.avgInterest * 10) / 10 : '—'}</td>
                        <td style={{ color: (r.deltaPct90 ?? 0) >= 0 ? 'var(--mint)' : 'var(--danger)' }}>
                          {r.deltaPct90 != null ? `${r.deltaPct90 > 0 ? '+' : ''}${r.deltaPct90}%` : '—'}
                        </td>
                        <td>
                          {r.breakout ? <span className="pill ai">Breakout</span> : r.risingPct != null ? <span className="pill pace">+{Math.round(r.risingPct)}%</span> : '—'}
                        </td>
                        <td>{r.peakMonth ? MONTH_NAMES[r.peakMonth - 1].slice(0, 3) : '—'}</td>
                        <td>{r.topCountry ?? '—'}</td>
                        <td>{r.adobe ? (r.adobe.supply != null ? r.adobe.supply.toLocaleString() : '—') : '—'}</td>
                        <td>{r.adobe?.topDownloads != null ? r.adobe.topDownloads.toLocaleString() : '—'}</td>
                        <td>
                          {r.adobe ? (
                            <span className={`pill ${r.competition === 'low' ? 'nonai' : r.competition === 'high' ? 'ai' : ''}`}>{r.competition}</span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          {r.opportunity != null ? <span className={`opp-badge ${oppClass(r.opportunity)}`}>{r.opportunity}</span> : '—'}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onResearchKeyword(r.keyword);
                            }}
                          >
                            Research this
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedRow ? (
                <div className="panel mt">
                  <div className="row-between">
                    <b style={{ fontSize: 16 }}>{selectedRow.keyword}</b>
                    {selectedRow.opportunity != null ? <span className={`opp-badge ${oppClass(selectedRow.opportunity)}`}>Opportunity {selectedRow.opportunity}</span> : null}
                  </div>
                  <div className="search-row mt" style={{ alignItems: 'flex-start' }}>
                    <div>
                      <Sparkline points={selectedRow.points} />
                      <div className="muted small">Interest over time (relative index)</div>
                    </div>
                    <div className="stats-row" style={{ flex: 1, margin: 0 }}>
                      <div className="stat-card"><div className="stat-num">{selectedRow.avgInterest != null ? Math.round(selectedRow.avgInterest) : '—'}</div><div className="stat-label">Avg interest</div></div>
                      <div className="stat-card"><div className="stat-num">{selectedRow.deltaPct90 != null ? `${selectedRow.deltaPct90 > 0 ? '+' : ''}${selectedRow.deltaPct90}%` : '—'}</div><div className="stat-label">Trend (90d)</div></div>
                      <div className="stat-card"><div className="stat-num">{selectedRow.adobe?.supply?.toLocaleString() ?? '—'}</div><div className="stat-label">Adobe supply</div></div>
                      <div className="stat-card"><div className="stat-num">{selectedRow.adobe?.topDownloads?.toLocaleString() ?? '—'}</div><div className="stat-label">Top Adobe downloads</div></div>
                    </div>
                  </div>

                  {selectedRow.opportunityParts ? (
                    <div className="mt">
                      <b>Competition analysis</b>
                      <div className="muted small" style={{ marginBottom: 8 }}>
                        Opportunity = interest + trend + rising + Adobe demand − supply penalty. Higher supply = harder niche.
                      </div>
                      {(
                        [
                          ['Google interest', selectedRow.opportunityParts.interest],
                          ['Trend momentum', selectedRow.opportunityParts.trend],
                          ['Rising signal', selectedRow.opportunityParts.rising],
                          ['Adobe demand', selectedRow.opportunityParts.demand],
                          ['Supply penalty', selectedRow.opportunityParts.supplyPenalty],
                        ] as [string, number][]
                      ).map(([label, value]) => (
                        <div className="bar-row" key={label}>
                          <span className="bar-label">{label}</span>
                          <span className="bar-track"><span className="bar-fill" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span>
                          <b>{value}</b>
                        </div>
                      ))}
                      {selectedRow.adobe ? (
                        <div className="muted small mt" style={{ lineHeight: 1.7 }}>
                          Adobe: supply {selectedRow.adobe.supply?.toLocaleString() ?? '—'} assets · top-10 downloads total{' '}
                          {selectedRow.adobe.totalDownloadsTop10?.toLocaleString() ?? '—'} · top creator share{' '}
                          {selectedRow.adobe.topCreatorShare != null ? `${Math.round(selectedRow.adobe.topCreatorShare * 100)}%` : '—'} · top category{' '}
                          {selectedRow.adobe.topCategory ?? '—'} · AI share in top 10{' '}
                          {selectedRow.adobe.aiShare != null ? `${Math.round(selectedRow.adobe.aiShare * 100)}%` : '—'}
                        </div>
                      ) : (
                        <div className="muted small mt">Adobe competition not loaded for this keyword (only top 20 get enrichment; re-run with fewer candidates or check via Research this).</div>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </>
      ) : (
        !loading && (
          <div className="empty mt">
            No research yet. Try Niche <b>valentine's day</b>, Country with United States selected, or Month <b>February</b>.
          </div>
        )
      )}
    </section>
  );
}
