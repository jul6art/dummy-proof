// The only door between the interface and the system. A sandboxed preload script has to be CommonJS.
const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron');

const bridge: import('./api.ts', { with: { 'resolution-mode': 'import' }}).Bridge = {
  readSettings: () => ipcRenderer.invoke('settings:read'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
};

contextBridge.exposeInMainWorld('dummyProof', bridge);
