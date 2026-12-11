import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'node:path';
import { clearApiKey, clearGoogleKey, clearSerpApiKey, getSettingsInfo, setApiKey, setGoogleKey, setSerpApiKey } from './settings.ts';
import { cancelNicheScan, countryTrends, monthTrends, nicheScan } from './niche.ts';
import {
  addProfile,
  deleteProfile,
  deleteSavedAsset,
  deleteSnapshot,
  listProfiles,
  listSavedAssets,
  listSnapshots,
  saveAsset,
  saveSnapshot,
} from './store.ts';
import { scanProfileAudit } from './audit.ts';
import { keywordResearchWithFallback, trackContributorWithFallback } from './providers/router.ts';
import type { ProgressEvent } from '../shared/types.ts';

let mainWindow: BrowserWindow | null = null;

function sendProgress(event: ProgressEvent): void {
  mainWindow?.webContents.send('data:progress', event);
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 840,
    minWidth: 860,
    minHeight: 600,
    title: 'StockPulseAI',
    backgroundColor: '#0c1210',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.ELECTRON_DEV_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

function registerIpc(): void {
  ipcMain.handle('data:trackContributor', (_event, input) => trackContributorWithFallback(input, sendProgress));
  ipcMain.handle('data:keywordResearch', (_event, input) => keywordResearchWithFallback(input, sendProgress));

  ipcMain.handle('settings:get', () => getSettingsInfo());
  ipcMain.handle('settings:setApiKey', (_event, key: string) => setApiKey(key));
  ipcMain.handle('settings:clearApiKey', () => clearApiKey());
  ipcMain.handle('settings:setGoogleKey', (_event, key: string, baseUrl: string) => setGoogleKey(key, baseUrl));
  ipcMain.handle('settings:clearGoogleKey', () => clearGoogleKey());
  ipcMain.handle('settings:setSerpApiKey', (_event, key: string) => setSerpApiKey(key));
  ipcMain.handle('settings:clearSerpApiKey', () => clearSerpApiKey());

  ipcMain.handle('niche:cancel', () => cancelNicheScan());
  ipcMain.handle('niche:scanNiche', (_event, input) => nicheScan(input, sendProgress));
  ipcMain.handle('niche:countryTrends', (_event, input) => countryTrends(input, sendProgress));
  ipcMain.handle('niche:monthTrends', (_event, input) => monthTrends(input, sendProgress));

  ipcMain.handle('store:listSnapshots', () => listSnapshots());
  ipcMain.handle('store:saveSnapshot', (_event, snapshot) => saveSnapshot(snapshot));
  ipcMain.handle('store:deleteSnapshot', (_event, id: string) => deleteSnapshot(id));
  ipcMain.handle('store:listSavedAssets', () => listSavedAssets());
  ipcMain.handle('store:saveAsset', (_event, asset) => saveAsset(asset));
  ipcMain.handle('store:deleteSavedAsset', (_event, id: string) => deleteSavedAsset(id));

  ipcMain.handle('shell:openExternal', (_event, url: string) => shell.openExternal(url));

  ipcMain.handle('audit:listProfiles', () => listProfiles());
  ipcMain.handle('audit:addProfile', (_event, input) => addProfile(input));
  ipcMain.handle('audit:deleteProfile', (_event, id: string) => deleteProfile(id));
  ipcMain.handle('audit:scanProfile', (_event, profileId: string, options: { fresh: boolean; newOnly: boolean }) =>
    scanProfileAudit(profileId, options, sendProgress),
  );
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
