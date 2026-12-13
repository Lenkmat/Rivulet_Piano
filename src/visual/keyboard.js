import { noteName } from '../piano/layout.js';
import { rgba } from '../util.js';
import { PALETTE, noteColor } from './palette.js';

const BLACK_H = 0.66;
const EMPTY_GLOW = new Map();

function glowLevel(midi, glow) {
  return glow.get(midi)?.level || 0;
}

function keyColor(midi, glow) {
  return glow.get(midi)?.color || noteColor(midi) || PALETTE.accent;
}

function keyPath(ctx, x, y, w, h, radius = 5) {
  const r = Math.min(radius, w * 0.3, h * 0.12);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function whitePath(ctx, x, y, w, h) {
  keyPath(ctx, x, y, w, h, 5);
}

function blackPath(ctx, x, y, w, h) {
  keyPath(ctx, x, y, w, h, 4);
}

function blackBox(key, keyTop, keyH) {
  return {
    x: key.x + 0.9,
    y: keyTop,
    w: Math.max(2, key.w - 1.8),
    h: keyH * BLACK_H
  };
}

function paintWhiteBase(ctx, key, opts) {
  const { keyTop, keyH } = opts;
  const x = key.x + 0.8;
  const w = Math.max(1, key.w - 1.6);
  ctx.save();
  whitePath(ctx, x, keyTop, w, keyH);
  ctx.shadowColor = 'rgba(109, 155, 255, 0.14)';
  ctx.shadowBlur = 7;
  ctx.fillStyle = PALETTE.whiteKey;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(10,12,16,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.66)';
  ctx.beginPath();
  ctx.moveTo(x + 4, keyTop + 1);
  ctx.lineTo(x + w - 4, keyTop + 1);
  ctx.stroke();
}

function paintBlackBase(ctx, key, opts) {
  const { keyTop, keyH } = opts;
  const box = blackBox(key, keyTop, keyH);
  ctx.save();
  blackPath(ctx, box.x, box.y, box.w, box.h);
  ctx.shadowColor = 'rgba(20, 86, 240, 0.2)';
  ctx.shadowBlur = 7;
  ctx.fillStyle = PALETTE.blackKey;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(160, 190, 255, 0.3)';
  ctx.beginPath();
  ctx.moveTo(box.x + 3, box.y + 1);
  ctx.lineTo(box.x + box.w - 3, box.y + 1);
  ctx.stroke();
}

function paintWhiteLit(ctx, key, opts) {
  const { keyTop, keyH } = opts;
  const level = glowLevel(key.midi, opts.glow);
  if (level <= 0.012) return;
  const color = keyColor(key.midi, opts.glow);
  const x = key.x + 0.8;
  const w = Math.max(1, key.w - 1.6);

  ctx.save();
  whitePath(ctx, x, keyTop, w, keyH);
  ctx.shadowColor = rgba(color, 0.65 * level);
  ctx.shadowBlur = 34 * level;
  ctx.globalAlpha = Math.min(0.95, 0.62 + level * 0.32);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const bleed = ctx.createLinearGradient(0, keyTop - 30, 0, keyTop);
  bleed.addColorStop(0, rgba(color, 0));
  bleed.addColorStop(1, rgba(color, 0.3 * level));
  ctx.fillStyle = bleed;
  ctx.fillRect(x, keyTop - 30, w, 30);
  ctx.restore();

  ctx.save();
  whitePath(ctx, x, keyTop, w, keyH);
  ctx.clip();
  const spill = ctx.createLinearGradient(0, keyTop, 0, keyTop + keyH * 0.38);
  spill.addColorStop(0, `rgba(255,255,255,${0.62 * level})`);
  spill.addColorStop(0.18, rgba(color, 0.6 * level));
  spill.addColorStop(0.62, rgba(color, 0.18 * level));
  spill.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = spill;
  ctx.fillRect(x, keyTop, w, keyH * 0.38);
  ctx.strokeStyle = `rgba(255,255,255,${0.45 + level * 0.4})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 4, keyTop + 1);
  ctx.lineTo(x + w - 4, keyTop + 1);
  ctx.stroke();
  ctx.restore();
}

function paintBlackLit(ctx, key, opts) {
  const level = glowLevel(key.midi, opts.glow);
  if (level <= 0.012) return;
  const color = keyColor(key.midi, opts.glow);
  const box = blackBox(key, opts.keyTop, opts.keyH);

  ctx.save();
  blackPath(ctx, box.x, box.y, box.w, box.h);
  ctx.shadowColor = rgba(color, 0.72 * level);
  ctx.shadowBlur = 36 * level;
  ctx.globalAlpha = Math.min(0.96, 0.58 + level * 0.38);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const bleed = ctx.createLinearGradient(0, box.y - 24, 0, box.y);
  bleed.addColorStop(0, rgba(color, 0));
  bleed.addColorStop(1, rgba(color, 0.32 * level));
  ctx.fillStyle = bleed;
  ctx.fillRect(box.x, box.y - 24, box.w, 24);
  ctx.restore();

  ctx.save();
  blackPath(ctx, box.x, box.y, box.w, box.h);
  ctx.clip();
  const spill = ctx.createLinearGradient(0, box.y, 0, box.y + box.h * 0.6);
  spill.addColorStop(0, `rgba(255,255,255,${0.52 * level})`);
  spill.addColorStop(0.2, rgba(color, 0.62 * level));
  spill.addColorStop(0.58, rgba(color, 0.18 * level));
  spill.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = spill;
  ctx.fillRect(box.x, box.y, box.w, box.h * 0.6);
  ctx.strokeStyle = `rgba(255,255,255,${0.4 + level * 0.32})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(box.x + 3, box.y + 1);
  ctx.lineTo(box.x + box.w - 3, box.y + 1);
  ctx.stroke();
  ctx.restore();
}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w;
}

function paintLit(ctx, opts) {
  const { layout, glow } = opts;
  const redo = new Set();
  for (const key of layout.whites) {
    if (glowLevel(key.midi, glow) <= 0.012) continue;
    paintWhiteLit(ctx, key, opts);
    for (const black of layout.blacks) {
      if (overlaps(key, black)) redo.add(black);
    }
  }
  for (const key of layout.blacks) {
    if (glowLevel(key.midi, glow) > 0.012) redo.add(key);
  }
  for (const key of redo) {
    paintBlackBase(ctx, key, opts);
    if (glowLevel(key.midi, glow) > 0.012) paintBlackLit(ctx, key, opts);
  }
}

function paintLabels(ctx, opts, litOnly) {
  const { layout, keyTop, keyH, glow, showLabels } = opts;
  if (!showLabels) return;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.font = '9px Oxanium, "Segoe UI", sans-serif';
  for (const key of layout.whites) {
    if (key.w < 15) continue;
    const lit = glowLevel(key.midi, glow) > 0.28;
    if (litOnly && !lit) continue;
    ctx.fillStyle = lit ? 'rgba(8,10,14,0.82)' : 'rgba(28,32,40,0.55)';
    ctx.fillText(noteName(key.midi), key.x + key.w / 2, keyTop + keyH - 6);
  }
}

function paintHover(ctx, opts) {
  const { hover, layout, keyTop, keyH } = opts;
  if (hover == null) return;
  const key = layout.byMidi[hover];
  if (!key) return;
  ctx.strokeStyle = PALETTE.accent;
  ctx.lineWidth = 1;
  if (key.black) {
    const box = blackBox(key, keyTop, keyH);
    blackPath(ctx, box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1, 2);
  } else {
    whitePath(ctx, key.x + 1, keyTop + 0.5, Math.max(1, key.w - 2), keyH - 1, 3);
  }
  ctx.stroke();
}

function paintTopLine(ctx, keyTop, width) {
  ctx.strokeStyle = PALETTE.hitLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, keyTop + 0.5);
  ctx.lineTo(width, keyTop + 0.5);
  ctx.stroke();
}

export function renderKeyboardPlate(opts) {
  const dpr = opts.dpr || 1;
  const plate = document.createElement('canvas');
  plate.width = Math.max(1, Math.round(opts.width * dpr));
  plate.height = Math.max(1, Math.round(opts.height * dpr));
  const ctx = plate.getContext('2d', { alpha: true });
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawKeyboard(ctx, { ...opts, glow: EMPTY_GLOW, hover: null, plate: null });
  return plate;
}

export function drawKeyboard(ctx, opts) {
  const { layout, keyTop, keyH, width, height, glow, showLabels, hover, plate, dpr = 1 } = opts;
  if (!layout) return;

  if (plate) {
    const srcY = Math.round(keyTop * dpr);
    ctx.drawImage(plate, 0, srcY, plate.width, Math.max(1, plate.height - srcY), 0, keyTop, width, height - keyTop);
    paintLit(ctx, opts);
    paintTopLine(ctx, keyTop, width);
    paintLabels(ctx, opts, true);
    paintHover(ctx, opts);
    return;
  }

  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, keyTop, width, height - keyTop + 4);

  for (const key of layout.whites) paintWhiteBase(ctx, key, opts);
  for (const key of layout.blacks) {
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(key.x, keyTop, key.w, keyH * BLACK_H + 1.5);
  }
  for (const key of layout.blacks) paintBlackBase(ctx, key, opts);
  paintTopLine(ctx, keyTop, width);
  if (showLabels) paintLabels(ctx, opts, false);

  if (hover != null) {
    const key = layout.byMidi[hover];
    if (key) paintHover(ctx, { ...opts, hover });
  }
}
