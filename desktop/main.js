const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const path = require('node:path');

const SITE_URL = process.env.RIVULET_URL || 'https://piano.rivulet.org.cn';
let mainWindow = null;

function buildMenu() {
  const template = [
    {
      label: '应用',
      submenu: [
        { label: '关于 Rivulet Piano', click: () => showAbout() },
        { type: 'separator' },
        { role: 'quit', label: '退出' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { role: 'togglefullscreen', label: '全屏' },
        { role: 'reload', label: '重新载入' },
        { role: 'toggledevtools', label: '开发者工具' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        { label: '打开在线版本', click: () => shell.openExternal(SITE_URL) }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function showAbout() {
  dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: 'Rivulet Piano',
    message: 'Rivulet Piano 桌面版',
    detail: `独立桌面应用版本 ${app.getVersion()}\n在线站点：${SITE_URL}`
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'Rivulet Piano',
    icon: path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false
    }
  });

  mainWindow.loadURL(SITE_URL);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(SITE_URL)) return;
    event.preventDefault();
    shell.openExternal(url);
  });

  buildMenu();
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
