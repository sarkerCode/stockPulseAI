import { useEffect, useState } from 'react';
import { sortKeywordAssets } from '@shared/logic';
import type { AiFilter, Asset, DataResult, FormatFilter, KeywordSort, ProgressEvent, TypeFilter } from '@shared/types';
import AssetCard from '../components/AssetCard.tsx';

interface Props {
  onTrackCreator: (creatorId: string) => void;
  seed?: { keyword: string; nonce: number } | null;
}

export default function KeywordResearch({ onTrackCreator, seed }: Props) {
  const [keyword, setKeyword] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [format, setFormat] = useState<FormatFilter>('all');
  const [sort, setSort] = useState<KeywordSort>('recent-downloads');
  const [ai, setAi] = useState<AiFilter>('all');
  const [count, setCount] = useState(10);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DataResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressEvent[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [searchedKeyword, setSearchedKeyword] = useState('');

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

  useEffect(() => {
    if (!seed) return;
    setKeyword(seed.keyword);
    void runScan(seed.keyword);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.nonce]);

  useEffect(() => {
    if (!loading || !startedAt) return;
    const t = window.setInterval(() => setElapsedSec(Math.round((Date.now() - startedAt) / 1000)), 500);
    return () => window.clearInterval(t);
  }, [loading, startedAt]);

  const runScan = async (q?: string) => {
    const api = window.stockPulseAPI;
    const query = (q ?? keyword).trim();
    if (!query) {
      setError('Type a keyword first.');
      return;
    }
    setSearchedKeyword(query);
    if (!api) {
      setError('Open this app in Electron (npm run dev) — browser preview has no data providers.');
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    setProgress([]);
    setStartedAt(Date.now());
    setElapsedSec(0);
    try {
      const data = await api.keywordResearch({ keyword: query, type, ai, sort, count, format });
      setResult(data);
      if (data.warnings.length) setNotice(data.warnings.join(' '));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      if (startedAt) setElapsedSec(Math.round((Date.now() - startedAt) / 1000));
    }
  };

  const saveAsset = async (asset: Asset) => {
    await window.stockPulseAPI?.saveAsset(asset);
    setNotice('Saved asset to Saved page.');
  };

  const saveAll = async () => {
    if (!result || !window.stockPulseAPI) return;
    await window.stockPulseAPI.saveSnapshot({
      kind: 'keyword',
      label: `Keyword: ${keyword}`,
      source: result.source,
      assets: result.assets,
      totalDownloads: result.assets.reduce((s, a) => s + (a.downloads ?? 0), 0),
    });
    setNotice('All results saved as a snapshot. Open the Saved page to view them.');
  };

  const displayAssets = result ? sortKeywordAssets(result.assets, sort) : [];
  const allDone = progress.length > 0 && progress.every((p) => p.done);

  return (
    <section>
      <h1 className="page-title">Keyword Research</h1>
      <p className="page-sub">
        Scan any keyword on Adobe Stock and see what actually sells. Enter a keyword to scan; press Track on any result to open that contributor in the tracker.
      </p>

      <form
        className="panel search-panel filter-bar-panel"
        onSubmit={(e) => {
          e.preventDefault();
          void runScan();
        }}
      >
        <div className="search-row filter-bar">
          <div className="field grow">
            <label htmlFor="kw-input">Keyword</label>
            <input id="kw-input" className="input" placeholder="e.g. Valentine's Day" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="kw-type">Type</label>
            <select id="kw-type" className="select" value={type} onChange={(e) => setType(e.target.value as TypeFilter)}>
              <option value="all">All types</option>
              <option value="photo">Photo only</option>
              <option value="illustration">Illustration only</option>
              <option value="vector">Vector only</option>
              <option value="video">Video only</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="kw-format">Format</label>
            <select
              id="kw-format"
              className="select"
              value={format}
              onChange={(e) => {
                const next = e.target.value as FormatFilter;
                setFormat(next);
                // PNG files live under Illustration on Adobe Stock — auto-switch impossible combos.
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
            <label htmlFor="kw-sort">Sort</label>
            <select id="kw-sort" className="select" value={sort} onChange={(e) => setSort(e.target.value as KeywordSort)}>
              <option value="relevance">Relevance</option>
              <option value="most-downloaded">Most downloads</option>
              <option value="recent-downloads">🔥 Recent downloads</option>
              <option value="newest">Newest first</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="kw-ai">AI</label>
            <select id="kw-ai" className="select" value={ai} onChange={(e) => setAi(e.target.value as AiFilter)}>
              <option value="all">All (AI + Non-AI)</option>
              <option value="ai">AI only</option>
              <option value="non-ai">Non-AI only</option>
            </select>
          </div>
          <div className="field" style={{ flex: '0 0 78px' }}>
            <label htmlFor="kw-count">Results</label>
            <input id="kw-count" className="input" type="number" min={1} max={200} value={count} onChange={(e) => setCount(Math.max(1, Math.min(200, Number(e.target.value) || 10)))} style={{ width: '100%' }} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Scanning…' : 'Scan'}
          </button>
        </div>
        <div className="muted small">Free Adobe first · API fallback if needed · PNG = illustration type on Adobe Stock</div>
      </form>

      {(loading || progress.length > 0) && (
        <div className="progress-box mt">
          <div className="row-between">
            <b>{allDone && !loading ? '✓ Scan complete' : 'Scanning…'}</b>
            <span className="muted small">◷ {elapsedSec}s</span>
          </div>
          <div className="progress-bar">
            <div style={{ width: `${progress.length ? Math.round((progress.filter((p) => p.done).length / progress.length) * 100) : 0}%` }} />
          </div>
          {progress.map((p) => (
            <div key={p.stage} className={`check-line ${p.done ? 'done' : ''}`}>
              <span className="tick">{p.done ? '✓' : '…'}</span>
              {p.label}
            </div>
          ))}
          {result ? (
            <div className="muted small">{result.assets.length} results found in total • Total time taken: {Math.round(result.tookMs / 1000)} seconds</div>
          ) : null}
        </div>
      )}

      {error ? <div className="notice error mt">{error}</div> : null}
      {notice ? <div className="notice ok mt">{notice}</div> : null}

      {result ? (
        <>
          <p className="muted small mt">
            “{searchedKeyword || keyword}” — {result.assets.length} results (source: {result.source === 'free' ? 'Free (Adobe)' : 'API key'}) — sorted by{' '}
            {sort === 'recent-downloads' ? 'download pace (downloads per day), so the fastest-selling files come first' : sort.replace('-', ' ')}.
            Adobe does not give download dates; <b>NEW</b> marks files uploaded in the last 30 days.
          </p>
          {displayAssets.length === 0 ? (
            <div className="empty mt">No results for this keyword with the current filters.</div>
          ) : (
            <>
              <div className="asset-grid">
                {displayAssets.map((asset, i) => (
                  <AssetCard
                    key={asset.id}
                    asset={asset}
                    index={i}
                    variant="keyword"
                    copiedLabel={copiedLabel}
                    onCopy={(t, l) => {
                      void navigator.clipboard?.writeText(t);
                      setCopiedLabel(l);
                      window.setTimeout(() => setCopiedLabel(null), 1600);
                    }}
                    onSave={(a) => void saveAsset(a)}
                    onTrackCreator={onTrackCreator}
                  />
                ))}
              </div>
              <div className="mt row-between">
                <button type="button" className="btn btn-primary" onClick={() => void saveAll()}>Save all results</button>
              </div>
            </>
          )}
        </>
      ) : (
        !loading && <div className="empty mt">No scan yet. Try keyword <b>Valentine's Day</b> with sort <b>🔥 Recent downloads</b>.</div>
      )}
    </section>
  );
}
