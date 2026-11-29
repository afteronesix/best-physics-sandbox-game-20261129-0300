// Tumbleworks — the world: ground, spawners, demo scenes and challenges.
// One job: everything that puts bodies into the physics world and knows
// what "winning" a challenge means.

import { CHALLENGES, MATERIALS, SPAWN_SIZES, WORLD } from './config.js';
import { mulberry32, range } from './random.js';
import {
  addBody, addPin, addRope, addSpring, createWorld, makeBody, removeBody,
} from './physics.js';

export function createGameWorld() {
  const world = createWorld();
  buildGround(world);
  return world;
}

function staticBox(world, x, y, w, h, material = 'stone') {
  const b = makeBody({ type: 'box', w, h }, { x, y, material, isStatic: true });
  return addBody(world, b);
}

export function buildGround(world) {
  const g = WORLD.groundY;
  // Left ground (before the pit) and right ground (after it).
  staticBox(world, WORLD.pitX / 2, g + 40, WORLD.pitX, 80);
  staticBox(world, WORLD.pitX + WORLD.pitWidth + (WORLD.width - WORLD.pitX - WORLD.pitWidth) / 2,
    g + 40, WORLD.width - WORLD.pitX - WORLD.pitWidth, 80);
  // Pit floor, lower down, so dropped things can be fished out.
  staticBox(world, WORLD.pitX + WORLD.pitWidth / 2, g + WORLD.pitDepth + 20, WORLD.pitWidth, 40);
  // Side walls keep everything on screen.
  staticBox(world, -20, WORLD.height / 2, 40, WORLD.height);
  staticBox(world, WORLD.width + 20, WORLD.height / 2, 40, WORLD.height);
  // A ledge on the left and a platform on the right for building on.
  // The ledge ends at x=210 so it never overlaps the demo tower (whose
  // leftmost crate starts at x=229).
  staticBox(world, 130, 560, 160, 24);
  staticBox(world, 1150, 480, 200, 24);
}

function spawn(world, shape, opts) {
  const body = makeBody(shape, opts);
  return addBody(world, body);
}

export function spawnBall(world, x, y, r = 30, material = 'rubber') {
  return spawn(world, { type: 'circle', r }, { x, y, material });
}

export function spawnBox(world, x, y, size = 46, material = 'wood', angle = 0) {
  return spawn(world, { type: 'box', w: size, h: size }, { x, y, material, angle });
}

export function spawnPlank(world, x1, y1, x2, y2, material = 'wood') {
  const len = Math.max(30, Math.hypot(x2 - x1, y2 - y1));
  const angle = Math.atan2(y2 - y1, x2 - x1);
  return spawn(world, { type: 'box', w: len, h: 16 }, {
    x: (x1 + x2) / 2, y: (y1 + y2) / 2, material, angle,
  });
}

export function spawnWheel(world, x, y, r = 30) {
  const b = spawn(world, { type: 'circle', r }, { x, y, material: 'rubber' });
  if (b) {
    b.friction = 0.95;
    b.userData.wheel = true;
  }
  return b;
}

export function spawnBomb(world, x, y) {
  const b = spawn(world, { type: 'circle', r: 24 }, { x, y, material: 'bomb' });
  if (b) b.userData.fuse = 3;
  return b;
}

export function spawnBalloon(world, x, y) {
  const b = spawn(world, { type: 'circle', r: 26 }, { x, y, material: 'balloon' });
  return b;
}

export function spawnGlass(world, x, y, size = 40) {
  return spawn(world, { type: 'box', w: size, h: size }, { x, y, material: 'glass' });
}

export function clearDynamic(world) {
  for (const b of [...world.bodies]) {
    if (!b.isStatic) removeBody(world, b);
  }
  world.constraints = [];
  world.particles = [];
}

// ---------------------------------------------------------------- demo scene

// A lively attract-mode scene: a tower, a domino run, a ramp with a ball,
// a hanging balloon and a rope bridge. Used on the title screen and by the
// "Demo" button.
export function buildDemoScene(world, seed = 7) {
  clearDynamic(world);
  const rng = mulberry32(seed);
  const g = WORLD.groundY;
  // Crate tower, left of centre: 3 boxes per row, every row aligned, so each
  // box sits squarely on the box below it. (Alternating 3-2 rows looks like
  // a brick wall but leaves the outer boxes of the 3-rows supported on only
  // half their width — they tip off within a second.)
  for (let row = 0; row < 4; row += 1) {
    const y = g - 23 - row * 47;
    for (let i = 0; i < 3; i += 1) {
      spawnBox(world, 300 + (i - 1) * 48, y, 46, row % 2 === 0 ? 'wood' : 'stone');
    }
  }
  // Domino run across the middle.
  for (let i = 0; i < 9; i += 1) {
    spawn(world, { type: 'box', w: 12, h: 52 }, {
      x: 520 + i * 34, y: g - 26, material: 'wood', angle: 0.02,
    });
  }
  // Ramp with a steel ball ready to roll: pinned at BOTH ends so it holds
  // its slope (one centre pin lets it spin like a propeller under the ball)
  // and sloping down to the right, so the ball rolls toward the pit.
  const ramp = spawn(world, { type: 'box', w: 200, h: 18 }, {
    x: 700, y: 600, material: 'metal', angle: 0.35, isStatic: false,
  });
  if (ramp) {
    addPin(world, ramp, [-90, 0]);
    addPin(world, ramp, [90, 0]);
  }
  spawnBall(world, 620, 480, 28, 'metal');
  // A balloon tied to a crate.
  const crate = spawnBox(world, 1080, g - 23, 46, 'wood');
  const balloon = spawnBalloon(world, 1080, g - 160);
  if (crate && balloon) addRope(world, balloon, crate, { maxLength: 130 });
  // A few scattered balls and a wheel.
  spawnBall(world, 180, 300, 30, 'rubber');
  spawnBall(world, 420, 200, 22, 'ice');
  spawnWheel(world, 900, g - 30, 32);
  spawnGlass(world, 960, g - 20, 40);
  // A spring-linked pair, gently bobbing.
  const a = spawnBox(world, 760, 380, 40, 'wood');
  const b = spawnBox(world, 850, 380, 40, 'wood');
  if (a && b) addSpring(world, a, b, { rest: 90, stiffness: 0.03, damping: 0.03 });
  return rng;
}

// ---------------------------------------------------------------- challenges

export function setupChallenge(world, challengeId) {
  clearDynamic(world);
  const g = WORLD.groundY;
  const state = { id: challengeId, startedAt: world.time, won: false, timer: 0 };
  if (challengeId === 'bridge') {
    // A steel ball waits on a ramp left of the pit; the player spans it.
    // The ramp slopes down to the right and is pinned at both ends, so the
    // ball rolls toward the pit instead of off the back.
    const ramp = spawn(world, { type: 'box', w: 180, h: 18 }, {
      x: WORLD.pitX - 110, y: g - 90, material: 'metal', angle: 0.3,
    });
    if (ramp) {
      addPin(world, ramp, [-80, 0]);
      addPin(world, ramp, [80, 0]);
    }
    const ball = spawnBall(world, WORLD.pitX - 170, g - 170, 26, 'metal');
    if (ball) state.ball = ball;
    // A couple of starter planks on the left bank.
    spawnPlank(world, 700, g - 8, 800, g - 8);
    spawnPlank(world, 720, g - 8, 820, g - 8);
  } else if (challengeId === 'tower') {
    // Crate tower on the right platform; the player gets 3 bombs.
    // 2-wide, 6-high, rows aligned: every crate sits squarely on the crate
    // below, so the tower stands until the player knocks it down. (An
    // alternating 3-2 brick pattern leaves the outer crates half-supported
    // and the tower falls over on its own.)
    for (let row = 0; row < 6; row += 1) {
      // Bottom row sits 1px above the platform top (468), not inside it:
      // the old 480-24 put the crates 11px INSIDE the platform and the
      // solver kicked the whole tower on the first frame.
      const y = 444 - row * 47;
      for (let i = 0; i < 2; i += 1) {
        spawnBox(world, 1080 + (i - 0.5) * 48, y, 46, 'wood');
      }
    }
    state.blocks = world.bodies.filter((b) => !b.isStatic && b.material === 'wood');
    state.bombsLeft = 3;
    spawnBomb(world, 300, g - 24);
    spawnBomb(world, 360, g - 24);
    spawnBomb(world, 420, g - 24);
  } else if (challengeId === 'basket') {
    // Basket on the right platform; ball on the left ledge.
    state.basket = { x: 1120, y: 440, w: 90, h: 70 };
    const ball = spawnBall(world, 150, 520, 26, 'rubber');
    if (ball) state.ball = ball;
    spawnPlank(world, 300, g - 8, 420, g - 8);
    spawnBox(world, 500, g - 23, 46, 'stone');
  }
  return state;
}

export function checkChallenge(world, state, dt) {
  if (!state || state.won) return false;
  if (state.id === 'bridge') {
    const ball = state.ball;
    if (!ball || !world.bodies.includes(ball)) return false;
    // Won when the ball rests on the far bank for 2 seconds.
    const pastPit = ball.x > WORLD.pitX + WORLD.pitWidth + 30;
    const slow = Math.hypot(ball.vx, ball.vy) < 40;
    const onGround = ball.y > WORLD.groundY - 60;
    if (pastPit && slow && onGround) {
      state.timer += dt;
      if (state.timer > 2) { state.won = true; return true; }
    } else {
      state.timer = 0;
    }
  } else if (state.id === 'tower') {
    const blocks = (state.blocks || []).filter((b) => world.bodies.includes(b));
    if (blocks.length === 0) return false;
    const fallen = blocks.filter((b) => b.y > 520 || Math.abs(b.x - 1080) > 260).length;
    if (fallen / blocks.length >= 0.8) { state.won = true; return true; }
  } else if (state.id === 'basket') {
    const ball = state.ball;
    if (!ball || !world.bodies.includes(ball)) return false;
    const bk = state.basket;
    const inside = ball.x > bk.x - bk.w / 2 && ball.x < bk.x + bk.w / 2
      && ball.y > bk.y - bk.h / 2 && ball.y < bk.y + bk.h / 2;
    const slow = Math.hypot(ball.vx, ball.vy) < 50;
    if (inside && slow) {
      state.timer += dt;
      if (state.timer > 2) { state.won = true; return true; }
    } else {
      state.timer = 0;
    }
  }
  return false;
}

export function challengeById(id) {
  return CHALLENGES.find((c) => c.id === id);
}
