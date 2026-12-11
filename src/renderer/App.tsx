import { useState } from 'react';
import ContributorTracker from './features/ContributorTracker.tsx';
import KeywordResearch from './features/KeywordResearch.tsx';
import SavedPage from './features/SavedPage.tsx';
import SettingsPage from './features/SettingsPage.tsx';

type Page = 'contributor' | 'keyword' | 'saved' | 'settings';

const NAV: { id: Page; label: string }[] = [
  { id: 'contributor', label: 'Contributor Tracker' },
  { id: 'keyword', label: 'Keyword Research' },
  { id: 'saved', label: 'Saved' },
  { id: 'settings', label: 'Settings' },
];

export default function App() {
  const [page, setPage] = useState<Page>('contributor');
  const [trackerSeed, setTrackerSeed] = useState<{ creatorId: string; nonce: number } | null>(null);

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
      <main className="main">
        {page === 'contributor' && <ContributorTracker seed={trackerSeed} />}
        {page === 'keyword' && <KeywordResearch onTrackCreator={trackCreator} />}
        {page === 'saved' && <SavedPage />}
        {page === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
