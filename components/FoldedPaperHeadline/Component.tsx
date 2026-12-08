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
