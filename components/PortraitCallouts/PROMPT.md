Create a custom element called "Product Callouts". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: background image (the photo that fills the whole component), background image description, callouts (label, text, and where the point sits on the photo across and down in %, up to 5), lens magnification, line shape (right angle, straight or curved), line length (how far each line reaches towards its label, 30 to 100%). Add other settings if they help.

The site owner must be able to select and style each of these separately: background image, callout label buttons, callout texts, lines, magnifying lens.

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
  /** The photo that fills the whole component */
  backgroundImage?: string;
  backgroundImageAlt?: string;
  callouts?: ProductCallout[];
  lensZoom?: number;
  /** How the lines run from each point to its label */
  lineShape?: LineShape;
  /** How far each line reaches towards its label, 30 to 100 (%) */
  lineLength?: number;
  className?: string;
}

export type LineShape = 'right-angle' | 'straight' | 'curved';

export const defaultCallouts: ProductCallout[] = [
  { label: 'Air plant', text: 'Soft silver-green botanical, grown without soil', x: 36, y: 24 },
  { label: 'Mirror cap', text: 'Polished chrome lid that seals in freshness', x: 42, y: 45.3 },
  { label: 'Pump tab', text: 'Press once for a single, measured dose', x: 47, y: 64 },
  { label: 'Frosted glass', text: 'Rose-tinted glass that protects the oil from light', x: 64, y: 48 },
  { label: 'Label', text: 'Face oil, 30 ml', x: 55, y: 58 },
];

type Spot = { fx: number; fy: number };
type Leader = { d: string; ax: number; ay: number };

const MAX_CALLOUTS = 5;
const WIDE_AT = 900;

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
  backgroundImage = 'https://static.wixstatic.com/media/2245eb_f8d6c0df51ed4d1f8a1027d5194fdd38~mv2.png',
  backgroundImageAlt = "L'Aura face oil in a frosted rose glass jar with a mirror-silver cap, beside an air plant and a green budded stem",
  callouts = defaultCallouts,
  lensZoom = 2,
  lineShape = 'right-angle',
  lineLength = 100,
  className,
}: ProductCalloutsProps) {
  const items = callouts.slice(0, MAX_CALLOUTS);
  const startCount = Math.ceil(items.length / 2);
  const spots = items.map((c, i) => spotFor(c, i, startCount, items.length));
  const reach = clamp(Number.isFinite(lineLength) ? lineLength : 100, 30, 100) / 100;
  const zoom = clamp(Number.isFinite(lensZoom) ? lensZoom : 2, 1.2, 3);

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const pinRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const lastPointer = useRef('mouse');

  const [phase, setPhase] = useState<'armed' | 'play'>('armed');
  const [active, setActive] = useState<number | null>(null);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const spotKey = spots.map((s) => `${s.fx},${s.fy}`).join('|');
  const lastActive = useRef(0);
  const prevActive = useRef<number | null>(null);
  const hiddenAt = useRef(0);
  // The lens only shows while a fact is hovered, focused or tapped. When it was hidden for a
  // moment, it appears right on the new spot instead of gliding in from the old one.
  const lensAt = active ?? lastActive.current;
  const lensSnap = active !== null && prevActive.current === null && Date.now() - hiddenAt.current > 500;
  useEffect(() => {
    if (active !== null) lastActive.current = active;
    else if (prevActive.current !== null) hiddenAt.current = Date.now();
    prevActive.current = active;
  }, [active]);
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
      if (!pin) return { d: '', ax: 0, ay: 0 };
      const a = { x: left + fx * fw, y: top + fy * fh };
      const lab = labelRefs.current[i];
      // Every line stops the same distance (10px) from its label pill, on the pill's near side.
      const t = lab ? offsetIn(lab, stage) : offsetIn(pin, stage);
      if (lab) t.x += (i < startCount ? 1 : -1) * (lab.offsetWidth / 2 + 10);
      // Start each line at the edge of the small ring, so nothing is drawn inside it.
      const gap = 7;
      const vertical = Math.abs(t.y - a.y) > 3;
      const f = (n: number) => n.toFixed(1);
      let d: string;
      if (lineShape === 'straight') {
        const dx = t.x - a.x;
        const dy = t.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        d = `M${f(a.x + (dx / len) * gap)} ${f(a.y + (dy / len) * gap)} L${f(t.x)} ${f(t.y)}`;
      } else if (!vertical || Math.abs(t.y - a.y) <= gap) {
        const sx = a.x + (t.x > a.x ? gap : -gap);
        d = `M${f(sx)} ${f(a.y)} H${f(t.x)}`;
      } else {
        const sy = a.y + (t.y > a.y ? gap : -gap);
        d =
          lineShape === 'curved'
            ? `M${f(a.x)} ${f(sy)} Q${f(a.x)} ${f(t.y)} ${f(t.x)} ${f(t.y)}`
            : `M${f(a.x)} ${f(sy)} V${f(t.y)} H${f(t.x)}`;
      }
      return { d, ax: a.x, ay: a.y };
    });
    setBox({ w: stage.offsetWidth, h: stage.offsetHeight });
    setLeaders(next);
  }, [spotKey, startCount, lineShape]);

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
  const lensStyle = { '--pc-z': zoom.toFixed(2) } as CSSProperties;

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
            <span
              ref={(el) => {
                labelRefs.current[i] = el;
              }}
              className={cx(styles.label, isActive && styles.labelActive)}
            >
              {c.label}
            </span>
            <span className={styles.text}>{c.text}</span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <div ref={rootRef} className={cx(styles.root, className)}>
      <figure className={styles.figure} aria-label={backgroundImageAlt || 'Product details'}>
        <div ref={stageRef} className={styles.stage} style={stageStyle}>
          <div className={cx(styles.product, shown && styles.productShown)}>
            <div ref={frameRef} className={cx(styles.frame, shown && styles.frameShown)}>
              <span className={styles.fallback} aria-hidden="true" />
              {backgroundImage && (
                <div className={cx(styles.focusPull, shown && styles.focusPullShown)}>
                  <img
                    className={styles.photo}
                    src={backgroundImage}
                    alt={backgroundImageAlt}
                    draggable={false}
                    onLoad={measure}
                  />
                </div>
              )}
              <span className={styles.vignette} aria-hidden="true" />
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
            </div>

            {backgroundImage && items.length > 0 && (
              <span className={cx(styles.lens, focused && styles.lensFocused, lensSnap && styles.lensSnap)} style={lensStyle} aria-hidden="true">
                <span className={styles.lensView}>
                  <img className={styles.lensPhoto} src={backgroundImage} alt="" draggable={false} />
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
                  <path className={cx(styles.line, shown ? styles.lineShown : styles.lineHidden, active === i && styles.lineActive)} d={l.d} pathLength={1} style={{ strokeDasharray: `${reach} 10` }} />
                  {active === i && <circle className={styles.ring} cx={l.ax} cy={l.ay} r={6} />}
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
  --accent: #def993;
  --accent-text: #0a1118;

  position: relative;
  isolation: isolate;
  overflow: clip;
  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  border-radius: 0;
  background: #0a1118;
  color: #ffffff;
  font-family: 'Public Sans', 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  accent-color: var(--accent);
}

.label::selection,
.text::selection {
  background: var(--accent);
  color: var(--accent-text);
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
  padding-block-end: 20px;
}

/* product hero */
.product {
  grid-area: product;
  position: relative;
  inline-size: 100%;
  z-index: 1;
}

.frame {
  position: relative;
  aspect-ratio: 2000 / 1244;
  overflow: hidden;
  background: #0a1118;
}

.fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background:
    radial-gradient(30% 40% at 55% 52%, color-mix(in srgb, #8a2a3c 55%, transparent), transparent 70%),
    linear-gradient(180deg, #c9d3dc 0%, #6f8497 42%, #0a1118 100%);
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
}

.vignette {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: none;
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
  color: #0a1118;
  box-shadow: 0 4px 12px -2px rgba(0, 0, 0, 0.45);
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

/* the magnifying lens */
.lens {
  position: absolute;
  z-index: 3;
  inset-inline-start: var(--pc-sx);
  inset-block-start: var(--pc-sy);
  inline-size: 34%;
  aspect-ratio: 1;
  border-radius: 50%;
  pointer-events: none;
  opacity: 0;
  transform: translate(-50%, -50%) scale(0.85);
  transition:
    --pc-sx 820ms cubic-bezier(0.34, 1.2, 0.4, 1),
    --pc-sy 820ms cubic-bezier(0.34, 1.2, 0.4, 1),
    opacity 300ms ease 140ms,
    transform 400ms cubic-bezier(0.16, 1, 0.3, 1) 140ms;
  filter: drop-shadow(0 26px 24px rgba(0, 0, 0, 0.34));
}

.lensFocused {
  opacity: 1;
  transform: translate(-50%, -50%);
  transition:
    --pc-sx 820ms cubic-bezier(0.34, 1.2, 0.4, 1),
    --pc-sy 820ms cubic-bezier(0.34, 1.2, 0.4, 1),
    opacity 220ms ease,
    transform 520ms cubic-bezier(0.34, 1.4, 0.5, 1);
}

/* first appearance after being hidden: appear in place instead of gliding in */
.lensSnap {
  transition:
    opacity 220ms ease,
    transform 520ms cubic-bezier(0.34, 1.4, 0.5, 1);
}

.lensView {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  overflow: hidden;
  background: #0a1118;
  filter: saturate(1.1) brightness(1.05);
}

.lensPhoto {
  position: absolute;
  inset-inline-start: calc(50% - var(--pc-sx) * var(--pc-z) / 0.34);
  inset-block-start: calc(50% - var(--pc-sy) * var(--pc-z) / 0.34 * 0.622);
  inline-size: calc(var(--pc-z) / 0.34 * 100%);
  block-size: calc(var(--pc-z) / 0.34 * 62.2%);
  max-inline-size: none;
  object-fit: cover;
  user-select: none;
}

.lensGlass {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background:
    radial-gradient(22% 11% at 34% 14%, color-mix(in srgb, #ffffff 95%, transparent), transparent 75%),
    radial-gradient(7% 5% at 70% 84%, color-mix(in srgb, #ffffff 75%, transparent), transparent 80%),
    radial-gradient(circle at 50% 50%, transparent 52%, color-mix(in srgb, #f4f7f1 22%, transparent) 76%, color-mix(in srgb, #f4f7f1 62%, transparent) 92%, color-mix(in srgb, #ffffff 88%, transparent) 100%),
    linear-gradient(155deg, color-mix(in srgb, #ffffff 16%, transparent) 0%, transparent 34%, transparent 70%, color-mix(in srgb, #ffffff 22%, transparent) 100%);
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, #ffffff 70%, transparent),
    inset 0 0 22px color-mix(in srgb, #ffffff 55%, transparent),
    inset 16px 20px 28px -10px color-mix(in srgb, #0a1118 38%, transparent),
    inset -10px -14px 26px -6px color-mix(in srgb, #ffffff 60%, transparent);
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
  color: #0a1118;
  box-shadow: 0 4px 12px -2px rgba(0, 0, 0, 0.45);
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
  margin-block-start: 8px;
  padding-inline: 20px;
  border-block-start: 1px solid color-mix(in srgb, #ffffff 16%, transparent);
}

.columnEnd {
  grid-area: end;
  padding-inline: 20px;
}

.item {
  display: block;
  border-block-end: 1px solid color-mix(in srgb, #ffffff 16%, transparent);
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
  color: #0a1118;
  background: #ffffff;
  transition:
    transform 420ms cubic-bezier(0.16, 1, 0.3, 1),
    background-color 320ms cubic-bezier(0.16, 1, 0.3, 1);
}

.markerActive {
  transform: scale(1.12);
  color: var(--accent-text);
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
  display: inline-flex;
  align-items: center;
  min-block-size: 26px;
  padding-block: 1px 0;
  padding-inline: 14px;
  border: 1px solid color-mix(in srgb, currentColor 65%, transparent);
  border-radius: 999px;
  font-size: 12px;
  font-weight: 300;
  line-height: 1;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #ffffff;
  overflow-wrap: anywhere;
  transition:
    color 320ms cubic-bezier(0.16, 1, 0.3, 1),
    border-color 320ms cubic-bezier(0.16, 1, 0.3, 1),
    background-color 320ms cubic-bezier(0.16, 1, 0.3, 1);
}

.labelActive {
  color: var(--accent-text);
  border-color: var(--accent);
  background: var(--accent);
}

.text {
  font-size: 13px;
  font-weight: 300;
  line-height: 1.5;
  color: #ffffff;
  text-shadow: 0 1px 14px rgba(0, 0, 0, 0.35);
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
  stroke: #ffffff;
  stroke-width: 1;
  stroke-linejoin: miter;
  stroke-dasharray: 1;
  shape-rendering: geometricPrecision;
  transition: stroke-width 320ms cubic-bezier(0.16, 1, 0.3, 1);
}

.ring {
  fill: none;
  stroke: #ffffff;
  stroke-width: 1;
}

.lineActive {
  stroke-width: 1.75;
}

/* entrance: light → product rises and pulls focus → anchors → lines → facts → lens lands */
.productShown {
  animation: push 1700ms cubic-bezier(0.16, 1, 0.3, 1) 80ms both;
}

.frameShown {
  animation: wipe 1000ms cubic-bezier(0.65, 0, 0.35, 1) 80ms both;
}

.focusPullShown {
  animation: focus 1600ms cubic-bezier(0.16, 1, 0.3, 1) 120ms both;
}

 {
  animation: fade 1200ms cubic-bezier(0.16, 1, 0.3, 1) 400ms both;
}

.copyHidden,
.markerHidden,
.anchorHidden {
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

@keyframes push {
  from {
    transform: scale(1.05);
  }
  to {
    transform: none;
  }
}

@keyframes wipe {
  from {
    clip-path: inset(100% 0 0 0);
  }
  to {
    clip-path: inset(0 0 0 0);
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

@container (min-width: 900px) {
  .figure {
    position: relative;
    aspect-ratio: 2000 / 1244;
  }

  .stage {
    position: absolute;
    inset: 0;
    display: block;
    padding-block-end: 0;
  }

  .lens {
    inline-size: 18%;
  }

  .lensPhoto {
    inset-inline-start: calc(50% - var(--pc-sx) * var(--pc-z) / 0.18);
    inset-block-start: calc(50% - var(--pc-sy) * var(--pc-z) / 0.18 * 0.622);
    inline-size: calc(var(--pc-z) / 0.18 * 100%);
    block-size: calc(var(--pc-z) / 0.18 * 62.2%);
  }

  .product {
    position: absolute;
    inset: 0;
  }

  .frame {
    block-size: 100%;
    aspect-ratio: auto;
  }

  .vignette {
    background:
      linear-gradient(90deg, color-mix(in srgb, #0a1118 62%, transparent) 0%, transparent 30%),
      linear-gradient(270deg, color-mix(in srgb, #0a1118 62%, transparent) 0%, transparent 30%);
  }

  .columnStart,
  .columnEnd {
    position: absolute;
    inset-block: 0;
    inline-size: 17.5%;
    padding-inline: 0;
    align-content: space-between;
    row-gap: 16px;
    margin: 0;
  }

  .columnStart {
    inset-inline-start: 3.5%;
    padding-block: 9% 11%;
  }

  .columnEnd {
    inset-inline-end: 3.5%;
    padding-block: 16% 8%;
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
  .anchorNum,
  .lensMark {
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
      inset 0 0 0 1px #ffffff,
      0 0 0 1px color-mix(in srgb, #0a1118 35%, transparent);
  }

  .anchorActive {
    transform: scale(1.3);
  }

  .pin {
    display: block;
    position: absolute;
    inset-block-start: 17px;
    inset-inline-start: -18px;
    inline-size: 1px;
    block-size: 1px;
  }

  .pinStart {
    inset-inline-start: auto;
    inset-inline-end: -18px;
  }

}

@media (prefers-reduced-motion: reduce) {
  .lens,
  .anchor,
  .marker,
  .line {
    transition: opacity 200ms ease;
  }

    .productShown,
  .frameShown,
  .focusPullShown,
  .anchorShown,
  .rippleShown,
  .lineShown,
  .markerShown,
  .copyShown {
    animation: none;
  }

  .copyHidden,
  .markerHidden,
  .anchorHidden {
    opacity: 1;
  }

  .lineHidden {
    stroke-dashoffset: 0;
  }
}
```
