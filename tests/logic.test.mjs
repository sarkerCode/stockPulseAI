import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackerCsv,
  downloadsPerDay,
  formatBadge,
  formatGroup,
  isNew30,
  mapApifyItem,
  matchesFormat,
  portfolioGrowth,
  sortKeywordAssets,
} from '../src/shared/logic.ts';

function asset(overrides = {}) {
  return {
    id: '1',
    stockId: null,
    title: 'Test "quote" asset',
    url: 'https://stock.adobe.com/images/x/1',
    thumbnailUrl: null,
    mediaType: 'Vector',
    assetType: 'Vector',
    categoryName: 'Plants and Flowers',
    creatorName: 'Mstpiara',
    creatorId: '213628749',
    downloads: 5,
    views: 0,
    keywords: ['leaf', 'silhouette'],
    createdAt: '2026-10-28T08:56:43.627Z',
    isGenerativeAi: false,
    isFireflyGenerated: false,
    rank: 1,
    source: 'free',
    ...overrides,
  };
}

test('downloadsPerDay uses age in days with 1-day floor', () => {
  const now = new Date('2026-11-27T08:56:43.627Z').getTime(); // exactly 30 days later
  assert.equal(Math.round(downloadsPerDay(asset(), now) * 100) / 100, 0.17); // 5/30
});

test('isNew30 marks files from the last 30 days', () => {
  const now = new Date('2026-11-20T00:00:00Z').getTime();
  assert.equal(isNew30(asset(), now), true);
  assert.equal(isNew30(asset({ createdAt: '2020-01-01T00:00:00Z' }), now), false);
});

test('portfolioGrowth counts windows and percent change', () => {
  const now = new Date('2026-12-11T12:00:00Z').getTime();
  const daysAgo = (d) => new Date(now - d * 86400000).toISOString();
  const assets = [
    asset({ id: 'a', createdAt: daysAgo(2) }),
    asset({ id: 'b', createdAt: daysAgo(10) }),
    asset({ id: 'c', createdAt: daysAgo(100) }),
    asset({ id: 'd', createdAt: daysAgo(400) }),
  ];
  const g = portfolioGrowth(assets, now);
  assert.equal(g.total, 4);
  assert.equal(g.pastWeek.count, 1);
  assert.equal(g.pastMonth.count, 2);
  assert.equal(g.pastYear.count, 3);
});

test('recent-downloads sort ranks pace above total downloads', () => {
  const now = new Date('2026-12-11T12:00:00Z').getTime();
  const old = asset({ id: 'old', downloads: 1000, createdAt: '2020-12-11T12:00:00Z' });
  const fresh = asset({ id: 'fresh', downloads: 10, createdAt: '2026-12-01T12:00:00Z' });
  const sorted = sortKeywordAssets([old, fresh], 'recent-downloads', now);
  assert.equal(sorted[0].id, 'fresh');
});

test('buildTrackerCsv matches verified column order and escapes quotes', () => {
  const csv = buildTrackerCsv([asset()]);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'Title,Downloads,Created,Type,Category,AI Mark,Keywords,Creator,Creator ID,Adobe URL');
  assert.match(lines[1], /^"Test ""quote"" asset",5,/);
  assert.match(lines[1], /leaf; silhouette/);
});

test('formatGroup: png extension wins over jpeg preview format (Adobe "JPEG and PNG")', () => {
  // Verified live: asset 2185916618 shows FILE TYPE "JPEG and PNG" on Adobe;
  // GraphQL gives fileExtension png + mimeType image/png while SSR format is jpeg.
  const pngAsset = asset({ format: 'jpeg', fileExtension: 'png', mimeType: 'image/png', mediaType: 'Illustration' });
  assert.equal(formatGroup(pngAsset), 'png');
  assert.equal(formatBadge(pngAsset), 'PNG');
  assert.equal(matchesFormat(pngAsset, 'png'), true);
  assert.equal(matchesFormat(pngAsset, 'jpeg'), false);

  const jpgAsset = asset({ format: 'jpeg', fileExtension: 'jpg', mimeType: 'image/jpeg', mediaType: 'Photo' });
  assert.equal(formatGroup(jpgAsset), 'jpeg');
  assert.equal(formatBadge(jpgAsset), 'JPG');

  const epsAsset = asset({ format: 'ai/eps', fileExtension: 'ai', mimeType: null, mediaType: 'Vector' });
  assert.equal(formatGroup(epsAsset), 'vector');
  assert.equal(formatBadge(epsAsset), 'EPS');

  const svgAsset = asset({ format: 'svg', fileExtension: 'svg', mimeType: null, mediaType: 'Vector' });
  assert.equal(formatBadge(svgAsset), 'SVG');
  assert.equal(matchesFormat(svgAsset, 'all'), true);
});

test('mapApifyItem maps actor fields to Asset', () => {
  const mapped = mapApifyItem({
    id: 2236186922,
    stockId: 'E9dd3MR5d2Kv18hNTrA70gHVYY2ejwEe',
    title: 'Silhouettes of eucalyptus',
    url: 'https://stock.adobe.com/images/x/2236186922',
    thumbnailUrl: 'https://example.test/thumb.jpg',
    mediaType: 'Vector',
    assetType: 'Vector',
    categoryName: 'Plants and Flowers',
    creatorName: 'Mstpiara',
    creatorId: 213628749,
    downloads: 5,
    views: 0,
    keywords: ['leaf'],
    createdAt: '2026-10-28T08:56:43.627011',
    isGenerativeAi: false,
    isFireflyGenerated: false,
    position: 1,
  });
  assert.equal(mapped.id, '2236186922');
  assert.equal(mapped.downloads, 5);
  assert.equal(mapped.creatorId, '213628749');
  assert.equal(mapped.source, 'apify');
});
