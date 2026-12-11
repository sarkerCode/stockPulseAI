import { useEffect, useMemo, useState } from 'react';
import { RULE_DESCRIPTIONS, buildAuditFilesCsv, buildAuditIssuesCsv, issuesByAssetId } from '@shared/audit';
import { topKeywords } from '@shared/logic';
import type {
  Asset,
  AuditIssue,
  AuditProfile,
  AuditScanResult,
  AuditSeverity,
  ProgressEvent,
  TypeFilter,
} from '@shared/types';
import AssetCard from '../components/AssetCard.tsx';

type ReportFilter = 'all' | 'problems' | 'no-ai' | 'downloaded';

const SEV_ORDER: Record<AuditSeverity, number> = { high: 0, medium: 1, low: 2 };

function extractCreatorId(value: string): string {
  const fromUrl = value.match(/contributor\/(\d+)/i);
  return fromUrl ? fromUrl[1] : value.replace(/\D/g, '');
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

export default function AuditPage() {
  const api = window.stockPulseAPI;
  const [profiles, setProfiles] = useState<AuditProfile[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [creatorInput, setCreatorInput] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [allAiMade, setAllAiMade] = useState(true);
  const [fresh, setFresh] = useState(false);
  const [newOnly, setNewOnly] = useState(false);
  const [results, setResults] = useState<Record<string, AuditScanResult>>({});
  const [filter, setFilter] = useState<ReportFilter>('all');
  const [scanningLabel, setScanningLabel] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!api) return;
    void api.listProfiles().then((list) => {
      setProfiles(list);
      if (list[0]) setActiveId(list[0].id);
    });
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

  const activeProfile = profiles.find((p) => p.id === activeId) ?? null;
  const activeResult = activeId ? results[activeId] ?? null : null;
  const report = activeResult?.report ?? null;
  const assets = activeResult?.assets ?? [];
  const byAsset = useMemo(() => (report ? issuesByAssetId(report) : new Map<string, AuditIssue[]>()), [report]);

  const filteredAssets = useMemo(() => {
    if (!report) return [];
    if (filter === 'problems') return assets.filter((a) => byAsset.has(a.id));
    if (filter === 'no-ai') {
      const ids = new Set(report.issues.filter((i) => i.ruleId === 'ai-mark-missing').map((i) => i.assetId));
      return assets.filter((a) => ids.has(a.id));
    }
    if (filter === 'downloaded') return assets.filter((a) => (a.downloads ?? 0) > 0);
    return assets;
  }, [assets, byAsset, filter, report]);

  const addProfile = async () => {
    if (!api) return;
    const creatorId = extractCreatorId(creatorInput);
    if (!creatorId) {
      setError('Paste a contributor ID or profile link first.');
      return;
    }
    setError(null);
    const list = await api.addProfile({ label: label.trim(), creatorId, type, allAiMade });
    setProfiles(list);
    const added = list[list.length - 1];
    if (added) setActiveId(added.id);
    setLabel('');
    setCreatorInput('');
    setNotice('Profile saved. Press "Scan this profile" — the first scan caches the whole portfolio locally.');
  };

  const scanOne = async (profile: AuditProfile): Promise<AuditScanResult | null> => {
    if (!api) return null;
    setScanningLabel(`Scanning ${profile.label}…`);
    setProgress([]);
    try {
      const result = await api.scanProfile(profile.id, { fresh, newOnly });
      setResults((prev) => ({ ...prev, [profile.id]: result }));
      setProfiles(await api.listProfiles());
      return result;
    } catch (err) {
      setError(`Scan failed for ${profile.label}: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    } finally {
      setScanningLabel(null);
    }
  };

  const scanAll = async () => {
    setError(null);
    setNotice(null);
    for (const profile of profiles) {
      const result = await scanOne(profile);
      if (result?.warnings.length) setNotice((prev) => [prev, ...result.warnings].filter(Boolean).join(' '));
    }
  };

  const ruleGroups = useMemo(() => {
    if (!report) return [];
    const groups = new Map<string, { ruleId: string; label: string; severity: AuditSeverity; description: string; fileIds: string[] }>();
    for (const issue of report.issues) {
      const g = groups.get(issue.ruleId) ?? {
        ruleId: issue.ruleId,
        label: issue.label,
        severity: issue.severity,
        description: RULE_DESCRIPTIONS[issue.ruleId]?.description ?? '',
        fileIds: [],
      };
      if (!g.fileIds.includes(issue.assetId)) g.fileIds.push(issue.assetId);
      groups.set(issue.ruleId, g);
    }
    return [...groups.values()].sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || b.fileIds.length - a.fileIds.length);
  }, [report]);

  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const keywords = useMemo(() => topKeywords(assets, 12), [assets]);

  const saveReport = async () => {
    if (!api || !report) return;
    await api.saveSnapshot({
      kind: 'audit',
      label: `Audit ${report.label}`,
      source: report.source,
      assets,
      totalDownloads: report.totalDownloads,
    });
    setNotice('Audit report saved. Open the Saved page to view it.');
  };

  const openAsset = (asset: Asset) => {
    if (api) void api.openExternal(asset.url);
    else window.open(asset.url, '_blank');
  };

  const gradeLabel = report
    ? report.grade === 'safe'
      ? 'Safe ✓'
      : report.grade === 'high'
        ? 'High risk'
        : report.grade === 'medium'
          ? 'Medium risk'
          : 'Low risk'
    : null;

  return (
    <section>
      <h1 className="page-title">Profile Audit</h1>
      <p className="page-sub">
        Check a contributor portfolio against Adobe's title, keyword, category and generative-AI rules. First scan caches the portfolio on
        this laptop — later scans are instant, and “New files only” audits just what was added since last time.
      </p>

      <div className="audit-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <b>Profiles ({profiles.length})</b>
            {profiles.length === 0 ? (
              <div className="muted small">No profiles yet. Add your first one below.</div>
            ) : (
              profiles.map((p) => (
                <div key={p.id} className={`profile-item ${p.id === activeId ? 'active' : ''}`}>
                  <button type="button" className="profile-main" onClick={() => setActiveId(p.id)}>
                    <span className="profile-label">{p.label}</span>
                    <span className="muted small">
                      {p.creatorName ? `${p.creatorName} · ` : ''}
                      {p.creatorId}
                      {p.lastScanAt ? ` · scanned ${new Date(p.lastScanAt).toLocaleDateString()} · ${p.lastAssetCount} files` : ' · Not scanned'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    title="Delete profile and its cache"
                    onClick={() => {
                      if (!api) return;
                      void api.deleteProfile(p.id).then((list) => {
                        setProfiles(list);
                        setResults((prev) => {
                          const next = { ...prev };
                          delete next[p.id];
                          return next;
                        });
                        if (activeId === p.id) setActiveId(list[0]?.id ?? null);
                      });
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>

          <form
            className="panel"
            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            onSubmit={(e) => {
              e.preventDefault();
              void addProfile();
            }}
          >
            <b>Add profile</b>
            <div className="field">
              <label htmlFor="audit-label">Name / label</label>
              <input id="audit-label" className="input" placeholder="e.g. My profile / Student — Rafi" value={label} onChange={(e) => setLabel(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="audit-link">Adobe Stock portfolio link / ID</label>
              <input
                id="audit-link"
                className="input"
                placeholder="https://stock.adobe.com/contributor/21…"
                value={creatorInput}
                onChange={(e) => setCreatorInput(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="audit-type">File types</label>
              <select id="audit-type" className="select" value={type} onChange={(e) => setType(e.target.value as TypeFilter)}>
                <option value="all">All types (Photo + Vector + Illustrative)</option>
                <option value="photo">Photo only</option>
                <option value="vector">Vector only</option>
                <option value="illustration">Illustration only</option>
                <option value="video">Video only</option>
              </select>
            </div>
            <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={allAiMade} onChange={(e) => setAllAiMade(e.target.checked)} style={{ marginTop: 2 }} />
              <span>All files in this profile are AI-made (so a missing AI mark counts as a risk)</span>
            </label>
            <button type="submit" className="btn btn-primary">+ Add profile</button>
          </form>

          <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <b>Scan options</b>
            <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={fresh} onChange={(e) => setFresh(e.target.checked)} style={{ marginTop: 2 }} />
              <span>Scan fresh, ignoring cache</span>
            </label>
            <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={newOnly} onChange={(e) => setNewOnly(e.target.checked)} style={{ marginTop: 2 }} />
              <span>Check new files only — files added since the last scan (report covers only the new ones)</span>
            </label>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!activeProfile || !!scanningLabel}
              onClick={() => activeProfile && void scanOne(activeProfile)}
            >
              {scanningLabel && activeProfile ? 'Scanning…' : 'Scan this profile'}
            </button>
            <button type="button" className="btn" disabled={profiles.length === 0 || !!scanningLabel} onClick={() => void scanAll()}>
              Scan all profiles
            </button>
            <div className="muted small" style={{ lineHeight: 1.6 }}>
              Only a public link/ID is needed — never anyone's Adobe password. First scan caches the portfolio locally; later scans reuse
              the cache unless “Scan fresh” is on.
            </div>
          </div>
        </div>

        <div>
          {error ? <div className="notice error" style={{ marginBottom: 12 }}>{error}</div> : null}
          {notice ? <div className="notice ok" style={{ marginBottom: 12 }}>{notice}</div> : null}

          {scanningLabel ? (
            <div className="progress-box" style={{ marginBottom: 14 }}>
              <b>{scanningLabel}</b>
              <div className="progress-bar">
                <div style={{ width: `${progress.length ? Math.round((progress.filter((p) => p.done).length / progress.length) * 100) : 8}%` }} />
              </div>
              {progress.map((p) => (
                <div key={p.stage} className={`check-line ${p.done ? 'done' : ''}`}>
                  <span className="tick">{p.done ? '✓' : '…'}</span>
                  {p.label}
                </div>
              ))}
            </div>
          ) : null}

          {!report ? (
            <>
              <div className="panel">
                <b>Profile Report</b>
                <p className="muted small">Pick a profile and press “Scan this profile”. First scan downloads and caches the portfolio; after that, reports open instantly from cache.</p>
              </div>
              <div className="panel mt">
                <b>What gets checked</b>
                <p className="small" style={{ lineHeight: 1.7, color: 'var(--muted)' }}>
                  <b style={{ color: 'var(--text)' }}>AI mark:</b> whether each file has the “Created using generative AI tools” checkmark.{' '}
                  <b style={{ color: 'var(--text)' }}>Title:</b> empty/very short/over ~70 characters, ALL CAPS, duplicates, keyword-stuffed,
                  brand/famous-person names, prompt/camera/file traces.{' '}
                  <b style={{ color: 'var(--text)' }}>Keywords:</b> count (0 / &lt;10 / &gt;49), duplicates, whether the title's core words are in
                  the top 10, prohibited words.{' '}
                  <b style={{ color: 'var(--text)' }}>Category:</b> empty, plus possible mismatch with the title/keyword subject (shown as
                  “possible” — final check is by eye). Metadata-level only — what is inside the images (logos, faces, rights, quality) still
                  needs a human eye.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="panel">
                <div className="row-between">
                  <b style={{ fontSize: 16 }}>{report.label}</b>
                  {gradeLabel ? <span className={`grade-badge grade-${report.grade}`}>{gradeLabel}</span> : null}
                </div>
                <div className="muted small mt">
                  Creator ID: {report.creatorId}
                  {report.creatorName ? ` (${report.creatorName})` : ''} · Scanned {new Date(report.scannedAt).toLocaleString()} · {report.totalFiles} files total
                  {activeResult?.fromCache ? ' · from cache' : ''}
                  {activeResult && activeResult.newCount != null ? ` · ${activeResult.newCount} new file(s) audited` : ''} ·{' '}
                  Title problems in {report.titleProblemFiles} files, keyword problems in {report.keywordProblemFiles} files, category suspects in{' '}
                  {report.categorySuspects} files.
                </div>
                <div className="stats-row" style={{ marginBottom: 0 }}>
                  <div className="stat-card"><div className="stat-num">{report.totalFiles}</div><div className="stat-label">Files scanned</div></div>
                  <div className="stat-card"><div className="stat-num" style={{ color: 'var(--mint)' }}>{report.aiPresent}</div><div className="stat-label">AI mark present ✓</div></div>
                  <div className="stat-card"><div className="stat-num" style={{ color: report.noAiMark ? 'var(--danger)' : undefined }}>{report.noAiMark}</div><div className="stat-label">No AI mark</div></div>
                  <div className="stat-card"><div className="stat-num" style={{ color: report.filesWithProblems ? 'var(--amber)' : undefined }}>{report.filesWithProblems}</div><div className="stat-label">Files with problems (any)</div></div>
                  <div className="stat-card"><div className="stat-num">{report.totalDownloads.toLocaleString()}</div><div className="stat-label">Total downloads</div></div>
                </div>
                {keywords.length > 0 ? (
                  <>
                    <div className="mt"><b>Top keywords (most used in this portfolio)</b></div>
                    <div className="chips">
                      {keywords.map((k) => (
                        <span className="chip" key={k.keyword}>{k.keyword} <b>×{k.count}</b></span>
                      ))}
                    </div>
                  </>
                ) : null}
                <div className="search-row mt">
                  <button type="button" className="btn btn-primary btn-sm" disabled={!activeProfile || !!scanningLabel} onClick={() => activeProfile && void scanOne(activeProfile)}>
                    Scan this profile
                  </button>
                  {(
                    [
                      ['all', 'All files'],
                      ['problems', 'Problems only'],
                      ['no-ai', 'No AI mark only'],
                      ['downloaded', 'Downloaded'],
                    ] as [ReportFilter, string][]
                  ).map(([value, text]) => (
                    <button key={value} type="button" className={`btn btn-sm ${filter === value ? 'btn-amber' : 'btn-ghost'}`} onClick={() => setFilter(value)}>
                      {text}
                    </button>
                  ))}
                </div>
                <div className="search-row mt">
                  <button type="button" className="btn btn-sm" onClick={() => downloadCsv(`stockpulseai-audit-${report.creatorId}-files.csv`, buildAuditFilesCsv(filteredAssets, report.issues))}>
                    Download files CSV
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => downloadCsv(`stockpulseai-audit-${report.creatorId}-issues.csv`, buildAuditIssuesCsv(report, assets))}>
                    Download issues CSV
                  </button>
                  <button type="button" className="btn btn-sm btn-amber" onClick={() => void saveReport()}>Save report</button>
                  <span className="muted small">
                    {filteredAssets.length} file(s) shown · {report.issues.length} issue row(s) across {report.filesWithProblems} checked file(s)
                  </span>
                </div>
              </div>

              {ruleGroups.length > 0 ? (
                <div className="panel mt">
                  <b>Guideline audit</b>
                  <div className="muted small">Metadata-level guideline check — what is inside the images (logos, faces, rights, quality) still needs a human eye.</div>
                  <div className="mt">
                    <b>
                      {report.grade === 'safe'
                        ? 'Safe — no metadata problems found.'
                        : report.grade === 'high'
                          ? 'High risk — fix the high-risk items before uploading more.'
                          : report.grade === 'medium'
                            ? 'Medium risk — clean these up before further uploads.'
                            : 'Low risk — small clean-ups recommended.'}
                    </b>
                    <div className="muted small">
                      <span style={{ color: 'var(--danger)' }}>High risk: {report.highCount}</span> ·{' '}
                      <span style={{ color: 'var(--amber)' }}>Medium risk: {report.mediumCount}</span> · Low risk: {report.lowCount} (rule hits — one
                      file can count in several rules, so these need not add up to the file count)
                    </div>
                  </div>
                  {ruleGroups.map((g) => {
                    const affected = g.fileIds.map((id) => assetById.get(id)).filter((a): a is Asset => !!a);
                    return (
                      <div className="rule-group" key={g.ruleId}>
                        <div className="row-between">
                          <span>
                            <span className={`pill sev-pill sev-${g.severity}`}>{g.severity} risk</span>{' '}
                            <b>{g.label}</b> <span className="muted small">{affected.length} file(s)</span>
                          </span>
                        </div>
                        {g.description ? <div className="muted small">{g.description}</div> : null}
                        <div className="muted small">Files with this problem:</div>
                        <div className="mini-file-row">
                          {affected.slice(0, 6).map((a) => (
                            <button type="button" className="mini-file" key={a.id} onClick={() => openAsset(a)} title={a.title}>
                              {a.thumbnailUrl ? <img src={a.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="mini-thumb-ph" />}
                              <span className="mini-file-text">
                                <span className="mini-file-title">{a.title}</span>
                                <span className="muted small">ID: {a.id} ↗</span>
                              </span>
                            </button>
                          ))}
                          {affected.length > 6 ? <span className="muted small">+{affected.length - 6} more in the grid below</span> : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {filteredAssets.length === 0 ? (
                <div className="empty mt">No files match this filter in the checked set.</div>
              ) : (
                <div className="asset-grid">
                  {filteredAssets.map((asset, i) => (
                    <AssetCard
                      key={asset.id}
                      asset={asset}
                      index={i}
                      variant="audit"
                      issues={byAsset.get(asset.id) ?? []}
                      copiedLabel={null}
                      onCopy={() => undefined}
                      onSave={(a) => void api?.saveAsset(a).then(() => setNotice('Saved asset to Saved page.'))}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
