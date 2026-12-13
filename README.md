# LUMINA 流光钢琴

在浏览器里演奏和观看的 MIDI 视觉钢琴。接上电钢琴，或导入一首 MIDI，音符会变成落到琴键上的瀑布流，并带上烟雾和粒子。

在线使用：<https://piano.rivulet.org.cn>

## 可以做什么

- 用 USB 电钢琴、电脑键盘或鼠标演奏
- 导入 MIDI，自由演奏、自动播放，或切到音游模式
- 分别给瀑布流和烟雾粒子选颜色
- 录下来导出 MIDI，也可以录画面、导出整曲视频

请使用 Chrome 或 Edge。电钢琴自己有声音时，可以关掉「电脑发声」。

## 本地开发

需要已安装 [Node.js](https://nodejs.org)。在项目目录执行：

```bash
npm install
npm run dev
```

浏览器会打开 http://127.0.0.1:5173/ 。

## 构建与部署

```bash
npm install
npm run build
```

构建产物在 `dist/`，把里面的文件作为静态站点根目录即可，不需要 Node.js 常驻进程，也不需要任何后端接口。

## 琴声

电脑发声用的是 Alexander Holm 录制的 Salamander Grand Piano，一台 Yamaha C5 三角钢琴，授权为 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。原录音在 [archive.org](https://archive.org/details/SalamanderGrandPianoV3)。页面中保留了署名。

页面字体是 Noto Sans SC 与 Oxanium，均按 SIL Open Font License 1.1 使用，字体文件随页面一起分发。

开源让世界更美好。
