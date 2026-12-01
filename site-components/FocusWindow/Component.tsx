import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export interface FocusWindowProps {
  /** Photo that sits blurred behind and sharp inside the window */
  image?: string;
  imageAlt?: string;
  /** Product name, first text column (press Enter for a new line) */
  productName?: string;
  /** Product details, second text column (press Enter for a new line) */
  productDetails?: string;
  buttonLabel?: string;
  buttonLink?: string;
  /** Window width as a share of the frame, 8 to 40 */
  windowWidth?: number;
  /** Where the window rests at first, 0 (left) to 100 (right) */
  startPosition?: number;
  /** How soft the background gets, 4 to 30 */
  blurStrength?: number;
  /** Label read by screen readers for the window */
  windowLabel?: string;
}

const DEFAULT_IMAGE =
  'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=1800&q=80&fit=crop';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function FocusWindow({
  image = DEFAULT_IMAGE,
  imageAlt = 'Woman in sunglasses and a red shirt against a teal sky',
  productName = 'petal frame\nsunglasses,',
  productDetails = 'hand-painted acetate\nuv400 lenses\n$128',
  buttonLabel = 'shop the look',
  buttonLink = '#',
  windowWidth = 15,
  startPosition = 60,
  blurStrength = 16,
  windowLabel = 'Focus window',
  className,
}: FocusWindowProps & { className?: string }) {
  const rawId = useId();
  const grainId = `grain${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;

  const width = clamp(windowWidth, 8, 40) / 100;
  const startHalf = width / 2;
  const start = clamp(clamp(startPosition, 0, 100) / 100, startHalf, 1 - startHalf);
  const blur = clamp(blurStrength, 4, 30);

  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sharpRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  // Half the window width as a share of the stage; never narrower than 96px on small screens.
  const halfRef = useRef(startHalf);

  // Animation state lives in a ref so dragging never re-renders React.
  const sim = useRef({
    x: start, // current centre, 0..1
    v: 0, // velocity
    target: start,
    open: 0, // 0 = closed slit, 1 = full height
    openFrom: 0,
    openStart: -1,
    lift: 0, // 0 resting, 1 held
    liftTarget: 0,
    raf: 0,
    last: 0,
    reduced: false,
    introduced: false,
    grabOffset: 0,
    dragging: false,
  });

  // Paint the current state straight to the DOM.
  const paint = () => {
    const s = sim.current;
    const sharp = sharpRef.current;
    const frame = frameRef.current;
    if (!sharp || !frame) return;
    const half = halfRef.current;
    const left = (s.x - half) * 100;
    const right = (1 - s.x - half) * 100;
    // Window opens from its middle outward, like an aperture.
    const k = ((1 - easeOutCubic(s.open)) / 2).toFixed(4);
    sharp.style.clipPath = clipFor(k, left, right);
    frame.style.left = `${left}%`;
    frame.style.width = `${half * 200}%`;
    frame.style.transform = `scaleY(${Math.max(0.001, easeOutCubic(s.open))})`;
    frame.style.opacity = String(Math.min(1, s.open * 3));
    frame.style.setProperty('--lift', s.lift.toFixed(3));
    frame.setAttribute('aria-valuenow', String(Math.round(((s.x - half) / Math.max(0.0001, 1 - half * 2)) * 100)));
  };

  const tick = (now: number) => {
    const s = sim.current;
    const dt = Math.min(0.032, s.last ? (now - s.last) / 1000 : 0.016);
    s.last = now;

    // Aperture opening tween.
    if (s.openStart >= 0) {
      const t = clamp((now - s.openStart) / 900, 0, 1);
      s.open = s.openFrom + (1 - s.openFrom) * t;
      if (t >= 1) s.openStart = -1;
    }

    // Spring that pulls the window toward its target (slight overshoot).
    if (s.reduced) {
      s.x = s.target;
      s.v = 0;
    } else {
      const k = s.dragging ? 520 : 170;
      const c = s.dragging ? 46 : 17;
      const a = (s.target - s.x) * k - s.v * c;
      s.v += a * dt;
      s.x += s.v * dt;
    }
    const half = halfRef.current;
    s.x = clamp(s.x, half - 0.02, 1 - half + 0.02);
    s.lift += (s.liftTarget - s.lift) * Math.min(1, dt * 14);

    paint();

    const settled =
      Math.abs(s.target - s.x) < 0.0004 &&
      Math.abs(s.v) < 0.0004 &&
      s.openStart < 0 &&
      Math.abs(s.liftTarget - s.lift) < 0.002;
    if (settled && !s.dragging) {
      s.x = s.target;
      s.v = 0;
      s.lift = s.liftTarget;
      paint();
      s.raf = 0;
      s.last = 0;
      return;
    }
    s.raf = requestAnimationFrame(tick);
  };

  const kick = () => {
    const s = sim.current;
    if (!s.raf) s.raf = requestAnimationFrame(tick);
  };

  // Track the window's real width; keep it usable on narrow screens.
  useEffect(() => {
    const stage = stageRef.current;
    const update = () => {
      const w = stage?.clientWidth || 0;
      const half = w > 0 ? Math.min(0.45, Math.max(width, 96 / w)) / 2 : width / 2;
      halfRef.current = half;
      const s = sim.current;
      s.target = clamp(s.target, half, 1 - half);
      s.x = clamp(s.x, half, 1 - half);
      paint();
    };
    update();
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(stage);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  useEffect(() => {
    const s = sim.current;
    const half = halfRef.current;
    s.target = clamp(start, half, 1 - half);
    if (s.introduced) kick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);

  // Intro: play once when the component scrolls into view.
  useEffect(() => {
    const root = rootRef.current;
    const s = sim.current;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    s.reduced = mq.matches;
    const onMq = () => {
      s.reduced = mq.matches;
    };
    mq.addEventListener('change', onMq);

    const intro = () => {
      if (s.introduced) return;
      s.introduced = true;
      root?.setAttribute('data-ready', 'true');
      if (s.reduced) {
        s.open = 1;
        s.x = s.target;
        paint();
        return;
      }
      // Window starts a little to the side and glides in while it opens.
      const half = halfRef.current;
      s.x = clamp(s.target + (s.target > 0.5 ? -0.16 : 0.16), half, 1 - half);
      s.v = 0;
      s.open = 0;
      s.openFrom = 0;
      s.openStart = performance.now() + 260;
      paint();
      window.setTimeout(kick, 260);
    };

    paint();
    let io: IntersectionObserver | undefined;
    if (root && 'IntersectionObserver' in window) {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            intro();
            io?.disconnect();
          }
        },
        { threshold: 0, rootMargin: '0px 0px -15% 0px' },
      );
      io.observe(root);
    } else {
      intro();
    }
    return () => {
      io?.disconnect();
      mq.removeEventListener('change', onMq);
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toUnit = (clientX: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return sim.current.target;
    return (clientX - rect.left) / rect.width;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('a')) return;
    const s = sim.current;
    const half = halfRef.current;
    const u = toUnit(e.clientX);
    const onWindow = Math.abs(u - s.x) <= half;
    s.grabOffset = onWindow ? s.x - u : 0;
    s.target = clamp(u + s.grabOffset, half, 1 - half);
    s.dragging = true;
    s.liftTarget = 1;
    if (s.open < 1) s.open = 1;
    e.currentTarget.setPointerCapture(e.pointerId);
    stageRef.current?.setAttribute('data-dragging', 'true');
    kick();
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = sim.current;
    if (!s.dragging) return;
    const half = halfRef.current;
    s.target = clamp(toUnit(e.clientX) + s.grabOffset, half, 1 - half);
    kick();
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = sim.current;
    if (!s.dragging) return;
    s.dragging = false;
    s.liftTarget = 0;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    stageRef.current?.removeAttribute('data-dragging');
    kick();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const s = sim.current;
    const half = halfRef.current;
    const step = e.shiftKey ? 0.15 : 0.05;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = s.target + step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = s.target - step;
    else if (e.key === 'Home') next = half;
    else if (e.key === 'End') next = 1 - half;
    if (next === null) return;
    e.preventDefault();
    s.target = clamp(next, half, 1 - half);
    if (s.open < 1) s.open = 1;
    kick();
  };

  const hasImage = Boolean(image);
  const startLeft = (start - startHalf) * 100;
  const startRight = (1 - start - startHalf) * 100;
  const hasCopy = Boolean(productName || productDetails || buttonLabel);

  return (
    <section ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')}>
      <div
        ref={stageRef}
        className={styles.stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className={styles.blurLayer} aria-hidden="true">
          <div className={styles.fallback} />
          {hasImage && (
            <img
              className={styles.blurImage}
              src={image}
              alt=""
              draggable={false}
              style={{ filter: `blur(${blur}px) grayscale(1) contrast(1.08) brightness(0.8)` }}
            />
          )}
          <span className={styles.scrim} />
        </div>

        <svg className={styles.grain} aria-hidden="true" focusable="false" preserveAspectRatio="none">
          <filter id={grainId}>
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter={`url(#${grainId})`} />
        </svg>

        {hasCopy && (
          <div className={styles.copy}>
            {productName && <h3 className={styles.name}>{productName}</h3>}
            {productDetails && <p className={styles.details}>{productDetails}</p>}
            {buttonLabel && (
              <a className={styles.button} href={buttonLink || '#'}>
                {buttonLabel}
              </a>
            )}
          </div>
        )}

        <div
          ref={sharpRef}
          className={styles.sharpLayer}
          style={{ clipPath: clipFor('0.5', startLeft, startRight) }}
        >
          <div className={styles.sharpFallback} />
          {hasImage && <img className={styles.sharpImage} src={image} alt={imageAlt} draggable={false} />}
        </div>

        <div
          ref={frameRef}
          className={styles.frame}
          role="slider"
          tabIndex={0}
          aria-label={windowLabel}
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(((start - startHalf) / Math.max(0.0001, 1 - width)) * 100)}
          aria-description="Drag, or use the arrow keys, to move the sharp window across the photo"
          onKeyDown={onKeyDown}
          style={{ inlineSize: `${width * 100}%`, left: `${startLeft}%`, opacity: 0 }}
        >
          <span className={styles.cross} aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}

// Clip the sharp photo to the window; k = 0.5 is a closed slit, 0 is fully open.
function clipFor(k: string, left: number, right: number) {
  const top = `calc(var(--win-top) + var(--win-height) * ${k})`;
  const bottom = `calc(100% - var(--win-top) - var(--win-height) + var(--win-height) * ${k})`;
  return `inset(${top} ${right}% ${bottom} ${left}%)`;
}

function easeOutCubic(t: number) {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}
