// Tumbleworks — rendering. One job: draw the world on the canvas.
// Sky, hills, ground, bodies with material texture, constraints, particles,
// ghost previews and screen shake. All art is drawn in code; no assets.

import { PALETTE, WORLD } from './config.js';

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawSky(ctx, w, h, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.55, PALETTE.skyMid);
  grad.addColorStop(0.85, PALETTE.skyLow);
  grad.addColorStop(1, '#2a1e33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Low sun.
  const sunX = w * 0.78;
  const sunY = h * 0.42;
  const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 180);
  glow.addColorStop(0, 'rgba(255, 217, 160, 0.9)');
  glow.addColorStop(0.4, 'rgba(255, 180, 110, 0.35)');
  glow.addColorStop(1, 'rgba(255, 180, 110, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 190, sunY - 190, 380, 380);
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
  ctx.fill();
  // Drifting clouds.
  ctx.fillStyle = 'rgba(255, 235, 220, 0.16)';
  for (let i = 0; i < 5; i += 1) {
    const cx = ((i * 317 + time * 8) % (w + 320)) - 160;
    const cy = 70 + i * 42;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 70, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 44, cy + 6, 46, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Parallax hills.
  ctx.fillStyle = PALETTE.hillFar;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 40) {
    ctx.lineTo(x, h * 0.62 + Math.sin(x * 0.006 + 1.3) * 46);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.hillNear;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 40) {
    ctx.lineTo(x, h * 0.72 + Math.sin(x * 0.008 + 4.1) * 34);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
}

function drawGround(ctx, world) {
  const g = WORLD.groundY;
  const w = WORLD.width;
  // Dirt body with a grassy top, split by the pit.
  const segments = [
    [0, WORLD.pitX],
    [WORLD.pitX + WORLD.pitWidth, w],
  ];
  for (const [x0, x1] of segments) {
    ctx.fillStyle = PALETTE.groundDirt;
    ctx.fillRect(x0, g, x1 - x0, 120);
    ctx.fillStyle = PALETTE.groundDark;
    for (let i = 0; i < (x1 - x0) / 46; i += 1) {
      const px = x0 + i * 46 + 12;
      ctx.fillRect(px, g + 34 + (i % 3) * 18, 16, 8);
    }
    ctx.fillStyle = PALETTE.groundTop;
    ctx.fillRect(x0, g - 6, x1 - x0, 12);
    ctx.fillStyle = '#79b95c';
    for (let x = x0 + 8; x < x1; x += 26) {
      ctx.fillRect(x, g - 12, 3, 8);
    }
  }
  // Pit walls.
  ctx.fillStyle = PALETTE.groundDark;
  ctx.fillRect(WORLD.pitX - 4, g, 8, WORLD.pitDepth + 20);
  ctx.fillRect(WORLD.pitX + WORLD.pitWidth - 4, g, 8, WORLD.pitDepth + 20);
}

function materialTexture(ctx, body) {
  const mat = body.material;
  const s = body.shape;
  ctx.save();
  if (s.type === 'circle') {
    // Rim light + a highlight dot so spheres read round.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, s.r - 2, Math.PI * 0.9, Math.PI * 1.6);
    ctx.stroke();
    if (mat === 'metal') {
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.arc(0, 0, s.r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mat === 'bomb') {
      // Fuse spark.
      ctx.strokeStyle = '#3a3a3a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -s.r);
      ctx.quadraticCurveTo(8, -s.r - 12, 16, -s.r - 8);
      ctx.stroke();
      const flick = 3 + Math.random() * 3;
      ctx.fillStyle = '#ffcf5c';
      ctx.beginPath();
      ctx.arc(16, -s.r - 8, flick, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mat === 'balloon') {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.moveTo(0, s.r);
      ctx.lineTo(0, s.r + 26);
      ctx.stroke();
    }
  } else {
    // Box / polygon: edge stroke + material detail.
    const w = s.type === 'box' ? s.w : 60;
    const h = s.type === 'box' ? s.h : 40;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (mat === 'wood') {
      ctx.strokeStyle = 'rgba(90,55,20,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 6, -h / 4);
      ctx.lineTo(w / 2 - 6, -h / 4);
      ctx.moveTo(-w / 2 + 6, h / 4);
      ctx.lineTo(w / 2 - 6, h / 4);
      ctx.stroke();
    } else if (mat === 'metal') {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      for (const [rx, ry] of [[-w / 2 + 8, -h / 2 + 8], [w / 2 - 8, -h / 2 + 8], [-w / 2 + 8, h / 2 - 8], [w / 2 - 8, h / 2 - 8]]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mat === 'stone') {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.arc(-w / 5, -h / 6, 3, 0, Math.PI * 2);
      ctx.arc(w / 4, h / 5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (mat === 'glass') {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 8, h / 2 - 8);
      ctx.lineTo(-w / 6, -h / 2 + 8);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawBody(ctx, body) {
  const s = body.shape;
  const mat = body.material;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  // Soft contact shadow under the body.
  if (!body.isStatic) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(0, (s.type === 'circle' ? s.r : 24) + 6, (s.type === 'circle' ? s.r : 30) * 0.9, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const fill = body.color;
  if (s.type === 'circle') {
    const grad = ctx.createRadialGradient(-s.r * 0.3, -s.r * 0.3, 2, 0, 0, s.r);
    grad.addColorStop(0, '#ffffff55');
    grad.addColorStop(0.25, fill);
    grad.addColorStop(1, '#00000044');
    ctx.fillStyle = mat === 'glass' ? 'rgba(191,230,239,0.55)' : grad;
    ctx.beginPath();
    ctx.arc(0, 0, s.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    const verts = s.type === 'box'
      ? [[-s.w / 2, -s.h / 2], [s.w / 2, -s.h / 2], [s.w / 2, s.h / 2], [-s.w / 2, s.h / 2]]
      : s.verts;
    ctx.beginPath();
    ctx.moveTo(verts[0][0], verts[0][1]);
    for (let i = 1; i < verts.length; i += 1) ctx.lineTo(verts[i][0], verts[i][1]);
    ctx.closePath();
    ctx.fillStyle = mat === 'glass' ? 'rgba(191,230,239,0.55)' : fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  materialTexture(ctx, body);
  // Pin marker.
  if (body.userData.pinned) {
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a6d00';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

function drawConstraints(ctx, world) {
  for (const c of world.constraints) {
    if (c.type === 'mouse') continue;
    const a = c.a;
    const pa = [a.x, a.y];
    let pb = null;
    if (c.type === 'pin') {
      pb = c.point;
      ctx.strokeStyle = '#ffd94d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.stroke();
      continue;
    }
    if (c.b) pb = [c.b.x, c.b.y];
    else if (c.bPoint) pb = c.bPoint;
    if (!pb) continue;
    if (c.type === 'spring') {
      // Coil: zig-zag between the two anchor points.
      ctx.strokeStyle = '#ffcf5c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const dx = pb[0] - pa[0];
      const dy = pb[1] - pa[1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const coils = 7;
      ctx.moveTo(pa[0], pa[1]);
      for (let i = 1; i < coils; i += 1) {
        const t = i / coils;
        const off = (i % 2 === 0 ? 1 : -1) * 7;
        ctx.lineTo(pa[0] + dx * t + nx * off, pa[1] + dy * t + ny * off);
      }
      ctx.lineTo(pb[0], pb[1]);
      ctx.stroke();
    } else if (c.type === 'rope') {
      ctx.strokeStyle = '#d8c49a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      // A slack rope sags a little.
      const mx = (pa[0] + pb[0]) / 2;
      const my = (pa[1] + pb[1]) / 2 + Math.max(0, 14 - Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) * 0.05);
      ctx.quadraticCurveTo(mx, my, pb[0], pb[1]);
      ctx.stroke();
    }
  }
}

function drawParticles(ctx, world) {
  for (const p of world.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawGhost(ctx, ghost) {
  if (!ghost) return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.translate(ghost.x, ghost.y);
  ctx.rotate(ghost.angle || 0);
  ctx.fillStyle = ghost.color || '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  if (ghost.shape === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, ghost.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    roundRect(ctx, -ghost.w / 2, -ghost.h / 2, ghost.w, ghost.h, 4);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function render(ctx, world, view) {
  const w = WORLD.width;
  const h = WORLD.height;
  ctx.save();
  if (world.shake > 0.3) {
    const s = world.shake;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    world.shake *= 0.86;
    if (world.shake < 0.3) world.shake = 0;
  }
  drawSky(ctx, w, h, world.time);
  drawGround(ctx, world);
  // Challenge basket, when the basket challenge is staged.
  if (view.challenge && view.challenge.id === 'basket' && view.challengeState) {
    const bk = view.challengeState.basket;
    if (bk) {
      ctx.strokeStyle = '#ffd94d';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(bk.x - bk.w / 2, bk.y - bk.h / 2);
      ctx.lineTo(bk.x - bk.w / 2, bk.y + bk.h / 2);
      ctx.lineTo(bk.x + bk.w / 2, bk.y + bk.h / 2);
      ctx.lineTo(bk.x + bk.w / 2, bk.y - bk.h / 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd94d';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BASKET', bk.x, bk.y - bk.h / 2 - 10);
    }
  }
  for (const b of world.bodies) {
    if (b.isStatic && b.shape.type === 'box' && b.y > WORLD.groundY) continue; // ground is drawn above
    drawBody(ctx, b);
  }
  drawConstraints(ctx, world);
  drawParticles(ctx, world);
  drawGhost(ctx, view.ghost);
  // Drag line from the mouse joint.
  if (view.dragBody && view.dragPoint) {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(view.dragBody.x, view.dragBody.y);
    ctx.lineTo(view.dragPoint[0], view.dragPoint[1]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}
