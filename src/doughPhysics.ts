// Soft-body dough physics: a ring of mass points joined by springs, kept
// plump by internal pressure (area preservation), plus a center point tied
// to the ring. Hands are force fields that dent, drag and stretch the dough;
// the floor and walls of the stage collide with every point. Pure math, no
// DOM, so it can be exercised headlessly.

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Rest offset from the centroid (the undeformed ring). */
  restX: number;
  restY: number;
}

export interface Hand {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 0..1, ramps up while held so a long press squishes deeper. */
  pressure: number;
  downAt: number;
  /** Drag distance accumulated toward the next drag-knead. */
  dragAccum: number;
  lastX: number;
  lastY: number;
  /** Next time a stationary deep hold counts as a slow knead. */
  holdKneadAt: number;
}

const N = 36;
const GRAVITY = 780; // px/s^2
const K_NEIGHBOR = 195; // ring spring stiffness (accel per px of stretch)
const C_NEIGHBOR = 3.2; // ring spring damping
const K_CENTER = 88; // spokes from center point to ring
const C_CENTER = 2.0;
const K_SHAPE = 17; // weak pull back toward the round rest shape
const K_PRESSURE = 330; // internal pressure keeping the area plump
const GLOBAL_DAMP = 1.22; // 1/s velocity decay -> jelly oscillation lifetime
const MAX_SPEED = 1700;

export class DoughSim {
  width = 0;
  height = 0;
  radius = 110;
  floorY = 0;
  ring: Particle[] = [];
  center: Particle = { x: 0, y: 0, vx: 0, vy: 0, restX: 0, restY: 0 };
  hands = new Map<number, Hand>();
  /** Idle breathing: target area multiplier, set by the renderer. */
  breath = 1;
  private restArea = 1;
  private neighborRest: number[] = [];

  constructor(width: number, height: number) {
    this.resize(width, height, true);
  }

  resize(width: number, height: number, fresh = false) {
    // Ignore degenerate sizes (mid-rotation / viewport transitions): they
    // would scale the ring into a line and fling the centroid off-stage.
    if (width < 90 || height < 90) return;
    const clampFrac = (v: number) => Math.max(0.15, Math.min(0.85, v));
    const oldCx = this.width > 0 ? clampFrac(this.centroid().x / this.width) : 0.5;
    const oldCy = this.height > 0 ? clampFrac(this.centroid().y / this.height) : 0.5;
    const oldRadius = this.radius;
    this.width = width;
    this.height = height;
    this.radius = Math.max(64, Math.min(width * 0.36, height * 0.325, 142));
    this.floorY = height * 0.8;
    this.restArea = Math.PI * this.radius * this.radius * 1.07;
    const cx = fresh ? width / 2 : oldCx * width;
    const cy = fresh ? this.floorY - this.radius * 0.94 : oldCy * height;
    const scale = fresh || oldRadius === 0 ? 1 : this.radius / oldRadius;
    if (fresh || this.ring.length === 0) {
      this.ring = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const restX = Math.cos(a) * this.radius;
        const restY = Math.sin(a) * this.radius;
        this.ring.push({ x: cx + restX, y: cy + restY, vx: 0, vy: 0, restX, restY });
      }
      this.center = { x: cx, y: cy, vx: 0, vy: 0, restX: 0, restY: 0 };
    } else {
      const c = this.centroid();
      for (const p of this.ring) {
        p.x = cx + (p.x - c.x) * scale;
        p.y = cy + (p.y - c.y) * scale;
        const a = Math.atan2(p.restY, p.restX);
        p.restX = Math.cos(a) * this.radius;
        p.restY = Math.sin(a) * this.radius;
      }
      this.center.x = cx + (this.center.x - c.x) * scale;
      this.center.y = cy + (this.center.y - c.y) * scale;
    }
    for (const p of [...this.ring, this.center]) {
      p.x = Math.max(8, Math.min(width - 8, p.x));
      p.y = Math.max(8, Math.min(this.floorY, p.y));
    }
    this.neighborRest = this.ring.map((p, i) => {
      const q = this.ring[(i + 1) % N] ?? p;
      return Math.hypot(q.restX - p.restX, q.restY - p.restY);
    });
  }

  centroid(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    for (const p of this.ring) {
      x += p.x;
      y += p.y;
    }
    const n = Math.max(this.ring.length, 1);
    return { x: x / n, y: y / n };
  }

  area(): number {
    let a = 0;
    for (let i = 0; i < N; i++) {
      const p = this.ring[i];
      const q = this.ring[(i + 1) % N];
      if (!p || !q) continue;
      a += p.x * q.y - q.x * p.y;
    }
    return Math.abs(a) / 2;
  }

  bbox(): { minX: number; maxX: number; minY: number; maxY: number } {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of this.ring) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    return { minX, maxX, minY, maxY };
  }

  /**
   * Least-squares deformation gradient of the ring vs its rest shape.
   * The face is drawn through this matrix so it stretches and shears
   * exactly with the dough.
   */
  deformation(): { a: number; b: number; c: number; d: number } {
    const cen = this.centroid();
    const k = 2 / (N * this.radius * this.radius);
    let a = 0;
    let b = 0;
    let c = 0;
    let d = 0;
    for (const p of this.ring) {
      const dx = p.x - cen.x;
      const dy = p.y - cen.y;
      a += dx * p.restX;
      b += dx * p.restY;
      c += dy * p.restX;
      d += dy * p.restY;
    }
    const clamp = (v: number) => Math.max(-1.7, Math.min(1.7, v * k));
    return { a: clamp(a), b: clamp(b), c: clamp(c), d: clamp(d) };
  }

  /** Instant shove at a point: tap impulse, crit slam, equipment poke. */
  impulse(x: number, y: number, dirX: number, dirY: number, strength: number, reach = 1.15) {
    const R = this.radius * reach;
    for (const p of this.ring) {
      const dist = Math.hypot(p.x - x, p.y - y);
      if (dist > R) continue;
      const fall = 1 - dist / R;
      p.vx += dirX * strength * fall * fall;
      p.vy += dirY * strength * fall * fall;
    }
    const cd = Math.hypot(this.center.x - x, this.center.y - y);
    if (cd <= R) {
      const fall = 1 - cd / R;
      this.center.vx += dirX * strength * 0.5 * fall;
      this.center.vy += dirY * strength * 0.5 * fall;
    }
  }

  /** Radial burst away from a point (a firm tap landing). */
  poke(x: number, y: number, strength: number) {
    const R = this.radius * 1.25;
    for (const p of this.ring) {
      const dx = p.x - x;
      const dy = p.y - y;
      const dist = Math.max(Math.hypot(dx, dy), 1);
      if (dist > R) continue;
      const fall = 1 - dist / R;
      p.vx += (dx / dist) * strength * fall;
      p.vy += (dy / dist) * strength * fall + strength * 0.22 * fall;
    }
  }

  /** Whole-dough hop (a bowl sold / fever start). */
  hop(strength: number) {
    for (const p of this.ring) p.vy -= strength;
    this.center.vy -= strength;
  }

  /** Flick release: the grabbed chunk (and mostly the whole dough) flies. */
  throwFrom(x: number, y: number, vx: number, vy: number) {
    const R = this.radius * 1.45;
    for (const p of this.ring) {
      const dist = Math.hypot(p.x - x, p.y - y);
      if (dist > R) continue;
      const fall = 1 - dist / R;
      const w = 0.55 + 0.45 * fall;
      p.vx += vx * w;
      p.vy += vy * w;
    }
    this.center.vx += vx * 0.85;
    this.center.vy += vy * 0.85;
  }

  /** Crit: slam the top half down and out, pancake-style. */
  slam(x: number, y: number) {
    const cen = this.centroid();
    for (const p of this.ring) {
      const side = Math.sign(p.x - cen.x) || 1;
      p.vy += p.y < cen.y ? 460 : 120;
      p.vx += side * 240;
    }
    this.poke(x, y, 320);
  }

  step(dtRaw: number) {
    const dt = Math.min(dtRaw, 1 / 30);
    const sub = Math.max(1, Math.min(10, Math.ceil(dt / (1 / 240))));
    const h = dt / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
  }

  private substep(h: number) {
    const ring = this.ring;
    const cen = this.centroid();
    const fx = new Float64Array(N);
    const fy = new Float64Array(N);
    let cfx = 0;
    let cfy = 0;

    // Gravity.
    for (let i = 0; i < N; i++) fy[i] = (fy[i] ?? 0) + GRAVITY;
    cfy += GRAVITY;

    // Ring springs.
    for (let i = 0; i < N; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % N];
      if (!p || !q) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const dist = Math.max(Math.hypot(dx, dy), 0.001);
      const rest = this.neighborRest[i] ?? dist;
      const ux = dx / dist;
      const uy = dy / dist;
      const relVel = (q.vx - p.vx) * ux + (q.vy - p.vy) * uy;
      const f = K_NEIGHBOR * (dist - rest) + C_NEIGHBOR * relVel;
      fx[i] = (fx[i] ?? 0) + f * ux;
      fy[i] = (fy[i] ?? 0) + f * uy;
      const j = (i + 1) % N;
      fx[j] = (fx[j] ?? 0) - f * ux;
      fy[j] = (fy[j] ?? 0) - f * uy;
    }

    // Internal pressure: push each edge outward when area is squeezed.
    const targetArea = this.restArea * this.breath;
    const squeeze = (targetArea - this.area()) / targetArea;
    const pressure = K_PRESSURE * squeeze;
    for (let i = 0; i < N; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % N];
      if (!p || !q) continue;
      const ex = q.x - p.x;
      const ey = q.y - p.y;
      const len = Math.max(Math.hypot(ex, ey), 0.001);
      let nx = ey / len;
      let ny = -ex / len;
      const mx = (p.x + q.x) / 2 - cen.x;
      const my = (p.y + q.y) / 2 - cen.y;
      if (nx * mx + ny * my < 0) {
        nx = -nx;
        ny = -ny;
      }
      const f = (pressure * len) / 2;
      fx[i] = (fx[i] ?? 0) + f * nx;
      fy[i] = (fy[i] ?? 0) + f * ny;
      const j = (i + 1) % N;
      fx[j] = (fx[j] ?? 0) + f * nx;
      fy[j] = (fy[j] ?? 0) + f * ny;
    }

    // Center spokes + weak shape memory.
    for (let i = 0; i < N; i++) {
      const p = ring[i];
      if (!p) continue;
      const dx = p.x - this.center.x;
      const dy = p.y - this.center.y;
      const dist = Math.max(Math.hypot(dx, dy), 0.001);
      const ux = dx / dist;
      const uy = dy / dist;
      const relVel = (p.vx - this.center.vx) * ux + (p.vy - this.center.vy) * uy;
      const f = K_CENTER * (dist - this.radius * 0.99) + C_CENTER * relVel;
      fx[i] = (fx[i] ?? 0) - f * ux;
      fy[i] = (fy[i] ?? 0) - f * uy;
      cfx += f * ux;
      cfy += f * uy;
      fx[i] = (fx[i] ?? 0) + K_SHAPE * (cen.x + p.restX - p.x);
      fy[i] = (fy[i] ?? 0) + K_SHAPE * (cen.y + p.restY - p.y);
    }

    // Hands: a palm pressing into the surface. The dent direction is from
    // the hand toward the centroid (top press flattens, side press bulges
    // top/bottom, two hands squeeze), blended with a little radial spread
    // and downward weight. Viscous grip drags the surface along so a moving
    // hand plows and stretches the dough like real mochi.
    for (const hand of this.hands.values()) {
      const Rh = this.radius * 1.42;
      const handSpeed = Math.hypot(hand.vx, hand.vy);
      const strength =
        (3950 * (0.55 + 0.85 * hand.pressure)) / (1 + handSpeed / 230);
      const toCenX = cen.x - hand.x;
      const toCenY = cen.y - hand.y;
      const toCenDist = Math.hypot(toCenX, toCenY);
      const pulling =
        toCenDist > 1 &&
        (hand.vx * -toCenX + hand.vy * -toCenY) / toCenDist > 60;
      const pushScale = pulling ? 0.3 : 1;
      const inwardX = toCenDist > this.radius * 0.22 ? toCenX / toCenDist : 0;
      const inwardY = toCenDist > this.radius * 0.22 ? toCenY / toCenDist : 1;
      for (let i = 0; i < N; i++) {
        const p = ring[i];
        if (!p) continue;
        const dx = p.x - hand.x;
        const dy = p.y - hand.y;
        const dist = Math.hypot(dx, dy);
        if (dist > Rh) continue;
        const fall = 1 - dist / Rh;
        const ux = dist > 0.5 ? dx / dist : 0;
        const uy = dist > 0.5 ? dy / dist : 1;
        // A palm in the middle of the face spreads the dough sideways and
        // down (there is no single inward direction); near the surface the
        // dent points inward. Blend by how central the hand is.
        const central = Math.max(0, 1 - toCenDist / (this.radius * 0.55));
        let dirX = inwardX * (1 - central) + ux * 0.38 + central * ux * 1.3;
        let dirY =
          inwardY * (1 - central) + uy * 0.38 + 0.22 + central * (0.42 - uy * 0.62);
        const dirLen = Math.max(Math.hypot(dirX, dirY), 0.001);
        dirX /= dirLen;
        dirY /= dirLen;
        const push = strength * pushScale * Math.pow(fall, 1.5);
        fx[i] = (fx[i] ?? 0) + dirX * push;
        fy[i] = (fy[i] ?? 0) + dirY * push;
        // Grip: surface points get dragged along with the hand.
        const grip = Math.min(1, 23 * fall * h);
        p.vx += (hand.vx - p.vx) * grip;
        p.vy += (hand.vy - p.vy) * grip;
      }
      const cdx = this.center.x - hand.x;
      const cdy = this.center.y - hand.y;
      const cdist = Math.hypot(cdx, cdy);
      if (cdist < Rh) {
        const fall = 1 - cdist / Rh;
        cfx += inwardX * strength * 0.3 * fall * fall;
        cfy += inwardY * strength * 0.3 * fall * fall;
      }
    }

    // Integrate.
    const dampFactor = Math.exp(-GLOBAL_DAMP * h);
    const integrate = (p: Particle, ax: number, ay: number) => {
      p.vx = (p.vx + ax * h) * dampFactor;
      p.vy = (p.vy + ay * h) * dampFactor;
      const speed = Math.hypot(p.vx, p.vy);
      if (speed > MAX_SPEED) {
        p.vx *= MAX_SPEED / speed;
        p.vy *= MAX_SPEED / speed;
      }
      p.x += p.vx * h;
      p.y += p.vy * h;
    };
    for (let i = 0; i < N; i++) {
      const p = ring[i];
      if (p) integrate(p, fx[i] ?? 0, fy[i] ?? 0);
    }
    integrate(this.center, cfx, cfy);

    // Finger cores: never let a point cross into the middle of a palm.
    for (const hand of this.hands.values()) {
      const core = this.radius * 0.2;
      for (const p of ring) {
        const dx = p.x - hand.x;
        const dy = p.y - hand.y;
        const dist = Math.hypot(dx, dy);
        if (dist < core && dist > 0.01) {
          p.x = hand.x + (dx / dist) * core;
          p.y = hand.y + (dy / dist) * core;
        }
      }
    }

    // Stage collisions: floor (the board), walls, ceiling.
    const collide = (p: Particle) => {
      if (p.y > this.floorY) {
        p.y = this.floorY;
        if (p.vy > 190) p.vy = -p.vy * 0.3;
        else if (p.vy > 0) p.vy = 0;
        p.vx *= Math.exp(-7 * h); // board friction
      }
      if (p.x < 8) {
        p.x = 8;
        if (p.vx < 0) p.vx = -p.vx * 0.38;
      } else if (p.x > this.width - 8) {
        p.x = this.width - 8;
        if (p.vx > 0) p.vx = -p.vx * 0.38;
      }
      if (p.y < 8) {
        p.y = 8;
        if (p.vy < 0) p.vy = -p.vy * 0.35;
      }
    };
    for (const p of ring) collide(p);
    collide(this.center);
  }
}
