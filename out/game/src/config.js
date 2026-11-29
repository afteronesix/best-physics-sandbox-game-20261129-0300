// Tumbleworks — shared constants: world size, materials, tools, challenges.
// One job: every number the rest of the game agrees on lives here.

export const WORLD = {
  width: 1280,
  height: 800,
  groundY: 720,
  gravity: 1500, // px / s^2, feels right for bodies 30-70 px across
  substeps: 2, // fixed 1/120 s physics steps per 60 fps frame
  maxBodies: 220,
  maxParticles: 600,
  pitX: 880, // the chasm in the ground, for the bridge challenge
  pitWidth: 220,
  pitDepth: 80,
};

// Materials: density (mass per px^2), friction, bounce, look.
export const MATERIALS = {
  wood:   { density: 0.0011, friction: 0.5,  restitution: 0.15, fill: '#b07a3e', dark: '#8a5c28', light: '#d99a55', label: 'Wood' },
  metal:  { density: 0.0042, friction: 0.35, restitution: 0.1,  fill: '#8d9aa8', dark: '#5f6d7d', light: '#c3d0dd', label: 'Metal' },
  stone:  { density: 0.0032, friction: 0.6,  restitution: 0.05, fill: '#7d7a72', dark: '#57544d', light: '#a5a29a', label: 'Stone' },
  rubber: { density: 0.0009, friction: 0.9,  restitution: 0.78, fill: '#c94f4f', dark: '#962f2f', light: '#e87f7f', label: 'Rubber' },
  ice:    { density: 0.001,  friction: 0.05, restitution: 0.1,  fill: '#a8d8e8', dark: '#6fb3cc', light: '#d6f0fa', label: 'Ice' },
  glass:  { density: 0.0009, friction: 0.3,  restitution: 0.1,  fill: '#bfe6ef', dark: '#7fb8c9', light: '#eafaff', label: 'Glass', fragile: true },
  balloon:{ density: 0.0002, friction: 0.4,  restitution: 0.3,  fill: '#e86aa0', dark: '#b83d74', light: '#ff9ec4', label: 'Balloon', buoyant: true },
  bomb:   { density: 0.002,  friction: 0.5,  restitution: 0.05, fill: '#2b2b30', dark: '#141416', light: '#55555e', label: 'Bomb', explosive: true },
};

export const SPAWN_SIZES = {
  ball: [22, 30, 40],
  box: [34, 46, 60],
  plank: { w: 110, h: 16 },
  wheel: [26, 34],
};

// Toolbar tools in order: key, id, label, hint.
export const TOOLS = [
  { key: '1', id: 'grab',    label: 'Grab',    hint: 'Drag bodies, fling them' },
  { key: '2', id: 'ball',    label: 'Ball',    hint: 'Click to drop a ball' },
  { key: '3', id: 'box',     label: 'Box',     hint: 'Click to drop a box' },
  { key: '4', id: 'plank',   label: 'Plank',   hint: 'Drag to size + angle a plank' },
  { key: '5', id: 'wheel',   label: 'Wheel',   hint: 'Click to drop a wheel' },
  { key: '6', id: 'bomb',    label: 'Bomb',    hint: 'Click to place a bomb (3 s fuse)' },
  { key: '7', id: 'balloon', label: 'Balloon', hint: 'Click to release a balloon' },
  { key: '8', id: 'spring',  label: 'Spring',  hint: 'Click two bodies to spring them' },
  { key: '9', id: 'rope',    label: 'Rope',    hint: 'Click two bodies to rope them' },
  { key: '0', id: 'pin',     label: 'Pin',     hint: 'Click a body to pin / unpin it' },
  { key: 'e', id: 'erase',   label: 'Erase',   hint: 'Click a body to remove it' },
  { key: 'x', id: 'boom',    label: 'Blast',   hint: 'Click anywhere to detonate' },
];

// Three challenges: goals beyond free play.
export const CHALLENGES = [
  {
    id: 'bridge',
    name: 'Bridge the Gap',
    desc: 'Span the pit with planks so the steel ball rolls across and rests on the far side.',
    win: 'Ball across the pit!',
  },
  {
    id: 'tower',
    name: 'Topple the Tower',
    desc: 'Knock the crate tower down with 3 bombs. 80% of its blocks must fall.',
    win: 'Tower toppled!',
  },
  {
    id: 'basket',
    name: 'Into the Basket',
    desc: 'Get the ball into the basket. Build ramps, use springs — anything goes.',
    win: 'Nothing but net!',
  },
];

export const PALETTE = {
  skyTop: '#1b2a4a',
  skyMid: '#3a4a6e',
  skyLow: '#e08a4e',
  sun: '#ffd9a0',
  hillFar: '#2c3a55',
  hillNear: '#22304a',
  groundTop: '#5da24a',
  groundDirt: '#6b4a2f',
  groundDark: '#4a3220',
};
