// Probe the FREE provider's SSR step inside Electron's Chromium, incl. multi-page (200/All) loads.
// Loads contributor 213628749 search pages 1..3 (order=nb_downloads) reusing ONE window,
// ignoring aborted navigations (DataDome redirect), polling for #image-detail-json.
// Expected: page1=100 (first 2236186922), page2=100 (first ~2239958733 area), page3=26.
// Run: npx electron scripts/probe-ssr.cjs
const { app, BrowserWindow } = require('electron');

const filters = [
  'filters%5Bcontent_type%3Aphoto%5D=1',
  'filters%5Bcontent_type%3Aillustration%5D=1',
  'filters%5Bcontent_type%3Azip_vector%5D=1',
  'filters%5Bcontent_type%3Avideo%5D=0',
  'filters%5Bcontent_type%3Atemplate%5D=0',
  'filters%5Bcontent_type%3A3d%5D=0',
  'filters%5Bcontent_type%3Aaudio%5D=0',
  'filters%5Binclude_stock_enterprise%5D=0',
  'filters%5Bis_editorial%5D=0',
  'filters%5Bcontent_type%3Aimage%5D=1',
  'filters%5Bfree_collection%5D=0',
  'filters%5Bfetch_excluded_assets%5D=1',
].join('&');
const pageUrl = (p) =>
  `https://stock.adobe.com/search/images?creator_id=213628749&${filters}&order=nb_downloads&price%5B%24%5D=1&limit=100&search_page=${p}&get_facets=0`;

async function pollAssets(win, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const result = await win.webContents.executeJavaScript(`(() => {
        const el = document.getElementById('image-detail-json');
        if (!el) return null;
        try {
          const data = JSON.parse(el.textContent);
          const assets = Object.values(data).filter(a => a && a.content_id)
            .sort((a, b) => Number(a.order_key || 0) - Number(b.order_key || 0))
            .map(a => ({ id: String(a.content_id), title: (a.title || '').slice(0, 40) }));
          return assets.length ? assets : null;
        } catch { return null; }
      })()`);
      if (result) return result;
    } catch { /* navigation race — keep polling */ }
    await new Promise((r) => setTimeout(r, 700));
  }
  return null;
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 800, webPreferences: { partition: 'persist:stockpulseai-probe' } });
  let ok = true;
  try {
    for (const page of [1, 2, 3]) {
      void win.loadURL(pageUrl(page)).catch(() => undefined); // ERR_ABORTED on redirect is normal
      const assets = await pollAssets(win, 30000);
      if (!assets) {
        console.error(`FAIL page ${page}: no assets parsed`);
        ok = false;
        break;
      }
      console.log(`page ${page}: ${assets.length} assets, first=${assets[0].id} ${assets[0].title}`);
    }
    if (ok) console.log('OK: multi-page SSR load (200/All path) works with reused window + abort-tolerant polling.');
    app.exit(ok ? 0 : 1);
  } catch (err) {
    console.error('FAIL:', err.message);
    app.exit(1);
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
});
