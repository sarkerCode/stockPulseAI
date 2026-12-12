import { useEffect, useState } from 'react';
import type { SettingsInfo } from '@shared/types';

export default function SettingsPage() {
  const [info, setInfo] = useState<SettingsInfo | null>(null);
  const [keyInput, setKeyInput] = useState('');
  const [googleKeyInput, setGoogleKeyInput] = useState('');
  const [googleBaseUrl, setGoogleBaseUrl] = useState('');
  const [serpKeyInput, setSerpKeyInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void window.stockPulseAPI?.getSettings().then(setInfo).catch((e) => setError(String(e)));
  }, []);

  const save = async () => {
    const api = window.stockPulseAPI;
    if (!api || !keyInput.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setInfo(await api.setApiKey(keyInput.trim()));
      setKeyInput('');
      setNotice('API key saved on this device. It will be used automatically only when the free Adobe provider fails.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    const api = window.stockPulseAPI;
    if (!api) return;
    setInfo(await api.clearApiKey());
    setNotice('API key removed.');
  };

  const saveGoogle = async () => {
    const api = window.stockPulseAPI;
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      setInfo(await api.setGoogleKey(googleKeyInput.trim(), googleBaseUrl.trim()));
      setGoogleKeyInput('');
      setNotice('Google Trends API key saved. Niche Research will use the official API first when a key + base URL are configured.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const clearGoogle = async () => {
    const api = window.stockPulseAPI;
    if (!api) return;
    setInfo(await api.clearGoogleKey());
    setGoogleBaseUrl('');
    setNotice('Google Trends API key removed. Niche Research falls back to free/Apify providers.');
  };

  const saveSerp = async () => {
    const api = window.stockPulseAPI;
    if (!api || !serpKeyInput.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setInfo(await api.setSerpApiKey(serpKeyInput.trim()));
      setSerpKeyInput('');
      setNotice('SerpApi key saved. Niche Research can now use SerpApi (free tier: 250 searches/month) when free direct Trends fails.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const clearSerp = async () => {
    const api = window.stockPulseAPI;
    if (!api) return;
    setInfo(await api.clearSerpApiKey());
    setNotice('SerpApi key removed.');
  };

  return (
    <section>
      <h1 className="page-title">Settings</h1>
      <p className="page-sub">
        StockPulseAI tries free Adobe data first for every scan. The API key below is only a fallback — for example your own Apify token — and is stored encrypted on this laptop.
      </p>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 720 }}>
        <div className="row-between">
          <b>API key (fallback)</b>
          {info ? (
            <span className={`pill ${info.hasApiKey ? 'saved' : 'unsaved'}`}>{info.hasApiKey ? `✓ Saved ${info.maskedKey}` : 'Not saved'}</span>
          ) : (
            <span className="pill">Loading…</span>
          )}
        </div>
        <div className="field">
          <label htmlFor="api-key">Apify API token</label>
          <input
            id="api-key"
            className="input"
            type="password"
            placeholder={info?.hasApiKey ? `Saved ${info.maskedKey} — paste a new token to replace it` : 'Paste token (stored encrypted, never shown again)'}
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            autoComplete="off"
          />
          {info?.hasApiKey ? (
            <div className="key-saved-note">✓ Key saved on this device ({info.maskedKey}). Leave blank to keep it as is.</div>
          ) : (
            <div className="muted small">No key saved — running in free mode. Paste a token above to enable the fallback.</div>
          )}
        </div>
        <div className="row-between">
          <div className="row-between">
            <button type="button" className="btn btn-primary" disabled={busy || !keyInput.trim()} onClick={() => void save()}>
              Save API key
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy || !info?.hasApiKey} onClick={() => void clear()}>
              Remove key
            </button>
          </div>
          <span className="muted small">Free first → API fallback</span>
        </div>
        {notice ? <div className="notice ok">{notice}</div> : null}
        {error ? <div className="notice error">{error}</div> : null}
        <div className="muted small" style={{ lineHeight: 1.6 }}>
          How it works: every scan first calls the free Adobe provider. If Adobe blocks it or returns no download counts, and a key is set here, the same scan automatically retries
          through the paid API on your own credit. No key leaves this device except to that API.
        </div>
      </div>

      <div className="panel mt" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 720 }}>
        <div className="row-between">
          <b>Google Trends API key (optional, free alpha)</b>
          {info ? (
            <span className={`pill ${info.hasGoogleKey ? 'saved' : 'unsaved'}`}>
              {info.hasGoogleKey ? `✓ Saved ${info.googleMaskedKey}` : 'Not saved'}
            </span>
          ) : (
            <span className="pill">Loading…</span>
          )}
        </div>
        <div className="muted small" style={{ lineHeight: 1.6 }}>
          Applied for the official Google Trends API alpha? Paste your free key here (and the base URL from your access docs, if given).
          With a key configured, Niche Research uses the official consistently-scaled data first — better Best-50 comparisons, no
          rate-limit scraping. Without it, the app tries your Apify key, then SerpApi, then the free direct Trends path.
        </div>
        <div className="field">
          <label htmlFor="google-key">Google Trends API key</label>
          <input
            id="google-key"
            className="input"
            type="password"
            placeholder={info?.hasGoogleKey ? `Saved ${info.googleMaskedKey} — paste a new key to replace it` : 'Paste alpha API key (stored encrypted)'}
            value={googleKeyInput}
            onChange={(e) => setGoogleKeyInput(e.target.value)}
            autoComplete="off"
          />
          {info?.hasGoogleKey ? (
            <div className="key-saved-note">✓ Key saved on this device ({info.googleMaskedKey}). Leave blank to keep it as is.</div>
          ) : (
            <div className="muted small">No key saved — official API is skipped (Apify/SerpApi/free direct will be used).</div>
          )}
        </div>
        <div className="field">
          <label htmlFor="google-base">Base URL (from alpha docs, optional)</label>
          <input
            id="google-base"
            className="input"
            placeholder="https://… (leave empty until docs give one)"
            value={googleBaseUrl}
            onChange={(e) => setGoogleBaseUrl(e.target.value)}
          />
          {info?.googleBaseUrl ? <div className="muted small">Saved base URL: {info.googleBaseUrl}</div> : null}
        </div>
        <div className="row-between">
          <div className="row-between">
            <button type="button" className="btn btn-primary" disabled={busy || (!googleKeyInput.trim() && !googleBaseUrl.trim())} onClick={() => void saveGoogle()}>
              Save Google key
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy || !info?.hasGoogleKey} onClick={() => void clearGoogle()}>
              Remove Google key
            </button>
          </div>
          <span className="muted small">Official alpha → Apify → SerpApi → Free direct</span>
        </div>
      </div>

      <div className="panel mt" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 720 }}>
        <div className="row-between">
          <b>SerpApi key (optional, free tier)</b>
          {info ? (
            <span className={`pill ${info.hasSerpApiKey ? 'saved' : 'unsaved'}`}>{info.hasSerpApiKey ? `✓ Saved ${info.serpMaskedKey}` : 'Not saved'}</span>
          ) : (
            <span className="pill">Loading…</span>
          )}
        </div>
        <div className="muted small" style={{ lineHeight: 1.6 }}>
          Separate key from Apify — a SerpApi key will not work in the Apify field above, and vice versa. SerpApi's free tier gives
          250 Google Trends searches/month with clean JSON and no rate-limit blocks from your IP. In Niche Research it runs after
          Apify and before the free direct path. Results are cached 24h locally, so repeat scans don't burn quota.
        </div>
        <div className="field">
          <label htmlFor="serp-key">SerpApi API key</label>
          <input
            id="serp-key"
            className="input"
            type="password"
            placeholder={info?.hasSerpApiKey ? `Saved ${info.serpMaskedKey} — paste a new key to replace it` : 'Paste SerpApi key (stored encrypted)'}
            value={serpKeyInput}
            onChange={(e) => setSerpKeyInput(e.target.value)}
            autoComplete="off"
          />
          {info?.hasSerpApiKey ? (
            <div className="key-saved-note">✓ Key saved on this device ({info.serpMaskedKey}). Leave blank to keep it as is.</div>
          ) : (
            <div className="muted small">No key saved — SerpApi step is skipped. Paste a key above to enable it (250 free searches/month).</div>
          )}
        </div>
        <div className="row-between">
          <div className="row-between">
            <button type="button" className="btn btn-primary" disabled={busy || !serpKeyInput.trim()} onClick={() => void saveSerp()}>
              Save SerpApi key
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy || !info?.hasSerpApiKey} onClick={() => void clearSerp()}>
              Remove SerpApi key
            </button>
          </div>
          <span className="muted small">250 free searches/month</span>
        </div>
      </div>
    </section>
  );
}
