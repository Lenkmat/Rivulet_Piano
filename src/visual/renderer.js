import { createLayout, hitTest } from '../piano/layout.js';
import { clamp, lowerBound, rgba, roundRect } from '../util.js';
import { PALETTE, noteColor, smokeColor } from './palette.js';
import { createParticles } from './particles.js';
import { drawKeyboard, renderKeyboardPlate } from './keyboard.js';

const HIT_EARLY = 0.11;
const HIT_LATE = 0.14;
const PERFECT = 0.045;
const GREAT = 0.085;
const JUDGE = {
  perfect: ['PERFECT', PALETTE.text],
  great: ['GREAT', PALETTE.accentSoft],
  good: ['GOOD', PALETTE.muted],
  miss: ['MISS', PALETTE.coral]
};
const SCORE = { perfect: 300, great: 200, good: 100 };

export function createRenderer(canvas) {
  const viewCtx = canvas.getContext('2d', { alpha: false });
  let ctx = viewCtx;
  let exportCanvas = null;
  let exportRenderCanvas = null;
  const particles = createParticles();

  let dpr = 1;
  let width = 1;
  let height = 1;
  let keyH = 180;
  let hitY = 400;
  let recording = false;
  let pixelBudget = 2560 * 1440;
  let stillBg = null;
  let keyPlate = null;
  let keyPlateKey = '';
  let gridPlate = null;
  let gridPlateKey = '';
  let layout = null;
  let lookAhead = 2.6;
  let particleLevel = 2;
  let exportParticleLevel = null;
  let exportGlow = 1;
  let effectScale = 0.8;
  let exportParticleScale = null;
  let showFlow = true;
  let exportFlow = null;
  let glowLine = false;
  let glowLineColor = PALETTE.accentSoft;
  let exportGlowLine = null;
  let exportGlowLineColor = null;
  let darkness = 0.45;
  let blur = 0;
  let showLabels = true;
  let showGrid = true;
  let mode = 'free';
  let sustain = false;
  let hover = null;
  let bg = null;
  let bgCache = null;
  let bgKey = '';
  let bgExport = null;
  let vignette = null;
  let noiseCanvas = null;
  let songRef = null;
  let energy = 0;
  let lineEnergy = 0;
  let combo = 0;
  let maxCombo = 0;
  let comboScale = 1;
  let score = 0;
  let counts = { perfect: 0, great: 0, good: 0, miss: 0 };
  let judge = null;
  let result = null;
  let fxCursor = 0;
  let missCursor = 0;
  const glow = new Map();
  let glowClock = 0;
  const liveHolds = new Map();
  const chartHolds = new Map();
  const releases = [];
  let liveNotes = [];
  let getPlaying = () => false;
  let getSongTime = () => 0;
  let getNow = () => performance.now() / 1000;
  let onFrameCb = null;
  let afterPaint = null;
  let last = performance.now();
  let raf = 0;
  let suspended = false;

  particles.setPalette([PALETTE.accent, PALETTE.accentSoft, PALETTE.warm, PALETTE.coral]);

  function layoutFrame(nextWidth, nextHeight) {
    width = Math.max(1, nextWidth);
    height = Math.max(1, nextHeight);
    const room = Math.max(1, height);
    keyH = clamp(room * 0.19, 86, 190);
    if (room - keyH < 100) keyH = Math.max(72, room - 100);
    hitY = Math.max(48, height - keyH);
    layout = createLayout(width, 0);
    vignette = null;
    stillBg = null;
    bgKey = '';
    keyPlate = null;
    gridPlate = null;
  }

  function resize() {
    if (recording) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    let next = Math.min(window.devicePixelRatio || 1, 2);
    const pixels = cssW * cssH * next * next;
    if (pixels > pixelBudget) next *= Math.sqrt(pixelBudget / pixels);
    dpr = Math.max(0.35, next);
    canvas.width = Math.max(2, Math.round(cssW * dpr));
    canvas.height = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width % 2) canvas.width -= 1;
    if (canvas.height % 2) canvas.height -= 1;
    layoutFrame(cssW, cssH);
  }

  function activeLevel() {
    return exportParticleLevel ?? particleLevel;
  }

  function particleMul() {
    return exportParticleScale ?? effectScale;
  }

  function flowEnabled() {
    return exportFlow ?? showFlow;
  }

  function glowLineEnabled() {
    return exportGlowLine ?? glowLine;
  }

  function effectiveGlowLineColor() {
    return exportGlowLineColor ?? glowLineColor;
  }

  function adaptiveDensity() {
    const alive = particles.count();
    return Math.max(0.28, Math.min(1, 320 / Math.max(1, alive)));
  }

  function refreshGlow(midi, velocity, retrigger) {
    const live = liveHolds.has(midi);
    const chart = chartHolds.get(midi) || 0;
    const prev = glow.get(midi);
    if (live || chart > 0) {
      glow.set(midi, {
        held: true,
        vel: velocity || prev?.vel || liveHolds.get(midi) || 80,
        color: noteColor(midi),
        level: retrigger ? 0 : 1,
        darkUntil: retrigger ? glowClock + 0.06 : 0
      });
      return;
    }
    if (!prev) return;
    prev.held = false;
  }

  function updateGlow(dt) {
    const step = Math.min(0.05, Math.max(0, dt));
    glowClock += step;
    for (const [midi, item] of glow) {
      if (item.held) {
        if (glowClock < item.darkUntil) {
          item.level = 0;
          continue;
        }
        if (item.level < 1) {
          item.level += (1 - item.level) * (1 - Math.exp(-step * 28));
          if (item.level > 0.97) item.level = 1;
        }
        continue;
      }
      item.level *= Math.exp(-step * 18.5);
      if (item.level < 0.025) glow.delete(midi);
    }
  }

  function burstAt(midi, velocity, big) {
    const key = layout?.byMidi[clamp(midi, 21, 108)];
    if (!key) return;
    particles.burst({
      x: key.x + key.w / 2,
      y: hitY,
      hex: smokeColor(midi),
      vel: velocity,
      level: activeLevel(),
      density: particleMul() * adaptiveDensity(),
      spread: key.w,
      big
    });
    energy = Math.min(1, energy + (big ? 0.4 : 0.14) + velocity / 620);
  }

  function accuracy() {
    const total = counts.perfect + counts.great + counts.good + counts.miss;
    if (!total) return 100;
    return (counts.perfect * 100 + counts.great * 80 + counts.good * 50) / total;
  }

  function popJudge(kind) {
    const [text, color] = JUDGE[kind];
    judge = { text, color, life: 0.68, max: 0.68 };
  }

  function registerJudge(note, kind) {
    note.judged = kind;
    if (kind === 'miss') {
      combo = 0;
      counts.miss++;
      const key = layout?.byMidi[clamp(note.midi, 21, 108)];
      if (key) particles.miss({ x: key.x + key.w / 2, y: hitY });
    } else {
      combo++;
      maxCombo = Math.max(maxCombo, combo);
      counts[kind]++;
      score += Math.round(SCORE[kind] * (1 + Math.min(combo, 80) / 80));
      comboScale = 1.35;
      burstAt(note.midi, note.velocity, kind === 'perfect' || note.velocity > 104);
    }
    popJudge(kind);
  }

  function chartDown(note, visual) {
    const again = (chartHolds.get(note.midi) || 0) > 0 || (glow.get(note.midi)?.level || 0) > 0.08;
    chartHolds.set(note.midi, (chartHolds.get(note.midi) || 0) + 1);
    releases.push({ time: note.end, midi: note.midi });
    refreshGlow(note.midi, note.velocity, again);
    if (visual) burstAt(note.midi, note.velocity, note.velocity > 102);
  }

  function processReleases(songTime) {
    for (let i = releases.length - 1; i >= 0; i--) {
      if (releases[i].time > songTime) continue;
      const midi = releases[i].midi;
      releases.splice(i, 1);
      const count = (chartHolds.get(midi) || 1) - 1;
      if (count <= 0) chartHolds.delete(midi);
      else chartHolds.set(midi, count);
      refreshGlow(midi, 0);
    }
  }

  function fallSpan() {
    return Math.max(120, hitY);
  }

  function yAt(time, songTime) {
    return hitY - ((time - songTime) / lookAhead) * fallSpan();
  }

  function noteBox(midi) {
    const key = layout?.byMidi[clamp(midi, 21, 108)];
    if (!key) return null;
    const w = Math.max(4, key.black ? key.w * 0.84 : key.w * 0.68);
    return { x: key.x + (key.w - w) / 2, w, key };
  }

  function mediaSize(source) {
    if (!source) return { width: 0, height: 0 };
    const width = source.videoWidth || source.naturalWidth || source.displayWidth || source.width || 0;
    const height = source.videoHeight || source.naturalHeight || source.displayHeight || source.height || 0;
    return { width, height };
  }

  function drawCover(target, image, w, h) {
    const size = mediaSize(image);
    if (!size.width || !size.height) return;
    const ratio = size.width / size.height;
    const canvasRatio = w / h;
    let dw;
    let dh;
    let dx;
    let dy;
    if (ratio > canvasRatio) {
      dh = h;
      dw = h * ratio;
      dx = (w - dw) / 2;
      dy = 0;
    } else {
      dw = w;
      dh = w / ratio;
      dx = 0;
      dy = (h - dh) / 2;
    }
    target.drawImage(image, dx, dy, dw, dh);
  }

  function backgroundSource() {
    if (!bg) return null;
    let source = null;
    if (bgExport?.kind === 'gif' && bgExport.frame) source = bgExport.frame;
    else if (bgExport?.kind === 'video' && bgExport.video?.readyState >= 2) source = bgExport.video;
    else if (bg.kind === 'video') source = bg.source?.readyState >= 2 ? bg.source : null;
    else source = bg.source;
    if (!source) return null;
    const size = mediaSize(source);
    if (!size.width || !size.height) return null;

    const offW = Math.max(1, Math.round(width));
    const offH = Math.max(1, Math.round(height));
    const key = `${offW}x${offH}:${blur}`;
    if (bg.kind === 'image') {
      if (bgCache && bgKey === key) return bgCache;
      const off = document.createElement('canvas');
      off.width = offW;
      off.height = offH;
      const g = off.getContext('2d');
      if (blur > 0) g.filter = `blur(${blur}px)`;
      drawCover(g, bg.source, off.width, off.height);
      bgCache = off;
      bgKey = key;
      return off;
    }

    if (!bgCache || bgCache.width !== offW || bgCache.height !== offH) {
      bgCache = document.createElement('canvas');
      bgCache.width = offW;
      bgCache.height = offH;
    }
    bgKey = key;
    const g = bgCache.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, offW, offH);
    g.filter = blur > 0 ? `blur(${blur}px)` : 'none';
    drawCover(g, source, offW, offH);
    g.filter = 'none';
    return bgCache;
  }

  function noiseOverlay(target) {
    if (!noiseCanvas) {
      noiseCanvas = document.createElement('canvas');
      noiseCanvas.width = noiseCanvas.height = 96;
      const g = noiseCanvas.getContext('2d');
      const image = g.createImageData(96, 96);
      for (let i = 0; i < image.data.length; i += 4) {
        const v = Math.random() * 255;
        image.data[i] = v;
        image.data[i + 1] = v;
        image.data[i + 2] = v;
        image.data[i + 3] = Math.random() * 22;
      }
      g.putImageData(image, 0, 0);
    }
    const pattern = target.createPattern(noiseCanvas, 'repeat');
    if (!pattern) return;
    target.save();
    target.globalAlpha = 0.55;
    target.fillStyle = pattern;
    target.fillRect(0, 0, width, height);
    target.restore();
  }

  function backdrop() {
    const plate = document.createElement('canvas');
    plate.width = Math.max(1, Math.round(width * dpr));
    plate.height = Math.max(1, Math.round(height * dpr));
    const g = plate.getContext('2d');
    g.fillStyle = PALETTE.bg;
    g.fillRect(0, 0, plate.width, plate.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    noiseOverlay(g);
    plate.w = width;
    plate.h = height;
    return plate;
  }

  function drawVignette(target) {
    if (!vignette) {
      vignette = document.createElement('canvas');
      vignette.width = Math.max(1, Math.round(width));
      vignette.height = Math.max(1, Math.round(height));
      const g = vignette.getContext('2d');
      const grad = g.createRadialGradient(width / 2, height * 0.42, height * 0.18, width / 2, height * 0.45, height * 0.8);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.52)');
      g.fillStyle = grad;
      g.fillRect(0, 0, width, height);
    }
    target.drawImage(vignette, 0, 0, width, height);
  }

  function stillBackground() {
    if (stillBg && stillBg.w === width && stillBg.h === height && stillBg.dpr === dpr) return stillBg;
    const plate = document.createElement('canvas');
    plate.width = Math.max(1, Math.round(width * dpr));
    plate.height = Math.max(1, Math.round(height * dpr));
    const g = plate.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.drawImage(backdrop(), 0, 0, width, height);
    drawVignette(g);
    plate.w = width;
    plate.h = height;
    plate.dpr = dpr;
    stillBg = plate;
    return plate;
  }

  function drawBackground() {
    if (bg) {
      const source = backgroundSource();
      if (source) {
        ctx.drawImage(source, 0, 0, width, height);
        ctx.fillStyle = `rgba(0,0,0,${darkness})`;
        ctx.fillRect(0, 0, width, height);
        drawVignette(ctx);
        return;
      }
    }
    ctx.drawImage(stillBackground(), 0, 0, width, height);
  }

  function drawGrid(songTime) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, hitY);
    ctx.clip();
    if (showGrid && layout) {
      const key = `${width}x${hitY}@${dpr}`;
      if (!gridPlate || gridPlateKey !== key) {
        gridPlate = document.createElement('canvas');
        gridPlate.width = Math.max(1, Math.round(width * dpr));
        gridPlate.height = Math.max(1, Math.round(hitY * dpr));
        const g = gridPlate.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.strokeStyle = PALETTE.grid;
        g.lineWidth = 1;
        g.beginPath();
        for (const item of layout.whites) {
          g.moveTo(item.x, 0);
          g.lineTo(item.x, hitY);
        }
        g.stroke();
        gridPlateKey = key;
      }
      ctx.drawImage(gridPlate, 0, 0, width, hitY);
    }
    if (showGrid && songRef && mode !== 'free' && songRef.grid) {
      for (const beat of songRef.grid) {
        const y = yAt(beat.t, songTime);
        if (y < -8 || y > hitY) continue;
        ctx.strokeStyle = beat.down ? 'rgba(255,255,255,0.085)' : PALETTE.gridBeat;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    } else if (showGrid) {
      const spacing = 72;
      const travel = fallSpan();
      const shift = ((performance.now() / 1000 * (travel / lookAhead) * 0.22) % spacing + spacing) % spacing;
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      for (let y = hitY - shift; y > 0; y -= spacing) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawBar(x, y, w, h, midi, velocity, alpha = 1, hot = false) {
    if (h < 2 || w < 2) return;
    const color = noteColor(midi);
    const v = clamp(velocity / 127, 0, 1);
    const radius = Math.min(5, w * 0.32, h * 0.24);
    const glow = exportGlow;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = color;

    ctx.globalAlpha = alpha * (0.11 + v * 0.05) * glow;
    if (roundRect(ctx, x - 3, y - 2.5, w + 6, h + 5, radius + 2.5)) ctx.fill();
    ctx.globalAlpha = alpha * (0.18 + v * 0.06) * glow;
    if (roundRect(ctx, x - 1.5, y - 1.2, w + 3, h + 2.4, radius + 1.2)) ctx.fill();
    ctx.globalAlpha = Math.min(1, alpha * (0.88 + v * 0.1) * (0.75 + glow * 0.25));
    if (roundRect(ctx, x, y, w, h, radius)) ctx.fill();

    if (hot) {
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = Math.min(1, alpha * 0.28);
      if (roundRect(ctx, x - 1.5, y - 1.2, w + 3, h + 2.4, radius + 1.2)) ctx.fill();
      ctx.globalAlpha = Math.min(1, alpha * (0.86 + v * 0.14));
      if (roundRect(ctx, x + 0.6, y + 0.6, Math.max(1, w - 1.2), Math.max(1, h - 1.2), radius)) ctx.fill();
    }
    ctx.restore();
  }

  const FLOW_MIN = 1.6;
  const FLOW_FADE_IN = 0.32;
  const FLOW_FADE_OUT = 0.42;
  const FLOW_CYCLE = 3.0;

  function smooth01(value) {
    const x = clamp(value, 0, 1);
    return x * x * (3 - 2 * x);
  }

  function flowSelected(midi, start) {
    const raw = Math.sin((midi + 1) * 12.9898 + start * 78.233) * 43758.5453;
    return raw - Math.floor(raw) < 0.5;
  }

  function fillFlowRibbon(pairs, fillStyle) {
    ctx.beginPath();
    for (let i = 0; i < pairs.length; i++) {
      const left = pairs[i].l;
      if (i === 0) ctx.moveTo(left.x, left.y);
      else ctx.lineTo(left.x, left.y);
    }
    for (let i = pairs.length - 1; i >= 0; i--) {
      const right = pairs[i].r;
      ctx.lineTo(right.x, right.y);
    }
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  function drawFlowCurve(cx, color, startTime, time, keyWidth, opacity = 1, variant = 0) {
    if (!flowEnabled() || hitY < 80 || opacity <= 0.01) return;
    const v1raw = Math.sin((variant + 1) * 12.9898) * 43758.5453;
    const v1 = v1raw - Math.floor(v1raw);
    const v2raw = Math.sin((variant + 1) * 78.233) * 12543.6789;
    const v2 = v2raw - Math.floor(v2raw);
    const side = ((variant | 0) % 2 === 0) ? 1 : -1;
    const rise = Math.min(260, Math.max(118, hitY * 0.44)) * (0.82 + v2 * 0.32);
    const offset = side * (keyWidth * (0.46 + v1 * 0.18) + 5 + v1 * 4);
    const swayAmp = 5 + v2 * 4;
    const freq = 3.8 + v1 * 1.3;
    const phase = time * (0.78 + v1 * 0.26) + v2 * Math.PI * 2 + cx * 0.021;
    const progress = (((time - startTime) % FLOW_CYCLE) + FLOW_CYCLE) % FLOW_CYCLE / FLOW_CYCLE;
    const head = Math.min(1, progress * 1.04);
    const tail = Math.max(0, head - 0.6);
    if (head - tail < 0.04) return;
    const life = Math.min(1, progress / 0.1) * Math.min(1, (1 - progress) / 0.2);
    const alpha = opacity * smooth01(life) * 0.62;
    if (alpha <= 0.01) return;
    const lift = progress * rise * 0.24;

    const pointAt = (t) => {
      const u = Math.min(1, t * 2.4);
      const drift = 1 - Math.pow(1 - u, 3);
      const sway = Math.sin(t * freq + phase + cx * 0.02) * swayAmp * t;
      return { x: cx + offset * drift + sway, y: hitY - 3 - lift - t * rise };
    };

    const samples = 14;
    const outer = [];
    const inner = [];
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const t = tail + (head - tail) * u;
      const point = pointAt(t);
      const prev = pointAt(Math.max(0, t - 0.01));
      const next = pointAt(Math.min(1, t + 0.01));
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      const nx = -ty;
      const ny = tx;
      const profile = Math.pow(Math.sin(Math.PI * u), 0.8);
      const halfOuter = 0.3 + 4.4 * profile;
      const halfInner = 0.2 + 2.2 * profile;
      outer.push({
        l: { x: point.x + nx * halfOuter, y: point.y + ny * halfOuter },
        r: { x: point.x - nx * halfOuter, y: point.y - ny * halfOuter }
      });
      inner.push({
        l: { x: point.x + nx * halfInner, y: point.y + ny * halfInner },
        r: { x: point.x - nx * halfInner, y: point.y - ny * halfInner }
      });
    }

    const headPoint = pointAt(head);
    const tailPoint = pointAt(tail);
    const outerGrad = ctx.createLinearGradient(0, headPoint.y, 0, tailPoint.y);
    outerGrad.addColorStop(0, rgba(color, 0.62 * alpha));
    outerGrad.addColorStop(0.55, rgba(color, 0.28 * alpha));
    outerGrad.addColorStop(1, rgba(color, 0));
    const innerGrad = ctx.createLinearGradient(0, headPoint.y, 0, tailPoint.y);
    innerGrad.addColorStop(0, `rgba(255,255,255,${0.95 * alpha})`);
    innerGrad.addColorStop(0.3, rgba(color, 0.88 * alpha));
    innerGrad.addColorStop(0.78, rgba(color, 0.34 * alpha));
    innerGrad.addColorStop(1, rgba(color, 0));

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    fillFlowRibbon(outer, outerGrad);
    fillFlowRibbon(inner, innerGrad);
    ctx.restore();
  }

  function drawFalling(songTime) {
    const notes = songRef.notes;
    let index = lowerBound(notes, songTime - 30);
    for (; index < notes.length; index++) {
      const note = notes[index];
      if (note.start > songTime + lookAhead) break;
      if (note.judged === 'perfect' || note.judged === 'great' || note.judged === 'good') continue;
      if (note.end < songTime - 0.46) continue;
      const box = noteBox(note.midi);
      if (!box) continue;
      let top = yAt(note.end, songTime);
      let bottom = yAt(note.start, songTime);
      let alpha = 1;
      if (songTime >= note.start && note.judged !== 'miss') bottom = hitY;
      if (note.judged === 'miss') {
        alpha = 1 - (songTime - note.start - HIT_LATE) / 0.4;
        if (alpha <= 0) continue;
        bottom = Math.min(bottom, hitY + 10);
      }
      const hot = songTime >= note.start && songTime <= note.end;
      if (bottom > 0 && top < hitY) {
        drawBar(box.x, top, box.w, bottom - top, note.midi, note.velocity, alpha, hot);
      }
      if (note.judged !== 'miss' && note.end - note.start >= FLOW_MIN && flowSelected(note.midi, note.start) && songTime >= note.start && songTime <= note.end + FLOW_FADE_OUT) {
        const fadeIn = (songTime - note.start) / FLOW_FADE_IN;
        const fadeOut = 1 - Math.max(0, songTime - note.end) / FLOW_FADE_OUT;
        const flowAlpha = smooth01(Math.min(fadeIn, fadeOut));
        if (flowAlpha > 0.01) {
          drawFlowCurve(box.x + box.w / 2, noteColor(note.midi), note.start, songTime, box.w, flowAlpha, note.midi);
        }
      }
    }
  }

  function drawRising(now) {
    const travel = fallSpan();
    const px = travel / lookAhead;
    for (const note of liveNotes) {
      const end = note.end ?? now;
      const age = now - end;
      if (note.end != null && age > lookAhead) continue;
      const box = noteBox(note.midi);
      if (!box) continue;
      const dur = Math.max(0.03, end - note.start);
      const bottom = note.end == null ? hitY : hitY - age * px;
      const top = bottom - dur * px;
      if (bottom < 0) continue;
      drawBar(box.x, top, box.w, bottom - top, note.midi, note.vel, 1, note.end == null || now <= note.end);
    }
  }

  function keyboardPlate(opts) {
    const key = `${opts.width}x${opts.height}@${opts.keyTop}x${opts.keyH}:${opts.dpr}:${opts.showLabels ? 1 : 0}`;
    if (!keyPlate || keyPlateKey !== key) {
      keyPlate = renderKeyboardPlate(opts);
      keyPlateKey = key;
    }
    return keyPlate;
  }

  function drawHitLine() {
    const a = (0.3 + energy * 0.45) * Math.min(1, exportGlow);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (glowLineEnabled()) {
      const color = effectiveGlowLineColor();
      const boost = 0.86 + lineEnergy * 0.14;
      const reach = 88 + lineEnergy * 26;
      const up = ctx.createLinearGradient(0, hitY - reach, 0, hitY);
      up.addColorStop(0, rgba(color, 0));
      up.addColorStop(0.35, rgba(color, 0.045 * boost));
      up.addColorStop(0.66, rgba(color, 0.13 * boost));
      up.addColorStop(0.88, rgba(color, 0.3 * boost));
      up.addColorStop(1, rgba(color, 0.5 * boost));
      ctx.fillStyle = up;
      ctx.fillRect(0, hitY - reach, width, reach);
      const rim = ctx.createLinearGradient(0, hitY - 16, 0, hitY);
      rim.addColorStop(0, rgba(color, 0));
      rim.addColorStop(1, rgba(color, 0.42 * boost));
      ctx.fillStyle = rim;
      ctx.fillRect(0, hitY - 16, width, 16);
      const spill = ctx.createLinearGradient(0, hitY, 0, hitY + 10);
      spill.addColorStop(0, rgba(color, 0.24 * boost));
      spill.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = spill;
      ctx.fillRect(0, hitY, width, 10);
      ctx.fillStyle = rgba(color, 0.9 * boost);
      ctx.fillRect(0, hitY - 1.5, width, 2.5);
      ctx.fillStyle = `rgba(255,255,255,${Math.min(1, 0.8 * boost)})`;
      ctx.fillRect(0, hitY, width, 1);
    } else {
      ctx.fillStyle = rgba(PALETTE.accent, 0.22 * a);
      ctx.fillRect(0, hitY - 2.5, width, 6);
      ctx.fillStyle = rgba(PALETTE.accentSoft, 0.28 * a);
      ctx.fillRect(0, hitY - 1, width, 2);
      ctx.fillStyle = `rgba(255,255,255,${Math.min(1, a)})`;
      ctx.fillRect(0, hitY, width, 1);
    }
    ctx.restore();
    if (sustain) {
      ctx.fillStyle = rgba(PALETTE.accent, 0.1);
      ctx.fillRect(0, hitY - 10, width, 10);
    }
  }

  function drawHud(playing) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (mode === 'rhythm' && songRef) {
      ctx.font = '600 13px Oxanium, "Segoe UI", sans-serif';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(`${accuracy().toFixed(2)}%`, width / 2, 86);
      if (!playing && !result) {
        ctx.font = '14px "Noto Sans SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillText('音游模式：跟着下落的音符弹奏', width / 2, hitY * 0.2);
      }
    }

    if (mode === 'rhythm' && combo >= 2 && !result) {
      ctx.save();
      ctx.translate(width / 2, hitY * 0.58);
      ctx.scale(comboScale, comboScale);
      ctx.textAlign = 'center';
      ctx.font = '700 64px Oxanium, sans-serif';
      ctx.fillStyle = combo >= 20 ? PALETTE.accentSoft : PALETTE.text;
      ctx.fillText(String(combo), 0, 0);
      ctx.font = '600 13px Oxanium, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillText('COMBO', 0, 34);
      ctx.restore();
    }

    if (judge && judge.life > 0) {
      const progress = 1 - judge.life / judge.max;
      const alpha = progress < 0.12 ? progress / 0.12 : Math.max(0, 1 - (progress - 0.12) / 0.88);
      const scale = 1.2 - 0.2 * Math.min(1, progress * 4);
      ctx.save();
      ctx.translate(width / 2, hitY * 0.45);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = '700 36px Oxanium, sans-serif';
      ctx.fillStyle = judge.color;
      ctx.fillText(judge.text, 0, 0);
      ctx.restore();
    }

    if (result) drawResult();
  }

  function drawResult() {
    const fade = Math.min(1, result.age * 1.8);
    const ease = 1 - Math.pow(1 - fade, 3);
    const cx = width / 2;
    const cy = hitY * 0.32;
    const scale = 0.94 + ease * 0.06;

    ctx.save();
    ctx.globalAlpha = ease;
    const veil = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, hitY) * 0.72);
    veil.addColorStop(0, 'rgba(6,7,10,0.55)');
    veil.addColorStop(0.5, 'rgba(6,7,10,0.26)');
    veil.addColorStop(1, 'rgba(6,7,10,0)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(width, height) * 0.7);
    glow.addColorStop(0, rgba(PALETTE.accent, 0.22));
    glow.addColorStop(0.3, rgba(PALETTE.accentSoft, 0.08));
    glow.addColorStop(1, rgba(PALETTE.accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '500 36px Georgia, "Songti SC", "Noto Serif SC", serif';
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(result.kind === 'rhythm' ? '判定完成' : '演奏完成', 0, -26);

    const line = 170 * Math.min(1, result.age / 0.7);
    const accent = ctx.createLinearGradient(-line, 0, line, 0);
    accent.addColorStop(0, rgba(PALETTE.accent, 0));
    accent.addColorStop(0.5, rgba(PALETTE.accent, 0.95));
    accent.addColorStop(1, rgba(PALETTE.accent, 0));
    ctx.fillStyle = accent;
    ctx.fillRect(-line, 2, line * 2, 1);

    ctx.font = '15px Georgia, "Songti SC", "Noto Serif SC", serif';
    ctx.fillStyle = 'rgba(255,255,255,0.66)';
    ctx.fillText(songRef?.title || '', 0, 32);

    if (result.kind === 'rhythm') {
      ctx.font = '700 40px Oxanium, sans-serif';
      ctx.fillStyle = PALETTE.accentSoft;
      ctx.fillText(`${accuracy().toFixed(2)}%`, 0, 72);
      ctx.font = '13px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      ctx.fillText(`分数 ${score}    最高连击 ${maxCombo}`, 0, 104);
      ctx.fillText(`PERFECT ${counts.perfect}   GREAT ${counts.great}   GOOD ${counts.good}   MISS ${counts.miss}`, 0, 126);
    }
    ctx.restore();
  }

  function stepAndDraw(dt, now, songTime, playing) {
    if (!layout) resize();
    energy *= Math.exp(-dt * 1.6);
    lineEnergy += (energy - lineEnergy) * (1 - Math.exp(-Math.max(0, dt) * 2.4));
    comboScale += (1 - comboScale) * Math.min(1, dt * 8);
    if (judge) {
      judge.life -= dt;
      if (judge.life <= 0) judge = null;
    }
    if (result) result.age += dt;

    updateGlow(dt);
    processReleases(songTime);

    if (playing && songRef && mode === 'auto') {
      const notes = songRef.notes;
      while (fxCursor < notes.length && notes[fxCursor].start <= songTime + 0.012) {
        const note = notes[fxCursor++];
        if (note.judged === 'skip') continue;
        if (songTime - note.start > 0.1) continue;
        chartDown(note, true);
      }
    }
    if (playing && songRef && mode === 'rhythm') {
      const notes = songRef.notes;
      while (missCursor < notes.length && notes[missCursor].start + HIT_LATE < songTime) {
        const note = notes[missCursor++];
        if (note.judged) continue;
        registerJudge(note, 'miss');
      }
    }

    if (liveNotes.length > 80) {
      liveNotes = liveNotes.filter((note) => note.end == null || now - note.end < lookAhead + 0.6);
    }
    if (activeLevel() > 0 && effectScale > 0 && layout) {
      const rate = dt * 5 * adaptiveDensity();
      const seed = (midi, vel) => {
        if (Math.random() > rate) return;
        const key = layout.byMidi[clamp(midi, 21, 108)];
        if (!key) return;
        particles.puff({
          x: key.x + key.w / 2,
          y: hitY,
          hex: smokeColor(midi),
          vel,
          level: activeLevel(),
          density: particleMul() * adaptiveDensity(),
          spread: key.w * 0.9
        });
      };
      for (const [midi, vel] of liveHolds) seed(midi, vel || 80);
      for (const [midi, count] of chartHolds) {
        if (count > 0 && !liveHolds.has(midi)) seed(midi, 76);
      }
    }
    particles.update(dt);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    drawBackground();
    drawGrid(songTime);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, hitY);
    ctx.clip();
    if (songRef && mode !== 'free') drawFalling(songTime);
    else drawRising(now);
    if (flowEnabled()) {
      for (const note of liveNotes) {
        const end = note.end ?? now;
        const duration = end - note.start;
        if (duration < FLOW_MIN) continue;
        if (!flowSelected(note.midi, note.start)) continue;
        const sinceEnd = note.end == null ? 0 : now - note.end;
        if (sinceEnd > FLOW_FADE_OUT) continue;
        const fadeIn = (duration - FLOW_MIN) / FLOW_FADE_IN;
        const fadeOut = 1 - sinceEnd / FLOW_FADE_OUT;
        const flowAlpha = smooth01(Math.min(fadeIn, fadeOut));
        if (flowAlpha <= 0.01) continue;
        const box = noteBox(note.midi);
        if (!box) continue;
        drawFlowCurve(box.x + box.w / 2, noteColor(note.midi), note.start, now, box.w, flowAlpha * 0.95, note.midi);
      }
    }
    particles.draw(ctx, width, height);
    ctx.restore();
    const keyOpts = {
      layout,
      keyTop: hitY,
      keyH,
      width,
      height,
      glow,
      showLabels,
      hover,
      dpr
    };
    drawKeyboard(ctx, { ...keyOpts, plate: keyboardPlate(keyOpts) });
    drawHitLine();
    drawHud(playing);
  }

  function frame(ts) {
    if (suspended) return;
    const dt = Math.min(0.05, last ? (ts - last) / 1000 : 0.016);
    last = ts;
    stepAndDraw(dt, getNow(), getSongTime(), getPlaying());
    if (suspended) return;
    afterPaint?.();
    onFrameCb?.(dt);
    raf = requestAnimationFrame(frame);
  }

  function waitForMediaReady(element, timeout = 8000) {
    return new Promise((resolve, reject) => {
      if (element.readyState >= 2) {
        resolve();
        return;
      }
      let done = false;
      const finish = (error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        element.removeEventListener('loadeddata', onReady);
        element.removeEventListener('canplay', onReady);
        element.removeEventListener('error', onError);
        if (error) reject(error);
        else resolve();
      };
      const onReady = () => finish();
      const onError = () => finish(new Error('media load failed'));
      const timer = setTimeout(() => finish(new Error('media load timeout')), timeout);
      element.addEventListener('loadeddata', onReady);
      element.addEventListener('canplay', onReady);
      element.addEventListener('error', onError);
    });
  }

  function closeExportGifFrame(exp) {
    if (!exp?.frame) return;
    try { exp.frame.close(); } catch { /* ignore */ }
    exp.frame = null;
  }

  function endExportBackground() {
    const exp = bgExport;
    bgExport = null;
    if (!exp) return;
    if (exp.kind === 'video') {
      try { exp.video.pause(); } catch { /* ignore */ }
      try {
        exp.video.removeAttribute('src');
        exp.video.load();
      } catch { /* ignore */ }
      if (exp.url) {
        try { URL.revokeObjectURL(exp.url); } catch { /* ignore */ }
      }
    } else if (exp.kind === 'gif') {
      closeExportGifFrame(exp);
      try { exp.decoder.close?.(); } catch { /* ignore */ }
    }
  }

  async function beginExportBackground() {
    endExportBackground();
    if (!bg || !bg.blob) return;
    if (bg.kind === 'video') {
      let url = '';
      try {
        url = URL.createObjectURL(bg.blob);
        const video = document.createElement('video');
        video.src = url;
        video.loop = true;
        video.muted = true;
        video.defaultMuted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.setAttribute('playsinline', '');
        await waitForMediaReady(video);
        video.play().catch(() => {});
        bgExport = { kind: 'video', video, url, lastSeekAt: -1e9 };
      } catch {
        if (url) {
          try { URL.revokeObjectURL(url); } catch { /* ignore */ }
        }
        bgExport = null;
      }
      return;
    }
    if (bg.kind === 'gif' && typeof ImageDecoder !== 'undefined') {
      let decoder = null;
      try {
        decoder = new ImageDecoder({ data: await bg.blob.arrayBuffer(), type: bg.blob.type || 'image/gif' });
        await decoder.tracks.ready;
        const track = decoder.tracks.selectedTrack;
        if (track?.animated && track.frameCount > 1) {
          bgExport = {
            kind: 'gif',
            decoder,
            frameCount: track.frameCount,
            nextIndex: 0,
            accumulated: 0,
            total: 0,
            frame: null,
            frameEnd: 0
          };
        } else {
          try { decoder.close?.(); } catch { /* ignore */ }
        }
      } catch {
        try { decoder?.close?.(); } catch { /* ignore */ }
        bgExport = null;
      }
    }
  }

  async function prepareExportFrame(time) {
    const exp = bgExport;
    if (!exp) return;
    if (exp.kind === 'video') {
      const video = exp.video;
      if (!video || video.readyState < 2) return;
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      if (!duration) {
        if (video.paused) video.play().catch(() => {});
        return;
      }
      const target = ((time % duration) + duration) % duration;
      let drift = target - video.currentTime;
      if (drift > duration / 2) drift -= duration;
      else if (drift < -duration / 2) drift += duration;
      const paused = video.paused;
      const wall = performance.now();
      const seekGap = paused ? 120 : 250;
      const driftLimit = paused ? 0.25 : 1.0;
      if (Math.abs(drift) > driftLimit && wall - exp.lastSeekAt > seekGap) {
        exp.lastSeekAt = wall;
        try { video.currentTime = target; } catch { /* ignore */ }
      } else if (!paused) {
        const rate = Math.min(4, Math.max(0.25, 1 + drift * 0.6));
        if (Math.abs(video.playbackRate - rate) > 0.03) {
          try { video.playbackRate = rate; } catch { /* ignore */ }
        }
      }
      if (paused) video.play().catch(() => {});
      return;
    }
    if (exp.kind === 'gif') {
      if (!exp.frameCount) return;
      let loopTime = exp.total > 0 ? ((time % exp.total) + exp.total) % exp.total : time;
      let guard = 0;
      while (guard++ < 2048) {
        if (exp.frame && loopTime < exp.frameEnd) return;
        if (exp.nextIndex >= exp.frameCount) {
          exp.total = exp.accumulated;
          exp.accumulated = 0;
          exp.nextIndex = 0;
          exp.frameEnd = 0;
          closeExportGifFrame(exp);
          if (!(exp.total > 0)) return;
          loopTime = ((time % exp.total) + exp.total) % exp.total;
          continue;
        }
        const index = exp.nextIndex++;
        let image;
        try {
          ({ image } = await exp.decoder.decode({ frameIndex: index }));
        } catch {
          return;
        }
        if (!image) return;
        const duration = Math.max(0.001, (image.duration || 100000) / 1e6);
        exp.accumulated += duration;
        exp.frameEnd = exp.accumulated;
        closeExportGifFrame(exp);
        exp.frame = image;
        if (loopTime < exp.frameEnd) return;
      }
    }
  }

  return {
    start() {
      resize();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    },
    resize,
    beginCapture() {
      pixelBudget = 1920 * 1080;
      recording = false;
      resize();
      recording = true;
    },
    beginExport(options = {}) {
      const outW = Math.max(2, Math.round(Number(options.width) || 1920));
      const outH = Math.max(2, Math.round(Number(options.height) || 1080));
      const renderW = Math.max(2, Math.round(Number(options.renderWidth) || outW));
      const renderH = Math.max(2, Math.round(Number(options.renderHeight) || outH));
      recording = true;
      exportCanvas = document.createElement('canvas');
      exportCanvas.width = outW;
      exportCanvas.height = outH;
      if (renderW === outW && renderH === outH) {
        exportRenderCanvas = exportCanvas;
      } else {
        exportRenderCanvas = document.createElement('canvas');
        exportRenderCanvas.width = renderW;
        exportRenderCanvas.height = renderH;
      }
      ctx = exportRenderCanvas.getContext('2d', { alpha: false });
      dpr = renderW / 1280;
      layoutFrame(1280, 720);
    },
    suspend() {
      suspended = true;
      cancelAnimationFrame(raf);
      raf = 0;
    },
    resume() {
      if (!suspended && raf) return;
      suspended = false;
      last = 0;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    },
    prepareExport(song) {
      this.beginRun(song, 0);
      energy = 0;
      judge = null;
    },
    exportCanvas() {
      return exportCanvas || canvas;
    },
    exportRenderCanvas() {
      return exportRenderCanvas || exportCanvas || canvas;
    },
    hasLiveNoteBlocks() {
      const now = getNow();
      const travel = fallSpan();
      const px = travel / lookAhead;
      for (const note of liveNotes) {
        if (note.end == null) return true;
        const age = now - note.end;
        if (age <= lookAhead && hitY - age * px > 0) return true;
      }
      return false;
    },
    paintExport(songTime, dt, now) {
      stepAndDraw(dt, now, songTime, true);
    },
    endCapture() {
      ctx = viewCtx;
      exportCanvas = null;
      exportRenderCanvas = null;
      if (!recording && pixelBudget === 2560 * 1440) return;
      recording = false;
      pixelBudget = 2560 * 1440;
      resize();
    },
    setBackground(descriptor) {
      if (!descriptor) {
        bg = null;
      } else if (typeof descriptor === 'object' && descriptor.source) {
        bg = descriptor;
      } else {
        bg = { kind: 'image', source: descriptor };
      }
      bgCache = null;
      bgKey = '';
    },
    clearBackground() {
      endExportBackground();
      bg = null;
      bgCache = null;
      bgKey = '';
    },
    beginExportBackground,
    prepareExportFrame,
    endExportBackground,
    resumeBackground() {
      if (bg?.kind === 'video' && bg.source?.paused) bg.source.play().catch(() => {});
    },
    setMode(next) {
      mode = next;
    },
    setLookAhead(value) {
      lookAhead = clamp(value, 1.15, 8);
    },
    setEffectScale(scale) {
      effectScale = clamp(scale, 0, 1.5);
    },
    setParticleLevel(level) {
      particleLevel = clamp(level | 0, 0, 3);
    },
    setShowFlow(value) {
      showFlow = !!value;
    },
    setGlowLine(enabled, color) {
      glowLine = !!enabled;
      if (color) glowLineColor = String(color);
    },
    setExportEffects(effects = {}) {
      exportParticleLevel = effects.particle == null ? null : clamp(effects.particle | 0, 0, 3);
      exportGlow = clamp(effects.glow ?? 1, 0, 1.5);
      exportParticleScale = effects.particleScale == null ? null : clamp(effects.particleScale, 0, 1.5);
      exportFlow = effects.flow == null ? null : !!effects.flow;
      exportGlowLine = effects.glowLine == null ? null : !!effects.glowLine;
      exportGlowLineColor = effects.glowLineColor ? String(effects.glowLineColor) : null;
    },
    setDarkness(value) {
      darkness = clamp(value, 0, 0.85);
    },
    setBlur(value) {
      blur = clamp(value, 0, 18);
      bgKey = '';
    },
    setShowLabels(value) {
      showLabels = !!value;
    },
    setShowGrid(value) {
      showGrid = !!value;
    },
    setSong(song) {
      songRef = song;
    },
    setSustain(value) {
      sustain = !!value;
    },
    setHovered(midi) {
      hover = midi;
    },
    setPlayingGetter(fn) {
      getPlaying = fn;
    },
    setTimeGetter(fn) {
      getSongTime = fn;
    },
    setNowGetter(fn) {
      getNow = fn;
    },
    onFrame(fn) {
      onFrameCb = fn;
    },
    setAfterPaint(fn) {
      afterPaint = fn;
    },
    hitTest(x, y) {
      return hitTest(layout, x, y, hitY, keyH);
    },
    beginRun(song, time) {
      songRef = song;
      chartHolds.clear();
      releases.length = 0;
      particles.clear();
      for (const midi of [...glow.keys()]) {
        if (!liveHolds.has(midi)) glow.delete(midi);
      }
      result = null;
      document.body.classList.remove('result-visible');
      score = 0;
      combo = 0;
      maxCombo = 0;
      counts = { perfect: 0, great: 0, good: 0, miss: 0 };
      if (!song) {
        fxCursor = 0;
        missCursor = 0;
        return;
      }
      for (const note of song.notes) {
        note.judged = note.start < time - HIT_LATE ? 'skip' : undefined;
      }
      fxCursor = 0;
      while (fxCursor < song.notes.length && song.notes[fxCursor].start < time - 0.03) fxCursor++;
      missCursor = 0;
      while (missCursor < song.notes.length && song.notes[missCursor].judged === 'skip') missCursor++;
      if (mode === 'auto' && time > 0.08) {
        for (const note of song.notes) {
          if (note.start < time - 0.03 && note.end > time) chartDown(note, false);
        }
      }
    },
    liveDown(midi, velocity) {
      const again = liveHolds.has(midi) || (glow.get(midi)?.level || 0) > 0.08;
      liveHolds.set(midi, velocity);
      refreshGlow(midi, velocity, again);
      const now = getNow();
      for (let i = liveNotes.length - 1; i >= 0; i--) {
        if (liveNotes[i].midi === midi && liveNotes[i].end == null) liveNotes[i].end = now;
      }
      liveNotes.push({ midi, vel: velocity, start: now, end: null });
      if (mode === 'free') burstAt(midi, velocity, velocity > 110);
      else if (mode === 'auto') burstAt(midi, velocity * 0.7, false);
      energy = Math.min(1, energy + 0.12 + velocity / 700);
    },
    liveUp(midi) {
      liveHolds.delete(midi);
      refreshGlow(midi, 0);
      const now = getNow();
      for (let i = liveNotes.length - 1; i >= 0; i--) {
        if (liveNotes[i].midi === midi && liveNotes[i].end == null) {
          liveNotes[i].end = now;
          break;
        }
      }
    },
    tryHit(midi, time) {
      if (mode !== 'rhythm' || !songRef || !getPlaying()) return false;
      const notes = songRef.notes;
      let best = null;
      let bestDt = Infinity;
      for (let i = missCursor; i < notes.length; i++) {
        const note = notes[i];
        if (note.start - time > HIT_EARLY) break;
        if (note.judged || note.midi !== midi) continue;
        const dt = Math.abs(note.start - time);
        const window = note.start >= time ? HIT_EARLY : HIT_LATE;
        if (dt <= window && dt < bestDt) {
          best = note;
          bestDt = dt;
        }
      }
      if (!best) {
        const key = layout?.byMidi[clamp(midi, 21, 108)];
        if (key) particles.miss({ x: key.x + key.w / 2, y: hitY, level: activeLevel(), density: particleMul() });
        return false;
      }
      const kind = bestDt <= PERFECT ? 'perfect' : bestDt <= GREAT ? 'great' : 'good';
      registerJudge(best, kind);
      return true;
    },
    showResult(kind) {
      result = { kind, age: 0 };
      document.body.classList.add('result-visible');
      particles.burst({
        x: width / 2,
        y: hitY * 0.32,
        hex: PALETTE.accentSoft,
        vel: 92,
        level: activeLevel(),
        density: particleMul() * 0.75 * adaptiveDensity(),
        spread: 140,
        flash: true
      });
    }
  };
}
