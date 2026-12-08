import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import styles from './Component.module.css';

export type ShakeEffort = 'easy' | 'normal' | 'hard';

export interface ShakeLooseCodeProps {
  /** The discount code. Each character becomes one loose tile. */
  code?: string;
  /** Large offer headline. */
  offerTitle?: string;
  /** Supporting line under the headline. */
  offerDetail?: string;
  /** Label of the press-and-hold shake button. */
  shakeLabel?: string;
  /** Label of the button that asks for phone motion (shown only where a tap is required). */
  enableMotionLabel?: string;
  /** Label of the copy button. */
  copyLabel?: string;
  /** Label the copy button shows once the code is on the clipboard. */
  copiedLabel?: string;
  /** Words read out before the code when it is revealed. */
  revealedLabel?: string;
  /** How much shaking it takes to free the code. */
  effort?: ShakeEffort;
  className?: string;
}

type Phase = 'locked' | 'releasing' | 'revealed';
type MotionState = 'none' | 'prompt' | 'on' | 'denied';

const STEP = 1 / 120;
const TWO_PI = Math.PI * 2;
const EFFORT_SECONDS: Record<ShakeEffort, number> = { easy: 1.3, normal: 2.6, hard: 4.6 };
const SHAKE_HELP =
  'Press and hold to shake the tray. Each short press shakes it a little. You can also drag the tray, fling a tile, or shake your phone.';
const MOTION_DENIED_HELP = 'Motion access was declined. Use the shake button instead.';

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seeded(seed: number): () => number {
  let t = seed | 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** The order the tiles sit in the markup: scrambled, so the code cannot be read from it. */
function scramble(count: number, key: string): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  const rand = seeded(hashString(key) ^ 0x51ed270b);
  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = order[i];
    order[i] = order[j];
    order[j] = tmp;
  }
  if (count > 1 && order.every((v, i) => v === i)) order.push(order.shift() as number);
  return order;
}

interface Tile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  w: number;
  /** 0 loose in the tray, 1 flying to its slot, 2 home. */
  mode: 0 | 1 | 2;
  born: number;
  lift: number;
  q: number;
  qv: number;
  flyT: number;
  landed: boolean;
  drawn: boolean;
}

interface Sim {
  wake: () => void;
  holdStart: () => void;
  holdEnd: () => void;
  pointerDown: (clientX: number, clientY: number) => void;
  pointerMove: (clientX: number, clientY: number) => void;
  pointerUp: () => void;
  motion: (ax: number, ay: number, magnitude: number, gx: number | null, gy: number | null) => void;
  setEffort: (seconds: number) => void;
}

function LockIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <rect x="4.25" y="9" width="11.5" height="8" rx="2" />
      <path d="M6.75 9V6.5a3.25 3.25 0 0 1 6.5 0V9" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <rect x="7" y="7" width="9.5" height="9.5" rx="2" />
      <path d="M13 4.5V4a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 4v6.5A1.5 1.5 0 0 0 5 12h.5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path className={styles.checkPath} d="M4 10.5l4 4 8-9" />
    </svg>
  );
}

function PhoneIcon({ off }: { off: boolean }) {
  return (
    <svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <rect x="6.5" y="3" width="7" height="14" rx="1.75" />
      {off ? <path d="M3 3l14 14" /> : <path d="M3.5 7.5v5M16.5 7.5v5" />}
    </svg>
  );
}

export default function ShakeLooseCode({
  code = 'LOOSE20',
  offerTitle = '20% off, if you can shake it loose',
  offerDetail = 'Rattle the tray until the tiles drop into place. The code works on your first order, this week only.',
  shakeLabel = 'Hold to shake',
  enableMotionLabel = 'Use phone motion',
  copyLabel = 'Copy code',
  copiedLabel = 'Copied',
  revealedLabel = 'Your code is',
  effort = 'normal',
  className,
}: ShakeLooseCodeProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const shakeId = `${uid}-shake`;
  const helpId = `${uid}-help`;
  const deniedId = `${uid}-denied`;

  const cleanCode = code.trim();
  const chars = useMemo(() => Array.from(cleanCode).filter((c) => c.trim() !== ''), [cleanCode]);
  const count = chars.length;
  const order = useMemo(() => scramble(count, cleanCode), [count, cleanCode]);
  const colsWide = count > 16 ? Math.ceil(count / 2) : Math.max(count, 1);
  const colsNarrow = count > 16 ? Math.ceil(count / 3) : count > 8 ? Math.ceil(count / 2) : Math.max(count, 1);
  const many = count > 9;
  const longTitle = offerTitle.length > 30;

  const [phase, setPhase] = useState<Phase>('locked');
  const [holding, setHolding] = useState(false);
  const [copied, setCopied] = useState(false);
  const [motion, setMotion] = useState<MotionState>('none');

  const rootRef = useRef<HTMLElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const wellRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const slotsRef = useRef<HTMLDivElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const shakeRef = useRef<HTMLButtonElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const simRef = useRef<Sim | null>(null);
  const shakeFocused = useRef(false);
  const holdStamp = useRef(0);
  const copyTimer = useRef(0);
  const effortRef = useRef(EFFORT_SECONDS[effort] ?? EFFORT_SECONDS.normal);

  useEffect(() => {
    effortRef.current = EFFORT_SECONDS[effort] ?? EFFORT_SECONDS.normal;
    simRef.current?.setEffort(effortRef.current);
  }, [effort]);

  /* ------------------------------------------------------------------ */
  /* The tray: a small rigid-body sim, drawn by moving the tiles' boxes. */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    const root = rootRef.current;
    const tray = trayRef.current;
    const well = wellRef.current;
    const codeEl = codeRef.current;
    const slotsEl = slotsRef.current;
    const meter = meterRef.current;
    const fill = fillRef.current;
    const layer = layerRef.current;
    if (!root || !tray || !well || !codeEl || !slotsEl || !meter || !fill || !layer) return undefined;

    setPhase('locked');
    setCopied(false);
    setHolding(false);

    const n = count;
    const rand = seeded(hashString(cleanCode) ^ 0x2f6b1d35);
    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = reduceQuery.matches;

    const wraps: HTMLElement[] = [];
    for (let i = 0; i < n; i += 1) {
      const el = layer.querySelector<HTMLElement>(`[data-tile="${i}"]`);
      if (el) wraps[i] = el;
    }
    if (wraps.filter(Boolean).length !== n) return undefined;

    const tiles: Tile[] = [];
    const slots: { x: number; y: number }[] = [];
    let ready = false;
    let s = 56;
    let W = 0;
    let H = 0;
    let bl = 0;
    let bt = 0;
    let time = 0;
    let acc = 0;
    let last = 0;
    let raf = 0;
    let idle = 0;
    let inView = false;
    let simPhase: Phase = 'locked';
    let effortSeconds = effortRef.current;
    // tray offset spring
    let ox = 0;
    let oy = 0;
    let ovx = 0;
    let ovy = 0;
    // input
    let hold = false;
    let holdFrom = 0;
    let holdUntil = -1;
    let grab = -1;
    let trayGrab = false;
    let px = 0;
    let py = 0;
    let anchorX = 0;
    let anchorY = 0;
    let pointerSpeed = 0;
    let pointerStamp = 0;
    let devAx = 0;
    let devAy = 0;
    let devRate = 0;
    // gravity is zero until the phone reports a tilt: the tray is seen from above
    let gx = 0;
    let gy = 0;
    // meter
    let energy = 0;
    let shown = 0;
    let lastValue = -1;
    // release
    let releaseAt = 0;
    let released = 0;
    let stagger = 0.085;

    const spawn = () => {
      const taken: { x: number; y: number }[] = [];
      for (let i = 0; i < n; i += 1) {
        const place = order.indexOf(i);
        // scatter: keep trying for a spot clear of the tiles already down
        let x = W / 2;
        let y = H / 2;
        let bestGap = -1;
        for (let attempt = 0; attempt < 40; attempt += 1) {
          const cx = s * 0.8 + rand() * Math.max(1, W - s * 1.6);
          const cy = s * 0.8 + rand() * Math.max(1, H - s * 1.6);
          let gap = 1e9;
          for (let k = 0; k < taken.length; k += 1) {
            gap = Math.min(gap, Math.hypot(cx - taken[k].x, cy - taken[k].y));
          }
          if (gap > bestGap) {
            bestGap = gap;
            x = cx;
            y = cy;
          }
          if (gap > s * 1.5) break;
        }
        taken.push({ x, y });
        tiles[i] = {
          x,
          y,
          vx: (rand() - 0.5) * s * 5,
          vy: (rand() - 0.5) * s * 5,
          a: (rand() - 0.5) * 2.8,
          w: (rand() - 0.5) * 9,
          mode: 0,
          born: 0.12 + place * 0.045,
          lift: 0,
          q: 0,
          qv: 0,
          flyT: 0,
          landed: false,
          drawn: false,
        };
      }
    };

    const stepTiles = (h: number, pax: number, pay: number) => {
      const r = s * 0.6;
      const G = 34 * s;
      const rest = s * 0.9;
      const spin = 3 / (s * s);
      const maxSpeed = 70 * s;
      // how hard the tray is being shaken right now, 0 to about 1
      const jolt = clamp(Math.hypot(pax, pay) / (G * 7), 0, 1.4);

      for (let i = 0; i < n; i += 1) {
        const t = tiles[i];
        if (t.mode === 0) {
          if (time < t.born) continue;
          if (i === grab) {
            const tx = px - bl - ox;
            const ty = py - bt - oy;
            t.vx += ((tx - t.x) * 900 - t.vx * 42) * h;
            t.vy += ((ty - t.y) * 900 - t.vy * 42) * h;
            t.w *= 1 - 4 * h;
            t.lift += (1 - t.lift) * Math.min(1, h * 16);
          } else {
            t.vx += (gx * G + pax) * h;
            t.vy += (gy * G + pay) * h;
            // a shaken tray catches its tiles unevenly: now and then one is knocked off on its own line
            if (jolt > 0.05 && rand() < jolt * h * 7) {
              const dir = rand() * TWO_PI;
              const kick = s * (3 + rand() * 5);
              t.vx += Math.cos(dir) * kick;
              t.vy += Math.sin(dir) * kick;
              t.w += (rand() - 0.5) * 14;
            }
            t.lift += (0 - t.lift) * Math.min(1, h * 12);
          }
          // sliding on the tray floor
          t.vx *= 1 - 2.1 * h;
          t.vy *= 1 - 2.1 * h;
          t.w *= 1 - 1.7 * h;
          if (Math.abs(t.vx) + Math.abs(t.vy) < s * 0.12 && jolt < 0.02 && i !== grab && gx === 0 && gy === 0) {
            t.vx *= 1 - 10 * h;
            t.vy *= 1 - 10 * h;
            t.w *= 1 - 8 * h;
          }
          const sp = Math.hypot(t.vx, t.vy);
          if (sp > maxSpeed) {
            t.vx *= maxSpeed / sp;
            t.vy *= maxSpeed / sp;
          }
          t.w = clamp(t.w, -40, 40);
          t.x += t.vx * h;
          t.y += t.vy * h;
          t.a += t.w * h;
        } else if (t.mode === 1) {
          // spring path to the slot, with overshoot
          const target = slots[i];
          if (!target) continue;
          t.flyT += h;
          const dx = target.x - t.x;
          const dy = target.y - t.y;
          t.vx += (dx * 150 - t.vx * 14.2) * h;
          t.vy += (dy * 150 - t.vy * 14.2) * h;
          t.x += t.vx * h;
          t.y += t.vy * h;
          const flat = Math.round(t.a / TWO_PI) * TWO_PI;
          t.w += ((flat - t.a) * 130 - t.w * 9.6) * h;
          t.a += t.w * h;
          const dist = Math.hypot(dx, dy);
          const liftTo = dist > s * 0.55 ? 1 : 0;
          t.lift += (liftTo - t.lift) * Math.min(1, h * (liftTo ? 14 : 20));
          if (!t.landed && dist < s * 0.3 && t.flyT > 0.12) {
            t.landed = true;
            t.qv = -5.2;
            t.w += (i % 2 ? 1 : -1) * 1.6;
          }
          t.qv += (-t.q * 720 - t.qv * 17) * h;
          t.q += t.qv * h;
          if (
            t.landed &&
            dist < 0.4 &&
            Math.hypot(t.vx, t.vy) < 5 &&
            Math.abs(t.q) < 0.004 &&
            Math.abs(t.qv) < 0.05 &&
            Math.abs(flat - t.a) < 0.004 &&
            t.lift < 0.01
          ) {
            t.mode = 2;
            t.x = target.x;
            t.y = target.y;
            t.a = 0;
            t.w = 0;
            t.q = 0;
            t.lift = 0;
            t.drawn = false;
          }
        }
      }

      // tile against tile: circles, with a little friction so glancing hits spin them
      const min = 2 * r;
      for (let pass = 0; pass < 2; pass += 1) {
        for (let i = 0; i < n; i += 1) {
          const a = tiles[i];
          if (a.mode !== 0 || time < a.born) continue;
          for (let j = i + 1; j < n; j += 1) {
            const b = tiles[j];
            if (b.mode !== 0 || time < b.born) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d2 = dx * dx + dy * dy;
            if (d2 >= min * min) continue;
            const d = Math.sqrt(d2) || 0.001;
            const nx = dx / d;
            const ny = dy / d;
            const overlap = (min - d) * 0.8;
            const wa = i === grab ? 0.06 : j === grab ? 0.94 : 0.5;
            a.x -= nx * overlap * wa;
            a.y -= ny * overlap * wa;
            b.x += nx * overlap * (1 - wa);
            b.y += ny * overlap * (1 - wa);
            if (pass > 0) continue;
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const vn = rvx * nx + rvy * ny;
            if (vn >= 0) continue;
            const e = -vn > rest ? 0.34 : 0;
            const jn = -(1 + e) * vn * 0.5;
            a.vx -= jn * nx;
            a.vy -= jn * ny;
            b.vx += jn * nx;
            b.vy += jn * ny;
            const tx = -ny;
            const ty = nx;
            const vt = -(rvx * tx + rvy * ty) + (a.w + b.w) * r;
            const jt = clamp(-vt / 5.6, -0.45 * jn, 0.45 * jn);
            a.vx += jt * tx;
            a.vy += jt * ty;
            b.vx -= jt * tx;
            b.vy -= jt * ty;
            a.w += (jt * 1.2) / r;
            b.w += (jt * 1.2) / r;
          }
        }
      }

      // tile against the tray walls: the box's real extent at its current angle
      for (let i = 0; i < n; i += 1) {
        const t = tiles[i];
        if (t.mode !== 0 || time < t.born) continue;
        const he = 0.5 * s * (Math.abs(Math.cos(t.a)) + Math.abs(Math.sin(t.a)));
        let touching = false;
        if (t.y + he > H) {
          t.y = H - he;
          touching = true;
          if (t.vy > 0) {
            const jn = t.vy;
            t.vy = t.vy > rest ? -t.vy * 0.36 : 0;
            const vt = t.vx - t.w * he;
            const jt = clamp(-vt * 0.4, -0.55 * jn, 0.55 * jn);
            t.vx += jt;
            t.w -= jt * he * spin;
          }
        } else if (t.y - he < 0) {
          t.y = he;
          touching = true;
          if (t.vy < 0) {
            const jn = -t.vy;
            t.vy = -t.vy > rest ? -t.vy * 0.36 : 0;
            const vt = t.vx + t.w * he;
            const jt = clamp(-vt * 0.4, -0.55 * jn, 0.55 * jn);
            t.vx += jt;
            t.w += jt * he * spin;
          }
        }
        if (t.x - he < 0) {
          t.x = he;
          touching = true;
          if (t.vx < 0) {
            const jn = -t.vx;
            t.vx = -t.vx > rest ? -t.vx * 0.36 : 0;
            const vt = t.vy - t.w * he;
            const jt = clamp(-vt * 0.4, -0.55 * jn, 0.55 * jn);
            t.vy += jt;
            t.w -= jt * he * spin;
          }
        } else if (t.x + he > W) {
          t.x = W - he;
          touching = true;
          if (t.vx > 0) {
            const jn = t.vx;
            t.vx = t.vx > rest ? -t.vx * 0.36 : 0;
            const vt = t.vy + t.w * he;
            const jt = clamp(-vt * 0.4, -0.55 * jn, 0.55 * jn);
            t.vy += jt;
            t.w += jt * he * spin;
          }
        }
        if (touching && i !== grab) {
          // a tile leaning on a wall wants to lie flat against it
          t.w -= 30 * Math.sin(4 * t.a) * h;
          t.w *= 1 - 5 * h;
        }
        if (!Number.isFinite(t.x + t.y + t.a + t.vx + t.vy + t.w)) {
          t.x = W / 2;
          t.y = H / 2;
          t.vx = 0;
          t.vy = 0;
          t.a = 0;
          t.w = 0;
        }
      }
    };

    const sendHome = () => {
      for (let i = 0; i < n; i += 1) {
        const t = tiles[i];
        const target = slots[i];
        if (!target) continue;
        t.mode = 2;
        t.x = target.x;
        t.y = target.y;
        t.a = 0;
        t.w = 0;
        t.q = 0;
        t.lift = 0;
        t.drawn = false;
      }
      released = n;
    };

    const unlock = () => {
      if (simPhase !== 'locked') return;
      // remember where the keyboard was before the shake button retires
      shakeFocused.current = document.activeElement === shakeRef.current;
      energy = 1;
      hold = false;
      holdUntil = -1;
      grab = -1;
      trayGrab = false;
      setHolding(false);
      if (reduced) {
        sendHome();
        simPhase = 'revealed';
        setPhase('revealed');
        return;
      }
      simPhase = 'releasing';
      setPhase('releasing');
      releaseAt = time + 0.2;
      released = 0;
      stagger = Math.min(0.085, 1.1 / Math.max(1, n));
      // one last jolt: everything hops before it lines up
      for (let i = 0; i < n; i += 1) {
        const t = tiles[i];
        if (t.mode !== 0) continue;
        t.born = Math.min(t.born, time);
        const dir = rand() * TWO_PI;
        t.vx += Math.cos(dir) * s * 6;
        t.vy += Math.sin(dir) * s * 6;
        t.w += (rand() - 0.5) * 12;
      }
    };

    const step = (h: number) => {
      time += h;
      let active = false;

      // where the tray wants to be: under the pointer, rattled by the button, or home
      const holdActive = simPhase === 'locked' && (hold || time < holdUntil);
      let tgx = 0;
      let tgy = 0;
      if (!reduced) {
        if (holdActive) {
          const amp = Math.min(30, s * 0.5);
          tgx = amp * Math.sin(time * TWO_PI * 5.1);
          tgy = amp * 0.72 * Math.sin(time * TWO_PI * 3.7 + 1.3);
        } else if (trayGrab) {
          const limit = 38;
          tgx = limit * Math.tanh((px - anchorX) / (limit * 1.4));
          tgy = limit * Math.tanh((py - anchorY) / (limit * 1.4));
        }
      }
      const pvx = ovx;
      const pvy = ovy;
      ovx += ((tgx - ox) * 700 - ovx * 22) * h;
      ovy += ((tgy - oy) * 700 - ovy * 22) * h;
      ox += ovx * h;
      oy += ovy * h;
      // the tiles feel the tray's acceleration the other way round
      const pax = (-(ovx - pvx) / h) * 0.6 + devAx;
      const pay = (-(ovy - pvy) / h) * 0.6 + devAy;
      devAx *= 1 - Math.min(1, h * 9);
      devAy *= 1 - Math.min(1, h * 9);

      pointerSpeed *= 1 - Math.min(1, h * 7);
      devRate *= 1 - Math.min(1, h * 6);

      if (simPhase === 'locked' && n > 0) {
        let rate = 0;
        if (holdActive) rate += 1;
        else if (trayGrab) rate += clamp((pointerSpeed - 160) / 900, 0, 1.3);
        if (grab >= 0) rate += clamp((pointerSpeed - 220) / 1100, 0, 1.1);
        rate += devRate;
        if (rate > 0.001) {
          energy += (rate / effortSeconds) * h;
          active = true;
        } else if (energy > 0) {
          energy = Math.max(0, energy - h * 0.07);
          active = true;
        }
        if (energy >= 1) unlock();
      }

      if (simPhase === 'releasing') {
        active = true;
        while (released < n && time >= releaseAt + released * stagger) {
          const t = tiles[released];
          if (t.mode === 0) {
            t.mode = 1;
            t.x += bl + ox;
            t.y += bt + oy;
            t.vx += ovx;
            t.vy += ovy;
            t.flyT = 0;
            t.landed = false;
            t.born = Math.min(t.born, time);
          }
          released += 1;
        }
        let home = 0;
        for (let i = 0; i < n; i += 1) if (tiles[i].mode === 2) home += 1;
        if (home === n) {
          simPhase = 'revealed';
          setPhase('revealed');
        }
      }

      if (!reduced) {
        stepTiles(h, pax, pay);
        for (let i = 0; i < n; i += 1) {
          const t = tiles[i];
          if (t.mode === 1 || time < t.born + 0.3) active = true;
          else if (t.mode === 0 && Math.abs(t.vx) + Math.abs(t.vy) > 6) active = true;
        }
      }
      if (hold || trayGrab || grab >= 0 || time < holdUntil) active = true;
      if (Math.abs(ox) + Math.abs(oy) > 0.3 || Math.abs(ovx) + Math.abs(ovy) > 4) active = true;
      if (Math.abs(shown - energy) > 0.003) active = true;
      idle = active ? 0 : idle + h;
    };

    const draw = () => {
      if (!ready) return;
      for (let i = 0; i < n; i += 1) {
        const t = tiles[i];
        const wrap = wraps[i];
        if (t.mode === 2 && t.drawn) continue;
        if (time < t.born && !reduced) {
          wrap.style.opacity = '0';
          continue;
        }
        const k = reduced ? 1 : clamp((time - t.born) / 0.24, 0, 1);
        const pop = 1 - (1 - k) * (1 - k) * (1 - k);
        const x = t.mode === 0 ? bl + t.x + ox : t.x;
        const y = t.mode === 0 ? bt + t.y + oy : t.y;
        const sc = (0.4 + 0.6 * pop) * (1 + 0.1 * t.lift);
        const sx = sc * (1 - t.q * 0.55);
        const sy = sc * (1 + t.q);
        const turn = `rotate(${t.a.toFixed(4)}rad)`;
        const shape = `scale(${sx.toFixed(4)},${sy.toFixed(4)}) ${turn}`;
        wrap.style.opacity = pop.toFixed(3);
        wrap.style.zIndex = t.lift > 0.2 ? '2' : '1';
        wrap.style.transform = `translate3d(${(x - s / 2).toFixed(2)}px,${(y - s / 2).toFixed(2)}px,0)`;
        const kids = wrap.children;
        const shadow = kids[0] as HTMLElement;
        const edge = kids[1] as HTMLElement;
        const face = kids[2] as HTMLElement;
        const drop = s * (0.085 + 0.2 * t.lift);
        shadow.style.transform = `translate3d(0,${drop.toFixed(2)}px,0) scale(${(sx * (0.97 + 0.07 * t.lift)).toFixed(4)},${(sy * (0.97 + 0.07 * t.lift)).toFixed(4)}) ${turn}`;
        shadow.style.opacity = (0.9 - 0.45 * t.lift).toFixed(3);
        edge.style.transform = `translate3d(0,${(s * 0.06).toFixed(2)}px,0) ${shape}`;
        face.style.transform = shape;
        if (t.mode === 2) t.drawn = true;
      }
      well.style.transform = `translate3d(${ox.toFixed(2)}px,${oy.toFixed(2)}px,0) rotate(${(ox * 0.035).toFixed(3)}deg)`;
      shown += (energy - shown) * (reduced ? 1 : 0.22);
      if (Math.abs(shown - energy) < 0.002) shown = energy;
      fill.style.inlineSize = `${(clamp(shown, 0, 1) * 100).toFixed(2)}%`;
      const value = Math.round(clamp(shown, 0, 1) * 20) * 5;
      if (value !== lastValue) {
        lastValue = value;
        meter.setAttribute('aria-valuenow', String(value));
      }
    };

    const frame = (now: number) => {
      raf = 0;
      if (!inView || !ready) return;
      let dt = (now - last) / 1000;
      last = now;
      if (!(dt > 0)) dt = 0;
      if (dt > 0.05) dt = 0.05;
      acc += dt;
      let guard = 0;
      while (acc >= STEP && guard < 7) {
        step(STEP);
        acc -= STEP;
        guard += 1;
      }
      if (guard === 7) acc = 0;
      draw();
      if (idle < 0.6) raf = window.requestAnimationFrame(frame);
    };

    const wake = () => {
      idle = 0;
      if (!raf && inView && ready) {
        last = performance.now();
        raf = window.requestAnimationFrame(frame);
      }
    };

    const measure = () => {
      const rr = root.getBoundingClientRect();
      const tr = tray.getBoundingClientRect();
      if (rr.width < 40 || tr.width < 40 || tr.height < 40) return;
      const slotEls = slotsEl.children;
      const first = slotEls.length ? slotEls[0].getBoundingClientRect().width : 56;
      const size = clamp(first, 18, 140);
      const wall = Math.max(5, size * 0.12);
      const left = tr.left > rr.left + 1 ? tr.left + wall : rr.left + 3;
      const right = tr.right < rr.right - 1 ? tr.right - wall : rr.right - 3;
      const top = tr.top > rr.top + 1 ? tr.top + wall : rr.top + 3;
      const bottom = tr.bottom < rr.bottom - 1 ? tr.bottom - wall : rr.bottom - 3;
      const nextW = Math.max(size * 1.6, right - left);
      const nextH = Math.max(size * 1.6, bottom - top);
      const prevW = W;
      const prevH = H;
      const prevS = s;
      s = size;
      W = nextW;
      H = nextH;
      bl = left - rr.left;
      bt = top - rr.top;
      slots.length = 0;
      for (let i = 0; i < slotEls.length; i += 1) {
        const b = slotEls[i].getBoundingClientRect();
        slots.push({ x: b.left + b.width / 2 - rr.left, y: b.top + b.height / 2 - rr.top });
      }
      layer.style.setProperty('--s', `${s.toFixed(2)}px`);
      if (!ready) {
        if (n === 0) return;
        spawn();
        ready = true;
        if (reduced) {
          for (let i = 0; i < n; i += 1) tiles[i].born = 0;
          for (let i = 0; i < 480; i += 1) {
            time += STEP;
            stepTiles(STEP, 0, 0);
          }
        }
      } else if (prevW > 0 && prevH > 0) {
        for (let i = 0; i < n; i += 1) {
          const t = tiles[i];
          if (t.mode === 0) {
            t.x = clamp((t.x * W) / prevW, s * 0.5, W - s * 0.5);
            t.y = clamp((t.y * H) / prevH, s * 0.5, H - s * 0.5);
          } else if (t.mode === 2 && slots[i]) {
            t.x = slots[i].x;
            t.y = slots[i].y;
            t.drawn = false;
          }
        }
        if (Math.abs(prevS - s) > 0.5 || Math.abs(prevW - W) > 1 || Math.abs(prevH - H) > 1) idle = 0;
      }
      draw();
      wake();
    };

    const resize = new ResizeObserver(measure);
    resize.observe(root);
    resize.observe(tray);
    resize.observe(codeEl);
    measure();

    const viewObserver = new IntersectionObserver(
      (entries) => {
        inView = entries[entries.length - 1].isIntersecting;
        if (inView) {
          measure();
          wake();
        } else if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
      },
      { threshold: 0.05 },
    );
    viewObserver.observe(root);

    const onReduce = () => {
      reduced = reduceQuery.matches;
      if (reduced) {
        ox = 0;
        oy = 0;
        ovx = 0;
        ovy = 0;
        if (simPhase === 'releasing') {
          sendHome();
          simPhase = 'revealed';
          setPhase('revealed');
        }
        for (let i = 0; i < n; i += 1) if (tiles[i]) tiles[i].born = 0;
      }
      draw();
      wake();
    };
    reduceQuery.addEventListener('change', onReduce);

    const toLocal = (clientX: number, clientY: number) => {
      const rr = root.getBoundingClientRect();
      px = clientX - rr.left;
      py = clientY - rr.top;
    };

    simRef.current = {
      wake,
      setEffort: (seconds) => {
        effortSeconds = seconds;
      },
      holdStart: () => {
        if (simPhase !== 'locked' || n === 0) return;
        hold = true;
        holdFrom = time;
        wake();
      },
      holdEnd: () => {
        if (!hold) return;
        hold = false;
        holdUntil = Math.max(time, holdFrom + 0.7);
        wake();
      },
      pointerDown: (clientX, clientY) => {
        if (!ready || simPhase !== 'locked') return;
        toLocal(clientX, clientY);
        pointerStamp = performance.now();
        pointerSpeed = 0;
        let best = -1;
        let bestD = s * 0.68;
        for (let i = 0; i < n; i += 1) {
          const t = tiles[i];
          if (t.mode !== 0 || time < t.born) continue;
          const d = Math.hypot(px - bl - ox - t.x, py - bt - oy - t.y);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        if (best >= 0 && !reduced) {
          grab = best;
        } else {
          trayGrab = true;
          anchorX = px;
          anchorY = py;
        }
        wake();
      },
      pointerMove: (clientX, clientY) => {
        if (grab < 0 && !trayGrab) return;
        const beforeX = px;
        const beforeY = py;
        toLocal(clientX, clientY);
        const now = performance.now();
        const dt = Math.max(4, now - pointerStamp) / 1000;
        pointerStamp = now;
        const speed = Math.hypot(px - beforeX, py - beforeY) / dt;
        pointerSpeed += (Math.min(speed, 4000) - pointerSpeed) * 0.35;
        wake();
      },
      pointerUp: () => {
        grab = -1;
        trayGrab = false;
        wake();
      },
      motion: (ax, ay, magnitude, tiltX, tiltY) => {
        if (!inView || !ready || reduced) {
          if (inView && ready && simPhase === 'locked') {
            devRate = Math.max(devRate, clamp((magnitude - 3) / 10, 0, 1.5));
            if (devRate > 0.05) wake();
          }
          return;
        }
        const unit = (34 * s) / 9.81;
        devAx = clamp(-ax * unit * 0.7, -60 * s, 60 * s);
        devAy = clamp(ay * unit * 0.7, -60 * s, 60 * s);
        if (tiltX !== null && tiltY !== null) {
          const nxg = clamp(-tiltX / 9.81, -1.2, 1.2);
          const nyg = clamp(tiltY / 9.81, -1.2, 1.2);
          gx += (nxg - gx) * 0.12;
          gy += (nyg - gy) * 0.12;
        }
        const rate = clamp((magnitude - 3) / 10, 0, 1.5);
        if (simPhase === 'locked') devRate = Math.max(devRate, rate);
        if (rate > 0.02 || Math.abs(devAx) + Math.abs(devAy) > s) wake();
      },
    };

    return () => {
      simRef.current = null;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
      resize.disconnect();
      viewObserver.disconnect();
      reduceQuery.removeEventListener('change', onReduce);
      well.style.transform = '';
      fill.style.inlineSize = '0%';
      for (let i = 0; i < wraps.length; i += 1) if (wraps[i]) wraps[i].style.opacity = '0';
    };
  }, [cleanCode, count, order]);

  /* ---------------------------------------------- */
  /* Phone motion: only ever asked for from a click. */
  /* ---------------------------------------------- */
  const motionCleanup = useRef<(() => void) | null>(null);

  const listenToMotion = useCallback(() => {
    if (motionCleanup.current) return;
    const flip = /iP(hone|ad|od)/.test(window.navigator.userAgent) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
      ? -1
      : 1;
    let lowX = 0;
    let lowY = 0;
    let lowZ = 0;
    let primed = false;
    const onMotion = (event: DeviceMotionEvent) => {
      const sim = simRef.current;
      if (!sim) return;
      const withG = event.accelerationIncludingGravity;
      const pure = event.acceleration;
      let lx = 0;
      let ly = 0;
      let lz = 0;
      let tx: number | null = null;
      let ty: number | null = null;
      if (withG && withG.x !== null && withG.y !== null) {
        const wx = (withG.x ?? 0) * flip;
        const wy = (withG.y ?? 0) * flip;
        const wz = (withG.z ?? 0) * flip;
        if (!primed) {
          lowX = wx;
          lowY = wy;
          lowZ = wz;
          primed = true;
        }
        lowX += (wx - lowX) * 0.1;
        lowY += (wy - lowY) * 0.1;
        lowZ += (wz - lowZ) * 0.1;
        tx = lowX;
        ty = lowY;
        lx = wx - lowX;
        ly = wy - lowY;
        lz = wz - lowZ;
      }
      if (pure && pure.x !== null && pure.y !== null) {
        lx = (pure.x ?? 0) * flip;
        ly = (pure.y ?? 0) * flip;
        lz = (pure.z ?? 0) * flip;
      }
      // turn device axes into screen axes for the current orientation
      const angle = ((window.screen.orientation ? window.screen.orientation.angle : 0) * Math.PI) / 180;
      const c = Math.cos(angle);
      const sn = Math.sin(angle);
      const sx = lx * c - ly * sn;
      const sy = lx * sn + ly * c;
      let gxs: number | null = null;
      let gys: number | null = null;
      if (tx !== null && ty !== null) {
        gxs = tx * c - ty * sn;
        gys = tx * sn + ty * c;
      }
      sim.motion(sx, sy, Math.hypot(lx, ly, lz), gxs, gys);
    };
    window.addEventListener('devicemotion', onMotion);
    motionCleanup.current = () => window.removeEventListener('devicemotion', onMotion);
  }, []);

  useEffect(() => {
    if (typeof window.DeviceMotionEvent === 'undefined') return undefined;
    const ask = (window.DeviceMotionEvent as unknown as { requestPermission?: unknown }).requestPermission;
    const touch = window.navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
    if (typeof ask === 'function') {
      // a tap is required here; only offer it on a device that can actually be shaken
      if (touch) setMotion('prompt');
    } else {
      // no prompt exists on this platform: listening is free, and silent where there is no sensor
      listenToMotion();
    }
    return () => {
      if (motionCleanup.current) motionCleanup.current();
      motionCleanup.current = null;
    };
  }, [listenToMotion]);

  const enableMotion = useCallback(() => {
    const ask = (
      window.DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> } | undefined
    )?.requestPermission;
    if (typeof ask !== 'function') return;
    ask
      .call(window.DeviceMotionEvent)
      .then((answer) => {
        if (answer === 'granted') {
          listenToMotion();
          setMotion('on');
        } else {
          setMotion('denied');
        }
      })
      .catch(() => setMotion('denied'));
  }, [listenToMotion]);

  /* ----------------- */
  /* The shake button. */
  /* ----------------- */
  const startHold = useCallback(() => {
    if (!simRef.current) return;
    holdStamp.current = Date.now();
    simRef.current.holdStart();
    setHolding(true);
  }, []);

  const endHold = useCallback(() => {
    simRef.current?.holdEnd();
    holdStamp.current = Date.now();
    setHolding(false);
  }, []);

  const onShakePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || phase !== 'locked') return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* capture is a nicety */
    }
    startHold();
  };

  const onShakeKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.repeat || phase !== 'locked') return;
    startHold();
  };

  const onShakeKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    endHold();
  };

  const onShakeClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    // a click that arrives with no press behind it (a screen reader, a switch): one short shake
    if (phase !== 'locked' || Date.now() - holdStamp.current < 900) return;
    event.preventDefault();
    simRef.current?.holdStart();
    simRef.current?.holdEnd();
    holdStamp.current = Date.now();
  };

  useEffect(() => {
    if (phase !== 'revealed' || !shakeFocused.current || !copyRef.current) return;
    shakeFocused.current = false;
    const active = document.activeElement;
    if (!active || active === document.body || active === shakeRef.current) copyRef.current.focus();
  }, [phase]);

  /* --------------------------- */
  /* Dragging the tray or a tile. */
  /* --------------------------- */
  const onTrayPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* capture is a nicety */
    }
    simRef.current?.pointerDown(event.clientX, event.clientY);
  };
  const onTrayPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    simRef.current?.pointerMove(event.clientX, event.clientY);
  };
  const onTrayPointerUp = () => {
    simRef.current?.pointerUp();
  };

  /* ----- */
  /* Copy. */
  /* ----- */
  useEffect(
    () => () => {
      window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const copy = useCallback(() => {
    if (phase !== 'revealed') return;
    const done = () => {
      setCopied(true);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2600);
    };
    const fallback = () => {
      const area = document.createElement('textarea');
      area.value = cleanCode;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      area.style.inset = '0 auto auto 0';
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      document.body.removeChild(area);
      copyRef.current?.focus();
      if (ok) done();
    };
    const clipboard = window.navigator.clipboard;
    if (clipboard && typeof clipboard.writeText === 'function') {
      clipboard.writeText(cleanCode).then(done, fallback);
    } else {
      fallback();
    }
  }, [cleanCode, phase]);

  const revealed = phase === 'revealed';
  const locked = phase === 'locked';
  const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');
  const gridVars = { '--cols-wide': colsWide, '--cols-narrow': colsNarrow } as CSSProperties;

  return (
    <section ref={rootRef} className={cx(styles.root, className)} aria-labelledby={titleId}>
      <div className={styles.frame}>
        <div className={styles.lead}>
          <h2 id={titleId} className={cx(styles.title, longTitle && styles.titleLong)}>
            {offerTitle}
          </h2>
          {offerDetail ? <p className={styles.detail}>{offerDetail}</p> : null}
          <div className={styles.controls}>
            <button
              ref={shakeRef}
              id={shakeId}
              type="button"
              className={cx(styles.shake, holding && styles.shakeHolding, !locked && styles.shakeSpent)}
              disabled={revealed || count === 0}
              aria-disabled={!locked || undefined}
              aria-describedby={helpId}
              onPointerDown={onShakePointerDown}
              onPointerUp={endHold}
              onPointerCancel={endHold}
              onLostPointerCapture={endHold}
              onKeyDown={onShakeKeyDown}
              onKeyUp={onShakeKeyUp}
              onClick={onShakeClick}
              onBlur={endHold}
            >
              <span className={styles.shakeText}>{shakeLabel}</span>
            </button>
            {motion === 'prompt' || motion === 'denied' ? (
              <button
                type="button"
                className={cx(styles.motion, motion === 'denied' && styles.motionDenied)}
                aria-disabled={motion === 'denied' || undefined}
                aria-describedby={motion === 'denied' ? deniedId : undefined}
                onClick={motion === 'prompt' ? enableMotion : undefined}
              >
                <PhoneIcon off={motion === 'denied'} />
                <span>{enableMotionLabel}</span>
              </button>
            ) : null}
          </div>
        </div>

        <div
          ref={trayRef}
          className={cx(styles.tray, !locked && styles.trayEmpty)}
          aria-hidden="true"
          onPointerDown={onTrayPointerDown}
          onPointerMove={onTrayPointerMove}
          onPointerUp={onTrayPointerUp}
          onPointerCancel={onTrayPointerUp}
          onLostPointerCapture={onTrayPointerUp}
        >
          <div ref={wellRef} className={styles.well} />
        </div>

        <div ref={codeRef} className={cx(styles.code, many && styles.codeMany)} style={gridVars}>
          <div ref={slotsRef} className={styles.slots} aria-hidden="true">
            {chars.map((_, i) => (
              <span key={i} className={styles.slot} />
            ))}
          </div>
          <div
            ref={meterRef}
            className={cx(styles.meter, !locked && styles.meterFull)}
            role="progressbar"
            aria-labelledby={shakeId}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
          >
            <span ref={fillRef} className={styles.meterFill} />
          </div>
        </div>

        <button
          ref={copyRef}
          type="button"
          className={cx(
            styles.copy,
            many && styles.copyMany,
            !revealed && styles.copyLocked,
            revealed && styles.copyReady,
            copied && styles.copyDone,
          )}
          disabled={!revealed}
          onClick={copy}
        >
          {copied ? <CheckIcon /> : revealed ? <CopyIcon /> : <LockIcon />}
          <span className={styles.copyLabels}>
            <span className={cx(styles.copyLabel, copied && styles.copyLabelOff)} aria-hidden={copied || undefined}>
              {copyLabel}
            </span>
            <span className={cx(styles.copyLabel, !copied && styles.copyLabelOff)} aria-hidden={!copied || undefined}>
              {copiedLabel}
            </span>
          </span>
        </button>
      </div>

      <div ref={layerRef} className={styles.tiles} aria-hidden="true">
        {order.map((index) => (
          <div key={index} data-tile={index} className={styles.tile}>
            <span className={styles.tileShadow} />
            <span className={styles.tileEdge} />
            <span className={styles.tileFace}>{chars[index]}</span>
          </div>
        ))}
      </div>

      <p className={styles.srOnly} aria-live="polite">
        {revealed ? `${revealedLabel} ${cleanCode}` : ''}
      </p>
      <span className={styles.srOnly} role="status">
        {copied ? copiedLabel : ''}
      </span>
      <span id={helpId} className={styles.srOnly}>
        {SHAKE_HELP}
      </span>
      <span id={deniedId} className={styles.srOnly}>
        {MOTION_DENIED_HELP}
      </span>
    </section>
  );
}
