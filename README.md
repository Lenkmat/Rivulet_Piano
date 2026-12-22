# Rivulet Piano

本项目是使用网页前端制作的可供演奏与观看的 MIDI 视觉钢琴。
您可以接上电钢琴，或导入一首 MIDI，音符将会变成落到琴键上的瀑布流，搭配优雅的粒子特效。
我主要采用了扁平毛玻璃与衬线字体作为界面的设计语言——这源于我的理念：本项目的实际功能可以看作是古典与现代的美妙交集。

This project is a web-based MIDI visualizer designed for both performance and viewing.
You can connect an electronic piano or import a MIDI file; the notes appear as a "waterfall" cascading onto the piano keys, complemented by elegant particle effects.
For the user interface, I opted for a "flat, frosted-glass" aesthetic paired with serif typography—a choice rooted in my vision of the project as a beautiful intersection between the classical and the modern.

在线使用：<https://piano.rivulet.org.cn>

## 基本功能

- 用 USB 电钢琴、电脑键盘或鼠标演奏
- 导入 MIDI，自由演奏、自动播放，或切换为音游模式
- 在 4 套开源钢琴音色之间自由切换
- 自动读取 MIDI 里的曲名与作者，识别不到时用文件名兜底
- 正确处理延音踏板（CC64）：画面按按键时长断开，声音按踏板延续
- 背景支持普通图片、动态 GIF 与 MP4 / WebM 视频，动态背景会自动循环；导出整曲视频时同样会包含动态背景
- 可在设置中打开谱表条：默认自行上传 MusicXML / MXL，也可切换为从 MIDI 自动识别；粒子效果选择器决定生成哪些粒子，“粒子渲染倍率”（默认 80%）只缩放粒子数量；可在设置中按琴键范围自定义音符块颜色；长音会显示自下而上被照亮的流动曲线；可选择开启自定义颜色的命中发光线；导出整曲视频在独立窗口中进行，包含全部设置并可随时取消
- 录下弹奏的曲目并导出为 MIDI 文件，或者录制演奏画面并以 60 帧导出整曲视频（导出音频完整保留延音踏板）

请使用 Chrome 或 Edge 以获得使用本项目的最佳体验。当您使用电钢琴连接至本项目时，建议您关掉「电脑发声」。

## 本地开发

需要本地已安装 [Node.js](https://nodejs.org)。在项目目录执行：

```bash
npm install
npm run dev
```

届时，浏览器将自动打开 http://127.0.0.1:5173/ 。

## 构建与部署

```bash
npm install
npm run build
```

构建产物在 `dist/`，把里面的文件作为静态站点根目录即可。本项目无需 Node.js 常驻进程，也不需要任何后端接口。

## 谱表
谱表条使用 [OpenSheetMusicDisplay](https://osmd.org/)（BSD-3）渲染 MusicXML，`@audio/musicxml`（MIT）负责把当前 MIDI 的音符事件转成 MusicXML 供“自动识别”模式使用。MIDI 本身不含调号、声部、等音拼写等记谱信息，自动识别结果仅供参考；需要准确谱面时请使用“自行上传”并上传 MusicXML / MXL 文件。

## 音色

页面将仅加载当前选中的一套采样，切换音色时再请求对应目录。

| 音色 | 钢琴 | 来源 | 许可 |
| --- | --- | --- | --- |
| Salamander Grand | Yamaha C5，Alexander Holm | [archive.org](https://archive.org/details/SalamanderGrandPianoV3) | CC BY 3.0 |
| Kawai Grand | Kawai 三角，Versilian Studios | [VCSL](https://github.com/sgossner/VCSL) | CC0 1.0 |
| Meta Upright | 88 键立式，Meta Open Sound | [Meta Open Sound](https://github.com/facebookincubator/Meta-open-sound) | CC0 1.0 |
| YDP Grand | Yamaha Disklavier Pro，Zenph / OLPC / FreePats | [FreePats](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html) | CC BY 3.0 |

每个音色目录下的 `CREDITS.txt` 记录了作者、来源、许可及对采样所做的处理。

页面字体为 Noto Sans SC 与 Oxanium，均按 SIL Open Font License 1.1 使用，字体文件将随页面一起分发。
