import { useEffect, useId, useRef, useState } from 'react';
import styles from './Component.module.css';

export interface ScratchCouponProps {
  /** Small label at the top left of the pass. */
  passLabel?: string;
  /** Small number at the top right of the pass. */
  passNumber?: string;
  /** The saving hidden under the foil, set very large: "25%". */
  saving?: string;
  /** The word under the saving: "off". */
  savingLabel?: string;
  /** The offer line on the pass. */
  title?: string;
  /** Small label above the code. */
  codeLabel?: string;
  /** The code the visitor wins. */
  prize?: string;
  /** One line under the code, shown once it is scratched. */
  prizeNote?: string;
  /** The line shown in its place before it is scratched. */
  hiddenNote?: string;
  /** Small print under the pass. */
  detail?: string;
  /** Label of the button that scratches the foil for the visitor. */
  revealLabel?: string;
  /** Label of the copy button. */
  copyLabel?: string;
  /** Label the copy button shows right after copying. */
  copiedLabel?: string;
  /** Share of the foil that must be scratched before the rest falls away (0.3 to 0.8). */
  revealAt?: number;
  /** Width of the coin's scratching edge. */
  brushSize?: 'fine' | 'medium' | 'broad';
  className?: string;
}

type Phase = 'idle' | 'auto' | 'revealed';

interface Engine {
  auto: (fromButton: boolean) => void;
}

interface Crumb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  shade: string;
  age: number;
  life: number;
}

interface Shard {
  pts: number[];
  cx: number;
  cy: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  age: number;
  life: number;
}

interface RevealPlan {
  t0: number;
  groups: { at: number; crackAt: number; cells: number[][]; cracked: boolean; fired: boolean }[];
  lifted: boolean;
  ix: number;
  iy: number;
}

interface AutoSeg {
  rub: boolean;
  t0: number;
  t1: number;
  a: [number, number];
  b: [number, number];
  n: number;
}

interface AutoRun {
  t0: number;
  tp: number;
  segs: AutoSeg[];
  total: number;
  gate: number;
  px: number;
  py: number;
  pd: boolean;
}

const BRUSH = { fine: 22, medium: 30, broad: 40 } as const;
/** How long the arrow takes to turn into the coin; the same time is in the stylesheet. */
const FLIP_MS = 220;
/** The pass leans by this many degrees; the same angle is in the stylesheet. */
const TILT = 2.5;
/** The cloud, as circles on an 86 by 55 grid: centre x, centre y, radius. */
const CLOUD: [number, number, number][] = [
  [19, 33, 17],
  [38, 23, 20],
  [60, 24, 19],
  [70, 35, 15],
  [48, 37, 16],
  [30, 38, 15],
];
const CRUMB_SHADES = ['#6f9bff', '#f39bff', '#ff5c93', '#ff9a3d', '#ffffff'];
const FOIL_HELP =
  'Scratch-off foil. Drag across it to scratch, or use the arrow keys. Press Enter to have it scratched for you.';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Paints the holographic foil: a soft colour sweep with iridescent pools, blurred rainbow
    banding, one broad still highlight and a light rim along the cloud's edge. Everything is
    smooth gradient: no lines or grain. */
function buildFoil(W: number, H: number, s: number, shape: Path2D | null): HTMLCanvasElement {
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  if (!g) return c;
  const D = Math.hypot(W, H);

  const sweep = g.createLinearGradient(0, H, W, 0);
  sweep.addColorStop(0, '#4a6bff');
  sweep.addColorStop(0.28, '#9a6bff');
  sweep.addColorStop(0.52, '#ff5aae');
  sweep.addColorStop(0.76, '#ff8a4f');
  sweep.addColorStop(1, '#ffcd6e');
  g.fillStyle = sweep;
  g.fillRect(0, 0, W, H);

  // Iridescent pools: large soft blobs of cool and warm light that break up the straight sweep.
  const pools: [number, number, number, string, number][] = [
    [0.22, 0.3, 0.42, '120, 230, 255', 0.55],
    [0.62, 0.18, 0.3, '255, 255, 255', 0.2],
    [0.78, 0.7, 0.4, '255, 120, 200', 0.4],
    [0.38, 0.78, 0.34, '160, 255, 220', 0.32],
    [0.95, 0.35, 0.3, '255, 230, 140', 0.4],
  ];
  g.globalCompositeOperation = 'soft-light';
  for (const [px, py, pr, rgb, a] of pools) {
    const rg = g.createRadialGradient(px * W, py * H, 0, px * W, py * H, pr * D);
    rg.addColorStop(0, `rgba(${rgb}, ${a})`);
    rg.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = rg;
    g.fillRect(0, 0, W, H);
  }

  // Oil-slick banding: a rainbow repeated across the foil at an angle to the sweep, blurred
  // so the colours melt into each other with no visible edges.
  const blur = (px: number) => `blur(${(px * s).toFixed(1)}px)`;
  g.save();
  g.filter = blur(10);
  g.globalCompositeOperation = 'soft-light';
  const slick = g.createLinearGradient(W * 0.05, -H * 0.1, W * 0.6, H * 1.1);
  const hues = ['#38d6ff', '#8a6bff', '#ff5fb8', '#ffb45a', '#86ffc0'];
  const reps = 2;
  for (let i = 0; i <= reps * hues.length; i++) {
    slick.addColorStop(i / (reps * hues.length), hues[i % hues.length] ?? '#ffffff');
  }
  g.globalAlpha = 0.7;
  g.fillStyle = slick;
  g.fillRect(-W * 0.1, -H * 0.1, W * 1.2, H * 1.2);
  g.restore();

  // One broad, still highlight across the upper left, like light lying on polished foil.
  g.save();
  g.filter = blur(18);
  g.globalCompositeOperation = 'screen';
  const glow = g.createLinearGradient(W * 0.05, H * 0.9, W * 0.55, H * 0.05);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0)');
  glow.addColorStop(0.45, 'rgba(255, 255, 255, 0.32)');
  glow.addColorStop(0.55, 'rgba(255, 255, 255, 0.32)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = glow;
  g.fillRect(-W * 0.1, -H * 0.1, W * 1.2, H * 1.2);
  g.restore();

  // Rim: a bright inner edge along the top of the cloud and a soft shade along the bottom.
  if (shape) {
    // The cloud is a union of circles, so its outline is found by subtracting a shifted copy
    // of the filled shape from itself: what is left is a sliver along the outer edge only.
    const edge = (dy: number, colour: string) => {
      const e = makeCanvas(W, H);
      const ec = e.getContext('2d');
      if (!ec) return;
      ec.setTransform(s, 0, 0, s, 0, 0);
      ec.fillStyle = colour;
      ec.fill(shape);
      ec.globalCompositeOperation = 'destination-out';
      ec.translate(0, dy);
      ec.filter = `blur(${(0.6 * s).toFixed(1)}px)`;
      ec.fill(shape);
      g.drawImage(e, 0, 0);
    };
    g.globalCompositeOperation = 'source-over';
    edge(-3, 'rgba(70, 25, 110, 0.28)');
    edge(2.5, 'rgba(255, 255, 255, 0.7)');
  }
  g.globalCompositeOperation = 'source-over';
  return c;
}

/** Rough scraper stamps. The first three leave thin residue lines along the stroke. */
function buildStamps(): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [];
  const S = 128;
  for (let n = 0; n < 5; n++) {
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    if (!g) {
      out.push(c);
      continue;
    }
    const R = (S / 2) * 0.95;
    const verts = 56;
    let drift = 0;
    g.fillStyle = '#fff';
    g.beginPath();
    for (let i = 0; i < verts; i++) {
      drift = drift * 0.6 + (Math.random() - 0.5) * 0.24;
      const r = R * clamp(0.84 + drift + (Math.random() - 0.5) * 0.1, 0.62, 1);
      const a = (i / verts) * Math.PI * 2;
      const x = S / 2 + Math.cos(a) * r;
      const y = S / 2 + Math.sin(a) * r * (n < 3 ? 1 : 0.8);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
    if (n < 3) {
      g.globalCompositeOperation = 'destination-out';
      const lines = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < lines; i++) {
        g.globalAlpha = 0.55 + Math.random() * 0.45;
        g.fillRect(0, S / 2 + (Math.random() - 0.5) * R * 1.5, S, 2.5 + Math.random() * 3.5);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    out.push(c);
  }
  return out;
}

export default function ScratchCoupon({
  passLabel = 'Scratch pass',
  passNumber = 'Nº 002',
  saving = '25%',
  savingLabel = 'off',
  title = 'A little something off your next order',
  codeLabel = 'Your code',
  prize = 'FERNWOOD-25',
  prizeNote = 'Enter this code at checkout within 30 days.',
  hiddenNote = 'Scratch the cloud to find it.',
  detail = 'Scratch the foil to find your code. One code per customer, and it works on anything in the shop.',
  revealLabel = 'Reveal for me',
  copyLabel = 'Copy code',
  copiedLabel = 'Copied',
  revealAt = 0.55,
  brushSize = 'medium',
  className,
}: ScratchCouponProps) {
  const titleId = useId();
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const foilRef = useRef<HTMLDivElement>(null);
  const underRef = useRef<HTMLSpanElement>(null);
  const coatRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const coinRef = useRef<HTMLSpanElement>(null);
  const coinId = `coin${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const copyRef = useRef<HTMLButtonElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const settingsRef = useRef({ revealAt, brushSize });
  const refocusRef = useRef(false);
  const foilFocusedRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [coatGone, setCoatGone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [announce, setAnnounce] = useState(false);

  settingsRef.current = { revealAt, brushSize };
  const revealed = phase === 'revealed';

  useEffect(() => {
    if (!revealed) return;
    const held = refocusRef.current || foilFocusedRef.current || document.activeElement === foilRef.current;
    if (held && copyRef.current) copyRef.current.focus({ preventScroll: true });
    refocusRef.current = false;
    setAnnounce(true);
    const t = window.setTimeout(() => setAnnounce(false), 6000);
    return () => window.clearTimeout(t);
  }, [revealed]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2200);
    return () => window.clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    const stageEl = stageRef.current;
    const cardEl = cardRef.current;
    const foilNode = foilRef.current;
    const underEl = underRef.current;
    const coatEl = coatRef.current;
    const fxEl = fxRef.current;
    const coinEl = coinRef.current;
    if (!stageEl || !cardEl || !foilNode || !underEl || !coatEl || !fxEl || !coinEl) return;
    const coatCtx = coatEl.getContext('2d');
    const fxCtx = fxEl.getContext('2d');
    if (!coatCtx || !fxCtx) return;
    // Re-bound as plain constants so the nested functions below see them as present.
    const stage: HTMLDivElement = stageEl;
    const card: HTMLDivElement = cardEl;
    const foilEl: HTMLDivElement = foilNode;
    const under: HTMLSpanElement = underEl;
    const coat: HTMLCanvasElement = coatEl;
    const fx: HTMLCanvasElement = fxEl;
    const coin: HTMLSpanElement = coinEl;
    const dctx: CanvasRenderingContext2D = coatCtx;
    const fctx: CanvasRenderingContext2D = fxCtx;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = motionQuery.matches;
    const onMotion = () => {
      reduced = motionQuery.matches;
    };
    motionQuery.addEventListener('change', onMotion);

    const tilt = (TILT * Math.PI) / 180;
    const ct = Math.cos(tilt);
    const sn = Math.sin(tilt);
    const est = makeCanvas(64, 64);
    const ectx = est.getContext('2d', { willReadFrequently: true });
    const stamps = buildStamps();
    const grid = new Uint8Array(1600);

    let dpr = 1;
    let pw = 0;
    let ph = 0;
    let cx = 0;
    let cy = 0;
    let floor = 0;
    let full = 1;
    let path: Path2D | null = null;
    let foil: HTMLCanvasElement | null = null;
    let mask: HTMLCanvasElement | null = null;
    let tmp: HTMLCanvasElement | null = null;
    let snap: HTMLCanvasElement | null = null;

    let state: 'idle' | 'revealing' | 'done' = 'idle';
    let raf = 0;
    let resizeRaf = 0;
    let dissolveTimer = 0;
    let keyTimer = 0;
    let flipTimer = 0;
    let last = 0;
    let inView = true;
    let dirty = false;
    let fxDirty = false;

    let drawing = false;
    let lx = 0;
    let ly = 0;
    let lt = 0;
    let lastAng = 0;
    let wCur = 0;
    let stampIdx = 0;
    let lastEst = 0;
    let kx = -1;
    let ky = -1;
    let auto: AutoRun | null = null;
    let plan: RevealPlan | null = null;
    const crumbs: Crumb[] = [];
    const shards: Shard[] = [];
    const ck = { x: 0, y: 0, ux: 1, uy: 0, tilt: 0, tt: 0, on: false, down: false, touch: false };

    const geo = () => {
      const s = stage.getBoundingClientRect();
      const f = foilEl.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      cx = f.left + f.width / 2 - s.left;
      cy = f.top + f.height / 2 - s.top;
      floor = Math.min(s.height - 3, c.bottom - s.top - 3);
      return s;
    };
    /** Foil coordinates to stage coordinates (the pass is tilted). */
    const toStage = (x: number, y: number): [number, number] => [
      cx + ct * (x - pw / 2) - sn * (y - ph / 2),
      cy + sn * (x - pw / 2) + ct * (y - ph / 2),
    ];
    const toLocal = (e: PointerEvent): [number, number, number, number] => {
      const s = geo();
      const X = e.clientX - s.left - cx;
      const Y = e.clientY - s.top - cy;
      return [ct * X + sn * Y + pw / 2, -sn * X + ct * Y + ph / 2, e.clientX - s.left, e.clientY - s.top];
    };
    const baseWidth = () => BRUSH[settingsRef.current.brushSize] * clamp(pw / 200, 0.85, 1.3);

    const kick = () => {
      if (!raf && inView) raf = requestAnimationFrame(frame);
    };

    const count = () => {
      if (!mask || !ectx) return 0;
      const ew = 64;
      const eh = clamp(Math.round((64 * ph) / Math.max(1, pw)), 12, 128);
      if (est.width !== ew || est.height !== eh) {
        est.width = ew;
        est.height = eh;
      }
      ectx.clearRect(0, 0, ew, eh);
      ectx.drawImage(mask, 0, 0, ew, eh);
      const data = ectx.getImageData(0, 0, ew, eh).data;
      let n = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] >= 110) n++;
      return n;
    };
    const cleared = () => (mask ? 1 - count() / full : 0);

    const compose = () => {
      if (!foil || !mask || !tmp) return;
      const W = coat.width;
      const H = coat.height;
      const t = tmp.getContext('2d');
      if (!t) return;
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.globalAlpha = 1;
      t.globalCompositeOperation = 'copy';
      t.drawImage(foil, 0, 0);
      t.globalCompositeOperation = 'destination-in';
      t.drawImage(mask, 0, 0);

      dctx.setTransform(1, 0, 0, 1, 0, 0);
      dctx.globalAlpha = 1;
      dctx.globalCompositeOperation = 'copy';
      dctx.drawImage(mask, 0, Math.round(1.5 * dpr));
      dctx.globalCompositeOperation = 'source-in';
      dctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      dctx.fillRect(0, 0, W, H);
      dctx.globalCompositeOperation = 'source-over';
      dctx.drawImage(tmp, 0, 0);
    };

    const build = () => {
      resizeRaf = 0;
      const s = geo();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const fw = Math.max(1, Math.round(s.width * dpr));
      const fh = Math.max(1, Math.round(s.height * dpr));
      if (fx.width !== fw || fx.height !== fh) {
        fx.width = fw;
        fx.height = fh;
        fxDirty = true;
      }
      const w = foilEl.offsetWidth;
      const h = foilEl.offsetHeight;
      if (w < 4 || h < 4) return;
      const W = Math.round(w * dpr);
      const H = Math.round(h * dpr);
      if (path && Math.abs(w - pw) < 0.5 && Math.abs(h - ph) < 0.5 && (state === 'done' || coat.width === W)) {
        kick();
        return;
      }
      pw = w;
      ph = h;
      const u = pw / 86;
      const f1 = (n: number) => n.toFixed(1);
      const str = CLOUD.map(([x, y, r]) => {
        const R = f1(r * u);
        return `M${f1((x - r) * u)} ${f1(y * u)}a${R} ${R} 0 1 0 ${f1(2 * r * u)} 0a${R} ${R} 0 1 0 ${f1(-2 * r * u)} 0Z`;
      }).join('');
      const shape = new Path2D(str);
      path = shape;
      under.style.clipPath = `path('${str}')`;
      coat.style.clipPath = `path('${str}')`;
      if (state !== 'done') {
        const old = mask;
        coat.width = W;
        coat.height = H;
        foil = buildFoil(W, H, dpr, shape);
        mask = makeCanvas(W, H);
        const m = mask.getContext('2d');
        if (m) {
          m.setTransform(dpr, 0, 0, dpr, 0, 0);
          m.fillStyle = '#fff';
          m.fill(shape);
          full = Math.max(1, count());
          if (old) {
            // Keep what was already scratched when the pass changes size.
            m.setTransform(1, 0, 0, 1, 0, 0);
            m.globalCompositeOperation = 'destination-in';
            m.drawImage(old, 0, 0, W, H);
            m.globalCompositeOperation = 'source-over';
          }
        }
        tmp = makeCanvas(W, H);
        if (kx < 0) {
          kx = pw / 2;
          ky = ph / 2;
        }
        kx = clamp(kx, 8, pw - 8);
        ky = clamp(ky, 8, ph - 8);
        compose();
        dirty = false;
      }
      setReady(true);
      kick();
    };

    const spawnCrumbs = (x: number, y: number, ang: number, w: number) => {
      if (reduced || crumbs.length > 260 || !path || !dctx.isPointInPath(path, x * dpr, y * dpr)) return;
      const gx = Math.floor((x / pw) * 40);
      const gy = Math.floor((y / ph) * 40);
      if (gx < 0 || gy < 0 || gx >= 40 || gy >= 40) return;
      const gi = gy * 40 + gx;
      if (grid[gi] >= 2) return;
      grid[gi]++;
      const n = Math.random() < 0.45 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const sliver = Math.random() < 0.3;
        const p = toStage(x + (Math.random() - 0.5) * w * 0.7, y + (Math.random() - 0.5) * w * 0.7);
        crumbs.push({
          x: p[0],
          y: p[1],
          vx: Math.cos(ang) * 55 + (Math.random() - 0.5) * 130,
          vy: Math.sin(ang) * 40 - 20 - Math.random() * 120,
          rot: Math.random() * 6.28,
          vr: (Math.random() - 0.5) * 14,
          w: sliver ? 3 + Math.random() * 4 : 1.2 + Math.random() * 1.8,
          h: sliver ? 0.9 + Math.random() * 0.6 : 1 + Math.random() * 1.6,
          shade: CRUMB_SHADES[Math.floor(Math.random() * CRUMB_SHADES.length)] ?? '#ffffff',
          age: 0,
          life: 1.3 + Math.random() * 1.2,
        });
      }
    };

    const scratch = (x0: number, y0: number, x1: number, y1: number, w: number) => {
      if (!mask) return;
      const m = mask.getContext('2d');
      if (!m) return;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.5) lastAng = Math.atan2(dy, dx);
      const ang = lastAng;
      const stamp = stamps[stampIdx % 3];
      const n = Math.max(1, Math.ceil(dist / Math.max(1.5, w * 0.2)));
      m.globalCompositeOperation = 'destination-out';
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const x = x0 + dx * t;
        const y = y0 + dy * t;
        const sc = w * (0.95 + Math.random() * 0.1);
        if (stamp) {
          m.setTransform(dpr, 0, 0, dpr, 0, 0);
          m.translate(x, y);
          m.rotate(ang + (Math.random() - 0.5) * 0.07);
          m.globalAlpha = 1;
          m.drawImage(stamp, -sc / 2, -sc / 2, sc, sc);
        }
        if (Math.random() < 0.16) {
          const blob = stamps[3 + (Math.random() < 0.5 ? 0 : 1)];
          const off = w * (0.4 + Math.random() * 0.1) * (Math.random() < 0.5 ? -1 : 1);
          const bs = w * (0.28 + Math.random() * 0.3);
          if (blob) {
            m.setTransform(dpr, 0, 0, dpr, 0, 0);
            m.translate(x - Math.sin(ang) * off, y + Math.cos(ang) * off);
            m.rotate(ang + (Math.random() - 0.5) * 0.5);
            m.drawImage(blob, -bs / 2, -bs * 0.22, bs, bs * 0.44);
          }
        }
        spawnCrumbs(x, y, ang, w);
      }
      m.setTransform(1, 0, 0, 1, 0, 0);
      m.globalCompositeOperation = 'source-over';
      dirty = true;
    };

    const polyPath = (g: CanvasRenderingContext2D, pts: number[]) => {
      g.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        if (i === 0) g.moveTo(pts[i], pts[i + 1]);
        else g.lineTo(pts[i], pts[i + 1]);
      }
      g.closePath();
    };

    const placeCoin = (lean: number) => {
      const n = Math.hypot(ck.ux, ck.uy) || 1;
      coin.style.transform = `translate3d(${ck.x.toFixed(1)}px, ${(ck.y - (ck.touch ? 24 : 0)).toFixed(1)}px, 0) perspective(220px) rotate3d(${(-ck.uy / n).toFixed(3)}, ${(ck.ux / n).toFixed(3)}, 0, ${lean.toFixed(1)}deg) scale(${ck.down ? 0.93 : 1})`;
    };
    /** Follows the mouse over the rest of the pass while the coin turns back into the arrow. */
    const onExitMove = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      coinTo(e.clientX - r.left, e.clientY - r.top);
    };
    const endExit = () => {
      flipTimer = 0;
      stage.removeEventListener('pointermove', onExitMove);
      delete stage.dataset.hideCursor;
    };
    /** Shows or hides the coin. With `flip`, a mouse pointer: the arrow shrinks away as the coin
        grows in on the way in, and the other way round on the way out. */
    const coinShow = (on: boolean, touch = false, flip = false) => {
      const animate = flip && !touch && !reduced;
      if (flipTimer) {
        window.clearTimeout(flipTimer);
        endExit();
      }
      if (on) {
        const wasOn = ck.on;
        ck.on = true;
        ck.touch = touch;
        coin.style.setProperty('--coin', touch ? '42px' : '50px');
        if (animate && (!wasOn || coin.dataset.face === 'arrow')) {
          if (!wasOn) {
            // Start as the arrow, exactly where the system cursor just disappeared.
            coin.dataset.snap = '';
            coin.dataset.face = 'arrow';
            placeCoin(0);
            coin.style.transition = 'none';
            coin.style.opacity = '1';
            void coin.offsetWidth;
            coin.style.transition = '';
            delete coin.dataset.snap;
          }
          coin.dataset.face = 'coin';
        } else {
          delete coin.dataset.face;
          if (!wasOn) placeCoin(0);
          coin.style.opacity = '1';
        }
        kick();
        return;
      }
      if (animate && ck.on) {
        // Hold the system cursor back until the drawn arrow is fully back.
        stage.dataset.hideCursor = '';
        stage.addEventListener('pointermove', onExitMove);
        coin.dataset.face = 'arrow';
        flipTimer = window.setTimeout(() => {
          endExit();
          ck.on = false;
          coin.style.transition = 'none';
          coin.style.opacity = '0';
          void coin.offsetWidth;
          coin.style.transition = '';
        }, FLIP_MS);
        return;
      }
      ck.on = false;
      coin.style.opacity = '0';
    };
    const coinDown = (v: boolean) => {
      ck.down = v;
      coin.style.setProperty('--drop', v ? '2px' : '9px');
      kick();
    };
    const coinTo = (X: number, Y: number) => {
      const dx = X - ck.x;
      const dy = Y - ck.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.2) {
        ck.ux += (dx / dist - ck.ux) * 0.4;
        ck.uy += (dy / dist - ck.uy) * 0.4;
        ck.tt = clamp(dist * 1.6, 0, 16) + (ck.down ? 14 : 0);
      }
      ck.x = X;
      ck.y = Y;
      kick();
    };

    const finishCoat = () => {
      state = 'done';
      mask = null;
      foil = null;
      tmp = null;
      setCoatGone(true);
    };

    const onRevealed = () => {
      coinShow(false);
      setPhase('revealed');
    };

    const triggerReveal = () => {
      if (state !== 'idle') return;
      state = 'revealing';
      drawing = false;
      auto = null;
      coinDown(false);
      if (reduced) {
        coat.style.opacity = '0';
        onRevealed();
        dissolveTimer = window.setTimeout(finishCoat, 520);
        return;
      }
      // An irregular lattice of shards, shed nearest-first from the last scratch point.
      const cols = clamp(Math.round(pw / 60), 3, 6);
      const rows = clamp(Math.round(ph / 60), 3, 7);
      const cwid = pw / cols;
      const chei = ph / rows;
      const pts: [number, number][] = [];
      for (let r = 0; r <= rows; r++) {
        for (let c = 0; c <= cols; c++) {
          pts.push([
            c * cwid + (c > 0 && c < cols ? (Math.random() - 0.5) * cwid * 0.6 : 0),
            r * chei + (r > 0 && r < rows ? (Math.random() - 0.5) * chei * 0.6 : 0),
          ]);
        }
      }
      const P = (r: number, c: number) => pts[r * (cols + 1) + c] ?? [0, 0];
      const ix = lx || pw / 2;
      const iy = ly || ph / 2;
      const cells: { d: number; p: number[] }[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const a = P(r, c);
          const b = P(r, c + 1);
          const e = P(r + 1, c + 1);
          const f = P(r + 1, c);
          cells.push({
            d: Math.hypot((c + 0.5) * cwid - ix, (r + 0.5) * chei - iy),
            p: [a[0], a[1], b[0], b[1], e[0], e[1], f[0], f[1]],
          });
        }
      }
      cells.sort((a, b) => a.d - b.d);
      const third = Math.ceil(cells.length / 3);
      plan = {
        t0: performance.now(),
        ix,
        iy,
        lifted: false,
        groups: [0, 1, 2].map((g) => ({
          crackAt: g * 150,
          at: 130 + g * 170,
          cells: cells.slice(g * third, (g + 1) * third).map((cell) => cell.p),
          cracked: false,
          fired: false,
        })),
      };
      kick();
    };

    const check = (force: boolean) => {
      if (state !== 'idle') return;
      const now = performance.now();
      if (!force && now - lastEst < 170) return;
      lastEst = now;
      if (cleared() >= clamp(settingsRef.current.revealAt, 0.3, 0.8)) triggerReveal();
    };

    /* Reveal for me: a hand-like rub. Slanted back-and-forth strokes that stay inside the cloud,
       slow at each turn and fast through the middle, after a short lifted lead-in. */
    const rubPoint = (u: number, n: number): [number, number] => {
      const k = pw / 86;
      const rx = 39 * k;
      const ry = 23 * k;
      const e = u * 0.75 + 0.25 * u * u * (3 - 2 * u);
      const y = (-0.8 + 1.6 * e) * ry + Math.sin(e * 23) * ry * 0.025;
      const ext = Math.max(rx * 0.3, rx * Math.sqrt(Math.max(0, 1 - (y / ry) * (y / ry))));
      const x = ext * 0.94 * (1 - 0.1 * Math.sin(e * 9.1)) * Math.sin(Math.PI * n * e - Math.PI / 2);
      return [44 * k + x, 30 * k + y - x * 0.2];
    };
    const autoAt = (run: AutoRun, t: number): [number, number, boolean] => {
      let g = run.segs[run.segs.length - 1];
      for (const q of run.segs) {
        if (t < q.t1) {
          g = q;
          break;
        }
      }
      if (!g) return [run.px, run.py, false];
      const u = clamp((t - g.t0) / (g.t1 - g.t0), 0, 1);
      if (!g.rub) {
        const e = u * u * (3 - 2 * u);
        return [g.a[0] + (g.b[0] - g.a[0]) * e, g.a[1] + (g.b[1] - g.a[1]) * e - Math.sin(Math.PI * u) * 9, false];
      }
      const p = rubPoint(u, g.n);
      return [p[0], p[1], true];
    };

    const startAuto = (fromButton: boolean) => {
      if (state !== 'idle' || auto || pw < 4) return;
      refocusRef.current = fromButton;
      setPhase('auto');
      if (reduced) {
        triggerReveal();
        return;
      }
      geo();
      const bw = baseWidth() * 1.25;
      const n = Math.max(4, Math.round((1.6 * 23 * (pw / 86)) / (bw * 0.6)));
      const a = rubPoint(0, n);
      const from: [number, number] = [a[0] - 14, a[1] - 20];
      const dur = 300 + n * 150;
      const segs: AutoSeg[] = [
        { rub: false, t0: 0, t1: 220, a: from, b: a, n },
        { rub: true, t0: 220, t1: 220 + dur, a, b: a, n },
      ];
      drawing = false;
      stampIdx = Math.floor(Math.random() * 3);
      auto = {
        t0: performance.now(),
        tp: 0,
        segs,
        total: 220 + dur,
        gate: 220 + dur * 0.5,
        px: from[0],
        py: from[1],
        pd: false,
      };
      const q = toStage(from[0], from[1]);
      ck.x = q[0];
      ck.y = q[1];
      coinShow(true);
      kick();
    };

    function frame(now: number) {
      raf = 0;
      const dt = last ? Math.min(0.034, (now - last) / 1000) : 1 / 60;
      last = now;
      let active = false;

      if (auto && state === 'idle') {
        const run: AutoRun = auto;
        const T = Math.min(run.total, now - run.t0);
        const w = baseWidth() * 1.25;
        let t = run.tp;
        // Sample the path finely so a slow frame still draws the strokes, not a chord across them.
        while (t < T) {
          t = Math.min(T, t + 4);
          const p = autoAt(run, t);
          if (p[2] && run.pd) scratch(run.px, run.py, p[0], p[1], w * (0.94 + 0.1 * Math.sin(t * 0.021)));
          run.px = p[0];
          run.py = p[1];
          run.pd = p[2];
        }
        run.tp = T;
        lx = run.px;
        ly = run.py;
        if (ck.down !== run.pd) coinDown(run.pd);
        const q = toStage(lx, ly);
        coinTo(q[0], q[1]);
        active = true;
        if (T >= run.total) {
          auto = null;
          triggerReveal();
        } else if (run.pd && T >= run.gate) check(false);
      }

      if (plan && mask) {
        const pl: RevealPlan = plan;
        const t = now - pl.t0;
        const m = mask.getContext('2d');
        let allFired = true;
        for (const group of pl.groups) {
          if (!group.cracked && t >= group.crackAt && m) {
            group.cracked = true;
            m.setTransform(dpr, 0, 0, dpr, 0, 0);
            m.globalCompositeOperation = 'destination-out';
            m.lineWidth = 1.5;
            m.lineJoin = 'round';
            for (const p of group.cells) {
              polyPath(m, p);
              m.stroke();
            }
            m.setTransform(1, 0, 0, 1, 0, 0);
            m.globalCompositeOperation = 'source-over';
            dirty = true;
          }
          if (!group.fired && t >= group.at && m) {
            group.fired = true;
            if (!snap && tmp) {
              compose();
              snap = makeCanvas(tmp.width, tmp.height);
              snap.getContext('2d')?.drawImage(tmp, 0, 0);
            }
            m.setTransform(dpr, 0, 0, dpr, 0, 0);
            m.globalCompositeOperation = 'destination-out';
            for (const p of group.cells) {
              polyPath(m, p);
              m.fill();
              m.stroke();
              const sx = (p[0] + p[2] + p[4] + p[6]) / 4;
              const sy = (p[1] + p[3] + p[5] + p[7]) / 4;
              const dd = Math.hypot(sx - pl.ix, sy - pl.iy) || 1;
              shards.push({
                pts: p,
                cx: sx,
                cy: sy,
                dx: 0,
                dy: 0,
                vx: ((sx - pl.ix) / dd) * 90 + (Math.random() - 0.5) * 60,
                vy: -70 - Math.random() * 90 + ((sy - pl.iy) / dd) * 30,
                rot: 0,
                vr: (Math.random() - 0.5) * 1.9,
                age: 0,
                life: 0.58 + Math.random() * 0.16,
              });
            }
            m.setTransform(1, 0, 0, 1, 0, 0);
            m.globalCompositeOperation = 'source-over';
            dirty = true;
          }
          if (!group.fired) allFired = false;
        }
        if (!pl.lifted && t >= 330) {
          pl.lifted = true;
          onRevealed();
        }
        if (allFired) {
          compose();
          dirty = false;
          plan = null;
          finishCoat();
        }
        active = true;
      }

      if (crumbs.length || shards.length || fxDirty) {
        fxDirty = false;
        fctx.setTransform(1, 0, 0, 1, 0, 0);
        fctx.globalAlpha = 1;
        fctx.clearRect(0, 0, fx.width, fx.height);
        for (let i = shards.length - 1; i >= 0; i--) {
          const s = shards[i];
          s.age += dt;
          if (s.age >= s.life) {
            shards.splice(i, 1);
            continue;
          }
          s.vy += 1900 * dt;
          s.dx += s.vx * dt;
          s.dy += s.vy * dt;
          s.rot += s.vr * dt;
          if (snap) {
            const q = toStage(s.cx, s.cy);
            fctx.save();
            fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            fctx.globalAlpha = clamp(1 - Math.pow(s.age / s.life, 1.7), 0, 1);
            fctx.translate(q[0] + s.dx, q[1] + s.dy);
            fctx.rotate(tilt + s.rot);
            fctx.translate(-s.cx, -s.cy);
            polyPath(fctx, s.pts);
            fctx.clip();
            fctx.drawImage(snap, 0, 0, pw, ph);
            fctx.restore();
          }
        }
        for (let i = crumbs.length - 1; i >= 0; i--) {
          const p = crumbs[i];
          p.age += dt;
          if (p.age >= p.life) {
            crumbs.splice(i, 1);
            continue;
          }
          p.vy += 1500 * dt;
          p.vx *= 1 - 0.9 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vr * dt;
          if (p.y > floor) {
            p.y = floor;
            if (p.vy > 90) {
              p.vy = -p.vy * 0.3;
              p.vx *= 0.6;
              p.vr *= 0.5;
            } else {
              p.vy = 0;
              p.vx *= 0.8;
              p.vr = 0;
            }
          }
          const c = Math.cos(p.rot) * dpr;
          const s = Math.sin(p.rot) * dpr;
          fctx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr);
          fctx.globalAlpha = clamp((p.life - p.age) / 0.5, 0, 1);
          fctx.fillStyle = p.shade;
          fctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        if (crumbs.length || shards.length) active = true;
        else {
          fctx.setTransform(1, 0, 0, 1, 0, 0);
          fctx.clearRect(0, 0, fx.width, fx.height);
        }
      }

      if (ck.on) {
        const rest = ck.down ? 14 : 0;
        ck.tt += (rest - ck.tt) * Math.min(1, dt * 7);
        ck.tilt += (ck.tt - ck.tilt) * Math.min(1, dt * 14);
        placeCoin(reduced ? 0 : ck.tilt);
        if (Math.abs(ck.tt - ck.tilt) > 0.15 || Math.abs(ck.tt - rest) > 0.15) active = true;
      }

      if (dirty && mask) {
        compose();
        dirty = false;
      }
      // Helpers called above may already have asked for the next frame; never ask twice.
      if (active && inView) {
        if (!raf) raf = requestAnimationFrame(frame);
      } else if (!raf) last = 0;
    }

    const press = (e: PointerEvent) =>
      e.pointerType !== 'mouse' && e.pressure > 0 && e.pressure !== 0.5 ? 0.75 + e.pressure * 0.6 : 1;

    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || state !== 'idle' || auto) return;
      const p = toLocal(e);
      ck.x = p[2];
      ck.y = p[3];
      coinShow(true, false, e.pointerType === 'mouse');
    };
    const onLeave = (e: PointerEvent) => {
      if (!drawing && !auto) coinShow(false, false, e.pointerType === 'mouse');
    };
    const onDown = (e: PointerEvent) => {
      if ((e.button !== 0 && e.pointerType === 'mouse') || state !== 'idle' || auto) return;
      e.preventDefault();
      try {
        coat.setPointerCapture(e.pointerId);
      } catch {
        /* capture is a nicety */
      }
      const p = toLocal(e);
      ck.x = p[2];
      ck.y = p[3];
      coinShow(true, e.pointerType === 'touch');
      coinDown(true);
      drawing = true;
      lx = p[0];
      ly = p[1];
      lt = performance.now();
      stampIdx = Math.floor(Math.random() * 3);
      wCur = baseWidth() * press(e);
      scratch(lx, ly, lx, ly, wCur);
      kick();
    };
    const onMove = (e: PointerEvent) => {
      if (auto || state !== 'idle') return;
      const p = toLocal(e);
      if (e.pointerType !== 'touch' || drawing) coinTo(p[2], p[3]);
      if (!drawing) {
        kick();
        return;
      }
      const now = performance.now();
      const dist = Math.hypot(p[0] - lx, p[1] - ly);
      if (dist < 0.75) return;
      const speed = dist / Math.max(1, now - lt);
      const target = baseWidth() * press(e) * clamp(1.2 - speed * 0.14, 0.8, 1.2);
      wCur += (target - wCur) * 0.3;
      scratch(lx, ly, p[0], p[1], wCur);
      lx = p[0];
      ly = p[1];
      lt = now;
      check(false);
      kick();
    };
    const onUp = (e: PointerEvent) => {
      if (!drawing) return;
      drawing = false;
      coinDown(false);
      if (e.pointerType === 'touch' || document.elementFromPoint(e.clientX, e.clientY) !== coat)
        coinShow(false, e.pointerType === 'touch', e.pointerType === 'mouse');
      check(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if (state !== 'idle' || auto) return;
      const dirs: Record<string, [number, number] | undefined> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const d = dirs[e.key];
      if (d) {
        e.preventDefault();
        if (pw < 4) return;
        geo();
        const step = Math.max(14, baseWidth() * 0.55);
        const nx = clamp(kx + d[0] * step, 8, pw - 8);
        const ny = clamp(ky + d[1] * step, 8, ph - 8);
        stampIdx = 0;
        scratch(kx, ky, nx, ny, baseWidth() * 1.15);
        kx = lx = nx;
        ky = ly = ny;
        const q = toStage(nx, ny);
        if (!ck.on) {
          ck.x = q[0];
          ck.y = q[1];
          coinShow(true);
        }
        coinDown(true);
        coinTo(q[0], q[1]);
        window.clearTimeout(keyTimer);
        keyTimer = window.setTimeout(() => coinDown(false), 180);
        check(true);
        kick();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        startAuto(false);
      }
    };
    const onFocus = () => {
      foilFocusedRef.current = true;
      if (state === 'idle' && !auto && pw >= 4 && foilEl.matches(':focus-visible')) {
        geo();
        const q = toStage(kx, ky);
        ck.x = q[0];
        ck.y = q[1];
        coinShow(true);
      }
    };
    const onBlur = () => {
      foilFocusedRef.current = false;
      if (!drawing && !auto) coinShow(false);
    };

    coat.addEventListener('pointerenter', onEnter);
    coat.addEventListener('pointerleave', onLeave);
    coat.addEventListener('pointerdown', onDown);
    coat.addEventListener('pointermove', onMove);
    coat.addEventListener('pointerup', onUp);
    coat.addEventListener('pointercancel', onUp);
    foilEl.addEventListener('keydown', onKey);
    foilEl.addEventListener('focus', onFocus);
    foilEl.addEventListener('blur', onBlur);

    engineRef.current = { auto: startAuto };

    const ro = new ResizeObserver(() => {
      if (!resizeRaf) resizeRaf = requestAnimationFrame(build);
    });
    ro.observe(stage);
    ro.observe(foilEl);
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) inView = entry.isIntersecting;
      if (inView) kick();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
        last = 0;
      }
    });
    io.observe(stage);
    build();

    return () => {
      engineRef.current = null;
      motionQuery.removeEventListener('change', onMotion);
      window.clearTimeout(flipTimer);
      stage.removeEventListener('pointermove', onExitMove);
      coat.removeEventListener('pointerenter', onEnter);
      coat.removeEventListener('pointerleave', onLeave);
      coat.removeEventListener('pointerdown', onDown);
      coat.removeEventListener('pointermove', onMove);
      coat.removeEventListener('pointerup', onUp);
      coat.removeEventListener('pointercancel', onUp);
      foilEl.removeEventListener('keydown', onKey);
      foilEl.removeEventListener('focus', onFocus);
      foilEl.removeEventListener('blur', onBlur);
      ro.disconnect();
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      window.clearTimeout(dissolveTimer);
      window.clearTimeout(keyTimer);
    };
  }, []);

  const onCopy = async () => {
    if (!revealed || prize === '') return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(prize);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = prize;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
        copyRef.current?.focus({ preventScroll: true });
      } catch {
        ok = false;
      }
    }
    if (ok) setCopied(true);
  };

  const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');
  const savingSize = saving.length > 9 ? styles.savingLong : saving.length > 4 ? styles.savingMid : undefined;
  const spoken = [[saving, savingLabel].filter(Boolean).join(' '), prize, prizeNote].filter(Boolean).join('. ');

  return (
    <section className={cx(styles.root, className)} aria-labelledby={title ? titleId : undefined}>
      <div className={styles.stage} ref={stageRef}>
        <div className={styles.card} ref={cardRef}>
          <span className={styles.ghostBack} aria-hidden="true" />
          <span className={styles.ghostFront} aria-hidden="true" />
          <span className={styles.face} aria-hidden="true" />
          <span className={styles.slot} aria-hidden="true" />

          {(passLabel !== '' || passNumber !== '') && (
            <p className={styles.head}>
              <span className={styles.passLabel}>{passLabel}</span>
              <span className={styles.passNumber}>{passNumber}</span>
            </p>
          )}

          <div
            ref={foilRef}
            className={styles.foil}
            tabIndex={revealed ? undefined : 0}
            role={revealed ? undefined : 'application'}
            aria-label={revealed ? undefined : FOIL_HELP}
          >
            <span ref={underRef} className={styles.under} aria-hidden="true" />
            <div className={cx(styles.well, ready && styles.wellReady)} aria-hidden={!revealed}>
              {saving !== '' && <span className={cx(styles.saving, savingSize, revealed && styles.pop)}>{saving}</span>}
              {savingLabel !== '' && (
                <span className={cx(styles.savingLabel, revealed && styles.pop)}>{savingLabel}</span>
              )}
            </div>
            <canvas ref={coatRef} className={cx(styles.coat, coatGone && styles.coatGone)} aria-hidden="true" />
          </div>

          {title !== '' && (
            <h3 id={titleId} className={cx(styles.title, title.length > 44 && styles.titleLong)}>
              {title}
            </h3>
          )}

          <div className={styles.band}>
            {codeLabel !== '' && <p className={styles.codeLabel}>{codeLabel}</p>}
            {revealed ? (
              prize !== '' && (
                <p className={cx(styles.code, prize.length > 12 && styles.codeLong, styles.popLate)}>{prize}</p>
              )
            ) : (
              <p className={styles.codeHidden} aria-hidden="true">
                •••• •••
              </p>
            )}
            {revealed
              ? prizeNote !== '' && <p className={cx(styles.codeNote, styles.popLate)}>{prizeNote}</p>
              : hiddenNote !== '' && <p className={styles.codeNote}>{hiddenNote}</p>}
          </div>
        </div>

        <div className={styles.foot}>
          {detail !== '' && <p className={styles.detail}>{detail}</p>}
          <div className={styles.actions}>
            {!revealed && (
              <button
                type="button"
                className={styles.reveal}
                aria-disabled={phase === 'auto'}
                onClick={() => {
                  if (phase === 'idle') engineRef.current?.auto(true);
                }}
              >
                {revealLabel}
              </button>
            )}
            {prize !== '' && (
              <button type="button" ref={copyRef} className={styles.copy} disabled={!revealed} onClick={onCopy}>
                <span aria-live="polite">{copied ? copiedLabel : copyLabel}</span>
              </button>
            )}
          </div>
        </div>

        <canvas ref={fxRef} className={styles.fx} aria-hidden="true" />
        <span ref={coinRef} className={styles.coin} aria-hidden="true">
          <span className={styles.coinFlip}>
          <span className={styles.coinBody}>
          <span className={styles.coinFace}>
            <span className={styles.coinField} />
            <svg className={styles.coinArt} viewBox="0 0 100 100">
              <defs>
                <path id={`${coinId}-ring`} d="M50 50m-27 0a27 27 0 1 1 54 0a27 27 0 1 1-54 0" />
              </defs>
              {/* Lettering round the rim and a star in the middle, each struck in relief:
                  a light copy above, a dark copy below, the metal colour on top. */}
              {(
                [
                  ['#fff3c4', -0.9],
                  ['#7a4f0e', 1.1],
                  ['#d9a63c', 0],
                ] as const
              ).map(([fill, dy]) => (
                <g key={fill} fill={fill} transform={`translate(0 ${dy})`}>
                  <text fontSize="7.2" fontWeight="700" letterSpacing="0.9">
                    <textPath href={`#${coinId}-ring`} startOffset="0">
                      LUCKY · SCRATCH · PASS · MMXXVI ·
                    </textPath>
                  </text>
                  <path d="M12 2.6l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.6l-5.7 3.2 1.4-6.3-4.8-4.3 6.4-.7z" transform="translate(34.4 34.6) scale(1.3)" />
                </g>
              ))}
            </svg>
          </span>
          <span className={styles.coinShine} />
          </span>
          <span className={styles.arrowFace}>
            <svg className={styles.arrow} viewBox="-1.5 -1.5 15 22">
              <path
                d="M0 0v16.6l3.9-3.7 2.6 6.1 2.9-1.2-2.6-6h5.6z"
                fill="#111118"
                stroke="#ffffff"
                strokeWidth="1.3"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          </span>
        </span>
        <p className={styles.srOnly} role="status">
          {announce ? spoken : ''}
        </p>
      </div>
    </section>
  );
}
