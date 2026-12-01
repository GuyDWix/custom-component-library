import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import styles from './Component.module.css';

export interface AsciiFallImageProps {
  /** Photo shown in the middle. Leave empty for a drawn sphere. */
  image?: string;
  imageAlt?: string;
  /** Frame shape for the photo. */
  imageShape?: 'circle' | 'rectangle';
  /** The headline, set very large under the image. */
  title?: string;
  /** Text the brightest parts of the image are written with. */
  asciiText?: string;
  /** What turns the photo into characters. A tap or click always works too. */
  revealOn?: 'hover' | 'click';
  /** How far the characters move apart around the cursor, 0 (no ripple) to 100. */
  rippleSize?: number;
  /** What makes the characters fall to the bottom: scrolling past, a click on the image, or nothing. */
  fallOn?: 'scroll' | 'click' | 'off';
  /** With scroll: how long the fall lasts, in screen heights of scrolling (0.5 to 3). */
  scrollLength?: number;
  /** Size of the characters. */
  detail?: 'fine' | 'medium' | 'bold';
  /** Mouse-wheel scrolling glides instead of jumping while the cursor is over this section. */
  smoothScroll?: boolean;
  className?: string;
}

const COLS = { fine: 80, medium: 58, bold: 40 } as const;
const RAMP = '.,:;-=+*';
const SCRAMBLE = '#%&*+=-:;<>/\\|{}[]()01';
const FALL_DUR = 0.42;
const MAX_DELAY = 0.58;

type Glyphs = {
  n: number;
  ch: string[];
  alpha: Float32Array;
  x0: Float32Array;
  y0: Float32Array;
  lx: Float32Array;
  ly: Float32Array;
  spin: Float32Array;
  delay: Float32Array;
  phase: Float32Array;
  dist: Float32Array;
  seed: Uint16Array;
  font: string;
  cellW: number;
  frameCx: number;
  frameCy: number;
  maxDist: number;
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A lit sphere with a few soft dark patches, used when there is no photo or it cannot be read. */
function paintSphere(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const r = Math.min(w, h) * 0.48;
  const cx = w / 2;
  const cy = h / 2;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.55, '#b9b9b9');
  g.addColorStop(1, '#3a3a3a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  const rand = rng(7);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * r * 0.6;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * (0.08 + rand() * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }
}

export default function AsciiFallImage({
  image = 'https://images.unsplash.com/photo-1522030299830-16b8d3d049fe?auto=format&fit=crop&crop=focalpoint&fp-x=0.482&fp-y=0.485&fp-z=1.37&w=900&h=900&q=80',
  imageAlt = 'The full Moon against a black sky',
  imageShape = 'circle',
  title = 'Moonlight, decoded',
  asciiText = 'moon { phase: full; light: reflected; orbit: 27.3d; } <img alt="moonlight" /> ',
  revealOn = 'hover',
  rippleSize = 50,
  fallOn = 'scroll',
  scrollLength = 1.2,
  detail = 'medium',
  smoothScroll = true,
  className,
}: AsciiFallImageProps) {
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLButtonElement>(null);
  const mediaRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const kickRef = useRef<() => void>(() => undefined);
  const [pinned, setPinned] = useState(false);
  const [dropped, setDropped] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [reduced, setReduced] = useState(false);

  // Live values the animation loop reads without re-rendering.
  const live = useRef({ hovered: false, pinned: false, dropped: false, revealOn, ripple: 0.5, ox: 0, oy: 0, px: -1e4, py: -1e4, inside: false });
  live.current.pinned = pinned;
  live.current.dropped = dropped;
  live.current.revealOn = revealOn;
  live.current.ripple = Math.min(1, Math.max(0, (Number.isFinite(rippleSize) ? rippleSize : 50) / 100));

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => setPhotoFailed(false), [image]);

  // Wake the animation loop whenever the pinned state changes.
  useEffect(() => kickRef.current(), [pinned, dropped, revealOn, rippleSize]);

  // Start from the picture again whenever the fall trigger changes.
  useEffect(() => setDropped(false), [fallOn]);

  useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    const media = mediaRef.current;
    if (!root || !stage || !frame || !canvas || !media) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const falls = fallOn === 'scroll' && !reduced;
    const clickFalls = fallOn === 'click' && !reduced;
    let source: HTMLImageElement | null = null;
    let glyphs: Glyphs | null = null;
    let sw = 0;
    let sh = 0;
    let dpr = 1;
    let ink = '#fff';
    let reveal = 0;
    let fall = 0;
    let fallTarget = 0;
    let lastT = 0;
    let raf = 0;
    let inView = true;
    let dirty = true;
    let disposed = false;

    const setOrigin = (ox: number, oy: number) => {
      const g = glyphs;
      if (!g) return;
      for (let i = 0; i < g.n; i++) g.dist[i] = Math.hypot(g.x0[i] - ox, g.y0[i] - oy) / g.maxDist;
    };

    const build = () => {
      sw = stage.clientWidth;
      sh = stage.clientHeight;
      if (!sw || !sh) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(sw * dpr);
      canvas.height = Math.round(sh * dpr);
      ink = getComputedStyle(canvas).color || '#fff';

      const sRect = stage.getBoundingClientRect();
      const fRect = frame.getBoundingClientRect();
      const fx = fRect.left - sRect.left;
      const fy = fRect.top - sRect.top;
      const fw = fRect.width;
      const fh = fRect.height;
      if (fw < 8 || fh < 8) return;

      const cellW = Math.max(4.2, fw / COLS[detail]);
      const cellH = cellW * 1.6;
      const cols = Math.floor(fw / cellW);
      const rows = Math.floor(fh / cellH);
      const offX = fx + (fw - cols * cellW) / 2;
      const offY = fy + (fh - rows * cellH) / 2;

      // Sample the photo (cover-cropped like the frame) at one pixel per character.
      const sample = document.createElement('canvas');
      sample.width = cols;
      sample.height = rows;
      const sctx = sample.getContext('2d', { willReadFrequently: true });
      if (!sctx) return;
      let data: Uint8ClampedArray | null = null;
      if (source) {
        const iw = source.naturalWidth;
        const ih = source.naturalHeight;
        const scale = Math.max(fw / iw, fh / ih);
        const cw = fw / scale;
        const ch = fh / scale;
        try {
          sctx.drawImage(source, (iw - cw) / 2, (ih - ch) / 2, cw, ch, 0, 0, cols, rows);
          data = sctx.getImageData(0, 0, cols, rows).data;
        } catch {
          data = null;
        }
      }
      if (!data) {
        // Draw the sphere in square pixels, then squash it into the character grid.
        const big = document.createElement('canvas');
        big.width = Math.round(fw);
        big.height = Math.round(fh);
        const bctx = big.getContext('2d');
        if (!bctx) return;
        paintSphere(bctx, big.width, big.height);
        sctx.clearRect(0, 0, cols, rows);
        sctx.drawImage(big, 0, 0, cols, rows);
        data = sctx.getImageData(0, 0, cols, rows).data;
      }

      const circle = imageShape === 'circle';
      const lum = new Float32Array(cols * rows);
      const inMask = new Uint8Array(cols * rows);
      const hist: number[] = [];
      const rx = (cols * cellW) / 2;
      const ry = (rows * cellH) / 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          if (circle) {
            const px = (c + 0.5) * cellW - rx;
            const py = (r + 0.5) * cellH - ry;
            if ((px * px) / (rx * rx) + (py * py) / (ry * ry) > 0.97) continue;
          }
          const k = i * 4;
          const a = data[k + 3] / 255;
          const l = ((0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]) / 255) * a;
          lum[i] = l;
          inMask[i] = 1;
          hist.push(l);
        }
      }
      hist.sort((a, b) => a - b);
      const lo = hist[Math.floor(hist.length * 0.04)] ?? 0;
      const hi = Math.max(lo + 0.05, hist[Math.floor(hist.length * 0.97)] ?? 1);

      const stream = (asciiText || 'ascii ').replace(/\s+/g, ' ');
      let si = 0;
      const chArr: string[] = [];
      const tmp: number[] = []; // x, y, alpha, row position
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          if (!inMask[i]) continue;
          const b = clamp01((lum[i] - lo) / (hi - lo));
          let glyph: string;
          if (b > 0.6) {
            glyph = stream[si % stream.length];
            si++;
            if (glyph === ' ') continue;
          } else if (b > 0.13) {
            glyph = RAMP[Math.min(RAMP.length - 1, Math.floor(((b - 0.13) / 0.47) * RAMP.length))];
          } else continue;
          chArr.push(glyph);
          tmp.push(offX + (c + 0.5) * cellW, offY + (r + 0.5) * cellH, 0.4 + 0.6 * b, r / Math.max(1, rows - 1));
        }
      }

      const n = chArr.length;
      const g: Glyphs = {
        n,
        ch: chArr,
        alpha: new Float32Array(n),
        x0: new Float32Array(n),
        y0: new Float32Array(n),
        lx: new Float32Array(n),
        ly: new Float32Array(n),
        spin: new Float32Array(n),
        delay: new Float32Array(n),
        phase: new Float32Array(n),
        dist: new Float32Array(n),
        seed: new Uint16Array(n),
        font: `600 ${(cellH * 0.8).toFixed(2)}px ${getComputedStyle(stage).fontFamily}`,
        cellW,
        frameCx: fx + fw / 2,
        frameCy: fy + fh / 2,
        maxDist: Math.hypot(fw, fh),
      };
      const rand = rng(n * 31 + cols);
      for (let i = 0; i < n; i++) {
        g.x0[i] = tmp[i * 4];
        g.y0[i] = tmp[i * 4 + 1];
        g.alpha[i] = tmp[i * 4 + 2];
        // Bottom rows tend to let go first, like a wall losing its base.
        g.delay[i] = MAX_DELAY * (0.62 * rand() + 0.38 * (1 - tmp[i * 4 + 3]));
        g.spin[i] = (rand() - 0.5) * Math.PI * 1.6;
        g.phase[i] = rand() * Math.PI * 2;
        g.seed[i] = Math.floor(rand() * 65535);
      }

      // Landing spots: a heap that settles like sand, wider than the image.
      const pileW = cellW * 1.25;
      const pileCols = Math.max(1, Math.ceil(sw / pileW));
      const heights = new Float32Array(pileCols);
      const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => g.delay[a] - g.delay[b]);
      const floorY = sh - cellH * 0.6;
      for (const i of order) {
        const s = rand() - 0.5;
        const spread = Math.sign(s) * Math.pow(Math.abs(s) * 2, 2.4) * sw * 0.42;
        const x = Math.min(sw - cellW, Math.max(cellW, g.x0[i] + spread));
        let c = Math.min(pileCols - 1, Math.floor(x / pileW));
        for (let k = 0; k < 12; k++) {
          if (c > 0 && heights[c - 1] < heights[c] - 1) c--;
          else if (c < pileCols - 1 && heights[c + 1] < heights[c] - 1) c++;
          else break;
        }
        g.lx[i] = (c + 0.5) * pileW + (rand() - 0.5) * pileW * 0.7;
        g.ly[i] = Math.max(g.y0[i], floorY - heights[c] * cellH * 0.5);
        heights[c] += 1;
      }
      glyphs = g;
      setOrigin(live.current.ox || g.frameCx, live.current.oy || g.frameCy);
      dirty = true;
    };

    const readScroll = () => {
      if (clickFalls) {
        fallTarget = live.current.dropped ? 1 : 0;
        return;
      }
      if (!falls) {
        fallTarget = 0;
        return;
      }
      const rect = root.getBoundingClientRect();
      const range = rect.height - stage.offsetHeight;
      const p = range > 0 ? clamp01(-rect.top / range) : 0;
      // Hold still for the first few percent, finish a little before the end.
      fallTarget = clamp01((p - 0.04) / 0.86);
    };

    const draw = (t: number) => {
      const g = glyphs;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      media.style.opacity = String(1 - Math.min(1, reveal * 1.15));
      media.style.transform = `scale(${1 + reveal * 0.04})`;
      if (!g || reveal <= 0.001) return;
      ctx.fillStyle = ink;
      ctx.font = g.font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const L = live.current;
      const lensR = g.cellW * (4 + 10 * L.ripple);
      const lensPush = g.cellW * 4.4 * L.ripple;
      const lensOn = L.inside && L.ripple > 0 && fall < 0.002 && !reduced;
      const tick = Math.floor(t / 55);
      for (let i = 0; i < g.n; i++) {
        let x = g.x0[i];
        let y = g.y0[i];
        let a = g.alpha[i];
        let glyph = g.ch[i];
        let rot = 0;
        const local = reduced ? (reveal > 0.5 ? 1 : 0) : clamp01((reveal - g.dist[i] * 0.6) / 0.4);
        const f = (fall - g.delay[i]) / FALL_DUR;
        if (f <= 0) {
          if (local <= 0) continue;
          a *= Math.min(1, local * 1.5);
          if (local < 0.7) glyph = SCRAMBLE[(g.seed[i] + tick) % SCRAMBLE.length];
          if (f > -0.12 && fall > 0) {
            // Loosening: a small tremble just before letting go.
            const k = 1 + f / 0.12;
            x += Math.sin(t * 0.045 + g.phase[i]) * g.cellW * 0.18 * k;
            y += Math.cos(t * 0.06 + g.phase[i]) * g.cellW * 0.08 * k;
          }
          if (lensOn) {
            const dx = x - L.px;
            const dy = y - L.py;
            const d = Math.hypot(dx, dy);
            if (d < lensR && d > 0.01) {
              const k = 1 - d / lensR;
              const push = k * k * lensPush;
              x += (dx / d) * push;
              y += (dy / d) * push;
            }
          }
        } else {
          const ff = Math.min(1, f);
          const air = Math.min(1, ff / 0.78);
          let e: number;
          if (ff < 0.78) e = air * air;
          else {
            const u = (ff - 0.78) / 0.22;
            e = 1 - 0.06 * Math.sin(Math.PI * u) * (1 - 0.4 * u);
          }
          x = g.x0[i] + (g.lx[i] - g.x0[i]) * air;
          y = g.y0[i] + (g.ly[i] - g.y0[i]) * e;
          rot = g.spin[i] * air;
          if (ff >= 1) a *= 0.8;
        }
        ctx.globalAlpha = a;
        if (rot !== 0) {
          const c = Math.cos(rot) * dpr;
          const s = Math.sin(rot) * dpr;
          ctx.setTransform(c, s, -s, c, x * dpr, y * dpr);
          ctx.fillText(glyph, 0, 0);
        } else {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillText(glyph, x, y);
        }
      }
      ctx.globalAlpha = 1;
    };

    const frameLoop = (t: number) => {
      raf = 0;
      if (disposed || !inView) return;
      const dt = Math.min(64, lastT ? t - lastT : 16);
      lastT = t;
      const L = live.current;
      const wantReveal = (L.hovered && L.revealOn === 'hover') || L.pinned || fallTarget > 0.001 || fall > 0.001 ? 1 : 0;
      const prevReveal = reveal;
      if (reduced) reveal = wantReveal;
      else {
        const speed = wantReveal ? dt / (fallTarget > 0.001 ? 420 : 900) : dt / 520;
        reveal = wantReveal ? Math.min(1, reveal + speed) : Math.max(0, reveal - speed);
      }
      if (prevReveal <= 0.02 && wantReveal && reveal > prevReveal && glyphs) {
        setOrigin(L.ox || glyphs.frameCx, L.oy || glyphs.frameCy);
      }
      const prevFall = fall;
      if (clickFalls) {
        // A click plays the whole fall over time; a second click lifts the letters back up, a little faster.
        const step = fallTarget > fall ? dt / 2000 : -dt / 1300;
        fall = step > 0 ? Math.min(fallTarget, fall + step) : Math.max(fallTarget, fall + step);
      } else {
        fall += (fallTarget - fall) * Math.min(1, dt / 110);
        if (Math.abs(fallTarget - fall) < 0.0004) fall = fallTarget;
      }
      const animating =
        reveal !== prevReveal ||
        fall !== prevFall ||
        (reveal > 0 && reveal < 1) ||
        (L.inside && reveal > 0 && fall < 0.002) ||
        (fall > 0 && fall < MAX_DELAY + FALL_DUR);
      if (dirty || animating) {
        dirty = false;
        draw(t);
        raf = requestAnimationFrame(frameLoop);
      }
    };
    const kick = () => {
      if (!raf && inView && !disposed) {
        lastT = 0;
        raf = requestAnimationFrame(frameLoop);
      }
    };
    kickRef.current = () => {
      readScroll();
      kick();
    };

    const onScroll = () => {
      readScroll();
      kick();
    };
    const toStage = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const onEnter = (e: PointerEvent) => {
      const [x, y] = toStage(e);
      const L = live.current;
      L.hovered = true;
      L.inside = e.pointerType === 'mouse' || e.pointerType === 'pen';
      if (reveal < 0.02) {
        L.ox = x;
        L.oy = y;
      }
      L.px = x;
      L.py = y;
      kick();
    };
    const onMove = (e: PointerEvent) => {
      const [x, y] = toStage(e);
      live.current.px = x;
      live.current.py = y;
      kick();
    };
    const onLeave = () => {
      const L = live.current;
      L.hovered = false;
      L.inside = false;
      L.px = L.py = -1e4;
      kick();
    };

    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        build();
        readScroll();
        kick();
      });
    });
    ro.observe(stage);
    const io = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) {
        readScroll();
        dirty = true;
        kick();
      }
    });
    io.observe(stage);

    window.addEventListener('scroll', onScroll, { passive: true });
    frame.addEventListener('pointerenter', onEnter);
    frame.addEventListener('pointermove', onMove);
    frame.addEventListener('pointerleave', onLeave);

    const rebuild = () => {
      if (disposed) return;
      build();
      readScroll();
      kick();
    };
    if (image) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        source = img;
        rebuild();
      };
      img.onerror = rebuild;
      img.src = image;
    }
    rebuild();
    document.fonts?.ready.then(rebuild).catch(() => undefined);

    return () => {
      disposed = true;
      kickRef.current = () => undefined;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(resizeRaf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
      frame.removeEventListener('pointerenter', onEnter);
      frame.removeEventListener('pointermove', onMove);
      frame.removeEventListener('pointerleave', onLeave);
    };
  }, [image, imageShape, asciiText, detail, fallOn, reduced]);

  // Smooth wheel scrolling: while the cursor is over this section, each wheel step
  // moves a target and the page eases toward it. Touch, keyboard and scrollbar stay native.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !smoothScroll || reduced) return;
    let target = 0;
    let current = 0;
    let lastSet = 0;
    let last = 0;
    let raf = 0;
    const maxScroll = () => {
      const el = document.scrollingElement || document.documentElement;
      return Math.max(0, el.scrollHeight - window.innerHeight);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    };
    const step = (now: number) => {
      // Someone else moved the page (scrollbar, keyboard, a link): hand control back.
      if (Math.abs(window.scrollY - lastSet) > 3) {
        stop();
        return;
      }
      const dt = last ? Math.min(64, now - last) : 16;
      last = now;
      current += (target - current) * (1 - Math.exp(-dt / 110));
      if (Math.abs(target - current) < 0.5) current = target;
      window.scrollTo({ top: current, behavior: 'instant' });
      lastSet = window.scrollY;
      if (current === target) stop();
      else raf = requestAnimationFrame(step);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight : 1;
      if (!raf) {
        current = window.scrollY;
        target = current;
        lastSet = current;
      }
      target = Math.min(maxScroll(), Math.max(0, target + e.deltaY * unit));
      e.preventDefault();
      if (!raf) raf = requestAnimationFrame(step);
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      stop();
      root.removeEventListener('wheel', onWheel);
    };
  }, [smoothScroll, reduced]);

  const clickFalls = fallOn === 'click' && !reduced;
  const togglePinned = () => {
    if (clickFalls) {
      // Hover reveal: each click drops or lifts the letters.
      // Click reveal: first click shows the letters, the next drops them, the next brings the photo back.
      if (dropped) {
        setDropped(false);
        setPinned(false);
      } else if (revealOn === 'click' && !pinned) {
        live.current.ox = 0;
        live.current.oy = 0;
        setPinned(true);
      } else setDropped(true);
      return;
    }
    live.current.ox = 0;
    live.current.oy = 0;
    setPinned((v) => !v);
  };

  const falls = fallOn === 'scroll' && !reduced;
  const length = Math.min(3, Math.max(0.5, scrollLength));
  const trackStyle: CSSProperties | undefined = falls
    ? { blockSize: `calc(max(100svh, 480px) + ${length * 100}svh)` }
    : undefined;
  const showPhoto = !!image && !photoFailed;
  // Size the type so the title fills about two lines of the width; very long titles wrap onto more lines.
  const chars = Array.from(title.trim()).length;
  const longestWord = Math.max(0, ...title.trim().split(/\s+/).map((w) => Array.from(w).length));
  const perLine = Math.min(28, Math.max(1, longestWord, Math.ceil(chars / 2)));
  const titleStyle = { '--fit': `${(92 / (perLine * 0.58)).toFixed(2)}cqi` } as CSSProperties;

  return (
    <section ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')}>
      <div className={styles.track} style={trackStyle}>
        <div
          ref={stageRef}
          className={styles.stage}
          style={clickFalls && dropped ? { cursor: 'pointer' } : undefined}
          onClick={(e) => {
            // Once the letters lie in a pile, a click anywhere lifts them back (the image button handles its own clicks).
            if (clickFalls && dropped && !frameRef.current?.contains(e.target as Node)) togglePinned();
          }}
        >
          {title.trim() && (
            <h2 className={styles.title} style={titleStyle}>
              {title}
            </h2>
          )}
          <button
            ref={frameRef}
            type="button"
            className={imageShape === 'circle' ? styles.frameCircle : styles.frameRect}
            aria-pressed={clickFalls ? dropped : pinned}
            aria-label={imageAlt || 'Image'}
            aria-description={clickFalls ? 'Drops the characters the image is drawn with' : 'Shows the image drawn in characters'}
            onClick={togglePinned}
          >
            <span ref={mediaRef} className={styles.media}>
              <span className={styles.fallback} aria-hidden="true" />
              {showPhoto && (
                <img
                  className={styles.photo}
                  src={image}
                  alt=""
                  crossOrigin="anonymous"
                  decoding="async"
                  onError={() => setPhotoFailed(true)}
                />
              )}
            </span>
          </button>
          <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}
