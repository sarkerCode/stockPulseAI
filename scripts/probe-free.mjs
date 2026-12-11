// Probe the FREE Adobe GraphQL provider path from plain Node (no browser, no API key).
// Expected: asset 2236186922 (Mstpiara 213628749) -> downloads 5, views 0 (matches Apify/CSV data).
const query =
  'query { getAssetDetails(_ids:["2236186922","2259178550"]) { _id metadata { _id title creationDate assetType isGentech hasReleases isEditorial metrics { downloads views } keywords category { id name } contributor { id name } } } }';

const resp = await fetch('https://stock.adobe.com/graphql', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-api-key': 'AdobeStockClient2', 'user-agent': 'StockPulseAI/0.1' },
  body: JSON.stringify({ query }),
});
const text = await resp.text();
console.log('HTTP', resp.status);
console.log(text.slice(0, 2000));
if (!resp.ok) process.exit(1);
const json = JSON.parse(text);
const first = json.data?.getAssetDetails?.[0]?.metadata;
if (!first) {
  console.error('FAIL: no asset metadata returned');
  process.exit(1);
}
console.log('\nTop asset:', first.title);
console.log('downloads:', first.metrics?.downloads, '| views:', first.metrics?.views, '| creationDate:', first.creationDate);
console.log('keywords count:', Array.isArray(first.keywords) ? first.keywords.length : 'n/a');
const aiAsset = json.data?.getAssetDetails?.[1]?.metadata;
console.log('AI asset 2259178550 isGentech:', aiAsset?.isGentech, '| hasReleases:', aiAsset?.hasReleases, '| isEditorial:', aiAsset?.isEditorial);
if (aiAsset?.isGentech !== true) {
  console.error('FAIL: expected isGentech=true for known AI asset 2259178550 (free AI-mark detection).');
  process.exit(1);
}
if (first.metrics?.downloads !== 5) {
  console.error('FAIL: expected downloads=5 for 2236186922 (CSV/Apify value). Free GraphQL path may have changed.');
  process.exit(1);
}
console.log('OK: free GraphQL returns exact download counts.');
