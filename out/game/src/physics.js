// Tumbleworks — the physics engine. One job: rigid bodies, collision, solving.
// Circles, boxes and convex polygons; SAT narrowphase, sequential impulses
// with friction and restitution, springs / ropes / pins, sleeping bodies,
// explosions and particles. No library: every line here is ours.

import { MATERIALS, WORLD } from './config.js';

let nextId = 1;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const dot = (ax, ay, bx, by) => ax * bx + ay * by;
const cross = (ax, ay, bx, by) => ax * by - ay * bx;

// ---------------------------------------------------------------- bodies

export function makeBody(shape, opts = {}) {
  const mat = MATERIALS[opts.material || 'wood'];
  const body = {
    id: nextId,
    shape, // { type:'circle', r } | { type:'box', w, h } | { type:'poly', verts:[[x,y]..] }
    x: opts.x || 0,
    y: opts.y || 0,
    vx: 0,
    vy: 0,
    angle: opts.angle || 0,
    av: 0, // angular velocity
    restitution: opts.restitution ?? mat.restitution,
    friction: opts.friction ?? mat.friction,
    material: opts.material || 'wood',
    color: opts.color || mat.fill,
    isStatic: !!opts.isStatic,
    sleeping: false,
    sleepTimer: 0,
    userData: opts.userData || {},
    verts: null, // world-space polygon vertices, computed per step
    aabb: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    radius: 0, // bounding radius, for broadphase
  };
  nextId += 1;
  // Mass from area x density; static bodies get infinite mass.
  let area = 0;
  if (shape.type === 'circle') area = Math.PI * shape.r * shape.r;
  else if (shape.type === 'box') area = shape.w * shape.h;
  else {
    let a = 0;
    for (let i = 0; i < shape.verts.length; i += 1) {
      const [x1, y1] = shape.verts[i];
      const [x2, y2] = shape.verts[(i + 1) % shape.verts.length];
      a += x1 * y2 - x2 * y1;
    }
    area = Math.abs(a) / 2;
  }
  const density = opts.density ?? mat.density;
  const mass = body.isStatic ? 0 : Math.max(area * density, 0.001);
  body.invMass = mass === 0 ? 0 : 1 / mass;
  // Moment of inertia: circle 0.5 m r^2, box m(w^2+h^2)/12, poly approx as box.
  let inertia = 0;
  if (shape.type === 'circle') inertia = 0.5 * mass * shape.r * shape.r;
  else if (shape.type === 'box') inertia = (mass * (shape.w * shape.w + shape.h * shape.h)) / 12;
  else {
    let maxR = 0;
    for (const [vx, vy] of shape.verts) maxR = Math.max(maxR, Math.hypot(vx, vy));
    inertia = 0.5 * mass * maxR * maxR;
  }
  body.invI = inertia === 0 ? 0 : 1 / inertia;
  body.mass = mass;
  computeDerived(body);
  return body;
}

export function computeDerived(body) {
  const s = body.shape;
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  if (s.type === 'circle') {
    body.radius = s.r;
    body.verts = null;
    body.aabb = { minX: body.x - s.r, minY: body.y - s.r, maxX: body.x + s.r, maxY: body.y + s.r };
    return;
  }
  const local = s.type === 'box'
    ? [[-s.w / 2, -s.h / 2], [s.w / 2, -s.h / 2], [s.w / 2, s.h / 2], [-s.w / 2, s.h / 2]]
    : s.verts;
  body.verts = local.map(([lx, ly]) => [body.x + lx * cos - ly * sin, body.y + lx * sin + ly * cos]);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxR = 0;
  for (const [vx, vy] of body.verts) {
    if (vx < minX) minX = vx;
    if (vy < minY) minY = vy;
    if (vx > maxX) maxX = vx;
    if (vy > maxY) maxY = vy;
    maxR = Math.max(maxR, Math.hypot(vx - body.x, vy - body.y));
  }
  body.aabb = { minX, minY, maxX, maxY };
  body.radius = maxR;
}

export function wake(body) {
  body.sleeping = false;
  body.sleepTimer = 0;
}

// ---------------------------------------------------------------- world

export function createWorld() {
  return {
    bodies: [],
    constraints: [], // { type:'spring'|'rope'|'pin'|'mouse', ... }
    particles: [],
    gravity: { x: 0, y: WORLD.gravity },
    gravityScale: 1,
    wind: 0, // px/s^2 horizontal, 0 = calm
    timeScale: 1,
    paused: false,
    shake: 0,
    time: 0,
    events: [], // impact events this frame ({ type:'impact', x, y, strength })
    stats: { steps: 0, contacts: 0 },
  };
}

export function addBody(world, body) {
  if (world.bodies.length >= WORLD.maxBodies) return null;
  world.bodies.push(body);
  return body;
}

export function removeBody(world, body) {
  const i = world.bodies.indexOf(body);
  if (i >= 0) world.bodies.splice(i, 1);
  world.constraints = world.constraints.filter(
    (c) => c.a !== body && c.b !== body,
  );
  // A body resting on the removed one would otherwise stay frozen mid-air:
  // sleeping bodies generate no contacts, so wake everything and let the
  // stack re-settle (removals are rare, so waking all is cheap).
  for (const b of world.bodies) wake(b);
}

export function bodyAt(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i -= 1) {
    const b = world.bodies[i];
    if (b.isStatic) continue;
    if (x < b.aabb.minX || x > b.aabb.maxX || y < b.aabb.minY || y > b.aabb.maxY) continue;
    if (b.shape.type === 'circle') {
      if (Math.hypot(x - b.x, y - b.y) <= b.shape.r) return b;
    } else if (pointInPoly(x, y, b.verts)) {
      return b;
    }
  }
  return null;
}

function pointInPoly(x, y, verts) {
  let inside = false;
  for (let i = 0, j = verts.length - 1; i < verts.length; j = i, i += 1) {
    const [xi, yi] = verts[i];
    const [xj, yj] = verts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ---------------------------------------------------------------- constraints

export function addSpring(world, a, b, opts = {}) {
  const c = {
    type: 'spring',
    a,
    b, // body or null for a world point
    aLocal: opts.aLocal || [0, 0],
    bLocal: opts.bLocal || [0, 0],
    bPoint: opts.bPoint || null, // world point when b is null
    rest: opts.rest ?? 60,
    stiffness: opts.stiffness ?? 0.02,
    damping: opts.damping ?? 0.02,
  };
  world.constraints.push(c);
  return c;
}

export function addRope(world, a, b, opts = {}) {
  const c = {
    type: 'rope',
    a,
    b,
    aLocal: opts.aLocal || [0, 0],
    bLocal: opts.bLocal || [0, 0],
    maxLength: opts.maxLength ?? 120,
  };
  world.constraints.push(c);
  return c;
}

export function addPin(world, body, localPoint) {
  const c = { type: 'pin', a: body, aLocal: localPoint || [0, 0], point: [body.x, body.y] };
  world.constraints.push(c);
  return c;
}

export function removeConstraint(world, c) {
  const i = world.constraints.indexOf(c);
  if (i >= 0) world.constraints.splice(i, 1);
}

function worldPoint(body, local) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  return [
    body.x + local[0] * cos - local[1] * sin,
    body.y + local[0] * sin + local[1] * cos,
  ];
}

// ---------------------------------------------------------------- particles

export function spawnParticles(world, x, y, opts = {}) {
  const count = opts.count || 14;
  const speed = opts.speed || 260;
  const colors = opts.colors || ['#ffb347', '#ff7847', '#ffe08a', '#8a8a8a'];
  const life = opts.life || 0.7;
  for (let i = 0; i < count; i += 1) {
    if (world.particles.length >= WORLD.maxParticles) return;
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    world.particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 60,
      life: life * (0.6 + Math.random() * 0.7),
      maxLife: life,
      size: 2 + Math.random() * 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      gravity: opts.gravity ?? 500,
    });
  }
}

export function explode(world, x, y, radius = 220, power = 3500) {
  world.shake = Math.min(world.shake + 14, 22);
  spawnParticles(world, x, y, { count: 42, speed: 520, life: 0.9 });
  spawnParticles(world, x, y, { count: 18, speed: 180, colors: ['#5a5a5a', '#3a3a3a', '#8a8a8a'], life: 1.4, gravity: 120 });
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    const dx = b.x - x;
    const dy = b.y - y;
    const d = Math.hypot(dx, dy);
    if (d > radius + b.radius) continue;
    wake(b);
    const fall = Math.max(0, 1 - d / (radius + b.radius));
    const f = (power * fall) / Math.max(b.mass, 1);
    const nx = d > 0.01 ? dx / d : 0;
    const ny = d > 0.01 ? dy / d : -1;
    b.vx += nx * f;
    b.vy += ny * f - 120 * fall;
    b.av += (Math.random() - 0.5) * 6 * fall;
    // Glass shatters in a blast.
    if (b.material === 'glass') shatter(world, b);
  }
}

export function shatter(world, body) {
  if (body.userData.shattered) return;
  body.userData.shattered = true;
  spawnParticles(world, body.x, body.y, {
    count: 22, speed: 300, life: 0.8,
    colors: ['#bfe6ef', '#eafaff', '#7fb8c9'],
  });
  removeBody(world, body);
}

// ---------------------------------------------------------------- collision

function aabbsOverlap(a, b) {
  return a.aabb.minX < b.aabb.maxX && a.aabb.maxX > b.aabb.minX
    && a.aabb.minY < b.aabb.maxY && a.aabb.maxY > b.aabb.minY;
}

// Axes of a polygon body (edge normals), in world space.
function polyAxes(body) {
  const axes = [];
  const v = body.verts;
  for (let i = 0; i < v.length; i += 1) {
    const [x1, y1] = v[i];
    const [x2, y2] = v[(i + 1) % v.length];
    const ex = x2 - x1;
    const ey = y2 - y1;
    const len = Math.hypot(ex, ey) || 1;
    axes.push([-ey / len, ex / len]);
  }
  return axes;
}

function projectVerts(verts, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const [x, y] of verts) {
    const d = x * ax + y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return [min, max];
}

// SAT test between two polygon bodies. Returns { axis, depth } or null.
function satPolyPoly(a, b) {
  const axes = [...polyAxes(a), ...polyAxes(b)];
  let minDepth = Infinity;
  let minAxis = null;
  for (const [ax, ay] of axes) {
    const [minA, maxA] = projectVerts(a.verts, ax, ay);
    const [minB, maxB] = projectVerts(b.verts, ax, ay);
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) return null;
    if (overlap < minDepth) {
      minDepth = overlap;
      minAxis = [ax, ay];
    }
  }
  // Face the axis from a toward b.
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dot(minAxis[0], minAxis[1], dx, dy) < 0) minAxis = [-minAxis[0], -minAxis[1]];
  return { axis: minAxis, depth: minDepth };
}

function closestPointOnPoly(cx, cy, verts) {
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < verts.length; i += 1) {
    const [x1, y1] = verts[i];
    const [x2, y2] = verts[(i + 1) % verts.length];
    const ex = x2 - x1;
    const ey = y2 - y1;
    const len2 = ex * ex + ey * ey || 1;
    let t = ((cx - x1) * ex + (cy - y1) * ey) / len2;
    t = clamp(t, 0, 1);
    const px = x1 + ex * t;
    const py = y1 + ey * t;
    const d = Math.hypot(cx - px, cy - py);
    if (d < bestD) {
      bestD = d;
      best = [px, py];
    }
  }
  return { point: best, dist: bestD };
}

// Circle vs polygon. Returns { axis, depth, point } or null.
function circlePoly(circle, poly) {
  const { point, dist } = closestPointOnPoly(circle.x, circle.y, poly.verts);
  if (dist > circle.shape.r) return null;
  let ax;
  let ay;
  let depth;
  if (dist > 0.001) {
    ax = (circle.x - point[0]) / dist;
    ay = (circle.y - point[1]) / dist;
    depth = circle.shape.r - dist;
  } else {
    // Centre inside the polygon: push out along the least-penetration axis.
    const res = satPolyPoly(
      { verts: [[circle.x - circle.shape.r, circle.y], [circle.x + circle.shape.r, circle.y], [circle.x, circle.y - circle.shape.r], [circle.x, circle.y + circle.shape.r]], x: circle.x, y: circle.y },
      poly,
    );
    if (!res) return null;
    ax = res.axis[0];
    ay = res.axis[1];
    depth = res.depth + circle.shape.r;
  }
  // Axis must point from the polygon toward the circle.
  if (dot(ax, ay, circle.x - poly.x, circle.y - poly.y) < 0) {
    ax = -ax;
    ay = -ay;
  }
  return { axis: [ax, ay], depth, point };
}

function collide(a, b) {
  // Returns a contact { a, b, nx, ny, depth, points: [[x,y]..] } or null.
  if (!aabbsOverlap(a, b)) return null;
  const aCircle = a.shape.type === 'circle';
  const bCircle = b.shape.type === 'circle';
  if (aCircle && bCircle) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const depth = a.shape.r + b.shape.r - d;
    if (depth <= 0) return null;
    const nx = d > 0.001 ? dx / d : 0;
    const ny = d > 0.001 ? dy / d : -1;
    const px = a.x + nx * a.shape.r;
    const py = a.y + ny * a.shape.r;
    return { a, b, nx, ny, depth, points: [[px, py]] };
  }
  if (aCircle) {
    const res = circlePoly(a, b);
    if (!res) return null;
    return { a, b, nx: -res.axis[0], ny: -res.axis[1], depth: res.depth, points: [res.point] };
  }
  if (bCircle) {
    const res = circlePoly(b, a);
    if (!res) return null;
    return { a, b, nx: res.axis[0], ny: res.axis[1], depth: res.depth, points: [res.point] };
  }
  const res = satPolyPoly(a, b);
  if (!res) return null;
  const manifold = contactPoints(a, b, res.axis);
  return { a, b, nx: manifold.normal[0], ny: manifold.normal[1], depth: res.depth, points: manifold.points };
}

// Contact points: Sutherland–Hodgman clipping (the Box2D approach). Find the
// reference face (most facing the SAT axis) and the incident face, clip the
// incident segment by the reference face's side planes, keep the points
// below the reference plane. Two points across a face make stacks stable;
// a single midpoint cannot resist rotation.
function mostFacingFace(body, axis) {
  const v = body.verts;
  // Signed area: > 0 means the vertices run clockwise on screen (y down).
  let area = 0;
  for (let i = 0; i < v.length; i += 1) {
    const [x1, y1] = v[i];
    const [x2, y2] = v[(i + 1) % v.length];
    area += x1 * y2 - x2 * y1;
  }
  const flip = area > 0 ? 1 : -1;
  let best = null;
  let bestDot = -Infinity;
  for (let i = 0; i < v.length; i += 1) {
    const [x1, y1] = v[i];
    const [x2, y2] = v[(i + 1) % v.length];
    const ex = x2 - x1;
    const ey = y2 - y1;
    const len = Math.hypot(ex, ey) || 1;
    // Outward normal for this winding.
    const nx = (flip * ey) / len;
    const ny = (-flip * ex) / len;
    const d = nx * axis[0] + ny * axis[1];
    if (d > bestDot) {
      bestDot = d;
      best = { v1: [x1, y1], v2: [x2, y2], normal: [nx, ny] };
    }
  }
  return best;
}

// Clip a 2-point segment to the half-plane dot(p, n) <= offset.
function clipSegment(points, nx, ny, offset) {
  if (points.length < 2) return points.slice();
  const [p1, p2] = points;
  const d1 = p1[0] * nx + p1[1] * ny - offset;
  const d2 = p2[0] * nx + p2[1] * ny - offset;
  const out = [];
  if (d1 <= 0) out.push(p1);
  if (d2 <= 0) out.push(p2);
  if (d1 * d2 < 0) {
    const t = d1 / (d1 - d2);
    out.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]);
  }
  return out;
}

function contactPoints(a, b, axis) {
  const faceA = mostFacingFace(a, axis);
  const faceB = mostFacingFace(b, [-axis[0], -axis[1]]);
  const dotA = dot(faceA.normal[0], faceA.normal[1], axis[0], axis[1]);
  const dotB = dot(faceB.normal[0], faceB.normal[1], -axis[0], -axis[1]);
  let ref;
  let inc;
  if (dotA >= dotB) {
    ref = faceA;
    inc = faceB;
  } else {
    ref = faceB;
    inc = faceA;
  }
  // Tangent along the reference face.
  const tx = ref.v2[0] - ref.v1[0];
  const ty = ref.v2[1] - ref.v1[1];
  const tlen = Math.hypot(tx, ty) || 1;
  const t = [tx / tlen, ty / tlen];
  // Clip the incident segment by the reference face's two side planes.
  let pts = clipSegment([inc.v1, inc.v2], -t[0], -t[1], -dot(ref.v1[0], ref.v1[1], t[0], t[1]));
  pts = clipSegment(pts, t[0], t[1], dot(ref.v2[0], ref.v2[1], t[0], t[1]));
  // Keep the points at or below the reference face plane.
  const n = ref.normal;
  const refOff = dot(ref.v1[0], ref.v1[1], n[0], n[1]);
  const kept = pts.filter((p) => dot(p[0], p[1], n[0], n[1]) - refOff <= 0.5);
  // The contact normal is the REFERENCE face's normal, not the raw SAT axis:
  // when the upper box has tilted a degree, the SAT axis can be one of its
  // tilted edges, and an impulse along that tilted normal shoves the box
  // sideways, which tilts it more — a single column of boxes amplifies the
  // tilt up the stack and falls over within seconds. The reference face of
  // a resting stack is the lower box's top face, so its normal stays
  // vertical and the stack stands.
  const normal = ref === faceA ? faceA.normal : [-faceB.normal[0], -faceB.normal[1]];
  if (kept.length > 0) return { points: kept.slice(0, 2), normal };
  // Fallback: midpoint of the two deepest support points along the axis.
  let bestA = a.verts[0];
  let bestB = b.verts[0];
  let maxA = -Infinity;
  let minB = Infinity;
  for (const v of a.verts) {
    const d = dot(v[0], v[1], axis[0], axis[1]);
    if (d > maxA) { maxA = d; bestA = v; }
  }
  for (const v of b.verts) {
    const d = dot(v[0], v[1], axis[0], axis[1]);
    if (d < minB) { minB = d; bestB = v; }
  }
  return {
    points: [[(bestA[0] + bestB[0]) / 2, (bestA[1] + bestB[1]) / 2]],
    normal,
  };
}

function applyImpulse(body, jx, jy, px, py) {
  if (body.invMass === 0) return;
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.av += cross(rx, ry, jx, jy) * body.invI;
}

function velocityAt(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return [body.vx - body.av * ry, body.vy + body.av * rx];
}

// Velocity solve only (normal + friction impulses). Run several iterations
// per substep. Position correction is separate and runs ONCE per substep:
// correcting from the same stale depth on every iteration over-separates
// the bodies, and the stack gains energy and jitters apart.
//
// Two-point contacts (a box face resting on another face) solve their two
// normal impulses SIMULTANEOUSLY as a 2x2 block system. Sequential
// Gauss-Seidel DIVERGES here: the points sit at the face corners, so the
// rotational coupling (r x n)^2 dominates the effective mass — solving the
// left point spins the body, which unloads the right point, which then gets
// no impulse, and the next iteration spins it harder. A single column of
// boxes amplified that spin up the stack and fell over in ~3 s. The block
// solve (Box2D's approach) has no such feedback.
function solveContactVelocity(c) {
  const { a, b, nx, ny } = c;
  const restitution = Math.min(a.restitution, b.restitution);
  const tx = -ny;
  const ty = nx;
  const mu = Math.sqrt(a.friction * b.friction);
  const pts = c.points;
  // Friction at one point, clamped by that point's normal impulse.
  const solveFriction = (px, py, jn) => {
    if (jn <= 0) return;
    const [avx, avy] = velocityAt(a, px, py);
    const [bvx, bvy] = velocityAt(b, px, py);
    const vt = (bvx - avx) * tx + (bvy - avy) * ty;
    const raCt = cross(px - a.x, py - a.y, tx, ty);
    const rbCt = cross(px - b.x, py - b.y, tx, ty);
    const kt = a.invMass + b.invMass + a.invI * raCt * raCt + b.invI * rbCt * rbCt;
    if (kt === 0) return;
    let jt = clamp(-vt / kt, -mu * jn, mu * jn);
    applyImpulse(a, -jt * tx, -jt * ty, px, py);
    applyImpulse(b, jt * tx, jt * ty, px, py);
  };
  if (pts.length === 2) {
    const [p1, p2] = pts;
    // Relative normal velocities at both points.
    const vn = pts.map(([px, py]) => {
      const [avx, avy] = velocityAt(a, px, py);
      const [bvx, bvy] = velocityAt(b, px, py);
      return (bvx - avx) * nx + (bvy - avy) * ny;
    });
    // 2x2 effective-mass matrix: K[i][j] couples point i to point j
    // through linear + rotational inertia.
    const K = [[0, 0], [0, 0]];
    for (let i = 0; i < 2; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        const [pix, piy] = pts[i];
        const [pjx, pjy] = pts[j];
        const rai = cross(pix - a.x, piy - a.y, nx, ny);
        const raj = cross(pjx - a.x, pjy - a.y, nx, ny);
        const rbi = cross(pix - b.x, piy - b.y, nx, ny);
        const rbj = cross(pjx - b.x, pjy - b.y, nx, ny);
        K[i][j] = a.invMass + b.invMass + a.invI * rai * raj + b.invI * rbi * rbj;
      }
    }
    // Restitution target: bounce only when coming together fast.
    const bias = vn.map((v) => (v < -60 ? -restitution * v : 0));
    const rhs = [bias[0] - vn[0], bias[1] - vn[1]];
    const det = K[0][0] * K[1][1] - K[0][1] * K[1][0];
    let j1 = 0;
    let j2 = 0;
    if (Math.abs(det) > 1e-9) {
      j1 = (K[1][1] * rhs[0] - K[0][1] * rhs[1]) / det;
      j2 = (-K[1][0] * rhs[0] + K[0][0] * rhs[1]) / det;
    }
    // Impulses cannot pull: if one goes negative, drop it and re-solve the
    // other as a single point.
    if (j1 < 0 && j2 < 0) {
      j1 = 0;
      j2 = 0;
    } else if (j1 < 0) {
      j1 = 0;
      j2 = K[1][1] > 0 ? Math.max(0, rhs[1] / K[1][1]) : 0;
    } else if (j2 < 0) {
      j2 = 0;
      j1 = K[0][0] > 0 ? Math.max(0, rhs[0] / K[0][0]) : 0;
    }
    applyImpulse(a, -j1 * nx, -j1 * ny, p1[0], p1[1]);
    applyImpulse(b, j1 * nx, j1 * ny, p1[0], p1[1]);
    applyImpulse(a, -j2 * nx, -j2 * ny, p2[0], p2[1]);
    applyImpulse(b, j2 * nx, j2 * ny, p2[0], p2[1]);
    solveFriction(p1[0], p1[1], j1);
    solveFriction(p2[0], p2[1], j2);
    return;
  }
  for (const [px, py] of pts) {
    const [avx, avy] = velocityAt(a, px, py);
    const [bvx, bvy] = velocityAt(b, px, py);
    const rvx = bvx - avx;
    const rvy = bvy - avy;
    const vn = rvx * nx + rvy * ny;
    // Restitution: only when the bodies are actually coming together fast.
    const bias = vn < -60 ? -restitution * vn : 0;
    const raX = px - a.x;
    const raY = py - a.y;
    const rbX = px - b.x;
    const rbY = py - b.y;
    const raCn = cross(raX, raY, nx, ny);
    const rbCn = cross(rbX, rbY, nx, ny);
    const kn = a.invMass + b.invMass + a.invI * raCn * raCn + b.invI * rbCn * rbCn;
    if (kn === 0) continue;
    let jn = (-(vn - bias)) / kn;
    if (jn < 0) jn = 0;
    applyImpulse(a, -jn * nx, -jn * ny, px, py);
    applyImpulse(b, jn * nx, jn * ny, px, py);
    solveFriction(px, py, jn);
  }
}

// Positional correction (Baumgarte with slop) so stacks do not sink.
// Runs once per substep, after the velocity iterations.
function solveContactPosition(c) {
  const { a, b } = c;
  const percent = 0.8;
  const slop = 0.5;
  const corr = (Math.max(c.depth - slop, 0) / (a.invMass + b.invMass)) * percent;
  if (corr > 0) {
    a.x -= c.nx * corr * a.invMass;
    a.y -= c.ny * corr * a.invMass;
    b.x += c.nx * corr * b.invMass;
    b.y += c.ny * corr * b.invMass;
    computeDerived(a);
    computeDerived(b);
  }
}

function solveConstraint(world, c, dt, useBias = true) {
  if (c.type === 'pin') {
    // A pin fixes one point of a body to a world anchor. Solve it as a
    // proper 2-DOF impulse constraint (Box2D-style): build the 2x2 effective
    // mass matrix at the pinned point, including the rotational term, and
    // apply the impulse that zeroes the point velocity plus a Baumgarte
    // bias that drives the positional error to zero. The old code snapped
    // the body by translation and killed point velocity with an ad-hoc
    // mass*0.5 impulse that ignored rotation: with TWO pins on one body
    // the snaps fought, the impulses injected energy, and the body went
    // NaN within ~2 s. This version is stable with any number of pins.
    // The bias is applied on the main pass only: extra Gauss-Seidel passes
    // re-solve the same positional error (the position has not moved yet),
    // so re-applying the bias there triples the correction and blows up.
    const b = c.a;
    const p = worldPoint(b, c.aLocal);
    const rx = p[0] - b.x;
    const ry = p[1] - b.y;
    const [vx, vy] = velocityAt(b, p[0], p[1]);
    const beta = 0.2;
    const bx = useBias ? (c.point[0] - p[0]) * (beta / dt) : 0;
    const by = useBias ? (c.point[1] - p[1]) * (beta / dt) : 0;
    const rhsX = -(vx + bx);
    const rhsY = -(vy + by);
    const k11 = b.invMass + b.invI * ry * ry;
    const k12 = -b.invI * rx * ry;
    const k22 = b.invMass + b.invI * rx * rx;
    const det = k11 * k22 - k12 * k12;
    if (Math.abs(det) < 1e-9) return;
    const lx = (k22 * rhsX - k12 * rhsY) / det;
    const ly = (-k12 * rhsX + k11 * rhsY) / det;
    applyImpulse(b, lx, ly, p[0], p[1]);
    return;
  }
  const pa = worldPoint(c.a, c.aLocal);
  let pb;
  if (c.type === 'spring' && c.b === null) pb = c.bPoint;
  else pb = worldPoint(c.b, c.bLocal);
  const dx = pb[0] - pa[0];
  const dy = pb[1] - pa[1];
  const dist = Math.hypot(dx, dy) || 0.001;
  if (c.type === 'rope') {
    if (dist <= c.maxLength) return;
    // Pull the two anchor points together along the rope.
    const nx = dx / dist;
    const ny = dy / dist;
    const excess = dist - c.maxLength;
    const totalInv = c.a.invMass + (c.b ? c.b.invMass : 0);
    if (totalInv === 0) return;
    const moveA = (excess * c.a.invMass) / totalInv;
    const moveB = (excess * (c.b ? c.b.invMass : 0)) / totalInv;
    c.a.x += nx * moveA;
    c.a.y += ny * moveA;
    if (c.b) {
      c.b.x -= nx * moveB;
      c.b.y -= ny * moveB;
    }
    computeDerived(c.a);
    if (c.b) computeDerived(c.b);
    return;
  }
  // Spring: Hooke force with damping, applied as an impulse.
  const nx = dx / dist;
  const ny = dy / dist;
  const stretch = dist - c.rest;
  const [avx, avy] = velocityAt(c.a, pa[0], pa[1]);
  const bVel = c.b ? velocityAt(c.b, pb[0], pb[1]) : [0, 0];
  const rel = (bVel[0] - avx) * nx + (bVel[1] - avy) * ny;
  const f = c.stiffness * stretch * 1000 - c.damping * rel * 10;
  const jx = nx * f * dt;
  const jy = ny * f * dt;
  applyImpulse(c.a, jx, jy, pa[0], pa[1]);
  if (c.b) applyImpulse(c.b, -jx, -jy, pb[0], pb[1]);
}

function stepParticles(world, dt) {
  for (let i = world.particles.length - 1; i >= 0; i -= 1) {
    const p = world.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      world.particles.splice(i, 1);
      continue;
    }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

function updateSleep(world) {
  for (const b of world.bodies) {
    if (b.isStatic || b.sleeping) continue;
    // A resting stack jitters at ~6-10 px/s while the solver fights gravity
    // each substep, so the threshold must sit above that jitter or stacks
    // never sleep and their tiny residual torque drifts them apart.
    const speed2 = b.vx * b.vx + b.vy * b.vy + b.av * b.av * 400;
    if (speed2 < 200) {
      b.sleepTimer += 1;
      if (b.sleepTimer > 30) {
        b.sleeping = true;
        b.vx = 0;
        b.vy = 0;
        b.av = 0;
      }
    } else {
      b.sleepTimer = 0;
    }
  }
}

function stepOnce(world, dt) {
  const g = world.gravity.y * world.gravityScale;
  const gx = world.gravity.x * world.gravityScale;
  // Integrate.
  for (const b of world.bodies) {
    if (b.isStatic || b.sleeping) continue;
    if (b.material === 'balloon') {
      // Balloons rise: buoyancy beats gravity, with a gentle wobble.
      b.vy += (g * -0.55 + Math.sin(world.time * 2 + b.id) * 12) * dt;
      b.vx += world.wind * 0.4 * dt;
    } else {
      b.vy += g * dt;
      b.vx += (gx + world.wind) * dt;
    }
    // Light air drag keeps fast bodies sane; cap speed so nothing tunnels.
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 2600) {
      b.vx = (b.vx / sp) * 2600;
      b.vy = (b.vy / sp) * 2600;
    }
    b.vx *= 0.999;
    b.vy *= 0.999;
    b.av *= 0.995;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.av * dt;
    computeDerived(b);
  }
  // Bomb fuses.
  for (const b of [...world.bodies]) {
    if (b.material !== 'bomb' || b.userData.fuse == null) continue;
    b.userData.fuse -= dt;
    if (b.userData.fuse <= 0) {
      const { x, y } = b;
      removeBody(world, b);
      explode(world, x, y, 240, 3500);
    }
  }
  // Broadphase + narrowphase.
  const bodies = world.bodies;
  const contacts = [];
  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      const a = bodies[i];
      const b = bodies[j];
      if (a.isStatic && b.isStatic) continue;
      if (a.sleeping && b.sleeping) continue;
      // A fast body can tunnel: skip pairs far apart by bounding radius.
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (Math.abs(dx) > a.radius + b.radius + 4 || Math.abs(dy) > a.radius + b.radius + 4) continue;
      const c = collide(a, b);
      if (c) {
        contacts.push(c);
        // Wake a sleeping body only when the other body is a moving dynamic
        // body. Static bodies (ground, ledges) must NOT wake sleepers, or
        // nothing resting on the ground ever stays asleep.
        const wakeIf = (s, o) => {
          if (s.isStatic || !s.sleeping || o.isStatic || o.sleeping) return;
          if (Math.abs(o.vx) + Math.abs(o.vy) + Math.abs(o.av) * 20 > 50) wake(s);
        };
        wakeIf(a, b);
        wakeIf(b, a);
      }
    }
  }
  world.stats.contacts = contacts.length;
  // Solve: 6 iterations of velocity impulses, then one positional pass.
  for (let it = 0; it < 6; it += 1) {
    for (const c of contacts) solveContactVelocity(c);
  }
  for (const c of contacts) solveContactPosition(c);
  for (const c of [...world.constraints]) solveConstraint(world, c, dt);
  // Pins on the same body need extra Gauss-Seidel passes to converge (one
  // pin's solve disturbs the other). Springs and ropes run once only.
  // The extra passes are velocity-only (no bias) — see solveConstraint.
  for (let it = 0; it < 2; it += 1) {
    for (const c of [...world.constraints]) {
      if (c.type === 'pin') solveConstraint(world, c, dt, false);
    }
  }
  // Hard impacts shatter glass and pop balloons; report big hits for sound.
  for (const c of contacts) {
    const [avx, avy] = velocityAt(c.a, c.points[0][0], c.points[0][1]);
    const [bvx, bvy] = velocityAt(c.b, c.points[0][0], c.points[0][1]);
    const impact = Math.abs((bvx - avx) * c.nx + (bvy - avy) * c.ny);
    if (impact > 250) {
      world.events.push({
        type: 'impact',
        x: c.points[0][0],
        y: c.points[0][1],
        strength: Math.min(1, impact / 1200),
      });
    }
    if (impact > 500) {
      if (c.a.material === 'glass') shatter(world, c.a);
      if (c.b.material === 'glass') shatter(world, c.b);
      if (c.a.material === 'balloon' || c.b.material === 'balloon') {
        const balloon = c.a.material === 'balloon' ? c.a : c.b;
        spawnParticles(world, balloon.x, balloon.y, {
          count: 12, speed: 200, life: 0.6,
          colors: ['#e86aa0', '#ff9ec4', '#ffffff'],
        });
        removeBody(world, balloon);
      }
      if (c.a.material === 'bomb' && impact > 700) {
        const { x, y } = c.a;
        removeBody(world, c.a);
        explode(world, x, y, 240, 3500);
      }
      if (c.b.material === 'bomb' && impact > 700) {
        const { x, y } = c.b;
        removeBody(world, c.b);
        explode(world, x, y, 240, 3500);
      }
    }
  }
  updateSleep(world);
  stepParticles(world, dt);
  world.stats.steps += 1;
}

export function stepWorld(world, dt) {
  if (world.paused) return;
  world.events.length = 0; // fresh impact events for this frame
  const scaled = dt * world.timeScale;
  const step = 1 / 120;
  let acc = scaled;
  let guard = 0;
  while (acc >= step && guard < 8) {
    stepOnce(world, step);
    world.time += step;
    acc -= step;
    guard += 1;
  }
}
