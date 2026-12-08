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
  /** Heading that sits behind the tags. Leave empty for none. */
  title?: string;
  /** The tags a visitor can grab, throw, burst and melt. */
  tags?: FlingTag[];
  /** Overall size of the tags. */
  size?: 'medium' | 'large';
  /** On: a tap bursts a tag into droplets, a long press melts it, a hard throw shatters it. Off: tags only drop, swing and bounce. */
  liquid?: boolean;
  /** How lively the tags bounce, from 0 (dead) to 1 (rubbery). */
  bounciness?: number;
  className?: string;
}

const DEFAULT_TAGS: FlingTag[] = [
  { label: 'Branding', url: '#' },
  { label: 'Strategy', url: '#' },
  { label: 'Naming', url: '#' },
  { label: 'Illustration', url: '#' },
  { label: 'Type design', url: '#' },
  { label: 'Art direction', url: '#' },
  { label: 'Web design', url: '#' },
  { label: 'Campaigns', url: '#' },
  { label: 'Copywriting', url: '#' },
  { label: 'Editorial', url: '#' },
  { label: 'Packaging', url: '#' },
  { label: 'Motion', url: '#' },
  { label: 'Film', url: '#' },
  { label: 'Social', url: '#' },
  { label: 'Print', url: '#' },
  { label: 'Events', url: '#' },
  { label: 'Merch', url: '#' },
  { label: 'Research', url: '#' },
  { label: 'Pitching', url: '#' },
  { label: 'Identity', url: '#' },
  { label: 'Signage', url: '#' },
  { label: 'Books', url: '#' },
  { label: 'Apps', url: '#' },
  { label: 'Posters', url: '#' },
  { label: 'Photography', url: '#' },
  { label: 'Sound', url: '#' },
  { label: 'UX', url: '#' },
  { label: 'Wayfinding', url: '#' },
  { label: 'Exhibitions', url: '#' },
  { label: 'Design systems', url: '#' },
  { label: 'Typography', url: '#' },
  { label: 'Logos', url: '#' },
  { label: 'Animation', url: '#' },
  { label: 'Podcasts', url: '#' },
  { label: 'Newsletters', url: '#' },
  { label: 'Icons', url: '#' },
  { label: 'Murals', url: '#' },
  { label: 'Retail', url: '#' },
  { label: 'Workshops', url: '#' },
  { label: 'Stickers', url: '#' },
];

const TILTS = [styles.tilt0, styles.tilt1, styles.tilt2, styles.tilt3, styles.tilt4, styles.tilt5];

const KEY_HELP =
  'Each tag can be dragged and thrown. A tap bursts a tag into droplets and a long press melts it; it falls back in a moment later. With a tag focused, the arrow keys push it, Enter opens its link or bursts it.';

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/* ------------------------------------------------------------------ */
/* Rigid bodies: every tag is a capsule (a segment with a radius) and   */
/* every droplet a circle (a capsule with no length).                  */
/* ------------------------------------------------------------------ */

const TOP = 0;
const RIGHT = 1;
const BOTTOM = 2;
const LEFT = 3;

/** state: 0 waiting to enter, 1 in play, 2 burst (gone), 3 puddle (a droplet that is flattening, out of the physics). */
interface Body {
  el: HTMLElement;
  liq: HTMLElement;
  pill: HTMLElement | null;
  label: HTMLElement | null;
  drop: boolean;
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
  /** Sim-clock times of the burst and melt phases, 0 when not running. */
  swell: number;
  melt: number;
  lastDrip: number;
  /** Sim-clock time of a hard throw; a hard hit soon after shatters the tag. */
  armed: number;
  born: number;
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
  burst: (i: number) => void;
}

function rand(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function rnd(lo: number, hi: number): number {
  return lo + Math.random() * (hi - lo);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function makeBody(el: HTMLElement, liq: HTMLElement, pill: HTMLElement | null, label: HTMLElement | null, drop: boolean, i: number): Body {
  return {
    el,
    liq,
    pill,
    label,
    drop,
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
    swell: 0,
    melt: 0,
    lastDrip: 0,
    armed: 0,
    born: 0,
    ...(drop ? {} : { a: (rand(i * 5 + 2) - 0.5) * 0.36 }),
  };
}

export default function FlingTags({
  title = '',
  tags = DEFAULT_TAGS,
  size = 'large',
  liquid = true,
  bounciness = 0.3,
  className,
}: FlingTagsProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const helpId = `${uid}-help`;
  const gooId = `${uid}-goo`;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const gooRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<Sim | null>(null);
  const draggedRef = useRef(false);
  const pointerRef = useRef<number | null>(null);
  const [live, setLive] = useState(false);

  const shown = (Array.isArray(tags) ? tags : []).filter(
    (t) => t && typeof t.label === 'string' && t.label.trim() !== '',
  );
  const signature = shown.map((t) => t.label).join('\u0001');
  const hasTitle = typeof title === 'string' && title.trim() !== '';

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
    const goo = gooRef.current;
    if (!stage || !list || !goo) return;
    const items = Array.from(list.children) as HTMLElement[];
    const n = items.length;
    if (n === 0) return;

    const bounce = clamp(Number.isFinite(bounciness) ? bounciness : 0.3, 0, 1);
    const restitution = bounce * 0.85;
    const linDamp = 0.12;
    const angDamp = 1.1;
    const melts = !!liquid;

    /* the walls sit a little inside the panel so no pill is cut by its rounded corners */
    const PAD = 5;
    let W = 0;
    let H = 0;
    let U = 40;
    let G = 0;
    let raf = 0;
    let last = 0;
    /* the sim clock only advances while the loop runs, so paused panels skip no phases */
    let T = 0;
    let inView = false;
    let started = false;
    let disposed = false;
    let grabbed: Body | null = null;
    let tx = 0;
    let ty = 0;
    let startX = 0;
    let startY = 0;
    let downAt = 0;
    let moved = false;
    let holdTimer = 0;
    const hist: number[] = [];
    const timers: number[] = [];

    const bodies: Body[] = items.map((li, i) => {
      const pill = li.firstElementChild as HTMLElement;
      return makeBody(li, pill.children[0] as HTMLElement, pill, pill.children[2] as HTMLElement, false, i);
    });
    const drops: Body[] = [];
    let all: Body[] = bodies.slice();
    const pending: Body[] = [];

    for (const b of bodies) b.el.style.opacity = '0';

    /* ---------- measuring ---------- */

    const measure = () => {
      stage.style.minBlockSize = '';
      W = stage.clientWidth;
      U = Math.round(clamp(W * 0.082, 28, 64) * (size === 'medium' ? 0.82 : 1));
      list.style.fontSize = `${U}px`;
      goo.style.fontSize = `${U}px`;
      const maxW = Math.max(96, W - 20);
      let area = 0;
      for (const b of bodies) {
        const pill = b.pill as HTMLElement;
        pill.style.fontSize = '';
        pill.style.whiteSpace = '';
        pill.style.maxInlineSize = '';
        pill.style.blockSize = '';
        let w = pill.offsetWidth;
        if (w > maxW) {
          const next = Math.max(26, Math.floor(((U * maxW) / w) * 50) / 50);
          pill.style.fontSize = `${next}px`;
          w = pill.offsetWidth;
          if (w > maxW) {
            pill.style.whiteSpace = 'normal';
            pill.style.maxInlineSize = `${maxW}px`;
            pill.style.blockSize = 'auto';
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
      const need = titleH * 0.8 + area / (W * 0.5) + 16;
      if (need > base) stage.style.minBlockSize = `${Math.ceil(need)}px`;
      H = stage.clientHeight;
      G = clamp(W * 3.6, 2000, 4200);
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
      const count = all.length;
      for (let i = 0; i < count; i += 1) {
        const a = all[i];
        if (a.state !== 1) continue;
        if (!a.asleep) {
          if (a.hl > 0.5) {
            wallsFor(a, a.x - a.ux * a.hl, a.y - a.uy * a.hl);
            wallsFor(a, a.x + a.ux * a.hl, a.y + a.uy * a.hl);
          } else {
            wallsFor(a, a.x, a.y);
          }
        }
        for (let j = i + 1; j < count; j += 1) {
          const b = all[j];
          if (b.state !== 1) continue;
          if (a.asleep && b.asleep) continue;
          /* droplets pass through each other; the goo layer merges them visually */
          if (a.drop && b.drop) continue;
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
      if (b.drop || Math.abs(b.sq) > 0.03) return;
      b.sqAxis = Math.abs(nx * b.ux + ny * b.uy) > 0.7 ? 1 : -1;
      b.sqv = amount * 26;
    };

    const arm = (b: Body | null, vn: number) => {
      if (!b || b.drop || !b.armed || T - b.armed > 1400 || vn > -420) return;
      if (!pending.includes(b)) pending.push(b);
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
        const rest = a.drop || (b && b.drop) ? 0.22 : restitution * (b ? 0.8 : 1);
        c.bias = vn < -140 ? -rest * vn : 0;
        if (vn < -520) {
          const amount = Math.min(0.2, -vn / 4200);
          thump(a, c.nx, c.ny, amount);
          if (b) thump(b, c.nx, c.ny, amount);
        }
        if (melts) {
          arm(a, vn);
          arm(b, vn);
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

    /* Push overlapping bodies apart directly, so resting piles gain no energy. */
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
      const count = all.length;
      for (let i = 0; i < count; i += 1) {
        const b = all[i];
        b.deep = false;
        if (b.state !== 1 || b.asleep) continue;
        b.vy += G * h;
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
        const ld = b.drop ? 1.2 : linDamp;
        b.vx /= 1 + h * ld;
        b.vy /= 1 + h * ld;
        b.w /= 1 + h * angDamp;
      }

      detect();
      for (let i = 0; i < count; i += 1) {
        const b = all[i];
        b.im = b.asleep ? 0 : b.invM;
        b.ii = b.asleep ? 0 : b.invI;
      }
      prestep();
      for (let it = 0; it < 8; it += 1) solve();

      for (let i = 0; i < count; i += 1) {
        const b = all[i];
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

      for (let i = 0; i < count; i += 1) {
        const b = all[i];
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
        } else if (!b.drop) {
          if (b.x < -b.r || b.x > W + b.r) b.x = clamp(b.x, b.r, W - b.r);
          if (b.y < -b.r || b.y > H + b.r) b.y = clamp(b.y, b.r, H - b.r);
        }
        if (!b.grab && b.open < 0 && !b.melt && !b.swell) {
          if (b.vx * b.vx + b.vy * b.vy < 144 && Math.abs(b.w) < 0.2) {
            b.still += h;
            if (b.still > (b.deep ? 1.3 : 0.45)) {
              b.asleep = true;
              b.vx = 0;
              b.vy = 0;
              b.w = 0;
              /* a pill is symmetric: one that lands upside down turns its label over */
              if (!b.drop && b.ux < -0.15) {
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

    /* ---------- droplets, bursting and melting ---------- */

    const removeDrop = (k: number) => {
      const d = drops[k];
      d.el.remove();
      drops.splice(k, 1);
      all = bodies.concat(drops);
      if (!drops.length) goo.style.filter = '';
    };

    const addDrop = (x: number, y: number, r: number, vx: number, vy: number) => {
      if (drops.length > 160) removeDrop(0);
      const el = document.createElement('div');
      el.className = styles.drop;
      el.style.inlineSize = `${r * 2}px`;
      el.style.blockSize = `${r * 2}px`;
      const liq = document.createElement('i');
      liq.className = styles.liquid;
      const gl = document.createElement('i');
      gl.className = styles.dropGloss;
      el.appendChild(liq);
      el.appendChild(gl);
      goo.appendChild(el);
      goo.style.filter = `url(#${gooId})`;
      const d = makeBody(el, liq, null, null, true, 0);
      d.x = x;
      d.y = y;
      d.vx = vx;
      d.vy = vy;
      d.w = rnd(-12, 12);
      d.hw = r;
      d.hh = r;
      d.r = r;
      d.hl = 0;
      d.m = Math.max(0.3, (r * r * 3.14) / 1500);
      d.invM = 1 / d.m;
      d.invI = 2 / (d.m * r * r);
      d.state = 1;
      d.born = T;
      drops.push(d);
      all = bodies.concat(drops);
    };

    const hideTag = (b: Body) => {
      b.el.style.opacity = '0';
      b.el.style.filter = 'blur(6px)';
      b.el.style.transform += ' scale(1.22)';
      timers.push(
        window.setTimeout(() => {
          if (b.state !== 1) b.el.style.visibility = 'hidden';
        }, 280),
      );
    };

    const explode = (b: Body, power: number, bias: number) => {
      if (b.state !== 1 || b.drop) return;
      if (grabbed === b) {
        grabbed = null;
        b.grab = false;
        window.clearTimeout(holdTimer);
      }
      b.state = 2;
      b.swell = 0;
      b.melt = 0;
      b.armed = 0;
      b.asleep = false;
      if (b.label) b.label.style.opacity = '';
      b.el.style.zIndex = '';
      if (b.pill) b.pill.classList.remove(styles.pillHeld);
      hideTag(b);
      const count = Math.round(rnd(15, 21) * Math.max(0.7, power));
      for (let k = 0; k < count; k += 1) {
        const ang = rnd(0, Math.PI * 2);
        const r = k < 2 ? rnd(U * 0.24, U * 0.34) : rnd(U * 0.08, U * 0.21);
        const s = (k < 2 ? rnd(2, 5) : rnd(3.5, 11)) * power * 60;
        addDrop(
          b.x + rnd(-b.hw * 0.9, b.hw * 0.9),
          b.y + rnd(-b.hh * 0.8, b.hh * 0.8),
          r,
          Math.cos(ang) * s * 1.15 + b.vx * 0.4,
          Math.sin(ang) * s - 192 * power + bias * 60 + b.vy * 0.2,
        );
      }
      /* the blast shoves the neighbours */
      const R = U * 2.6;
      for (const o of bodies) {
        if (o === b || o.state !== 1) continue;
        const dx = o.x - b.x;
        const dy = o.y - b.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist >= R || dist < 1) continue;
        const f = (1 - dist / R) * 520 * power;
        o.asleep = false;
        o.still = 0;
        o.vx += (dx / dist) * f;
        o.vy += (dy / dist) * f - f * 0.5;
      }
      b.spawnAt = T + 1500;
      b.state = 0;
      kick();
    };

    /* ---------- drawing ---------- */

    const bands = (b: Body) => {
      b.liq.style.transform = `rotate(${(-b.a).toFixed(4)}rad)`;
      b.liq.style.backgroundPosition = `0 ${((b.y * 0.5) % (U * 1.5)).toFixed(1)}px`;
    };

    const draw = (dt: number) => {
      for (let i = 0; i < n; i += 1) {
        const b = bodies[i];
        if (b.state !== 1) continue;
        b.sqv += (-620 * b.sq - 15 * b.sqv) * dt;
        b.sq = clamp(b.sq + b.sqv * dt, -0.16, 0.22);
        b.lift += ((b.grab ? 1 : 0) - b.lift) * Math.min(1, dt * 14);
        let extra = '';
        if (b.swell) {
          const k = (T - b.swell) / 160;
          if (k >= 1) {
            explode(b, 1, 0);
            continue;
          }
          extra = ` scale(${(1 + k * 0.32).toFixed(4)})`;
        }
        if (b.melt) {
          const m = Math.min(1, (T - b.melt) / 1300);
          if (m >= 1) {
            explode(b, 0.65, 2.5);
            continue;
          }
          extra = ` translate(0, ${(m * b.hh * 0.44).toFixed(2)}px) scale(${(1 + m * 0.1).toFixed(4)}, ${(1 + m * 0.5).toFixed(4)})`;
          if (b.label) b.label.style.opacity = (1 - m * 0.9).toFixed(3);
          if (T - b.lastDrip > 110) {
            b.lastDrip = T;
            const bx = rnd(-b.hw * 0.84, b.hw * 0.84);
            addDrop(
              b.x + b.ux * bx - b.uy * b.hh,
              b.y + b.uy * bx + b.ux * b.hh,
              rnd(U * 0.07, U * 0.14),
              b.vx * 0.5,
              72 + Math.max(0, b.vy),
            );
          }
        }
        const s = b.sq;
        const up = 1 + b.lift * 0.035;
        const sx = (b.sqAxis > 0 ? 1 - s : 1 + s * 0.3) * up;
        const sy = (b.sqAxis > 0 ? 1 + s * 0.5 : 1 - s) * up;
        b.el.style.transform = `translate3d(${(b.x - b.hw).toFixed(2)}px, ${(b.y - b.hh).toFixed(2)}px, 0) rotate(${b.a.toFixed(4)}rad) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})${extra}`;
        if (!b.asleep || b.melt) bands(b);
      }
      for (let k = drops.length - 1; k >= 0; k -= 1) {
        const d = drops[k];
        const age = T - d.born;
        const m = age > 750 ? Math.min(1, (age - 750) / 1700) : 0;
        if (m >= 1 || d.y > H + 100) {
          removeDrop(k);
          continue;
        }
        if (m > 0 && d.state === 1) d.state = 3;
        const fade = m > 0.68 ? 1 - (m - 0.68) / 0.32 : 1;
        const sx = (1 + m * 2.6) * fade;
        const sy = Math.max(0.05, 1 - m * 0.86) * fade;
        d.el.style.transform = `translate3d(${(d.x - d.r).toFixed(2)}px, ${(d.y - d.r + m * d.r * 0.8).toFixed(2)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
        if (d.state === 1) bands(d);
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
      const u = (i * 0.618034 + 0.21 + tryNo * 0.381966 + Math.random() * 0.2) % 1;
      b.a = rnd(-0.35, 0.35);
      b.ux = Math.cos(b.a);
      b.uy = Math.sin(b.a);
      const ex = Math.abs(b.ux) * b.hl + b.r + 2;
      const ey = Math.abs(b.uy) * b.hl + b.r;
      b.x = W <= ex * 2 ? W / 2 : ex + u * (W - ex * 2);
      b.y = -ey - 8;
      b.vx = rnd(-78, 78);
      b.vy = 260;
      b.w = rnd(-3.4, 3.4);
      b.open = TOP;
    };

    /* A tag only enters where there is room for it; otherwise it waits a beat. */
    const spawn = (b: Body, i: number): boolean => {
      for (let tryNo = 0; tryNo < 5; tryNo += 1) {
        place(b, i, tryNo);
        if (!blocked(b)) {
          b.state = 1;
          b.asleep = false;
          b.still = 0;
          b.sq = 0;
          b.sqv = 0;
          b.el.style.visibility = '';
          b.el.style.filter = '';
          b.el.style.opacity = '1';
          return true;
        }
      }
      return false;
    };

    const shouldRun = () => {
      if (!inView) return false;
      if (grabbed || drops.length || pending.length) return true;
      for (let i = 0; i < n; i += 1) {
        const b = bodies[i];
        if (b.state === 0 && started) return true;
        if (b.state !== 1) continue;
        if (!b.asleep || b.swell || b.melt) return true;
        if (Math.abs(b.sq) > 0.002 || Math.abs(b.sqv) > 0.02 || b.lift > 0.004) return true;
      }
      return false;
    };

    const frame = (t: number) => {
      if (disposed) {
        raf = 0;
        return;
      }
      /* raf stays set during the frame, so a kick() from inside it cannot start a second loop */
      const dt = clamp((t - last) / 1000, 1 / 240, 1 / 30);
      last = t;
      T += dt * 1000;
      while (pending.length) {
        const b = pending.pop() as Body;
        if (b.state === 1) {
          b.armed = 0;
          explode(b, 1.1, 0);
        }
      }
      for (let i = 0; i < n; i += 1) {
        const b = bodies[i];
        if (b.state === 0 && started && T >= b.spawnAt && !spawn(b, i)) b.spawnAt = T + 45;
      }
      const h = dt / 4;
      for (let s = 0; s < 4; s += 1) step(h);
      draw(dt);
      raf = shouldRun() ? requestAnimationFrame(frame) : 0;
    };

    function kick() {
      if (raf || disposed || !inView) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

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
        if (grabbed) this.release();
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
        downAt = performance.now();
        moved = false;
        hist.length = 0;
        hist.push(downAt, px, py);
        b.el.style.zIndex = '2';
        if (b.pill) b.pill.classList.add(styles.pillHeld);
        window.clearTimeout(holdTimer);
        if (melts) {
          holdTimer = window.setTimeout(() => {
            if (grabbed === b && !moved && !b.melt && !b.swell) {
              b.melt = T;
              b.lastDrip = T;
              b.asleep = false;
              kick();
            }
          }, 430);
        }
        wakeAll();
      },
      move(cx, cy) {
        if (!grabbed) return;
        const [px, py] = local(cx, cy);
        tx = clamp(px, -40, W + 40);
        ty = clamp(py, -40, H + 40);
        if (!moved && Math.abs(px - startX) + Math.abs(py - startY) > 7) {
          moved = true;
          draggedRef.current = true;
          if (!grabbed.melt) window.clearTimeout(holdTimer);
        }
        hist.push(performance.now(), px, py);
        if (hist.length > 30) hist.splice(0, 3);
        kick();
      },
      release() {
        const b = grabbed;
        if (!b) return;
        grabbed = null;
        b.grab = false;
        window.clearTimeout(holdTimer);
        b.el.style.zIndex = '';
        if (b.pill) b.pill.classList.remove(styles.pillHeld);
        const now = performance.now();
        const tap = !moved && now - downAt < 280;
        if (tap) {
          if (melts && !b.melt && !b.swell) b.swell = T;
        } else if (moved && hist.length >= 6) {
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
          /* a hard throw arms the tag: its next hard hit shatters it */
          if (melts && !b.melt && b.vx * b.vx + b.vy * b.vy > 540 * 540) b.armed = T;
        }
        wakeAll();
      },
      nudge(i, dx, dy) {
        const b = bodies[i];
        if (!b || b.state !== 1) return;
        const push = clamp(W * 0.7, 380, 760);
        b.vx += dx * push;
        b.vy += dy * push * (dy < 0 ? 1.5 : 1);
        b.w += (dx !== 0 ? dx : -dy) * 1.8;
        thump(b, dx, dy, 0.07);
        wakeAll();
      },
      burst(i) {
        const b = bodies[i];
        if (!b || b.state !== 1 || !melts || b.swell || b.melt) return;
        b.swell = T;
        b.asleep = false;
        kick();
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
          const order = bodies.map((_, i) => i).sort(() => Math.random() - 0.5);
          order.forEach((i, k) => {
            bodies[i].spawnAt = T + 140 + k * (n > 30 ? 55 : n > 14 ? 70 : 90);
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
      window.clearTimeout(holdTimer);
      for (const id of timers) window.clearTimeout(id);
      ro.disconnect();
      io.disconnect();
      simRef.current = null;
      stage.style.minBlockSize = '';
      list.style.fontSize = '';
      goo.style.fontSize = '';
      goo.style.filter = '';
      goo.replaceChildren();
      for (const b of bodies) {
        b.el.style.transform = '';
        b.el.style.opacity = '';
        b.el.style.zIndex = '';
        b.el.style.filter = '';
        b.el.style.visibility = '';
        b.liq.style.transform = '';
        b.liq.style.backgroundPosition = '';
        if (b.label) b.label.style.opacity = '';
        if (b.pill) {
          b.pill.classList.remove(styles.pillHeld);
          b.pill.style.fontSize = '';
          b.pill.style.whiteSpace = '';
          b.pill.style.maxInlineSize = '';
          b.pill.style.blockSize = '';
        }
      }
    };
  }, [live, signature, size, liquid, bounciness, hasTitle]);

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
    if (!simRef.current) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (e.repeat) return;
      simRef.current.burst(i);
      if (e.key === ' ') e.preventDefault();
      return;
    }
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -1;
    else if (e.key === 'ArrowRight') dx = 1;
    else if (e.key === 'ArrowUp') dy = -1;
    else if (e.key === 'ArrowDown') dy = 1;
    else return;
    e.preventDefault();
    simRef.current.nudge(i, dx, dy);
  };

  const stopNativeDrag = (e: { preventDefault: () => void }) => e.preventDefault();

  const rootClass = [styles.root, className].filter(Boolean).join(' ');
  const listClass = [live ? styles.listLive : styles.list, size === 'medium' ? styles.listMedium : '']
    .filter(Boolean)
    .join(' ');

  return (
    <section className={rootClass} aria-labelledby={hasTitle ? titleId : undefined}>
      <div ref={stageRef} className={live ? styles.stageLive : styles.stage}>
        {hasTitle ? (
          <h2 ref={titleRef} id={titleId} className={styles.title}>
            {title}
          </h2>
        ) : null}
        <ul ref={listRef} className={listClass} aria-describedby={live ? helpId : undefined}>
          {shown.map((tag, i) => {
            const itemClass = [live ? styles.itemLive : styles.item, live ? '' : TILTS[i % TILTS.length]]
              .filter(Boolean)
              .join(' ');
            const shared = {
              className: styles.pill,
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
            const inner = (
              <>
                <span className={styles.liquid} aria-hidden="true" />
                <span className={styles.gloss} aria-hidden="true" />
                <span className={styles.label}>{tag.label}</span>
              </>
            );
            return (
              <li key={`${i}-${tag.label}`} className={itemClass}>
                {url ? (
                  <a href={url} {...shared}>
                    {inner}
                  </a>
                ) : (
                  <button type="button" {...shared}>
                    {inner}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <div ref={gooRef} className={styles.goo} aria-hidden="true" />
        <svg className={styles.filters} aria-hidden="true" focusable="false">
          <defs>
            <filter id={gooId} colorInterpolationFilters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b" />
              <feColorMatrix
                in="b"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"
                result="g"
              />
              <feComposite in="SourceGraphic" in2="g" operator="atop" />
            </filter>
          </defs>
        </svg>
        <p id={helpId} className={styles.help}>
          {KEY_HELP}
        </p>
      </div>
    </section>
  );
}
