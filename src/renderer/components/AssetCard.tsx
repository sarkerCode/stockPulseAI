import { ageLabel, downloadsPerDay, isNew30 } from '@shared/logic';
import type { Asset } from '@shared/types';

interface Props {
  asset: Asset;
  index: number;
  variant: 'contributor' | 'keyword';
  copiedLabel: string | null;
  onCopy: (text: string, label: string) => void;
  onSave: (asset: Asset) => void;
  onTrackCreator?: (creatorId: string) => void;
}

export default function AssetCard({ asset, index, variant, copiedLabel, onCopy, onSave, onTrackCreator }: Props) {
  const api = window.stockPulseAPI;
  const pace = downloadsPerDay(asset);
  const mediaLabel = (asset.mediaType || 'File').toUpperCase().slice(0, 14);
  const aiLabel = asset.isGenerativeAi || asset.isFireflyGenerated ? 'AI' : asset.isGenerativeAi === false ? 'Non-AI' : null;

  return (
    <article className="asset-card">
      <div className="asset-thumb-wrap">
        {asset.thumbnailUrl ? (
          <img src={asset.thumbnailUrl} alt={asset.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
        ) : null}
        <span className="rank-badge">#{index + 1}</span>
        <span className="type-badge">{mediaLabel}</span>
        {isNew30(asset) ? <span className="new-badge">NEW</span> : null}
        <span className="download-badge">↓ {asset.downloads ?? '—'}</span>
      </div>
      <div className="asset-body">
        <div className="asset-title" title={asset.title}>{asset.title}</div>

        {variant === 'keyword' ? (
          <>
            <div className="pills">
              <span className="pill pace">↓ {asset.downloads ?? '—'} downloads</span>
              <span className="pill">◷ {ageLabel(asset.createdAt)}</span>
              <span className="pill">{asset.mediaType}</span>
              {pace > 0 ? <span className="pill pace">{pace.toFixed(2)}/day</span> : null}
            </div>
            <div className="creator-bar">
              <span><b>{asset.creatorName}</b> <span className="muted">{asset.creatorId}</span></span>
              {onTrackCreator ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onTrackCreator(asset.creatorId)}>
                  Track ›
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <div className="asset-meta">
            <span className="creator">{asset.creatorName}</span>
            <span>{asset.createdAt ? new Date(asset.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Unknown date'}</span>
          </div>
        )}

        <div className="pills">
          {aiLabel ? <span className={`pill ${aiLabel === 'AI' ? 'ai' : 'nonai'}`}>{aiLabel}</span> : null}
          {asset.categoryName ? <span className="pill">{asset.categoryName}</span> : null}
          {asset.views != null && variant === 'contributor' ? <span className="pill">👁 {asset.views} views</span> : null}
        </div>

        <div className="asset-actions">
          {variant === 'contributor' ? (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCopy(asset.title, 'Title copied')}>
                {copiedLabel === 'Title copied' ? '✓ Title' : 'Title'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCopy(asset.keywords.join(', '), 'Tags copied')}>
                {copiedLabel === 'Tags copied' ? '✓ Tags' : 'Tags'}
              </button>
            </>
          ) : null}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onSave(asset)}>Save</button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => (api ? void api.openExternal(asset.url) : window.open(asset.url, '_blank'))}
          >
            View ↗
          </button>
        </div>
      </div>
    </article>
  );
}
