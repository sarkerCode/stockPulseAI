import { contextBridge, ipcRenderer } from 'electron';
import type { StockPulseAPI } from '../shared/types.ts';

const api: StockPulseAPI = {
  trackContributor: (input) => ipcRenderer.invoke('data:trackContributor', input),
  keywordResearch: (input) => ipcRenderer.invoke('data:keywordResearch', input),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setApiKey: (key) => ipcRenderer.invoke('settings:setApiKey', key),
  clearApiKey: () => ipcRenderer.invoke('settings:clearApiKey'),
  listSnapshots: () => ipcRenderer.invoke('store:listSnapshots'),
  saveSnapshot: (snapshot) => ipcRenderer.invoke('store:saveSnapshot', snapshot),
  deleteSnapshot: (id) => ipcRenderer.invoke('store:deleteSnapshot', id),
  listSavedAssets: () => ipcRenderer.invoke('store:listSavedAssets'),
  saveAsset: (asset) => ipcRenderer.invoke('store:saveAsset', asset),
  deleteSavedAsset: (id) => ipcRenderer.invoke('store:deleteSavedAsset', id),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  listProfiles: () => ipcRenderer.invoke('audit:listProfiles'),
  addProfile: (input) => ipcRenderer.invoke('audit:addProfile', input),
  deleteProfile: (id) => ipcRenderer.invoke('audit:deleteProfile', id),
  scanProfile: (profileId, options) => ipcRenderer.invoke('audit:scanProfile', profileId, options),
  setGoogleKey: (key, baseUrl) => ipcRenderer.invoke('settings:setGoogleKey', key, baseUrl),
  clearGoogleKey: () => ipcRenderer.invoke('settings:clearGoogleKey'),
  setSerpApiKey: (key) => ipcRenderer.invoke('settings:setSerpApiKey', key),
  clearSerpApiKey: () => ipcRenderer.invoke('settings:clearSerpApiKey'),
  cancelNicheScan: () => ipcRenderer.invoke('niche:cancel'),
  nicheScan: (input) => ipcRenderer.invoke('niche:scanNiche', input),
  countryTrends: (input) => ipcRenderer.invoke('niche:countryTrends', input),
  monthTrends: (input) => ipcRenderer.invoke('niche:monthTrends', input),
  onProgress: (cb) => {
    const handler = (_event: unknown, payload: unknown) => cb(payload as never);
    ipcRenderer.on('data:progress', handler);
    return () => ipcRenderer.removeListener('data:progress', handler);
  },
};

contextBridge.exposeInMainWorld('stockPulseAPI', api);
