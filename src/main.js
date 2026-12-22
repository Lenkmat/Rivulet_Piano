import { createEngine } from './audio/engine.js';
import { createDemoSong } from './demo/song.js';
import { deleteExportFile, readFinishedExport } from './export/disk.js';
import { encodeSongVideo } from './export/encode.js';
import { deleteStoredFile, getStoredFile, putStoredFile } from './fileStore.js';
import { getExportQuality, getExportRenderSize, getExportResolution, normalizeExportResolution } from './export/config.js';
import { createExportCompositor, isWebgl2Available } from './export/compositor.js';
import { createVideoCapture } from './export/video.js';
import { bindComputerKeyboard } from './input/keyboard.js';
import { openMidi } from './input/midi.js';
import { parseMidi } from './midi/parse.js';
import { encodeMidi } from './midi/write.js';
import { downloadBlob, formatBytes, formatTime, safeName } from './util.js';
import { createRenderer } from './visual/renderer.js';
import { setNoteColorRanges } from './visual/palette.js';
import { initCustomSelects, refreshCustomSelect } from './ui/select.js';

const STORE = 'rivulet-piano-settings-v2';
const defaults = {
  voice: 'salamander',
  particle: 2,
  effects: 80,
  flowLines: true,
  glowLine: false,
  glowLineColor: '#5B8DEF',
  noteColors: [],
  flow: 78,
  volume: 82,
  speed: 100,
  guide: true,
  liveSound: true,
  darkness: 36,
  blur: 8,
  labels: true,
  grid: true,
  exportFps: 60,
  exportResolution: '1080p',
  exportQuality: 'high',
  exportAudio: true,
  score: false,
  scoreMode: 'manual',
  exportParticle: 'current',
  exportGlow: 100,
  exportParticleScale: 80,
  exportFlow: true,
  exportGlowLine: false,
  exportGlowLineColor: '#5B8DEF',
  exportProgressBar: false,
  exportScore: false,
  exportScoreHeight: 35,
  exportScoreBlur: 6,
  exportScoreOpacity: 100,
  mode: 'free',
  loop: false,
  drums: false,
  octave: 0
};


const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const GENERIC_TITLE = /^(钢琴|piano|acoustic grand piano|grand piano|electric piano|untitled|未命名|未命名曲目|track\s*\d+|midi|instrument|melody|right hand|left hand|rh|lh)$/i;
const settings = { ...defaults, ...loadSettings() };
const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const engine = createEngine();
const renderer = createRenderer(canvas);
let score = null;
function ensureScore() {
  if (!score) {
    return import('./score/score.js').then(({ createScore }) => {
      score = createScore();
      score.init($('score-container'));
      return score;
    });
  }
  return Promise.resolve(score);
}
const capture = createVideoCapture(canvas, () => engine.tapAudio());
renderer.setAfterPaint(() => capture.requestFrame());

const els = {
  play: $('btn-play'),
  stop: $('btn-stop'),
  rec: $('btn-rec'),
  exportMidi: $('btn-export-midi'),
  songClear: $('btn-song-clear'),
  video: $('btn-video'),
  exportVideo: $('btn-export-video'),
  seek: $('seek'),
  timePlayed: $('time-played'),
  title: $('track-title'),
  meta: $('song-meta'),
  songDetail: $('song-detail'),
  midi: $('midi-select'),
  midiStatus: $('midi-status'),
  live: $('chk-live'),
  guide: $('chk-guide'),
  loop: $('chk-loop'),
  drums: $('chk-drums'),
  labels: $('chk-labels'),
  grid: $('chk-grid'),
  exportFps: $('export-fps'),
  exportAudio: $('chk-export-audio'),
  exportParticle: $('export-particle'),
  exportParticleScale: $('export-particle-scale'),
  exportParticleScaleLabel: $('export-particle-scale-label'),
  chkExportFlow: $('chk-export-flow'),
  chkExportGlowLine: $('chk-export-glow-line'),
  chkExportProgress: $('chk-export-progress'),
  exportGlowLineColor: $('export-glow-line-color'),
  exportGlowLineColorLabel: $('export-glow-line-color-label'),
  exportResolution: $('export-resolution'),
  exportQuality: $('export-quality'),
  exportHint: $('export-hint'),
  exportMask: $('export-mask'),
  exportSetup: $('export-setup'),
  exportRunning: $('export-running'),
  exportSub: $('export-sub'),
  btnExportClose: $('btn-export-close'),
  btnExportStart: $('btn-export-start'),
  btnExportAbort: $('btn-export-abort'),
  exportRunningActions: $('export-running-actions'),
  exportGlow: $('export-glow'),
  exportGlowLabel: $('export-glow-label'),
  chkExportScore: $('chk-export-score'),
  exportScoreHeight: $('export-score-height'),
  exportScoreHeightLabel: $('export-score-height-label'),
  exportScoreBlur: $('export-score-blur'),
  exportScoreBlurLabel: $('export-score-blur-label'),
  exportScoreOpacity: $('export-score-opacity'),
  exportScoreOpacityLabel: $('export-score-opacity-label'),
  modePop: $('mode-pop'),
  scoreStrip: $('score-strip'),
  scoreContainer: $('score-container'),
  scoreEmpty: $('score-empty'),
  chkScore: $('chk-score'),
  scoreMode: $('score-mode'),
  scoreStatus: $('score-status'),
  scoreUpload: $('btn-score-upload'),
  scoreClear: $('btn-score-clear'),
  speed: $('speed'),
  speedLabel: $('speed-label'),
  volume: $('volume'),
  volumeLabel: $('volume-label'),
  flow: $('flow'),
  effects: $('effects'),
  effectsLabel: $('effects-label'),
  chkFlow: $('chk-flow'),
  glowLine: $('chk-glow-line'),
  glowLineColor: $('glow-line-color'),
  colorFrom: $('color-from'),
  colorTo: $('color-to'),
  colorValue: $('color-value'),
  colorAdd: $('btn-color-add'),
  colorList: $('color-list'),
  flowLabel: $('flow-label'),
  dark: $('darkness'),
  darkLabel: $('dark-label'),
  blur: $('blur'),
  blurLabel: $('blur-label'),
  particle: $('particle'),
  voice: $('voice'),
  voiceMeta: $('voice-meta'),
  voiceGrid: $('voice-grid'),
  topImport: $('btn-top-import'),
  topRec: $('btn-top-rec'),
  voiceCards: [...document.querySelectorAll('.voice-card')],
  settingsButton: $('btn-settings'),
  settings: $('settings'),
  settingsClose: $('btn-settings-close'),
  settingsBack: $('btn-settings-back'),
  settingsTitle: $('settings-page-title'),
  settingsTabs: [...document.querySelectorAll('.settings-tab')],
  settingsPages: [...document.querySelectorAll('.settings-page')],
  welcomeDemo: $('btn-welcome-demo'),
  welcomeMidi: $('btn-welcome-midi'),
  octave: $('octave-label'),
  toast: $('toast'),
  badge: $('rec-badge'),
  modes: [...document.querySelectorAll('#mode-seg button')]
};

let midiAccess = null;
let selectedId = '*';
let liveTouched = false;
let autoMuted = false;
let lastBuffer = null;
let lastName = '';
let backgroundLoaded = false;
let backgroundUrl = '';
let backgroundHost = null;
let freeWelcomeHidden = false;
let lastTake = null;
let seeking = false;
let videoMode = null;
let exportPhase = null;
let pendingVideo = null;
let exportAbort = null;
let autoScoreBusy = false;
let toastTimer = 0;
let frameAcc = 0;
let currentSettingsPage = 'voice';

renderer.setPlayingGetter(() => engine.isPlaying());
renderer.setTimeGetter(() => engine.getSongTime());
renderer.setNowGetter(() => engine.now());
renderer.onFrame((dt) => {
  if (freeWelcomeHidden && !engine.getSong() && !renderer.hasLiveNoteBlocks()) {
    freeWelcomeHidden = false;
    const welcome = $('welcome');
    if (welcome) {
      welcome.hidden = false;
      welcome.inert = document.body.classList.contains('settings-open');
    }
  }
  if (score) score.update(engine.getSongTime(), dt);
  frameAcc += dt;
  if (frameAcc < 0.1) return;
  frameAcc = 0;
  updateSeek();
});

engine.on('seek', (time) => {
  const song = engine.getSong();
  renderer.setSong(song);
  renderer.beginRun(song, time);
  if (score) score.reset();
  updateSeek();
});
engine.on('state', () => sync());
engine.on('noteon', ({ midi, velocity }) => {
  renderer.liveDown(midi, velocity);
  if (!engine.getSong() && settings.mode === 'free') {
    const welcome = $('welcome');
    if (welcome && !welcome.hidden) {
      freeWelcomeHidden = true;
      welcome.hidden = true;
      welcome.inert = true;
    }
  }
  if (settings.mode === 'rhythm') renderer.tryHit(midi, engine.getSongTime());
});
engine.on('noteoff', ({ midi }) => renderer.liveUp(midi));
engine.on('pedal', ({ down }) => renderer.setSustain(down));
engine.on('ended', () => {
  if (engine.getSong()) renderer.showResult(settings.mode === 'rhythm' ? 'rhythm' : 'done');
  sync();
});

function setupDesktopShell() {
  const api = window.rivuletDesktop;
  if (!api?.isDesktop) return;
  const platform = api.platform === 'darwin' ? 'mac' : (api.platform === 'win32' ? 'win' : 'linux');
  const root = document.documentElement;
  root.classList.add('desktop-shell', `desktop-${platform}`);
  const topbar = $('topbar');
  if (!topbar) return;
  const drag = document.createElement('div');
  drag.className = 'win-drag-strip';
  drag.setAttribute('aria-hidden', 'true');
  document.body.appendChild(drag);
  if (platform === 'mac') return;

  const controls = document.createElement('div');
  controls.className = 'win-controls';
  controls.innerHTML = `
    <button type="button" class="win-btn" data-win="minimize" aria-label="最小化" title="最小化">
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6h7.6"/></svg>
    </button>
    <button type="button" class="win-btn" data-win="maximize" aria-label="最大化" title="最大化">
      <svg class="ico-max" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.2" y="2.2" width="7.6" height="7.6" rx="1.4"/></svg>
      <svg class="ico-restore" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.1" y="3.7" width="6.2" height="6.2" rx="1.2"/><path d="M4.3 3.7V2.1h5.6v5.6H8.3"/></svg>
    </button>
    <button type="button" class="win-btn win-close" data-win="close" aria-label="关闭" title="关闭">
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 2.6l6.8 6.8M9.4 2.6l-6.8 6.8"/></svg>
    </button>`;
  document.body.appendChild(controls);

  const maximizeButton = controls.querySelector('[data-win="maximize"]');
  const syncMaximized = (maximized) => {
    controls.classList.toggle('is-maximized', !!maximized);
    if (maximizeButton) {
      maximizeButton.setAttribute('aria-label', maximized ? '还原' : '最大化');
      maximizeButton.title = maximized ? '还原' : '最大化';
    }
  };
  controls.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-win]');
    if (!button) return;
    if (button.dataset.win === 'minimize') api.minimize?.();
    else if (button.dataset.win === 'maximize') api.toggleMaximize?.();
    else if (button.dataset.win === 'close') api.close?.();
  });
  api.onMaximizeChange?.(syncMaximized);
  topbar.addEventListener('dblclick', (event) => {
    if (event.target.closest('button, input, select, .transport, .top-actions')) return;
    api.toggleMaximize?.();
  });
}

setupDesktopShell();
populateColorSelects();
renderColorList();
applySettings();
bindControls();
els.settings.inert = true;
showSettingsPage('voice');
renderer.start();
refreshMidi();
window.addEventListener('pointerdown', () => {
  engine.resume();
  renderer.resumeBackground?.();
});
window.addEventListener('resize', () => renderer.resize());

const typing = bindComputerKeyboard({
  initialOctave: settings.octave,
  onDown: (midi, velocity) => {
    if (exportPhase) return;
    engine.resume();
    engine.inputNoteOn(midi, velocity);
  },
  onUp: (midi) => {
    if (exportPhase) return;
    engine.inputNoteOff(midi);
  },
  onOctave: (label, octave) => {
    settings.octave = octave;
    els.octave.textContent = label;
    saveSettings();
  }
});

const params = new URLSearchParams(location.search);
if (params.has('demo')) {
  loadSong(createDemoSong(), '星澜');
  if (params.has('play')) engine.resume().then(() => engine.play());
}

function loadSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORE) || '{}');
    if (stored && typeof stored === 'object' && !stored.blurOpacityMigrated) {
      if (stored.exportScoreOpacity === 70) stored.exportScoreOpacity = 100;
      stored.blurOpacityMigrated = true;
    }
    return stored;
  } catch {
    return {};
  }
}

function saveSettings() {
  try {
    localStorage.setItem(STORE, JSON.stringify(settings));
  } catch {
    /* ignore private mode */
  }
}

function updateVoiceMeta() {
  const voice = engine.voices[settings.voice] || engine.voices.salamander;
  els.voiceMeta.textContent = `当前音色：${voice.name} · ${voice.license}`;
}

function flowLookAhead(value) {
  return 7.4 - (Number(value) / 100) * 6;
}

function flowText(value) {
  if (value < 25) return '缓慢';
  if (value < 45) return '舒缓';
  if (value < 65) return '标准';
  if (value < 82) return '较快';
  return '极快';
}

function noteLabel(midi) {
  const value = Math.max(21, Math.min(108, Number(midi) || 60));
  return `${NOTE_NAMES[value % 12]}${Math.floor(value / 12) - 1}`;
}

function populateColorSelects() {
  for (const select of [els.colorFrom, els.colorTo]) {
    if (!select || select.options.length) continue;
    for (let midi = 21; midi <= 108; midi++) {
      const option = document.createElement('option');
      option.value = String(midi);
      option.textContent = noteLabel(midi);
      select.appendChild(option);
    }
  }
  if (els.colorFrom) els.colorFrom.value = '60';
  if (els.colorTo) els.colorTo.value = '71';
}

function renderColorList() {
  if (!els.colorList) return;
  const ranges = Array.isArray(settings.noteColors) ? settings.noteColors : [];
  els.colorList.replaceChildren();
  if (!ranges.length) {
    const empty = document.createElement('p');
    empty.className = 'color-empty';
    empty.textContent = '尚未设置自定义配色。';
    els.colorList.appendChild(empty);
    return;
  }
  ranges.forEach((range, index) => {
    const item = document.createElement('div');
    item.className = 'color-item';
    const swatch = document.createElement('span');
    swatch.className = 'color-swatch';
    swatch.style.background = range.color;
    const label = document.createElement('span');
    label.className = 'color-range';
    label.textContent = `${noteLabel(range.from)} – ${noteLabel(range.to)}`;
    const hex = document.createElement('span');
    hex.className = 'color-hex';
    hex.textContent = String(range.color).toUpperCase();
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'color-del';
    remove.setAttribute('aria-label', '删除该配色');
    remove.textContent = '删除';
    remove.onclick = () => {
      settings.noteColors = ranges.filter((_, i) => i !== index);
      setNoteColorRanges(settings.noteColors);
      saveSettings();
      renderColorList();
    };
    item.append(swatch, label, hex, remove);
    els.colorList.appendChild(item);
  });
}

function refreshScorePanel() {
  const manual = settings.scoreMode === 'manual';
  const panel = $('score-manual-panel');
  if (panel) panel.hidden = !manual;
  if (!els.scoreStatus) return;
  const loaded = !!(score && score.isLoaded());
  if (els.scoreClear) els.scoreClear.hidden = !(manual && loaded);
  if (els.scoreEmpty) {
    els.scoreEmpty.textContent = manual
      ? '选择 MusicXML / MXL 谱面后将在这里显示谱表'
      : (engine.getSong() ? '正在生成谱表…' : '载入曲目后自动生成谱表');
  }
  if (!settings.score) {
    els.scoreStatus.textContent = manual ? '开启后可选择 MusicXML / MXL 谱面文件' : '开启后按当前 MIDI 自动生成谱表（仅供参考）';
    return;
  }
  if (manual) {
    if (!loaded) els.scoreStatus.textContent = '请选择 MusicXML / MXL 谱面文件';
  } else if (!engine.getSong()) {
    els.scoreStatus.textContent = '载入曲目后会自动生成谱表（仅供参考）';
  } else if (!loaded) {
    els.scoreStatus.textContent = '正在自动生成谱表…';
  }
}

function generateAutoScore() {
  const song = engine.getSong();
  if (!song || autoScoreBusy || settings.scoreMode !== 'auto' || !settings.score) return;
  autoScoreBusy = true;
  refreshScorePanel();
  ensureScore().then((instance) => instance.fromSong(song)).then((ok) => {
    autoScoreBusy = false;
    if (engine.getSong() !== song || settings.scoreMode !== 'auto' || !settings.score) return;
    els.scoreEmpty.hidden = ok;
    els.scoreStatus.textContent = ok
      ? `已自动识别《${song.title}》的谱表（仅作参考）`
      : `自动识别失败${score && score.error() ? '：' + score.error() : ''}，可改用上传谱面`;
  }).catch(() => { autoScoreBusy = false; });
}

function requestScoreFile() {
  $('file-score').click();
}

function applySettings() {
  if (!engine.voices[settings.voice]) settings.voice = 'salamander';
  renderer.setMode(settings.mode);
  renderer.setParticleLevel(settings.particle);
  renderer.setLookAhead(flowLookAhead(settings.flow));
  renderer.setDarkness(settings.darkness / 100);
  renderer.setBlur(settings.blur);
  renderer.setShowLabels(settings.labels);
  renderer.setShowGrid(settings.grid !== false);
  settings.exportFps = Number(settings.exportFps) === 30 ? 30 : 60;
  settings.exportAudio = settings.exportAudio !== false;
  engine.setMode(settings.mode);
  engine.setGuide(settings.guide);
  engine.setLiveSound(settings.liveSound);
  engine.setLoop(settings.loop);
  engine.setVolume(settings.volume / 100);
  engine.setSpeed(settings.speed / 100);
  engine.setVoice(settings.voice).catch((error) => {
    console.warn(error);
    toast('音色加载失败，已恢复默认音色');
    settings.voice = 'salamander';
    els.voice.value = 'salamander';
    updateVoiceMeta();
    renderVoiceCards();
    engine.setVoice('salamander').catch(() => {});
    saveSettings();
  });
  els.voice.value = settings.voice;
  updateVoiceMeta();
  renderVoiceCards();
  els.particle.value = String(settings.particle);
  els.effects.value = String(settings.effects);
  els.effectsLabel.textContent = `${settings.effects}%`;
  renderer.setEffectScale(settings.effects / 100);
  setNoteColorRanges(settings.noteColors || []);
  els.chkFlow.checked = settings.flowLines !== false;
  els.glowLine.checked = settings.glowLine === true;
  els.glowLineColor.value = settings.glowLineColor || '#5B8DEF';
  renderer.setShowFlow(settings.flowLines !== false);
  renderer.setGlowLine(settings.glowLine === true, settings.glowLineColor || '#5B8DEF');
  els.exportParticleScale.value = String(settings.exportParticleScale ?? 80);
  els.exportParticleScaleLabel.textContent = `${settings.exportParticleScale ?? 80}%`;
  els.chkExportFlow.checked = settings.exportFlow !== false;
  els.chkExportGlowLine.checked = settings.exportGlowLine === true;
  els.chkExportProgress.checked = settings.exportProgressBar === true;
  els.exportGlowLineColor.value = settings.exportGlowLineColor || '#5B8DEF';
  els.exportGlowLineColorLabel.textContent = String(settings.exportGlowLineColor || '#5B8DEF').toUpperCase();
  els.flow.value = settings.flow;
  els.flowLabel.textContent = flowText(settings.flow);
  els.dark.value = settings.darkness;
  els.darkLabel.textContent = `${settings.darkness}%`;
  els.blur.value = settings.blur;
  els.blurLabel.textContent = String(settings.blur);
  els.volume.value = settings.volume;
  els.volumeLabel.textContent = `${settings.volume}%`;
  els.speed.value = settings.speed;
  els.speedLabel.textContent = `${(settings.speed / 100).toFixed(2)}×`;
  els.live.checked = settings.liveSound;
  els.guide.checked = settings.guide;
  els.loop.checked = settings.loop;
  els.drums.checked = settings.drums;
  els.labels.checked = settings.labels;
  els.grid.checked = settings.grid;
  els.exportFps.value = String(settings.exportFps);
  els.exportResolution.value = normalizeExportResolution(settings.exportResolution);
  els.exportQuality.value = settings.exportQuality === 'standard' ? 'standard' : 'high';
  els.exportAudio.checked = settings.exportAudio;
  els.chkScore.checked = settings.score;
  els.scoreMode.value = settings.scoreMode;
  els.scoreStrip.hidden = !settings.score || !engine.getSong();
  refreshScorePanel();
  els.exportParticle.value = settings.exportParticle;
  els.exportGlow.value = String(settings.exportGlow);
  els.exportGlowLabel.textContent = `${settings.exportGlow}%`;
  els.chkExportScore.checked = settings.exportScore === true;
  els.exportScoreHeight.value = String(settings.exportScoreHeight);
  els.exportScoreHeightLabel.textContent = `${settings.exportScoreHeight}%`;
  els.exportScoreBlur.value = String(settings.exportScoreBlur);
  els.exportScoreBlurLabel.textContent = String(settings.exportScoreBlur);
  els.exportScoreOpacity.value = String(settings.exportScoreOpacity);
  els.exportScoreOpacityLabel.textContent = `${settings.exportScoreOpacity}%`;
  updateExportSummary();
  for (const button of els.modes) button.classList.toggle('active', button.dataset.mode === settings.mode);
}

function setMode(mode, reset = true) {
  settings.mode = mode;
  engine.setMode(mode);
  renderer.setMode(mode);
  if (mode === 'free' && engine.isPlaying()) engine.pause();
  for (const button of els.modes) button.classList.toggle('active', button.dataset.mode === mode);
  const song = engine.getSong();
  if (reset && song) renderer.beginRun(song, engine.getSongTime());
  saveSettings();
  sync();
}

function sync() {
  const song = engine.getSong();
  const playing = engine.isPlaying();
  const exporting = exportPhase != null || pendingVideo != null;
  els.play.dataset.state = playing ? 'pause' : 'play';
  els.play.setAttribute('aria-label', playing ? '暂停' : '播放');
  for (const button of els.modePop.querySelectorAll('button')) {
    button.classList.toggle('active', button.dataset.mode === settings.mode);
  }
  els.rec.textContent = engine.isRecording() ? '停止录音' : '录制演奏';
  els.rec.classList.toggle('primary', engine.isRecording());
  els.topRec.classList.toggle('recording', engine.isRecording());
  els.topRec.setAttribute('aria-label', engine.isRecording() ? '停止录音' : '录制演奏');
  els.video.textContent = videoMode === 'manual' ? '停止并保存' : '录制画面';
  els.video.disabled = exporting;
  els.exportVideo.textContent = '导出整曲视频';
  els.exportVideo.disabled = videoMode != null || exporting;
  els.songClear.disabled = !song || exporting;
  if (song) freeWelcomeHidden = false;
  $('welcome').hidden = !!song || freeWelcomeHidden;
  els.scoreStrip.hidden = !settings.score || !song;
  if (settings.score && song) {
    if (settings.scoreMode === 'auto' && !(score && score.isLoaded())) generateAutoScore();
    els.scoreEmpty.hidden = !!(score && score.isLoaded());
  }
  const titleText = song ? song.title : 'Rivulet Piano';
  const lengthText = song ? formatTime(song.duration) : '未载入曲目';
  els.title.textContent = titleText;
  els.title.title = titleText;
  els.meta.textContent = lengthText;
  els.meta.title = lengthText;
  document.body.classList.toggle('score-visible', !els.scoreStrip.hidden);
  if (els.songDetail) {
    els.songDetail.textContent = song
      ? `${song.title} · ${song.bpm} BPM · ${song.notes.length} 音符`
      : '还没有曲目';
  }
  els.badge.hidden = videoMode !== 'manual';
  els.badge.querySelector('span').textContent = 'REC';
  $('export-mask').hidden = !exporting;
  updateSeek();
}

function updateSeek() {
  const song = engine.getSong();
  if (!song) {
    els.seek.max = '1';
    els.seek.value = '0';
    els.timePlayed.textContent = '0:00';
    return;
  }
  els.seek.max = String(song.duration);
  if (!seeking) els.seek.value = String(engine.getSongTime());
  els.timePlayed.textContent = formatTime(engine.getSongTime());
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  const duration = Math.min(5200, Math.max(2200, 1400 + String(message).length * 70));
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), duration);
}


function isGenericTitle(value) {
  const text = String(value || '').trim();
  return !text || GENERIC_TITLE.test(text);
}

function loadSong(song, filename) {
  const fallback = filename ? filename.replace(/\.(mid|midi)$/i, '') : '';
  if (fallback && isGenericTitle(song.title)) song.title = fallback;
  if (!song.title) song.title = '未命名曲目';
  if (!song.author) song.author = song.composer || '';
  if (score && settings.scoreMode === 'auto') score.clear();
  autoScoreBusy = false;
  engine.load(song);
  refreshScorePanel();
  if (!song.notes.length) toast('没有可演奏的音符；打击乐可在设置中开启');
  else if (settings.mode === 'free') setMode('auto');
  else sync();
}

function loadDemo() {
  lastBuffer = null;
  lastName = '';
  deleteStoredFile('midi');
  loadSong(createDemoSong(), '星澜');
  toast('已载入《星澜》');
}

async function readBuffer(file) {
  return new Uint8Array(await file.arrayBuffer());
}

function clearSong() {
  if (exportPhase) return;
  lastBuffer = null;
  lastName = '';
  deleteStoredFile('midi');
  if (score && settings.scoreMode === 'auto') score.clear();
  autoScoreBusy = false;
  refreshScorePanel();
  engine.stop();
  engine.load(null);
  if (settings.mode !== 'free') setMode('free');
  else sync();
}

async function importMidi(file, options = {}) {
  const { silent = false, persist = true } = options;
  if (!file) return;
  if (file.size > 15 * 1024 * 1024) {
    if (!silent) toast('MIDI 文件过大');
    return;
  }
  try {
    const buffer = await readBuffer(file);
    const song = parseMidi(buffer, { includeDrums: settings.drums });
    const filename = file.name || '未命名曲目.mid';
    lastBuffer = buffer;
    lastName = filename;
    loadSong(song, filename);
    if (persist) putStoredFile('midi', file);
    if (!silent) toast(`已导入 ${filename}`);
  } catch (error) {
    if (silent) deleteStoredFile('midi');
    else toast(error.message || '无法解析 MIDI 文件');
  }
}

function classifyBackground(file) {
  if (!file) return '';
  const name = file.name || '';
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('video/') || /\.(mp4|m4v|webm)$/i.test(name)) return 'video';
  if (type === 'image/gif' || /\.gif$/i.test(name)) return 'gif';
  if (type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|avif)$/i.test(name)) return 'image';
  return '';
}

function ensureBackgroundHost() {
  if (backgroundHost) return backgroundHost;
  const host = document.createElement('div');
  host.className = 'bg-media-host';
  host.setAttribute('aria-hidden', 'true');
  document.body.appendChild(host);
  backgroundHost = host;
  return host;
}

function mountBackgroundMedia(media) {
  ensureBackgroundHost().replaceChildren(media);
}

function clearBackgroundHost() {
  if (backgroundHost) backgroundHost.replaceChildren();
}

function releaseBackgroundUrl() {
  if (!backgroundUrl) return;
  const url = backgroundUrl;
  backgroundUrl = '';
  try { URL.revokeObjectURL(url); } catch { /* ignore */ }
}

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.draggable = false;
    const timer = setTimeout(() => reject(new Error('图像加载超时')), 15000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error('无法读取这张图片'));
    };
    img.src = url;
  });
}

function loadVideoElement(url) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    video.autoplay = true;
    video.preload = 'auto';
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onError);
      if (error) reject(error);
      else resolve(video);
    };
    const onReady = () => finish();
    const onError = () => finish(new Error('无法播放这个视频'));
    const timer = setTimeout(() => finish(new Error('视频加载超时')), 20000);
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('error', onError);
    video.src = url;
    video.load();
  });
}

async function importBackground(file, options = {}) {
  const { silent = false, persist = true } = options;
  if (!file) return;
  const kind = classifyBackground(file);
  if (!kind) {
    if (!silent) toast('仅支持图片、GIF 或 MP4 / WebM 视频背景');
    return;
  }
  const limit = kind === 'video' ? 200 * 1024 * 1024 : 30 * 1024 * 1024;
  if (file.size > limit) {
    if (!silent) toast(kind === 'video' ? '视频过大（上限 200MB）' : '图片过大');
    return;
  }
  const mime = kind === 'video'
    ? (String(file.type || '').startsWith('video/') ? file.type : (/\.webm$/i.test(file.name || '') ? 'video/webm' : 'video/mp4'))
    : kind === 'gif'
      ? 'image/gif'
      : (file.type || 'image/png');
  const blob = file.type === mime ? file : new Blob([file], { type: mime });
  let url = '';
  try {
    if (kind === 'video') {
      url = URL.createObjectURL(blob);
      const video = await loadVideoElement(url);
      mountBackgroundMedia(video);
      video.play().catch(() => {});
      renderer.setBackground({ kind: 'video', source: video, blob });
    } else if (kind === 'gif') {
      url = URL.createObjectURL(blob);
      const img = await loadImageElement(url);
      mountBackgroundMedia(img);
      renderer.setBackground({ kind: 'gif', source: img, blob });
    } else {
      const bitmap = await createImageBitmap(blob);
      clearBackgroundHost();
      renderer.setBackground({ kind: 'image', source: bitmap });
    }
    releaseBackgroundUrl();
    backgroundUrl = url;
    backgroundLoaded = true;
    if (persist) putStoredFile('background', file);
    if (!silent) toast(kind === 'video' ? '视频背景已更新' : kind === 'gif' ? 'GIF 背景已更新' : '背景已更新');
  } catch {
    if (url) {
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    }
    if (silent) deleteStoredFile('background');
    else toast(kind === 'video' ? '无法播放这个视频，请使用 H.264 MP4 或 WebM' : '无法读取这张图片');
  }
}

async function restoreStoredScore(file) {
  try {
    const ok = await (await ensureScore()).fromFile(file);
    if (ok) {
      els.scoreEmpty.hidden = true;
      refreshScorePanel();
      els.scoreStatus.textContent = `已恢复谱面 ${file.name}`;
    } else {
      deleteStoredFile('score');
    }
    sync();
  } catch {
    deleteStoredFile('score');
  }
}

let filesRestored = false;

async function restoreStoredFiles() {
  if (filesRestored) return;
  filesRestored = true;
  try {
    const [midiFile, scoreFile, bgFile] = await Promise.all([
      getStoredFile('midi'),
      getStoredFile('score'),
      getStoredFile('background')
    ]);
    if (bgFile && !backgroundLoaded) await importBackground(bgFile, { silent: true, persist: false });
    if (midiFile && !engine.getSong()) await importMidi(midiFile, { silent: true, persist: false });
    if (scoreFile && settings.scoreMode === 'manual' && !(score && score.isLoaded())) {
      await restoreStoredScore(scoreFile);
    }
  } catch {
    /* ignore storage errors */
  }
}

async function refreshMidi() {
  try {
    midiAccess = await openMidi(onMidi, () => fillDevices());
    fillDevices();
  } catch (error) {
    const denied = error?.name === 'NotAllowedError' || error?.name === 'SecurityError' || /permission|not granted|denied/i.test(error?.message || '');
    els.midiStatus.textContent = denied ? '未授予 MIDI 权限' : '无法连接设备';
    toast(denied ? '请在浏览器中允许 MIDI 权限后重试' : (error.message || '无法连接 MIDI 设备'));
  }
}

function fillDevices() {
  const current = els.midi.value || selectedId || '*';
  els.midi.innerHTML = '';
  els.midi.add(new Option('全部设备', '*'));
  let count = 0;
  if (midiAccess) {
    for (const input of midiAccess.inputs.values()) {
      els.midi.add(new Option(input.name || 'MIDI 设备', input.id));
      count++;
    }
  }
  if ([...els.midi.options].some((option) => option.value === current)) els.midi.value = current;
  selectedId = els.midi.value || '*';
  refreshCustomSelect('midi-select');
  if (!count) els.midiStatus.textContent = '没有检测到电钢琴';
}

function onMidi(message, input) {
  if (exportPhase) return;
  if (selectedId !== '*' && input?.id !== selectedId) return;
  if (!autoMuted && !liveTouched && settings.liveSound) {
    autoMuted = true;
    settings.liveSound = false;
    els.live.checked = false;
    engine.setLiveSound(false);
    saveSettings();
    toast('已连接电钢琴，电脑发声已关闭');
  }
  if (message.type === 'on') engine.inputNoteOn(message.note, message.velocity);
  else if (message.type === 'off') engine.inputNoteOff(message.note);
  else engine.inputPedal(message.down);
  els.midiStatus.textContent = input?.name || '已连接';
}

async function togglePlay() {
  if (exportPhase) return;
  await engine.resume();
  const song = engine.getSong();
  if (!song) return toast('请先导入 MIDI 或载入演示曲');
  if (engine.isPlaying()) {
    engine.pause();
    sync();
    return;
  }
  if (settings.mode === 'free') setMode('auto');
  if (engine.getSongTime() >= song.duration - 0.05) engine.seek(0);
  engine.play();
  sync();
}

async function stopCapture() {
  const ext = capture.ext;
  const blob = await capture.stop();
  renderer.endCapture();
  const prefix = safeName(engine.getSong()?.title || 'live');
  videoMode = null;
  if (blob?.size) downloadBlob(blob, `Rivulet-Piano-${prefix}.${ext}`);
  else toast('没有可保存的画面');
  sync();
}

async function toggleVideo() {
  if (exportPhase) return;
  if (capture.active) {
    await stopCapture();
    return;
  }
  try {
    await engine.resume();
    renderer.beginCapture();
    capture.start();
    videoMode = 'manual';
    toast('正在录制画面，再次点击即可保存');
    sync();
  } catch (error) {
    renderer.endCapture();
    toast(error.message || '无法开始录制');
  }
}

function drawExportProgress(ctx, width, height, songTime, duration) {
  if (!settings.exportProgressBar) return;
  const ratio = Math.max(0, Math.min(1, songTime / Math.max(0.001, duration)));
  const barHeight = Math.max(3, Math.round(height * 0.0037));
  const filled = Math.round(width * ratio);
  ctx.save();
  ctx.fillStyle = 'rgba(6, 9, 16, 0.35)';
  ctx.fillRect(0, 0, width, barHeight);
  if (filled > 0) {
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, '#1456F0');
    gradient.addColorStop(1, '#7FA8FF');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, filled, barHeight);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(Math.max(0, filled - 1), 0, 1, barHeight);
  }
  ctx.restore();
}

function updateExportSummary() {
  const resolution = getExportResolution(settings.exportResolution);
  const quality = getExportQuality(settings.exportQuality === 'standard' ? 'standard' : 'high');
  const song = engine.getSong();
  if (els.exportSub && !els.exportSub.hidden) {
    els.exportSub.textContent = `${resolution.label} MP4 · ${quality.label}${song ? ` · ${formatTime(song.duration)}` : ''}`;
  }
  if (!els.exportHint) return;
  const webgl = isWebgl2Available();
  if (!webgl) {
    els.exportHint.hidden = false;
    els.exportHint.textContent = '当前环境无法使用 WebGL2 硬件合成：谱表背景将使用兼容模式（单层近似模糊）。请开启浏览器硬件加速，或换用支持 WebGL2 的 Chrome / Edge 以启用完整效果。';
  } else if (quality.label === '高画质') {
    els.exportHint.hidden = false;
    els.exportHint.textContent = '高画质：内部最高 4K 渲染后超采样降采样，并启用画质优先编码。导出会更慢、文件更大。';
  } else {
    els.exportHint.hidden = true;
    els.exportHint.textContent = '';
  }
}

function showExportSetup() {
  $('export-title').textContent = '导出整曲视频';
  els.exportSub.hidden = false;
  updateExportSummary();
  els.exportSetup.hidden = false;
  els.exportRunning.hidden = true;
  $('export-actions').hidden = true;
  els.exportRunningActions.hidden = false;
  els.btnExportAbort.hidden = false;
  els.btnExportAbort.disabled = false;
  els.btnExportAbort.textContent = '取消导出';
}

function showExportRunning() {
  els.exportSetup.hidden = true;
  els.exportRunning.hidden = false;
  els.exportSub.hidden = true;
  if (els.exportHint) els.exportHint.hidden = true;
  $('export-actions').hidden = true;
  els.exportRunningActions.hidden = false;
  els.btnExportAbort.hidden = false;
  els.btnExportAbort.disabled = false;
  els.btnExportAbort.textContent = '取消导出';
}

function openExportDialog() {
  if (exportPhase) {
    if (exportPhase === 'setup') els.exportMask.hidden = false;
    return;
  }
  if (capture.active) return toast('请先停止录制');
  const song = engine.getSong();
  if (!song?.notes.length) return toast('请先导入曲目或载入演示曲');
  exportPhase = 'setup';
  els.exportMask.hidden = false;
  showExportSetup();
  sync();
}

function closeExportDialog() {
  if (exportPhase && exportPhase !== 'setup') return;
  exportPhase = null;
  els.exportMask.hidden = true;
  showExportSetup();
  sync();
}

function beginExportScreen() {
  pendingVideo = null;
  exportPhase = 'render';
  els.exportMask.hidden = false;
  showExportRunning();
  $('export-title').textContent = '正在导出视频';
  $('export-note').textContent = '正在直接渲染整曲，并写入磁盘。可以先去别的窗口，不要关闭这个页面。完成后会自动弹出下载。';
  $('export-bar-fill').style.width = '0%';
  $('export-progress').textContent = '0%';
}

function showExportProgress(ratio, note, detail) {
  exportPhase = ratio >= 0.98 ? 'save' : 'render';
  if (note) $('export-note').textContent = note;
  const pct = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  $('export-bar-fill').style.width = `${pct}%`;
  $('export-progress').textContent = detail || `${pct}%`;
}

async function exportSongVideo() {
  if (exportPhase && exportPhase !== 'setup') return;
  if (capture.active) return toast('请先停止录制');
  const song = engine.getSong();
  if (!song?.notes.length) return toast('请先导入曲目或载入演示曲');
  const prevMode = settings.mode;
  const prevLoop = engine.isLoop();
  let suspended = false;
  let capturing = false;
  let aborted = false;
  let compositor = null;
  const releaseHold = engine.holdExport();
  const filename = `Rivulet-Piano-${safeName(song.title)}.mp4`;
  navigator.storage?.persist?.();
  const controller = new AbortController();
  exportAbort = controller;
  const resolution = getExportResolution(settings.exportResolution);
  const quality = settings.exportQuality === 'standard' ? 'standard' : 'high';
  const webglAvailable = isWebgl2Available();
  const renderSize = getExportRenderSize(resolution.width, resolution.height, quality === 'high' && webglAvailable ? quality : 'standard');
  try {
    engine.pause();
    engine.setLoop(false);
    if (prevMode !== 'auto') setMode('auto', false);
    engine.stop();
    beginExportScreen();
    videoMode = 'song';
    sync();
    renderer.suspend();
    suspended = true;
    renderer.beginExport({
      width: resolution.width,
      height: resolution.height,
      renderWidth: renderSize.width,
      renderHeight: renderSize.height
    });
    capturing = true;
    const outputCanvas = renderer.exportCanvas();
    const outputCtx = outputCanvas.getContext('2d', { alpha: false });
    outputCtx.fillStyle = '#06070A';
    outputCtx.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
    if (webglAvailable) {
      compositor = createExportCompositor({
        internalWidth: renderSize.width,
        internalHeight: renderSize.height,
        outputWidth: resolution.width,
        outputHeight: resolution.height
      });
    }
    renderer.setExportEffects({
      particle: settings.exportParticle === 'current' ? settings.particle : Number(settings.exportParticle),
      glow: settings.exportGlow / 100,
      particleScale: (settings.exportParticleScale ?? 80) / 100,
      flow: settings.exportFlow !== false,
      glowLine: settings.exportGlowLine === true,
      glowLineColor: settings.exportGlowLineColor || '#5B8DEF'
    });
    renderer.prepareExport(song);
    await renderer.beginExportBackground();
    let exportScoreReady = false;
    if (settings.exportScore) {
      try {
        const instance = await ensureScore();
        if (instance.isLoaded()) {
          const wasHidden = els.scoreStrip.hidden;
          els.scoreStrip.hidden = false;
          exportScoreReady = await instance.prepareExport({
            targetStripHeight: Math.max(40, Math.round(resolution.height * settings.exportScoreHeight / 100))
          });
          if (!exportScoreReady) els.scoreStrip.hidden = wasHidden;
        } else {
          toast('未载入谱面，本次导出不含谱表');
        }
      } catch {
        exportScoreReady = false;
      }
    }
    const saved = await encodeSongVideo({
      song,
      canvas: renderer.exportCanvas(),
      speed: settings.speed / 100,
      volume: settings.volume / 100,
      fps: settings.exportFps,
      audio: settings.exportAudio,
      filename,
      quality,
      signal: controller.signal,
      paint: async (songTime, dt, now) => {
        await renderer.prepareExportFrame(now);
        renderer.paintExport(songTime, dt, now);
        const exportCanvas = renderer.exportCanvas();
        const scene = renderer.exportRenderCanvas();
        const ctx = exportCanvas.getContext('2d', { alpha: false });
        if (compositor) {
          compositor.composite(scene, exportScoreReady ? {
            height: settings.exportScoreHeight / 100,
            blur: settings.exportScoreBlur,
            opacity: settings.exportScoreOpacity / 100
          } : null);
          ctx.drawImage(compositor.canvas, 0, 0, exportCanvas.width, exportCanvas.height);
        } else if (scene !== exportCanvas) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(scene, 0, 0, exportCanvas.width, exportCanvas.height);
        }
        if (exportScoreReady && score) {
          score.exportFrame(ctx, exportCanvas.width, exportCanvas.height, songTime, {
            height: settings.exportScoreHeight / 100,
            blur: settings.exportScoreBlur,
            opacity: settings.exportScoreOpacity / 100,
            skipBackdrop: !!compositor
          });
        }
        drawExportProgress(ctx, exportCanvas.width, exportCanvas.height, songTime, song.duration);
      },
      onProgress: showExportProgress
    });
    if (saved?.file?.size) {
      pendingVideo = { blob: saved.file, filename: saved.filename, size: saved.file.size };
    } else {
      toast('未生成视频');
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      aborted = true;
      toast('已取消导出');
    } else {
      toast(error?.message || '导出失败');
    }
  } finally {
    exportAbort = null;
    if (compositor) {
      compositor.dispose();
      compositor = null;
    }
    if (score) score.endExport();
    renderer.endExportBackground();
    renderer.setExportEffects({});
    releaseHold();
    if (capturing) renderer.endCapture();
    renderer.beginRun(engine.getSong(), engine.getSongTime());
    if (suspended) renderer.resume();
    videoMode = null;
    engine.setLoop(prevLoop);
    if (pendingVideo) {
      exportPhase = 'done';
      els.exportMask.hidden = false;
      showExportRunning();
      $('export-title').textContent = '导出完成';
      $('export-note').textContent = `视频已写入这个浏览器（${formatBytes(pendingVideo.size)}）。下载会自动开始。如果没有弹出，或这个页面被关掉，重新打开后仍可点「保存视频」。存完再点「完成」。`;
      $('export-bar-fill').style.width = '100%';
      $('export-progress').textContent = '100%';
      $('export-actions').hidden = false;
      els.exportRunningActions.hidden = true;
    } else if (aborted) {
      exportPhase = null;
      els.exportMask.hidden = true;
      showExportSetup();
    } else {
      exportPhase = 'setup';
      els.exportMask.hidden = false;
      showExportSetup();
    }
    if (prevMode !== settings.mode) setMode(prevMode);
    else sync();
    if (pendingVideo) downloadBlob(pendingVideo.blob, pendingVideo.filename);
  }
}

function bindPointer() {
  const pointers = new Map();
  const pos = (event) => {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };
  const velocityFrom = (y) => {
    const rect = canvas.getBoundingClientRect();
    const rel = Math.max(0, Math.min(1, (y - rect.height * 0.78) / (rect.height * 0.22)));
    return Math.round(52 + rel * 70);
  };
  canvas.addEventListener('pointerdown', (event) => {
    if (exportPhase) return;
    if (event.button !== 0) return;
    engine.resume();
    const [x, y] = pos(event);
    const midi = renderer.hitTest(x, y);
    if (midi == null) return;
    pointers.set(event.pointerId, midi);
    canvas.setPointerCapture(event.pointerId);
    engine.inputNoteOn(midi, velocityFrom(y));
  });
  canvas.addEventListener('pointermove', (event) => {
    const [x, y] = pos(event);
    const midi = renderer.hitTest(x, y);
    renderer.setHovered(midi);
    if (!pointers.has(event.pointerId)) return;
    const prev = pointers.get(event.pointerId);
    if (midi === prev) return;
    if (prev != null) engine.inputNoteOff(prev);
    pointers.set(event.pointerId, midi);
    if (midi != null) engine.inputNoteOn(midi, velocityFrom(y));
  });
  const release = (event) => {
    const prev = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    renderer.setHovered(null);
    if (prev != null) engine.inputNoteOff(prev);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
}

function bindKeys() {
  window.addEventListener('keydown', (event) => {
    if (exportPhase) {
      event.preventDefault();
      return;
    }
    if (document.body.classList.contains('settings-open')) {
      if (event.code === 'Escape') {
        event.preventDefault();
        closeSettings();
      }
      return;
    }
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (event.code === 'Space') {
      if (tag === 'BUTTON') return;
      event.preventDefault();
      togglePlay();
    } else if (event.code === 'Escape') {
      engine.stop();
      sync();
    } else if (event.code === 'Digit1') setMode('free');
    else if (event.code === 'Digit2') setMode('auto');
    else if (event.code === 'Digit3') setMode('rhythm');
    else if (event.code === 'KeyR' && !event.repeat) toggleRecord();
    else if (event.code === 'KeyV' && !event.repeat) toggleVideo();
    else if (event.altKey && event.code === 'KeyF') {
      event.preventDefault();
      toggleFull();
    }
  });
}

function toggleRecord() {
  if (engine.isRecording()) {
    lastTake = engine.stopRecording();
    const notes = lastTake.filter((event) => event.type === 'on').length;
    toast(notes ? `已录制 ${notes} 个音符，可导出 MIDI` : '未录到音符');
  } else {
    engine.startRecording();
    toast('正在录制演奏');
  }
  sync();
}

function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}

function openSettings() {
  document.body.classList.add('settings-open');
  els.settings.inert = false;
  els.settingsButton.setAttribute('aria-expanded', 'true');
  $('topbar').inert = true;
  $('welcome').inert = true;
  showSettingsPage(currentSettingsPage);
  requestAnimationFrame(() => els.settingsClose.focus({ preventScroll: true }));
}

function closeSettings() {
  document.body.classList.remove('settings-open');
  els.settings.inert = true;
  els.settingsButton.setAttribute('aria-expanded', 'false');
  $('topbar').inert = false;
  $('welcome').inert = false;
  els.settingsButton.focus({ preventScroll: true });
}

function showSettingsPage(page) {
  const target = els.settingsPages.find((item) => item.dataset.page === page) || els.settingsPages[0];
  if (!target) return;
  currentSettingsPage = target.dataset.page;
  for (const tab of els.settingsTabs) {
    const active = tab.dataset.page === currentSettingsPage;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  for (const item of els.settingsPages) {
    item.classList.toggle('active', item === target);
  }
  els.settingsTitle.textContent = target.dataset.title || currentSettingsPage;
  target.scrollTop = 0;
}

function renderVoiceCards() {
  for (const card of els.voiceCards) {
    const active = card.dataset.voice === settings.voice;
    card.classList.toggle('active', active);
    card.setAttribute('aria-pressed', String(active));
  }
}

function bindControls() {
  bindPointer();
  bindKeys();
  initCustomSelects(document);
  $('btn-collapse').onclick = () => {
    closeSettings();
    document.body.classList.add('chrome-hidden');
  };
  $('btn-open').onclick = () => document.body.classList.remove('chrome-hidden');
  els.settingsButton.onclick = () => openSettings();
  els.settingsClose.onclick = () => closeSettings();
  els.settingsBack.onclick = () => closeSettings();
  for (const tab of els.settingsTabs) {
    tab.onclick = () => showSettingsPage(tab.dataset.page);
    tab.onkeydown = (event) => {
      const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const index = els.settingsTabs.indexOf(tab);
      const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
      const next = els.settingsTabs[(index + step + els.settingsTabs.length) % els.settingsTabs.length];
      showSettingsPage(next.dataset.page);
      next.focus();
    };
  }
  for (const card of els.voiceCards) {
    card.onclick = () => {
      if (card.dataset.voice === settings.voice) return;
      els.voice.value = card.dataset.voice;
      els.voice.dispatchEvent(new Event('change'));
    };
  }
  let modePopTimer = 0;
  function showModePop() {
    clearTimeout(modePopTimer);
    if (exportPhase) return;
    const rect = els.seek.getBoundingClientRect();
    els.modePop.style.left = `${rect.left + rect.width / 2}px`;
    els.modePop.hidden = false;
  }
  function hideModePop() {
    clearTimeout(modePopTimer);
    modePopTimer = setTimeout(() => { els.modePop.hidden = true; }, 240);
  }
  els.seek.addEventListener('pointerenter', showModePop);
  els.seek.addEventListener('pointerleave', hideModePop);
  els.modePop.addEventListener('pointerenter', () => clearTimeout(modePopTimer));
  els.modePop.addEventListener('pointerleave', hideModePop);
  for (const button of els.modePop.querySelectorAll('button')) {
    button.onclick = () => {
      setMode(button.dataset.mode);
      els.modePop.hidden = true;
    };
  }
  els.topImport.onclick = () => $('file-midi').click();
  els.topRec.onclick = () => toggleRecord();
  els.welcomeDemo.onclick = () => loadDemo();
  els.welcomeMidi.onclick = () => $('file-midi').click();
  els.voice.onchange = async () => {
    const next = els.voice.value;
    const previous = engine.getVoice();
    if (next === previous) return;
    els.voice.disabled = true;
    els.voiceCards.forEach((card) => { card.disabled = true; });
    toast('正在加载音色…');
    try {
      await engine.setVoice(next);
      settings.voice = next;
      updateVoiceMeta();
      renderVoiceCards();
      saveSettings();
      toast(`已切换至 ${engine.voices[next].name}`);
    } catch (error) {
      console.warn(error);
      els.voice.value = previous;
      renderVoiceCards();
      toast('音色加载失败');
      try { await engine.setVoice(previous); } catch { /* ignore */ }
    } finally {
      els.voice.disabled = false;
      els.voiceCards.forEach((card) => { card.disabled = false; });
    }
  };
  $('btn-midi-refresh').onclick = () => refreshMidi();
  els.midi.onchange = () => {
    selectedId = els.midi.value;
  };
  els.live.onchange = () => {
    liveTouched = true;
    settings.liveSound = els.live.checked;
    engine.setLiveSound(settings.liveSound);
    saveSettings();
  };
  $('btn-midi').onclick = () => $('file-midi').click();
  $('file-midi').onchange = (event) => {
    importMidi(event.target.files?.[0]);
    event.target.value = '';
  };
  els.songClear.onclick = () => clearSong();
  $('btn-demo').onclick = () => loadDemo();
  els.play.onclick = () => togglePlay();
  els.stop.onclick = async () => {
    if (exportPhase) return;
    if (videoMode) await stopCapture();
    engine.stop();
    sync();
  };
  els.seek.addEventListener('pointerdown', () => {
    if (exportPhase) return;
    seeking = true;
  });
  els.seek.addEventListener('input', () => {
    if (exportPhase) return;
    engine.seek(Number(els.seek.value));
  });
  window.addEventListener('pointerup', () => {
    seeking = false;
  });
  els.loop.onchange = () => {
    if (exportPhase) {
      els.loop.checked = false;
      return;
    }
    settings.loop = els.loop.checked;
    engine.setLoop(settings.loop);
    saveSettings();
  };
  els.speed.oninput = () => {
    if (exportPhase) {
      els.speed.value = String(settings.speed);
      return;
    }
    settings.speed = Number(els.speed.value);
    engine.setSpeed(settings.speed / 100);
    els.speedLabel.textContent = `${(settings.speed / 100).toFixed(2)}×`;
    saveSettings();
  };
  els.volume.oninput = () => {
    settings.volume = Number(els.volume.value);
    engine.setVolume(settings.volume / 100);
    els.volumeLabel.textContent = `${settings.volume}%`;
    saveSettings();
  };
  els.guide.onchange = () => {
    settings.guide = els.guide.checked;
    engine.setGuide(settings.guide);
    saveSettings();
  };
  els.drums.onchange = () => {
    settings.drums = els.drums.checked;
    saveSettings();
    if (!lastBuffer) return;
    try {
      loadSong(parseMidi(lastBuffer, { includeDrums: settings.drums }), lastName);
    } catch (error) {
      toast(error.message || '重新解析 MIDI 失败');
    }
  };
  for (const button of els.modes) button.onclick = () => setMode(button.dataset.mode);
  els.rec.onclick = () => toggleRecord();
  els.exportMidi.onclick = () => {
    if (!lastTake?.length) return toast('暂无可导出的录音');
    const bytes = encodeMidi(lastTake, { bpm: 120, title: 'Rivulet Piano 录音' });
    downloadBlob(new Blob([bytes], { type: 'audio/midi' }), 'Rivulet-Piano-recording.mid');
  };
  $('btn-oct-down').onclick = () => typing.setOctave(settings.octave - 1);
  $('btn-oct-up').onclick = () => typing.setOctave(settings.octave + 1);
  $('btn-bg').onclick = () => $('file-bg').click();
  $('file-bg').onchange = (event) => {
    importBackground(event.target.files?.[0]);
    event.target.value = '';
  };
  $('btn-bg-clear').onclick = () => {
    renderer.clearBackground();
    clearBackgroundHost();
    releaseBackgroundUrl();
    backgroundLoaded = false;
    deleteStoredFile('background');
  };
  els.dark.oninput = () => {
    settings.darkness = Number(els.dark.value);
    renderer.setDarkness(settings.darkness / 100);
    els.darkLabel.textContent = `${settings.darkness}%`;
    saveSettings();
  };
  els.blur.oninput = () => {
    settings.blur = Number(els.blur.value);
    renderer.setBlur(settings.blur);
    els.blurLabel.textContent = String(settings.blur);
    saveSettings();
  };
  els.particle.onchange = () => {
    settings.particle = Number(els.particle.value);
    renderer.setParticleLevel(settings.particle);
    saveSettings();
  };
  els.colorAdd.onclick = () => {
    let from = Number(els.colorFrom.value);
    let to = Number(els.colorTo.value);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return;
    if (from > to) [from, to] = [to, from];
    const color = els.colorValue.value || '#5B8DEF';
    const ranges = Array.isArray(settings.noteColors) ? settings.noteColors.slice() : [];
    ranges.push({ from, to, color });
    settings.noteColors = ranges;
    setNoteColorRanges(ranges);
    saveSettings();
    renderColorList();
    toast(`已设置 ${noteLabel(from)}–${noteLabel(to)} 配色`);
  };
  els.effects.oninput = () => {
    settings.effects = Number(els.effects.value);
    els.effectsLabel.textContent = `${settings.effects}%`;
    renderer.setEffectScale(settings.effects / 100);
    saveSettings();
  };
  els.chkFlow.onchange = () => {
    settings.flowLines = els.chkFlow.checked;
    renderer.setShowFlow(settings.flowLines);
    saveSettings();
  };
  els.glowLine.onchange = () => {
    settings.glowLine = els.glowLine.checked;
    renderer.setGlowLine(settings.glowLine, settings.glowLineColor);
    saveSettings();
  };
  els.glowLineColor.oninput = () => {
    settings.glowLineColor = els.glowLineColor.value;
    renderer.setGlowLine(settings.glowLine, settings.glowLineColor);
    saveSettings();
  };
  els.exportParticleScale.oninput = () => {
    settings.exportParticleScale = Number(els.exportParticleScale.value);
    els.exportParticleScaleLabel.textContent = `${settings.exportParticleScale}%`;
    saveSettings();
  };
  els.chkExportFlow.onchange = () => {
    settings.exportFlow = els.chkExportFlow.checked;
    saveSettings();
  };
  els.chkExportGlowLine.onchange = () => {
    settings.exportGlowLine = els.chkExportGlowLine.checked;
    saveSettings();
  };
  els.chkExportProgress.onchange = () => {
    settings.exportProgressBar = els.chkExportProgress.checked;
    saveSettings();
  };
  els.exportGlowLineColor.oninput = () => {
    settings.exportGlowLineColor = els.exportGlowLineColor.value;
    els.exportGlowLineColorLabel.textContent = settings.exportGlowLineColor.toUpperCase();
    saveSettings();
  };
  els.flow.oninput = () => {
    settings.flow = Number(els.flow.value);
    renderer.setLookAhead(flowLookAhead(settings.flow));
    els.flowLabel.textContent = flowText(settings.flow);
    saveSettings();
  };
  els.labels.onchange = () => {
    settings.labels = els.labels.checked;
    renderer.setShowLabels(settings.labels);
    saveSettings();
  };
  els.grid.onchange = () => {
    settings.grid = els.grid.checked;
    renderer.setShowGrid(settings.grid);
    saveSettings();
  };
  els.exportFps.onchange = () => {
    settings.exportFps = Number(els.exportFps.value) === 30 ? 30 : 60;
    saveSettings();
  };
  els.exportResolution.onchange = () => {
    settings.exportResolution = normalizeExportResolution(els.exportResolution.value);
    saveSettings();
    updateExportSummary();
  };
  els.exportQuality.onchange = () => {
    settings.exportQuality = els.exportQuality.value === 'standard' ? 'standard' : 'high';
    saveSettings();
    updateExportSummary();
  };
  els.exportAudio.onchange = () => {
    settings.exportAudio = els.exportAudio.checked;
    saveSettings();
  };
  els.exportParticle.onchange = () => {
    settings.exportParticle = els.exportParticle.value;
    saveSettings();
  };
  els.exportGlow.oninput = () => {
    settings.exportGlow = Number(els.exportGlow.value);
    els.exportGlowLabel.textContent = `${settings.exportGlow}%`;
    saveSettings();
  };
  els.chkExportScore.onchange = () => {
    settings.exportScore = els.chkExportScore.checked;
    saveSettings();
  };
  els.exportScoreHeight.oninput = () => {
    settings.exportScoreHeight = Number(els.exportScoreHeight.value);
    els.exportScoreHeightLabel.textContent = `${settings.exportScoreHeight}%`;
    saveSettings();
  };
  els.exportScoreBlur.oninput = () => {
    settings.exportScoreBlur = Number(els.exportScoreBlur.value);
    els.exportScoreBlurLabel.textContent = String(settings.exportScoreBlur);
    saveSettings();
  };
  els.exportScoreOpacity.oninput = () => {
    settings.exportScoreOpacity = Number(els.exportScoreOpacity.value);
    els.exportScoreOpacityLabel.textContent = `${settings.exportScoreOpacity}%`;
    saveSettings();
  };
  els.chkScore.onchange = () => {
    settings.score = els.chkScore.checked;
    saveSettings();
    refreshScorePanel();
    if (settings.score) {
      if (settings.scoreMode === 'auto') {
        if (engine.getSong()) generateAutoScore();
      } else if (!(score && score.isLoaded())) {
        requestScoreFile();
      }
    }
    sync();
  };
  els.scoreMode.onchange = () => {
    settings.scoreMode = els.scoreMode.value;
    if (score) score.clear();
    deleteStoredFile('score');
    autoScoreBusy = false;
    els.scoreEmpty.hidden = false;
    saveSettings();
    refreshScorePanel();
    if (settings.score) {
      if (settings.scoreMode === 'auto') {
        if (engine.getSong()) generateAutoScore();
      } else if (!(score && score.isLoaded())) {
        requestScoreFile();
      }
    }
    sync();
  };
  els.scoreUpload.onclick = () => requestScoreFile();
  $('file-score').onchange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    els.scoreStatus.textContent = '正在读取谱面…';
    const ok = await (await ensureScore()).fromFile(file);
    els.scoreEmpty.hidden = ok;
    if (ok) {
      if (settings.scoreMode !== 'manual') {
        settings.scoreMode = 'manual';
        els.scoreMode.value = 'manual';
      }
      if (!settings.score) {
        settings.score = true;
        els.chkScore.checked = true;
      }
      saveSettings();
      putStoredFile('score', file);
    }
    refreshScorePanel();
    els.scoreStatus.textContent = ok ? `已载入 ${file.name}` : '谱面读取失败，请使用 MusicXML / MXL';
    sync();
  };
  els.scoreClear.onclick = () => {
    if (score) score.clear();
    deleteStoredFile('score');
    autoScoreBusy = false;
    els.scoreEmpty.hidden = false;
    refreshScorePanel();
    els.scoreStatus.textContent = settings.scoreMode === 'auto' ? '已移除谱表' : '已移除谱面';
  };
  els.video.onclick = () => toggleVideo();
  els.exportVideo.onclick = () => openExportDialog();
  $('btn-export-save').onclick = () => {
    if (pendingVideo) downloadBlob(pendingVideo.blob, pendingVideo.filename);
  };
  els.btnExportClose.onclick = () => closeExportDialog();
  els.btnExportStart.onclick = () => {
    if (!engine.getSong()?.notes.length) return toast('请先导入曲目或载入演示曲');
    exportSongVideo();
  };
  els.btnExportAbort.onclick = () => {
    if (!exportAbort) return;
    els.btnExportAbort.disabled = true;
    els.btnExportAbort.textContent = '正在取消…';
    $('export-note').textContent = '正在取消导出…';
    exportAbort.abort();
  };
  els.exportMask.addEventListener('click', (event) => {
    if (event.target === els.exportMask && exportPhase === 'setup') closeExportDialog();
  });
  $('btn-export-done').onclick = () => {
    pendingVideo = null;
    exportPhase = null;
    els.exportMask.hidden = true;
    showExportSetup();
    sessionStorage.setItem('rivulet-piano-export-dismissed', String(Date.now()));
    setTimeout(() => { deleteExportFile(); }, 180000);
    sync();
  };
  $('btn-full').onclick = () => toggleFull();

  window.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (exportPhase) return;
    $('dropmask').hidden = false;
  });
  window.addEventListener('dragleave', (event) => {
    if (!event.relatedTarget) $('dropmask').hidden = true;
  });
  window.addEventListener('drop', (event) => {
    event.preventDefault();
    $('dropmask').hidden = true;
    if (exportPhase) return;
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    if (/\.(mid|midi)$/i.test(file.name)) importMidi(file);
    else if (classifyBackground(file)) importBackground(file);
    else toast('仅支持 MIDI、图片或视频');
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) renderer.resumeBackground?.();
    if (document.hidden && videoMode === 'manual') toast('页面进入后台可能导致录制卡顿');
  });
  window.addEventListener('beforeunload', (event) => {
    if ((!exportPhase || exportPhase === 'setup') && !pendingVideo) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

document.fonts?.load('800 64px Oxanium');
document.fonts?.load('700 28px "Noto Sans SC"');
sync();
restoreExport();
restoreStoredFiles();

async function restoreExport() {
  const dismissed = Number(sessionStorage.getItem('rivulet-piano-export-dismissed') || 0);
  if (dismissed && Date.now() - dismissed < 200000) {
    setTimeout(() => { deleteExportFile(); }, 180000);
    return;
  }
  const saved = await readFinishedExport();
  if (!saved || exportPhase || pendingVideo) return;
  pendingVideo = { blob: saved.file, filename: saved.filename, size: saved.size };
  exportPhase = 'done';
  els.exportMask.hidden = false;
  showExportRunning();
  $('export-title').textContent = '上次的视频还在';
  $('export-note').textContent = `上次导出的视频还在这个浏览器里（${formatBytes(saved.size)}）。点「保存视频」存到电脑，存完再点「完成」。`;
  $('export-bar-fill').style.width = '100%';
  $('export-progress').textContent = '100%';
  $('export-actions').hidden = false;
  els.exportRunningActions.hidden = true;
  sync();
}
