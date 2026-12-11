import { buildAuditReport } from '../shared/audit.ts';
import type { AuditScanResult, ProgressEvent } from '../shared/types.ts';
import { trackContributorWithFallback } from './providers/router.ts';
import { getProfile, getProfileCache, setProfileCache, updateProfileAfterScan } from './store.ts';

type ProgressFn = (event: ProgressEvent) => void;

// Scan one audit profile with portfolio caching:
// - cached + not fresh + not newOnly  -> instant report from cache (no network, no re-read)
// - newOnly + cache                   -> fetch current portfolio, audit ONLY ids not in cache
// - otherwise                         -> full scan, then store the full portfolio in cache
export async function scanProfileAudit(
  profileId: string,
  options: { fresh: boolean; newOnly: boolean },
  progress: ProgressFn,
): Promise<AuditScanResult> {
  const profile = getProfile(profileId);
  if (!profile) throw new Error('Audit profile not found. It may have been deleted.');
  const cache = getProfileCache(profileId);

  if (cache && !options.fresh && !options.newOnly) {
    progress({ stage: 'audit-cache', label: 'Using saved portfolio cache', done: true });
    const report = buildAuditReport(profile, cache.assets, cache.source, cache.scannedAt);
    return {
      source: cache.source,
      report,
      assets: cache.assets,
      allAssetsCount: cache.assets.length,
      newCount: null,
      fromCache: true,
      warnings: [`Loaded from local cache (scanned ${new Date(cache.scannedAt).toLocaleString()}). Enable "Scan fresh" to re-download.`],
    };
  }

  progress({ stage: 'audit-scan', label: `Scanning ${profile.label}…`, done: false });
  const result = await trackContributorWithFallback(
    { creatorId: profile.creatorId, type: profile.type, ai: 'all', sort: 'relevance', limit: 0 },
    progress,
  );
  const fullAssets = result.assets;
  if (fullAssets.length === 0) {
    throw new Error('No assets returned for this profile — the previous cache (if any) was kept. Try again in a moment.');
  }

  const cachedIds = new Set(cache?.assets.map((a) => a.id) ?? []);
  const isNewOnly = options.newOnly && cache != null;
  const checkedAssets = isNewOnly ? fullAssets.filter((a) => !cachedIds.has(a.id)) : fullAssets;

  const nowIso = new Date().toISOString();
  setProfileCache(profileId, { assets: fullAssets, scannedAt: nowIso, source: result.source });
  updateProfileAfterScan(profileId, {
    creatorName: fullAssets.find((a) => a.creatorName)?.creatorName ?? null,
    lastScanAt: nowIso,
    lastScanIds: fullAssets.map((a) => a.id),
    lastAssetCount: fullAssets.length,
  });

  progress({ stage: 'audit-scan', label: `Scanned ${profile.label}`, done: true });
  const report = buildAuditReport(profile, checkedAssets, result.source, nowIso);
  const warnings = [...result.warnings];
  if (isNewOnly) {
    warnings.push(`New files only: audited ${checkedAssets.length} new file(s) of ${fullAssets.length} total (portfolio listing was refreshed, old files were not re-audited).`);
  }
  return {
    source: result.source,
    report,
    assets: checkedAssets,
    allAssetsCount: fullAssets.length,
    newCount: isNewOnly ? checkedAssets.length : null,
    fromCache: false,
    warnings,
  };
}
