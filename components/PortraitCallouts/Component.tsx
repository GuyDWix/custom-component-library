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
