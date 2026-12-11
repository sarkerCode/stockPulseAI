import { useEffect, useState } from 'react';
import type { SettingsInfo } from '@shared/types';

export default function SettingsPage() {
  const [info, setInfo] = useState<SettingsInfo | null>(null);
  const [keyInput, setKeyInput] = useState('');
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
            <span className={`pill ${info.hasApiKey ? 'nonai' : ''}`}>{info.hasApiKey ? `Set ${info.maskedKey}` : 'Not set — free mode'}</span>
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
            placeholder="Paste token (stored encrypted, never shown again)"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            autoComplete="off"
          />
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
    </section>
  );
}
