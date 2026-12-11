import { useEffect, useState } from 'react';
import ContributorTracker from './features/ContributorTracker.tsx';
import KeywordResearch from './features/KeywordResearch.tsx';
import AuditPage from './features/AuditPage.tsx';
import NicheResearchPage from './features/NicheResearchPage.tsx';
import SavedPage from './features/SavedPage.tsx';
import SettingsPage from './features/SettingsPage.tsx';

type Page = 'contributor' | 'keyword' | 'audit' | 'niche' | 'saved' | 'settings';

const NAV: { id: Page; label: string }[] = [
  { id: 'contributor', label: 'Contributor Tracker' },
  { id: 'keyword', label: 'Keyword Research' },
  { id: 'audit', label: 'Profile Audit' },
  { id: 'niche', label: 'Niche Research' },
  { id: 'saved', label: 'Saved' },
  { id: 'settings', label: 'Settings' },
];

type Theme = 'dark' | 'light';

function initialTheme(): Theme {
  try {
    return window.localStorage.getItem('stockpulseai-theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export default function App() {
  const [page, setPage] = useState<Page>('contributor');
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [trackerSeed, setTrackerSeed] = useState<{ creatorId: string; nonce: number } | null>(null);
  const [keywordSeed, setKeywordSeed] = useState<{ keyword: string; nonce: number } | null>(null);

  const researchKeyword = (keyword: string) => {
    setKeywordSeed({ keyword, nonce: Date.now() });
    setPage('keyword');
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('stockpulseai-theme', theme);
    } catch {
      // storage unavailable (rare) — theme still applies for this session
    }
  }, [theme]);

  const trackCreator = (creatorId: string) => {
    setTrackerSeed({ creatorId, nonce: Date.now() });
    setPage('contributor');
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">S</div>
          <div>
            <div className="brand-name">StockPulse<span>AI</span></div>
            <div className="brand-sub">Adobe Stock intelligence</div>
            <div className="brand-sub">Created by sarkerCode</div>
          </div>
        </div>
        <div className="nav-label">Workspace</div>
        {NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-btn ${page === item.id ? 'active' : ''}`}
            onClick={() => setPage(item.id)}
          >
            <span className="nav-dot" />
            <span>{item.label}</span>
          </button>
        ))}
        <div className="sidebar-foot">
          Free Adobe data first.
          <br />
          API key fallback if needed.
        </div>
      </aside>
      <div className="app-main-wrap">
        <header className="topbar">
          <button
            type="button"
            className="btn btn-ghost btn-sm theme-toggle"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title="Toggle dark / light theme"
          >
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
        </header>
        <main className="main">
          {page === 'contributor' && <ContributorTracker seed={trackerSeed} />}
          {page === 'keyword' && <KeywordResearch onTrackCreator={trackCreator} seed={keywordSeed} />}
          {page === 'audit' && <AuditPage />}
          {page === 'niche' && <NicheResearchPage onResearchKeyword={researchKeyword} />}
          {page === 'saved' && <SavedPage />}
          {page === 'settings' && <SettingsPage />}
        </main>
      </div>
    </div>
  );
}
