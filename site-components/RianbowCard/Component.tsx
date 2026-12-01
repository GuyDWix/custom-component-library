import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export type CardTrailMotion = 'scroll' | 'pointer';

export interface RainbowCardTrailProps {
  number?: string;
  headline?: string;
  caption?: string;
  layers?: number;
  moveWith?: CardTrailMotion;
  className?: string;
}

const DEFAULT_NUMBER = '1';
const DEFAULT_HEADLINE = 'Million registered users';
const DEFAULT_CAPTION =
  'We hit our first million! People were not just trying the product, but coming back to it. Something was working.';

// Colour stops along the trail, from the card backwards: [position, red, green, blue].
const STOPS: Array<[number, number, number, number]> = [
  [0.0, 10, 125, 75],
  [0.14, 37, 99, 240],
  [0.24, 138, 116, 240],
  [0.31, 255, 102, 204],
  [0.39, 169, 155, 247],
  [0.46, 45, 99, 243],
  [0.57, 244, 255, 85],
  [0.66, 10, 154, 75],
  [0.8, 255, 98, 196],
  [0.88, 167, 154, 247],
  [0.95, 90, 44, 255],
  [1.0, 58, 16, 255],
];

// Where the card travels while the page scrolls, as shares of the box width and height.
const PATH: Array<[number, number]> = [
  [0.64, 0.46],
  [0.15, 0.82],
  [0.88, 0.78],
  [0.3, 0.14],
];
const SCROLL_RATE = 7;
const CARD_RATE = 12;
const LAYER_RATE = 26;
const POINTER_HOLD_MS = 3200;
const KEY_STEP = 0.07;
const HELP =
  'The card travels as the page scrolls, or follows the pointer, pulling a rainbow trail behind. Arrow keys also move the card, and Escape lets it go back to its own motion.';
const ARIA_PAUSE = 'Pause the moving card';
const ARIA_PLAY = 'Play the moving card';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

// Straight blends between neighbouring stops, as on the original poster.
const colorAt = (t: number): string => {
  const v = clamp(t, 0, 1);
  let i = 0;
  while (i < STOPS.length - 2 && v > STOPS[i + 1][0]) i++;
  const a = STOPS[i];
  const b = STOPS[i + 1];
  const f = clamp((v - a[0]) / (b[0] - a[0]), 0, 1);
  const mix = (k: number) => Math.round(a[k] + (b[k] - a[k]) * f);
  return `rgb(${mix(1)}, ${mix(2)}, ${mix(3)})`;
};

const buildPath = (w: number, h: number) => {
  const segs = PATH.slice(1).map((p, i) => Math.hypot((p[0] - PATH[i][0]) * w, (p[1] - PATH[i][1]) * h));
  return { segs, total: segs.reduce((x, y) => x + y, 0) };
};

const pathAt = (dist: number, w: number, h: number, segs: number[]): [number, number] => {
  let d = Math.max(0, dist);
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i] || i === segs.length - 1) {
      const f = segs[i] > 0 ? clamp(d / segs[i], 0, 1) : 0;
      const a = PATH[i];
      const b = PATH[i + 1];
      return [(a[0] + (b[0] - a[0]) * f) * w, (a[1] + (b[1] - a[1]) * f) * h];
    }
    d -= segs[i];
  }
  return [PATH[0][0] * w, PATH[0][1] * h];
};

// Even, tight distance between neighbouring layers, whatever the speed.
const layerGap = (w: number) => clamp(w * 0.0072, 5, 9);

export default function RainbowCardTrail({
  number = DEFAULT_NUMBER,
  headline = DEFAULT_HEADLINE,
  caption = DEFAULT_CAPTION,
  layers = 90,
  moveWith = 'pointer',
  className,
}: RainbowCardTrailProps) {
  const count = Math.round(clamp(layers, 8, 90));
  const [reduced, setReduced] = useState(false);
  const [inView, setInView] = useState(true);
  const [paused, setPaused] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const layerRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const xsRef = useRef<number[]>([]);
  const ysRef = useRef<number[]>([]);
  const headRef = useRef(0);
  const nudgeRef = useRef(0);
  const overrideRef = useRef({ x: 0, y: 0, until: 0 });
  const sizeRef = useRef({ w: 0, h: 0, cw: 0, ch: 0 });
  const readyRef = useRef(false);
  const pausedRef = useRef(false);
  const reducedRef = useRef(false);
  const propsRef = useRef({ moveWith, count });

  propsRef.current = { moveWith, count };
  pausedRef.current = paused;
  reducedRef.current = reduced;

  const bounds = () => {
    const { w, h, cw, ch } = sizeRef.current;
    return { minX: cw / 2, maxX: w - cw / 2, minY: ch / 2, maxY: h - ch / 2 };
  };

  const place = () => {
    const { cw, ch } = sizeRef.current;
    const xs = xsRef.current;
    const ys = ysRef.current;
    const n = propsRef.current.count;
    for (let i = 1; i < n; i++) {
      const el = layerRefs.current[i - 1];
      if (!el) continue;
      el.style.transform = `translate3d(${(xs[i] - cw / 2).toFixed(1)}px, ${(ys[i] - ch / 2).toFixed(1)}px, 0)`;
    }
    const card = cardRef.current;
    if (card) card.style.transform = `translate3d(${(xs[0] - cw / 2).toFixed(1)}px, ${(ys[0] - ch / 2).toFixed(1)}px, 0)`;
  };

  const layOnPath = (head: number) => {
    const { w, h } = sizeRef.current;
    const n = propsRef.current.count;
    if (xsRef.current.length !== n) {
      xsRef.current = new Array(n).fill(0);
      ysRef.current = new Array(n).fill(0);
    }
    const { segs, total } = buildPath(w, h);
    const gap = layerGap(w);
    const headDist = head * total;
    for (let i = 0; i < n; i++) {
      const [x, y] = pathAt(headDist - i * gap, w, h, segs);
      xsRef.current[i] = x;
      ysRef.current[i] = y;
    }
    place();
  };

  const settleStatic = () => {
    const { minX, maxX, minY, maxY } = bounds();
    const n = propsRef.current.count;
    if (propsRef.current.moveWith === 'scroll') {
      headRef.current = 0.8;
      layOnPath(0.8);
      return;
    }
    const x0 = clamp(sizeRef.current.w * 0.66, minX, maxX);
    const y0 = clamp(sizeRef.current.h * 0.66, minY, maxY);
    const dx = -layerGap(sizeRef.current.w) * 0.85;
    const dy = -layerGap(sizeRef.current.w) * 0.55;
    xsRef.current = Array.from({ length: n }, (_, i) => x0 + dx * i);
    ysRef.current = Array.from({ length: n }, (_, i) => y0 + dy * i);
    place();
  };

  const measure = () => {
    const root = rootRef.current;
    const card = cardRef.current;
    if (!root || !card) return;
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (w < 2 || h < 2) return;
    sizeRef.current = { w, h, cw: card.offsetWidth, ch: card.offsetHeight };
    const n = propsRef.current.count;
    if (!readyRef.current || xsRef.current.length !== n) {
      readyRef.current = true;
      if (propsRef.current.moveWith === 'scroll') layOnPath(headRef.current);
      else settleStatic();
    } else if (propsRef.current.moveWith === 'scroll') {
      layOnPath(headRef.current);
    } else {
      place();
    }
  };

  const scrollTarget = () => {
    const root = rootRef.current;
    if (!root) return 0;
    const rect = root.getBoundingClientRect();
    const vh = window.innerHeight || rect.height * 2;
    const p = clamp((vh - rect.top) / (vh + rect.height), 0, 1);
    return clamp((p - 0.12) / 0.76, 0, 1);
  };

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.01 });
    io.observe(root);
    const ro = new ResizeObserver(() => measure());
    ro.observe(root);
    measure();
    return () => {
      io.disconnect();
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, moveWith]);

  useEffect(() => {
    if (reduced) settleStatic();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, moveWith]);

  useEffect(() => {
    if (reduced || !inView) return;
    let id = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      const { w, h } = sizeRef.current;
      const n = propsRef.current.count;
      if (w > 1) {
        if (propsRef.current.moveWith === 'scroll') {
          const target = pausedRef.current ? headRef.current : clamp(scrollTarget() + nudgeRef.current, 0, 1);
          headRef.current += (target - headRef.current) * (1 - Math.exp(-SCROLL_RATE * dt));
          layOnPath(headRef.current);
        } else {
          const xs = xsRef.current;
          const ys = ysRef.current;
          if (xs.length === n) {
            const { minX, maxX, minY, maxY } = bounds();
            let tx: number;
            let ty: number;
            if (overrideRef.current.until > now) {
              tx = overrideRef.current.x;
              ty = overrideRef.current.y;
            } else if (pausedRef.current) {
              tx = xs[0];
              ty = ys[0];
            } else {
              const s = now / 1000;
              tx = w * (0.5 + 0.2 * Math.sin(s * 0.55));
              ty = h * (0.52 + 0.18 * Math.sin(s * 0.83 + 1.1));
            }
            tx = clamp(tx, minX, maxX);
            ty = clamp(ty, minY, maxY);
            const fc = 1 - Math.exp(-CARD_RATE * dt);
            xs[0] += (tx - xs[0]) * fc;
            ys[0] += (ty - ys[0]) * fc;
            const fl = 1 - Math.exp(-LAYER_RATE * dt);
            const maxGap = layerGap(w) * 1.5;
            for (let i = 1; i < n; i++) {
              xs[i] += (xs[i - 1] - xs[i]) * fl;
              ys[i] += (ys[i - 1] - ys[i]) * fl;
              const gx = xs[i] - xs[i - 1];
              const gy = ys[i] - ys[i - 1];
              const gd = Math.hypot(gx, gy);
              if (gd > maxGap) {
                xs[i] = xs[i - 1] + (gx / gd) * maxGap;
                ys[i] = ys[i - 1] + (gy / gd) * maxGap;
              }
            }
            place();
          }
        }
      }
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, inView, count, moveWith]);

  const aim = (e: PointerEvent<HTMLDivElement>) => {
    if (propsRef.current.moveWith !== 'pointer') return;
    const rect = e.currentTarget.getBoundingClientRect();
    overrideRef.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      until: performance.now() + POINTER_HOLD_MS,
    };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    aim(e);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || e.currentTarget.hasPointerCapture(e.pointerId)) aim(e);
  };

  const onPointerLeave = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    overrideRef.current = { ...overrideRef.current, until: 0 };
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' || e.key === 'Home') {
      e.preventDefault();
      nudgeRef.current = 0;
      overrideRef.current = { ...overrideRef.current, until: 0 };
      if (reducedRef.current) settleStatic();
      return;
    }
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    if (propsRef.current.moveWith === 'scroll') {
      const dir = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
      nudgeRef.current = clamp(nudgeRef.current + dir * 0.06, -0.5, 0.5);
      if (reducedRef.current) {
        headRef.current = clamp(0.8 + nudgeRef.current, 0, 1);
        layOnPath(headRef.current);
      }
      return;
    }
    const { w, h } = sizeRef.current;
    const move: [number, number] =
      e.key === 'ArrowLeft'
        ? [-KEY_STEP * w, 0]
        : e.key === 'ArrowRight'
          ? [KEY_STEP * w, 0]
          : e.key === 'ArrowUp'
            ? [0, -KEY_STEP * h]
            : [0, KEY_STEP * h];
    const now = performance.now();
    const fresh = overrideRef.current.until > now;
    const bx = fresh ? overrideRef.current.x : xsRef.current[0] ?? 0;
    const by = fresh ? overrideRef.current.y : ysRef.current[0] ?? 0;
    const { minX, maxX, minY, maxY } = bounds();
    overrideRef.current = {
      x: clamp(bx + move[0], minX, maxX),
      y: clamp(by + move[1], minY, maxY),
      until: now + POINTER_HOLD_MS,
    };
    if (reducedRef.current) {
      const n = propsRef.current.count;
      xsRef.current = Array.from({ length: n }, () => overrideRef.current.x);
      ysRef.current = Array.from({ length: n }, () => overrideRef.current.y);
      place();
    }
  };

  const behind = Array.from({ length: count - 1 }, (_, i) => i);

  return (
    <div
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      tabIndex={0}
      role="group"
      aria-label={`${number} ${headline}`}
      aria-description={HELP}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      {behind.map((i) => (
        <span
          key={i}
          ref={(el) => {
            layerRefs.current[i] = el;
          }}
          className={styles.layer}
          style={{ background: colorAt((i + 1) / (count - 1)), zIndex: count - i }}
          aria-hidden="true"
        />
      ))}
      <div ref={cardRef} className={styles.card}>
        <h2 className={styles.headline}>
          {number && (
            <span className={styles.badge} aria-hidden="true">
              {number}
            </span>
          )}
          {headline}
        </h2>
        <p className={styles.caption}>{caption}</p>
      </div>
      <span className={styles.grain} aria-hidden="true" />
      {!reduced && moveWith === 'pointer' && (
        <button
          type="button"
          className={styles.pauseButton}
          aria-label={paused ? ARIA_PLAY : ARIA_PAUSE}
          aria-pressed={paused}
          onClick={() => setPaused((v) => !v)}
        >
          <svg className={styles.pauseIcon} viewBox="0 0 12 12" aria-hidden="true" focusable="false">
            {paused ? (
              <path d="M2.5 1.2 L10.6 6 2.5 10.8 Z" />
            ) : (
              <>
                <rect x="1.6" y="1.2" width="2.9" height="9.6" rx="0.9" />
                <rect x="7.5" y="1.2" width="2.9" height="9.6" rx="0.9" />
              </>
            )}
          </svg>
        </button>
      )}
    </div>
  );
}
