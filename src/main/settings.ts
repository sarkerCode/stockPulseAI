import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { SettingsInfo } from '../shared/types.ts';

interface SettingsFile {
  apiKeyEncrypted?: string; // base64 from safeStorage (Windows DPAPI)
  apiKeyPlain?: string; // fallback only when safeStorage is unavailable
}

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

function readFile(): SettingsFile {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf-8')) as SettingsFile;
  } catch {
    return {};
  }
}

function writeFile(data: SettingsFile): void {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(data), 'utf-8');
}

export function getApiKey(): string | null {
  const data = readFile();
  if (data.apiKeyEncrypted && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(data.apiKeyEncrypted, 'base64'));
    } catch {
      return null;
    }
  }
  return data.apiKeyPlain ?? null;
}

export function setApiKey(key: string): SettingsInfo {
  const trimmed = key.trim();
  if (!trimmed) return clearApiKey();
  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(trimmed).toString('base64');
    writeFile({ apiKeyEncrypted: encrypted });
  } else {
    writeFile({ apiKeyPlain: trimmed });
  }
  return getSettingsInfo();
}

export function clearApiKey(): SettingsInfo {
  writeFile({});
  return getSettingsInfo();
}

export function getSettingsInfo(): SettingsInfo {
  const key = getApiKey();
  if (!key) return { hasApiKey: false, maskedKey: null };
  const tail = key.slice(-4);
  return { hasApiKey: true, maskedKey: `••••${tail}` };
}
