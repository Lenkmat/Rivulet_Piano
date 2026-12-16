import { rgba } from '../util.js';
import { PALETTE } from './palette.js';

const CAP = 640;
const FADE_LUT = Array.from({ length: 65 }, (_, index) => {
  const alpha = index / 64;
  const appear = Math.min(1, (1 - alpha) / 0.1);
  return appear * Math.pow(alpha, 1.1);
});

function fadeOf(alpha) {
  return FADE_LUT[Math.max(0, Math.min(64, Math.round(alpha * 64)))];
}

function makeSprite(hex, hot, particle) {
  if (particle && particle.sprite) return particle.sprite;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const radius = size / 2;
  const glow = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
  if (hot) {
    glow.addColorStop(0, 'rgba(255,255,255,0.96)');
    glow.addColorStop(0.12, rgba(hex, 0.86));
    glow.addColorStop(0.42, rgba(hex, 0.24));
    glow.addColorStop(1, rgba(hex, 0));
  } else {
    glow.addColorStop(0, rgba(hex, 0.7));
    glow.addColorStop(0.36, rgba(hex, 0.3));
    glow.addColorStop(1, rgba(hex, 0));
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  if (particle) particle.sprite = canvas;
  return canvas;
}

export function createParticles() {
  let palette = [PALETTE.accent];
  const alive = [];
  const pool = [];

  function setPalette(colors) {
    palette = colors.length ? colors : [PALETTE.accent];
  }

  function spawn(data) {
    if (alive.length >= CAP) return;
    const particle = pool.pop() || {};
    particle.hex = undefined;
    particle.sprite = null;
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

  function emit({ x, y, hex, velocity = 0.6, profile = 2, density = 1, spread = 0, flash = false, soft = false, big = false }) {
    const color = hex || palette[0] || PALETTE.accent;
    const level = Math.max(0, Math.min(3, profile | 0));
    const dens = Math.max(0, density);
    if (level <= 0 || dens <= 0) return;
    const widthScale = Math.min(2.2, Math.max(1, spread / 14));
    const softScale = soft ? 0.55 : 1;
    let wispsBase = 0;
    let motesBase = 0;
    let showFlash = false;
    let rings = 0;
    let sparks = 0;
    if (level === 1) {
      motesBase = 9 + velocity * 6;
      rings = soft ? 0 : 1;
    } else if (level === 2) {
      wispsBase = 6 + velocity * 4;
      motesBase = 13 + velocity * 9;
      showFlash = flash;
      rings = soft ? 0 : 2;
    } else {
      wispsBase = (6 + velocity * 4) * 1.4;
      motesBase = (13 + velocity * 9) * 1.5;
      showFlash = flash;
      rings = soft ? 0 : 3;
      sparks = soft ? 0 : 3;
    }
    if (big && !soft) rings += 1;
    const inkSpread = spread || 16;
    const moteSpread = spread || 12;
    const wisps = Math.round(wispsBase * widthScale * dens * softScale);
    for (let i = 0; i < wisps; i++) {
      const lean = (Math.random() - 0.5) * 1.2;
      const speed = 4 + Math.random() * 8;
      spawn({
        type: 'ink',
        x: x + (Math.random() - 0.5) * inkSpread,
        y: y - Math.random() * 7,
        vx: Math.sin(lean) * speed * 0.42,
        vy: -speed * (0.1 + Math.random() * 0.14),
        life: 1.3 + Math.random() * 0.9,
        hex: color,
        size: 4.6 + Math.random() * 5.6,
        grow: 4.2 + Math.random() * 5.6,
        jitter: 16 + Math.random() * 12,
        spin: (Math.random() < 0.5 ? -1 : 1) * (1.4 + Math.random() * 1.2),
        phase: Math.random() * Math.PI * 2
      });
    }

    const motes = Math.round(motesBase * widthScale * dens * softScale);
    for (let i = 0; i < motes; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.8;
      const speed = 28 + Math.random() * 44 * (0.7 + velocity * 0.35);
      spawn({
        type: 'mote',
        x: x + (Math.random() - 0.5) * moteSpread * 0.9,
        y: y - Math.random() * 4,
        vx: Math.cos(angle) * speed * 0.32,
        vy: Math.sin(angle) * speed,
        life: 1.3 + Math.random() * 0.9,
        hex: color,
        size: 0.85 + Math.random() * 0.85,
        jitter: 9 + Math.random() * 9,
        spin: (Math.random() < 0.5 ? -1 : 1) * (1.4 + Math.random() * 1.2),
        phase: Math.random() * Math.PI * 2,
        dim: 0.7
      });
    }

    if (level >= 2 && dens > 0) {
      const stars = Math.max(1, Math.round(3 * dens));
      for (let i = 0; i < stars; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.1;
        const speed = 34 + Math.random() * 46;
        spawn({
          type: 'mote',
          x: x + (Math.random() - 0.5) * (spread || 12),
          y: y - Math.random() * 4,
          vx: Math.cos(angle) * speed * 0.36,
          vy: Math.sin(angle) * speed,
          life: 1.5 + Math.random() * 0.8,
          hex: color,
          size: 1.5 + Math.random() * 0.6,
          jitter: 8 + Math.random() * 8,
          spin: (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 1.0),
          phase: Math.random() * Math.PI * 2,
          dim: 0.9
        });
      }
    }

    if (showFlash) {
      spawn({
        type: 'flash',
        x,
        y: y - 1,
        vx: 0,
        vy: -5,
        life: 0.18,
        hex: color,
        size: 4.5 + velocity * 2.4
      });
    }
    for (let i = 0; i < rings; i++) {
      spawn({
        type: 'ring',
        x,
        y: y - 1,
        vx: 0,
        vy: -2,
        life: 0.34 + i * 0.06,
        hex: color,
        size: 3 + i * 2,
        grow: 110 + i * 26
      });
    }
    for (let i = 0; i < sparks; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = 40 + Math.random() * 60;
      spawn({
        type: 'spark',
        x: x + (Math.random() - 0.5) * 14,
        y: y - 2,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.28 + Math.random() * 0.18,
        hex: color,
        size: 0.9
      });
    }
  }

  function burst({ x, y, ci = 0, vel = 80, level = 2, big = false, hex, spread = 0, density = 1 }) {
    const velocity = Math.max(0.25, Math.min(1, vel / 127));
    emit({
      x,
      y,
      hex: hex || palette[ci % palette.length],
      velocity,
      profile: level,
      density: density * (big ? 1.18 : 1),
      spread,
      flash: true,
      big
    });
  }

  function puff({ x, y, hex, vel = 70, level = 2, density = 1, spread = 0 }) {
    const velocity = Math.max(0.25, Math.min(1, vel / 127));
    emit({ x, y, hex, velocity, profile: level, density, spread, flash: false, soft: true });
  }

  function miss({ x, y, level = 2, density = 1 }) {
    if ((level | 0) <= 0) return;
    const count = Math.max(1, Math.round(8 * Math.max(0.1, density)));
    for (let i = 0; i < count; i++) {
      spawn({
        type: 'spark',
        x,
        y,
        vx: (Math.random() - 0.5) * 130,
        vy: 18 + Math.random() * 110,
        life: 0.2 + Math.random() * 0.2,
        hex: PALETTE.coral,
        size: 0.8
      });
    }
  }

  function ambient(x, y) {
    spawn({
      type: 'mote',
      x,
      y,
      vx: (Math.random() - 0.5) * 8,
      vy: -3 - Math.random() * 6,
      life: 0.9 + Math.random() * 0.6,
      hex: palette[(Math.random() * palette.length) | 0],
      size: 0.5 + Math.random() * 0.4,
      jitter: 8,
      spin: (Math.random() < 0.5 ? -1 : 1) * 1.2,
      phase: Math.random() * Math.PI * 2,
      dim: 0.3
    });
  }

  function drift(particle, dt, curl, rise, damp) {
    particle.phase += dt * (particle.spin || 3);
    particle.vx += Math.cos(particle.phase) * curl * dt;
    particle.vy += Math.sin(particle.phase * 1.37) * curl * 0.7 * dt;
    const kick = particle.jitter || 20;
    particle.vx += (Math.random() - 0.5) * kick * dt;
    particle.vy += (Math.random() - 0.5) * kick * dt;
    particle.vy -= rise * dt;
    const pull = particle.type === 'ink' ? 0.16 : 0.08;
    const lift = particle.type === 'ink' ? 3 : 22;
    particle.vx -= (particle.x - particle.ox) * pull * dt;
    particle.vy -= (particle.y - (particle.oy - lift)) * pull * dt;
    particle.vx *= damp;
    particle.vy *= damp;
    particle.oy -= (particle.type === 'ink' ? 1.6 : 12) * dt;
  }

  function update(dt) {
    const inkDamp = Math.exp(-dt * 1.0);
    const moteDamp = Math.exp(-dt * 0.42);
    const sparkDamp = Math.exp(-dt * 1.5);
    for (let i = alive.length - 1; i >= 0; i--) {
      const particle = alive[i];
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.sprite = null;
        pool.push(particle);
        alive[i] = alive[alive.length - 1];
        alive.pop();
        continue;
      }
      if (particle.type === 'spark') {
        particle.vy += 220 * dt;
        particle.vx *= sparkDamp;
      } else if (particle.type === 'ring') {
        particle.size += (particle.grow || 0) * dt;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        continue;
      } else if (particle.type === 'ink') {
        drift(particle, dt, 22, 8, inkDamp);
        particle.size = Math.min(18, particle.size + (particle.grow || 0) * dt);
      } else if (particle.type === 'mote') {
        drift(particle, dt, 11, 20, moteDamp);
      } else if (particle.type === 'flash') {
        particle.size += 26 * dt;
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

  function draw(ctx, viewWidth = 0, viewHeight = 0) {
    const cull = viewWidth > 0 && viewHeight > 0;
    const inside = (p) => !cull || (p.x > -48 && p.x < viewWidth + 48 && p.y > -80 && p.y < viewHeight + 24);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'source-over';
    for (const particle of alive) {
      if (particle.type === 'mote') continue;
      const alpha = Math.max(0, particle.life / particle.max);
      const fade = fadeOf(alpha) * (particle.dim || 1);
      if (fade <= 0.01 || !inside(particle)) continue;
      const color = colorOf(particle);
      if (particle.type === 'spark') {
        ctx.globalAlpha = Math.min(0.6, alpha * 1.1);
        ctx.strokeStyle = color;
        ctx.lineWidth = particle.size;
        ctx.beginPath();
        ctx.moveTo(particle.x, particle.y);
        ctx.lineTo(particle.x - particle.vx * 0.02, particle.y - particle.vy * 0.02);
        ctx.stroke();
      } else if (particle.type === 'ring') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(0.55, fade * 0.75);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      } else if (particle.type === 'ink') {
        const sprite = makeSprite(color, false, particle);
        const size = particle.size * (0.85 + (1 - alpha) * 0.25);
        ctx.globalAlpha = Math.min(0.26, fade * 0.3);
        ctx.drawImage(sprite, particle.x - size, particle.y - size, size * 2, size * 2);
      } else if (particle.type === 'flash') {
        const sprite = makeSprite(color, false, particle);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(0.34, fade * 0.38);
        const size = particle.size;
        ctx.drawImage(sprite, particle.x - size, particle.y - size, size * 2, size * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const particle of alive) {
      if (particle.type !== 'mote') continue;
      const alpha = Math.max(0, particle.life / particle.max);
      const fade = fadeOf(alpha) * (particle.dim || 1);
      if (fade <= 0.01 || !inside(particle)) continue;
      const color = colorOf(particle);
      const sprite = makeSprite(color, true, particle);
      const core = Math.max(0.7, particle.size * 0.7);
      const halo = core * 2.1;
      ctx.globalAlpha = Math.min(0.85, fade * 0.95);
      ctx.drawImage(sprite, particle.x - halo, particle.y - halo, halo * 2, halo * 2);
    }
    ctx.restore();
  }

  function clear() {
    while (alive.length) {
      const particle = alive.pop();
      particle.sprite = null;
      pool.push(particle);
    }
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
    count: () => alive.length
  };
}
