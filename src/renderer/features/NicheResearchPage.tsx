import { useEffect, useMemo, useState } from 'react';
import { BUYER_COUNTRIES, MONTH_NAMES, formatVolume, geoLabelFor } from '@shared/trends';
import type { BestKeywordRow, NicheResult, ProgressEvent } from '@shared/types';

interface Props {
  onResearchKeyword: (keyword: string) => void;
}

type Mode = 'niche' | 'country' | 'month';
type SortKey = 'rank' | 'interest' | 'trend' | 'opportunity' | 'volume';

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

function CountryPicker({ selected, onChange }: { selected: string[]; onChange: (geos: string[]) => void }) {
  const allCodes = BUYER_COUNTRIES.map((c) => c.code);
  const allSelected = selected.length >= allCodes.length;
  const toggle = (code: string, checked: boolean) =>
    onChange(checked ? [...selected, code] : selected.filter((g) => g !== code));
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
      <div className="row-between">
        <b>Countries</b>
        <span className="muted small">
          {selected.length === 0 ? 'Worldwide' : selected.length === 1 ? BUYER_COUNTRIES.find((c) => c.code === selected[0])?.name : `${selected.length} selected`}
        </span>
      </div>
      <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={allSelected} onChange={(e) => onChange(e.target.checked ? allCodes : ['US'])} />
        <b>All buyer countries ({allCodes.length})</b>
      </label>
      <div className="search-row">
        {BUYER_COUNTRIES.map((c) => (
          <label key={c.code} className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 132 }}>
            <input type="checkbox" checked={selected.includes(c.code)} onChange={(e) => toggle(c.code, e.target.checked)} />
            {c.name}
          </label>
        ))}
      </div>
      <div className="muted small">
        All 15 selected = buyer interest averaged across those countries. One country = that country only. None = Worldwide.
      </div>
    </div>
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
  const header = 'Rank,Keyword,SearchVolume,VolumeKind,InterestIndex,TrendDelta90Pct,RisingPct,Breakout,PeakMonth,TopCountry,Opportunity';
  const lines = rows.map((r) =>
    [
      r.rank,
      esc(r.keyword),
      r.searchVolume ?? '',
      r.volumeKind ?? '',
      r.avgInterest ?? '',
      r.deltaPct90 ?? '',
      r.risingPct ?? '',
      r.breakout ? 'Breakout' : '',
      r.peakMonth ? MONTH_NAMES[r.peakMonth - 1] : '',
      esc(r.topCountry ?? ''),
      r.opportunity ?? '',
    ].join(','),
  );
  return [header, ...lines].join('\n');
}

export default function NicheResearchPage({ onResearchKeyword }: Props) {
  const api = window.stockPulseAPI;
  const [mode, setMode] = useState<Mode>('niche');
  const [seed, setSeed] = useState('');
  const [geos, setGeos] = useState<string[]>(BUYER_COUNTRIES.map((c) => c.code));
  const [timeframe, setTimeframe] = useState('today 12-m');
  const [month, setMonth] = useState(new Date().getUTCMonth() + 1);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<NicheResult | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressEvent[]>([]);
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortAsc, setSortAsc] = useState(false);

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

  const sortedRows = useMemo(() => {
    if (!result) return [];
    const rows = [...result.rows];
    if (sortKey === 'rank') return rows;
    const val = (r: BestKeywordRow) =>
      sortKey === 'interest'
        ? (r.avgInterest ?? -Infinity)
        : sortKey === 'trend'
          ? (r.deltaPct90 ?? -Infinity)
          : sortKey === 'volume'
            ? (r.searchVolume ?? -Infinity)
            : (r.opportunity ?? -Infinity);
    rows.sort((a, b) => (sortAsc ? val(a) - val(b) : val(b) - val(a)));
    return rows;
  }, [result, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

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
    setSortKey('rank');
    try {
      let data: NicheResult;
      if (mode === 'niche') {
        if (!seed.trim()) throw new Error('Type a seed keyword first (e.g. valentine’s day).');
        data = await api.nicheScan({ seed: seed.trim(), geos, timeframe });
      } else if (mode === 'country') {
        data = await api.countryTrends({ geos: geos.length ? geos : ['US'] });
      } else {
        data = await api.monthTrends({ month, geos });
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
      totalDownloads: 0,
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
  const geoNames = useMemo(() => new Map(BUYER_COUNTRIES.map((c) => [c.code, c.name])), []);
  const interestHeader = result ? `Interest (${result.geoLabel})` : 'Interest';

  const sortHeader = (label: string, key: SortKey) => (
    <button type="button" className="th-sort" onClick={() => toggleSort(key)}>
      {label} {sortKey === key ? (sortAsc ? '▲' : '▼') : ''}
    </button>
  );

  return (
    <section>
      <h1 className="page-title">Niche Research</h1>
      <p className="page-sub">
        Three separate researches — a niche, a country, or a month. Google interest is a relative index (0–100), not absolute volume.
        Provider order: official Google API (if key set) → Apify → SerpApi → free direct.
      </p>

      <div className="search-row" style={{ marginBottom: 14 }}>
        {(
          [
            ['niche', 'Niche'],
            ['country', 'Country'],
            ['month', 'Month'],
          ] as [Mode, string][]
        ).map(([value, text]) => (
          <button key={value} type="button" className={`btn btn-sm ${mode === value ? 'btn-amber' : 'btn-ghost'}`} disabled={loading} onClick={() => setMode(value)}>
            {text}
          </button>
        ))}
        {loading ? (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => void api?.cancelNicheScan()}>
            Cancel scan
          </button>
        ) : null}
      </div>

      <CountryPicker selected={geos} onChange={setGeos} />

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
              <label htmlFor="niche-tf">Time range</label>
              <select id="niche-tf" className="select" value={timeframe} onChange={(e) => setTimeframe(e.target.value)}>
                <option value="today 3-m">Last 3 months</option>
                <option value="today 12-m">Last 12 months</option>
                <option value="today 5-y">Last 5 years</option>
              </select>
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Searching…' : 'Search'}</button>
          </div>
          <div className="muted small">Expands the seed into related top + rising queries and ranks the best opportunities for {geoLabelFor(geos, geoNames).toLowerCase()}.</div>
        </form>
      ) : null}

      {mode === 'country' ? (
        <div className="panel search-panel">
          <div className="muted small">Pick countries above — see what is trending there right now. All buyer countries are selected by default.</div>
          <div>
            <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void run()}>{loading ? 'Searching…' : 'Search'}</button>
          </div>
          <div className="muted small">Trending searches come from Google Trends (free). Click Research this on any trend to check it on Adobe Stock.</div>
        </div>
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
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Searching…' : 'Search'}</button>
          </div>
          <div className="muted small">Shows the seasonal keywords for the month ({geoLabelFor(geos, geoNames).toLowerCase()}), ranked by Google search interest in that month (5-year data).</div>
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
                {result.rows.length} keyword(s) · {result.geoLabel} · source: {sourceLabel} · {Math.round(result.tookMs / 1000)}s · Interest is a relative
                0–100 index, not absolute search volume.
              </div>
            </div>
            <div className="row-between">
              <button type="button" className="btn btn-sm" onClick={() => downloadCsv(`stockpulseai-niche-${result.mode}.csv`, buildRowsCsv(result.rows))}>
                Download CSV
              </button>
              <button type="button" className="btn btn-sm btn-amber" onClick={() => void saveList()}>Save list</button>
            </div>
          </div>

          <div className="muted small" style={{ margin: '8px 0' }}>
            Search volume: RSS traffic bucket where available (e.g. 500K+), otherwise a rough monthly estimate (~) from relative interest × country size — Google Trends publishes no absolute volume.
          </div>
          {result.rows.length === 0 ? (
            <div className="empty mt">No keywords found for this research. Try a broader seed or another country.</div>
          ) : (
            <>
              <div className="panel" style={{ overflowX: 'auto', padding: 0 }}>
                <table className="data-table metrics-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Keyword</th>
                      <th>{sortHeader('Search vol.', 'volume')}</th>
                      <th>{sortHeader(interestHeader, 'interest')}</th>
                      <th>{sortHeader('Trend 90d', 'trend')}</th>
                      <th>Rising</th>
                      <th>Peak</th>
                      <th>Top country</th>
                      <th>{sortHeader('Opportunity', 'opportunity')}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedRows.map((r) => (
                      <tr key={r.keyword} className={selectedRow?.keyword === r.keyword ? 'row-selected' : ''} onClick={() => setSelected(r.keyword)}>
                        <td>{r.rank}</td>
                        <td className="kw-cell">{r.keyword}</td>
                        <td title={r.volumeKind === 'rss-traffic' ? 'Google RSS traffic bucket' : 'Rough monthly estimate from relative interest × geo size (Trends has no absolute volume)'}>
                          {formatVolume(r.searchVolume, r.volumeKind)}
                        </td>
                        <td>{r.avgInterest != null ? Math.round(r.avgInterest * 10) / 10 : '—'}</td>
                        <td style={{ color: (r.deltaPct90 ?? 0) >= 0 ? 'var(--mint)' : 'var(--danger)' }}>
                          {r.deltaPct90 != null ? `${r.deltaPct90 > 0 ? '+' : ''}${r.deltaPct90}%` : '—'}
                        </td>
                        <td>
                          {r.breakout ? <span className="pill ai">Breakout</span> : r.risingPct != null ? <span className="pill pace">+{Math.round(r.risingPct)}%</span> : '—'}
                        </td>
                        <td>{r.peakMonth ? MONTH_NAMES[r.peakMonth - 1].slice(0, 3) : '—'}</td>
                        <td>{r.topCountry ?? '—'}</td>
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
                      <div className="muted small">Interest over time ({result.geoLabel}, relative index)</div>
                    </div>
                    <div className="stats-row" style={{ flex: 1, margin: 0 }}>
                      <div className="stat-card"><div className="stat-num">{selectedRow.avgInterest != null ? Math.round(selectedRow.avgInterest) : '—'}</div><div className="stat-label">Avg interest</div></div>
                      <div className="stat-card"><div className="stat-num">{selectedRow.deltaPct90 != null ? `${selectedRow.deltaPct90 > 0 ? '+' : ''}${selectedRow.deltaPct90}%` : '—'}</div><div className="stat-label">Trend (90d)</div></div>
                      <div className="stat-card"><div className="stat-num">{selectedRow.breakout ? 'Breakout' : selectedRow.risingPct != null ? `+${Math.round(selectedRow.risingPct)}%` : '—'}</div><div className="stat-label">Rising</div></div>
                      <div className="stat-card"><div className="stat-num">{selectedRow.topCountry ?? '—'}</div><div className="stat-label">Top country</div></div>
                      <div className="stat-card"><div className="stat-num">{formatVolume(selectedRow.searchVolume, selectedRow.volumeKind)}</div><div className="stat-label">Search volume /mo</div></div>
                    </div>
                  </div>

                  {selectedRow.opportunityParts ? (
                    <div className="mt">
                      <b>Opportunity breakdown</b>
                      <div className="muted small" style={{ marginBottom: 8 }}>
                        Google-only score: interest + trend momentum + rising signal (percentiles among this result set). Use “Research this” to check Adobe supply/demand for the keyword.
                      </div>
                      {(
                        [
                          ['Google interest', selectedRow.opportunityParts.interest],
                          ['Trend momentum', selectedRow.opportunityParts.trend],
                          ['Rising signal', selectedRow.opportunityParts.rising],
                        ] as [string, number][]
                      ).map(([label, value]) => (
                        <div className="bar-row" key={label}>
                          <span className="bar-label">{label}</span>
                          <span className="bar-track"><span className="bar-fill" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span>
                          <b>{value}</b>
                        </div>
                      ))}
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
            No research yet. Try Niche <b>valentine's day</b> with all buyer countries selected, or Month <b>February</b>.
          </div>
        )
      )}
    </section>
  );
}
