import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { Asset, AssetSource, AuditProfile, AuditProfileInput, Snapshot } from '../shared/types.ts';

interface ProfileCacheEntry {
  assets: Asset[];
  scannedAt: string;
  source: AssetSource;
}

interface StoreFile {
  snapshots: Snapshot[];
  savedAssets: Asset[];
  profiles: AuditProfile[];
  profileCache: Record<string, ProfileCacheEntry>;
  nicheCache: Record<string, { data: unknown; fetchedAt: string }>;
}

function storePath(): string {
  return path.join(app.getPath('userData'), 'stockpulse-data.json');
}

function readStore(): StoreFile {
  try {
    const parsed = JSON.parse(fs.readFileSync(storePath(), 'utf-8')) as StoreFile;
    return {
      snapshots: parsed.snapshots ?? [],
      savedAssets: parsed.savedAssets ?? [],
      profiles: parsed.profiles ?? [],
      profileCache: parsed.profileCache ?? {},
      nicheCache: parsed.nicheCache ?? {},
    };
  } catch {
    return { snapshots: [], savedAssets: [], profiles: [], profileCache: {}, nicheCache: {} };
  }
}

function writeStore(data: StoreFile): void {
  fs.mkdirSync(path.dirname(storePath()), { recursive: true });
  fs.writeFileSync(storePath(), JSON.stringify(data), 'utf-8');
}

export function listSnapshots(): Snapshot[] {
  return readStore().snapshots;
}

export function saveSnapshot(input: Omit<Snapshot, 'id' | 'createdAt'>): Snapshot[] {
  const store = readStore();
  const snapshot: Snapshot = {
    ...input,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  store.snapshots = [snapshot, ...store.snapshots].slice(0, 50);
  writeStore(store);
  return store.snapshots;
}

export function deleteSnapshot(id: string): Snapshot[] {
  const store = readStore();
  store.snapshots = store.snapshots.filter((s) => s.id !== id);
  writeStore(store);
  return store.snapshots;
}

export function listSavedAssets(): Asset[] {
  return readStore().savedAssets;
}

export function saveAsset(asset: Asset): Asset[] {
  const store = readStore();
  if (!store.savedAssets.some((a) => a.id === asset.id)) {
    store.savedAssets = [asset, ...store.savedAssets];
  }
  writeStore(store);
  return store.savedAssets;
}

export function deleteSavedAsset(id: string): Asset[] {
  const store = readStore();
  store.savedAssets = store.savedAssets.filter((a) => a.id !== id);
  writeStore(store);
  return store.savedAssets;
}

// ---- Audit profiles + per-profile asset cache ----

export function listProfiles(): AuditProfile[] {
  return readStore().profiles;
}

export function getProfile(id: string): AuditProfile | null {
  return readStore().profiles.find((p) => p.id === id) ?? null;
}

export function addProfile(input: AuditProfileInput): AuditProfile[] {
  const store = readStore();
  const profile: AuditProfile = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: input.label.trim() || `Contributor ${input.creatorId}`,
    creatorId: input.creatorId.replace(/\D/g, ''),
    creatorName: null,
    type: input.type,
    allAiMade: input.allAiMade,
    lastScanAt: null,
    lastScanIds: [],
    lastAssetCount: 0,
  };
  store.profiles = [...store.profiles, profile];
  writeStore(store);
  return store.profiles;
}

export function deleteProfile(id: string): AuditProfile[] {
  const store = readStore();
  store.profiles = store.profiles.filter((p) => p.id !== id);
  delete store.profileCache[id];
  writeStore(store);
  return store.profiles;
}

export function getProfileCache(id: string): ProfileCacheEntry | null {
  return readStore().profileCache[id] ?? null;
}

export function setProfileCache(id: string, entry: ProfileCacheEntry): void {
  const store = readStore();
  store.profileCache[id] = entry;
  writeStore(store);
}

// ---- Niche Research caches (trends bundles + Adobe competition), TTL handled by callers ----

export function getNicheCache(key: string): { data: unknown; fetchedAt: string } | null {
  return readStore().nicheCache[key] ?? null;
}

export function setNicheCache(key: string, data: unknown): void {
  const store = readStore();
  store.nicheCache[key] = { data, fetchedAt: new Date().toISOString() };
  // Bound cache growth on this small laptop: drop oldest entries beyond 400 keys.
  const keys = Object.keys(store.nicheCache);
  if (keys.length > 400) {
    keys
      .map((k) => ({ k, t: store.nicheCache[k].fetchedAt }))
      .sort((a, b) => a.t.localeCompare(b.t))
      .slice(0, keys.length - 400)
      .forEach(({ k }) => delete store.nicheCache[k]);
  }
  writeStore(store);
}

export function updateProfileAfterScan(
  id: string,
  patch: { creatorName?: string | null; lastScanAt: string; lastScanIds: string[]; lastAssetCount: number },
): void {
  const store = readStore();
  store.profiles = store.profiles.map((p) =>
    p.id === id
      ? {
          ...p,
          creatorName: patch.creatorName ?? p.creatorName,
          lastScanAt: patch.lastScanAt,
          lastScanIds: patch.lastScanIds,
          lastAssetCount: patch.lastAssetCount,
        }
      : p,
  );
  writeStore(store);
}
