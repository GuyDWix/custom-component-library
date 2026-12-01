import { useEffect, useRef, useState } from 'react';
import styles from './Component.module.css';

export interface ChladniSandProps {
  /** Size of the circles in the pattern, 50 (small, many) to 200 (large, few) */
  patternSize?: number;
  /** Size of the cursor circle in pixels, 40 to 300 */
  cursorSize?: number;
  /** Show the cursor circle (it replaces the mouse cursor over the sand) */
  showCursor?: boolean;
  /** Show the small round button in the corner */
  showButton?: boolean;
  /** What the corner button does: pause and play the motion, or shuffle the pattern */
  buttonAction?: 'autoPlay' | 'shuffle';
  className?: string;
}

/* Plate patterns: [n, m, sign]. The sand gathers where
   cos(n·x)·cos(m·y) − sign·cos(m·x)·cos(n·y) is zero. */
const MODES: [number, number, number][] = [
  [1, 4, 1],
  [1, 3, -1],
  [2, 5, -1],
  [3, 5, -1],
  [2, 4, -1],
  [1, 4, -1],
  [2, 3, -1],
  [2, 5, 1],
  [1, 5, -1],
  [2, 3, 1],
  [1, 2, -1],
  [1, 3, 1],
];

const RAND_SIZE = 1 << 16;
const RAND_MASK = RAND_SIZE - 1;
const MORPH_TIME = 1.6; /* seconds a pattern takes to blend into the next */
const ZOOM = 0.62; /* how much of the plate fills the frame at pattern size 100 */
const GRAIN_AMOUNT = 60; /* how much sand covers the surface */
const CURSOR_STRENGTH = 0.6; /* how hard the cursor sweeps the sand */
const CHANGE_EVERY = 9; /* seconds between pattern changes */
const SETTLE_SPEED = 1; /* how quickly the sand finds its lines */

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const num = (v: number | undefined, d: number) => (Number.isFinite(v as number) ? (v as number) : d);

function parseColor(value: string): [number, number, number] {
  const m = value.match(/[\d.]+/g);
  if (!m || m.length < 3) return [255, 122, 51];
  return [Number(m[0]), Number(m[1]), Number(m[2])];
}

export default function ChladniSand({
  patternSize = 100,
  cursorSize = 110,
  showCursor = true,
  showButton = true,
  buttonAction = 'autoPlay',
  className,
}: ChladniSandProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const shuffleRef = useRef<() => void>(() => {});
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  const amount = GRAIN_AMOUNT;
  const strength = CURSOR_STRENGTH;
  const zoom = ZOOM * 100 / clamp(num(patternSize, 100), 50, 200);
  const brush = clamp(num(cursorSize, 110), 40, 300);
  const every = CHANGE_EVERY;
  const speed = SETTLE_SPEED;

  /* settings the running loop reads without restarting */
  const live = useRef({ strength, brush, every, speed, ring: showCursor });
  live.current = { strength, brush, every, speed, ring: showCursor };

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5);

    const rand = new Float32Array(RAND_SIZE);
    for (let i = 0; i < RAND_SIZE; i++) rand[i] = Math.random() * 2 - 1;
    let r = 0;

    let W = 0;
    let H = 0;
    let count = 0;
    let px = new Float32Array(0);
    let py = new Float32Array(0);
    let vx = new Float32Array(0);
    let vy = new Float32Array(0);
    let heat = new Float32Array(0); /* how recently the cursor swept each grain */
    let cells = new Uint16Array(0);
    let image: ImageData | null = null;
    let pixels = new Uint32Array(0);
    const lut = new Uint32Array(16);

    /* pattern tables: "from" and "to", blended by mix */
    let fromMode = MODES[0];
    let toMode = MODES[0];
    let mix = 1;
    let fxN = new Float32Array(0), fxM = new Float32Array(0), fyN = new Float32Array(0), fyM = new Float32Array(0);
    let txN = new Float32Array(0), txM = new Float32Array(0), tyN = new Float32Array(0), tyM = new Float32Array(0);

    const table = (len: number, k: number) => {
      const t = new Float32Array(len);
      for (let i = 0; i < len; i++) t[i] = Math.cos(k * Math.PI * ((i + 0.5) / len * 2 - 1) * zoom);
      return t;
    };
    const buildFrom = () => {
      fxN = table(W, fromMode[0]); fxM = table(W, fromMode[1]);
      fyN = table(H, fromMode[0]); fyM = table(H, fromMode[1]);
    };
    const buildTo = () => {
      txN = table(W, toMode[0]); txM = table(W, toMode[1]);
      tyN = table(H, toMode[0]); tyM = table(H, toMode[1]);
    };

    let color = '';
    const readColor = () => {
      const c = getComputedStyle(canvas).color;
      if (c === color) return;
      color = c;
      const [cr, cg, cb] = parseColor(c);
      for (let k = 0; k < 16; k++) {
        const a = k === 0 ? 0 : Math.round(255 * (1 - Math.exp(-k * 0.5)));
        lut[k] = ((a << 24) | (cb << 16) | (cg << 8) | cr) >>> 0;
      }
    };

    const resize = () => {
      const rect = root.getBoundingClientRect();
      const nw = Math.max(2, Math.round(rect.width * scale));
      const nh = Math.max(2, Math.round(rect.height * scale));
      if (nw === W && nh === H) return;
      const ncount = Math.min(320000, Math.round(nw * nh * 0.0042 * amount));
      const npx = new Float32Array(ncount);
      const npy = new Float32Array(ncount);
      const sx = W ? nw / W : 1;
      const sy = H ? nh / H : 1;
      for (let i = 0; i < ncount; i++) {
        if (i < count) {
          npx[i] = Math.min(nw - 0.01, px[i] * sx);
          npy[i] = Math.min(nh - 0.01, py[i] * sy);
        } else {
          npx[i] = Math.random() * nw;
          npy[i] = Math.random() * nh;
        }
      }
      W = nw; H = nh; count = ncount;
      px = npx; py = npy;
      vx = new Float32Array(count); vy = new Float32Array(count); heat = new Float32Array(count);
      cells = new Uint16Array(W * H);
      canvas.width = W; canvas.height = H;
      image = ctx.createImageData(W, H);
      pixels = new Uint32Array(image.data.buffer);
      buildFrom(); buildTo();
    };

    /* pointer, in canvas pixels */
    const pointer = { x: 0, y: 0, lx: 0, ly: 0, on: false, fresh: true };
    let boost = 0;

    const step = () => {
      const L = live.current;
      /* everything is tuned at 1413 canvas pixels wide and scaled from there */
      const S = W / 1413;
      const shake = 1.4 * S * L.speed;
      const base = Math.max(0.7, 2.6 * S);
      const wander = Math.max(0.6, 1.5 * S);
      const pull = 220 * S * S * L.speed * (boost > 0.3 ? 0.15 : 1);
      const R = (L.brush / 2) * scale;
      const R2 = R * R;
      const drag = 0.55 * L.strength;
      const gather = 0.018 * L.strength;
      const stir = 1.2 * scale * L.strength;
      const pvx = pointer.on ? pointer.x - pointer.lx : 0;
      const pvy = pointer.on ? pointer.y - pointer.ly : 0;
      const moving = pvx * pvx + pvy * pvy > 0.01;
      const cx = pointer.x, cy = pointer.y;
      const useCursor = pointer.on && L.strength > 0;
      const sA = fromMode[2], sB = toMode[2];
      const m = mix < 1 ? mix * mix * (3 - 2 * mix) : 1;
      const b = boost;
      const Wm = W - 0.01, Hm = H - 0.01;
      r = (Math.random() * RAND_SIZE) | 0;
      let amp0 = 0;
      for (let i = 0; i < count; i++) {
        let x = px[i];
        let y = py[i];
        const xi = x | 0, yi = y | 0;
        const xj = xi + 1 < W ? xi + 1 : xi - 1;
        const yj = yi + 1 < H ? yi + 1 : yi - 1;
        let f = txN[xi] * tyM[yi] - sB * txM[xi] * tyN[yi];
        let gx = txN[xj] * tyM[yi] - sB * txM[xj] * tyN[yi] - f;
        let gy = txN[xi] * tyM[yj] - sB * txM[xi] * tyN[yj] - f;
        if (m < 1) {
          const f0 = fxN[xi] * fyM[yi] - sA * fxM[xi] * fyN[yi];
          const g0x = fxN[xj] * fyM[yi] - sA * fxM[xj] * fyN[yi] - f0;
          const g0y = fxN[xi] * fyM[yj] - sA * fxM[xi] * fyN[yj] - f0;
          f = f0 + (f - f0) * m;
          gx = g0x + (gx - g0x) * m;
          gy = g0y + (gy - g0y) * m;
        }
        if (xj < xi) gx = -gx;
        if (yj < yi) gy = -gy;
        let h = heat[i];
        let ux = vx[i], uy = vy[i];
        if (useCursor) {
          const dx = x - cx, dy = y - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 < R2) {
            let w = 1 - d2 / R2;
            if (moving) {
              /* the cursor sweeps grains along and bunches them up behind it */
              ux += (pvx - ux) * w * drag - dx * w * gather;
              uy += (pvy - uy) * w * drag - dy * w * gather;
              if (w > h) h = w;
            }
            w *= w;
            amp0 = w * stir;
          } else amp0 = 0;
        } else amp0 = 0;
        let amp: number;
        if (i % 12 === 0) {
          /* a few loose grains never settle, like dust on the plate */
          amp = wander + b + amp0;
        } else {
          /* swept grains shake less and ignore the plate for a moment, so the trail holds */
          const calm = 1 - h;
          amp = ((f < 0 ? -f : f) * shake + base) * (0.35 + 0.65 * calm) + b + amp0;
          /* grains slide downhill toward the still lines */
          x -= f * gx * pull * calm;
          y -= f * gy * pull * calm;
        }
        heat[i] = h > 0.002 ? h * 0.985 : 0;
        ux *= 0.9; uy *= 0.9;
        x += ux + rand[r] * amp; r = (r + 1) & RAND_MASK;
        y += uy + rand[r] * amp; r = (r + 7) & RAND_MASK;
        if (x < 0) { x = -x; ux = -ux; } else if (x > Wm) { x = Wm - (x - Wm); ux = -ux; }
        if (y < 0) { y = -y; uy = -uy; } else if (y > Hm) { y = Hm - (y - Hm); uy = -uy; }
        px[i] = x < 0 ? 0 : x;
        py[i] = y < 0 ? 0 : y;
        vx[i] = ux; vy[i] = uy;
      }
      pointer.lx = pointer.x;
      pointer.ly = pointer.y;
    };

    const draw = () => {
      if (!image) return;
      cells.fill(0);
      for (let i = 0; i < count; i++) cells[(py[i] | 0) * W + (px[i] | 0)]++;
      const n = W * H;
      for (let p = 0; p < n; p++) {
        const c = cells[p];
        pixels[p] = c === 0 ? 0 : lut[c > 15 ? 15 : c];
      }
      ctx.putImageData(image, 0, 0);
    };

    const pickMode = () => {
      let next = toMode;
      while (next === toMode) next = MODES[(Math.random() * MODES.length) | 0];
      return next;
    };
    const changeTo = (next: [number, number, number]) => {
      fromMode = mix < 0.5 ? fromMode : toMode;
      buildFrom();
      toMode = next;
      buildTo();
      mix = 0;
    };

    const settleNow = (steps: number) => {
      mix = 1;
      for (let s = 0; s < steps; s++) step();
      draw();
    };

    resize();
    readColor();
    toMode = MODES[0];
    fromMode = MODES[0];
    buildFrom(); buildTo();

    let visible = true;
    let raf = 0;
    let last = 0;
    let sinceChange = 0;
    let frame = 0;
    let acc = 0;

    const tick = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      if (mix < 1) mix = Math.min(1, mix + dt / MORPH_TIME);
      boost *= 0.94;
      if (boost < 0.01) boost = 0;
      const ev = live.current.every;
      if (ev > 0) {
        sinceChange += dt;
        if (sinceChange >= ev) {
          sinceChange = 0;
          changeTo(pickMode());
        }
      }
      if (++frame % 30 === 0) readColor();
      /* the sand moves at the same pace on 60 Hz and 120 Hz screens */
      acc = Math.min(acc + dt, 2 / 60);
      if (acc >= 1 / 61) {
        acc -= 1 / 60;
        if (acc < 0) acc = 0;
        step();
        draw();
      }
      if (!reduced && visible && !pausedRef.current) raf = requestAnimationFrame(tick);
    };
    const schedule = () => {
      if (raf || reduced || !visible || pausedRef.current) return;
      last = 0;
      raf = requestAnimationFrame(tick);
    };

    shuffleRef.current = () => {
      sinceChange = 0;
      changeTo(pickMode());
      if (reduced) {
        settleNow(160);
      } else {
        mix = 0.85;
        boost = 2.4;
      }
    };

    const ro = new ResizeObserver(() => {
      resize();
      if (reduced) settleNow(10);
    });
    ro.observe(root);

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    io.observe(root);

    const onMove = (e: PointerEvent) => {
      const rect = root.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      pointer.x = x * scale;
      pointer.y = y * scale;
      if (!pointer.on || pointer.fresh) {
        pointer.lx = pointer.x;
        pointer.ly = pointer.y;
        pointer.fresh = false;
      }
      pointer.on = true;
      const ring = ringRef.current;
      if (ring) {
        const size = live.current.brush;
        ring.style.transform = `translate3d(${x - size / 2}px, ${y - size / 2}px, 0)`;
        // the ring is the cursor itself; hide it over the pause button, which shows the normal cursor
        const overButton = e.target instanceof Element && e.target.closest('button') !== null;
        ring.dataset.on = live.current.ring && e.pointerType === 'mouse' && !overButton ? '1' : '0';
      }
    };
    const onLeave = () => {
      pointer.on = false;
      pointer.fresh = true;
      if (ringRef.current) ringRef.current.dataset.on = '0';
    };
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerdown', onMove);
    root.addEventListener('pointerleave', onLeave);
    root.addEventListener('pointercancel', onLeave);

    /* resume when the pause button is released */
    const resume = () => schedule();
    root.addEventListener('chladni-resume', resume);

    if (reduced) settleNow(200);
    else schedule();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerdown', onMove);
      root.removeEventListener('pointerleave', onLeave);
      root.removeEventListener('pointercancel', onLeave);
      root.removeEventListener('chladni-resume', resume);
    };
  }, [amount, zoom]);

  useEffect(() => {
    if (!paused) rootRef.current?.dispatchEvent(new Event('chladni-resume'));
  }, [paused]);

  /* without a pause button the motion always runs */
  useEffect(() => {
    if (!showButton || buttonAction === 'shuffle') setPaused(false);
  }, [showButton, buttonAction]);

  const shuffle = () => shuffleRef.current();

  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')}>
      <div ref={rootRef} className={styles.frame}>
        {/* clicking anywhere on the sand shuffles it into a new pattern */}
        <div
          className={styles.plate}
          data-ring={showCursor ? '1' : '0'}
          role="button"
          tabIndex={0}
          aria-label="Sand pattern. Press to shuffle it into a new shape."
          onClick={shuffle}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              shuffle();
            }
          }}
        >
          <canvas ref={canvasRef} className={styles.sand} aria-hidden="true" />
          <div
            ref={ringRef}
            className={styles.ring}
            style={{ inlineSize: brush, blockSize: brush }}
            data-on="0"
            aria-hidden="true"
          />
        </div>
      {showButton && buttonAction === 'shuffle' && (
        <button type="button" className={styles.pause} aria-label="Shuffle pattern" onClick={shuffle}>
          <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path
              d="M1.5 4h2.5l5 6h3.5M1.5 10h2.5l5-6h3.5M10.5 2l2 2-2 2M10.5 8l2 2-2 2"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
      {showButton && buttonAction !== 'shuffle' && (
        <button
          type="button"
          className={styles.pause}
          aria-label={paused ? 'Play animation' : 'Pause animation'}
          aria-pressed={paused}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? (
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M3 1.5v9l7.5-4.5z" fill="currentColor" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <rect x="2.5" y="1.5" width="2.5" height="9" rx="0.6" fill="currentColor" />
              <rect x="7" y="1.5" width="2.5" height="9" rx="0.6" fill="currentColor" />
            </svg>
          )}
        </button>
      )}
      </div>
    </div>
  );
}
