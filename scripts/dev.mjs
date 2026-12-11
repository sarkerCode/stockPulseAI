// Dev runner: Vite renderer + esbuild main/preload + Electron.
// Usage: npm run dev
import { spawn, spawnSync } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const vite = spawn(isWin ? 'npx.cmd' : 'npx', ['vite'], { stdio: 'inherit', env: process.env });

async function waitForVite(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch('http://localhost:5173/');
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

const ok = await waitForVite();
if (!ok) {
  console.error('Vite did not start on :5173');
  vite.kill();
  process.exit(1);
}

const build = spawnSync(npmCmd, ['run', 'build:main'], { stdio: 'inherit', shell: isWin });
if (build.status !== 0) {
  vite.kill();
  process.exit(build.status ?? 1);
}

const electron = spawn(isWin ? 'npx.cmd' : 'npx', ['electron', '.'], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_DEV_URL: 'http://localhost:5173' },
});

electron.on('exit', (code) => {
  vite.kill();
  process.exit(code ?? 0);
});
