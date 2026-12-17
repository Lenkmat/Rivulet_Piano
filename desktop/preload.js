const { contextBridge, ipcRenderer } = require('electron');

let info = { version: '1.1.0', platform: process.platform };
try {
  info = { ...info, ...ipcRenderer.sendSync('desktop:info') };
} catch {
  /* keep defaults */
}

contextBridge.exposeInMainWorld(
  'rivuletDesktop',
  Object.freeze({
    isDesktop: true,
    platform: info.platform || process.platform,
    version: info.version || '1.1.0',
    minimize: () => ipcRenderer.send('desktop:window', 'minimize'),
    toggleMaximize: () => ipcRenderer.send('desktop:window', 'toggle-maximize'),
    close: () => ipcRenderer.send('desktop:window', 'close'),
    retry: () => ipcRenderer.send('desktop:retry'),
    openExternal: (url) => ipcRenderer.send('desktop:open-external', String(url)),
    onMaximizeChange: (callback) => {
      if (typeof callback !== 'function') return;
      ipcRenderer.on('desktop:maximized', (_event, maximized) => {
        callback(!!maximized);
      });
    }
  })
);
