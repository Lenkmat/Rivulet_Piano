import { PALETTE } from './palette.js';

const LEVEL = [0, 0.35, 0.7, 1.0];
const CAP = 1400;

function makeSprite(hex, hot) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const radius = size / 2;
  const glow = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
  if (hot) {
    glow.addColorStop(0, 'rgba(255,255,255,0.7)');
    glow.addColorStop(0.2, `${hex}bb`);
    glow.addColorStop(0.55, `${hex}33`);
    glow.addColorStop(1, `${hex}00`);
  } else {
    glow.addColorStop(0, `${hex}99`);
    glow.addColorStop(0.4, `${hex}33`);
    glow.addColorStop(1, `${hex}00`);
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function fadeOf(alpha) {
  const age = 1 - alpha;
  const appear = Math.min(1, age / 0.1);
  return appear * Math.pow(alpha, 1.5);
}

export function createParticles() {
  let palette = [PALETTE.accent, PALETTE.accentSoft, PALETTE.warm];
  const sprites = new Map();
  const alive = [];
  const pool = [];

  function setPalette(colors) {
    palette = colors.length ? colors : [PALETTE.accent];
  }

  function spriteFor(hex, hot) {
    const key = `${hot ? 'h' : 's'}${hex}`;
    let sprite = sprites.get(key);
    if (sprite) return sprite;
    if (sprites.size > 24) sprites.clear();
    sprite = makeSprite(hex, hot);
    sprites.set(key, sprite);
    return sprite;
  }

  function spawn(data) {
    if (alive.length >= CAP) return;
    const particle = pool.pop() || {};
    particle.hex = undefined;
    particle.spin = 0;
    particle.phase = 0;
    particle.grow = 0;
    particle.jitter = 0;
    particle.dim = 1;
    particle.ox = data.x;
    particle.oy = data.y;
    Object.assign(particle, data);
    particle.max = data.life;
    alive.push(particle);
  }

  function emit({ x, y, hex, velocity = 0.6, scale = 1, flash = false }) {
    const color = hex || palette[0] || PALETTE.accent;

    const wisps = Math.max(1, Math.round((2 + velocity * 1.4) * scale));
    for (let i = 0; i < wisps; i++) {
      spawn({
        type: 'ink',
        x: x + (Math.random() - 0.5) * 34,
        y: y - Math.random() * 12,
        vx: (Math.random() - 0.5) * 14,
        vy: -6 - Math.random() * 12,
        life: 0.5 + Math.random() * 0.35,
        hex: color,
        size: 10 + Math.random() * 10,
        grow: 14 + Math.random() * 12,
        jitter: 36 + Math.random() * 28,
        spin: (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 2),
        phase: Math.random() * Math.PI * 2
      });
    }

    const motes = Math.max(2, Math.round((5 + velocity * 4) * scale));
    for (let i = 0; i < motes; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.95;
      const speed = 50 + Math.random() * 90 * (0.7 + velocity * 0.4);
      spawn({
        type: 'mote',
        x: x + (Math.random() - 0.5) * 20,
        y: y - Math.random() * 5,
        vx: Math.cos(angle) * speed * 0.36,
        vy: Math.sin(angle) * speed,
        life: 0.5 + Math.random() * 0.35,
        hex: color,
        size: 1.1 + Math.random() * 1.2,
        jitter: 48 + Math.random() * 42,
        spin: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 3),
        phase: Math.random() * Math.PI * 2,
        dim: 0.75
      });
    }

    if (flash) {
      spawn({
        type: 'flash',
        x,
        y: y - 2,
        vx: 0,
        vy: -8,
        life: 0.14,
        hex: color,
        size: 7 + velocity * 4
      });
    }
  }

  function burst({ x, y, ci = 0, vel = 80, level = 1, big = false, hex }) {
    const velocity = Math.max(0.25, Math.min(1, vel / 127));
    emit({
      x,
      y,
      hex: hex || palette[ci % palette.length],
      velocity,
      scale: level * (big ? 1.18 : 1),
      flash: true
    });
  }

  function puff({ x, y, hex, vel = 70 }) {
    const velocity = Math.max(0.25, Math.min(1, vel / 127));
    emit({ x, y, hex, velocity, scale: 0.55, flash: false });
  }

  function miss({ x, y }) {
    for (let i = 0; i < 6; i++) {
      spawn({
        type: 'spark',
        x,
        y,
        vx: (Math.random() - 0.5) * 160,
        vy: 20 + Math.random() * 150,
        life: 0.18 + Math.random() * 0.18,
        hex: PALETTE.coral,
        size: 1
      });
    }
  }

  function ambient(x, y) {
    spawn({
      type: 'mote',
      x,
      y,
      vx: (Math.random() - 0.5) * 12,
      vy: -5 - Math.random() * 10,
      life: 0.6 + Math.random() * 0.4,
      hex: palette[(Math.random() * palette.length) | 0],
      size: 0.8 + Math.random() * 0.6,
      jitter: 20,
      spin: (Math.random() < 0.5 ? -1 : 1) * 2,
      phase: Math.random() * Math.PI * 2,
      dim: 0.32
    });
  }

  function drift(particle, dt, curl, rise, drag) {
    particle.phase += dt * (particle.spin || 3);
    particle.vx += Math.cos(particle.phase) * curl * dt;
    particle.vy += Math.sin(particle.phase * 1.37) * curl * 0.7 * dt;
    const kick = particle.jitter || 30;
    particle.vx += (Math.random() - 0.5) * kick * dt;
    particle.vy += (Math.random() - 0.5) * kick * dt;
    particle.vy -= rise * dt;
    const pull = particle.type === 'ink' ? 0.1 : 0.05;
    const lift = particle.type === 'ink' ? 4 : 0;
    particle.vx -= (particle.x - particle.ox) * pull * dt;
    particle.vy -= (particle.y - (particle.oy - lift)) * pull * dt;
    const damp = Math.exp(-dt * drag);
    particle.vx *= damp;
    particle.vy *= damp;
    particle.oy -= (particle.type === 'ink' ? 2 : 16) * dt;
  }

  function update(dt) {
    for (let i = alive.length - 1; i >= 0; i--) {
      const particle = alive[i];
      particle.life -= dt;
      if (particle.life <= 0) {
        pool.push(particle);
        alive[i] = alive[alive.length - 1];
        alive.pop();
        continue;
      }
      if (particle.type === 'spark') {
        particle.vy += 300 * dt;
        particle.vx *= Math.exp(-dt * 1.4);
      } else if (particle.type === 'ink') {
        drift(particle, dt, 60, 4, 1.2);
        particle.size = Math.min(30, particle.size + (particle.grow || 0) * dt);
      } else if (particle.type === 'mote') {
        drift(particle, dt, 28, 46, 0.4);
      } else if (particle.type === 'flash') {
        particle.size += 40 * dt;
        particle.y += particle.vy * dt;
        continue;
      }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
  }

  function colorOf(particle) {
    return particle.hex || palette[0] || PALETTE.accent;
  }

  function draw(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const particle of alive) {
      if (particle.type === 'mote') continue;
      const alpha = Math.max(0, particle.life / particle.max);
      const fade = fadeOf(alpha) * (particle.dim || 1);
      if (fade <= 0.01) continue;
      const color = colorOf(particle);
      if (particle.type === 'spark') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(0.8, alpha * 1.1);
        ctx.strokeStyle = color;
        ctx.lineWidth = particle.size;
        ctx.beginPath();
        ctx.moveTo(particle.x, particle.y);
        ctx.lineTo(particle.x - particle.vx * 0.02, particle.y - particle.vy * 0.02);
        ctx.stroke();
      } else if (particle.type === 'ink') {
        const sprite = spriteFor(color, false);
        const size = particle.size * (0.85 + (1 - alpha) * 0.25);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(0.16, fade * 0.18);
        ctx.drawImage(sprite, particle.x - size, particle.y - size, size * 2, size * 2);
      } else if (particle.type === 'flash') {
        const sprite = spriteFor(color, false);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(0.16, fade * 0.18);
        const size = particle.size;
        ctx.drawImage(sprite, particle.x - size, particle.y - size, size * 2, size * 2);
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const particle of alive) {
      if (particle.type !== 'mote') continue;
      const alpha = Math.max(0, particle.life / particle.max);
      const fade = fadeOf(alpha) * (particle.dim || 1);
      if (fade <= 0.01) continue;
      const color = colorOf(particle);
      const sprite = spriteFor(color, true);
      const core = Math.max(1, particle.size * 0.7);
      const halo = core * 2;
      ctx.globalAlpha = Math.min(0.7, fade);
      ctx.drawImage(sprite, particle.x - halo, particle.y - halo, halo * 2, halo * 2);
      ctx.globalAlpha = Math.min(0.8, fade);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, core * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function clear() {
    while (alive.length) pool.push(alive.pop());
  }

  return {
    setPalette,
    burst,
    puff,
    miss,
    ambient,
    update,
    draw,
    clear,
    count: () => alive.length,
    multiplier: (level) => LEVEL[level] ?? 1
  };
}
