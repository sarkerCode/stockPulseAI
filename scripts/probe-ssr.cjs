// Probe the FREE provider's SSR step inside Electron's Chromium.
// Loads a contributor search page sorted by downloads, reads #image-detail-json.
// Expected first ids for 213628749: 2236186922, 2253352600, 2253351908, ...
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
const url = `https://stock.adobe.com/search/images?creator_id=213628749&${filters}&order=nb_downloads&price%5B%24%5D=1&limit=100&search_page=1&get_facets=0`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 800, webPreferences: { partition: 'persist:stockpulseai-probe' } });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('load timeout')), 45000);
      win.webContents.once('did-finish-load', () => { clearTimeout(timer); resolve(); });
      win.webContents.once('did-fail-load', (_e, _c, desc) => { clearTimeout(timer); reject(new Error(desc)); });
      void win.loadURL(url);
    });
    const deadline = Date.now() + 20000;
    let result = null;
    while (Date.now() < deadline) {
      result = await win.webContents.executeJavaScript(`(() => {
        const el = document.getElementById('image-detail-json');
        if (!el) return null;
        try {
          const data = JSON.parse(el.textContent);
          const assets = Object.values(data).filter(a => a && a.content_id)
            .sort((a, b) => Number(a.order_key || 0) - Number(b.order_key || 0))
            .map(a => ({ id: String(a.content_id), title: (a.title || '').slice(0, 50), orderKey: a.order_key }));
          return { count: assets.length, first5: assets.slice(0, 5) };
        } catch { return null; }
      })()`);
      if (result && result.count > 0) break;
      await new Promise((r) => setTimeout(r, 700));
    }
    if (!result || result.count === 0) {
      console.error('FAIL: no image-detail-json assets parsed (blocked or changed markup). Page title:', win.webContents.getTitle());
      app.exit(1);
      return;
    }
    console.log('SSR assets parsed:', result.count);
    console.log(JSON.stringify(result.first5, null, 2));
    const expected = ['2236186922', '2253352600', '2253351908'];
    const ok = expected.every((id, i) => result.first5[i] && result.first5[i].id === id);
    console.log(ok ? 'OK: order matches nb_downloads expectation.' : 'WARN: order differs from expectation (Adobe ranking may have changed).');
    app.exit(ok ? 0 : 2);
  } catch (err) {
    console.error('FAIL:', err.message);
    app.exit(1);
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
});
