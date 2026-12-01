import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import styles from './Component.module.css';

/** One tag in the playground. */
export interface FlingTag {
  /** The word or short phrase written on the tag. */
  label: string;
  /** Where a click on the tag goes. Leave empty for a tag that is not a link. */
  url?: string;
}

export interface FlingTagsProps {
  /** Large heading that sits behind the tags. Leave empty for none. */
  title?: string;
  /** The tags a visitor can grab and throw. */
  tags?: FlingTag[];
  /** 'down' piles the tags at the bottom, 'none' lets them float. */
  gravity?: 'none' | 'down';
  /** How lively the tags bounce, from 0 (dead) to 1 (rubbery). */
  bounciness?: number;
  /** Overall size of the tags. */
  size?: 'medium' | 'large';
  className?: string;
}

const DEFAULT_TAGS: FlingTag[] = [
  { label: 'Branding', url: '#' },
  { label: 'Motion', url: '#' },
  { label: 'Web design', url: '#' },
  { label: 'Strategy', url: '#' },
  { label: 'Art direction', url: '#' },
  { label: 'Packaging', url: '#' },
  { label: 'Type design', url: '#' },
  { label: 'Copywriting', url: '#' },
  { label: 'Illustration', url: '#' },
  { label: 'Campaigns', url: '#' },
  { label: 'Editorial', url: '#' },
  { label: 'Naming', url: '#' },
];

const TONES = [styles.tone0, styles.tone1, styles.tone2, styles.tone3, styles.tone4];
const SCALES = [styles.scale0, styles.scale1, styles.scale2, styles.scale3, styles.scale4, styles.scale5];
const TILTS = [
  styles.tilt0,
  styles.tilt1,
  styles.tilt2,
  styles.tilt3,
  styles.tilt4,
  styles.tilt5,
  styles.tilt6,
];

const KEY_HELP =
  'Each tag can be dragged and thrown. With a tag focused, the arrow keys push it and Enter opens its link.';

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/* ------------------------------------------------------------------ */
/* Rigid bodies: every tag is a capsule (a segment with a radius).      */
/* ------------------------------------------------------------------ */

const TOP = 0;
const RIGHT = 1;
const BOTTOM = 2;
const LEFT = 3;

interface Body {
  li: HTMLElement;
  pill: HTMLElement;
  shadow: HTMLElement;
  x: number;
  y: number;
  a: number;
  vx: number;
  vy: number;
  w: number;
  ux: number;
  uy: number;
  hw: number;
  hh: number;
  hl: number;
  r: number;
  m: number;
  invM: number;
  invI: number;
  im: number;
  ii: number;
  /** 0 waiting to enter, 1 in play. */
  state: number;
  spawnAt: number;
  /** The wall this body may still pass through while it enters, or -1. */
  open: number;
  asleep: boolean;
  /** Still squeezed by a neighbour, so it waits longer before it settles. */
  deep: boolean;
  still: number;
  grab: boolean;
  lx: number;
  ly: number;
  sq: number;
  sqv: number;
  sqAxis: number;
  lift: number;
  phase: number;
  seed: number;
  rest: number;
}

interface Contact {
  a: Body;
  b: Body | null;
  nx: number;
  ny: number;
  rax: number;
  ray: number;
  rbx: number;
  rby: number;
  pen: number;
  kn: number;
  kt: number;
  jn: number;
  jt: number;
  bias: number;
  mu: number;
}

interface Sim {
  grab: (i: number, cx: number, cy: number) => void;
  move: (cx: number, cy: number) => void;
  release: () => void;
  nudge: (i: number, dx: number, dy: number) => void;
}

function rand(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export default function FlingTags({
  title = 'What we do best',
  tags = DEFAULT_TAGS,
  gravity = 'down',
  bounciness = 0.45,
  size = 'large',
  className,
}: FlingTagsProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const helpId = `${uid}-help`;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const simRef = useRef<Sim | null>(null);
  const draggedRef = useRef(false);
  const pointerRef = useRef<number | null>(null);
  const [live, setLive] = useState(false);

  const shown = (Array.isArray(tags) ? tags : []).filter(
    (t) => t && typeof t.label === 'string' && t.label.trim() !== '',
  );
  const signature = shown.map((t) => t.label).join('\u0001');
  const hasTitle = typeof title === 'string' && title.trim() !== '';
  const longTitle = hasTitle && title.length > 40;

  /* The simulation only runs when the visitor has not asked for less motion. */
  useIsoLayoutEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setLive(!mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useIsoLayoutEffect(() => {
    if (!live) return;
    const stage = stageRef.current;
    const list = listRef.current;
    if (!stage || !list) return;
    const items = Array.from(list.children) as HTMLElement[];
    const n = items.length;
    if (n === 0) return;

    const down = gravity !== 'none';
    const bounce = clamp(Number.isFinite(bounciness) ? bounciness : 0.45, 0, 1);
    const restitution = bounce * 0.85;
    const linDamp = down ? 0.12 : 1.0;
    const angDamp = down ? 1.1 : 1.5;

    /* the walls sit a little inside the panel so no pill is cut by its rounded corners */
    const PAD = 5;
    let W = 0;
    let H = 0;
    let G = 0;
    let raf = 0;
    let last = 0;
    let inView = false;
    let started = false;
    let disposed = false;
    let grabbed: Body | null = null;
    let tx = 0;
    let ty = 0;
    let startX = 0;
    let startY = 0;
    const hist: number[] = [];

    const bodies: Body[] = items.map((li, i) => ({
      li,
      pill: li.lastElementChild as HTMLElement,
      shadow: li.firstElementChild as HTMLElement,
      x: 0,
      y: 0,
      a: 0,
      vx: 0,
      vy: 0,
      w: 0,
      ux: 1,
      uy: 0,
      hw: 1,
      hh: 1,
      hl: 0,
      r: 1,
      m: 1,
      invM: 1,
      invI: 1,
      im: 1,
      ii: 1,
      state: 0,
      spawnAt: 0,
      open: -1,
      asleep: false,
      deep: false,
      still: 0,
      grab: false,
      lx: 0,
      ly: 0,
      sq: 0,
      sqv: 0,
      sqAxis: 1,
      lift: 0,
      phase: rand(i * 7 + 3) * 6.283,
      seed: rand(i * 13 + 1) * 6.283,
      rest: (rand(i * 5 + 2) - 0.5) * 0.36,
    }));

    for (const b of bodies) b.li.style.opacity = '0';

    /* ---------- measuring ---------- */

    const measure = () => {
      stage.style.minBlockSize = '';
      W = stage.clientWidth;
      const maxW = Math.max(96, W - 20);
      let area = 0;
      for (const b of bodies) {
        const pill = b.pill;
        pill.style.fontSize = '';
        pill.style.whiteSpace = '';
        pill.style.maxInlineSize = '';
        let w = pill.offsetWidth;
        if (w > maxW) {
          const fs = parseFloat(getComputedStyle(pill).fontSize) || 16;
          const next = Math.max(13, Math.floor(((fs * maxW) / w) * 50) / 50);
          pill.style.fontSize = `${next}px`;
          w = pill.offsetWidth;
          if (w > maxW) {
            pill.style.whiteSpace = 'normal';
            pill.style.maxInlineSize = `${maxW}px`;
            w = pill.offsetWidth;
          }
        }
        const h = pill.offsetHeight;
        b.hw = Math.max(4, w / 2);
        b.hh = Math.max(4, h / 2);
        b.r = Math.min(b.hw, b.hh);
        b.hl = b.hw - b.r;
        b.m = Math.max(1, (w * h) / 1000);
        b.invM = 1 / b.m;
        b.invI = 12 / (b.m * (w * w + h * h));
        area += w * h;
      }
      const base = stage.clientHeight;
      const titleH = titleRef.current ? titleRef.current.offsetHeight : 0;
      const need = down ? titleH * 0.8 + area / (W * 0.56) + 16 : area / (W * 0.3);
      if (need > base) stage.style.minBlockSize = `${Math.ceil(need)}px`;
      H = stage.clientHeight;
      G = down ? clamp(W * 2.2, 1300, 2600) : 0;
    };

    /* ---------- contacts ---------- */

    const pool: Contact[] = [];
    let cn = 0;

    const addContact = (
      a: Body,
      b: Body | null,
      nx: number,
      ny: number,
      px: number,
      py: number,
      pen: number,
      mu: number,
    ) => {
      let c = pool[cn];
      if (!c) {
        c = { a, b, nx, ny, rax: 0, ray: 0, rbx: 0, rby: 0, pen, kn: 0, kt: 0, jn: 0, jt: 0, bias: 0, mu };
        pool[cn] = c;
      }
      cn += 1;
      c.a = a;
      c.b = b;
      c.nx = nx;
      c.ny = ny;
      c.rax = px - a.x;
      c.ray = py - a.y;
      c.rbx = b ? px - b.x : 0;
      c.rby = b ? py - b.y : 0;
      c.pen = pen;
      c.jn = 0;
      c.jt = 0;
      c.mu = mu;
    };

    const wallsFor = (b: Body, px: number, py: number) => {
      const r = b.r;
      if (b.open !== LEFT && px - r < PAD) addContact(b, null, 1, 0, px - r, py, PAD + r - px, 0.4);
      if (b.open !== RIGHT && px + r > W - PAD)
        addContact(b, null, -1, 0, px + r, py, px + r - W + PAD, 0.4);
      if (b.open !== TOP && py - r < PAD) addContact(b, null, 0, 1, px, py - r, PAD + r - py, 0.4);
      if (b.open !== BOTTOM && py + r > H - PAD)
        addContact(b, null, 0, -1, px, py + r, py + r - H + PAD, 0.5);
    };

    /* Up to two contacts per pair, so a tag lying flat on another does not rock. */
    let c1p = 0;
    let c1x = 0;
    let c1y = 0;
    let c1nx = 0;
    let c1ny = 0;
    let c2p = 0;
    let c2x = 0;
    let c2y = 0;
    let c2nx = 0;
    let c2ny = 0;

    const candidate = (pen: number, x: number, y: number, nx: number, ny: number) => {
      if (pen > c1p) {
        c2p = c1p;
        c2x = c1x;
        c2y = c1y;
        c2nx = c1nx;
        c2ny = c1ny;
        c1p = pen;
        c1x = x;
        c1y = y;
        c1nx = nx;
        c1ny = ny;
      } else if (pen > c2p) {
        c2p = pen;
        c2x = x;
        c2y = y;
        c2nx = nx;
        c2ny = ny;
      }
    };

    /* End cap of `p` (sign s) against the spine of `q`. flip: p is body B. */
    const capVsSpine = (p: Body, s: number, q: Body, flip: boolean) => {
      const px = p.x + p.ux * p.hl * s;
      const py = p.y + p.uy * p.hl * s;
      const t = clamp((px - q.x) * q.ux + (py - q.y) * q.uy, -q.hl, q.hl);
      const qx = q.x + q.ux * t;
      const qy = q.y + q.uy * t;
      let dx = px - qx;
      let dy = py - qy;
      let d = Math.sqrt(dx * dx + dy * dy);
      const sum = p.r + q.r;
      if (d >= sum) return;
      if (d < 1e-4) {
        dx = p.x - q.x;
        dy = p.y - q.y;
        d = Math.sqrt(dx * dx + dy * dy);
        if (d < 1e-4) {
          dx = 0;
          dy = -1;
          d = 1;
        }
        dx /= d;
        dy /= d;
        d = 0;
      } else {
        dx /= d;
        dy /= d;
      }
      const pen = sum - d;
      /* contact point halfway through the overlap, normal pointing B -> A */
      const cx = qx + dx * (q.r - pen * 0.5);
      const cy = qy + dy * (q.r - pen * 0.5);
      if (flip) candidate(pen, cx, cy, -dx, -dy);
      else candidate(pen, cx, cy, dx, dy);
    };

    /* Two spines that cross: push the one whose end is nearest back out. */
    let xDepth = 0;
    let xnx = 0;
    let xny = 0;
    let xpx = 0;
    let xpy = 0;
    const crossing = (a: Body, b: Body): boolean => {
      if (a.hl < 0.5 || b.hl < 0.5) return false;
      const den = a.ux * b.uy - a.uy * b.ux;
      if (Math.abs(den) < 1e-5) return false;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const s = (dx * b.uy - dy * b.ux) / den;
      const t = (dx * a.uy - dy * a.ux) / den;
      if (Math.abs(s) >= a.hl || Math.abs(t) >= b.hl) return false;
      const sin = Math.abs(den);
      const dA = (a.hl - Math.abs(s)) * sin;
      const dB = (b.hl - Math.abs(t)) * sin;
      xpx = a.x + a.ux * s;
      xpy = a.y + a.uy * s;
      if (dA <= dB) {
        /* move A across B's line, toward the side its bulk is on */
        const side = s > 0 ? -1 : 1;
        let nx = -b.uy;
        let ny = b.ux;
        if (nx * a.ux * side + ny * a.uy * side < 0) {
          nx = -nx;
          ny = -ny;
        }
        xnx = nx;
        xny = ny;
        xDepth = dA + a.r + b.r;
      } else {
        const side = t > 0 ? -1 : 1;
        let nx = -a.uy;
        let ny = a.ux;
        if (nx * b.ux * side + ny * b.uy * side < 0) {
          nx = -nx;
          ny = -ny;
        }
        xnx = -nx;
        xny = -ny;
        xDepth = dB + a.r + b.r;
      }
      return true;
    };

    const touching = (a: Body, b: Body): boolean => {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const reach = a.hl + a.r + b.hl + b.r + 4;
      if (dx * dx + dy * dy > reach * reach) return false;
      if (crossing(a, b)) return true;
      c1p = 0;
      c2p = 0;
      capVsSpine(a, -1, b, false);
      capVsSpine(a, 1, b, false);
      capVsSpine(b, -1, a, true);
      capVsSpine(b, 1, a, true);
      return c1p > 0;
    };

    const detect = () => {
      cn = 0;
      for (let i = 0; i < n; i += 1) {
        const a = bodies[i];
        if (a.state !== 1) continue;
        if (!a.asleep) {
          if (a.hl > 0.5) {
            wallsFor(a, a.x - a.ux * a.hl, a.y - a.uy * a.hl);
            wallsFor(a, a.x + a.ux * a.hl, a.y + a.uy * a.hl);
          } else {
            wallsFor(a, a.x, a.y);
          }
        }
        for (let j = i + 1; j < n; j += 1) {
          const b = bodies[j];
          if (b.state !== 1) continue;
          if (a.asleep && b.asleep) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const reach = a.hl + a.r + b.hl + b.r;
          if (dx * dx + dy * dy > reach * reach) continue;
          if (crossing(a, b)) {
            a.asleep = false;
            b.asleep = false;
            a.still = 0;
            b.still = 0;
            addContact(a, b, xnx, xny, xpx, xpy, xDepth, 0.32);
            continue;
          }
          c1p = 0;
          c2p = 0;
          capVsSpine(a, -1, b, false);
          if (a.hl > 0.5) capVsSpine(a, 1, b, false);
          capVsSpine(b, -1, a, true);
          if (b.hl > 0.5) capVsSpine(b, 1, a, true);
          if (c1p <= 0) continue;
          if (a.asleep !== b.asleep) {
            const mover = a.asleep ? b : a;
            const sleeper = a.asleep ? a : b;
            if (mover.grab || mover.vx * mover.vx + mover.vy * mover.vy > 2500) {
              sleeper.asleep = false;
              sleeper.still = 0;
            }
          }
          addContact(a, b, c1nx, c1ny, c1x, c1y, c1p, 0.32);
          if (c2p > 0) {
            const ex = c2x - c1x;
            const ey = c2y - c1y;
            if (ex * ex + ey * ey > 16) addContact(a, b, c2nx, c2ny, c2x, c2y, c2p, 0.32);
          }
        }
      }
    };

    const thump = (b: Body, nx: number, ny: number, amount: number) => {
      if (Math.abs(b.sq) > 0.03) return;
      b.sqAxis = Math.abs(nx * b.ux + ny * b.uy) > 0.7 ? 1 : -1;
      b.sqv = amount * 26;
    };

    const prestep = () => {
      for (let k = 0; k < cn; k += 1) {
        const c = pool[k];
        const a = c.a;
        const b = c.b;
        const bim = b ? b.im : 0;
        const bii = b ? b.ii : 0;
        const rnA = c.rax * c.ny - c.ray * c.nx;
        const rnB = c.rbx * c.ny - c.rby * c.nx;
        c.kn = a.im + bim + a.ii * rnA * rnA + bii * rnB * rnB;
        const tnx = -c.ny;
        const tny = c.nx;
        const rtA = c.rax * tny - c.ray * tnx;
        const rtB = c.rbx * tny - c.rby * tnx;
        c.kt = a.im + bim + a.ii * rtA * rtA + bii * rtB * rtB;
        let rvx = a.vx - a.w * c.ray;
        let rvy = a.vy + a.w * c.rax;
        if (b) {
          rvx -= b.vx - b.w * c.rby;
          rvy -= b.vy + b.w * c.rbx;
        }
        const vn = rvx * c.nx + rvy * c.ny;
        c.bias = vn < -140 ? -restitution * (b ? 0.8 : 1) * vn : 0;
        if (vn < -520) {
          const amount = Math.min(0.2, -vn / 4200);
          thump(a, c.nx, c.ny, amount);
          if (b) thump(b, c.nx, c.ny, amount);
        }
      }
    };

    const solve = () => {
      for (let k = 0; k < cn; k += 1) {
        const c = pool[k];
        if (c.kn < 1e-9) continue;
        const a = c.a;
        const b = c.b;
        const nx = c.nx;
        const ny = c.ny;
        let rvx = a.vx - a.w * c.ray;
        let rvy = a.vy + a.w * c.rax;
        if (b) {
          rvx -= b.vx - b.w * c.rby;
          rvy -= b.vy + b.w * c.rbx;
        }
        let dj = (c.bias - (rvx * nx + rvy * ny)) / c.kn;
        const j0 = c.jn;
        c.jn = Math.max(j0 + dj, 0);
        dj = c.jn - j0;
        let ix = nx * dj;
        let iy = ny * dj;
        a.vx += ix * a.im;
        a.vy += iy * a.im;
        a.w += a.ii * (c.rax * iy - c.ray * ix);
        if (b) {
          b.vx -= ix * b.im;
          b.vy -= iy * b.im;
          b.w -= b.ii * (c.rbx * iy - c.rby * ix);
        }
        if (c.kt < 1e-9) continue;
        const tnx = -ny;
        const tny = nx;
        rvx = a.vx - a.w * c.ray;
        rvy = a.vy + a.w * c.rax;
        if (b) {
          rvx -= b.vx - b.w * c.rby;
          rvy -= b.vy + b.w * c.rbx;
        }
        let dt = -(rvx * tnx + rvy * tny) / c.kt;
        const t0 = c.jt;
        const lim = c.mu * c.jn;
        c.jt = clamp(t0 + dt, -lim, lim);
        dt = c.jt - t0;
        ix = tnx * dt;
        iy = tny * dt;
        a.vx += ix * a.im;
        a.vy += iy * a.im;
        a.w += a.ii * (c.rax * iy - c.ray * ix);
        if (b) {
          b.vx -= ix * b.im;
          b.vy -= iy * b.im;
          b.w -= b.ii * (c.rbx * iy - c.rby * ix);
        }
      }
    };

    /* Push overlapping tags apart directly, so resting piles gain no energy. */
    const separate = () => {
      for (let k = 0; k < cn; k += 1) {
        const c = pool[k];
        if (c.kn < 1e-9) continue;
        const depth = Math.min(c.pen - 0.4, 6);
        if (depth <= 0) continue;
        const a = c.a;
        const b = c.b;
        if (depth > 1.2) {
          a.deep = true;
          if (b) b.deep = true;
        }
        const lambda = (depth * (b ? 0.3 : 0.6)) / c.kn;
        const ix = c.nx * lambda;
        const iy = c.ny * lambda;
        a.x += ix * a.im;
        a.y += iy * a.im;
        a.a += a.ii * (c.rax * iy - c.ray * ix);
        if (b) {
          b.x -= ix * b.im;
          b.y -= iy * b.im;
          b.a -= b.ii * (c.rbx * iy - c.rby * ix);
        }
      }
    };

    /* ---------- one sub-step ---------- */

    const step = (h: number) => {
      for (let i = 0; i < n; i += 1) {
        const b = bodies[i];
        b.deep = false;
        if (b.state !== 1 || b.asleep) continue;
        b.vy += G * h;
        if (!down) {
          b.phase += h * 0.22;
          b.vx += Math.cos(b.phase) * 16 * h;
          b.vy += Math.sin(b.phase * 1.3 + b.seed) * 16 * h;
          if (!b.grab) {
            const off = Math.atan2(Math.sin(b.a - b.rest), Math.cos(b.a - b.rest));
            b.w -= off * 1.6 * h;
          }
          if (b.open >= 0) {
            b.vx += (W * 0.5 - b.x) * 0.6 * h;
            b.vy += (H * 0.5 - b.y) * 0.6 * h;
          }
        }
        if (b.grab) {
          const rx = b.ux * b.lx - b.uy * b.ly;
          const ry = b.uy * b.lx + b.ux * b.ly;
          const pvx = b.vx - b.w * ry;
          const pvy = b.vy + b.w * rx;
          let ax = 1000 * (tx - (b.x + rx)) - 44 * pvx;
          let ay = 1000 * (ty - (b.y + ry)) - 44 * pvy;
          const mag = Math.sqrt(ax * ax + ay * ay);
          if (mag > 90000) {
            ax *= 90000 / mag;
            ay *= 90000 / mag;
          }
          b.vx += ax * h;
          b.vy += ay * h;
          b.w += (rx * ay - ry * ax) * b.m * b.invI * h;
          b.w /= 1 + h * 5;
        }
        b.vx /= 1 + h * linDamp;
        b.vy /= 1 + h * linDamp;
        b.w /= 1 + h * angDamp;
      }

      detect();
      for (let i = 0; i < n; i += 1) {
        const b = bodies[i];
        b.im = b.asleep ? 0 : b.invM;
        b.ii = b.asleep ? 0 : b.invI;
      }
      prestep();
      for (let it = 0; it < 8; it += 1) solve();

      for (let i = 0; i < n; i += 1) {
        const b = bodies[i];
        if (b.state !== 1 || b.asleep) continue;
        const sp = b.vx * b.vx + b.vy * b.vy;
        if (sp > 2.2e7) {
          const k = Math.sqrt(2.2e7 / sp);
          b.vx *= k;
          b.vy *= k;
        }
        b.w = clamp(b.w, -36, 36);
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.a += b.w * h;
      }
      separate();

      for (let i = 0; i < n; i += 1) {
        const b = bodies[i];
        if (b.state !== 1 || b.asleep) continue;
        if (!Number.isFinite(b.x + b.y + b.a + b.vx + b.vy + b.w)) {
          b.x = W / 2;
          b.y = H / 2;
          b.a = 0;
          b.vx = 0;
          b.vy = 0;
          b.w = 0;
        }
        b.ux = Math.cos(b.a);
        b.uy = Math.sin(b.a);
        const ex = Math.abs(b.ux) * b.hl + b.r;
        const ey = Math.abs(b.uy) * b.hl + b.r;
        if (b.open >= 0) {
          if (b.x - ex >= PAD && b.x + ex <= W - PAD && b.y - ey >= PAD && b.y + ey <= H - PAD) {
            b.open = -1;
          }
        } else {
          if (b.x < -b.r || b.x > W + b.r) b.x = clamp(b.x, b.r, W - b.r);
          if (b.y < -b.r || b.y > H + b.r) b.y = clamp(b.y, b.r, H - b.r);
        }
        if (down && !b.grab && b.open < 0) {
          if (b.vx * b.vx + b.vy * b.vy < 144 && Math.abs(b.w) < 0.2) {
            b.still += h;
            if (b.still > (b.deep ? 1.3 : 0.45)) {
              b.asleep = true;
              b.vx = 0;
              b.vy = 0;
              b.w = 0;
              /* a pill is symmetric: one that lands upside down turns its label over */
              if (b.ux < -0.15) {
                b.a += Math.PI;
                b.ux = -b.ux;
                b.uy = -b.uy;
                b.lx = -b.lx;
                b.ly = -b.ly;
                b.sqAxis = -1;
                b.sq = 0;
                b.sqv = 2.6;
              }
            }
          } else {
            b.still = 0;
          }
        }
      }
    };

    /* ---------- drawing ---------- */

    const draw = (dt: number) => {
      for (let i = 0; i < n; i += 1) {
        const b = bodies[i];
        if (b.state !== 1) continue;
        b.sqv += (-620 * b.sq - 15 * b.sqv) * dt;
        b.sq = clamp(b.sq + b.sqv * dt, -0.16, 0.22);
        b.lift += ((b.grab ? 1 : 0) - b.lift) * Math.min(1, dt * 14);
        const s = b.sq;
        const up = 1 + b.lift * 0.035;
        const sx = (b.sqAxis > 0 ? 1 - s : 1 + s * 0.3) * up;
        const sy = (b.sqAxis > 0 ? 1 + s * 0.5 : 1 - s) * up;
        const rot = `rotate(${b.a.toFixed(4)}rad) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
        b.li.style.transform = `translate3d(${(b.x - b.hw).toFixed(2)}px, ${(b.y - b.hh).toFixed(2)}px, 0)`;
        b.pill.style.transform = rot;
        b.shadow.style.transform = `translate(0, ${(5 + b.lift * 13).toFixed(2)}px) ${rot}`;
      }
    };

    const blocked = (b: Body): boolean => {
      for (let k = 0; k < n; k += 1) {
        const o = bodies[k];
        if (o !== b && o.state === 1 && touching(b, o)) return true;
      }
      return false;
    };

    const place = (b: Body, i: number, tryNo: number) => {
      const u = (i * 0.618034 + 0.21 + tryNo * 0.381966) % 1;
      const v = (i * 0.754877 + 0.37 + tryNo * 0.569840) % 1;
      if (down) {
        b.a = (rand(i * 11 + 5) - 0.5) * 0.9;
        b.ux = Math.cos(b.a);
        b.uy = Math.sin(b.a);
        const ex = Math.abs(b.ux) * b.hl + b.r + 2;
        const ey = Math.abs(b.uy) * b.hl + b.r;
        b.x = W <= ex * 2 ? W / 2 : ex + u * (W - ex * 2);
        b.y = -ey - 8;
        b.vx = (rand(i * 17 + 9) - 0.5) * 160;
        b.vy = 260;
        b.w = (rand(i * 19 + 4) - 0.5) * 3.4;
        b.open = TOP;
      } else {
        b.a = b.rest + (rand(i * 11 + 5) - 0.5) * 0.8;
        b.ux = Math.cos(b.a);
        b.uy = Math.sin(b.a);
        const ex = Math.abs(b.ux) * b.hl + b.r + 2;
        const ey = Math.abs(b.uy) * b.hl + b.r + 2;
        const gx = W <= ex * 2 ? W / 2 : ex + u * (W - ex * 2);
        const gy = H <= ey * 2 ? H / 2 : ey + v * (H - ey * 2);
        const side = i % 4;
        b.open = side;
        b.x = side === LEFT ? -ex - 8 : side === RIGHT ? W + ex + 8 : gx;
        b.y = side === TOP ? -ey - 8 : side === BOTTOM ? H + ey + 8 : gy;
        b.vx = (gx - b.x) * linDamp * 1.25;
        b.vy = (gy - b.y) * linDamp * 1.25;
        b.w = (rand(i * 19 + 4) - 0.5) * 1.6;
      }
    };

    /* A tag only enters where there is room for it; otherwise it waits a beat. */
    const spawn = (b: Body, i: number): boolean => {
      for (let tryNo = 0; tryNo < 5; tryNo += 1) {
        place(b, i, tryNo);
        if (!blocked(b)) {
          b.state = 1;
          b.asleep = false;
          b.still = 0;
          b.li.style.opacity = '1';
          return true;
        }
      }
      return false;
    };

    const shouldRun = () => {
      if (!inView) return false;
      if (grabbed) return true;
      for (let i = 0; i < n; i += 1) {
        const b = bodies[i];
        if (b.state !== 1 || !b.asleep) return true;
        if (Math.abs(b.sq) > 0.002 || Math.abs(b.sqv) > 0.02 || b.lift > 0.004) return true;
      }
      return false;
    };

    const frame = (t: number) => {
      raf = 0;
      if (disposed) return;
      const dt = clamp((t - last) / 1000, 1 / 240, 1 / 30);
      last = t;
      for (let i = 0; i < n; i += 1) {
        const b = bodies[i];
        if (b.state === 0 && started && t >= b.spawnAt && !spawn(b, i)) b.spawnAt = t + 45;
      }
      const h = dt / 4;
      for (let s = 0; s < 4; s += 1) step(h);
      draw(dt);
      if (shouldRun()) raf = requestAnimationFrame(frame);
    };

    const kick = () => {
      if (raf || disposed || !inView) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const wakeAll = () => {
      for (const b of bodies) {
        b.asleep = false;
        b.still = 0;
      }
      kick();
    };

    /* ---------- pointer and keyboard ---------- */

    const local = (cx: number, cy: number) => {
      const rect = stage.getBoundingClientRect();
      const sx = rect.width > 0 ? W / rect.width : 1;
      return [(cx - rect.left) * sx, (cy - rect.top) * sx];
    };

    simRef.current = {
      grab(i, cx, cy) {
        const b = bodies[i];
        if (!b || b.state !== 1) return;
        const [px, py] = local(cx, cy);
        const dx = px - b.x;
        const dy = py - b.y;
        b.lx = clamp(dx * b.ux + dy * b.uy, -b.hw, b.hw);
        b.ly = clamp(-dx * b.uy + dy * b.ux, -b.hh, b.hh);
        b.grab = true;
        grabbed = b;
        tx = px;
        ty = py;
        startX = px;
        startY = py;
        hist.length = 0;
        hist.push(performance.now(), px, py);
        b.li.style.zIndex = '2';
        b.pill.style.cursor = 'grabbing';
        wakeAll();
      },
      move(cx, cy) {
        if (!grabbed) return;
        const [px, py] = local(cx, cy);
        tx = clamp(px, 0, W);
        ty = clamp(py, 0, H);
        if (Math.abs(px - startX) + Math.abs(py - startY) > 6) draggedRef.current = true;
        hist.push(performance.now(), px, py);
        if (hist.length > 30) hist.splice(0, 3);
        kick();
      },
      release() {
        const b = grabbed;
        if (!b) return;
        grabbed = null;
        b.grab = false;
        b.li.style.zIndex = '';
        b.pill.style.cursor = '';
        if (draggedRef.current && hist.length >= 6) {
          const now = performance.now();
          const end = hist.length - 3;
          let k = end;
          while (k >= 3 && now - hist[k - 3] <= 110) k -= 3;
          const span = (hist[end] - hist[k]) / 1000;
          if (k < end && span > 0.012 && now - hist[end] < 90) {
            const pvx = clamp((hist[end + 1] - hist[k + 1]) / span, -4200, 4200);
            const pvy = clamp((hist[end + 2] - hist[k + 2]) / span, -4200, 4200);
            b.vx = b.vx * 0.2 + pvx * 0.8;
            b.vy = b.vy * 0.2 + pvy * 0.8;
            /* a throw from off-centre keeps some of its swing */
            const rx = b.ux * b.lx - b.uy * b.ly;
            const ry = b.uy * b.lx + b.ux * b.ly;
            b.w += clamp(((rx * pvy - ry * pvx) / (b.hw * b.hw + b.hh * b.hh)) * 0.6, -9, 9);
          }
        }
        wakeAll();
      },
      nudge(i, dx, dy) {
        const b = bodies[i];
        if (!b || b.state !== 1) return;
        const push = clamp(W * 0.7, 380, 760);
        b.vx += dx * push;
        b.vy += dy * push * (down && dy < 0 ? 1.5 : 1);
        b.w += (dx !== 0 ? dx : -dy) * 1.8;
        thump(b, dx, dy, 0.07);
        wakeAll();
      },
    };

    /* ---------- lifecycle ---------- */

    measure();

    const resize = () => {
      const oldW = W;
      const oldH = H;
      measure();
      /* the tags scale with the panel, so the pile is scaled with them */
      const k = oldW > 0 ? W / oldW : 1;
      for (const b of bodies) {
        if (b.state !== 1) continue;
        b.x *= k;
        if (b.open < 0) b.y = H - (oldH - b.y) * k;
        b.x = clamp(b.x, b.r, Math.max(b.r, W - b.r));
        if (b.open < 0) b.y = clamp(b.y, b.r, Math.max(b.r, H - b.r));
      }
      wakeAll();
    };

    const ro = new ResizeObserver(() => {
      if (Math.abs(stage.clientWidth - W) > 0.5) resize();
    });
    ro.observe(stage);

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) inView = entry.isIntersecting;
        if (inView && !started) {
          started = true;
          const now = performance.now();
          bodies.forEach((b, i) => {
            b.spawnAt = now + 140 + i * (n > 14 ? 60 : 90);
          });
        }
        if (inView) kick();
      },
      { threshold: 0.2 },
    );
    io.observe(stage);

    const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
    if (fonts && fonts.ready) {
      fonts.ready.then(() => {
        if (!disposed) resize();
      });
    }

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      simRef.current = null;
      stage.style.minBlockSize = '';
      for (const b of bodies) {
        b.li.style.transform = '';
        b.li.style.opacity = '';
        b.li.style.zIndex = '';
        b.pill.style.transform = '';
        b.pill.style.cursor = '';
        b.pill.style.fontSize = '';
        b.pill.style.whiteSpace = '';
        b.pill.style.maxInlineSize = '';
        b.shadow.style.transform = '';
      }
    };
  }, [live, signature, gravity, bounciness, size, hasTitle, longTitle]);

  /* ---------- handlers ---------- */

  const onPointerDown = (i: number) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (pointerRef.current !== null || !simRef.current) return;
    draggedRef.current = false;
    pointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety, the drag still works inside the tag */
    }
    simRef.current.grab(i, e.clientX, e.clientY);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (pointerRef.current !== e.pointerId) return;
    simRef.current?.move(e.clientX, e.clientY);
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLElement>) => {
    if (pointerRef.current !== e.pointerId) return;
    pointerRef.current = null;
    simRef.current?.release();
  };

  const onClick = (e: ReactMouseEvent<HTMLElement>) => {
    if (draggedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      draggedRef.current = false;
    }
  };

  const onKeyDown = (i: number) => (e: ReactKeyboardEvent<HTMLElement>) => {
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -1;
    else if (e.key === 'ArrowRight') dx = 1;
    else if (e.key === 'ArrowUp') dy = -1;
    else if (e.key === 'ArrowDown') dy = 1;
    else return;
    if (!simRef.current) return;
    e.preventDefault();
    simRef.current.nudge(i, dx, dy);
  };

  const stopNativeDrag = (e: { preventDefault: () => void }) => e.preventDefault();

  const rootClass = [styles.root, className].filter(Boolean).join(' ');
  const sizeClass = size === 'medium' ? styles.medium : styles.large;

  return (
    <section className={rootClass} aria-labelledby={hasTitle ? titleId : undefined}>
      <div ref={stageRef} className={live ? styles.stageLive : styles.stage}>
        {hasTitle ? (
          <h2
            ref={titleRef}
            id={titleId}
            className={longTitle ? styles.titleLong : styles.title}
          >
            {title}
          </h2>
        ) : null}
        <ul
          ref={listRef}
          className={`${live ? styles.listLive : styles.list} ${sizeClass}`}
          aria-describedby={live ? helpId : undefined}
        >
          {shown.map((tag, i) => {
            const pillClass = [
              live ? styles.pillLive : styles.pill,
              TONES[i % TONES.length],
            ].join(' ');
            const itemClass = [
              live ? styles.itemLive : styles.item,
              SCALES[i % SCALES.length],
              live ? '' : TILTS[i % TILTS.length],
            ]
              .filter(Boolean)
              .join(' ');
            const shared = {
              className: pillClass,
              onPointerDown: onPointerDown(i),
              onPointerMove,
              onPointerUp: onPointerEnd,
              onPointerCancel: onPointerEnd,
              onClick,
              onKeyDown: onKeyDown(i),
              onDragStart: stopNativeDrag,
              draggable: false,
            };
            const url = typeof tag.url === 'string' ? tag.url.trim() : '';
            return (
              <li key={`${i}-${tag.label}`} className={itemClass}>
                <span className={live ? styles.shadowLive : styles.shadow} aria-hidden="true" />
                {url ? (
                  <a href={url} {...shared}>
                    {tag.label}
                  </a>
                ) : (
                  <button type="button" {...shared}>
                    {tag.label}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p id={helpId} className={styles.help}>
          {KEY_HELP}
        </p>
      </div>
    </section>
  );
}
