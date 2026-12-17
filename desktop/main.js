const { app, BrowserWindow, Menu, ipcMain, nativeTheme, session, shell } = require('electron');
const path = require('node:path');

const SITE_URL = process.env.RIVULET_URL || 'https://piano.rivulet.org.cn';
const SITE_ORIGIN = (() => {
  try {
    return new URL(SITE_URL).origin;
  } catch {
    return '';
  }
})();
const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const ALLOWED_PERMISSIONS = new Set(['midi', 'midiSysex', 'fullscreen', 'clipboard-sanitized-write']);

let mainWindow = null;
let aboutWindow = null;
let splashWindow = null;
let revealTimer = null;

function isTrustedUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin === SITE_ORIGIN : false;
  } catch {
    return false;
  }
}

function openExternalSafe(rawUrl) {
  try {
    const url = new URL(String(rawUrl));
    if (url.protocol === 'http:' || url.protocol === 'https:') shell.openExternal(url.toString());
  } catch {
    /* ignore invalid URLs */
  }
}

function closeSplash() {
  if (!splashWindow) return;
  const splash = splashWindow;
  splashWindow = null;
  try {
    splash.close();
  } catch {
    /* ignore */
  }
}

function createSplash() {
  splashWindow = new BrowserWindow({
    width: 380,
    height: 232,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    show: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  });
  splashWindow.loadFile(path.join(__dirname, 'loading.html'));
  splashWindow.once('ready-to-show', () => {
    if (splashWindow && mainWindow && !mainWindow.isVisible()) splashWindow.show();
  });
  splashWindow.on('closed', () => {
    splashWindow = null;
  });
}

function revealMain() {
  if (revealTimer) {
    clearTimeout(revealTimer);
    revealTimer = null;
  }
  closeSplash();
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function showOffline(detail) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const query = { url: SITE_URL };
  if (detail) query.error = detail;
  mainWindow
    .loadFile(path.join(__dirname, 'offline.html'), { query })
    .then(() => revealMain())
    .catch(() => revealMain());
}

function loadSite() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (revealTimer) clearTimeout(revealTimer);
  revealTimer = setTimeout(() => {
    revealTimer = null;
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) revealMain();
  }, 14000);
  mainWindow.loadURL(SITE_URL).catch(() => {
    /* did-fail-load handles the fallback page */
  });
}

function sendMaximizedState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('desktop:maximized', mainWindow.isMaximized());
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 660,
    show: false,
    title: 'Rivulet Piano',
    icon: path.join(__dirname, 'build', IS_WIN ? 'icon.ico' : 'icon.png'),
    backgroundColor: '#06070A',
    frame: IS_MAC,
    ...(IS_MAC ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 22 } } : {}),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false
    }
  });

  if (!IS_MAC) mainWindow.setMenuBarVisibility(false);

  const webContents = mainWindow.webContents;
  webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event, url) => {
    if (isTrustedUrl(url)) return;
    if (url.startsWith('file:')) return;
    event.preventDefault();
    openExternalSafe(url);
  });
  webContents.on('will-attach-webview', (event) => event.preventDefault());

  mainWindow.on('ready-to-show', revealMain);
  webContents.on('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) revealMain();
  });
  webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (typeof validatedURL === 'string' && validatedURL.startsWith('file:')) return;
    showOffline(errorDescription ? `${errorDescription}（${errorCode}）` : `错误 ${errorCode}`);
  });

  mainWindow.on('maximize', sendMaximizedState);
  mainWindow.on('unmaximize', sendMaximizedState);
  mainWindow.on('enter-full-screen', sendMaximizedState);
  mainWindow.on('leave-full-screen', sendMaximizedState);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  loadSite();
}

function showAbout() {
  if (aboutWindow && !aboutWindow.isDestroyed()) {
    aboutWindow.show();
    aboutWindow.focus();
    return;
  }
  const width = 380;
  const height = 360;
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null;
  const x = parent ? Math.round(parent.x + (parent.width - width) / 2) : undefined;
  const y = parent ? Math.round(parent.y + (parent.height - height) / 2) : undefined;
  aboutWindow = new BrowserWindow({
    width,
    height,
    x,
    y,
    parent: mainWindow || undefined,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false
    }
  });
  aboutWindow.loadFile(path.join(__dirname, 'about.html'), {
    query: { version: app.getVersion(), site: SITE_URL }
  });
  aboutWindow.once('ready-to-show', () => {
    if (aboutWindow && !aboutWindow.isDestroyed()) {
      aboutWindow.show();
      aboutWindow.focus();
    }
  });
  aboutWindow.on('closed', () => {
    aboutWindow = null;
  });
}

function buildMenu() {
  const template = [
    ...(IS_MAC
      ? [
          {
            label: app.name,
            submenu: [
              { label: '关于 Rivulet Piano', click: () => showAbout() },
              { type: 'separator' },
              { role: 'hide', label: '隐藏 Rivulet Piano' },
              { role: 'hideOthers', label: '隐藏其他' },
              { role: 'unhide', label: '全部显示' },
              { type: 'separator' },
              { role: 'quit', label: '退出 Rivulet Piano' }
            ]
          }
        ]
      : [
          {
            label: '应用',
            submenu: [
              { label: '关于 Rivulet Piano', click: () => showAbout() },
              { type: 'separator' },
              { role: 'quit', label: '退出' }
            ]
          }
        ]),
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新载入', accelerator: 'CmdOrCtrl+R' },
        { role: 'toggleDevTools', label: '开发者工具', accelerator: IS_MAC ? 'Alt+Cmd+I' : 'F12' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '切换全屏', accelerator: IS_MAC ? 'Ctrl+Cmd+F' : 'F11' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        { label: '打开在线站点', click: () => openExternalSafe(SITE_URL) },
        { label: 'GitHub 仓库', click: () => openExternalSafe('https://github.com/Lenkmat/Rivulet_Piano') }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpc() {
  ipcMain.on('desktop:info', (event) => {
    event.returnValue = { version: app.getVersion(), platform: process.platform };
  });
  ipcMain.on('desktop:window', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;
    if (action === 'minimize') win.minimize();
    else if (action === 'toggle-maximize') {
      if (win.isMaximized()) win.unmaximize();
      else win.maximize();
    } else if (action === 'close') win.close();
  });
  ipcMain.on('desktop:retry', (event) => {
    if (mainWindow && event.sender === mainWindow.webContents) loadSite();
  });
  ipcMain.on('desktop:open-external', (_event, rawUrl) => openExternalSafe(rawUrl));
}

function setupPermissions() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = details?.requestingUrl || webContents?.getURL?.() || '';
    callback(ALLOWED_PERMISSIONS.has(permission) && isTrustedUrl(requestingUrl));
  });
  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return ALLOWED_PERMISSIONS.has(permission) && isTrustedUrl(requestingOrigin);
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  if (process.platform === 'linux') app.commandLine.appendSwitch('enable-transparent-visuals');
  nativeTheme.themeSource = 'dark';

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    registerIpc();
    setupPermissions();
    buildMenu();
    createSplash();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createSplash();
        createMainWindow();
      } else if (mainWindow) {
        mainWindow.show();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (!IS_MAC) app.quit();
  });
}
