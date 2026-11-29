// Tumbleworks — input. One job: turn keyboard + mouse into game actions.
// Tracks the pointer in world coordinates, maps keys to tools and commands,
// and hands events to the game through a small callback table.

export function createInput(canvas, handlers) {
  const input = {
    mouse: { x: 0, y: 0, down: false, startX: 0, startY: 0, moved: 0 },
    keys: {},
  };

  function toWorld(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = 1280 / rect.width;
    const scaleY = 800 / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    const p = toWorld(e);
    input.mouse.x = p.x;
    input.mouse.y = p.y;
    input.mouse.startX = p.x;
    input.mouse.startY = p.y;
    input.mouse.moved = 0;
    input.mouse.down = true;
    canvas.setPointerCapture(e.pointerId);
    handlers.onDown(p.x, p.y, e.button);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = toWorld(e);
    input.mouse.moved += Math.hypot(p.x - input.mouse.x, p.y - input.mouse.y);
    input.mouse.x = p.x;
    input.mouse.y = p.y;
    handlers.onMove(p.x, p.y, input.mouse.down);
  });
  canvas.addEventListener('pointerup', (e) => {
    const p = toWorld(e);
    input.mouse.down = false;
    handlers.onUp(p.x, p.y, input.mouse.moved);
  });
  canvas.addEventListener('pointerleave', () => {
    input.mouse.down = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    input.keys[e.key.toLowerCase()] = true;
    handlers.onKey(e.key.toLowerCase());
  });
  window.addEventListener('keyup', (e) => {
    input.keys[e.key.toLowerCase()] = false;
  });

  return input;
}
