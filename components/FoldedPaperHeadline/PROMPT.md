Create a custom element called "Folded Colour Cards". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: items (tag and headline for each fold), title font and size, number font and size, fold colours (one per fold), folded (on/off), fold trigger (click, hover, none). Add other settings if they help.

```tsx
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import styles from './Component.module.css';

export interface FoldItem {
  tag: string;
  title: string;
}

export interface FoldedPaperHeadlineProps {
  items?: FoldItem[];
  isFolded?: boolean;
  foldTrigger?: 'click' | 'hover' | 'none';
  onValueChange?: (isFolded: boolean) => void;
  className?: string;
}

const DEFAULT_ITEMS: FoldItem[] = [
  { tag: 'Explore', title: 'Find your path.' },
  { tag: 'Express', title: 'Make it bold.' },
  { tag: 'Create', title: 'Build it new.' },
  { tag: 'Connect', title: 'Bring people in.' },
  { tag: 'Launch', title: 'Ship it today.' },
];

const FOLD_DEG = 52;
const REST_LIT = 0.2;
const REST_SHADE = 0.27;
// each facet opens over this share of the scroll travel, staggered crease by crease
const FACET_SPAN = 0.55;
const SMOOTH_K = 120;
const SMOOTH_C = 22;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => t * t * (3 - 2 * t);

export default function FoldedPaperHeadline({
  items = DEFAULT_ITEMS,
  isFolded = true,
  foldTrigger = 'click',
  onValueChange,
  className,
}: FoldedPaperHeadlineProps) {
  const uid = useId();
  const headingId = `${uid}-heading`;

  const [narrow, setNarrow] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [inView, setInView] = useState(true);
  const [folded, setFolded] = useState(isFolded);

  const rootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const sceneWidth = useRef(0);
  const motion = useRef({ p: isFolded ? 0 : 1, v: 0 });

  // always 5 folds; a phone shows 3 so the text stays readable
  const source = items.length ? items : DEFAULT_ITEMS;
  const facetCount = narrow ? 3 : 5;
  const list = Array.from({ length: facetCount }, (_, i) => source[i % source.length]);
  const summary = list.map((it) => it.title).join(', ');
  const effFolds = facetCount - 1;

  useEffect(() => setFolded(isFolded), [isFolded]);

  const changeFolded = (next: boolean) => {
    if (next === folded) return;
    setFolded(next);
    onValueChange?.(next);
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
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), {
      threshold: 0,
      rootMargin: '30% 0px 30% 0px',
    });
    io.observe(root);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const measure = () => {
      sceneWidth.current = scene.getBoundingClientRect().width;
      setNarrow(sceneWidth.current < 520);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(scene);
    return () => ro.disconnect();
  }, []);

  // 3D mouse tracking: the strip leans toward the pointer anywhere on the page
  useEffect(() => {
    const scene = sceneRef.current;
    const root = rootRef.current;
    if (!scene || !root || reduced || !inView) {
      scene?.style.setProperty('--track-x', '0deg');
      scene?.style.setProperty('--track-y', '0deg');
      return;
    }
    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    let id = 0;
    const step = () => {
      cur.x += (target.x - cur.x) * 0.1;
      cur.y += (target.y - cur.y) * 0.1;
      scene.style.setProperty('--track-x', `${(cur.x * 20).toFixed(2)}deg`);
      scene.style.setProperty('--track-y', `${(cur.y * -15).toFixed(2)}deg`);
      const settled = Math.abs(target.x - cur.x) < 0.001 && Math.abs(target.y - cur.y) < 0.001;
      id = settled ? 0 : requestAnimationFrame(step);
    };
    const onMove = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      target.x = clamp((e.clientX - cx) / (window.innerWidth * 0.35), -1, 1);
      target.y = clamp((e.clientY - cy) / (window.innerHeight * 0.3), -1, 1);
      if (!id) id = requestAnimationFrame(step);
    };
    const onLeave = () => {
      target.x = 0;
      target.y = 0;
      if (!id) id = requestAnimationFrame(step);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(id);
    };
  }, [reduced, inView]);

  const paint = useCallback(
    (progress: number) => {
      const scene = sceneRef.current;
      if (!scene) return;
      const set = (name: string, value: string) => scene.style.setProperty(name, value);
      const rad = Math.PI / 180;
      const k = effFolds + 1;
      const dirs: number[] = [];
      let widthSum = 0;
      for (let i = 0; i < k; i++) {
        const start = (i / Math.max(1, k - 1)) * FACET_SPAN;
        const eased = ease(clamp01((progress - start) / (1 - FACET_SPAN)));
        const dir = (i % 2 === 0 ? -1 : 1) * FOLD_DEG * (1 - eased);
        dirs.push(dir);
        widthSum += Math.cos(dir * rad);
        set(`--e${i}`, eased.toFixed(4));
        const dot = -0.48 * Math.sin(dir * rad) + 0.8 * Math.cos(dir * rad);
        // flat tone per facet: folded facets pick up a light or dark plane, and a faint memory of it stays when flat
        const lit = clamp01((dot - 0.8) / 0.16) * 0.34 + (i % 2 === 0 ? REST_LIT : 0);
        const shd = clamp01((0.8 - dot) / 0.45) * 0.5 + (i % 2 === 1 ? REST_SHADE : 0);
        set(`--lit${i}`, lit.toFixed(4));
        set(`--shd${i}`, shd.toFixed(4));
      }
      set('--d0', `${dirs[0].toFixed(3)}deg`);
      for (let j = 1; j < k; j++) set(`--cx${j}`, `${(dirs[j] - dirs[j - 1]).toFixed(3)}deg`);
      set('--tilt', `${(-12 * (1 - progress)).toFixed(3)}deg`);
      set('--sway', `${(-8 * (1 - progress)).toFixed(3)}deg`);
      const w = sceneWidth.current;
      set('--shift', `${(w > 0 ? (w * (1 - widthSum / k)) / 2 : 0).toFixed(1)}px`);
      set('--shadow-scale', (widthSum / k).toFixed(4));
      set('--shadow-t', (1 - progress).toFixed(4));
      set('--shadow-o', (0.5 + 0.4 * progress).toFixed(4));
      set('--progress', progress.toFixed(4));
    },
    [effFolds],
  );

  useEffect(() => {
    const m = motion.current;
    if (reduced) {
      // flat open strip, no motion
      m.p = 1;
      m.v = 0;
      paint(1);
      return;
    }
    const goal = folded ? 0 : 1;
    if (!inView) {
      m.p = goal;
      m.v = 0;
      paint(goal);
      return;
    }
    paint(m.p);
    let last = performance.now();
    let id = 0;
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
      const h = dt / steps;
      for (let n = 0; n < steps; n++) {
        m.v += (SMOOTH_K * (goal - m.p) - SMOOTH_C * m.v) * h;
        m.p += m.v * h;
      }
      m.p = clamp01(m.p);
      const settled = Math.abs(goal - m.p) < 0.0005 && Math.abs(m.v) < 0.002;
      if (settled) {
        m.p = goal;
        m.v = 0;
      }
      paint(m.p);
      if (!settled) id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [reduced, inView, folded, paint]);

  const sceneStyle = { '--k': facetCount } as CSSProperties;

  const renderFacet = (i: number): ReactNode => {
    const item = list[i];
    const edge = i === 0 ? styles.first : i === facetCount - 1 ? styles.last : '';
    return (
      <div
        className={[styles.facet, styles[`tone${i + 1}` as keyof typeof styles], edge].filter(Boolean).join(' ')}
        style={
          {
            '--lit': `var(--lit${i}, ${i % 2 === 0 ? '0.28' : '0'})`,
            '--shd': `var(--shd${i}, ${i % 2 === 0 ? '0' : '0.35'})`,
          } as CSSProperties
        }
      >
        <div className={styles.head}>
          <span className={styles.tag}>
            {String(i + 1).padStart(2, '0')} / {item.tag}
          </span>
          <span className={styles.arrow} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </span>
        </div>
        <p className={styles.title}>{item.title}</p>
        <span className={styles.facetLit} aria-hidden="true" />
        <span className={styles.facetShade} aria-hidden="true" />
      </div>
    );
  };

  let chain: ReactNode = null;
  for (let j = effFolds; j >= 1; j--) {
    const folded = j % 2 === 1 ? FOLD_DEG * 2 : -FOLD_DEG * 2;
    chain = (
      <div
        key={j}
        className={styles.crease}
        style={{ transform: `translateX(100%) rotateY(var(--cx${j}, ${folded}deg))` } as CSSProperties}
      >
        {renderFacet(j)}
        {chain}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')}>
      <h2 id={headingId} className={styles.heading}>
        {summary}
      </h2>
      <div className={styles.scene} ref={sceneRef} style={sceneStyle} aria-hidden="true">
        <span className={styles.castShadow} aria-hidden="true" />
        <div className={styles.strip} ref={stripRef}>
          <div className={styles.rig}>
            {renderFacet(0)}
            {chain}
          </div>
        </div>
      </div>
      {foldTrigger !== 'none' && !reduced && (
        <button
          type="button"
          className={styles.trigger}
          aria-label={summary}
          aria-expanded={!folded}
          onClick={foldTrigger === 'click' ? () => changeFolded(!folded) : undefined}
          onPointerEnter={foldTrigger === 'hover' ? () => changeFolded(false) : undefined}
          onPointerLeave={foldTrigger === 'hover' ? () => changeFolded(true) : undefined}
          onFocus={foldTrigger === 'hover' ? () => changeFolded(false) : undefined}
          onBlur={foldTrigger === 'hover' ? () => changeFolded(true) : undefined}
        />
      )}
    </div>
  );
}
```

```css
.root {
  position: relative;
  isolation: isolate;
  overflow: visible;
  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.heading {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

.scene {
  margin-block: calc(clamp(240px, calc(100cqi / var(--k) * 1.3), 420px) * 0.12);
  position: relative;
  z-index: 2;
  inline-size: 100%;
  perspective: 1500px;
  perspective-origin: 50% 40%;
}

/* soft contact shadow under the strip, travelling with its width */
.castShadow {
  position: absolute;
  inset-inline: 8%;
  inset-block-end: calc(clamp(240px, calc(100cqi / var(--k) * 1.3), 420px) * -0.02);
  block-size: calc(clamp(240px, calc(100cqi / var(--k) * 1.3), 420px) * 0.1);
  background: radial-gradient(ellipse at 50% 50%, color-mix(in srgb, #16120f 34%, transparent), transparent 70%);
  filter: blur(6px);
  transform: scaleX(var(--shadow-scale, 0.85));
  opacity: var(--shadow-o, 0.9);
  pointer-events: none;
}

.strip {
  position: relative;
  /* one facet wide; the creased chain hangs off its right edge and spans the scene when flat */
  inline-size: calc(100% / var(--k, 1));
  block-size: clamp(240px, calc(100cqi / var(--k) * 1.3), 420px);
  transform-style: preserve-3d;
  transform-origin: calc(var(--k, 1) * 50%) 50%;
  transform: translateX(var(--shift, 0px)) rotateY(calc(var(--sway, -8deg) + var(--track-x, 0deg))) rotateX(calc(var(--tilt, -13deg) + var(--track-y, 0deg)));
  will-change: transform;
}

.rig {
  position: relative;
  block-size: 100%;
  transform-style: preserve-3d;
  transform-origin: 0 50%;
  transform: rotateY(var(--d0, 0deg));
  will-change: transform;
}

.crease {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  inline-size: 100%;
  transform-style: preserve-3d;
  transform-origin: 0 50%;
  will-change: transform;
  pointer-events: none;
}

.facet {
  position: absolute;
  inset: 0;
  overflow: clip;
  transform-origin: 0 50%;
  pointer-events: none;
}

/* fold colours: one real background per fold, so the owner edits each in Studio's colour panel */
.tone1 { background-color: #f1f1f1; }
.tone2 { background-color: #e8836a; }
.tone3 { background-color: #9ad3bb; }
.tone4 { background-color: #b7b3dd; }
.tone5 { background-color: #f5b186; }

/* card content: flat colour card, tag and arrow on top, big title at the bottom */
.first {
  border-start-start-radius: 22px;
  border-end-start-radius: 22px;
}

.last {
  border-start-end-radius: 22px;
  border-end-end-radius: 22px;
}

/* tag and arrow share one row so they stay centred on the same line */
.head {
  position: absolute;
  inset-block-start: 7%;
  inset-inline: 10% 8%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  pointer-events: none;
}

.tag {
  min-inline-size: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif;
  font-size: 7px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #16120f;
}

.arrow {
  flex: none;
  box-sizing: border-box;
  inline-size: clamp(32px, calc(100cqi / var(--k) * 0.15), 48px);
  block-size: clamp(32px, calc(100cqi / var(--k) * 0.15), 48px);
  padding: calc(clamp(32px, calc(100cqi / var(--k) * 0.15), 48px) * 0.24);
  border: 1px solid color-mix(in srgb, #16120f 55%, transparent);
  border-radius: 50%;
  color: #16120f;
  pointer-events: none;
}

.title {
  position: absolute;
  inset-inline: 10%;
  inset-block-end: 9%;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  margin: 0;
  font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif;
  font-size: 26px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.035em;
  text-wrap: balance;
  overflow-wrap: anywhere;
  color: #16120f;
  pointer-events: none;
}

/* paper: fine grain, soft curve toward each crease, a faint lit edge */
.facet::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    linear-gradient(90deg, color-mix(in srgb, #000 7%, transparent), transparent 7%, transparent 94%, color-mix(in srgb, #fff 8%, transparent)),
    linear-gradient(180deg, transparent, transparent),
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.1 0 0 0 0 0.08 0 0 0 0 0.06 0 0 0 0.22 -0.05'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
  background-size: auto, auto, 180px 180px;
}

/* flat tones for the folds: a cream plane on lit facets, a black plane on shaded ones */
.facetLit,
.facetShade {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.facetLit {
  background: #fff;
  opacity: calc(var(--lit, 0.28) * 0.12);
}

.facetShade {
  background: #16120f;
  opacity: calc(var(--shd, 0) * 0.3);
}

.trigger {
  position: absolute;
  inset: 0;
  z-index: 4;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.trigger:focus-visible {
  outline: 3px solid #16120f;
  outline-offset: -6px;
}
```
