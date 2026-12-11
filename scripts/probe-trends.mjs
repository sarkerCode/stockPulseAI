// Probe FREE Google Trends paths from plain Node (no key):
// 1) Daily trending RSS per country  2) Widget API flow (pytrends-style: explore token -> widgets -> multiline)
// Run: node scripts/probe-trends.mjs
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

function stripXssi(text) {
  return text.replace(/^\)\]\}',\s*/, '');
}

console.log('--- 1) Daily trending RSS (US) ---');
try {
  const r = await fetch('https://trends.google.com/trends/trendingsearches/daily/rss?geo=US', { headers: { 'user-agent': UA } });
  const text = await r.text();
  const titles = [...text.matchAll(/<title>([^<]+)<\/title>/g)].map((m) => m[1]).filter((t) => t !== 'Trending Searches');
  console.log('HTTP', r.status, '| titles:', titles.length, titles.slice(0, 8).join(' | '));
} catch (e) {
  console.log('RSS failed:', e.message);
}

console.log('\n--- 2) Widget explore flow ---');
try {
  const tz = -60;
  const explorePage = await fetch(`https://trends.google.com/trends/explore?hl=en-US&tz=${tz}`, { headers: { 'user-agent': UA } });
  const html = await explorePage.text();
  console.log('explore page HTTP', explorePage.status, 'len', html.length);
  const tokenMatch = html.match(/"token"\s*:\s*"([^"]+)"/) || html.match(/token\\":\\"([^\\"]+)\\"/);
  const token = tokenMatch?.[1];
  console.log('token found:', token ? token.slice(0, 12) + '…' : 'NO');
  if (!token) process.exit(2);

  const req = {
    comparisonItem: [
      { keyword: "valentine's day", geo: 'US', time: 'today 12-m' },
      { keyword: "mother's day", geo: 'US', time: 'today 12-m' },
    ],
    category: 0,
    property: '',
  };
  const widgetUrl =
    `https://trends.google.com/trends/api/explore?hl=en-US&tz=${tz}` +
    `&req=${encodeURIComponent(JSON.stringify(req))}&token=${encodeURIComponent(token)}`;
  const wr = await fetch(widgetUrl, { headers: { 'user-agent': UA, referer: 'https://trends.google.com/trends/explore' } });
  const wtext = stripXssi(await wr.text());
  console.log('widgets HTTP', wr.status, 'len', wtext.length);
  const widgets = JSON.parse(wtext).widgets ?? [];
  console.log('widget ids:', widgets.map((w) => w.id).join(', '));

  const ts = widgets.find((w) => w.id === 'TIMESERIES');
  if (ts) {
    const mUrl =
      `https://trends.google.com/trends/api/widgetdata/multiline?hl=en-US&tz=${tz}` +
      `&req=${encodeURIComponent(JSON.stringify(ts.request))}&token=${encodeURIComponent(ts.token)}`;
    const mr = await fetch(mUrl, { headers: { 'user-agent': UA, referer: 'https://trends.google.com/trends/explore' } });
    const mtext = stripXssi(await mr.text());
    const data = JSON.parse(mtext);
    const timeline = data.default?.timelineData ?? [];
    console.log('multiline HTTP', mr.status, '| timeline points:', timeline.length, '| first:', JSON.stringify(timeline[0] ?? null).slice(0, 250));
  }
  const rel = widgets.find((w) => w.id === 'RELATED_QUERIES');
  if (rel) {
    const rUrl =
      `https://trends.google.com/trends/api/widgetdata/relatedsearches?hl=en-US&tz=${tz}` +
      `&req=${encodeURIComponent(JSON.stringify(rel.request))}&token=${encodeURIComponent(rel.token)}`;
    const rr = await fetch(rUrl, { headers: { 'user-agent': UA, referer: 'https://trends.google.com/trends/explore' } });
    const rtext = stripXssi(await rr.text());
    const rdata = JSON.parse(rtext);
    console.log('related HTTP', rr.status, '| keys:', Object.keys(rdata.default ?? {}).join(','));
    console.log('related head:', rtext.slice(0, 600));
  }
} catch (e) {
  console.log('widget flow failed:', e.message);
  process.exitCode = 2;
}
