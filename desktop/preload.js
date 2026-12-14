const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('rivuletDesktop', {
  version: process.env.npm_package_version || '1.0.0'
});
