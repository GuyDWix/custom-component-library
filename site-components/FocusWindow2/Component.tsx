import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export interface FocusWindowProps {
  /** The photo: blurred in the background and sharp inside the focus window */
  image?: string;
  /** Describes the photo for screen readers and search */
  imageAlt?: string;
  /** Text on the right (press Enter for a new line) */
  productName?: string;
  /** Text on the left (press Enter for a new line) */
  productDetails?: string;
  /** Text of the link under the paragraphs */
  buttonLabel?: string;
  /** Where the link goes */
  buttonLink?: string;
  /** Show the icon next to the button text */
  showButtonIcon?: boolean;
  /** The icon next to the button text (an SVG or a PNG with a see-through background; it takes the icon colour) */
  buttonIcon?: string;
  /** Size of the focus window as a share of the frame width, 8 to 40 */
  windowWidth?: number;
  /** How blurred the background photo is, 0 (sharp) to 30 */
  blurStrength?: number;
}

// A thin arrow, used until the owner picks their own icon.
const DEFAULT_ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M2 8h11M9 3.5 13.5 8 9 12.5' stroke='%23000' stroke-width='1.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E";

// Default photo: keep exactly this photo as the default. Never swap it for a different photo.
// If importing it is slow or times out, retry the import with this same URL.
const DEFAULT_IMAGE =
  'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=1600&q=75&fit=crop';

// Where the window rests before the visitor moves the cursor (share of the frame width).
const start = 0.6;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function FocusWindow({
  image = DEFAULT_IMAGE,
  imageAlt = 'Woman in sunglasses and a red shirt against a teal sky',
  productName = 'petal frame\nsunglasses,',
  productDetails = 'hand-painted acetate\nuv400 lenses\n$128',
  buttonLabel = 'shop the look',
  buttonLink = '#',
  showButtonIcon = true,
  buttonIcon = DEFAULT_ICON,
  windowWidth = 22,
  blurStrength = 7,
  className,
}: FocusWindowProps & { className?: string }) {
  const rawId = useId();
  const grainId = `grain${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;

  const width = clamp(windowWidth, 8, 40) / 100;
  const blur = clamp(blurStrength, 0, 30);

  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  // Stage size in px, so the hole in the blur can be drawn as a path.
  const sizeRef = useRef({ w: 0, h: 0 });
  const maskKeyRef = useRef('');
  // Half the square's width and height as a share of the stage (the stage is not square).
  const halfRef = useRef({ w: width / 2, h: width / 2 });
  const restYRef = useRef(0.5);

  // Animation state lives in a ref so moving the window never re-renders React.
  const sim = useRef({
    x: start, // current centre, 0..1
    y: 0.5,
    vx: 0,
    vy: 0,
    tx: start, // target centre
    ty: 0.5,
    open: 0, // 0 = closed, 1 = full size
    openFrom: 0,
    openStart: -1,
    lift: 0, // 0 resting, 1 following
    liftTarget: 0,
    raf: 0,
    last: 0,
    reduced: false,
    introduced: false,
    touched: false,
    following: false,
    pressed: false,
  });

  // Paint the current state straight to the DOM.
  const paint = () => {
    const s = sim.current;
    const veil = veilRef.current;
    const frame = frameRef.current;
    if (!veil || !frame) return;
    const e = easeOutCubic(s.open);
    const hw = halfRef.current.w * e;
    const hh = halfRef.current.h * e;
    const left = (s.x - hw) * 100;
    const top = (s.y - hh) * 100;
    // Cut a hole in the blur exactly where the frame is, with the frame's own corners,
    // so the one photo underneath shows through sharp.
    const { w: W, h: H } = sizeRef.current;
    const vs = veil.style;
    if (W > 0 && H > 0 && hw > 0) {
      const fx = (s.x - hw) * W;
      const fy = (s.y - hh) * H;
      const fw = hw * 2 * W;
      const fh = hh * 2 * H;
      const r = readRadii(frame, fw, fh);
      // The window's shape only changes when its size or corners change; moving it just shifts the mask.
      const key = `${fw.toFixed(1)}|${fh.toFixed(1)}|${r.map((n) => n.toFixed(1)).join(',')}`;
      if (key !== maskKeyRef.current) {
        maskKeyRef.current = key;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fw}" height="${fh}"><path d="${roundedRect(0, 0, fw, fh, r)}"/></svg>`;
        const img = `url("data:image/svg+xml,${encodeURIComponent(svg)}"), linear-gradient(#000 0 0)`;
        vs.setProperty('mask-image', img);
        vs.setProperty('-webkit-mask-image', img);
        vs.setProperty('mask-repeat', 'no-repeat');
        vs.setProperty('-webkit-mask-repeat', 'no-repeat');
        vs.setProperty('mask-composite', 'exclude');
        vs.setProperty('-webkit-mask-composite', 'xor');
      }
      const size = `${fw}px ${fh}px, 100% 100%`;
      const pos = `${fx}px ${fy}px, 0 0`;
      vs.setProperty('mask-size', size);
      vs.setProperty('-webkit-mask-size', size);
      vs.setProperty('mask-position', pos);
      vs.setProperty('-webkit-mask-position', pos);
    } else if (maskKeyRef.current) {
      maskKeyRef.current = '';
      vs.setProperty('mask-image', 'none');
      vs.setProperty('-webkit-mask-image', 'none');
    }
    frame.style.left = `${left}%`;
    frame.style.top = `${top}%`;
    frame.style.width = `${hw * 200}%`;
    frame.style.height = `${hh * 200}%`;
    frame.style.opacity = String(Math.min(1, s.open * 3));
    frame.style.setProperty('--lift', s.lift.toFixed(3));
    frame.setAttribute('aria-valuenow', String(percentAcross(s.x, halfRef.current.w)));
    frame.setAttribute(
      'aria-valuetext',
      `${percentAcross(s.x, halfRef.current.w)}% across, ${percentAcross(s.y, halfRef.current.h)}% down`,
    );
  };

  const tick = (now: number) => {
    const s = sim.current;
    const dt = Math.min(0.032, s.last ? (now - s.last) / 1000 : 0.016);
    s.last = now;

    // Opening tween: the window grows from its centre.
    if (s.openStart >= 0) {
      const t = clamp((now - s.openStart) / 900, 0, 1);
      s.open = s.openFrom + (1 - s.openFrom) * t;
      if (t >= 1) s.openStart = -1;
    }

    // Springs that pull the window toward the cursor (a soft trail, slight overshoot at rest).
    if (s.reduced) {
      s.x = s.tx;
      s.y = s.ty;
      s.vx = 0;
      s.vy = 0;
    } else {
      const k = s.pressed ? 520 : s.following ? 260 : 170;
      const c = s.pressed ? 46 : s.following ? 28 : 17;
      s.vx += ((s.tx - s.x) * k - s.vx * c) * dt;
      s.vy += ((s.ty - s.y) * k - s.vy * c) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    const half = halfRef.current;
    s.x = clamp(s.x, half.w - 0.02, 1 - half.w + 0.02);
    s.y = clamp(s.y, half.h - 0.02, 1 - half.h + 0.02);
    s.lift += (s.liftTarget - s.lift) * Math.min(1, dt * 14);

    paint();

    const settled =
      Math.abs(s.tx - s.x) < 0.0004 &&
      Math.abs(s.ty - s.y) < 0.0004 &&
      Math.abs(s.vx) < 0.0004 &&
      Math.abs(s.vy) < 0.0004 &&
      s.openStart < 0 &&
      Math.abs(s.liftTarget - s.lift) < 0.002;
    if (settled && !s.pressed) {
      s.x = s.tx;
      s.y = s.ty;
      s.vx = 0;
      s.vy = 0;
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

  // Track the stage size: the window is a square, never smaller than 96px, never taller than the stage.
  useEffect(() => {
    const stage = stageRef.current;
    const update = () => {
      const w = stage?.clientWidth || 0;
      const h = stage?.clientHeight || 0;
      sizeRef.current = { w, h };
      if (w > 0 && h > 0) {
        const side = Math.min(Math.max(width * w, 96), Math.min(w, h) * 0.9);
        halfRef.current = { w: side / 2 / w, h: side / 2 / h };
        restYRef.current = h > w ? 0.3 : 0.5;
      }
      const s = sim.current;
      const half = halfRef.current;
      if (!s.touched) {
        s.ty = restYRef.current;
        if (!s.introduced) s.y = s.ty;
      }
      s.tx = clamp(s.tx, half.w, 1 - half.w);
      s.ty = clamp(s.ty, half.h, 1 - half.h);
      s.x = clamp(s.x, half.w, 1 - half.w);
      s.y = clamp(s.y, half.h, 1 - half.h);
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
    if (!s.touched) s.tx = clamp(start, half.w, 1 - half.w);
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
        s.x = s.tx;
        s.y = s.ty;
        paint();
        return;
      }
      // Window starts a little to the side and glides in while it opens from its centre.
      const half = halfRef.current;
      s.x = clamp(s.tx + (s.tx > 0.5 ? -0.12 : 0.12), half.w, 1 - half.w);
      s.y = s.ty;
      s.vx = 0;
      s.vy = 0;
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

  // Send the window's centre to where the pointer is.
  const follow = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const s = sim.current;
    const half = halfRef.current;
    s.tx = clamp((e.clientX - rect.left) / rect.width, half.w, 1 - half.w);
    s.ty = clamp((e.clientY - rect.top) / rect.height, half.h, 1 - half.h);
    s.touched = true;
    kick();
  };

  const onPointerEnter = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const s = sim.current;
    s.following = true;
    s.liftTarget = 1;
    follow(e);
  };

  const onPointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const s = sim.current;
    s.following = false;
    s.liftTarget = 0;
    kick();
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('a')) return;
    const s = sim.current;
    s.pressed = true;
    s.following = true;
    s.liftTarget = 1;
    if (s.open < 1) s.open = 1;
    follow(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    stageRef.current?.setAttribute('data-dragging', 'true');
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || sim.current.pressed) follow(e);
  };

  const endPress = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = sim.current;
    if (!s.pressed) return;
    s.pressed = false;
    if (e.pointerType !== 'mouse') {
      s.following = false;
      s.liftTarget = 0;
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    stageRef.current?.removeAttribute('data-dragging');
    kick();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const s = sim.current;
    const half = halfRef.current;
    const step = e.shiftKey ? 0.15 : 0.05;
    let nx = s.tx;
    let ny = s.ty;
    if (e.key === 'ArrowRight') nx += step;
    else if (e.key === 'ArrowLeft') nx -= step;
    else if (e.key === 'ArrowDown') ny += step;
    else if (e.key === 'ArrowUp') ny -= step;
    else if (e.key === 'Home') nx = half.w;
    else if (e.key === 'End') nx = 1 - half.w;
    else return;
    e.preventDefault();
    s.touched = true;
    s.tx = clamp(nx, half.w, 1 - half.w);
    s.ty = clamp(ny, half.h, 1 - half.h);
    if (s.open < 1) s.open = 1;
    kick();
  };

  const hasImage = Boolean(image);
  const hasCopy = Boolean(productName || productDetails || buttonLabel);

  return (
    <section ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')}>
      <div
        ref={stageRef}
        className={styles.stage}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPress}
        onPointerCancel={endPress}
      >
        {/* One photo only: whatever the owner styles on it shows in the blur and in the window. */}
        <div className={styles.photoLayer}>
          <div className={styles.fallback} aria-hidden="true" />
          {hasImage && <img className={styles.photo} src={image} alt={imageAlt} draggable={false} />}
        </div>

        {/* The blur sits over the photo with a hole cut where the window is. */}
        <div
          ref={veilRef}
          className={styles.veil}
          aria-hidden="true"
          style={{
            backdropFilter: `blur(${blur}px) saturate(1.05) brightness(0.72)`,
            WebkitBackdropFilter: `blur(${blur}px) saturate(1.05) brightness(0.72)`,
          }}
        >
          <span className={styles.scrim} />
          <svg className={styles.grain} focusable="false" preserveAspectRatio="none">
            <filter id={grainId}>
              <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
              <feColorMatrix type="saturate" values="0" />
            </filter>
            <rect width="100%" height="100%" filter={`url(#${grainId})`} />
          </svg>
        </div>

        {hasCopy && (
          <div className={styles.copy}>
            {productDetails && <p className={styles.details}>{productDetails}</p>}
            {productName && <h3 className={styles.name}>{productName}</h3>}
            {buttonLabel && (
              <a className={styles.button} href={buttonLink || '#'}>
                <span className={styles.buttonLabel}>{buttonLabel}</span>
                {showButtonIcon && buttonIcon && (
                  <span className={styles.arrow} aria-hidden="true">
                    <span
                      className={styles.buttonIcon}
                      style={{
                        maskImage: `url("${buttonIcon}")`,
                        WebkitMaskImage: `url("${buttonIcon}")`,
                      }}
                    />
                  </span>
                )}
              </a>
            )}
          </div>
        )}

        <div
          ref={frameRef}
          className={styles.frame}
          role="slider"
          tabIndex={0}
          aria-label="Focus window"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(start * 100)}
          aria-description="Move the pointer, or use the arrow keys, to move the sharp window around the photo"
          onKeyDown={onKeyDown}
          onTransitionEnd={(e) => {
            // The owner changed the frame's corners in the editor: redraw the hole to match.
            if (e.target === e.currentTarget && e.propertyName.includes('radius')) paint();
          }}
          style={{ left: `${start * 100}%`, top: '50%', width: 0, height: 0, opacity: 0 }}
        >
          <span className={styles.cross} aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}

// How far across the free travel the window's centre is, as 0 to 100.
function percentAcross(centre: number, half: number) {
  return Math.round(clamp((centre - half) / Math.max(0.0001, 1 - half * 2), 0, 1) * 100);
}

type Radii = [number, number, number, number];

// The frame's corner radii in px (top-left, top-right, bottom-right, bottom-left).
function readRadii(el: HTMLElement, w: number, h: number): Radii {
  const cs = getComputedStyle(el);
  const toPx = (v: string, size: number) => {
    const n = parseFloat(v) || 0;
    return v.trim().split(/\s+/)[0].endsWith('%') ? (n / 100) * size : n;
  };
  const base = Math.min(w, h);
  const max = base / 2;
  return [
    cs.borderTopLeftRadius,
    cs.borderTopRightRadius,
    cs.borderBottomRightRadius,
    cs.borderBottomLeftRadius,
  ].map((v) => clamp(toPx(v, base), 0, max)) as Radii;
}

function roundedRect(x: number, y: number, w: number, h: number, [tl, tr, br, bl]: Radii) {
  const f = (n: number) => n.toFixed(2);
  return (
    `M${f(x + tl)} ${f(y)}H${f(x + w - tr)}` +
    (tr ? `A${f(tr)} ${f(tr)} 0 0 1 ${f(x + w)} ${f(y + tr)}` : '') +
    `V${f(y + h - br)}` +
    (br ? `A${f(br)} ${f(br)} 0 0 1 ${f(x + w - br)} ${f(y + h)}` : '') +
    `H${f(x + bl)}` +
    (bl ? `A${f(bl)} ${f(bl)} 0 0 1 ${f(x)} ${f(y + h - bl)}` : '') +
    `V${f(y + tl)}` +
    (tl ? `A${f(tl)} ${f(tl)} 0 0 1 ${f(x + tl)} ${f(y)}` : '') +
    'Z'
  );
}

function easeOutCubic(t: number) {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}
