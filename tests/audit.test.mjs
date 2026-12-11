import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAuditReport, buildAuditFilesCsv, buildAuditIssuesCsv } from '../src/shared/audit.ts';

function asset(overrides = {}) {
  const keywords = [
    'cattails', 'plant', 'leaf', 'botanical', 'silhouette', 'nature',
    'floral', 'stem', 'outline', 'drawing', 'sketch', 'marsh',
  ];
  return {
    id: '100',
    stockId: null,
    title: 'Black and white hand drawn sketch of cattails',
    url: 'https://stock.adobe.com/images/x/100',
    thumbnailUrl: null,
    mediaType: 'Vector',
    assetType: 'Vector',
    categoryName: 'Plants and Flowers',
    creatorName: 'Tester',
    creatorId: '999',
    downloads: 3,
    views: 10,
    keywords,
    createdAt: '2026-10-01T00:00:00.000Z',
    isGenerativeAi: true,
    isFireflyGenerated: false,
    hasReleases: true,
    isEditorial: false,
    rank: 1,
    source: 'free',
    ...overrides,
  };
}

const profile = { id: 'p1', label: 'Tester', creatorId: '999', allAiMade: true };
const rulesOf = (report) => report.issues.map((i) => i.ruleId);

test('clean AI asset: safe grade, zero issues', () => {
  const report = buildAuditReport(profile, [asset()], 'free');
  assert.equal(report.issues.length, 0);
  assert.equal(report.grade, 'safe');
  assert.equal(report.aiPresent, 1);
  assert.equal(report.noAiMark, 0);
});

test('title over ~70 chars is a low issue with Adobe wording', () => {
  const title = 'Black leaf silhouettes collection featuring diverse botanical foliage shapes and natural icons for creative design';
  const report = buildAuditReport(profile, [asset({ title })], 'free');
  const issue = report.issues.find((i) => i.ruleId === 'title-too-long');
  assert.ok(issue, 'expected title-too-long');
  assert.equal(issue.severity, 'low');
  assert.match(issue.message, new RegExp(`Title is ${title.length} characters`));
});

test('comma-stuffed title is medium keyword-stuffing', () => {
  const report = buildAuditReport(profile, [asset({ title: 'Fashion accessories, hats, bags, shoes, glasses, clothing items, for design' })], 'free');
  assert.ok(report.issues.some((i) => i.ruleId === 'title-stuffed' && i.severity === 'medium'));
});

test('missing AI mark under all-AI profile is high risk', () => {
  const report = buildAuditReport(profile, [asset({ isGenerativeAi: false })], 'free');
  assert.ok(report.issues.some((i) => i.ruleId === 'ai-mark-missing' && i.severity === 'high'));
  assert.equal(report.grade, 'high');
  assert.equal(report.noAiMark, 1);
});

test('AI content submitted as editorial is high risk (Adobe GenAI rule)', () => {
  const report = buildAuditReport(profile, [asset({ isEditorial: true })], 'free');
  assert.ok(report.issues.some((i) => i.ruleId === 'ai-editorial' && i.severity === 'high'));
});

test('title with "generative AI" / prompt traces is medium', () => {
  const report = buildAuditReport(profile, [asset({ title: 'Cattails plant generated with Midjourney --ar 16:9' })], 'free');
  assert.ok(report.issues.some((i) => i.ruleId === 'title-prompt-trace'));
});

test('brand names in title and keywords are high risk', () => {
  const byTitle = buildAuditReport(profile, [asset({ title: 'Nike shoe silhouette collection for sport design' })], 'free');
  assert.ok(byTitle.issues.some((i) => i.ruleId === 'title-brand' && i.severity === 'high'));
  const byKw = buildAuditReport(profile, [asset({ keywords: ['cattails', 'plant', 'picasso', 'leaf', 'botanical', 'silhouette', 'nature', 'floral', 'stem', 'outline'] })], 'free');
  assert.ok(byKw.issues.some((i) => i.ruleId === 'keywords-brand' && i.severity === 'high'));
});

test('keywords irrelevant to title is medium; core words outside top-10 is low', () => {
  const filler = ['ocean', 'sunset', 'beach', 'wave', 'sky', 'cloud', 'sand', 'shell', 'summer', 'holiday', 'travel', 'island'];
  const irrelevant = buildAuditReport(profile, [asset({ keywords: filler })], 'free');
  assert.ok(irrelevant.issues.some((i) => i.ruleId === 'keywords-irrelevant' && i.severity === 'medium'));

  const top10Miss = buildAuditReport(
    profile,
    [asset({ keywords: [...filler.slice(0, 11), 'cattails', 'plant'] })],
    'free',
  );
  assert.ok(top10Miss.issues.some((i) => i.ruleId === 'keywords-top10' && i.severity === 'low'));
  assert.ok(!top10Miss.issues.some((i) => i.ruleId === 'keywords-irrelevant'));
});

test('keyword count rules: none / few / too many / duplicates', () => {
  const none = buildAuditReport(profile, [asset({ keywords: [] })], 'free');
  assert.ok(none.issues.some((i) => i.ruleId === 'keywords-none'));

  const few = buildAuditReport(profile, [asset({ keywords: ['cattails', 'plant', 'leaf'] })], 'free');
  assert.ok(few.issues.some((i) => i.ruleId === 'keywords-few' && i.severity === 'low'));

  const manyKw = Array.from({ length: 50 }, (_, i) => `kw${i}`);
  manyKw[0] = 'cattails';
  const many = buildAuditReport(profile, [asset({ keywords: [...manyKw, 'cattails'] })], 'free');
  assert.ok(many.issues.some((i) => i.ruleId === 'keywords-too-many'));
  assert.ok(many.issues.some((i) => i.ruleId === 'keywords-duplicate'));

  const fewDup = buildAuditReport(profile, [asset({ keywords: ['cattails', 'plant', 'leaf', 'botanical', 'silhouette', 'nature', 'floral', 'stem', 'outline', 'cattails'] })], 'free');
  assert.ok(fewDup.issues.some((i) => i.ruleId === 'keywords-duplicate' && i.severity === 'medium'));
});

test('empty category is medium; subject mismatch is only "possible" low', () => {
  const empty = buildAuditReport(profile, [asset({ categoryName: null })], 'free');
  assert.ok(empty.issues.some((i) => i.ruleId === 'category-empty' && i.severity === 'medium'));

  const foodKw = ['pasta', 'tomato', 'recipe', 'cooking', 'food', 'italian', 'cuisine', 'dinner', 'fresh', 'homemade', 'meal', 'kitchen'];
  const mismatch = buildAuditReport(
    profile,
    [asset({ title: 'Fresh pasta tomato recipe cooking food', keywords: foodKw, categoryName: 'Animals' })],
    'free',
  );
  const issue = mismatch.issues.find((i) => i.ruleId === 'category-possible-mismatch');
  assert.ok(issue && issue.severity === 'low');
  assert.match(issue.message, /Possible category mismatch/);
});

test('content-type claim mismatch and possible release are low checks', () => {
  const typeMismatch = buildAuditReport(profile, [asset({ mediaType: 'Photo', title: 'Cattails plant vector silhouette nature' })], 'free');
  assert.ok(typeMismatch.issues.some((i) => i.ruleId === 'type-possible-mismatch'));

  const portraitKw = ['woman', 'portrait', 'smiling', 'nature', 'outdoor', 'happy', 'person', 'face', 'beauty', 'lifestyle', 'casual', 'natural'];
  const release = buildAuditReport(
    profile,
    [asset({ title: 'Portrait of a smiling woman outdoors', keywords: portraitKw, categoryName: 'People', hasReleases: false, isGenerativeAi: false })],
    'free',
  );
  // allAiMade profile also flags the missing AI mark — release rule is what we assert here.
  assert.ok(release.issues.some((i) => i.ruleId === 'release-possible' && i.severity === 'low'));
});

test('very similar titles flag same-prompt iterations (second file only)', () => {
  const a = asset({ id: '1', title: 'Black and white hand drawn sketch of cattails on a white background' });
  const b = asset({ id: '2', title: 'Black and white hand drawn sketch of cattails on white background' });
  const report = buildAuditReport(profile, [a, b], 'free');
  const similar = report.issues.filter((i) => i.ruleId === 'title-similar');
  assert.equal(similar.length, 1);
  assert.equal(similar[0].assetId, '2');
});

test('duplicate titles flagged on both files', () => {
  const report = buildAuditReport(profile, [asset({ id: '1' }), asset({ id: '2' })], 'free');
  const dups = report.issues.filter((i) => i.ruleId === 'title-duplicate');
  assert.equal(dups.length, 2);
});

test('audit CSV builders: files = one row per file, issues = one row per issue', () => {
  const assets = [asset({ id: '1' }), asset({ id: '2', title: 'Nike shoe silhouette collection for sport design' })];
  const report = buildAuditReport(profile, assets, 'free');
  const filesCsv = buildAuditFilesCsv(assets, report.issues).trim().split('\n');
  const issuesCsv = buildAuditIssuesCsv(report, assets).trim().split('\n');
  assert.equal(filesCsv.length, 3);
  assert.equal(issuesCsv.length, 1 + report.issues.length);
  assert.ok(filesCsv[0].startsWith('ID,Title,Type,Category'));
});
