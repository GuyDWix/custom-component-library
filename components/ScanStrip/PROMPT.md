Create a custom element called "Scan Strip". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: cards (photo, alt text, spec title, spec lines), particle density, scroll speed, scroll direction. Add other settings if they help.

The site owner must be able to select and style each of these separately: photo, photo number tag, spec sheet, product title, spec lines, pause button.

```tsx
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, MutableRefObject, RefObject, KeyboardEvent, PointerEvent, WheelEvent } from 'react';
import styles from './Component.module.css';

export interface ScanStripCard {
  image: string;
  imageAlt: string;
  twinTitle: string;
  twinLines: string[];
}

export interface ScanStripProps {
  cards?: ScanStripCard[];
  speed?: number;
  direction?: 'left' | 'right';
  particles?: number;
  className?: string;
}

export const defaultCards: ScanStripCard[] = [
  {
    image: 'https://static.wixstatic.com/media/11062b_45f1964719144628a288fe266b80a526~mv2.jpeg/v1/fill/w_640,h_800,al_c,q_85,enc_auto/11062b_45f1964719144628a288fe266b80a526~mv2.jpeg',
    imageAlt: 'Peach fitness band with a black screen on a grey background',
    twinTitle: 'Pulse Band',
    twinLines: ['AMOLED 1.6 in display', 'Battery 14 days', 'Water resistance 50 m', 'Weight 27 g'],
  },
  {
    image: 'https://static.wixstatic.com/media/11062b_6c962b3bfd6a447c9c4ce95609f88dfe~mv2.jpg/v1/fill/w_640,h_800,al_c,q_85,enc_auto/11062b_6c962b3bfd6a447c9c4ce95609f88dfe~mv2.jpg',
    imageAlt: 'Orange, tan and brown puffer jacket laid flat',
    twinTitle: 'Trail Puffer',
    twinLines: ['Recycled ripstop shell', '650-fill down', 'Weight 720 g', 'Packs into its own pocket'],
  },
  {
    image: 'https://static.wixstatic.com/media/11062b_8296ca498b8042a886fb3397d8197e18~mv2.jpg/v1/fill/w_640,h_800,al_c,q_85,enc_auto/11062b_8296ca498b8042a886fb3397d8197e18~mv2.jpg',
    imageAlt: 'Orange water bottle floating on a pale blue background',
    twinTitle: 'Daily Bottle',
    twinLines: ['Double-wall steel', 'Volume 500 ml', 'Cold 24 h, hot 12 h', 'Leak-proof cap'],
  },
  {
    image: 'https://static.wixstatic.com/media/11062b_9c9bb203cd78431a8d3e8c7e5eab54f0~mv2.jpeg/v1/fill/w_640,h_800,al_c,q_85,enc_auto/11062b_9c9bb203cd78431a8d3e8c7e5eab54f0~mv2.jpeg',
    imageAlt: 'Close-up of black sport sunglasses with a green lens',
    twinTitle: 'Shield Sport',
    twinLines: ['Polarised wraparound lens', 'UV400 protection', 'Weight 28 g', 'Rubber nose grips'],
  },
  {
    image: 'https://static.wixstatic.com/media/11062b_a9adc0b443714a4db28360c1adc71695~mv2.jpg/v1/fill/w_640,h_800,al_c,q_85,enc_auto/11062b_a9adc0b443714a4db28360c1adc71695~mv2.jpg',
    imageAlt: 'Smartwatch with a lime screen and a grey strap',
    twinTitle: 'Halo Watch',
    twinLines: ['Case 41 mm aluminium', 'Battery 7 days', 'Water resistance 50 m', 'Silicone quick-release strap'],
  },
];

const FRICTION = 0.95;
const BEAM_HALF = 0;
const MAX_VELOCITY = 2400;

type Rgb = [number, number, number];
type Edge = { x: number; g: number };
type Dust = { x: number; y: number; vx: number; vy: number; r: number; a: number; life: number; decay: number; t: number; tw: number; amb: boolean };

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const mixWhite = (c: Rgb, k: number): Rgb => [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k];
const rgba = (c: Rgb, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

function parseColor(ctx: CanvasRenderingContext2D, css: string): Rgb {
  ctx.fillStyle = '#ff5b2e';
  ctx.fillStyle = css;
  const v = String(ctx.fillStyle);
  if (v.startsWith('#')) return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
  const m = v.match(/[\d.]+/g);
  return m ? [+m[0], +m[1], +m[2]] : [255, 91, 46];
}

const noise = (i: number, seed: number) => {
  const v = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
};

const gauss = (d: number, k = 4) => (Math.exp(-d * d * k) - Math.exp(-k)) / (1 - Math.exp(-k));

function makeSprite(c: Rgb): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const g = cv.getContext('2d');
  if (!g) return cv;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  const hot = mixWhite(c, 0.7);
  for (let i = 0; i <= 10; i++) {
    const d = i / 10;
    grad.addColorStop(d, rgba(i < 4 ? hot : c, gauss(d, 3.2)));
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return cv;
}

const WOBBLE_MS = 88;
const hash01 = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const valueNoise = (y: number, seed: number) => {
  const i = Math.floor(y);
  const f = y - i;
  const u = f * f * (3 - 2 * f);
  return hash01(i + seed * 91.3) * (1 - u) + hash01(i + 1 + seed * 91.3) * u;
};

function useBeamLayer(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  st: MutableRefObject<{ vel: number; scanning: boolean; edges: Edge[]; cardW: number }>,
  opts: { active: boolean; density: number; baseSpeed: number; side: 1 | -1 },
) {
  const { active, density, baseSpeed, side } = opts;
  useEffect(() => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const col = parseColor(ctx, getComputedStyle(cv).getPropertyValue('--accent'));
    const light = mixWhite(col, 0.6);
    const sprite = makeSprite(col);
    const cool = [col[0] + (110 - col[0]) * 0.75, col[1] + (150 - col[1]) * 0.75, col[2] + (255 - col[2]) * 0.75] as Rgb;
    const warm = mixWhite(col, 0.45);
    const pool: Dust[] = [];
    let w = 0;
    let h = 0;
    let band = 0;
    let glow = 1.5;
    let acc = 0;
    let scan = 0;
    let raf = 0;

    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = cv.clientWidth;
      h = cv.clientHeight;
      band = Math.max(0, (h - (cv.parentElement?.clientHeight ?? h)) / 2);
      cv.width = Math.max(1, Math.round(w * dpr));
      cv.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    type Layer = { half: number; alpha: number; widen: number; core?: boolean; img?: HTMLCanvasElement };
    const layers: Layer[] = [
      { half: 56, alpha: 0.06, widen: 0.9 },
      { half: 22, alpha: 0.12, widen: 0.7 },
      { half: 5, alpha: 0.22, widen: 0.3 },
      { half: 1.3, alpha: 1, widen: 0.1, core: true },
    ];
    const smooth = (e: number) => e * e * (3 - 2 * e);
    const buildLayers = () => {
      const dpr = cv.width / Math.max(1, w);
      const pad = Math.max(1, ((cv.parentElement?.clientHeight ?? h) - h) / -2) * dpr;
      layers.forEach((L) => {
        const img = document.createElement('canvas');
        img.width = Math.max(2, Math.ceil(L.half * 2 * dpr));
        img.height = cv.height;
        const g = img.getContext('2d');
        if (!g) return;
        const cx = img.width / 2;
        const c = L.core ? light : col;
        for (let y = 0; y < img.height; y += 3) {
          const e = clamp(Math.min(y, img.height - 1 - y) / pad, 0, 1);
          const fade = smooth(e);
          const half = cx * Math.max(0.04, Math.pow(e, 0.8));
          const grad = g.createLinearGradient(cx - half, 0, cx + half, 0);
          for (let i = 0; i <= 12; i++) {
            const t = i / 12;
            const a = gauss(Math.abs(t * 2 - 1), L.core ? 6 : 4.2) * fade;
            grad.addColorStop(t, L.core ? `rgba(255,255,255,${a})` : rgba(c, a));
          }
          g.fillStyle = grad;
          g.fillRect(cx - half, y, half * 2, 3);
        }
        L.img = img;
      });
    };

    const drawBeam = (t: number, scan: number) => {
      const x = w / 2;
      const flick = 1 + Math.sin(t * 0.021) * 0.04 + Math.sin(t * 0.0073 + 1.3) * 0.05 + (Math.random() - 0.5) * 0.05;
      const k = glow * flick;
      ctx.globalCompositeOperation = 'lighter';
      layers.forEach((L) => {
        if (!L.img) return;
        const lw = L.half * 2 * (1 + L.widen * scan);
        ctx.globalAlpha = clamp(L.alpha * k * (L.core ? 1 : 0.6 + 0.4 * scan + (L === layers[0] ? scan : 0)), 0, 1);
        ctx.drawImage(L.img, x - lw / 2, 0, lw, h);
      });
      ctx.globalAlpha = 1;
    };

    const wobbleLight = mixWhite(col, 0.55);
    const drawWobble = (t: number) => {
      const lo = 110;
      const hi = h - 110;
      const tt = t / WOBBLE_MS;
      const x = w / 2;
      ctx.globalCompositeOperation = 'lighter';
      ([-1, 1] as const).forEach((side) => {
        let y = lo;
        let n = 0;
        while (y < hi) {
          const r = (i: number) => hash01(side * 3.7 + n * 5.1 + i);
          const len = Math.min(5 + r(0) * 9, hi - y);
          const live = clamp((valueNoise(tt + n * 2.3, side + 5) - 0.3) / 0.7, 0, 1);
          n++;
          if (live > 0) {
            const fade = smooth(clamp(Math.min(y - lo, hi - y) / 60, 0, 1));
            const amp = (0.69 + r(2) * 1.61) * smooth(live);
            ctx.beginPath();
            for (let i = 0; i <= 3; i++) {
              const d = i / 3;
              const jit = i && i < 3 ? (valueNoise(tt * 1.3 + n * 4.1 + i, side + 9) - 0.5) * 0.92 : 0;
              const px = x + side * (0.8 + Math.sin(Math.PI * d) * amp + jit);
              if (i) ctx.lineTo(px, y + d * len);
              else ctx.moveTo(px, y);
            }
            ([[2, 0.092, col], [1, 0.37, wobbleLight]] as const).forEach(([lw, a, c]) => {
              ctx.lineWidth = lw;
              ctx.strokeStyle = rgba(c, 1);
              ctx.globalAlpha = a * fade * live;
              ctx.stroke();
            });
          }
          y += len;
        }
      });
      ctx.globalAlpha = 1;
    };

    const cardPath = (x: number, y: number, cw: number, ch: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + cw, y, x + cw, y + ch, r);
      ctx.arcTo(x + cw, y + ch, x, y + ch, r);
      ctx.arcTo(x, y + ch, x, y, r);
      ctx.arcTo(x, y, x + cw, y, r);
      ctx.closePath();
    };

    const drawEdges = (t: number) => {
      const { edges, cardW: cw } = st.current;
      if (!edges?.length || cw <= 0) return;
      const bx = w / 2;
      const out = -side;
      const top = band;
      const ch = h - band * 2;
      const r = 14;
      const seed = Math.floor(t / 55);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      edges.forEach((e) => {
        ctx.save();
        ctx.beginPath();
        if (out < 0) ctx.rect(e.x - 20, 0, bx - e.x + 21.5, h);
        else ctx.rect(bx - 1.5, 0, e.x + cw + 21.5 - bx, h);
        ctx.clip();
        const reach = cw * 1.1;
        const grad = ctx.createLinearGradient(bx, 0, bx + out * reach, 0);
        grad.addColorStop(0, rgba(warm, 0.8));
        grad.addColorStop(0.12, rgba(warm, 0.9));
        grad.addColorStop(0.28, rgba(col, 0.9));
        grad.addColorStop(0.6, rgba(cool, 0.7));
        grad.addColorStop(1, rgba(cool, 0));
        ctx.strokeStyle = grad;
        cardPath(e.x, top, cw, ch, r);
        [
          [12, 0.14],
          [4.5, 0.38],
          [1.6, 1],
        ].forEach(([lw, a]) => {
          ctx.lineWidth = lw;
          ctx.globalAlpha = a * e.g;
          ctx.stroke();
        });
        const inside = bx > e.x + r && bx < e.x + cw - r;
        if (inside && t > 0) {
          const far = out < 0 ? e.x + r : e.x + cw - r;
          const len = Math.min(Math.abs(bx - far), cw * 0.4);
          const steps = Math.max(2, Math.round(len / 5));
          [top, top + ch].forEach((y, k) => {
            ctx.beginPath();
            for (let i = 0; i <= steps; i++) {
              const d = i / steps;
              const amp = 3.2 * Math.min(1, d / 0.28) * Math.pow(1 - d, 1.6);
              const px = bx + out * d * len;
              const py = y + noise(i + k * 97, seed) * amp;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            const zg = ctx.createLinearGradient(bx, 0, bx + out * len, 0);
            zg.addColorStop(0, rgba(warm, 0.55));
            zg.addColorStop(0.25, 'rgba(255,255,255,0.75)');
            zg.addColorStop(0.45, rgba(warm, 0.8));
            zg.addColorStop(1, rgba(cool, 0));
            ctx.strokeStyle = zg;
            ctx.lineWidth = 3;
            ctx.globalAlpha = 0.3 * e.g;
            ctx.stroke();
            ctx.lineWidth = 1;
            ctx.globalAlpha = 0.9 * e.g;
            ctx.stroke();
          });
        }
        ctx.restore();
      });
      ctx.globalAlpha = 1;
    };

    const spawn = (amb: boolean, scan: number, boost: number) => {
      const x = w / 2;
      pool.push(
        amb
          ? { x: x + side * rand(20, w * 0.35), y: rand(band, h - band), vx: -side * rand(0.08, 0.35), vy: rand(-0.06, 0.06), r: rand(0.7, 1.4), a: rand(0.12, 0.35), life: 1, decay: rand(0.004, 0.01), t: 0, tw: rand(0.02, 0.06), amb }
          : { x: x + rand(-1.5, 1.5), y: rand(band, h - band), vx: side * rand(0.3, 1.6) * boost * (1 + scan * 0.6), vy: rand(-0.2, 0.2), r: (0.7 + Math.pow(Math.random(), 3.5) * 3.2) * (1 + scan * 0.3), a: rand(0.35, 1), life: 1, decay: rand(0.008, 0.03) * (2 - scan * 0.5), t: 0, tw: rand(0.03, 0.09), amb },
      );
    };

    const frame = (now: number, dt: number) => {
      const scanTarget = st.current.scanning ? 1 : 0;
      scan += (scanTarget - scan) * Math.min(1, dt * 3);
      glow = 1.5;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, w, h);
      drawEdges(now);
      drawBeam(now, 1);
      drawWobble(now);
      if (density <= 0) return;
      const boost = 1 + clamp(Math.abs(st.current.vel) / baseSpeed - 1, 0, 3) * 0.5;
      const cap = Math.round((80 + density * 12) * (1 + scan * 2.2));
      acc += (0.8 + density * 0.05) * (1 + scan * 2.5) * boost * dt * 60;
      while (acc >= 1) {
        acc -= 1;
        if (pool.length < cap) spawn(false, scan, boost);
      }
      const ambCount = pool.reduce((n, p) => n + (p.amb ? 1 : 0), 0);
      if (ambCount < density * 0.5 && Math.random() < 0.3) spawn(true, scan, 1);
      ctx.globalCompositeOperation = 'source-over';
      const bx = w / 2;
      const fz = Math.max(12, band * 0.5);
      const f = dt * 60;
      for (let i = pool.length - 1; i >= 0; i--) {
        const p = pool[i];
        p.x += p.vx * f;
        p.y += p.vy * f;
        p.t += f;
        p.life -= p.decay * f;
        if (p.life <= 0 || p.x < -10 || p.x > w + 10 || (p.amb && (p.x - bx) * side < 0)) {
          pool[i] = pool[pool.length - 1];
          pool.pop();
          continue;
        }
        const edge = Math.min(1, (p.y - band + fz) / fz, (h - band - p.y + fz) / fz);
        const a = (p.a * p.life + Math.sin(p.t * p.tw) * 0.15) * Math.max(0, edge);
        if (a <= 0.01) continue;
        ctx.globalAlpha = Math.min(1, a);
        ctx.drawImage(sprite, p.x - p.r * 1.5, p.y - p.r * 1.5, p.r * 3, p.r * 3);
      }
      ctx.globalAlpha = 1;
    };

    size();
    buildLayers();
    let lastW = cv.clientWidth;
    let lastH = cv.clientHeight;
    let rebuild = 0;
    const ro = new ResizeObserver(() => {
      if (cv.clientWidth === lastW && cv.clientHeight === lastH) return;
      lastW = cv.clientWidth;
      lastH = cv.clientHeight;
      cancelAnimationFrame(rebuild);
      rebuild = requestAnimationFrame(() => {
        size();
        buildLayers();
        if (!active) frame(0, 0.016);
      });
    });
    ro.observe(cv);

    if (active) {
      let last = performance.now();
      const loop = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        frame(now, dt);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    } else {
      st.current.scanning = false;
      frame(0, 0.016);
    }
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(rebuild);
      ro.disconnect();
    };
  }, [canvasRef, st, active, density, baseSpeed, side]);
}

const pad = (n: number) => String(n).padStart(2, '0');

type Item = { key: string; i: number; hidden: boolean };

export default function ScanStrip({
  cards = defaultCards,
  speed = 70,
  direction = 'left',
  particles = 60,
  className,
}: ScanStripProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cardEls = useRef<(HTMLDivElement | null)[]>([]);
  const glowVals = useRef<number[]>([]);
  const lastPaint = useRef(0);
  const [reduced, setReduced] = useState(false);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(true);
  const [dims, setDims] = useState({ w: 0, card: 280, gap: 28 });
  const st = useRef({ pos: 0, vel: 0, drag: false, lastX: 0, lastT: 0, mv: 0, step: 0, scanned: new Set<number>(), scanning: false, edges: [] as Edge[], cardW: 0 });

  const stride = dims.card + dims.gap;
  const loop = Math.max(1, cards.length) * stride;
  const copies = reduced ? 1 : Math.max(1, Math.ceil((dims.w + stride) / loop) + 1);
  const items: Item[] = [];
  for (let c = 0; c < copies; c++) cards.forEach((_, i) => items.push({ key: `${c}-${i}`, i, hidden: c > 0 }));
  const dir = direction === 'right' ? 1 : -1;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const card = Math.round(Math.min(300, Math.max(190, w * 0.62)));
      setDims((d) => (d.w === w && d.card === card ? d : { w, card, gap: Math.round(card * 0.1) }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const paint = useCallback(() => {
    const s = st.current;
    const { w, card } = dims;
    const beamX = w / 2;
    const total = loop * copies;
    s.pos = ((s.pos % total) + total) % total;
    let scanning = false;
    const edges: Edge[] = [];
    const now = performance.now();
    const dt = lastPaint.current ? Math.min(0.1, (now - lastPaint.current) / 1000) : 0;
    lastPaint.current = now;
    items.forEach((it, n) => {
      const el = cardEls.current[n];
      if (!el) return;
      let x = s.pos + n * stride - stride;
      x = ((x % total) + total) % total - stride;
      el.style.transform = `translate3d(${x.toFixed(2)}px,0,0)`;
      if (reduced) return;
      const left = Math.max(0, Math.min(card, beamX - BEAM_HALF - x));
      const right = Math.max(0, Math.min(card, beamX + BEAM_HALF - x));
      el.style.setProperty('--cut-l', `${((left / card) * 100).toFixed(2)}%`);
      el.style.setProperty('--cut-r', `${((right / card) * 100).toFixed(2)}%`);
      const crossing = left > 0 && left < card;
      if (crossing) scanning = true;
      const g = glowVals.current[n] ?? 0;
      const next = crossing ? Math.min(1, g + dt / 0.35) : Math.max(0, g - dt / 1.8);
      glowVals.current[n] = next;
      if (next !== g) el.style.setProperty('--glow', next.toFixed(3));
      if (next > 0.01) edges.push({ x, g: next });
    });
    s.scanning = scanning;
    s.edges = edges;
    s.cardW = card;
  }, [dims, items.length, loop, copies, reduced, stride]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (reduced || paused || !inView || !dims.w) {
      paint();
      return;
    }
    const s = st.current;
    if (!s.vel) s.vel = speed;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!s.drag) {
        if (s.vel > speed) s.vel = Math.max(speed, s.vel * Math.pow(FRICTION, dt * 60));
        else s.vel = speed;
        s.pos += s.vel * dir * dt;
      }
      if (s.step) {
        const d = s.step * Math.min(1, dt * 9);
        s.pos += d;
        s.step -= d;
        if (Math.abs(s.step) < 0.3) s.step = 0;
      }
      paint();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduced, paused, inView, dims.w, speed, dir, paint]);

  useBeamLayer(canvasRef, st, { active: !reduced && !paused && inView && dims.w > 0, density: reduced ? 0 : clamp(particles, 0, 100), baseSpeed: Math.max(1, speed), side: dir === -1 ? 1 : -1 });

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const s = st.current;
    s.drag = true;
    s.lastX = e.clientX;
    s.lastT = performance.now();
    s.mv = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = st.current;
    if (!s.drag) return;
    const now = performance.now();
    const dx = e.clientX - s.lastX;
    const dt = Math.max(1, now - s.lastT) / 1000;
    s.mv = s.mv * 0.6 + (dx / dt) * 0.4;
    s.pos += dx;
    s.lastX = e.clientX;
    s.lastT = now;
    if (reduced || paused) paint();
  };
  const onUp = () => {
    const s = st.current;
    if (!s.drag) return;
    s.drag = false;
    if (Math.abs(s.mv) > speed) s.vel = Math.min(MAX_VELOCITY, Math.abs(s.mv));
  };
  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    st.current.pos -= clamp(e.deltaX, -40, 40);
    if (reduced || paused) paint();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const d = (e.key === 'ArrowLeft' ? -1 : 1) * stride;
    if (reduced || paused) {
      st.current.pos += d;
      paint();
    } else st.current.step += d;
  };

  const style = { '--ss-card': `${dims.card}px` } as CSSProperties;

  return (
    <div ref={rootRef} className={`${styles.root} ${reduced ? styles.reduced : dir === 1 ? styles.flip : ''} ${className ?? ''}`} style={style}>
      <div
        className={styles.viewport}
        role="region"
        aria-roledescription="carousel"
        aria-label="Product strip. Left and right arrow keys move the strip."
        tabIndex={0}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={onWheel}
        onKeyDown={onKey}
      >
        <canvas ref={canvasRef} className={styles.beamCanvas} aria-hidden="true" />
        {items.map((it, n) => {
          const c = cards[it.i];
          return (
            <div
              key={it.key}
              ref={(el) => {
                cardEls.current[n] = el;
              }}
              className={styles.card}
              aria-hidden={it.hidden || undefined}
              tabIndex={reduced && !it.hidden ? 0 : undefined}
              role={it.hidden ? undefined : 'group'}
              aria-roledescription={it.hidden ? undefined : 'slide'}
              aria-label={it.hidden ? undefined : `${it.i + 1} of ${cards.length}: ${c.twinTitle}`}
            >
              <div className={styles.photo}>
                <span className={styles.placeholder} aria-hidden="true">
                  {c.twinTitle}
                </span>
                {c.image ? (
                  <img
                    className={styles.img}
                    src={c.image}
                    alt={c.imageAlt}
                    draggable={false}
                    onError={(e) => {
                      e.currentTarget.style.visibility = 'hidden';
                    }}
                  />
                ) : null}
                <span className={styles.tag}>{pad(it.i + 1)}</span>
              </div>
              <div className={styles.twin}>
                <span className={styles.corner} aria-hidden="true" />
                <p className={styles.twinIdx}>{`FIG. ${pad(it.i + 1)}`}</p>
                <h3 className={styles.twinTitle}>{c.twinTitle}</h3>
                <ul className={styles.lines}>
                  {c.twinLines.map((l, k) => (
                    <li key={k} className={styles.line}>
                      <span className={styles.lineNo} aria-hidden="true">
                        {pad(k + 1)}
                      </span>
                      {l}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })}
      </div>
      {!reduced && (
        <button type="button" className={styles.pause} onClick={() => setPaused((p) => !p)} aria-pressed={paused} aria-label={paused ? 'Resume scrolling' : 'Pause scrolling'}>
          <span className={paused ? styles.play : styles.bars} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
```

```css
.root {
  --accent: #ff7ac0;
  --ss-card: 280px;
  --ss-font-display: 'Bricolage Grotesque', 'Helvetica Neue', Arial, system-ui, sans-serif;
  --ss-font-mono: 'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace;

  position: relative;
  box-sizing: border-box;
  inline-size: 100%;
  overflow: clip;
  border-radius: 24px;
  isolation: isolate;
  background: #121410;
  padding-block: 96px;
}

.root::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: radial-gradient(70% 90% at 50% 50%, color-mix(in srgb, var(--accent) 9%, transparent), transparent 70%);
}

.viewport {
  position: relative;
  block-size: calc(var(--ss-card) * 1.3);
  touch-action: pan-y;
  cursor: grab;
  user-select: none;
  outline: none;
}

.viewport:active {
  cursor: grabbing;
}

.viewport:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 6px;
  border-radius: 12px;
}

.card {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  inline-size: var(--ss-card);
  will-change: transform;
  container-type: inline-size;
  --cut-l: 0%;
  --cut-r: 0%;
  border-radius: 14px;
  outline: none;
}

.card:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.photo,
.twin {
  position: absolute;
  inset: 0;
  border-radius: 14px;
  overflow: hidden;
}

.photo {
  background: #262a22;
  color: #c9cdbf;
  font: 400 12px/1.3 var(--ss-font-mono);
  clip-path: inset(0 0 0 var(--cut-r));
  box-shadow: 0 18px 40px rgb(0 0 0 / 0.45);
}

.twin {
  box-sizing: border-box;
  padding: 22px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: #161a14;
  background-color: #e8ebdf;
  background-image:
    linear-gradient(color-mix(in srgb, #161a14 9%, transparent) 1px, transparent 1px),
    linear-gradient(90deg, color-mix(in srgb, #161a14 9%, transparent) 1px, transparent 1px);
  background-size: 20px 20px;
  clip-path: inset(0 calc(100% - var(--cut-l)) 0 0);
}

.flip .photo {
  clip-path: inset(0 calc(100% - var(--cut-l)) 0 0);
}

.flip .twin {
  clip-path: inset(0 0 0 var(--cut-r));
}

.placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-end;
  box-sizing: border-box;
  padding: 22px 20px;
  font: 600 clamp(20px, 7.5cqi, 26px) / 1.08 var(--ss-font-display);
  color: rgb(255 255 255 / 0.78);
  overflow-wrap: break-word;
  background-color: #2b3027;
  background-image:
    radial-gradient(120% 80% at 80% 10%, rgb(255 255 255 / 0.08), transparent 60%),
    linear-gradient(rgb(255 255 255 / 0.05) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 0.05) 1px, transparent 1px);
  background-size: auto, 20px 20px, 20px 20px;
}

.img {
  position: relative;
  z-index: 1;
  display: block;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
  pointer-events: none;
}

.tag {
  z-index: 2;
  position: absolute;
  inset-block-start: 14px;
  inset-inline-start: 14px;
  font: 400 12px/1 var(--ss-font-mono);
  letter-spacing: 0.08em;
  color: #fff;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgb(18 20 16 / 0.62);
}

.corner {
  position: absolute;
  inset-block-start: 12px;
  inset-inline-end: 12px;
  inline-size: 22px;
  block-size: 22px;
  border-block-start: 2px solid #161a14;
  border-inline-end: 2px solid #161a14;
}

.twinIdx {
  margin: 0;
  font: 400 12px/1 var(--ss-font-mono);
  letter-spacing: 0.12em;
  color: #4d5448;
}

.twinTitle {
  margin: 0 0 6px;
  padding-inline-end: 28px;
  font: 600 clamp(20px, 7.5cqi, 26px) / 1.08 var(--ss-font-display);
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.lines {
  margin: auto 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 0;
  border-block-start: 2px solid #161a14;
}

.line {
  display: flex;
  gap: 12px;
  align-items: baseline;
  padding-block: 8px;
  border-block-end: 1px solid color-mix(in srgb, #161a14 28%, transparent);
  font: 400 13px/1.3 var(--ss-font-mono);
  overflow-wrap: anywhere;
}

.lineNo {
  flex: none;
  color: color-mix(in srgb, var(--accent) 55%, #161a14);
  font-size: 12px;
}

.beamCanvas {
  position: absolute;
  inset-block: -96px;
  inset-inline: 0;
  inline-size: 100%;
  block-size: calc(100% + 192px);
  z-index: 5;
  pointer-events: none;
}

.twin::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image: linear-gradient(90deg, transparent calc(var(--cut-l) - 70%), color-mix(in srgb, var(--accent) 20%, transparent) calc(var(--cut-l) - 12%), color-mix(in srgb, var(--accent) 8%, transparent) var(--cut-l), transparent var(--cut-l));
  opacity: var(--glow, 0);
  z-index: 2;
}

.twin::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background-image: linear-gradient(90deg, #000 calc(var(--cut-l) - 100%), color-mix(in srgb, var(--accent) 85%, #000) var(--cut-l), #000 var(--cut-l));
  mix-blend-mode: lighten;
  opacity: var(--glow, 0);
}

.flip .twin::before {
  background-image: linear-gradient(90deg, #000 var(--cut-r), color-mix(in srgb, var(--accent) 85%, #000) var(--cut-r), #000 calc(var(--cut-r) + 100%));
}

.flip .twin::after {
  background-image: linear-gradient(90deg, transparent var(--cut-r), color-mix(in srgb, var(--accent) 8%, transparent) var(--cut-r), color-mix(in srgb, var(--accent) 20%, transparent) calc(var(--cut-r) + 12%), transparent calc(var(--cut-r) + 70%));
}

.pause {
  position: absolute;
  inset-block-end: 12px;
  inset-inline-end: 14px;
  inline-size: 32px;
  block-size: 32px;
  display: grid;
  place-items: center;
  border: 1px solid rgb(255 255 255 / 0.28);
  border-radius: 50%;
  background: transparent;
  color: #fff;
  cursor: pointer;
  opacity: 0.7;
  transition: opacity 0.2s ease-out, border-color 0.2s ease-out;
}

.pause:hover {
  opacity: 1;
  border-color: rgb(255 255 255 / 0.6);
}

.pause:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  opacity: 1;
}

.bars {
  inline-size: 10px;
  block-size: 11px;
  border-inline: 3px solid currentcolor;
}

.play {
  inline-size: 0;
  block-size: 0;
  margin-inline-start: 2px;
  border-block: 6px solid transparent;
  border-inline-start: 10px solid currentcolor;
}

/* Reduced motion: static laser, no particles or auto-scroll; twin on hover/focus */
.reduced .twin {
  clip-path: inset(0 0 0 100%);
  transition: clip-path 0.2s ease-out;
}

.reduced .photo {
  background: #262a22;
  color: #c9cdbf;
  font: 400 12px/1.3 var(--ss-font-mono);
  clip-path: none;
}

.reduced .card:hover .twin,
.reduced .card:focus-visible .twin {
  clip-path: inset(0);
}

```
