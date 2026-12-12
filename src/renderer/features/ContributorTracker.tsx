import { useCallback, useEffect, useState } from 'react';
import { buildTrackerCsv, portfolioGrowth, sortContributorAssets, topKeywords } from '@shared/logic';
import type { Asset, ContributorSort, DataResult, FormatFilter, ProgressEvent, TypeFilter } from '@shared/types';
import AssetCard from '../components/AssetCard.tsx';

interface Props {
  seed: { creatorId: string; nonce: number } | null;
}

function extractCreatorId(value: string): string {
  const fromUrl = value.match(/contributor\/(\d+)/i);
  if (fromUrl) return fromUrl[1];
  const digits = value.replace(/\D/g, '');
  return digits;
}

export default function ContributorTracker({ seed }: Props) {
  const [creatorInput, setCreatorInput] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [ai, setAi] = useState<'all' | 'ai' | 'non-ai'>('all');
  const [format, setFormat] = useState<FormatFilter>('all');
  const [sort, setSort] = useState<ContributorSort>('most-downloaded');
  const [limit, setLimit] = useState(50);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DataResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressEvent[]>([]);

  useEffect(() => {
    const api = window.stockPulseAPI;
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
  }, []);

  const runTrack = useCallback(
    async (rawId: string) => {
      const api = window.stockPulseAPI;
      const creatorId = extractCreatorId(rawId);
      if (!creatorId) {
        setError('Paste a contributor ID or profile link first.');
        return;
      }
      if (!api) {
        setError('Open this app in Electron (npm run dev) — browser preview has no data providers.');
        return;
      }
      setLoading(true);
      setError(null);
      setNotice(null);
      setProgress([]);
      try {
        const data = await api.trackContributor({ creatorId, type, ai, sort, limit, format });
        setResult(data);
        if (data.warnings.length) setNotice(data.warnings.join(' '));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [type, ai, sort, limit, format],
  );

  useEffect(() => {
    if (!seed) return;
    setCreatorInput(seed.creatorId);
    void runTrack(seed.creatorId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.nonce]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedLabel(label);
    window.setTimeout(() => setCopiedLabel(null), 1600);
  };

  const saveAsset = async (asset: Asset) => {
    await window.stockPulseAPI?.saveAsset(asset);
    setNotice('Saved asset to Saved page.');
  };

  const exportCsv = () => {
    if (!result) return;
    const blob = new Blob([buildTrackerCsv(result.assets)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stockpulseai-${result.assets[0]?.creatorId ?? 'contributor'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const saveSnapshot = async () => {
    if (!result || !window.stockPulseAPI) return;
    await window.stockPulseAPI.saveSnapshot({
      kind: 'contributor',
      label: `Contributor ${result.assets[0]?.creatorId ?? creatorInput}`,
      source: result.source,
      assets: result.assets,
      totalDownloads: result.assets.reduce((s, a) => s + (a.downloads ?? 0), 0),
    });
    setNotice('Snapshot saved. Open the Saved page to view it.');
  };

  const growth = result ? portfolioGrowth(result.assets) : null;
  const keywords = result ? topKeywords(result.assets, 18) : [];
  const displayAssets = result ? sortContributorAssets(result.assets, sort) : [];

  return (
    <section>
      <h1 className="page-title">Contributor Asset Tracker</h1>
      <p className="page-sub">
        Enter any Adobe Stock contributor ID or profile link. Free Adobe data is tried first; if it fails and an API key is set, the API provider takes over automatically.
      </p>

      <form
        className="panel search-panel filter-bar-panel"
        onSubmit={(e) => {
          e.preventDefault();
          void runTrack(creatorInput);
        }}
      >
        <div className="search-row filter-bar">
          <div className="field grow">
            <label htmlFor="creator-id">Contributor ID / profile link</label>
            <input
              id="creator-id"
              className="input"
              placeholder="e.g. 213628749 or https://stock.adobe.com/contributor/213628749/mstpiara"
              value={creatorInput}
              onChange={(e) => setCreatorInput(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="ct-type">Type</label>
            <select id="ct-type" className="select" value={type} onChange={(e) => setType(e.target.value as TypeFilter)}>
              <option value="all">All Types</option>
              <option value="photo">Photo</option>
              <option value="illustration">Illustration</option>
              <option value="vector">Vector</option>
              <option value="video">Video</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="ct-ai">AI</label>
            <select id="ct-ai" className="select" value={ai} onChange={(e) => setAi(e.target.value as typeof ai)}>
              <option value="all">All (AI + Non-AI)</option>
              <option value="ai">AI only</option>
              <option value="non-ai">Non-AI only</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="ct-format">Format</label>
            <select
              id="ct-format"
              className="select"
              value={format}
              onChange={(e) => {
                const next = e.target.value as FormatFilter;
                setFormat(next);
                if (next === 'png' && (type === 'photo' || type === 'video')) setType('illustration');
              }}
            >
              <option value="all">All formats</option>
              <option value="jpeg">JPEG only</option>
              <option value="png">PNG only</option>
              <option value="vector">Vector (EPS/AI/SVG)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="ct-sort">Sort</label>
            <select id="ct-sort" className="select" value={sort} onChange={(e) => setSort(e.target.value as ContributorSort)}>
              <option value="most-downloaded">Most Downloaded</option>
              <option value="newest">Newest First</option>
              <option value="relevance">Relevance</option>
            </select>
          </div>
          <div className="field files-field">
            <label htmlFor="ct-limit">Files</label>
            <select id="ct-limit" className="select" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              <option value={20}>20</option>
              <option value={30}>30</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
              <option value={0}>All</option>
            </select>
          </div>
          <div className="filter-actions">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Tracking…' : 'Track'}
            </button>
            {creatorInput ? (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setCreatorInput('');
                  setResult(null);
                  setError(null);
                }}
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>
      </form>

      {loading && progress.length > 0 ? (
        <div className="progress-box mt">
          <b>{progress.every((p) => p.done) ? 'Finishing…' : 'Scanning Adobe Stock…'}</b>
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
      {copiedLabel ? <div className="notice mt">{copiedLabel}</div> : null}

      {result && growth ? (
        <>
          <div className="section-head">
            <div>
              <h2>Portfolio growth</h2>
              <div className="muted small">Assets that went live in each period, from the fetched files. Upload dates on cards are the Adobe creation dates.</div>
            </div>
            <div className="row-between">
              <span className={`pill ${result.source === 'free' ? 'nonai' : 'ai'}`}>Source: {result.source === 'free' ? 'Free (Adobe)' : 'API key'}</span>
              <button type="button" className="btn btn-sm" onClick={exportCsv}>Download tracker CSV</button>
              <button type="button" className="btn btn-sm btn-amber" onClick={() => void saveSnapshot()}>Save snapshot</button>
            </div>
          </div>

          <div className="stats-row">
            {[growth.pastWeek, growth.pastMonth, growth.past6Months, growth.pastYear].map((b) => (
              <div className="stat-card" key={b.label}>
                <div className="stat-num">{b.count}</div>
                <div className="stat-delta">{b.changePct != null ? `${b.changePct > 0 ? '+' : ''}${b.changePct}%` : ''}</div>
                <div className="stat-label">{b.label}</div>
              </div>
            ))}
            <div className="stat-card">
              <div className="stat-num">{result.totalEstimate ?? growth.total}</div>
              <div className="stat-delta">{result.assets.reduce((s, a) => s + (a.downloads ?? 0), 0).toLocaleString()} downloads (fetched)</div>
              <div className="stat-label">Total assets</div>
            </div>
          </div>

          {keywords.length > 0 ? (
            <div className="panel">
              <b>Top keywords in this portfolio</b>
              <div className="chips">
                {keywords.map((k) => (
                  <span className="chip" key={k.keyword}>
                    {k.keyword} <b>×{k.count}</b>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <div className="muted small mt">
            Showing 1–{displayAssets.length} of {result.totalEstimate ?? displayAssets.length} results · sorted by {sort.replace('-', ' ')}
          </div>

          {displayAssets.length === 0 ? (
            <div className="empty mt">No files found for this contributor with the current filters.</div>
          ) : (
            <div className="asset-grid">
              {displayAssets.map((asset, i) => (
                <AssetCard key={asset.id} asset={asset} index={i} variant="contributor" copiedLabel={copiedLabel} onCopy={(t, l) => void copyText(t, l)} onSave={(a) => void saveAsset(a)} />
              ))}
            </div>
          )}
        </>
      ) : (
        !loading && <div className="empty mt">No scan yet. Paste a contributor ID and press Track — for example <b>213628749</b>.</div>
      )}
    </section>
  );
}
