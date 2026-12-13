# Rivulet Piano

在浏览器里演奏和观看的 MIDI 视觉钢琴。接上电钢琴，或导入一首 MIDI，音符会变成落到琴键上的瀑布流，配上克制的粒子和扁平毛玻璃界面。

在线使用：<https://piano.rivulet.org.cn>

## 可以做什么

- 用 USB 电钢琴、电脑键盘或鼠标演奏
- 导入 MIDI，自由演奏、自动播放，或切到音游模式
- 在 4 套开源钢琴音色之间切换
- 自动读取 MIDI 里的曲名与作者，识别不到时用文件名兜底
- 正确处理延音踏板（CC64）：画面按按键时长断开，声音按踏板延续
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

## 音色

页面只加载当前选中的一套采样，切换音色时再请求对应目录。

| 音色 | 钢琴 | 来源 | 许可 |
| --- | --- | --- | --- |
| Salamander Grand | Yamaha C5，Alexander Holm | [archive.org](https://archive.org/details/SalamanderGrandPianoV3) | CC BY 3.0 |
| Kawai Grand | Kawai 三角，Versilian Studios | [VCSL](https://github.com/sgossner/VCSL) | CC0 1.0 |
| Meta Upright | 88 键立式，Meta Open Sound | [Meta Open Sound](https://github.com/facebookincubator/Meta-open-sound) | CC0 1.0 |
| YDP Grand | Yamaha Disklavier Pro，Zenph / OLPC / FreePats | [FreePats](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html) | CC BY 3.0 |

每个音色目录下的 `CREDITS.txt` 记录了作者、来源、许可和对采样所做的处理。

页面字体是 Noto Sans SC 与 Oxanium，均按 SIL Open Font License 1.1 使用，字体文件随页面一起分发。

开源让世界更美好。
