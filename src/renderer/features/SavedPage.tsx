import { useEffect, useState } from 'react';
import { formatVolume } from '@shared/trends';
import type { Asset, Snapshot } from '@shared/types';
import AssetCard from '../components/AssetCard.tsx';

export default function SavedPage() {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<'snapshots' | 'assets'>('snapshots');
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const api = window.stockPulseAPI;
    if (!api) return;
    try {
      setSnapshots(await api.listSnapshots());
      setAssets(await api.listSavedAssets());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const active = snapshots.find((s) => s.id === openId) ?? null;

  return (
    <section>
      <h1 className="page-title">Saved</h1>
      <p className="page-sub">Snapshots and single assets you saved from the Contributor Tracker and Keyword Research. Stored locally on this laptop.</p>

      {error ? <div className="notice error">{error}</div> : null}

      <div className="search-row mt" style={{ marginBottom: 14 }}>
        <button type="button" className={`btn btn-sm ${tab === 'snapshots' ? 'btn-primary' : ''}`} onClick={() => setTab('snapshots')}>
          Snapshots ({snapshots.length})
        </button>
        <button type="button" className={`btn btn-sm ${tab === 'assets' ? 'btn-primary' : ''}`} onClick={() => setTab('assets')}>
          Saved assets ({assets.length})
        </button>
      </div>

      {tab === 'snapshots' ? (
        snapshots.length === 0 ? (
          <div className="empty">No snapshots yet. Run a track or keyword scan and press “Save snapshot” / “Save all results”.</div>
        ) : (
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {snapshots.map((s) => (
              <div className="row-between" key={s.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
                <div>
                  <b>{s.label}</b>
                  <div className="muted small">
                    {s.kind} · {s.assets.length} files · {s.totalDownloads.toLocaleString()} downloads · {s.source} · {new Date(s.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="row-between">
                  <button type="button" className="btn btn-sm" onClick={() => setOpenId(openId === s.id ? null : s.id)}>
                    {openId === s.id ? 'Close' : 'View'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => void window.stockPulseAPI?.deleteSnapshot(s.id).then(setSnapshots)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : assets.length === 0 ? (
        <div className="empty">No saved assets yet. Press Save on any result card.</div>
      ) : (
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {assets.map((a) => (
            <div className="row-between" key={a.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
              <div>
                <b>{a.title}</b>
                <div className="muted small">↓ {a.downloads ?? '—'} · {a.creatorName} ({a.creatorId}) · {a.mediaType}</div>
              </div>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => void window.stockPulseAPI?.deleteSavedAsset(a.id).then(setAssets)}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      {active ? (
        <>
          <div className="section-head">
            <h2>{active.label}</h2>
            <span className="muted small">{active.assets.length} files · saved {new Date(active.createdAt).toLocaleString()}</span>
          </div>
          {active.nicheRows && active.nicheRows.length > 0 ? (
            <div className="panel" style={{ overflowX: 'auto', padding: 0, marginTop: 12 }}>
              <table className="data-table">
                <thead>
                  <tr><th>#</th><th>Keyword</th><th>Search vol.</th><th>Interest</th><th>Trend 90d</th><th>Peak</th><th>Top country</th><th>Opportunity</th></tr>
                </thead>
                <tbody>
                  {active.nicheRows.map((r) => (
                    <tr key={r.keyword}>
                      <td>{r.rank}</td>
                      <td className="kw-cell">{r.keyword}</td>
                      <td>{formatVolume(r.searchVolume, r.volumeKind)}</td>
                      <td>{r.avgInterest != null ? Math.round(r.avgInterest) : '—'}</td>
                      <td>{r.deltaPct90 != null ? `${r.deltaPct90}%` : '—'}</td>
                      <td>{r.peakMonth ?? '—'}</td>
                      <td>{r.topCountry ?? '—'}</td>
                      <td>{r.opportunity ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="asset-grid">
              {active.assets.map((asset, i) => (
                <AssetCard key={asset.id} asset={asset} index={i} variant="contributor" copiedLabel={null} onCopy={() => undefined} onSave={() => undefined} />
              ))}
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}
