Create a custom element called "Product Callouts". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: product photo, photo description, background image (optional; leave empty for the plain stone background), callouts (label, text, and where the point sits on the photo across and down in %, up to 5), lens magnification. Add other settings if they help.

The site owner must be able to select and style each of these separately: background, product photo, callout label pills, callout texts, leader lines, magnifying lens.

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface ProductCallout {
  label: string;
  text: string;
  /** Where the point sits on the photo, from the left edge, 0 to 100 */
  x?: number;
  /** Where the point sits on the photo, from the top edge, 0 to 100 */
  y?: number;
}

export interface ProductCalloutsProps {
  image?: string;
  imageAlt?: string;
  backgroundImage?: string;
  callouts?: ProductCallout[];
  lensZoom?: number;
  className?: string;
}

export const defaultCallouts: ProductCallout[] = [
  { label: 'Cap', text: 'Brushed silver cap, fully recyclable', x: 50, y: 32 },
  { label: 'Lime', text: 'Brightens and tones tired skin', x: 30, y: 66 },
  { label: 'Bottle', text: '200 ml tinted glass that shields from light', x: 42, y: 70 },
  { label: 'Green tea', text: 'Rich in antioxidants for clear skin', x: 50, y: 57 },
  { label: 'Lavender', text: 'Calms and soothes redness', x: 74, y: 63 },
];

type Spot = { fx: number; fy: number };
type Leader = { d: string };

const MAX_CALLOUTS = 5;
const WIDE_AT = 760;
const LENS_SIZE = 0.4;

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const autoSpot = (index: number, startCount: number, total: number): Spot => {
  const atStart = index < startCount;
  const k = atStart ? index : index - startCount;
  const n = atStart ? startCount : total - startCount;
  const [top, bottom] = atStart ? [0.3, 0.7] : [0.42, 0.78];
  const fy = n > 1 ? top + ((bottom - top) * k) / (n - 1) : (top + bottom) / 2;
  return { fx: atStart ? 0.3 + 0.1 * k : 0.7 - 0.1 * k, fy };
};

const spotFor = (c: ProductCallout, index: number, startCount: number, total: number): Spot => {
  const auto = autoSpot(index, startCount, total);
  return {
    fx: typeof c.x === 'number' && Number.isFinite(c.x) ? clamp(c.x, 4, 96) / 100 : auto.fx,
    fy: typeof c.y === 'number' && Number.isFinite(c.y) ? clamp(c.y, 4, 96) / 100 : auto.fy,
  };
};

const offsetIn = (el: HTMLElement, stage: HTMLElement) => {
  let x = el.offsetWidth / 2;
  let y = el.offsetHeight / 2;
  let node: HTMLElement | null = el;
  while (node && node !== stage) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y };
};

export default function ProductCallouts({
  image = 'https://static.wixstatic.com/media/2245eb_f8d6c0df51ed4d1f8a1027d5194fdd38~mv2.png',
  imageAlt = 'Balancing toner in a green glass bottle with lime, lavender and driftwood on water',
  backgroundImage = '',
  callouts = defaultCallouts,
  lensZoom = 2,
  className,
}: ProductCalloutsProps) {
  const items = callouts.slice(0, MAX_CALLOUTS);
  const startCount = Math.ceil(items.length / 2);
  const spots = items.map((c, i) => spotFor(c, i, startCount, items.length));
  const zoom = clamp(Number.isFinite(lensZoom) ? lensZoom : 2, 1.2, 3);

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const pinRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const lastPointer = useRef('mouse');

  const [phase, setPhase] = useState<'armed' | 'play'>('armed');
  const [active, setActive] = useState<number | null>(null);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const spotKey = spots.map((s) => `${s.fx},${s.fy}`).join('|');
  const lensAt = active ?? 0;
  const lensSpot = spots[lensAt] ?? { fx: 0.5, fy: 0.5 };

  const measure = useCallback(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    const frame = frameRef.current;
    if (!root || !stage || !frame) return;
    if (root.clientWidth < WIDE_AT) {
      setLeaders([]);
      return;
    }
    const frameAt = offsetIn(frame, stage);
    const fw = frame.offsetWidth;
    const fh = frame.offsetHeight;
    const left = frameAt.x - fw / 2;
    const top = frameAt.y - fh / 2;
    const fixed = spotKey.split('|').map((p) => p.split(',').map(Number));
    // One clean bend: straight down or up from the point, then across to the text.
    const next = fixed.map(([fx, fy], i) => {
      const pin = pinRefs.current[i];
      if (!pin) return { d: '' };
      const a = { x: left + fx * fw, y: top + fy * fh };
      const t = offsetIn(pin, stage);
      const d =
        Math.abs(t.y - a.y) > 3
          ? `M${a.x.toFixed(1)} ${a.y.toFixed(1)} V${t.y.toFixed(1)} H${t.x.toFixed(1)}`
          : `M${a.x.toFixed(1)} ${a.y.toFixed(1)} H${t.x.toFixed(1)}`;
      return { d };
    });
    setBox({ w: stage.offsetWidth, h: stage.offsetHeight });
    setLeaders(next);
  }, [spotKey]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(root);
    if (stageRef.current) ro.observe(stageRef.current);
    return () => ro.disconnect();
  }, [measure]);

  useEffect(() => {
    const root = rootRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!root || reduced || typeof IntersectionObserver === 'undefined') {
      setPhase('play');
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setPhase('play');
        io.disconnect();
      },
      { threshold: 0.2 },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  const notePointer = (e: PointerEvent) => {
    lastPointer.current = e.pointerType;
  };

  const onEnter = (i: number) => (e: PointerEvent) => {
    notePointer(e);
    if (e.pointerType === 'mouse') setActive(i);
  };

  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') setActive(null);
  };

  const onTap = (i: number) => {
    if (lastPointer.current === 'mouse') return;
    setActive((cur) => (cur === i ? null : i));
  };

  const shown = phase === 'play';
  const focused = active !== null;
  const stageStyle = {
    '--pc-sx': `${(lensSpot.fx * 100).toFixed(2)}%`,
    '--pc-sy': `${(lensSpot.fy * 100).toFixed(2)}%`,
  } as CSSProperties;
  const lensStyle = { '--pc-k': (zoom / LENS_SIZE).toFixed(3) } as CSSProperties;

  const renderCallout = (c: ProductCallout, i: number) => {
    const isActive = active === i;
    const atStart = i < startCount;
    return (
      <li key={i} className={styles.item} style={{ '--i': i } as CSSProperties}>
        <button
          type="button"
          className={cx(
            styles.callout,
            atStart && styles.calloutStart,
            focused && !isActive && styles.calloutDim,
          )}
          aria-pressed={isActive}
          aria-description="Shows this detail under the magnifying lens"
          onPointerEnter={onEnter(i)}
          onPointerLeave={onLeave}
          onPointerDown={notePointer}
          onClick={() => onTap(i)}
          onFocus={() => setActive(i)}
          onBlur={() => setActive(null)}
        >
          <span className={cx(styles.marker, shown ? styles.markerShown : styles.markerHidden, isActive && styles.markerActive)} aria-hidden="true">
            {i + 1}
          </span>
          <span
            ref={(el) => {
              pinRefs.current[i] = el;
            }}
            className={cx(styles.pin, atStart && styles.pinStart)}
            aria-hidden="true"
          />
          <span className={cx(styles.copy, atStart && styles.copyStart, shown ? styles.copyShown : styles.copyHidden)}>
            <span className={cx(styles.label, isActive && styles.labelActive)}>{c.label}</span>
            <span className={styles.text}>{c.text}</span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <div ref={rootRef} className={cx(styles.root, className)}>
      {backgroundImage ? (
        <>
          <img className={cx(styles.backdrop, shown && styles.backdropShown)} src={backgroundImage} alt="" aria-hidden="true" draggable={false} />
          <span className={styles.wash} aria-hidden="true" />
        </>
      ) : (
        <>
          <span className={cx(styles.keylight, shown && styles.keylightShown)} aria-hidden="true" />
          <span className={styles.sweep} aria-hidden="true" />
        </>
      )}

      <figure className={styles.figure} aria-label={imageAlt || 'Product details'}>
        <div ref={stageRef} className={styles.stage} style={stageStyle}>
          <div className={cx(styles.product, shown && styles.productShown)}>
            <span className={cx(styles.cast, shown && styles.castShown)} aria-hidden="true" />
            <div ref={frameRef} className={cx(styles.frame, shown && styles.frameShown)}>
              <span className={styles.fallback} aria-hidden="true" />
              {image && (
                <div className={cx(styles.focusPull, shown && styles.focusPullShown)}>
                  <img
                    className={cx(styles.photo, focused && styles.photoFocused)}
                    src={image}
                    alt={imageAlt}
                    draggable={false}
                    onLoad={measure}
                  />
                </div>
              )}
              <span className={styles.vignette} aria-hidden="true" />
              <span className={cx(styles.shade, focused && styles.shadeFocused)} aria-hidden="true" />
              {spots.map((s, i) => (
                <span
                  key={i}
                  className={cx(styles.anchor, active === i && styles.anchorActive, shown ? styles.anchorShown : styles.anchorHidden)}
                  style={{ insetInlineStart: `${s.fx * 100}%`, insetBlockStart: `${s.fy * 100}%`, '--i': i } as CSSProperties}
                  aria-hidden="true"
                >
                  <span className={cx(styles.ripple, shown && styles.rippleShown)} />
                  <span className={styles.anchorNum}>{i + 1}</span>
                </span>
              ))}
              <span className={styles.edge} aria-hidden="true" />
            </div>

            {image && items.length > 0 && (
              <span className={cx(styles.lens, focused && styles.lensFocused, shown ? styles.lensShown : styles.lensHidden)} style={lensStyle} aria-hidden="true">
                <span className={styles.lensView}>
                  <img className={styles.lensPhoto} src={image} alt="" draggable={false} />
                </span>
                <span className={styles.lensGlass} />
                <span className={styles.lensMark}>
                  <span className={styles.anchorNum}>{lensAt + 1}</span>
                </span>
              </span>
            )}
          </div>

          <ul className={styles.columnStart} aria-label="Product details">
            {items.slice(0, startCount).map((c, i) => renderCallout(c, i))}
          </ul>

          {items.length > startCount && (
            <ul className={styles.columnEnd} aria-label="More product details">
              {items.slice(startCount).map((c, j) => renderCallout(c, startCount + j))}
            </ul>
          )}

          {leaders.length > 0 && (
            <svg className={styles.leaders} width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden="true">
              {leaders.map((l, i) => (
                <g key={i} className={cx(styles.leader, focused && active !== i && styles.leaderDim)} style={{ '--i': i } as CSSProperties}>
                  <path className={cx(styles.line, shown ? styles.lineShown : styles.lineHidden, active === i && styles.lineActive)} d={l.d} pathLength={1} />
                </g>
              ))}
            </svg>
          )}
        </div>
      </figure>
    </div>
  );
}
```

```css
@property --pc-sx {
  syntax: '<percentage>';
  inherits: true;
  initial-value: 50%;
}

@property --pc-sy {
  syntax: '<percentage>';
  inherits: true;
  initial-value: 50%;
}

.root {
  --accent: #1f3d14;

  position: relative;
  isolation: isolate;
  overflow: clip;
  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  padding-block: 32px 36px;
  padding-inline: 20px;
  border-radius: 28px;
  background: #e6e5da;
  color: #16241a;
  font-family: 'Public Sans', 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  accent-color: var(--accent);
}

.label::selection,
.text::selection {
  background: var(--accent);
  color: #ffffff;
}

.backdrop {
  position: absolute;
  inset: 0;
  z-index: -1;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
  pointer-events: none;
  user-select: none;
}

.wash {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: color-mix(in srgb, #ffffff 40%, transparent);
}

.keylight,
.sweep {
  position: absolute;
  pointer-events: none;
  z-index: -1;
}

.keylight {
  inset-block-start: -18%;
  inset-inline-start: 0;
  inline-size: 100%;
  block-size: 90%;
  background: radial-gradient(42% 60% at 50% 34%, color-mix(in srgb, #ffffff 40%, transparent) 0%, color-mix(in srgb, #ffffff 0%, transparent) 72%);
  transform-origin: 50% 34%;
}

.sweep {
  inset: 0;
  background: radial-gradient(120% 70% at 50% 108%, color-mix(in srgb, #cfcebf 0%, transparent) 0%, transparent 60%);
}

.figure {
  margin: 0;
}

.stage {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: 'product' 'start' 'end';
  justify-items: stretch;
}

/* product hero */
.product {
  grid-area: product;
  position: relative;
  justify-self: center;
  inline-size: min(88%, 360px);
  z-index: 1;
}

.cast {
  position: absolute;
  z-index: -1;
  inset-block: 30% -6%;
  inset-inline: 14% -8%;
  border-radius: 8px;
  background: radial-gradient(closest-side, rgba(25, 45, 30, 0.42), rgba(25, 45, 30, 0.16) 60%, transparent);
  filter: blur(28px);
  transform: skewX(-5deg);
}

.frame {
  position: relative;
  aspect-ratio: 4 / 5;
  border-radius: 10px;
  overflow: hidden;
  background: #d6e2cc;
  box-shadow:
    0 1px 2px rgba(25, 45, 30, 0.18),
    0 30px 60px -28px rgba(25, 45, 30, 0.55);
}

.fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background:
    radial-gradient(38% 30% at 50% 30%, color-mix(in srgb, #ffffff 42%, transparent), transparent 70%),
    radial-gradient(26% 46% at 50% 62%, color-mix(in srgb, #e0ecd2 55%, transparent), transparent 72%),
    linear-gradient(180deg, #a9c493 0%, #d6e2cc 62%, #5f8a4a 100%);
}

.focusPull {
  position: absolute;
  inset: 0;
}

.photo {
  display: block;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
  user-select: none;
  transform: scale(1.02);
  transform-origin: var(--pc-sx) var(--pc-sy);
  transition: transform 900ms cubic-bezier(0.16, 1, 0.3, 1);
}

.photoFocused {
  transform: scale(1.06);
}

.vignette {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(90% 70% at 50% 40%, transparent 60%, color-mix(in srgb, #1c3020 28%, transparent) 100%);
}

.shade {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: color-mix(in srgb, #1c3020 34%, transparent);
  mask-image: radial-gradient(circle at var(--pc-sx) var(--pc-sy), transparent 22%, #000 34%);
  opacity: 0;
  transition:
    opacity 420ms cubic-bezier(0.16, 1, 0.3, 1),
    --pc-sx 820ms cubic-bezier(0.34, 1.2, 0.4, 1),
    --pc-sy 820ms cubic-bezier(0.34, 1.2, 0.4, 1);
}

.shadeFocused {
  opacity: 1;
}

.anchor {
  position: absolute;
  z-index: 2;
  display: grid;
  place-items: center;
  inline-size: 26px;
  block-size: 26px;
  margin-inline-start: -13px;
  margin-block-start: -13px;
  border-radius: 50%;
  background: #ffffff;
  color: #16241a;
  box-shadow: 0 4px 12px -2px rgba(25, 45, 30, 0.45);
  transition: transform 420ms cubic-bezier(0.16, 1, 0.3, 1);
}

.anchorActive {
  transform: scale(1.16);
}

.anchorNum {
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.ripple {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1px solid #ffffff;
  opacity: 0;
}

.edge {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.22),
    inset 0 1px 0 rgba(255, 255, 255, 0.4);
}

/* the magnifying lens */
.lens {
  position: absolute;
  z-index: 3;
  inset-inline-start: var(--pc-sx);
  inset-block-start: var(--pc-sy);
  inline-size: 40%;
  aspect-ratio: 1;
  border-radius: 50%;
  pointer-events: none;
  transform: translate(-50%, -50%);
  transition:
    --pc-sx 820ms cubic-bezier(0.34, 1.2, 0.4, 1),
    --pc-sy 820ms cubic-bezier(0.34, 1.2, 0.4, 1),
    transform 620ms cubic-bezier(0.16, 1, 0.3, 1);
  filter: drop-shadow(0 22px 22px rgba(25, 45, 30, 0.32));
}

.lensFocused {
  transform: translate(-50%, -50%) scale(1.08);
}

.lensView {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  overflow: hidden;
  background: #d6e2cc;
}

.lensPhoto {
  position: absolute;
  inset-inline-start: calc(50% - var(--pc-sx) * var(--pc-k));
  inset-block-start: calc(50% - var(--pc-sy) * var(--pc-k) * 1.25);
  inline-size: calc(var(--pc-k) * 100%);
  block-size: calc(var(--pc-k) * 125%);
  max-inline-size: none;
  object-fit: cover;
  user-select: none;
}

.lensGlass {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background:
    radial-gradient(30% 18% at 33% 20%, color-mix(in srgb, #ffffff 80%, transparent), transparent 72%),
    radial-gradient(circle at 50% 50%, transparent 60%, color-mix(in srgb, #1c3020 18%, transparent) 86%, color-mix(in srgb, #ffffff 55%, transparent) 98%);
  box-shadow:
    0 0 0 1px color-mix(in srgb, #1c3020 30%, transparent),
    inset 0 0 0 2px color-mix(in srgb, #ffffff 92%, transparent),
    inset 0 0 0 5px color-mix(in srgb, #eef4e6 38%, transparent),
    inset -12px -16px 28px color-mix(in srgb, #ffffff 42%, transparent),
    inset 10px 14px 26px color-mix(in srgb, #1c3020 30%, transparent);
}

.lensMark {
  position: absolute;
  inset-inline-start: 50%;
  inset-block-start: 50%;
  display: grid;
  place-items: center;
  inline-size: 26px;
  block-size: 26px;
  margin-inline-start: -13px;
  margin-block-start: -13px;
  border-radius: 50%;
  background: #ffffff;
  color: #16241a;
  box-shadow: 0 4px 12px -2px rgba(25, 45, 30, 0.45);
}

/* callouts */

.columnStart,
.columnEnd {
  position: relative;
  z-index: 4;
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.columnStart {
  grid-area: start;
  margin-block-start: 28px;
  border-block-start: 1px solid color-mix(in srgb, #16241a 12%, transparent);
}

.columnEnd {
  grid-area: end;
}

.item {
  display: block;
  border-block-end: 1px solid color-mix(in srgb, #16241a 12%, transparent);
}

.callout {
  position: relative;
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr);
  align-items: start;
  column-gap: 16px;
  inline-size: 100%;
  min-block-size: 44px;
  margin: 0;
  padding-block: 16px;
  padding-inline: 0;
  border: 0;
  border-radius: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: opacity 320ms cubic-bezier(0.16, 1, 0.3, 1);
}

.callout:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 4px;
  border-radius: 4px;
}

.calloutDim {
  opacity: 0.4;
}

.marker {
  display: grid;
  place-items: center;
  inline-size: 26px;
  block-size: 26px;
  border-radius: 50%;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: #ffffff;
  background: #16241a;
  transition:
    transform 420ms cubic-bezier(0.16, 1, 0.3, 1),
    background-color 320ms cubic-bezier(0.16, 1, 0.3, 1);
}

.markerActive {
  transform: scale(1.12);
  background: var(--accent);
}

.pin {
  display: none;
}

.copy {
  display: grid;
  justify-items: start;
  gap: 8px;
  min-inline-size: 0;
}

.label {
  max-inline-size: 100%;
  box-sizing: border-box;
  padding-block: 5px;
  padding-inline: 14px;
  border: 1px solid color-mix(in srgb, #16241a 55%, transparent);
  border-radius: 999px;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #16241a;
  overflow-wrap: anywhere;
  transition:
    color 320ms cubic-bezier(0.16, 1, 0.3, 1),
    border-color 320ms cubic-bezier(0.16, 1, 0.3, 1),
    background-color 320ms cubic-bezier(0.16, 1, 0.3, 1);
}

.labelActive {
  color: #16241a;
  border-color: #16241a;
  background: #def993;
}

.text {
  font-size: 17px;
  font-weight: 300;
  line-height: 1.45;
  color: #666664;
  text-wrap: pretty;
  overflow-wrap: anywhere;
}

/* leader lines */
.leaders {
  position: absolute;
  inset-block-start: 0;
  inset-inline-start: 0;
  z-index: 3;
  overflow: visible;
  pointer-events: none;
}

.leader {
  transition: opacity 320ms cubic-bezier(0.16, 1, 0.3, 1);
}

.leaderDim {
  opacity: 0.2;
}

.line {
  fill: none;
  stroke: #16241a;
  stroke-width: 1;
  stroke-linejoin: miter;
  stroke-dasharray: 1;
  shape-rendering: geometricPrecision;
  transition: stroke-width 320ms cubic-bezier(0.16, 1, 0.3, 1);
}

.lineActive {
  stroke-width: 1.75;
}

/* entrance: light → product rises and pulls focus → anchors → lines → facts → lens lands */
.backdropShown {
  animation: fade 1400ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.keylightShown {
  animation: light 1400ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.productShown {
  animation: push 1700ms cubic-bezier(0.16, 1, 0.3, 1) 80ms both;
}

.frameShown {
  animation: wipe 1000ms cubic-bezier(0.65, 0, 0.35, 1) 80ms both;
}

.focusPullShown {
  animation: focus 1600ms cubic-bezier(0.16, 1, 0.3, 1) 120ms both;
}

.castShown {
  animation: fade 1200ms cubic-bezier(0.16, 1, 0.3, 1) 400ms both;
}

.copyHidden,
.markerHidden,
.anchorHidden,
.lensHidden {
  opacity: 0;
}

.lineHidden {
  stroke-dashoffset: 1;
}

.anchorShown {
  animation: pop 560ms cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc(860ms + var(--i) * 130ms);
}

.rippleShown {
  animation: ripple 1100ms cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc(940ms + var(--i) * 130ms);
}

.lineShown {
  animation: draw 760ms cubic-bezier(0.65, 0, 0.35, 1) both;
  animation-delay: calc(1020ms + var(--i) * 130ms);
}

.markerShown {
  animation: pop 480ms cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc(940ms + var(--i) * 110ms);
}

.copyShown {
  animation: rise 720ms cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc(1540ms + var(--i) * 130ms);
}

.lensShown {
  animation: land 1100ms cubic-bezier(0.16, 1, 0.3, 1) 1900ms both;
}

@keyframes light {
  from {
    opacity: 0;
    transform: scale(0.7);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes push {
  from {
    transform: scale(0.94) translateY(20px);
  }
  to {
    transform: none;
  }
}

@keyframes wipe {
  from {
    clip-path: inset(100% 0 0 0 round 10px);
  }
  to {
    clip-path: inset(0 0 0 0 round 10px);
  }
}

@keyframes focus {
  from {
    transform: scale(1.18);
    filter: blur(10px) brightness(1.2);
  }
  to {
    transform: none;
    filter: none;
  }
}

@keyframes fade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes land {
  0% {
    opacity: 0;
    transform: translate(-50%, -70%) scale(0.5);
  }
  55% {
    opacity: 1;
    transform: translate(-50%, -48%) scale(1.04, 0.96);
  }
  78% {
    transform: translate(-50%, -51%) scale(0.98, 1.02);
  }
  100% {
    opacity: 1;
    transform: translate(-50%, -50%);
  }
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes pop {
  0% {
    opacity: 0;
    transform: scale(0.2);
  }
  60% {
    opacity: 1;
    transform: scale(1.15);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes ripple {
  0% {
    opacity: 0.9;
    transform: scale(1);
  }
  100% {
    opacity: 0;
    transform: scale(3.2);
  }
}

@keyframes draw {
  from {
    stroke-dashoffset: 1;
  }
  to {
    stroke-dashoffset: 0;
  }
}

@container (min-width: 760px) {
  .root {
    padding-block: 36px;
    padding-inline: 56px;
  }

  .stage {
    grid-template-columns: minmax(0, 1fr) minmax(320px, 1.3fr) minmax(0, 1fr);
    grid-template-areas: 'start product end';
    column-gap: 72px;
    align-items: center;
  }

  .product {
    inline-size: 100%;
    max-inline-size: 440px;
    align-self: center;
  }

  .columnStart,
  .columnEnd {
    align-self: stretch;
    align-content: space-between;
    row-gap: 28px;
  }

  .columnStart {
    margin-block-start: 0;
    padding-block: 6% 22%;
  }

  .columnEnd {
    padding-block: 22% 6%;
  }

  .item,
  .columnStart {
    border-block: 0;
  }

  .callout {
    grid-template-columns: minmax(0, 1fr);
    padding-block: 6px;
  }

  .marker,
  .anchorNum {
    display: none;
  }

  .anchor,
  .lensMark {
    inline-size: 12px;
    block-size: 12px;
    margin-inline-start: -6px;
    margin-block-start: -6px;
    background: transparent;
    box-shadow:
      inset 0 0 0 1px #16241a,
      0 0 0 1px color-mix(in srgb, #ffffff 45%, transparent);
  }

  .anchorActive {
    transform: scale(1.3);
  }

  .pin {
    display: block;
    position: absolute;
    inset-block-start: 21px;
    inset-inline-start: -18px;
    inline-size: 1px;
    block-size: 1px;
  }

  .pinStart {
    inset-inline-start: auto;
    inset-inline-end: -18px;
  }

  .calloutStart {
    text-align: end;
  }

  .copyStart {
    justify-items: end;
  }
}

@media (prefers-reduced-motion: reduce) {
  .photo,
  .shade,
  .lens,
  .anchor,
  .marker,
  .line {
    transition: opacity 200ms ease;
  }

  .photoFocused {
    transform: scale(1.02);
  }

  .lensFocused {
    transform: translate(-50%, -50%);
  }

  .keylightShown,
  .backdropShown,
  .productShown,
  .frameShown,
  .focusPullShown,
  .castShown,
  .anchorShown,
  .rippleShown,
  .lineShown,
  .markerShown,
  .copyShown,
  .lensShown {
    animation: none;
  }

  .copyHidden,
  .markerHidden,
  .anchorHidden,
    .lensHidden {
    opacity: 1;
  }

  .lineHidden {
    stroke-dashoffset: 0;
  }
}
```
