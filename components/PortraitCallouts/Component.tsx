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
