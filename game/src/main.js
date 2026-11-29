// Tumbleworks — the game itself. One job: wire everything together.
// Game loop, title screen, toolbar and challenge UI, keyboard shortcuts,
// deterministic screenshot staging (?shot=cover|collapse|flight|build) and
// a scripted self-test (?selftest=1) that proves the physics works.

import { CHALLENGES, TOOLS, WORLD } from './config.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import {
  addBody, addPin, addSpring, createWorld, explode, makeBody, removeBody, stepWorld, wake,
} from './physics.js';
import { render } from './render.js';
import { createTools } from './tools.js';
import {
  buildDemoScene, challengeById, checkChallenge, clearDynamic,
  createGameWorld, setupChallenge, spawnBall, spawnBomb, spawnBox, spawnPlank,
} from './world.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const audio = createAudio();
const world = createGameWorld();
const tools = createTools(world, audio);

// ------------------------------------------------------------------ state

const state = {
  mode: 'title', // 'title' | 'playing'
  challenge: null, // challenge def
  challengeState: null,
  doneChallenges: new Set(),
  gravityScale: 1,
  timeScale: 1,
  wind: 0,
  paused: false,
  startedAt: performance.now(),
};

const view = {
  ghost: null,
  dragBody: null,
  dragPoint: null,
  challenge: null,
  challengeState: null,
};

function setTool(id) {
  tools.select(id);
  document.querySelectorAll('#toolbar button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === id);
  });
  const def = TOOLS.find((t) => t.id === id);
  const hint = document.getElementById('hint');
  if (hint && def) hint.textContent = `${def.label} — ${def.hint}`;
}

function buildToolbar() {
  const bar = document.getElementById('toolbar');
  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.dataset.tool = t.id;
    b.textContent = `${t.label}`;
    b.title = `${t.label} [${t.key}] — ${t.hint}`;
    b.addEventListener('click', () => {
      audio.ensure();
      setTool(t.id);
    });
    bar.appendChild(b);
  }
  setTool('grab');
}

function buildChallenges() {
  const list = document.getElementById('challenge-list');
  for (const c of CHALLENGES) {
    const row = document.createElement('div');
    row.className = 'challenge';
    row.id = `challenge-${c.id}`;
    row.innerHTML = `<b>${c.name}</b><span>${c.desc}</span><button>Play</button>`;
    row.querySelector('button').addEventListener('click', () => {
      audio.ensure();
      startChallenge(c.id);
    });
    list.appendChild(row);
  }
}

function startChallenge(id) {
  const def = challengeById(id);
  if (!def) return;
  state.challenge = def;
  state.challengeState = setupChallenge(world, id);
  view.challenge = def;
  view.challengeState = state.challengeState;
  state.mode = 'playing';
  document.getElementById('title-screen').classList.add('hidden');
  document.getElementById('win-banner').classList.add('hidden');
  const banner = document.getElementById('challenge-banner');
  banner.textContent = `${def.name} — ${def.desc}`;
  banner.classList.remove('hidden');
  setTool(id === 'bridge' ? 'plank' : 'grab');
  updateChallengeList();
}

function updateChallengeList() {
  for (const c of CHALLENGES) {
    const row = document.getElementById(`challenge-${c.id}`);
    if (!row) continue;
    row.classList.toggle('done', state.doneChallenges.has(c.id));
    row.classList.toggle('active', state.challenge && state.challenge.id === c.id);
  }
}

function winChallenge() {
  const def = state.challenge;
  if (!def) return;
  state.doneChallenges.add(def.id);
  const banner = document.getElementById('win-banner');
  banner.textContent = `★ ${def.win} ★`;
  banner.classList.remove('hidden');
  audio.win();
  // Confetti burst.
  for (let i = 0; i < 60; i += 1) {
    world.particles.push({
      x: 300 + Math.random() * 680,
      y: 120 + Math.random() * 80,
      vx: (Math.random() - 0.5) * 260,
      vy: 40 + Math.random() * 120,
      life: 1.6, maxLife: 1.6,
      size: 3 + Math.random() * 4,
      color: ['#ffd94d', '#ff6b6b', '#6bcBff', '#7be495', '#ff9ec4'][i % 5],
      gravity: 320,
    });
  }
  updateChallengeList();
  setTimeout(() => banner.classList.add('hidden'), 4000);
}

// ------------------------------------------------------------------ input

const input = createInput(canvas, {
  onDown(x, y) {
    audio.ensure();
    if (state.mode === 'title') return;
    tools.onDown(x, y);
    view.dragBody = tools.dragBody;
    view.dragPoint = tools.dragPoint;
  },
  onMove(x, y, down) {
    tools.onMove(x, y, down);
    view.ghost = tools.ghost;
    view.dragBody = tools.dragBody;
    view.dragPoint = tools.dragPoint;
  },
  onUp(x, y) {
    tools.onUp(x, y);
    view.ghost = tools.ghost;
    view.dragBody = tools.dragBody;
    view.dragPoint = tools.dragPoint;
  },
  onKey(key) {
    if (key === ' ') { togglePause(); return; }
    if (key === 'g') { flipGravity(); return; }
    if (key === 'r') { resetScene(); return; }
    if (key === 'c') { clearScene(); return; }
    if (key === 'f') { freezeAll(); return; }
    if (key === 'm') { toggleMute(); return; }
    if (key === 'd') { demoScene(); return; }
    if (key === 'h') {
      document.getElementById('help').classList.toggle('hidden');
      return;
    }
    if (key === '+' || key === '=') { setTimeScale(state.timeScale + 0.25); return; }
    if (key === '-') { setTimeScale(state.timeScale - 0.25); return; }
    const tool = TOOLS.find((t) => t.key === key);
    if (tool) setTool(tool.id);
  },
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Shift') window.__shiftDown = true;
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') window.__shiftDown = false;
});

function togglePause() {
  state.paused = !state.paused;
  world.paused = state.paused;
  document.getElementById('pause-btn').textContent = state.paused ? '▶ Resume' : '⏸ Pause';
}

function flipGravity() {
  state.gravityScale *= -1;
  world.gravity.y = WORLD.gravity * state.gravityScale;
  for (const b of world.bodies) if (!b.isStatic) wake(b);
  document.getElementById('gravity-btn').textContent = state.gravityScale < 0 ? '⬆ Gravity up' : '⬇ Gravity down';
}

function resetScene() {
  buildDemoScene(world, 7);
  state.challenge = null;
  state.challengeState = null;
  view.challenge = null;
  view.challengeState = null;
  document.getElementById('challenge-banner').classList.add('hidden');
  updateChallengeList();
}

function clearScene() {
  clearDynamic(world);
  state.challenge = null;
  state.challengeState = null;
  view.challenge = null;
  view.challengeState = null;
  document.getElementById('challenge-banner').classList.add('hidden');
  updateChallengeList();
}

function demoScene() {
  buildDemoScene(world, Math.floor(Math.random() * 1000));
  state.challenge = null;
  state.challengeState = null;
  view.challenge = null;
  view.challengeState = null;
  document.getElementById('challenge-banner').classList.add('hidden');
  updateChallengeList();
}

function freezeAll() {
  const anyAwake = world.bodies.some((b) => !b.isStatic && !b.sleeping);
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    if (anyAwake) {
      b.sleeping = true;
      b.vx = 0;
      b.vy = 0;
      b.av = 0;
    } else {
      wake(b);
    }
  }
}

function toggleMute() {
  const muted = audio.toggleMute();
  document.getElementById('mute-btn').textContent = muted ? '🔇 Muted' : '🔊 Sound';
}

function setTimeScale(v) {
  state.timeScale = Math.max(0.25, Math.min(2, v));
  world.timeScale = state.timeScale;
  document.getElementById('speed-btn').textContent = `⏱ ${state.timeScale.toFixed(2)}×`;
}

function toggleWind() {
  state.wind = state.wind === 0 ? 260 : 0;
  world.wind = state.wind;
  document.getElementById('wind-btn').textContent = state.wind ? '💨 Wind on' : '💨 Wind off';
}

// ------------------------------------------------------------------ buttons

function wireButtons() {
  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => { audio.ensure(); fn(); });
  };
  bind('pause-btn', togglePause);
  bind('gravity-btn', flipGravity);
  bind('wind-btn', toggleWind);
  bind('speed-btn', () => setTimeScale(state.timeScale >= 2 ? 0.25 : state.timeScale + 0.25));
  bind('mute-btn', toggleMute);
  bind('demo-btn', demoScene);
  bind('reset-btn', resetScene);
  bind('clear-btn', clearScene);
  bind('start-btn', () => {
    audio.ensure();
    state.mode = 'playing';
    document.getElementById('title-screen').classList.add('hidden');
  });
  bind('help-btn', () => document.getElementById('help').classList.toggle('hidden'));
  bind('close-help', () => document.getElementById('help').classList.add('hidden'));
}

// ------------------------------------------------------------------ HUD

let lastHud = 0;
function updateHud(now) {
  if (now - lastHud < 150) return;
  lastHud = now;
  const bodies = world.bodies.filter((b) => !b.isStatic).length;
  const el = document.getElementById('stats');
  if (el) el.textContent = `Bodies ${bodies} · ${state.paused ? 'Paused' : `${state.timeScale.toFixed(2)}×`} · Gravity ${state.gravityScale > 0 ? 'down' : 'up'}${state.wind ? ' · Wind' : ''}`;
}

// ------------------------------------------------------------------ loop

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  tools.update();
  if (state.mode !== 'title' || true) stepWorld(world, dt);
  // Impact sounds + dust from the physics events.
  for (const ev of world.events || []) {
    if (ev.type === 'impact') {
      audio.thud(ev.strength);
      if (ev.strength > 0.55) {
        for (let i = 0; i < 6; i += 1) {
          world.particles.push({
            x: ev.x, y: ev.y,
            vx: (Math.random() - 0.5) * 120, vy: -20 - Math.random() * 60,
            life: 0.4, maxLife: 0.4, size: 2 + Math.random() * 3,
            color: '#cbb98f', gravity: 300,
          });
        }
      }
    }
  }
  if (world.events) world.events.length = 0;
  if (state.challengeState && checkChallenge(world, state.challengeState, dt)) {
    winChallenge();
  }
  render(ctx, world, view);
  updateHud(now);
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ shots

// Step the world for a whole number of seconds: stepWorld caps how many
// fixed steps one call runs, so long stretches go through this loop.
function sim(w, seconds) {
  const step = 1 / 60;
  for (let t = 0; t < seconds; t += step) stepWorld(w, step);
}

// Deterministic scenes for screenshots: ?shot=cover|collapse|flight|build
function stageShot(kind, seed) {
  const g = WORLD.groundY;
  if (kind === 'cover') {
    buildDemoScene(world, seed);
    sim(world, 3.0);
  } else if (kind === 'collapse') {
    buildDemoScene(world, seed);
    sim(world, 1.2);
    explode(world, 300, g - 200, 260, 3500);
    sim(world, 0.55);
  } else if (kind === 'flight') {
    clearDynamic(world);
    const ramp = makeBody({ type: 'box', w: 260, h: 18 }, { x: 480, y: 620, material: 'metal', angle: -0.4 });
    addBody(world, ramp);
    addPin(world, ramp, [-120, 0]);
    addPin(world, ramp, [120, 0]);
    const ball = spawnBall(world, 380, 500, 30, 'metal');
    if (ball) {
      ball.vx = 620;
      ball.vy = -560;
    }
    spawnBox(world, 820, g - 23, 46, 'wood');
    spawnBox(world, 760, g - 23, 46, 'stone');
    spawnBall(world, 700, g - 30, 26, 'rubber');
    sim(world, 0.55);
  } else if (kind === 'build') {
    const st = setupChallenge(world, 'bridge');
    state.challenge = challengeById('bridge');
    state.challengeState = st;
    view.challenge = state.challenge;
    view.challengeState = st;
    // Player-style planks spanning the whole pit, bank to bank.
    spawnPlank(world, 840, g - 10, 1140, g - 14);
    spawnPlank(world, 860, g - 28, 1120, g - 24);
    spawnBall(world, 700, 300, 26, 'rubber');
    sim(world, 0.4);
  }
  world.paused = true;
  state.mode = 'playing';
  document.getElementById('title-screen').classList.add('hidden');
  document.title = 'READY';
}

// ------------------------------------------------------------------ self-test

function selfTest() {
  const results = [];
  const ok = (name, cond) => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}`);
  const fresh = () => {
    const w = createGameWorld();
    return w;
  };
  // 1. A ball falls.
  {
    const w = fresh();
    const b = spawnBall(w, 640, 100, 30, 'rubber');
    sim(w, 1.0);
    ok('ball falls under gravity', b && b.y > 300 && Number.isFinite(b.y));
  }
  // 2. A stack stands still.
  {
    const w = fresh();
    const g = WORLD.groundY;
    const boxes = [];
    for (let i = 0; i < 3; i += 1) boxes.push(spawnBox(w, 640, g - 23 - i * 47, 46, 'wood'));
    sim(w, 2.0);
    const tops = boxes.map((b) => b.y);
    ok('stack stays stacked', boxes.every((b) => Number.isFinite(b.x) && Number.isFinite(b.y))
      && Math.abs(tops[0] - (g - 23)) < 12 && Math.abs(tops[2] - (g - 23 - 94)) < 16);
  }
  // 3. An explosion pushes bodies.
  {
    const w = fresh();
    const b = spawnBox(w, 640, 500, 46, 'wood');
    const before = Math.hypot(b.vx, b.vy);
    explode(w, 640, 500, 240, 100000);
    sim(w, 0.2);
    ok('explosion moves bodies', Math.hypot(b.vx, b.vy) > before + 50);
  }
  // 4. A spring pulls two bodies together.
  {
    const w = fresh();
    const a = spawnBox(w, 400, 300, 40, 'wood');
    const b = spawnBox(w, 700, 300, 40, 'wood');
    addSpring(w, a, b, { rest: 60, stiffness: 0.05, damping: 0.02 });
    const d0 = Math.hypot(b.x - a.x, b.y - a.y);
    sim(w, 1.0);
    const d1 = Math.hypot(b.x - a.x, b.y - a.y);
    ok('spring pulls bodies together', d1 < d0 - 20);
  }
  // 5. No NaN after a busy demo scene.
  {
    const w = fresh();
    buildDemoScene(w, 7);
    sim(w, 4.0);
    const bad = w.bodies.some((b) => !Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.vx));
    ok('demo scene stays finite', !bad);
  }
  // 6. A plank spans the pit and holds weight (bridge sanity).
  {
    const w = fresh();
    const g = WORLD.groundY;
    const p = spawnPlank(w, WORLD.pitX - 20, g - 8, WORLD.pitX + WORLD.pitWidth + 20, g - 8);
    const ball = spawnBall(w, WORLD.pitX + WORLD.pitWidth / 2, g - 120, 24, 'metal');
    sim(w, 1.5);
    ok('plank holds a ball over the pit', ball && ball.y < g - 20 && Number.isFinite(ball.y));
  }
  const div = document.getElementById('selftest');
  if (div) div.textContent = results.join(' | ');
  document.title = `SELFTEST ${results.every((r) => r.startsWith('PASS')) ? 'PASS' : 'FAIL'}`;
  return results;
}

// ------------------------------------------------------------------ boot

window.addEventListener('error', (e) => {
  const el = document.getElementById('errors');
  if (el) el.textContent = `JS error: ${e.message}`;
});

buildToolbar();
buildChallenges();
wireButtons();
buildDemoScene(world, 7);

const shot = params.get('shot');
if (params.get('selftest') === '1') {
  selfTest();
} else if (shot) {
  stageShot(shot, Number(params.get('seed') || 7));
}

requestAnimationFrame(frame);
