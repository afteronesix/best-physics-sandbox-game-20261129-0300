# Tumbleworks — Physics Sandbox

![make.fun bounty](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)
![Rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/afteronesix/best-physics-sandbox-game-20261129-0300/rank.svg)
![Reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/afteronesix/best-physics-sandbox-game-20261129-0300/reward.svg)

A 2D physics sandbox you can play in the browser — build with crates, planks,
springs and ropes, knock it all down, and try the three challenges.

Entry for the [make.fun bounty](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300).

## Play

Open `game/index.html` in a desktop browser (or serve the `game/` folder
with any static server). No network requests, no build step, no libraries.

## The engine

A custom rigid-body engine in vanilla JS (`game/src/physics.js`):

- Circles, boxes and convex polygons with SAT narrowphase and
  Sutherland–Hodgman contact manifolds
- Sequential impulses with a 2×2 block solve for two-point face contacts,
  Coulomb friction, restitution, sleeping bodies
- Springs, ropes, pins (proper 2-DOF impulse constraints), mouse-joint drag
- Explosions, glass shatter, balloon buoyancy, particles, screen shake

## Tools (left toolbar, keys 1–0, E, X)

| Tool | What it does |
| --- | --- |
| Grab (1) | Drag bodies, fling them |
| Ball (2) / Box (3) | Spawn balls and crates (rubber, wood, metal, stone, ice, glass) |
| Plank (4) | Drag to draw a plank at any size and angle (Shift snaps 15°) |
| Wheel (5) | Spawn a rolling wheel |
| Bomb (6) | 3-second fuse, big blast |
| Balloon (7) | Buoyant balloon that lifts what it is tied to |
| Spring (8) | Connect two bodies with a spring |
| Rope (9) | Tie two bodies with a rope |
| Pin (0) | Pin a body to the world |
| Erase (E) | Remove bodies |
| Blast (X) | Explode at the cursor |

Space pauses, G flips gravity, F freezes everything, R resets, C clears,
M mutes, D loads the demo scene, H shows help. Wind toggle and gravity
slider in the header; 0.25×–3× time scale.

## Challenges (right panel)

1. **Bridge the Gap** — span the pit with planks so the steel ball rolls
   across and rests on the far side.
2. **Topple the Tower** — knock the crate tower down with 3 bombs
   (80% of blocks must fall).
3. **Into the Basket** — get the ball into the basket, any way you can.

Winning a challenge shows a banner with confetti and a jingle.

## Screenshots

![Busy demo scene with the crate tower, dominoes and ramp](screenshots/1-cover.jpg)
![Tower mid-collapse after a bomb](screenshots/2-collapse.jpg)
![Steel ball mid-flight off the ramp](screenshots/3-flight.jpg)
![Planks spanning the pit in the Bridge the Gap challenge](screenshots/4-build.jpg)

## Self-test

Open `game/index.html?selftest=1` — six checks (gravity, stacking,
explosion, spring, demo stability, plank bridge) run in the page and report
PASS/FAIL in the title. Screenshot staging:
`?shot=cover|collapse|flight|build&seed=7`.

## License

MIT — see [LICENSE](LICENSE).
