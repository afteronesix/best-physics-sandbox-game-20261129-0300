// Tumbleworks — tools. One job: what each toolbar tool does with the mouse.
// Grab (spring-drag + fling), spawners, plank drag-to-size, springs/ropes,
// pins, eraser and blasts. The game loop owns the world; tools only act.

import { SPAWN_SIZES } from './config.js';
import {
  addPin, addRope, addSpring, bodyAt, explode, removeBody, removeConstraint, wake,
} from './physics.js';
import {
  spawnBall, spawnBalloon, spawnBomb, spawnBox, spawnPlank, spawnWheel,
} from './world.js';

export function createTools(world, audio) {
  const tools = {
    current: 'grab',
    dragBody: null,
    dragPoint: null,
    mouseJoint: null,
    plankStart: null,
    ghost: null,
    springFirst: null,
    ropeFirst: null,
    lastMouse: { x: 0, y: 0 },
    mouseVel: { x: 0, y: 0 },

    select(id) {
      this.current = id;
      this.cancelPending();
      return id;
    },

    cancelPending() {
      this.plankStart = null;
      this.ghost = null;
      this.springFirst = null;
      this.ropeFirst = null;
      this.releaseDrag();
    },

    releaseDrag() {
      if (this.mouseJoint) {
        removeConstraint(world, this.mouseJoint);
        this.mouseJoint = null;
      }
      this.dragBody = null;
      this.dragPoint = null;
    },

    onDown(x, y) {
      const t = this.current;
      if (t === 'grab') {
        const b = bodyAt(world, x, y);
        if (b) {
          wake(b);
          this.dragBody = b;
          this.dragPoint = [x, y];
          // A soft spring from the body to the cursor: drag and fling.
          this.mouseJoint = addSpring(world, b, null, {
            bPoint: [x, y], rest: 0, stiffness: 0.05, damping: 0.06,
          });
          audio.click();
        }
        return;
      }
      if (t === 'ball') {
        const size = SPAWN_SIZES.ball[Math.floor(Math.random() * SPAWN_SIZES.ball.length)];
        const b = spawnBall(world, x, y, size, Math.random() < 0.3 ? 'metal' : 'rubber');
        if (b) audio.spawn();
        return;
      }
      if (t === 'box') {
        const size = SPAWN_SIZES.box[Math.floor(Math.random() * SPAWN_SIZES.box.length)];
        const mat = ['wood', 'wood', 'stone', 'glass'][Math.floor(Math.random() * 4)];
        const b = spawnBox(world, x, y, size, mat);
        if (b) audio.spawn();
        return;
      }
      if (t === 'plank') {
        this.plankStart = [x, y];
        this.ghost = { shape: 'box', x, y, w: 10, h: 16, angle: 0, color: '#b07a3e' };
        return;
      }
      if (t === 'wheel') {
        const b = spawnWheel(world, x, y, 30);
        if (b) audio.spawn();
        return;
      }
      if (t === 'bomb') {
        const b = spawnBomb(world, x, y);
        if (b) audio.spawn();
        return;
      }
      if (t === 'balloon') {
        const b = spawnBalloon(world, x, y);
        if (b) audio.pop();
        return;
      }
      if (t === 'spring' || t === 'rope') {
        const b = bodyAt(world, x, y);
        if (!b) return;
        const first = t === 'spring' ? this.springFirst : this.ropeFirst;
        if (!first) {
          if (t === 'spring') this.springFirst = b;
          else this.ropeFirst = b;
          audio.click();
        } else if (first !== b) {
          if (t === 'spring') {
            addSpring(world, first, b, { rest: 90, stiffness: 0.03, damping: 0.03 });
          } else {
            addRope(world, first, b, { maxLength: 140 });
          }
          if (t === 'spring') this.springFirst = null;
          else this.ropeFirst = null;
          audio.spawn();
        }
        return;
      }
      if (t === 'pin') {
        const b = bodyAt(world, x, y);
        if (!b) return;
        const existing = world.constraints.find((c) => c.type === 'pin' && c.a === b);
        if (existing) {
          removeConstraint(world, existing);
          b.userData.pinned = false;
        } else {
          addPin(world, b, [0, 0]);
          b.userData.pinned = true;
          wake(b);
        }
        audio.click();
        return;
      }
      if (t === 'erase') {
        const b = bodyAt(world, x, y);
        if (b) {
          removeBody(world, b);
          audio.pop();
        }
        return;
      }
      if (t === 'boom') {
        explode(world, x, y, 240, 3500);
        audio.boom();
      }
    },

    onMove(x, y, down) {
      // Track cursor velocity for flinging.
      this.mouseVel.x = x - this.lastMouse.x;
      this.mouseVel.y = y - this.lastMouse.y;
      this.lastMouse = { x, y };
      if (this.mouseJoint && this.dragBody) {
        this.mouseJoint.bPoint = [x, y];
        this.dragPoint = [x, y];
        // Fling: feed cursor velocity into the dragged body.
        this.dragBody.vx += this.mouseVel.x * 2.2;
        this.dragBody.vy += this.mouseVel.y * 2.2;
        this.dragBody.vx = Math.max(-1400, Math.min(1400, this.dragBody.vx));
        this.dragBody.vy = Math.max(-1400, Math.min(1400, this.dragBody.vy));
      }
      if (this.plankStart && down) {
        const [sx, sy] = this.plankStart;
        const len = Math.max(30, Math.hypot(x - sx, y - sy));
        let angle = Math.atan2(y - sy, x - sx);
        // Shift snaps the plank angle to 15 degrees.
        if (window.__shiftDown) angle = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
        this.ghost = {
          shape: 'box',
          x: (sx + x) / 2,
          y: (sy + y) / 2,
          w: len,
          h: 16,
          angle,
          color: '#b07a3e',
        };
      }
    },

    onUp(x, y) {
      if (this.plankStart) {
        const [sx, sy] = this.plankStart;
        const len = Math.hypot(x - sx, y - sy);
        if (len > 30) {
          const b = spawnPlank(world, sx, sy, x, y);
          if (b) audio.spawn();
        }
        this.plankStart = null;
        this.ghost = null;
        return;
      }
      this.releaseDrag();
    },

    // Per-frame: keep the mouse joint's target on the cursor.
    update() {
      if (this.mouseJoint) {
        this.mouseJoint.bPoint = [this.lastMouse.x, this.lastMouse.y];
      }
    },
  };
  return tools;
}
