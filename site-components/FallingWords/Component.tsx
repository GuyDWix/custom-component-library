import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export type DropTrigger = 'hover' | 'click' | 'scroll' | 'inView' | 'load';

export interface BreakTheLimitsProps {
  text?: string;
  cardTitle?: string;
  cardRows?: { label: string; value: string }[];
  /** Letter size, as a percentage of the size that fills the stage */
  fontSize?: number;
  bounciness?: number;
  /** What makes the letters fall: pointer enters the stage, a click or tap, scrolling, the stage coming into view, or page load */
  trigger?: DropTrigger;
  scrollLength?: number;
  /** How strongly the pieces are pulled down, as a percentage of normal */
  gravity?: number;
  cardTilt?: number;
  cardSize?: number;
  /** Show a small button that puts the headline back together after it falls */
  showReset?: boolean;
  /** The reset button's name, read out by screen readers and shown as a tooltip */
  resetLabel?: string;
  className?: string;
}

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const DEFAULT_ROWS = [
  { label: 'Mission', value: 'Push past what feels safe' },
  { label: 'Warning', value: 'Side effects include progress' },
];
const FLOOR_PAD = 2;
const GRAVITY = 3600;

interface Body {
  x: number; y: number; vx: number; vy: number; a: number; w: number;
  hw: number; hh: number; r: number; base: number;
  /* Where the drawn shape's centre sits inside the element; the element turns around it. */
  ox: number; oy: number; ew: number; eh: number;
  im: number; ii: number; drag: boolean; held: boolean; in: boolean; box: boolean;
  /* While docking after a reset, a piece no longer bumps into others. */
  ghost: boolean;
}

interface World { bodies: Body[]; w: number; h: number; bounce: number; overlap: number; gravity: number; }

interface DragState {
  index: number; pointerId: number; offX: number; offY: number;
  tx: number; ty: number; pvx: number; pvy: number; lastT: number; lastX: number; lastY: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const SIGNS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
/* Test points just inside each corner and along each side, so pieces lying level side by side still push apart. */
const PROBES: number[][] = [];
for (const f of [-0.97, -0.33, 0.33, 0.97]) PROBES.push([f, -0.97], [f, 0.97]);
for (const f of [-0.33, 0.33]) PROBES.push([-0.97, f], [0.97, f]);
const FRICTION = 0.55;
const SLOP = 0.5;

/* Every piece is a solid rectangle. A corner that pokes into the floor, a wall or another piece
   gets pushed back at that corner, so a tilted piece pivots on it and tips over onto a flat side. */
function invMass(b: Body) { return b.drag ? 0 : b.im; }
function invInertia(b: Body) { return b.drag ? 0 : b.ii; }

function resolve(A: Body, B: Body | null, px: number, py: number, nx: number, ny: number, pen: number, e: number) {
  const ima = invMass(A); const iia = invInertia(A);
  const imb = B ? invMass(B) : 0; const iib = B ? invInertia(B) : 0;
  if (ima + imb === 0) return;
  const rax = px - A.x; const ray = py - A.y;
  const rbx = B ? px - B.x : 0; const rby = B ? py - B.y : 0;
  const rvx = (A.vx - A.w * ray) - (B ? B.vx - B.w * rby : 0);
  const rvy = (A.vy + A.w * rax) - (B ? B.vy + B.w * rbx : 0);
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const ran = rax * ny - ray * nx; const rbn = rbx * ny - rby * nx;
    const k = ima + imb + iia * ran * ran + iib * rbn * rbn;
    const bounce = vn < -220 ? e : 0;
    const j = (-(1 + bounce) * vn) / k;
    A.vx += j * nx * ima; A.vy += j * ny * ima; A.w += iia * ran * j;
    if (B) { B.vx -= j * nx * imb; B.vy -= j * ny * imb; B.w -= iib * rbn * j; }
    /* Friction at the same corner: stops the slide and turns it into a tip. */
    const tx = -ny; const ty = nx;
    const vt = rvx * tx + rvy * ty;
    const rat = rax * ty - ray * tx; const rbt = rbx * ty - rby * tx;
    const kt = ima + imb + iia * rat * rat + iib * rbt * rbt;
    const jt = clamp(-vt / kt, -FRICTION * j, FRICTION * j);
    A.vx += jt * tx * ima; A.vy += jt * ty * ima; A.w += iia * rat * jt;
    if (B) { B.vx -= jt * tx * imb; B.vy -= jt * ty * imb; B.w -= iib * rbt * jt; }
  }
  const corr = Math.max(0, pen - SLOP) * 0.6 / (ima + imb);
  A.x += nx * corr * ima; A.y += ny * corr * ima;
  if (B) { B.x -= nx * corr * imb; B.y -= ny * corr * imb; }
}

/* Corners of P that sit inside Q push P out along Q's nearest side. */
function cornersInto(P: Body, Q: Body, e: number, world: World) {
  const cp = Math.cos(P.a + P.base); const sp = Math.sin(P.a + P.base);
  const cq = Math.cos(Q.a + Q.base); const sq = Math.sin(Q.a + Q.base);
  for (const [sx, sy] of PROBES) {
    const lx = sx * P.hw; const ly = sy * P.hh;
    const px = P.x + lx * cp - ly * sp; const py = P.y + lx * sp + ly * cp;
    const dx = px - Q.x; const dy = py - Q.y;
    const qx = dx * cq + dy * sq; const qy = -dx * sq + dy * cq;
    const ox = Q.hw - Math.abs(qx); const oy = Q.hh - Math.abs(qy);
    if (ox <= 0 || oy <= 0) continue;
    let nlx = 0; let nly = 0; let pen: number;
    if (ox < oy) { nlx = qx >= 0 ? 1 : -1; pen = ox; } else { nly = qy >= 0 ? 1 : -1; pen = oy; }
    world.overlap = Math.max(world.overlap, pen);
    resolve(P, Q, px, py, nlx * cq - nly * sq, nlx * sq + nly * cq, pen, e);
  }
}

/* A solid core inside each piece. When two pieces end up deep inside each other,
   pushes from opposite sides cancel out, so the cores push them apart from the middle. */
function cores(A: Body, B: Body, e: number) {
  const ra = Math.min(A.hw, A.hh) * 0.95; const rb = Math.min(B.hw, B.hh) * 0.95;
  let dx = B.x - A.x; let dy = B.y - A.y;
  let d = Math.hypot(dx, dy);
  if (d >= ra + rb) return;
  if (d < 0.001) { dx = 1; dy = 0; d = 1; }
  const nx = -dx / d; const ny = -dy / d;
  resolve(A, B, A.x + (dx / d) * ra, A.y + (dy / d) * ra, nx, ny, ra + rb - d, e);
}

function cornersOnWalls(b: Body, world: World, e: number) {
  const c = Math.cos(b.a + b.base); const s = Math.sin(b.a + b.base);
  const floor = world.h - FLOOR_PAD;
  for (const [sx, sy] of SIGNS) {
    const lx = sx * b.hw; const ly = sy * b.hh;
    const px = b.x + lx * c - ly * s; const py = b.y + lx * s + ly * c;
    if (py > floor) resolve(b, null, px, py, 0, -1, py - floor, e);
    if (px < 0) resolve(b, null, px, py, 1, 0, -px, e);
    if (px > world.w) resolve(b, null, px, py, -1, 0, px - world.w, e);
    if (b.in && py < 0) resolve(b, null, px, py, 0, 1, -py, e);
  }
}

function stepWorld(world: World, dt: number) {
  const { bodies, bounce } = world;
  const e = 0.05 + (bounce / 100) * 0.45;

  for (const b of bodies) {
    if (!b.drag && !b.held) {
      b.vy += world.gravity * dt;
      b.vx *= 1 - Math.min(1, 0.2 * dt);
      b.w *= 1 - Math.min(1, 0.6 * dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.a += b.w * dt;
    }
    if (!b.held && !b.in && b.y - b.r >= 0) b.in = true;
  }

  world.overlap = 0;
  for (let iter = 0; iter < 6; iter += 1) {
    for (let i = 0; i < bodies.length; i += 1) {
      const A = bodies[i];
      if (A.held || A.ghost) continue;
      for (let j = i + 1; j < bodies.length; j += 1) {
        const B = bodies[j];
        if (B.held || B.ghost) continue;
        const reach = A.r + B.r;
        if (Math.abs(B.x - A.x) > reach || Math.abs(B.y - A.y) > reach) continue;
        cores(A, B, e);
        cornersInto(A, B, e, world);
        cornersInto(B, A, e, world);
      }
    }
    for (const b of bodies) if (!b.held && !b.ghost) cornersOnWalls(b, world, e);
  }
}

/* A piece breaks loose: a sideways nudge, a small hop and a gentle turn. */
function kick(b: Body) {
  const dir = Math.random() < 0.5 ? -1 : 1;
  b.held = false;
  b.vx = dir * (40 + Math.random() * 160);
  b.vy = -60 - Math.random() * 140;
  b.w = dir * (b.box ? 0.4 + Math.random() * 0.6 : 0.6 + Math.random() * 1.4);
}

interface FloatItem { hx: number; hy: number; delay: number; started: boolean; seed: number; }
interface FloatState { start: number; items: FloatItem[]; }

/* Zero gravity, like loose things in a spaceship. Gravity switches off and each piece gets a soft
   push off the pile, then drifts at a steady pace, keeps its slow spin and nudges whatever it touches.
   After a moment it steers smoothly home, with no spring and no overshoot, and only stops bumping
   into others for the last few pixels so it can slot into place. */
function floatStep(world: World, float: FloatState, now: number, dt: number) {
  let done = true;
  const elapsed = (now - float.start) / 1000;
  world.bodies.forEach((b, i) => {
    const f = float.items[i];
    if (!f) return;
    const t = elapsed - f.delay;
    if (t < 0) { done = false; return; }
    if (!f.started) {
      f.started = true;
      b.vx += (Math.random() - 0.5) * 60;
      b.vy += -70 - Math.random() * 70;
      b.w += (Math.random() - 0.5) * 1.2;
      const turns = Math.round(b.a / (Math.PI * 2));
      b.a -= turns * Math.PI * 2;
    }
    const dx = f.hx - b.x; const dy = f.hy - b.y;
    const dist = Math.hypot(dx, dy);
    if (t > 0.7) {
      /* Steer home: cruise at a steady speed, slow down on arrival. */
      const ease = Math.min(1, (t - 0.7) / 0.8);
      const speed = Math.min(240, dist * 1.4);
      const tvx = dist > 0.01 ? (dx / dist) * speed : 0;
      const tvy = dist > 0.01 ? (dy / dist) * speed : 0;
      b.vx += (tvx - b.vx) * 2.8 * ease * dt;
      b.vy += (tvy - b.vy) * 2.8 * ease * dt;
      const tw = clamp(-b.a * 1.1, -1.2, 1.2);
      b.w += (tw - b.w) * 2 * ease * dt;
    }
    b.ghost = dist < 30 || t > 1.8;
    const near = dist < 1 && Math.abs(b.a) < 0.01 && Math.abs(b.vx) + Math.abs(b.vy) < 8 && Math.abs(b.w) < 0.04;
    if (!near) done = false;
  });
  /* Safety: if anything is still adrift long after the last push, finish anyway (the rebuild snaps it home). */
  const last = float.items.reduce((m, f) => Math.max(m, f.delay), 0);
  if (elapsed > last + 8) done = true;
  /* No gravity: pieces not yet pushed rest where they are unless something nudges them. */
  const g = world.gravity;
  world.gravity = 0;
  stepWorld(world, dt);
  world.gravity = g;
  return done;
}

export default function BreakTheLimits({
  text = 'BREAK THE LIMITS',
  cardTitle = '001 / NO LIMITS',
  cardRows = DEFAULT_ROWS,
  fontSize = 64,
  bounciness = 50,
  trigger = 'hover',
  scrollLength = 160,
  gravity = 100,
  cardTilt = 15,
  cardSize = 100,
  showReset = false,
  resetLabel = 'Reset',
  className,
}: BreakTheLimitsProps) {
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const letterRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const worldRef = useRef<World>({ bodies: [], w: 0, h: 0, bounce: bounciness, overlap: 0, gravity: GRAVITY * (gravity / 100) });
  const dragRef = useRef<DragState | null>(null);
  const runningRef = useRef(false);
  const inViewRef = useRef(true);
  const rafRef = useRef(0);
  const lastRef = useRef(0);
  const calmRef = useRef(0);
  const zRef = useRef(1);
  const reducedRef = useRef(false);
  const releasedRef = useRef(0);
  const scrolledRef = useRef(false);
  const idleRef = useRef(0);
  const progressRef = useRef(0);
  const restRef = useRef(0);
  const orderRef = useRef<number[]>([]);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [fontTick, setFontTick] = useState(0);
  const [fit, setFit] = useState(0);
  const [dropped, setDropped] = useState(false);
  const [resetTick, setResetTick] = useState(0);
  const lastResetRef = useRef(0);
  const homeRef = useRef<{ x: number; y: number }[]>([]);
  const floatRef = useRef<FloatState | null>(null);
  const skipFadeRef = useRef(false);
  const typeRef = useRef<HTMLDivElement>(null);

  const words = useMemo(
    () => (text || '').trim().split(/\s+/).filter(Boolean).slice(0, 12).map((w) => Array.from(w).slice(0, 24)),
    [text],
  );
  const total = words.reduce((n, w) => n + w.length, 0);
  const hasCard = Boolean(cardTitle) || (cardRows || []).length > 0;
  const bodyCount = total + (hasCard ? 1 : 0);
  const fs = (fit || 64) * (clamp(fontSize, 30, 200) / 100);

  const paint = useCallback(() => {
    const { bodies } = worldRef.current;
    for (let i = 0; i < bodies.length; i += 1) {
      const el = letterRefs.current[i];
      const b = bodies[i];
      if (el && b) {
        el.style.transform = `translate3d(${(b.x - b.ox).toFixed(2)}px, ${(b.y - b.oy).toFixed(2)}px, 0) rotate(${b.a.toFixed(4)}rad)`;
      }
    }
  }, []);

  const tick = useCallback((t: number) => {
    const world = worldRef.current;
    const dt = Math.min((t - lastRef.current) / 1000 || 1 / 60, 0.1);
    lastRef.current = t;
    const float = floatRef.current;
    if (float) {
      let done = false;
      for (let s = 0; s < 4; s += 1) done = floatStep(world, float, t, dt / 4);
      paint();
      if (done) {
        floatRef.current = null;
        runningRef.current = false;
        skipFadeRef.current = true;
        setResetTick((n) => n + 1);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
      return;
    }
    const drag = dragRef.current;
    const sub = Math.max(4, Math.ceil(dt / (1 / 240)));
    for (let s = 0; s < sub; s += 1) {
      if (drag) {
        const b = world.bodies[drag.index];
        if (b) {
          const ex = Math.min(b.r, world.w / 2);
          const ey = Math.min(b.r, (world.h - FLOOR_PAD) / 2);
          const tx = clamp(drag.tx - drag.offX, ex, world.w - ex);
          const ty = clamp(drag.ty - drag.offY, ey, world.h - FLOOR_PAD - ey);
          b.x += (tx - b.x) * 0.45;
          b.y += (ty - b.y) * 0.45;
          b.vx = drag.pvx;
          b.vy = drag.pvy;
          {
            const lean = clamp(drag.pvx / 1600, -0.7, 0.7);
            b.w = (lean - b.a) * 9;
            b.a += b.w / (60 * sub);
          }
        }
      }
      stepWorld(world, dt / sub);
    }
    paint();
    let energy = 0;
    for (const b of world.bodies) if (!b.held) energy = Math.max(energy, Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.w) * b.r * 0.5);
    calmRef.current = !drag && energy < 30 && world.overlap < 1.5 ? calmRef.current + 1 : 0;
    if (calmRef.current > 40 || !inViewRef.current) {
      for (const b of world.bodies) { if (!b.drag && !b.held && calmRef.current > 40) { b.vx = 0; b.vy = 0; b.w = 0; } }
      runningRef.current = false;
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [paint]);

  const wake = useCallback(() => {
    calmRef.current = 0;
    if (runningRef.current || !inViewRef.current) return;
    runningRef.current = true;
    lastRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  /* Letters fall one by one as the stage scrolls up the page. */
  const checkScroll = useCallback(() => {
    const el = stageRef.current;
    const world = worldRef.current;
    if (!el || reducedRef.current || !scrolledRef.current || releasedRef.current >= world.bodies.length) return;
    const p = clamp(progressRef.current, 0, 1);
    const target = Math.ceil(p * world.bodies.length);
    let any = false;
    while (releasedRef.current < target) {
      const b = world.bodies[orderRef.current[releasedRef.current]];
      releasedRef.current += 1;
      if (b && b.held) {
        b.held = false;
        kick(b);
        any = true;
      }
    }
    if (any) { setDropped(true); wake(); }
  }, [wake]);

  /* Whatever is still standing falls, one piece at a time. */
  const dropAll = useCallback(() => {
    if (reducedRef.current || releasedRef.current >= worldRef.current.bodies.length) return;
    window.clearInterval(restRef.current);
    restRef.current = window.setInterval(() => {
      const world = worldRef.current;
      if (releasedRef.current >= world.bodies.length) { window.clearInterval(restRef.current); return; }
      const b = world.bodies[orderRef.current[releasedRef.current]];
      releasedRef.current += 1;
      if (b && b.held) {
        b.held = false;
        kick(b);
        setDropped(true);
        wake();
      }
    }, 45);
  }, [wake]);

  useEffect(() => {
    if (trigger !== 'scroll') return undefined;
    const onScroll = () => {
      scrolledRef.current = true;
      const root = rootRef.current;
      if (root) {
        const r = root.getBoundingClientRect();
        const travel = Math.max(1, r.height - (window.innerHeight || 800));
        progressRef.current = Math.max(progressRef.current, clamp(-r.top / (travel * 0.6), 0, 1));
      }
      window.clearInterval(restRef.current);
      window.clearTimeout(idleRef.current);
      checkScroll();
      if (!reducedRef.current) idleRef.current = window.setTimeout(dropAll, 450);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.clearTimeout(idleRef.current);
      window.clearInterval(restRef.current);
    };
  }, [trigger, checkScroll, dropAll]);

  /* Measure the stage, watch visibility, wait for the font. */
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    reducedRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ro = new ResizeObserver(() => {
      setBox((prev) => {
        const w = Math.round(el.clientWidth);
        const h = Math.round(el.clientHeight);
        return prev.w === w && prev.h === h ? prev : { w, h };
      });
    });
    ro.observe(el);
    const io = new IntersectionObserver(([entry]) => {
      inViewRef.current = entry.isIntersecting;
      if (entry.isIntersecting) wake();
    });
    io.observe(el);
    const bump = () => setFontTick((n) => n + 1);
    if (document.fonts) {
      document.fonts.ready.then(bump);
      document.fonts.addEventListener('loadingdone', bump);
    }
    return () => { if (document.fonts) document.fonts.removeEventListener('loadingdone', bump); ro.disconnect(); io.disconnect(); cancelAnimationFrame(rafRef.current); runningRef.current = false; };
  }, [wake]);

  /* Find the font size that makes the biggest word fill the stage. */
  useIsoLayoutEffect(() => {
    const type = typeRef.current;
    const stage = stageRef.current;
    if (!type || !stage || !box.w || !box.h) return;
    letterRefs.current.forEach((el) => { if (el) { el.removeAttribute('data-physics'); el.style.width = ''; el.style.height = ''; el.style.transform = ''; el.style.transformOrigin = ''; } });
    let maxW = 1;
    type.querySelectorAll('[data-word]').forEach((w) => { maxW = Math.max(maxW, w.getBoundingClientRect().width); });
    const cur = parseFloat(getComputedStyle(type).fontSize) || 64;
    const byWidth = (cur * box.w * 0.6) / maxW;
    const byHeight = (box.h * 0.94) / (Math.max(1, words.length) * 0.8);
    const next = Math.round(Math.min(byWidth, byHeight, 520));
    if (Math.abs(next - fit) > 1) setFit(next);
  }, [box.w, box.h, text, fontTick, fontSize, fit, words.length]);

  /* Lay the letters out as a headline, then turn each one into a body at the same spot. */
  useIsoLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || !box.w || !box.h || !fit) return;
    const world = worldRef.current;
    const els = letterRefs.current.slice(0, bodyCount);
    els.forEach((el) => { if (el) { el.removeAttribute('data-physics'); el.style.width = ''; el.style.height = ''; el.style.transform = ''; el.style.transformOrigin = ''; } });
    const sr = stage.getBoundingClientRect();
    world.w = box.w;
    world.h = box.h;
    world.bounce = bounciness;
    const tiltRad = (clamp(cardTilt, -90, 90) * Math.PI) / 180;
    /* Measure each letter's drawn shape (no side margins, no room above or below),
       so the pieces touch edge to edge. */
    const ctx = document.createElement('canvas').getContext('2d');
    world.bodies = els.map((el, i) => {
      const r = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: fs * 0.6, height: fs };
      const bw = Math.max(4, r.width);
      const bh = Math.max(4, r.height);
      const isBox = i >= total;
      let left = 0; let right = bw; let top = 0; let bottom = bh;
      if (!isBox && el && ctx) {
        const cs = getComputedStyle(el);
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const m = ctx.measureText((el.textContent || '').toUpperCase());
        const ink = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
        const fontH = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
        if (ink > 1 && fontH > 0) {
          const baseline = (bh - fontH) / 2 + m.fontBoundingBoxAscent;
          left = -m.actualBoundingBoxLeft; right = m.actualBoundingBoxRight;
          top = baseline - m.actualBoundingBoxAscent; bottom = baseline + m.actualBoundingBoxDescent;
        }
      }
      const hw = Math.max(2, (right - left) / 2);
      const hh = Math.max(2, (bottom - top) / 2);
      const ox = (left + right) / 2;
      const oy = (top + bottom) / 2;
      const mass = 4 * hw * hh;
      return {
        x: r.left - sr.left + ox, y: r.top - sr.top + oy, vx: 0, vy: 0, a: 0, w: 0,
        hw, hh, r: Math.hypot(hw, hh), base: isBox ? tiltRad : 0, ox, oy, ew: bw, eh: bh,
        im: 1 / mass, ii: 3 / (mass * (hw * hw + hh * hh)),
        drag: false, held: true, in: true, box: isBox, ghost: false,
      };
    });
    els.forEach((el, i) => {
      const b = world.bodies[i];
      if (el && b) {
        el.style.width = `${b.ew}px`; el.style.height = `${b.eh}px`;
        el.style.transformOrigin = `${b.ox}px ${b.oy}px`;
        el.setAttribute('data-physics', 'true');
      }
    });
    homeRef.current = world.bodies.map((b) => ({ x: b.x, y: b.y }));
    floatRef.current = null;
    orderRef.current = world.bodies.map((_, i) => i).sort((a, b) => ((a * 7919) % 31) - ((b * 7919) % 31) || a - b);
    window.clearInterval(restRef.current);
    releasedRef.current = 0;
    progressRef.current = 0;
    dragRef.current = null;
    if (stageRef.current) delete stageRef.current.dataset.grabbing;
    setDropped(false);
    paint();
    /* After a reset the headline fades back in, letter by letter. */
    if (resetTick !== lastResetRef.current) {
      lastResetRef.current = resetTick;
      if (skipFadeRef.current) {
        skipFadeRef.current = false;
      } else if (!reducedRef.current) {
        els.forEach((el, i) => {
          if (el && typeof el.animate === 'function') {
            el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: i * 18, easing: 'ease-out', fill: 'backwards' });
          }
        });
      }
    }
    if (!reducedRef.current && trigger === 'load') {
      const timer = window.setTimeout(() => {
        world.bodies.forEach((b) => { b.held = false; kick(b); });
        setDropped(true);
        releasedRef.current = world.bodies.length;
        wake();
      }, 700);
      return () => window.clearTimeout(timer);
    }
    checkScroll();
    return undefined;
  }, [box.w, box.h, fs, fit, bodyCount, total, text, fontTick, trigger, cardTitle, cardRows, cardTilt, resetTick, paint, wake, checkScroll]);

  useEffect(() => {
    const el = stageRef.current;
    if (trigger !== 'inView' || !el || !fit) return undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { dropAll(); io.disconnect(); }
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [trigger, dropAll, fit, box.w, box.h, resetTick]);

  useEffect(() => { worldRef.current.bounce = bounciness; }, [bounciness]);
  useEffect(() => { worldRef.current.gravity = GRAVITY * (clamp(gravity, 30, 300) / 100); }, [gravity]);

  const localPoint = (e: ReactPointerEvent) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerEnter = () => {
    if (trigger === 'hover') dropAll();
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (floatRef.current) return;
    if (trigger === 'click' || trigger === 'hover') dropAll();
    const world = worldRef.current;
    const p = localPoint(e);
    let hit = -1;
    for (let i = world.bodies.length - 1; i >= 0; i -= 1) {
      const b = world.bodies[i];
      if (b.held) continue;
      const c = Math.cos(b.a + b.base); const s = Math.sin(b.a + b.base);
      const dx = p.x - b.x; const dy = p.y - b.y;
      const inside = Math.abs(dx * c + dy * s) <= b.hw + 6 && Math.abs(-dx * s + dy * c) <= b.hh + 6;
      if (inside) { hit = i; break; }
    }
    if (hit >= 0) {
      const b = world.bodies[hit];
      b.drag = true;
      b.w = 0;
      zRef.current += 1;
      const el = letterRefs.current[hit];
      if (el) el.style.zIndex = String(zRef.current);
      dragRef.current = {
        index: hit, pointerId: e.pointerId, offX: p.x - b.x, offY: p.y - b.y,
        tx: p.x, ty: p.y, pvx: 0, pvy: 0, lastT: performance.now(), lastX: p.x, lastY: p.y,
      };
      stageRef.current!.setPointerCapture(e.pointerId);
      stageRef.current!.dataset.grabbing = 'true';
    } else {
      for (const b of world.bodies) {
        if (b.held) continue;
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        const dist = Math.hypot(dx, dy);
        const fall = clamp(1 - dist / 340, 0, 1);
        if (fall > 0) {
          b.vy -= (520 + Math.random() * 380) * fall;
          b.vx += (dx / (dist || 1)) * 380 * fall;
          b.w += (Math.random() - 0.5) * 3 * fall;
        }
      }
    }
    wake();
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const p = localPoint(e);
    const now = performance.now();
    const dt = Math.max(8, now - d.lastT) / 1000;
    d.pvx = d.pvx * 0.5 + clamp((p.x - d.lastX) / dt, -2600, 2600) * 0.5;
    d.pvy = d.pvy * 0.5 + clamp((p.y - d.lastY) / dt, -2600, 2600) * 0.5;
    d.lastT = now; d.lastX = p.x; d.lastY = p.y;
    d.tx = p.x; d.ty = p.y;
  };

  const release = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const b = worldRef.current.bodies[d.index];
    if (b) {
      const idle = performance.now() - d.lastT > 90;
      b.drag = false;
      b.vx = idle ? 0 : d.pvx;
      b.vy = idle ? 0 : d.pvy;
      b.w = clamp(b.w + b.vx / 900, -4, 4);
    }
    dragRef.current = null;
    delete stageRef.current!.dataset.grabbing;
    wake();
  };

  const reset = () => {
    progressRef.current = 0;
    scrolledRef.current = false;
    window.clearInterval(restRef.current);
    window.clearTimeout(idleRef.current);
    const world = worldRef.current;
    const homes = homeRef.current;
    if (reducedRef.current || homes.length !== world.bodies.length) { setResetTick((n) => n + 1); return; }
    /* Float home: the top of the pile lifts off first. */
    const byDepth = world.bodies.map((b, i) => ({ i, y: b.y })).sort((p, q) => p.y - q.y);
    const items: FloatItem[] = world.bodies.map(() => ({ hx: 0, hy: 0, delay: 0, started: false, seed: 0 }));
    byDepth.forEach(({ i }, rank) => {
      items[i] = { hx: homes[i].x, hy: homes[i].y, delay: rank * 0.07 + Math.random() * 0.15, started: false, seed: Math.random() * 6.28 };
    });
    world.bodies.forEach((b) => { b.drag = false; b.held = false; });
    dragRef.current = null;
    if (stageRef.current) delete stageRef.current.dataset.grabbing;
    releasedRef.current = world.bodies.length;
    floatRef.current = { start: performance.now(), items };
    setDropped(false);
    calmRef.current = 0;
    if (!runningRef.current && inViewRef.current) {
      runningRef.current = true;
      lastRef.current = performance.now();
      rafRef.current = requestAnimationFrame(tick);
    }
  };

  const rootClass = [styles.root, className].filter(Boolean).join(' ');
  let idx = -1;

  return (
    <section
      ref={rootRef}
      className={rootClass}
      aria-label={text}
      style={trigger === 'scroll' ? { minBlockSize: `${100 + clamp(scrollLength, 0, 600)}svh` } : undefined}
    >
      <div
        ref={stageRef}
        className={styles.stage}
        onPointerEnter={onPointerEnter}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div ref={typeRef} className={styles.type} aria-hidden="true" style={{ fontSize: fs }}>
          {words.map((word, wi) => (
            <span key={`${wi}-${word.join('')}`} data-word className={styles.word}>
              {word.map((ch, ci) => {
                idx += 1;
                const i = idx;
                return (
                  <span key={ci} ref={(el) => { letterRefs.current[i] = el; }} className={styles.letter}>{ch}</span>
                );
              })}
            </span>
          ))}
        </div>
        {hasCard && (
          <aside
            ref={(el) => { letterRefs.current[total] = el; }}
            className={styles.card}
            style={{ '--tilt': `${clamp(cardTilt, -90, 90)}deg`, '--scale': clamp(cardSize, 40, 200) / 100 } as CSSProperties}
          >
            <div className={styles.cardFace}>
            {cardTitle && <p className={styles.cardTitle}>{cardTitle}</p>}
            <dl className={styles.cardRows}>
              {(cardRows || []).map((row, i) => (
                <div key={i} className={styles.cardRow}>
                  <dt className={styles.cardLabel}>{row.label}:</dt>
                  <dd className={styles.cardValue}>{row.value}</dd>
                </div>
              ))}
            </dl>
            </div>
          </aside>
        )}
        {showReset && dropped && (
          <button
            type="button"
            className={styles.reset}
            aria-label={resetLabel || 'Reset'}
            title={resetLabel || 'Reset'}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={reset}
          >
            <svg className={styles.resetIcon} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M4.6 2.2v2.8h2.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>
    </section>
  );
}
