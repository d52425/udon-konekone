import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { DoughSim, type Hand } from "./doughPhysics";

export type DoughMood = "normal" | "excited" | "crit";

export interface DoughStageHandle {
  /** Crit slam at a stage position (percent coords). */
  slam(xPct: number, yPct: number): void;
  /** Happy hop when a bowl sells / fever starts. */
  hop(strength: number): void;
  /** Flour burst at a stage position (percent coords). */
  flour(xPct: number, yPct: number, count: number): void;
}

interface Props {
  mood: DoughMood;
  /** Combo heat 0..~2: tints the dough and speeds the jiggle glow. */
  heat: number;
  fever: boolean;
  /** Auto-knead rate; equipment visibly pokes the dough. */
  autoPerSec: number;
  ariaLabel: string;
  /** A knead happened (tap, drag distance, or deep hold). Percent coords. */
  onKnead(xPct: number, yPct: number): void;
  /** Dragging through the dough: sparkle trail + squish sound hook. */
  onDrag(xPct: number, yPct: number, speed: number): void;
}

interface FlourBit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

/**
 * Surface detail for the raw dough mass, in local units where the dough
 * radius is 128. This is dough being kneaded, NOT finished noodles: no
 * strands, no chopsticks, no garnish. It reads as dough through flour
 * dusting, soft fold creases from kneading, and a flour handprint.
 * Everything rides the deformation gradient so it squashes and
 * stretches with the soft body.
 */

/** Soft fold creases where the dough has been folded over itself. */
const FOLD_CREASES: readonly (readonly (readonly [number, number])[])[] = [
  // Big fold sweeping over the top.
  [[-92, -48], [-52, -76], [2, -84], [58, -74], [94, -46]],
  // A second, fainter fold below it.
  [[-104, -18], [-76, -38], [-38, -46]],
  [[44, -44], [80, -36], [104, -14]],
  // Fold tucked under the bottom.
  [[-78, 70], [-34, 92], [24, 96], [74, 76]],
  // Short side creases.
  [[-112, 30], [-92, 44], [-70, 46]],
  [[112, 26], [94, 42], [72, 44]],
];

/** Flour dusting patches: [x, y, radiusX, radiusY, rotation, alpha]. */
const FLOUR_PATCHES: readonly (readonly [number, number, number, number, number, number])[] = [
  [-34, -70, 58, 30, -0.35, 0.5],
  [52, -52, 44, 24, 0.4, 0.42],
  [-82, 6, 34, 44, 0.2, 0.34],
  [84, 16, 30, 40, -0.25, 0.32],
  [-18, 84, 52, 24, 0.12, 0.4],
  [8, -18, 66, 40, 0, 0.16],
];

/** Deterministic flour speckles / tiny surface pits: [x, y, r, light]. */
const SPECKLES: readonly (readonly [number, number, number, boolean])[] = (() => {
  const out: [number, number, number, boolean][] = [];
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 90; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * 112;
    out.push([
      Math.cos(a) * d,
      Math.sin(a) * d,
      0.8 + rand() * 1.9,
      rand() > 0.35,
    ]);
  }
  return out;
})();

/** Smooth path through points (quadratic midpoints), shifted down by dy. */
function curvePath(
  points: readonly (readonly [number, number])[],
  dy: number,
): Path2D {
  const path = new Path2D();
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return path;
  path.moveTo(first[0], first[1] + dy);
  for (let i = 1; i < points.length - 1; i++) {
    const cur = points[i];
    const next = points[i + 1];
    if (!cur || !next) continue;
    path.quadraticCurveTo(
      cur[0],
      cur[1] + dy,
      (cur[0] + next[0]) / 2,
      (cur[1] + next[1]) / 2 + dy,
    );
  }
  path.lineTo(last[0], last[1] + dy);
  return path;
}

/** Drag distance (px) through the dough that counts as one more knead. */
const DRAG_KNEAD_PX = 105;
/** Stationary deep-hold knead cadence (slower than the combo window). */
const HOLD_KNEAD_MS = 1000;

export const DoughStage = forwardRef<DoughStageHandle, Props>(function DoughStage(
  props,
  ref,
) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<DoughSim | null>(null);
  const flourRef = useRef<FlourBit[]>([]);
  const propsRef = useRef(props);
  propsRef.current = props;
  const reducedMotionRef = useRef(false);

  useImperativeHandle(ref, () => ({
    slam(xPct, yPct) {
      const sim = simRef.current;
      if (!sim) return;
      sim.slam((xPct / 100) * sim.width, (yPct / 100) * sim.height);
      spawnFlour((xPct / 100) * sim.width, (yPct / 100) * sim.height, 26, 240);
    },
    hop(strength) {
      simRef.current?.hop(strength);
    },
    flour(xPct, yPct, count) {
      const sim = simRef.current;
      if (!sim) return;
      spawnFlour((xPct / 100) * sim.width, (yPct / 100) * sim.height, count, 170);
    },
  }));

  function spawnFlour(x: number, y: number, count: number, speed: number) {
    if (reducedMotionRef.current) count = Math.ceil(count / 3);
    const bits = flourRef.current;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.25 + Math.random() * 0.75);
      bits.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - speed * 0.35,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.6,
        size: 1.6 + Math.random() * 3.4,
      });
    }
    if (bits.length > 140) bits.splice(0, bits.length - 140);
  }

  // --- Simulation + render loop -------------------------------------------
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    reducedMotionRef.current = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const resize = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w === 0 || h === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      if (simRef.current) simRef.current.resize(w, h);
      else simRef.current = new DoughSim(w, h);
      draw(ctx, dpr, performance.now());
    };
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    resize();

    let raf = 0;
    let last = performance.now();
    // Auto-poke cadence is measured in simulation time, not wall time:
    // in a backgrounded/throttled tab rAF may tick once a second while
    // dt is clamped, and wall-clock pokes would hammer the dough flat.
    let sinceAutoPoke = 0;
    let pokeSide = 1;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      let sim = simRef.current;
      if (!sim) return;
      // Self-heal: if anything ever goes non-finite or leaves the stage,
      // respawn a fresh dough instead of showing an empty board.
      const cen0 = sim.centroid();
      if (
        !Number.isFinite(cen0.x + cen0.y) ||
        cen0.x < -sim.radius ||
        cen0.x > sim.width + sim.radius ||
        cen0.y < -sim.radius ||
        cen0.y > sim.height + sim.radius ||
        sim.area() < Math.PI * sim.radius * sim.radius * 0.45
      ) {
        sim = new DoughSim(sim.width, sim.height);
        simRef.current = sim;
      }
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      const p = propsRef.current;

      // Hands: pressure ramps while held; deep holds knead slowly.
      for (const hand of sim.hands.values()) {
        hand.pressure = Math.min(1, hand.pressure + dt / 0.55);
        hand.vx *= Math.exp(-9 * dt); // hand velocity decays between moves
        hand.vy *= Math.exp(-9 * dt);
        if (now >= hand.holdKneadAt && inContact(sim, hand)) {
          hand.holdKneadAt = now + HOLD_KNEAD_MS;
          p.onKnead((hand.x / sim.width) * 100, (hand.y / sim.height) * 100);
          spawnFlour(hand.x, hand.y, 8, 120);
        }
      }

      // Idle breathing keeps the dough alive between kneads.
      sim.breath = reducedMotionRef.current
        ? 1
        : 1 + 0.016 * Math.sin(now / 620) * (sim.hands.size > 0 ? 0.25 : 1);

      // Equipment pokes: disciples/machine visibly knead on their own.
      sinceAutoPoke += dt;
      if (
        p.autoPerSec > 0 &&
        sim.hands.size === 0 &&
        !reducedMotionRef.current &&
        sinceAutoPoke >
          Math.max(0.38, 1.25 - Math.log10(p.autoPerSec + 1) * 0.26)
      ) {
        sinceAutoPoke = 0;
        pokeSide = -pokeSide;
        const cen = sim.centroid();
        const x = cen.x + pokeSide * sim.radius * 0.92;
        const y = cen.y - sim.radius * 0.28;
        const strength = 150 + Math.min(230, Math.log10(p.autoPerSec + 1) * 95);
        sim.impulse(x, y, -pokeSide * 0.82, 0.45, strength, 0.85);
        spawnFlour(x, y, 6, 110);
      }

      sim.step(dt);

      // Flour dust integrates with gravity and drag.
      const bits = flourRef.current;
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        if (!b) continue;
        b.life += dt;
        if (b.life >= b.maxLife) {
          bits.splice(i, 1);
          continue;
        }
        b.vy += 300 * dt;
        b.vx *= Math.exp(-2.4 * dt);
        b.vy *= Math.exp(-1.1 * dt);
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      draw(ctx, dpr, now);
    };
    raf = requestAnimationFrame(frame);
    const clearHands = () => simRef.current?.hands.clear();
    window.addEventListener("blur", clearHands);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("blur", clearHands);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function inContact(sim: DoughSim, hand: Hand): boolean {
    const cen = sim.centroid();
    return Math.hypot(hand.x - cen.x, hand.y - cen.y) < sim.radius * 1.45;
  }

  function draw(ctx: CanvasRenderingContext2D, dpr: number, now: number) {
    const sim = simRef.current;
    if (!sim) return;
    const p = propsRef.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, sim.width, sim.height);
    const cen = sim.centroid();
    const box = sim.bbox();
    const r = sim.radius;

    // Contact shadow on the board, shrinking as the dough hops.
    const lift = Math.max(0, sim.floorY - box.maxY);
    const shadowW = (box.maxX - box.minX) * 0.94 * Math.max(0.55, 1 - lift / 320);
    ctx.beginPath();
    ctx.ellipse(
      (box.minX + box.maxX) / 2,
      sim.floorY + 9,
      shadowW / 2,
      13 * Math.max(0.5, 1 - lift / 300),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = `rgba(90, 58, 28, ${Math.max(0.1, 0.3 - lift / 900)})`;
    ctx.fill();

    // Flour smeared across the kneading board around the dough.
    ctx.beginPath();
    ctx.ellipse(
      (box.minX + box.maxX) / 2,
      sim.floorY + 7,
      shadowW * 0.62,
      15,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = "rgba(255, 251, 240, 0.4)";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(
      (box.minX + box.maxX) / 2 - shadowW * 0.3,
      sim.floorY + 12,
      shadowW * 0.2,
      8,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = "rgba(255, 251, 240, 0.32)";
    ctx.fill();

    // Dough body: smooth closed curve through the ring particles.
    const ring = sim.ring;
    const n = ring.length;
    const path = new Path2D();
    for (let i = 0; i < n; i++) {
      const cur = ring[i];
      const next = ring[(i + 1) % n];
      if (!cur || !next) continue;
      const midX = (cur.x + next.x) / 2;
      const midY = (cur.y + next.y) / 2;
      if (i === 0) path.moveTo(midX, midY);
      else {
        const prev = ring[(i - 1 + n) % n];
        if (prev) {
          path.quadraticCurveTo(
            cur.x,
            cur.y,
            midX,
            midY,
          );
        }
      }
      if (i === n - 1) {
        const first = ring[0];
        const second = ring[1];
        if (first && second) {
          path.quadraticCurveTo(
            first.x,
            first.y,
            (first.x + second.x) / 2,
            (first.y + second.y) / 2,
          );
        }
      }
    }
    path.closePath();

    const grad = ctx.createRadialGradient(
      cen.x - r * 0.38,
      cen.y - r * 0.52,
      r * 0.18,
      cen.x,
      cen.y,
      r * 1.32,
    );
    grad.addColorStop(0, "#fff8e8");
    grad.addColorStop(0.55, "#f8e7c2");
    grad.addColorStop(1, "#dfb678");
    ctx.fillStyle = grad;
    ctx.fill(path);
    ctx.lineWidth = Math.max(2.5, r * (p.fever ? 0.028 : 0.02));
    ctx.strokeStyle = p.fever
      ? `hsl(${(now / 6) % 360} 95% 62%)`
      : "rgba(146, 96, 44, 0.8)";
    ctx.stroke(path);

    ctx.save();
    ctx.clip(path);

    // Raw dough being kneaded: flour dusting, fold creases, handprint.
    drawDoughSurface(ctx, sim);

    // Rainbow wash as the combo heats up (kept light so the dough
    // surface stays readable through it).
    if (p.heat > 0.12 || p.fever) {
      const wash = ctx.createRadialGradient(cen.x, cen.y, r * 0.1, cen.x, cen.y, r * 1.3);
      const alpha = Math.min(0.26, p.heat * 0.12 + (p.fever ? 0.11 : 0));
      wash.addColorStop(0, `hsla(${(now / 7) % 360} 95% 72% / ${alpha})`);
      wash.addColorStop(1, `hsla(${(now / 7 + 140) % 360} 95% 65% / ${alpha * 0.7})`);
      ctx.fillStyle = wash;
      ctx.fillRect(box.minX - 4, box.minY - 4, box.maxX - box.minX + 8, box.maxY - box.minY + 8);
    }

    // Palm pressure shading where hands dent the dough.
    for (const hand of sim.hands.values()) {
      const dent = ctx.createRadialGradient(hand.x, hand.y, 2, hand.x, hand.y, r * 0.72);
      dent.addColorStop(0, `rgba(146, 96, 44, ${0.16 + hand.pressure * 0.2})`);
      dent.addColorStop(1, "rgba(146, 96, 44, 0)");
      ctx.fillStyle = dent;
      ctx.fillRect(hand.x - r * 0.72, hand.y - r * 0.72, r * 1.44, r * 1.44);
    }
    ctx.restore();

    drawFace(ctx, sim, now);

    // Flour dust in the air.
    for (const b of flourRef.current) {
      const t = 1 - b.life / b.maxLife;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.size * (0.6 + t * 0.4), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 251, 240, ${0.85 * t})`;
      ctx.fill();
    }
  }

  /** Local transform for the dough surface detail. */
  function doughTransform(ctx: CanvasRenderingContext2D, sim: DoughSim) {
    const f = sim.deformation();
    const u = sim.radius / 128; // local unit: authored around r=128
    ctx.translate(sim.center.x, sim.center.y);
    ctx.transform(f.a, f.c, f.b, f.d, 0, 0);
    ctx.scale(u, u);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }

  /**
   * The surface of a dough mass mid-knead: matte flour dusting, soft
   * fold creases (shadow line with a highlight lip below it), tiny
   * speckles, and a faint flour handprint where it was last pressed.
   */
  function drawDoughSurface(ctx: CanvasRenderingContext2D, sim: DoughSim) {
    ctx.save();
    doughTransform(ctx, sim);

    // Slightly deeper tone toward the base, like dough settling.
    const base = ctx.createLinearGradient(0, -40, 0, 128);
    base.addColorStop(0, "rgba(255, 255, 255, 0)");
    base.addColorStop(1, "rgba(190, 138, 78, 0.28)");
    ctx.fillStyle = base;
    ctx.fillRect(-140, -140, 280, 280);

    // Flour dusting patches (soft radial falloff, matte white).
    for (const [x, y, rx, ry, rot, alpha] of FLOUR_PATCHES) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(255, 253, 246, ${alpha})`);
      g.addColorStop(0.65, `rgba(255, 253, 246, ${alpha * 0.55})`);
      g.addColorStop(1, "rgba(255, 253, 246, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Fold creases: warm shadow, then a pale lip just below the fold.
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(176, 128, 72, 0.34)";
    for (const crease of FOLD_CREASES) ctx.stroke(curvePath(crease, 0));
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.42)";
    for (const crease of FOLD_CREASES) ctx.stroke(curvePath(crease, 4.5));

    // Pinched gather at the top where the dough was folded shut.
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(176, 128, 72, 0.4)";
    ctx.stroke(curvePath([[-16, -104], [0, -94], [16, -104]], 0));
    ctx.stroke(curvePath([[-8, -112], [0, -103], [9, -112]], 0));

    // Flour handprint pressed into the upper left.
    ctx.save();
    ctx.translate(-56, -34);
    ctx.rotate(-0.42);
    ctx.fillStyle = "rgba(255, 253, 246, 0.3)";
    ctx.beginPath();
    ctx.ellipse(0, 8, 15, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [fx, fy, fr] of [
      [-15, -14, 5],
      [-5, -19, 5.4],
      [5, -19, 5.2],
      [14, -14, 4.6],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(fx, fy, fr, fr * 1.7, fx * 0.012, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(19, 4, 4.6, 8, 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Speckles: flour grains and tiny pits in the dough skin.
    for (const [x, y, r, light] of SPECKLES) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = light
        ? "rgba(255, 253, 246, 0.5)"
        : "rgba(176, 128, 72, 0.28)";
      ctx.fill();
    }

    ctx.restore();
  }

  function drawFace(ctx: CanvasRenderingContext2D, sim: DoughSim, now: number) {
    const p = propsRef.current;
    const r = sim.radius;
    const pressed = sim.hands.size > 0;
    const mood = p.mood === "crit" ? "crit" : pressed ? "pressed" : p.mood;
    const f = sim.deformation();
    ctx.save();
    // Face rides the center particle, warped by the deformation gradient.
    ctx.translate(sim.center.x, sim.center.y + r * 0.06);
    ctx.transform(f.a, f.c, f.b, f.d, 0, 0);
    const u = r / 128; // face unit: authored around r=128

    // Cheeks.
    ctx.fillStyle = "rgba(242, 160, 174, 0.8)";
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(sx * 58 * u, 16 * u, 15 * u, 9 * u, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "#5b3a1e";
    ctx.fillStyle = "#5b3a1e";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (mood === "crit") {
      ctx.lineWidth = 7 * u;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sx * 56 * u, -18 * u);
        ctx.lineTo(sx * 30 * u, -4 * u);
        ctx.lineTo(sx * 56 * u, 10 * u);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(0, 26 * u, 15 * u, 18 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e85d75";
      ctx.beginPath();
      ctx.ellipse(0, 34 * u, 9 * u, 8 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      // Sparkles by the head.
      ctx.fillStyle = "#ffb703";
      for (const [sx, sy, s] of [[-96, -74, 15], [98, -82, 12]] as const) {
        star(ctx, sx * u, sy * u, s * u);
      }
    } else if (mood === "pressed") {
      // Squeezed-shut happy eyes while being kneaded.
      ctx.lineWidth = 6 * u;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sx * 54 * u, -2 * u);
        ctx.quadraticCurveTo(sx * 42 * u, -16 * u, sx * 30 * u, -2 * u);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(0, 20 * u, 9 * u, 11 * u, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (mood === "excited") {
      for (const sx of [-1, 1]) {
        ctx.fillStyle = "#f59e0b";
        ctx.strokeStyle = "#b45309";
        ctx.lineWidth = 2 * u;
        star(ctx, sx * 42 * u, -8 * u, 17 * u, true);
      }
      ctx.fillStyle = "#5b3a1e";
      ctx.beginPath();
      ctx.moveTo(-18 * u, 14 * u);
      ctx.quadraticCurveTo(0, 34 * u, 18 * u, 14 * u);
      ctx.quadraticCurveTo(14 * u, 32 * u, 0, 32 * u);
      ctx.quadraticCurveTo(-14 * u, 32 * u, -18 * u, 14 * u);
      ctx.fill();
    } else {
      // Blinking dot eyes.
      const blink = now % 3400 > 3260 ? 0.12 : 1;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(sx * 42 * u, -6 * u, 7 * u, 7 * u * blink, 0, 0, Math.PI * 2);
        ctx.fill();
        if (blink === 1) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(sx * 42 * u + 2.5 * u, -8.5 * u, 2.4 * u, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#5b3a1e";
        }
      }
      ctx.lineWidth = 5 * u;
      ctx.beginPath();
      ctx.moveTo(-14 * u, 16 * u);
      ctx.quadraticCurveTo(0, 28 * u, 14 * u, 16 * u);
      ctx.stroke();
    }
    ctx.restore();
  }

  function star(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    stroke = false,
  ) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 === 0 ? size : size * 0.45;
      const px = x + Math.cos(angle) * rad;
      const py = y + Math.sin(angle) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    if (stroke) ctx.stroke();
  }

  // --- Pointer handling -----------------------------------------------------
  function localPos(e: ReactPointerEvent): { x: number; y: number } | null {
    const wrap = wrapRef.current;
    if (!wrap) return null;
    const rect = wrap.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    const sim = simRef.current;
    const pos = localPos(e);
    if (!sim || !pos) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is best-effort.
    }
    const now = performance.now();
    sim.hands.set(e.pointerId, {
      id: e.pointerId,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      pressure: 0.15,
      downAt: now,
      dragAccum: 0,
      lastX: pos.x,
      lastY: pos.y,
      holdKneadAt: now + HOLD_KNEAD_MS,
    });
    sim.poke(pos.x, pos.y, 250);
    spawnFlour(pos.x, pos.y, 12, 150);
    propsRef.current.onKnead((pos.x / sim.width) * 100, (pos.y / sim.height) * 100);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const sim = simRef.current;
    const pos = localPos(e);
    if (!sim || !pos) return;
    const hand = sim.hands.get(e.pointerId);
    if (!hand) return;
    const dx = pos.x - hand.x;
    const dy = pos.y - hand.y;
    // Smooth hand velocity (px/s) from the move delta.
    hand.vx = hand.vx * 0.45 + dx * 60 * 0.55;
    hand.vy = hand.vy * 0.45 + dy * 60 * 0.55;
    hand.x = pos.x;
    hand.y = pos.y;
    const speed = Math.hypot(hand.vx, hand.vy);
    const p = propsRef.current;
    p.onDrag((pos.x / sim.width) * 100, (pos.y / sim.height) * 100, speed);

    // Dragging through the dough kneads: every DRAG_KNEAD_PX of travel
    // while in contact counts as another knead (combo-friendly).
    if (inContact(sim, hand)) {
      hand.dragAccum += Math.hypot(pos.x - hand.lastX, pos.y - hand.lastY);
      hand.holdKneadAt = performance.now() + HOLD_KNEAD_MS;
      if (hand.dragAccum >= DRAG_KNEAD_PX) {
        hand.dragAccum = 0;
        sim.poke(pos.x, pos.y, 130);
        spawnFlour(pos.x, pos.y, 9, 140);
        p.onKnead((pos.x / sim.width) * 100, (pos.y / sim.height) * 100);
      }
      // Flour shakes off while plowing fast.
      if (speed > 260 && Math.random() < 0.5) spawnFlour(pos.x, pos.y, 2, 90);
    }
    hand.lastX = pos.x;
    hand.lastY = pos.y;
  }

  function endPointer(e: ReactPointerEvent<HTMLButtonElement>, flick: boolean) {
    const sim = simRef.current;
    if (!sim) return;
    const hand = sim.hands.get(e.pointerId);
    sim.hands.delete(e.pointerId);
    if (!hand || !flick) return;
    // A fast release throws the dough; it bounces and jiggles on landing.
    const speed = Math.hypot(hand.vx, hand.vy);
    if (speed > 430 && inContact(sim, hand)) {
      const cap = Math.min(speed, 950) / speed;
      sim.throwFrom(hand.x, hand.y, hand.vx * cap * 0.82, hand.vy * cap * 0.82);
      spawnFlour(hand.x, hand.y, 14, 180);
    }
  }

  return (
    <div ref={wrapRef} className="absolute inset-0">
      <button
        type="button"
        aria-label={props.ariaLabel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, true)}
        onPointerCancel={(e) => endPointer(e, false)}
        onClick={(e) => {
          // Keyboard activation (detail 0): knead the middle.
          if (e.detail === 0) {
            const sim = simRef.current;
            if (sim) {
              const cen = sim.centroid();
              sim.poke(cen.x, cen.y - sim.radius * 0.4, 300);
              spawnFlour(cen.x, cen.y - sim.radius * 0.4, 12, 150);
            }
            propsRef.current.onKnead(50, 42);
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
        className="block h-full w-full cursor-grab touch-none select-none outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[var(--pink)] active:cursor-grabbing"
        style={{ WebkitTapHighlightColor: "transparent" }}
      >
        <canvas ref={canvasRef} aria-hidden="true" className="block" />
      </button>
    </div>
  );
});
