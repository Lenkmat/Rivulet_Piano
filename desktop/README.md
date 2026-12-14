> 本分支专门承载桌面应用。网页端（main）的改动会通过 `sync-web-to-desktop` 工作流自动同步到这里；桌面专属路径 `desktop/` 与 `.github/workflows/desktop-build.yml` 不会被同步覆盖。

# Rivulet Piano 桌面版

浏览器套壳形式构建的独立应用。窗口直接加载线上版本 https://piano.rivulet.org.cn ，提供独立窗口、全屏、重新载入与开发者工具等常规桌面能力；所有演奏、导出与设置功能仍由线上站点提供，因此更新站点后桌面版无需重新打包即可同步。

## 本地开发

```bash
cd desktop
npm install
npm start
```

可用环境变量 `RIVULET_URL` 指向其他地址（例如本地开发服务器）。

## 构建

构建在 GitHub Actions 上执行，不依赖本地环境。推送 `desktop-v*` 标签即可触发三平台构建并发布到 GitHub Release：

```bash
git tag desktop-v1.0.0
git push origin desktop-v1.0.0
```

也可以在仓库 Actions 页面手动运行 `Build Desktop App`（workflow_dispatch）。

产物：

- Windows：`nsis` 安装包与 `portable` 免安装版
- macOS：`dmg` 与 `zip`
- Linux：`AppImage` 与 `deb`

## 安全设置

`BrowserWindow` 关闭了 `nodeIntegration`，开启 `contextIsolation` 与 `sandbox`；站外链接交给系统浏览器打开，不在应用窗口内导航。

图标由站点的 `public/favicon.svg`（右上角推子图标）生成。
