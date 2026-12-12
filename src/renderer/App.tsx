import { useEffect, useState, type ReactNode } from 'react';
import ContributorTracker from './features/ContributorTracker.tsx';
import KeywordResearch from './features/KeywordResearch.tsx';
import AuditPage from './features/AuditPage.tsx';
import NicheResearchPage from './features/NicheResearchPage.tsx';
import SavedPage from './features/SavedPage.tsx';
import SettingsPage from './features/SettingsPage.tsx';

type Page = 'contributor' | 'keyword' | 'audit' | 'niche' | 'saved' | 'settings';

function NavIcon({ children }: { children: ReactNode }) {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const NAV_ICONS: Record<Page, ReactNode> = {
  contributor: (
    <NavIcon>
      <circle cx="8" cy="5.2" r="2.8" />
      <path d="M2.5 13.5c.8-2.6 2.9-4 5.5-4s4.7 1.4 5.5 4" />
    </NavIcon>
  ),
  keyword: (
    <NavIcon>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </NavIcon>
  ),
  audit: (
    <NavIcon>
      <path d="M8 1.8l5.5 1.9v4.6c0 3.4-2.2 5.7-5.5 7-3.3-1.3-5.5-3.6-5.5-7V3.7z" />
      <path d="M5.6 8.2l1.8 1.8 3.2-3.6" />
    </NavIcon>
  ),
  niche: (
    <NavIcon>
      <circle cx="8" cy="8" r="6" />
      <circle cx="8" cy="8" r="2.4" />
      <path d="M8 1.5v2.4M8 12.1v2.4M1.5 8h2.4M12.1 8h2.4" />
    </NavIcon>
  ),
  saved: (
    <NavIcon>
      <path d="M4 1.8h8v12.4l-4-2.9-4 2.9z" />
    </NavIcon>
  ),
  settings: (
    <NavIcon>
      <circle cx="8" cy="8" r="2.4" />
      <path d="M8 1.4v3M8 11.6v3M1.4 8h3M11.6 8h3M3.2 3.2l2.1 2.1M10.7 10.7l2.1 2.1M12.8 3.2l-2.1 2.1M5.3 10.7l-2.1 2.1" />
    </NavIcon>
  ),
};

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
  const [sidebarOverride, setSidebarOverride] = useState<boolean | null>(() => {
    try {
      const v = window.localStorage.getItem('stockpulseai-sidebar-collapsed');
      return v == null ? null : v === 'true';
    } catch {
      return null;
    }
  });
  const [isNarrow, setIsNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 1100px)').matches : false,
  );
  const collapsed = sidebarOverride ?? isNarrow;

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1100px)');
    const onChange = (e: MediaQueryListEvent) => setIsNarrow(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const toggleSidebar = () => {
    const next = !collapsed;
    setSidebarOverride(next);
    try {
      window.localStorage.setItem('stockpulseai-sidebar-collapsed', String(next));
    } catch {
      // storage unavailable — toggle still works for this session
    }
  };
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
    <div className={`app-shell${collapsed ? ' sidebar-collapsed' : ''}`}>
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
            title={item.label}
            aria-label={item.label}
          >
            <span className="nav-icon">{NAV_ICONS[item.id]}</span>
            <span className="nav-label-text">{item.label}</span>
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
          <div className="topbar-left">
            <button type="button" className="btn btn-ghost btn-sm sidebar-toggle" onClick={toggleSidebar} title="Toggle sidebar menu" aria-label="Toggle sidebar menu">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M2 4h12M2 8h12M2 12h12" />
              </svg>
            </button>
            <span className="topbar-title">{NAV.find((n) => n.id === page)?.label}</span>
          </div>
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
