import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { SettingsInfo } from '../shared/types.ts';

interface SettingsFile {
  apiKeyEncrypted?: string; // base64 from safeStorage (Windows DPAPI)
  apiKeyPlain?: string; // fallback only when safeStorage is unavailable
  googleKeyEncrypted?: string; // official Google Trends API (alpha) key, optional
  googleKeyPlain?: string;
  googleBaseUrl?: string; // optional alpha endpoint base URL from the access invite/docs
  serpApiKeyEncrypted?: string; // SerpApi key (separate from Apify — not interchangeable)
  serpApiKeyPlain?: string;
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

export function getGoogleKey(): string | null {
  const data = readFile();
  if (data.googleKeyEncrypted && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(data.googleKeyEncrypted, 'base64'));
    } catch {
      return null;
    }
  }
  return data.googleKeyPlain ?? null;
}

export function getGoogleBaseUrl(): string | null {
  return readFile().googleBaseUrl?.trim() || null;
}

export function setGoogleKey(key: string, baseUrl: string): SettingsInfo {
  const trimmed = key.trim();
  const data = readFile();
  if (!trimmed) {
    delete data.googleKeyEncrypted;
    delete data.googleKeyPlain;
  } else if (safeStorage.isEncryptionAvailable()) {
    data.googleKeyEncrypted = safeStorage.encryptString(trimmed).toString('base64');
    delete data.googleKeyPlain;
  } else {
    data.googleKeyPlain = trimmed;
    delete data.googleKeyEncrypted;
  }
  const url = baseUrl.trim();
  if (url) data.googleBaseUrl = url;
  else delete data.googleBaseUrl;
  writeFile(data);
  return getSettingsInfo();
}

export function clearGoogleKey(): SettingsInfo {
  const data = readFile();
  delete data.googleKeyEncrypted;
  delete data.googleKeyPlain;
  writeFile(data);
  return getSettingsInfo();
}

export function getSerpApiKey(): string | null {
  const data = readFile();
  if (data.serpApiKeyEncrypted && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(data.serpApiKeyEncrypted, 'base64'));
    } catch {
      return null;
    }
  }
  return data.serpApiKeyPlain ?? null;
}

export function setSerpApiKey(key: string): SettingsInfo {
  const trimmed = key.trim();
  const data = readFile();
  if (!trimmed) {
    delete data.serpApiKeyEncrypted;
    delete data.serpApiKeyPlain;
  } else if (safeStorage.isEncryptionAvailable()) {
    data.serpApiKeyEncrypted = safeStorage.encryptString(trimmed).toString('base64');
    delete data.serpApiKeyPlain;
  } else {
    data.serpApiKeyPlain = trimmed;
    delete data.serpApiKeyEncrypted;
  }
  writeFile(data);
  return getSettingsInfo();
}

export function clearSerpApiKey(): SettingsInfo {
  const data = readFile();
  delete data.serpApiKeyEncrypted;
  delete data.serpApiKeyPlain;
  writeFile(data);
  return getSettingsInfo();
}

export function getSettingsInfo(): SettingsInfo {
  const key = getApiKey();
  const googleKey = getGoogleKey();
  const serpKey = getSerpApiKey();
  const mask = (k: string) => `••••${k.slice(-4)}`;
  return {
    hasApiKey: !!key,
    maskedKey: key ? mask(key) : null,
    hasGoogleKey: !!googleKey,
    googleMaskedKey: googleKey ? mask(googleKey) : null,
    googleBaseUrl: getGoogleBaseUrl(),
    hasSerpApiKey: !!serpKey,
    serpMaskedKey: serpKey ? mask(serpKey) : null,
  };
}
