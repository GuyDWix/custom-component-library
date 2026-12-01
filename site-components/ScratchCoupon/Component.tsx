import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export interface ScratchCouponProps {
  /** The offer line, set large. */
  title?: string;
  /** Small print beside the buttons. */
  detail?: string;
  /** What is under the coating: the code, or a short headline. */
  prize?: string;
  /** One line under the prize, also hidden until it is scratched. */
  prizeNote?: string;
  /** Optional picture shown under the coating, behind the prize. */
  image?: string;
  /** Description of the picture for screen readers. */
  imageAlt?: string;
  /** Label of the button that scratches the panel for the visitor. */
  revealLabel?: string;
  /** Label of the copy button. */
  copyLabel?: string;
  /** Label the copy button shows right after copying. */
  copiedLabel?: string;
  /** Share of the coating that must be scratched before the rest falls away (0.3 to 0.8). */
  revealAt?: number;
  /** Width of the scratching edge. */
  brushSize?: 'fine' | 'medium' | 'broad';
  className?: string;
}

type Phase = 'idle' | 'auto' | 'revealed';

interface Engine {
  down: (x: number, y: number, pressure: number) => void;
  move: (x: number, y: number, pressure: number) => void;
  up: () => void;
  key: (dx: number, dy: number) => void;
  auto: () => void;
  spec: (u: number) => void;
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

const BRUSH = { fine: 22, medium: 38, broad: 56 } as const;
const GRID_C = 64;
const GRID_R = 28;
const CRUMB_SHADES = ['#e6e9eb', '#cfd4d7', '#aab1b6', '#8b9399', '#f4f5f6'];
const PANEL_HELP =
  'Scratch-off panel. Drag across it to scratch, or use the arrow keys. Press Enter to have it scratched for you.';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function seeded(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Paints the silver coating: brushed base, speckle, printed guilloche. */
function buildFoil(W: number, H: number, s: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) return c;
  const rnd = seeded(11);

  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#d3d7da');
  base.addColorStop(0.16, '#b6bcc0');
  base.addColorStop(0.4, '#cbd0d3');
  base.addColorStop(0.62, '#a7aeb3');
  base.addColorStop(0.84, '#c3c8cc');
  base.addColorStop(1, '#afb5ba');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);

  // Brushed streaks: noise that is coherent along x, stretched wide.
  const layers: [number, number, number, GlobalCompositeOperation][] = [
    [36, 1, 0.55, 'overlay'],
    [150, 2, 0.4, 'soft-light'],
    [9, 1, 0.22, 'overlay'],
  ];
  for (const [div, rowPx, alpha, mode] of layers) {
    const nw = Math.max(2, Math.ceil(W / (div * s)));
    const nh = Math.max(2, Math.ceil(H / rowPx));
    const n = document.createElement('canvas');
    n.width = nw;
    n.height = nh;
    const nc = n.getContext('2d');
    if (!nc) continue;
    const img = nc.createImageData(nw, nh);
    for (let y = 0; y < nh; y++) {
      const row = rnd();
      for (let x = 0; x < nw; x++) {
        const v = Math.round((row * 0.6 + rnd() * 0.4) * 255);
        const i = (y * nw + x) * 4;
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    nc.putImageData(img, 0, 0);
    g.globalAlpha = alpha;
    g.globalCompositeOperation = mode;
    g.imageSmoothingEnabled = true;
    g.drawImage(n, 0, 0, W, H);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  // Fine speckle.
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 160;
  const tc = tile.getContext('2d');
  if (tc) {
    const img = tc.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const r = rnd();
      if (r < 0.11) {
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = Math.round(rnd() * 80);
      } else if (r < 0.22) {
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 20;
        img.data[i + 3] = Math.round(rnd() * 60);
      }
    }
    tc.putImageData(img, 0, 0);
    const pat = g.createPattern(tile, 'repeat');
    if (pat) {
      g.fillStyle = pat;
      g.fillRect(0, 0, W, H);
    }
  }

  // Printed guilloche ribbons.
  const ribbons = H / s > 300 ? 3 : 2;
  const hb = H / ribbons;
  const TAU = Math.PI * 2;
  const stepX = 3 * s;
  for (let r = 0; r < ribbons; r++) {
    const cy = (r + 0.5) * hb;
    const amp = hb * 0.36;
    const len = hb * 2.1;
    const K = 10;
    g.lineWidth = Math.max(1, 0.75 * s);
    for (let k = 0; k < K; k++) {
      g.strokeStyle = 'rgba(18, 56, 43, 0.3)';
      g.beginPath();
      for (let x = -stepX; x <= W + stepX; x += stepX) {
        const y = cy + amp * Math.sin((TAU * x) / len + (k * TAU) / K + r * 1.3);
        if (x < 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    for (let k = 0; k < 5; k++) {
      g.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      g.beginPath();
      for (let x = -stepX; x <= W + stepX; x += stepX) {
        const y = cy + amp * 0.42 * Math.sin((TAU * x) / (len * 0.5) + (k * TAU) / 5 + r);
        if (x < 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  // Ruled divisions between the ribbons and a printed keyline.
  g.strokeStyle = 'rgba(18, 56, 43, 0.34)';
  g.lineWidth = Math.max(1, 0.75 * s);
  for (let r = 1; r < ribbons; r++) {
    for (const off of [-2.5 * s, 2.5 * s]) {
      g.beginPath();
      g.moveTo(0, r * hb + off);
      g.lineTo(W, r * hb + off);
      g.stroke();
    }
  }
  g.strokeRect(8 * s, 8 * s, W - 16 * s, H - 16 * s);
  g.strokeStyle = 'rgba(18, 56, 43, 0.2)';
  g.strokeRect(12 * s, 12 * s, W - 24 * s, H - 24 * s);

  // Thickness: a lit top edge and a shaded lower edge.
  g.fillStyle = 'rgba(255, 255, 255, 0.55)';
  g.fillRect(0, 0, W, Math.max(1, s));
  g.fillStyle = 'rgba(20, 30, 34, 0.22)';
  g.fillRect(0, H - Math.max(1, s), W, Math.max(1, s));
  return c;
}

/** Rough scraper stamps. The first three leave thin residue lines along the stroke. */
function buildStamps(): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [];
  const S = 128;
  for (let n = 0; n < 5; n++) {
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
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
        const y = S / 2 + (Math.random() - 0.5) * R * 1.5;
        g.globalAlpha = 0.55 + Math.random() * 0.45;
        g.fillRect(0, y, S, 2.5 + Math.random() * 3.5);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    out.push(c);
  }
  return out;
}

export default function ScratchCoupon({
  title = 'A little something off your next order',
  detail = 'Scratch the silver panel to find your code. One code per customer, and it works on anything in the shop.',
  prize = 'FERNWOOD-25',
  prizeNote = '25% off. Enter this code at checkout within 30 days.',
  image = '',
  imageAlt = '',
  revealLabel = 'Reveal for me',
  copyLabel = 'Copy code',
  copiedLabel = 'Copied',
  revealAt = 0.55,
  brushSize = 'medium',
  className,
}: ScratchCouponProps) {
  const titleId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const stubRef = useRef<HTMLDivElement>(null);
  const coatRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const prizeRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLSpanElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const settingsRef = useRef({ revealAt, brushSize });
  const refocusRef = useRef(false);
  const panelFocusedRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [coatGone, setCoatGone] = useState(false);
  const [panelFocus, setPanelFocus] = useState(false);
  const [kbOn, setKbOn] = useState(false);
  const [copied, setCopied] = useState(false);
  const [announce, setAnnounce] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  settingsRef.current = { revealAt, brushSize };
  const revealed = phase === 'revealed';
  const showImage = image !== '' && !imageFailed;

  useEffect(() => {
    setImageFailed(false);
  }, [image]);

  useEffect(() => {
    if (!revealed) return;
    const active = document.activeElement;
    const held = refocusRef.current || panelFocusedRef.current || active === panelRef.current;
    if (held && copyRef.current) copyRef.current.focus();
    refocusRef.current = false;
    setAnnounce(true);
    const t = window.setTimeout(() => setAnnounce(false), 6000);
    return () => window.clearTimeout(t);
  }, [revealed]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    const card = cardRef.current;
    const panel = panelRef.current;
    const stub = stubRef.current;
    const coat = coatRef.current;
    const fx = fxRef.current;
    if (!card || !panel || !coat || !fx) return;
    const dctx = coat.getContext('2d');
    const fctx = fx.getContext('2d');
    if (!dctx || !fctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = motionQuery.matches;
    const onMotion = () => {
      reduced = motionQuery.matches;
    };
    motionQuery.addEventListener('change', onMotion);

    let dpr = 1;
    let pw = 0;
    let ph = 0;
    let cw = 0;
    let ch = 0;
    let ox = 0;
    let oy = 0;
    let foil: HTMLCanvasElement | null = null;
    let mask: HTMLCanvasElement | null = null;
    let tmp: HTMLCanvasElement | null = null;
    let snap: HTMLCanvasElement | null = null;
    const est = document.createElement('canvas');
    const ectx = est.getContext('2d', { willReadFrequently: true });
    const stamps = buildStamps();
    const grid = new Uint8Array(GRID_C * GRID_R);

    let state: 'idle' | 'revealing' | 'done' = 'idle';
    let raf = 0;
    let resizeRaf = 0;
    let dissolveTimer = 0;
    let last = 0;
    let inView = true;
    let dirty = true;
    let fxDirty = false;
    let specX = reduced ? 0.34 : -0.35;
    let specT = 0.34;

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
    let auto: { t0: number; dur: number; px: number; py: number; passes: number; e: number } | null = null;
    let plan: RevealPlan | null = null;
    const lift = { y: 16, v: 0, on: false, done: false };
    const crumbs: Crumb[] = [];
    const shards: Shard[] = [];

    const baseWidth = () => BRUSH[settingsRef.current.brushSize] * clamp(pw / 720, 0.8, 1.2);

    const applyLift = () => {
      const el = prizeRef.current;
      if (!el) return;
      el.style.transform = lift.done
        ? 'none'
        : `translate3d(0, ${lift.y.toFixed(2)}px, 0) scale(${(1 - lift.y * 0.0028).toFixed(4)})`;
    };

    const kick = () => {
      if (!raf && inView) raf = requestAnimationFrame(frame);
    };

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
      // Soft specular bands that travel with the pointer.
      const c = specX * W;
      const bw = Math.max(W * 0.17, 110 * dpr);
      const band = (centre: number, half: number, rgb: string, a: number, mode: GlobalCompositeOperation) => {
        const lg = t.createLinearGradient(centre - half, -half * 0.32, centre + half, half * 0.32);
        lg.addColorStop(0, `rgba(${rgb}, 0)`);
        lg.addColorStop(0.5, `rgba(${rgb}, ${a})`);
        lg.addColorStop(1, `rgba(${rgb}, 0)`);
        t.globalCompositeOperation = mode;
        t.fillStyle = lg;
        t.fillRect(0, 0, W, H);
      };
      band(c - W * 0.42, bw * 1.5, '74, 86, 92', 0.34, 'multiply');
      band(c, bw, '255, 255, 255', 0.6, 'screen');
      band(c + W * 0.2, bw * 0.34, '255, 255, 255', 0.26, 'screen');
      band(c + W * 0.5, bw * 1.3, '74, 86, 92', 0.2, 'multiply');
      t.globalCompositeOperation = 'destination-in';
      t.drawImage(mask, 0, 0);

      dctx.setTransform(1, 0, 0, 1, 0, 0);
      dctx.globalAlpha = 1;
      dctx.globalCompositeOperation = 'copy';
      dctx.drawImage(mask, 0, Math.round(1.5 * dpr));
      dctx.globalCompositeOperation = 'source-in';
      dctx.fillStyle = 'rgba(2, 14, 10, 0.45)';
      dctx.fillRect(0, 0, W, H);
      dctx.globalCompositeOperation = 'source-over';
      dctx.drawImage(tmp, 0, 0);
    };

    const measure = () => {
      resizeRaf = 0;
      const cr = card.getBoundingClientRect();
      const pr = panel.getBoundingClientRect();
      if (pr.width < 4 || pr.height < 4) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cw = cr.width;
      ch = cr.height;
      ox = pr.left - cr.left;
      oy = pr.top - cr.top;
      if (stub) card.style.setProperty('--notch-y', `${Math.round(stub.offsetTop)}px`);

      const fw = Math.max(1, Math.round(cw * dpr));
      const fh = Math.max(1, Math.round(ch * dpr));
      if (fx.width !== fw || fx.height !== fh) {
        fx.width = fw;
        fx.height = fh;
        fxDirty = true;
      }
      if (state !== 'done') {
        const W = Math.max(1, Math.round(pr.width * dpr));
        const H = Math.max(1, Math.round(pr.height * dpr));
        if (!mask || coat.width !== W || coat.height !== H) {
          pw = pr.width;
          ph = pr.height;
          coat.width = W;
          coat.height = H;
          foil = buildFoil(W, H, dpr);
          const next = document.createElement('canvas');
          next.width = W;
          next.height = H;
          const nc = next.getContext('2d');
          if (nc) {
            if (mask) nc.drawImage(mask, 0, 0, W, H);
            else {
              nc.fillStyle = '#fff';
              nc.fillRect(0, 0, W, H);
            }
          }
          mask = next;
          tmp = document.createElement('canvas');
          tmp.width = W;
          tmp.height = H;
          if (kx < 0) {
            kx = pw / 2;
            ky = ph / 2;
          }
          kx = clamp(kx, 8, pw - 8);
          ky = clamp(ky, 8, ph - 8);
          compose();
          dirty = false;
          setReady(true);
        }
      }
      kick();
    };

    const spawnCrumbs = (x: number, y: number, ang: number, w: number) => {
      if (reduced || crumbs.length > 300) return;
      const gx = Math.floor((x / pw) * GRID_C);
      const gy = Math.floor((y / ph) * GRID_R);
      if (gx < 0 || gy < 0 || gx >= GRID_C || gy >= GRID_R) return;
      const gi = gy * GRID_C + gx;
      if ((grid[gi] ?? 9) >= 2) return;
      grid[gi] = (grid[gi] ?? 0) + 1;
      const n = Math.random() < 0.45 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const sliver = Math.random() < 0.3;
        crumbs.push({
          x: ox + x + (Math.random() - 0.5) * w * 0.7,
          y: oy + y + (Math.random() - 0.5) * w * 0.7,
          vx: Math.cos(ang) * 55 + (Math.random() - 0.5) * 130,
          vy: Math.sin(ang) * 40 - 20 - Math.random() * 120,
          rot: Math.random() * 6.28,
          vr: (Math.random() - 0.5) * 14,
          w: sliver ? 3 + Math.random() * 4 : 1.2 + Math.random() * 1.8,
          h: sliver ? 0.9 + Math.random() * 0.6 : 1 + Math.random() * 1.6,
          shade: CRUMB_SHADES[Math.floor(Math.random() * CRUMB_SHADES.length)] ?? '#cfd4d7',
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
          const side = Math.random() < 0.5 ? -1 : 1;
          const off = w * (0.4 + Math.random() * 0.1) * side;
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

    const cleared = () => {
      if (!mask || !ectx) return 0;
      const ew = 96;
      const eh = clamp(Math.round((96 * ph) / Math.max(1, pw)), 12, 96);
      if (est.width !== ew || est.height !== eh) {
        est.width = ew;
        est.height = eh;
      }
      ectx.clearRect(0, 0, ew, eh);
      ectx.drawImage(mask, 0, 0, ew, eh);
      const data = ectx.getImageData(0, 0, ew, eh).data;
      let gone = 0;
      for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 255) < 110) gone++;
      return gone / (ew * eh);
    };

    const finishCoat = () => {
      state = 'done';
      mask = null;
      foil = null;
      tmp = null;
      setCoatGone(true);
    };

    const polyPath = (g: CanvasRenderingContext2D, pts: number[]) => {
      g.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        const x = pts[i] ?? 0;
        const y = pts[i + 1] ?? 0;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
    };

    const triggerReveal = () => {
      if (state !== 'idle') return;
      state = 'revealing';
      drawing = false;
      auto = null;
      if (reduced) {
        lift.done = true;
        applyLift();
        coat.style.opacity = '0';
        setPhase('revealed');
        dissolveTimer = window.setTimeout(finishCoat, 520);
        return;
      }
      // Irregular lattice of shards, shed nearest-first from the last scratch point.
      const cols = clamp(Math.round(pw / 150), 3, 7);
      const rows = clamp(Math.round(ph / 130), 2, 3);
      const cwid = pw / cols;
      const chei = ph / rows;
      const P = (r: number, c: number) => (r * (cols + 1) + c) * 2;
      const pts: number[] = [];
      for (let r = 0; r <= rows; r++) {
        for (let c = 0; c <= cols; c++) {
          let x = c * cwid;
          let y = r * chei;
          if (c > 0 && c < cols) x += (Math.random() - 0.5) * cwid * 0.6;
          if (r > 0 && r < rows) y += (Math.random() - 0.5) * chei * 0.6;
          pts.push(x, y);
        }
      }
      const hm: number[] = [];
      for (let r = 0; r <= rows; r++) {
        for (let c = 0; c < cols; c++) {
          const a = P(r, c);
          const b = P(r, c + 1);
          const inner = r > 0 && r < rows ? 1 : 0;
          hm.push(
            ((pts[a] ?? 0) + (pts[b] ?? 0)) / 2 + (Math.random() - 0.5) * cwid * 0.12,
            ((pts[a + 1] ?? 0) + (pts[b + 1] ?? 0)) / 2 + (Math.random() - 0.5) * chei * 0.24 * inner,
          );
        }
      }
      const vm: number[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c <= cols; c++) {
          const a = P(r, c);
          const b = P(r + 1, c);
          const inner = c > 0 && c < cols ? 1 : 0;
          vm.push(
            ((pts[a] ?? 0) + (pts[b] ?? 0)) / 2 + (Math.random() - 0.5) * cwid * 0.2 * inner,
            ((pts[a + 1] ?? 0) + (pts[b + 1] ?? 0)) / 2 + (Math.random() - 0.5) * chei * 0.12,
          );
        }
      }
      const at = (arr: number[], i: number): [number, number] => [arr[i] ?? 0, arr[i + 1] ?? 0];
      const ix = lx || pw / 2;
      const iy = ly || ph / 2;
      const cells: { d: number; poly: number[] }[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const poly = [
            ...at(pts, P(r, c)),
            ...at(hm, (r * cols + c) * 2),
            ...at(pts, P(r, c + 1)),
            ...at(vm, (r * (cols + 1) + c + 1) * 2),
            ...at(pts, P(r + 1, c + 1)),
            ...at(hm, ((r + 1) * cols + c) * 2),
            ...at(pts, P(r + 1, c)),
            ...at(vm, (r * (cols + 1) + c) * 2),
          ];
          const mx = (c + 0.5) * cwid;
          const my = (r + 0.5) * chei;
          cells.push({ d: Math.hypot(mx - ix, my - iy), poly });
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
          cells: cells.slice(g * third, (g + 1) * third).map((cell) => cell.poly),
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

    const autoPoint = (u: number, passes: number): [number, number] => {
      const f = clamp(u, 0, 1) * passes;
      const i = Math.min(passes - 1, Math.floor(f));
      const t = f - i;
      const e = t * t * (3 - 2 * t);
      const xa = pw * (0.07 + (0.86 * i) / passes);
      const xb = pw * (0.07 + (0.86 * (i + 1)) / passes);
      const ya = ph * (i % 2 ? 0.8 : 0.2);
      const yb = ph * (i % 2 ? 0.2 : 0.8);
      return [xa + (xb - xa) * t + Math.sin(u * 37) * pw * 0.006, ya + (yb - ya) * e + Math.sin(u * 53) * ph * 0.015];
    };

    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.034, (now - last) / 1000) : 1 / 60;
      last = now;
      let active = false;

      if (Math.abs(specT - specX) > 0.002) {
        specX += (specT - specX) * Math.min(1, dt * 5.5);
        dirty = true;
        active = true;
      }

      if (auto && state === 'idle') {
        const u = clamp((now - auto.t0) / auto.dur, 0, 1);
        const eased = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        const w = clamp(ph * 0.19, baseWidth() * 1.3, 96);
        // Sample the path finely so a slow frame still draws the zig-zag, not a chord across it.
        const target = clamp(eased, 0, 1);
        const steps = Math.max(1, Math.ceil((target - auto.e) * auto.passes * 16));
        const from = auto.e;
        for (let k = 1; k <= steps; k++) {
          const e = from + ((target - from) * k) / steps;
          const [x, y] = autoPoint(e, auto.passes);
          scratch(auto.px, auto.py, x, y, w * (0.92 + 0.12 * Math.sin(e * 61)));
          auto.px = x;
          auto.py = y;
        }
        auto.e = target;
        lx = auto.px;
        ly = auto.py;
        specT = clamp(auto.px / Math.max(1, pw), 0, 1);
        active = true;
        if (u >= 1) {
          auto = null;
          triggerReveal();
        } else check(false);
      }

      if (plan && mask) {
        const t = now - plan.t0;
        const m = mask.getContext('2d');
        let allFired = true;
        for (const group of plan.groups) {
          if (!group.cracked && t >= group.crackAt && m) {
            group.cracked = true;
            m.setTransform(dpr, 0, 0, dpr, 0, 0);
            m.globalCompositeOperation = 'destination-out';
            m.lineWidth = 1.5;
            m.lineJoin = 'round';
            for (const poly of group.cells) {
              polyPath(m, poly);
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
              snap = document.createElement('canvas');
              snap.width = tmp.width;
              snap.height = tmp.height;
              snap.getContext('2d')?.drawImage(tmp, 0, 0);
            }
            m.setTransform(dpr, 0, 0, dpr, 0, 0);
            m.globalCompositeOperation = 'destination-out';
            for (const poly of group.cells) {
              polyPath(m, poly);
              m.fill();
              m.stroke();
              let cx = 0;
              let cy = 0;
              for (let i = 0; i < poly.length; i += 2) {
                cx += poly[i] ?? 0;
                cy += poly[i + 1] ?? 0;
              }
              cx /= poly.length / 2;
              cy /= poly.length / 2;
              const dd = Math.hypot(cx - plan.ix, cy - plan.iy) || 1;
              shards.push({
                pts: poly,
                cx,
                cy,
                dx: 0,
                dy: 0,
                vx: ((cx - plan.ix) / dd) * 90 + (Math.random() - 0.5) * 60,
                vy: -70 - Math.random() * 90 + ((cy - plan.iy) / dd) * 30,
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
        if (!plan.lifted && t >= 330) {
          plan.lifted = true;
          lift.on = true;
          setPhase('revealed');
        }
        if (allFired) {
          compose();
          dirty = false;
          plan = null;
          finishCoat();
        }
        active = true;
      }

      if (lift.on && !lift.done) {
        const acc = -190 * lift.y - 11.5 * lift.v;
        lift.v += acc * dt;
        lift.y += lift.v * dt;
        if (!Number.isFinite(lift.y) || (Math.abs(lift.y) < 0.05 && Math.abs(lift.v) < 0.4)) lift.done = true;
        applyLift();
        active = true;
      }

      if (crumbs.length || shards.length || fxDirty) {
        fxDirty = false;
        fctx.setTransform(1, 0, 0, 1, 0, 0);
        fctx.globalAlpha = 1;
        fctx.clearRect(0, 0, fx.width, fx.height);
        for (let i = shards.length - 1; i >= 0; i--) {
          const sh = shards[i];
          if (!sh) continue;
          sh.age += dt;
          if (sh.age >= sh.life) {
            shards.splice(i, 1);
            continue;
          }
          sh.vy += 1900 * dt;
          sh.dx += sh.vx * dt;
          sh.dy += sh.vy * dt;
          sh.rot += sh.vr * dt;
          if (snap) {
            fctx.save();
            fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            fctx.globalAlpha = clamp(1 - Math.pow(sh.age / sh.life, 1.7), 0, 1);
            fctx.translate(ox + sh.cx + sh.dx, oy + sh.cy + sh.dy);
            fctx.rotate(sh.rot);
            fctx.translate(-sh.cx, -sh.cy);
            polyPath(fctx, sh.pts);
            fctx.clip();
            fctx.drawImage(snap, 0, 0, pw, ph);
            fctx.restore();
          }
        }
        const floor = ch - 2.5;
        for (let i = crumbs.length - 1; i >= 0; i--) {
          const p = crumbs[i];
          if (!p) continue;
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
          const cs = Math.cos(p.rot) * dpr;
          const sn = Math.sin(p.rot) * dpr;
          fctx.setTransform(cs, sn, -sn, cs, p.x * dpr, p.y * dpr);
          fctx.globalAlpha = clamp((p.life - p.age) / 0.5, 0, 1);
          fctx.fillStyle = p.shade;
          fctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        if (crumbs.length || shards.length) active = true;
      }

      if (dirty && state !== 'done') {
        compose();
        dirty = false;
      }
      if (active && inView) raf = requestAnimationFrame(frame);
      else last = 0;
    };

    engineRef.current = {
      down: (x, y, pressure) => {
        if (state !== 'idle' || auto) return;
        drawing = true;
        lx = x;
        ly = y;
        lt = performance.now();
        stampIdx = Math.floor(Math.random() * 3);
        wCur = baseWidth() * (pressure > 0 && pressure !== 0.5 ? 0.75 + pressure * 0.6 : 1);
        scratch(x, y, x, y, wCur);
        kick();
      },
      move: (x, y, pressure) => {
        if (!drawing || state !== 'idle') return;
        const now = performance.now();
        const dist = Math.hypot(x - lx, y - ly);
        if (dist < 0.75) return;
        const speed = dist / Math.max(1, now - lt);
        const press = pressure > 0 && pressure !== 0.5 ? 0.75 + pressure * 0.6 : 1;
        const target = baseWidth() * press * clamp(1.2 - speed * 0.14, 0.8, 1.2);
        wCur += (target - wCur) * 0.3;
        scratch(lx, ly, x, y, wCur);
        lx = x;
        ly = y;
        lt = now;
        check(false);
        kick();
      },
      up: () => {
        if (!drawing) return;
        drawing = false;
        check(true);
      },
      key: (dx, dy) => {
        if (state !== 'idle' || auto || pw < 4) return;
        const step = Math.max(14, baseWidth() * 0.55);
        const nx = clamp(kx + dx * step, 10, pw - 10);
        const ny = clamp(ky + dy * step, 10, ph - 10);
        stampIdx = 0;
        scratch(kx, ky, nx, ny, baseWidth() * 1.15);
        kx = nx;
        ky = ny;
        lx = nx;
        ly = ny;
        specT = clamp(nx / pw, 0, 1);
        if (cursorRef.current) cursorRef.current.style.transform = `translate3d(${nx}px, ${ny}px, 0)`;
        check(true);
        kick();
      },
      auto: () => {
        if (state !== 'idle' || auto || pw < 4) return;
        if (reduced) {
          setPhase('auto');
          triggerReveal();
          return;
        }
        const passes = clamp(Math.round((pw / Math.max(1, ph)) * 2.4), 4, 8);
        const [sx, sy] = autoPoint(0, passes);
        drawing = false;
        stampIdx = Math.floor(Math.random() * 3);
        auto = { t0: performance.now(), dur: 1050 + passes * 130, px: sx, py: sy, passes, e: 0 };
        setPhase('auto');
        kick();
      },
      spec: (u) => {
        if (state === 'done') return;
        specT = clamp(u, 0, 1);
        kick();
      },
    };

    applyLift();
    if (cursorRef.current) cursorRef.current.style.transform = 'translate3d(-40px, -40px, 0)';

    const ro = new ResizeObserver(() => {
      if (!resizeRaf) resizeRaf = requestAnimationFrame(measure);
    });
    ro.observe(card);
    ro.observe(panel);
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) inView = entry.isIntersecting;
      if (inView) kick();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
        last = 0;
      }
    });
    io.observe(card);
    measure();
    if (cursorRef.current && kx >= 0) cursorRef.current.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;

    return () => {
      engineRef.current = null;
      motionQuery.removeEventListener('change', onMotion);
      ro.disconnect();
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      window.clearTimeout(dissolveTimer);
    };
  }, []);

  const local = (e: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety */
    }
    const [x, y] = local(e);
    setKbOn(false);
    engineRef.current?.down(x, y, e.pointerType === 'mouse' ? 0 : e.pressure);
  };

  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const [x, y] = local(e);
    engineRef.current?.move(x, y, e.pointerType === 'mouse' ? 0 : e.pressure);
  };

  const onCardMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width > 0) engineRef.current?.spec((e.clientX - r.left) / r.width);
  };

  const startAuto = (fromButton: boolean) => {
    if (phase !== 'idle') return;
    refocusRef.current = fromButton;
    engineRef.current?.auto();
  };

  const onPanelKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (phase === 'revealed') return;
    const dir: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const d = dir[e.key];
    if (d) {
      e.preventDefault();
      setKbOn(true);
      engineRef.current?.key(d[0], d[1]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      startAuto(false);
    }
  };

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
        copyRef.current?.focus();
      } catch {
        ok = false;
      }
    }
    if (ok) setCopied(true);
  };

  const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

  return (
    <section className={cx(styles.root, className)} aria-labelledby={title ? titleId : undefined}>
      <div className={styles.card} ref={cardRef} onPointerMove={onCardMove}>
        {title !== '' && (
          <h3 id={titleId} className={cx(styles.title, title.length > 30 && styles.titleLong)}>
            {title}
          </h3>
        )}

        <div
          ref={panelRef}
          className={styles.panel}
          tabIndex={revealed ? undefined : 0}
          role={revealed ? undefined : 'application'}
          aria-label={revealed ? undefined : PANEL_HELP}
          onKeyDown={onPanelKey}
          onFocus={(e) => {
            panelFocusedRef.current = true;
            setPanelFocus(e.currentTarget.matches(':focus-visible'));
          }}
          onBlur={() => {
            panelFocusedRef.current = false;
            setPanelFocus(false);
            setKbOn(false);
          }}
        >
          <div className={cx(styles.well, ready && styles.wellReady)} aria-hidden={!revealed}>
            {showImage && (
              <img
                className={styles.image}
                src={image}
                alt={imageAlt}
                draggable={false}
                onError={() => setImageFailed(true)}
              />
            )}
            {showImage && <span className={styles.scrim} />}
            <div className={styles.prize} ref={prizeRef}>
              {prize !== '' && (
                <p className={cx(styles.prizeText, prize.length > 12 && styles.prizeTextLong, revealed && styles.prizeTextOpen)}>
                  {prize}
                </p>
              )}
              {prizeNote !== '' && <p className={styles.prizeNote}>{prizeNote}</p>}
            </div>
          </div>
          <canvas
            ref={coatRef}
            className={cx(styles.coat, coatGone && styles.coatGone)}
            aria-hidden="true"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={() => engineRef.current?.up()}
            onPointerCancel={() => engineRef.current?.up()}
          />
          <span ref={cursorRef} className={cx(styles.cursor, kbOn && phase === 'idle' && styles.cursorOn)} aria-hidden="true" />
          <span className={cx(styles.focusFrame, panelFocus && !revealed && styles.focusFrameOn)} aria-hidden="true" />
          <span className={cx(styles.ring, revealed && styles.ringOn)} aria-hidden="true" />
        </div>

        <div className={styles.stub} ref={stubRef}>
          {detail !== '' && <p className={styles.detail}>{detail}</p>}
          <div className={styles.actions}>
            {!revealed && (
              <button
                type="button"
                className={styles.reveal}
                aria-disabled={phase === 'auto'}
                onClick={() => startAuto(true)}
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

        <p className={styles.srOnly} role="status">
          {announce ? [prize, prizeNote].filter(Boolean).join('. ') : ''}
        </p>
        <canvas ref={fxRef} className={styles.fx} aria-hidden="true" />
      </div>
    </section>
  );
}
