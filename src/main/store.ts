import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { Asset, Snapshot } from '../shared/types.ts';

interface StoreFile {
  snapshots: Snapshot[];
  savedAssets: Asset[];
}

function storePath(): string {
  return path.join(app.getPath('userData'), 'stockpulse-data.json');
}

function readStore(): StoreFile {
  try {
    const parsed = JSON.parse(fs.readFileSync(storePath(), 'utf-8')) as StoreFile;
    return { snapshots: parsed.snapshots ?? [], savedAssets: parsed.savedAssets ?? [] };
  } catch {
    return { snapshots: [], savedAssets: [] };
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
