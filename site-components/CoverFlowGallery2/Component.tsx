import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import styles from './Component.module.css';

/* ---------------------------------- types --------------------------------- */

export type Treatment = 'none' | 'muted' | 'grayscale';
export type Aspect = 'portrait' | 'square' | 'landscape';
export type SnapFeel = 'soft' | 'balanced' | 'snappy';
export type CardSize = 'small' | 'medium' | 'large';
export type Depth = 'shallow' | 'medium' | 'deep';
export type Spacing = 'tight' | 'normal' | 'loose';

type Flag = boolean | string;

/** One gallery item: the owner adds, removes and reorders these. */
export interface CoverFlowItem {
  image: string;
  title: string;
  caption: string;
}

const DEFAULT_ITEMS: CoverFlowItem[] = [
  { image: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1200&h=1500&fit=crop&q=80', title: 'Ascent', caption: 'Mara Lind — Archival pigment print, 2023' },
  { image: 'https://images.unsplash.com/photo-1431576901776-e539bd916ba2?w=1200&h=1500&fit=crop&q=80', title: 'Vertical Study', caption: 'Jonas Ebert — Silver gelatin, 2019' },
  { image: 'https://images.unsplash.com/photo-1487958449943-2429e8be8625?w=1200&h=1500&fit=crop&q=80', title: 'Folded Plane', caption: 'Ines Calvo — C-type print, 2021' },
  { image: 'https://images.unsplash.com/photo-1470723710355-95304d8aece4?w=1200&h=1500&fit=crop&q=80', title: 'Signal', caption: 'Ren Aoki — Pigment on cotton rag, 2022' },
  { image: 'https://images.unsplash.com/photo-1518005020951-eccb494ad742?w=1200&h=1500&fit=crop&q=80', title: 'Atrium', caption: 'Lea Moreau — Chromogenic print, 2020' },
  { image: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?w=1200&h=1500&fit=crop&q=80', title: 'Quiet Room', caption: 'Tomas Hale — Platinum print, 2018' },
  { image: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&h=1500&fit=crop&q=80', title: 'Red Rock', caption: 'Ada Okafor — Archival pigment print, 2024' },
  { image: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200&h=1500&fit=crop&q=80', title: 'Valley Haze', caption: 'Kit Larsen — Silver gelatin, 2017' },
  { image: 'https://images.unsplash.com/photo-1449157291145-7efd050a4d0e?w=1200&h=1500&fit=crop&q=80', title: 'Cloud Sea', caption: 'Nora Weiss — Carbon print, 2022' },
];

export interface CoverFlowProps {
  /* Content */
  items?: CoverFlowItem[];  // the gallery: one photo, title and caption per item
  navHint?: string;
  emptyText?: string;
  closeLabel?: string;
  /* Images */
  imageTreatment?: Treatment;
  aspect?: Aspect;
  reflection?: Flag;
  reflectionStrength?: '0.12' | '0.22' | '0.32';
  /* Interaction */
  startIndex?: string;      // 1-based
  wheel?: Flag;
  fullView?: Flag;
  /* Animation */
  snapFeel?: SnapFeel;
  /* Layout */
  cardSize?: CardSize;
  angle?: '45' | '55' | '62' | '70' | '78';
  depth?: Depth;
  spacing?: Spacing;
  height?: 'auto' | '560' | '680' | '800';
  spotlight?: Flag;
}

/* --------------------------------- helpers -------------------------------- */

const toBool = (v: Flag | undefined, d: boolean): boolean =>
  v === undefined || v === null || v === '' ? d : v === true || v === 'true';

const clamp = (min: number, v: number, max: number): number =>
  Math.max(min, Math.min(max, v));

/* spotlight tint: the owner's Spotlight colour at a given strength */
const glow = (pct: number): string =>
  `color-mix(in srgb, var(--spotlight) ${pct}%, transparent)`;

const pad2 = (n: number): string => String(n).padStart(2, '0');

const RATIO: Record<Aspect, number> = { portrait: 1.25, square: 1, landscape: 0.72 };
const SPRING: Record<SnapFeel, [number, number]> = {
  soft: [70, 15],
  balanced: [120, 21],
  snappy: [220, 29],
};
const SIZE_K: Record<CardSize, number> = { small: 0.82, medium: 1, large: 1.18 };
const DEPTH_K: Record<Depth, number> = { shallow: 0.6, medium: 1, deep: 1.5 };
const SPACE_K: Record<Spacing, number> = { tight: 0.8, normal: 1, loose: 1.25 };

const FILTERS: Record<Treatment, string> = {
  none: 'none',
  muted: 'saturate(0.6) contrast(0.97)',
  grayscale: 'grayscale(1) contrast(1.05)',
};

const EASE = 'cubic-bezier(.7,0,.2,1)';

interface DragState {
  x0: number;
  p0: number;
  id: number;
  captured: boolean;
  moved: number;
  samples: { x: number; t: number }[];
}

interface FullState {
  i: number;
  r: number; // the photo frame's corner radius, read when opening
  phase: 'opening' | 'open' | 'closing';
}

/* -------------------------------- component ------------------------------- */

export default function CoverFlow({
  items = DEFAULT_ITEMS,
  navHint = 'Use the arrow keys to browse and Enter to open.',
  emptyText = 'Add photos to begin',
  closeLabel = 'Close',
  imageTreatment = 'none',
  aspect = 'portrait',
  reflection = true,
  reflectionStrength = '0.22',
  startIndex = '5',
  wheel = true,
  fullView = true,
  snapFeel = 'balanced',
  cardSize = 'medium',
  angle = '62',
  depth = 'medium',
  spacing = 'normal',
  height = 'auto',
  spotlight = true,
}: CoverFlowProps) {
  /* ----------------------------- derived values ---------------------------- */

  /* items without a photo are skipped; each title and caption stays with its own photo */
  const list = (Array.isArray(items) ? items : []).filter(
    (it) => it && String(it.image || '').trim(),
  );
  /* no photo picked: show one placeholder card titled with the empty message */
  const isEmpty = list.length === 0;
  const srcList = isEmpty ? [''] : list.map((it) => String(it.image).trim());
  const titleList = isEmpty ? [emptyText] : list.map((it) => String(it.title || '').trim());
  const captionList = isEmpty ? [''] : list.map((it) => String(it.caption || '').trim());
  const N = srcList.length;

  const ratio = RATIO[aspect] ?? RATIO.portrait;
  const reflectionOn = toBool(reflection, true);
  const reflA = parseFloat(reflectionStrength) || 0.22;
  const wheelOn = toBool(wheel, true);
  const fullViewOn = toBool(fullView, true) && !isEmpty;
  const spotlightOn = toBool(spotlight, true);
  const spring = SPRING[snapFeel] ?? SPRING.balanced;
  const sizeK = SIZE_K[cardSize] ?? 1;
  const A = parseFloat(angle) || 62;
  const depthK = DEPTH_K[depth] ?? 1;
  const spaceK = SPACE_K[spacing] ?? 1;
  const filterCss = FILTERS[imageTreatment] ?? 'none';

  const clampI = (i: number) => clamp(0, i, Math.max(0, N - 1));
  const start = clampI((parseInt(startIndex, 10) || 1) - 1);
  const titleOf = (i: number) => titleList[i] || `Work ${i + 1}`;

  /* --------------------------------- refs ---------------------------------- */

  const uid = useId();
  const rootRef = useRef<HTMLElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadeRefs = useRef<(HTMLDivElement | null)[]>([]);
  const fvOuter = useRef<HTMLDivElement | null>(null);
  const fvImg = useRef<HTMLImageElement | null>(null);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);

  const st = useRef({
    pos: start,
    vel: 0,
    target: start,
    drag: null as DragState | null,
    raf: 0,
    last: 0,
    wheelAcc: 0,
    wheelT: 0,
    suppressClick: false,
  });

  const [width, setWidth] = useState(1280);
  const [reduced, setReduced] = useState(false);
  const [index, setIndex] = useState(start);
  const [label, setLabel] = useState(start);
  const [swap, setSwap] = useState({ cur: start, prev: -1, dir: 1, k: 0 });
  const [full, setFull] = useState<FullState | null>(null);
  const [failed, setFailed] = useState<Record<string, true>>({});
  const markFailed = (src: string) => () =>
    setFailed((f) => (f[src] ? f : { ...f, [src]: true }));

  /* ------------------------ measuring and environment ---------------------- */

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const measure = () => setWidth(el.clientWidth || 1280);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  /* -------------------------------- geometry ------------------------------- */

  const compact = width < 700;
  const H =
    height === 'auto'
      ? Math.round(clamp(compact ? 520 : 560, width * 0.62, 860))
      : parseInt(height, 10) || 680;

  const cw = Math.round(
    Math.min(compact ? width * 0.62 : width * 0.25, (H * 0.44) / ratio) * sizeK,
  );
  const ch = Math.round(cw * ratio);
  const cy = Math.round(H * (compact ? 0.44 : 0.43));
  const pad = compact ? 20 : 40;
  const tSize = compact ? 32 : 44; // matches the title size in the styles
  const floorY = cy + ch / 2;
  const titleTop = Math.min(H - pad - tSize * 1.1 - 28, floorY + ch * 0.32);
  const textFloor = H - pad - 30; // keep clear of the dots

  const geo = useRef({
    G1: 0, G2: 0, Z1: 0, Z2: 0, A, perItem: 1, N, spring,
  });
  geo.current = {
    G1: cw * (compact ? 0.62 : 0.74) * spaceK,
    G2: cw * (compact ? 0.2 : 0.27) * spaceK,
    Z1: cw * 0.62 * depthK,
    Z2: cw * 0.16 * depthK,
    A,
    perItem: Math.max(1, cw * 0.5),
    N,
    spring,
  };

  /* ------------------------------ card layout ------------------------------ */

  const layout = useCallback((pos: number) => {
    const g = geo.current;
    for (let i = 0; i < g.N; i += 1) {
      const el = cardRefs.current[i];
      if (!el) continue;
      const d = i - pos;
      const ad = Math.abs(d);
      const sg = d < 0 ? -1 : 1;
      const a1 = Math.min(1, ad);
      const a2 = Math.max(0, ad - 1);
      const eased = a1 * (2 - a1);
      const x = sg * (eased * g.G1 + a2 * g.G2);
      const z = -(eased * g.Z1 + a2 * g.Z2);
      const ry = sg * eased * g.A;
      const op = ad > 4.6 ? 0 : 1 - clamp(0, (ad - 3.4) / 1.2, 1);
      el.style.transform = `translate3d(${x.toFixed(2)}px, 0, ${z.toFixed(2)}px) rotateY(${ry.toFixed(2)}deg)`;
      el.style.zIndex = String(1000 - Math.round(ad * 10));
      el.style.opacity = op.toFixed(3);
      el.style.visibility = op <= 0 ? 'hidden' : 'visible';
      const sh = shadeRefs.current[i];
      if (sh) {
        sh.style.opacity = Math.min(0.78, eased * 0.42 + a2 * 0.12).toFixed(3);
        sh.style.background = `linear-gradient(${sg > 0 ? 90 : 270}deg, rgba(0,0,0,0.15) 0%, rgba(0,0,0,0.85) 100%)`;
      }
    }
  }, []);

  const kick = useCallback(() => {
    const s = st.current;
    if (s.raf) return;
    s.last = 0;
    const tick = (t: number) => {
      const g = geo.current;
      const dt = s.last ? Math.min(0.034, (t - s.last) / 1000) : 0.016;
      s.last = t;
      if (!s.drag) {
        if (reduced) {
          s.pos = s.target;
          s.vel = 0;
        } else {
          const [k, c] = g.spring;
          const a = k * (s.target - s.pos) - c * s.vel;
          s.vel += a * dt;
          s.pos += s.vel * dt;
        }
      }
      layout(s.pos);
      const r = clamp(0, Math.round(s.pos), g.N - 1);
      setIndex((p) => (p === r ? p : r));
      const landed = s.drag ? r : Math.abs(s.pos - s.target) < 0.5 ? clamp(0, s.target, g.N - 1) : -1;
      if (landed >= 0) setLabel((p) => (p === landed ? p : landed));
      const settled =
        !s.drag && Math.abs(s.target - s.pos) < 0.0005 && Math.abs(s.vel) < 0.001;
      if (settled) {
        s.pos = s.target;
        s.vel = 0;
        layout(s.pos);
        s.raf = 0;
        return;
      }
      s.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
  }, [layout, reduced]);

  useEffect(() => {
    layout(st.current.pos);
  }, [layout, width, H, cw, A, depthK, spaceK, N]);

  useEffect(
    () => () => {
      cancelAnimationFrame(st.current.raf);
      st.current.raf = 0;
    },
    [],
  );

  useEffect(() => {
    st.current.target = start;
    kick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, N]);

  useEffect(() => {
    setSwap((sw) =>
      sw.cur === label
        ? sw
        : { cur: label, prev: sw.cur, dir: label > sw.cur ? 1 : -1, k: sw.k + 1 },
    );
  }, [label]);

  /* long titles or captions wrap; lift the text block so it never runs into the dots */
  const [lift, setLift] = useState(0);
  useLayoutEffect(() => {
    const el = titleWrapRef.current;
    if (!el) return undefined;
    const measure = () => setLift(Math.max(0, Math.ceil(titleTop + el.offsetHeight - textFloor)));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [titleTop, textFloor, swap.k, N]);

  const go = useCallback(
    (i: number) => {
      if (!N) return;
      st.current.target = clamp(0, i, N - 1);
      kick();
    },
    [N, kick],
  );

  /* ------------------------------- pointer --------------------------------- */

  const toLocalX = (e: React.PointerEvent) => {
    const el = rootRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    const k = r.width / (el.offsetWidth || r.width) || 1;
    return (e.clientX - r.left) / k;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (full) return;
    if (e.button !== undefined && e.button !== 0) return;
    const s = st.current;
    const x = toLocalX(e);
    s.drag = {
      x0: x,
      p0: s.pos,
      id: e.pointerId,
      captured: false,
      moved: 0,
      samples: [{ x, t: performance.now() }],
    };
    s.suppressClick = false;
    s.vel = 0;
    kick();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = st.current;
    const d = s.drag;
    if (!d) return;
    const x = toLocalX(e);
    const dx = x - d.x0;
    d.moved = Math.max(d.moved, Math.abs(dx));
    if (!d.captured && d.moved > 5) {
      d.captured = true;
      s.suppressClick = true;
      try {
        rootRef.current?.setPointerCapture(d.id);
      } catch {
        /* noop */
      }
    }
    let p = d.p0 - dx / geo.current.perItem;
    const max = geo.current.N - 1;
    if (p < 0) p = -(1 - 1 / (1 + -p * 0.6));
    if (p > max) p = max + (1 - 1 / (1 + (p - max) * 0.6));
    s.pos = p;
    const now = performance.now();
    d.samples.push({ x, t: now });
    while (d.samples.length > 2 && now - d.samples[0].t > 100) d.samples.shift();
  };

  const onPointerUp = () => {
    const s = st.current;
    const d = s.drag;
    if (!d) return;
    s.drag = null;
    if (d.captured) {
      const a = d.samples[0];
      const b = d.samples[d.samples.length - 1];
      const span = Math.max(30, b.t - a.t);
      const vItems = ((-(b.x - a.x) / span) * 1000) / geo.current.perItem;
      s.vel = clamp(-12, vItems, 12);
      s.target = clampI(Math.round(s.pos + s.vel * 0.18));
    }
    kick();
  };

  /* -------------------------------- wheel ---------------------------------- */

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !wheelOn) return undefined;
    const onWheel = (e: WheelEvent) => {
      if (full) {
        e.preventDefault();
        return;
      }
      const s = st.current;
      const horiz = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      const delta = horiz ? e.deltaX : e.deltaY;
      const dir = delta > 0 ? 1 : -1;
      // let the page keep scrolling at the ends
      if (!horiz && ((dir < 0 && s.target <= 0) || (dir > 0 && s.target >= geo.current.N - 1))) {
        return;
      }
      e.preventDefault();
      const now = performance.now();
      if (now - s.wheelT > 220) s.wheelAcc = 0;
      s.wheelT = now;
      s.wheelAcc += delta;
      if (Math.abs(s.wheelAcc) >= 42) {
        s.target = clamp(0, s.target + (s.wheelAcc > 0 ? 1 : -1), geo.current.N - 1);
        s.wheelAcc = 0;
        kick();
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [wheelOn, full, kick]);

  /* ------------------------------- full view ------------------------------- */

  const fvDur = reduced ? 0 : 1050;
  const cardTop = cy - ch / 2;
  const cardLeft = width / 2 - cw / 2;
  const insetFrom = `inset(${cardTop.toFixed(1)}px ${(width - cardLeft - cw).toFixed(1)}px ${(H - cardTop - ch).toFixed(1)}px ${cardLeft.toFixed(1)}px round ${full ? full.r : 0}px)`;
  const s0 = Math.max(cw / Math.max(1, width), ch / Math.max(1, H));
  const imgFrom = `translate(0px, ${(cy - H / 2).toFixed(1)}px) scale(${s0.toFixed(4)})`;

  const openFull = (i: number) => {
    if (!fullViewOn || full) return;
    const frame = cardRefs.current[i]?.firstElementChild;
    const r = frame ? parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0 : 0;
    setFull({ i, r, phase: 'opening' });
  };
  const closeFull = () =>
    setFull((f) => (f && f.phase !== 'closing' ? { ...f, phase: 'closing' } : f));

  useLayoutEffect(() => {
    const o = fvOuter.current;
    const im = fvImg.current;
    if (!full || !o || !im) return undefined;

    if (full.phase === 'opening') {
      o.style.transition = 'none';
      im.style.transition = 'none';
      o.style.clipPath = insetFrom;
      im.style.transform = imgFrom;
      void o.offsetWidth;
      o.style.transition = `clip-path ${fvDur}ms ${EASE}`;
      im.style.transition = `transform ${fvDur}ms ${EASE}`;
      o.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
      im.style.transform = 'translate(0px, 0px) scale(1)';
      const t = window.setTimeout(
        () => setFull((f) => (f && f.phase === 'opening' ? { ...f, phase: 'open' } : f)),
        fvDur,
      );
      return () => window.clearTimeout(t);
    }

    if (full.phase === 'closing') {
      const d = Math.round(fvDur * 0.85);
      o.style.transition = `clip-path ${d}ms ${EASE}`;
      im.style.transition = `transform ${d}ms ${EASE}`;
      o.style.clipPath = insetFrom;
      im.style.transform = imgFrom;
      const t = window.setTimeout(() => setFull(null), d + 30);
      return () => window.clearTimeout(t);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full && full.phase]);

  const onCardClick = (i: number) => (e: React.MouseEvent) => {
    const s = st.current;
    if (s.suppressClick) {
      s.suppressClick = false;
      return;
    }
    e.stopPropagation();
    if (i === s.target && Math.abs(s.pos - i) < 0.15) openFull(i);
    else go(i);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (full) {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        closeFull();
      }
      return;
    }
    const s = st.current;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      go(s.target + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      go(s.target - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      go(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      go(N - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openFull(s.target);
    }
  };

  /* -------------------------------- styling -------------------------------- */

  const cssVars = {
    '--cf-h': `${H}px`,
    '--cf-pad': `${pad}px`,
    '--cf-filter': filterCss,
    '--cf-dim': `${reduced ? 0 : 400}ms`,
  } as React.CSSProperties;

  const fullOpen = Boolean(full && full.phase !== 'closing');
  const titleId = `${uid}-title`;

  const swapLayers = (role: 'title' | 'caption') => {
    const out =
      swap.prev >= 0 && swap.prev !== swap.cur
        ? { i: swap.prev, cls: swap.dir > 0 ? styles.outUp : styles.outDown, out: true }
        : null;
    const inn = {
      i: swap.cur,
      cls: swap.dir > 0 ? styles.inUp : styles.inDown,
      out: false,
    };
    return [out, inn].filter(Boolean).map((l, j) => {
      const layer = l as { i: number; cls: string; out: boolean };
      const className = [
        role === 'title' ? styles.titleLayer : styles.captionLayer,
        swap.k === 0 || reduced ? '' : layer.cls,
        role === 'caption' && !layer.out ? styles.delayed : '',
        layer.out ? styles.layerOut : '',
      ]
        .filter(Boolean)
        .join(' ');
      return (
        <span
          key={`${role}-${swap.k}-${j}`}
          className={className}
          aria-hidden={layer.out ? 'true' : undefined}
        >
          {role === 'title' ? titleOf(layer.i) : captionList[layer.i] || ''}
        </span>
      );
    });
  };

  return (
    <section
      ref={rootRef}
      className={`cover-flow ${styles.root}`}
      style={cssVars}
      tabIndex={0}
      role="region"
      aria-roledescription="carousel"
      aria-label={navHint}
      onKeyDown={onKey}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        aria-hidden="true"
        className={styles.floor}
        style={{ top: floorY - 14 }}
      />

      {spotlightOn && (
        <>
          <div
            aria-hidden="true"
            className={styles.spotTop}
            style={{
              background: `radial-gradient(ellipse ${Math.round(cw * 1.6)}px ${Math.round(H * 0.75)}px at 50% -8%, ${glow(12)} 0%, ${glow(4)} 45%, ${glow(0)} 75%)`,
            }}
          />
          <div
            aria-hidden="true"
            className={styles.spotFloor}
            style={{
              top: floorY - 30,
              width: cw * 2.6,
              height: ch * 0.55,
              background: `radial-gradient(ellipse 50% 50% at 50% 30%, ${glow(8)} 0%, ${glow(0)} 70%)`,
            }}
          />
        </>
      )}

      <div className={reduced ? styles.stageWrap : `${styles.stageWrap} ${styles.intro}`}>
        <div
          className={styles.stage}
          style={{
            perspective: Math.round(cw * 4.2),
            perspectiveOrigin: `50% ${cy}px`,
            transform: fullOpen ? 'scale(0.94)' : 'none',
            opacity: fullOpen ? 0.25 : 1,
            transition: `transform ${fvDur}ms ${EASE}, opacity ${fvDur}ms ${EASE}`,
          }}
        >
          {srcList.map((src, i) => {
            const isCur = i === index;
            return (
              <div
                key={`${src}-${i}`}
                ref={(el) => {
                  cardRefs.current[i] = el;
                }}
                className={styles.card}
                role="button"
                tabIndex={-1}
                aria-label={`${titleOf(i)}${captionList[i] ? `, ${captionList[i]}` : ''}`}
                onClick={onCardClick(i)}
                style={{
                  left: cardLeft,
                  top: cardTop,
                  width: cw,
                  height: ch,
                  cursor: isEmpty ? 'default' : isCur && fullViewOn ? 'zoom-in' : 'pointer',
                  visibility: full && full.i === i ? 'hidden' : undefined,
                }}
              >
                <div className={styles.photoFrame}>
                  {src && !failed[src] && (
                    <img
                      className={styles.img}
                      src={src}
                      alt={titleOf(i)}
                      draggable={false}
                      onError={markFailed(src)}
                    />
                  )}
                  <div
                    className={styles.shade}
                    ref={(el) => {
                      shadeRefs.current[i] = el;
                    }}
                  />
                </div>
                {reflectionOn && src && !failed[src] && (
                  <div
                    aria-hidden="true"
                    className={styles.reflection}
                    style={{ top: ch + 3, width: cw, height: ch, opacity: (reflA / 0.22) * 0.5 }}
                  >
                    <img className={styles.reflectionImg} src={src} alt="" draggable={false} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {!isEmpty && (
        <div className={styles.meta} style={{ opacity: fullOpen ? 0 : 1 }}>
          <span className={styles.counter} aria-live="polite">
            {pad2(index + 1)}
            <span className={styles.counterTotal}> / {pad2(N)}</span>
          </span>
        </div>
      )}

      <div
        ref={titleWrapRef}
        className={styles.titleWrap}
        style={{ top: Math.max(pad, titleTop - lift), opacity: fullOpen ? 0 : 1 }}
      >
        <h2 className={styles.titleMask} id={titleId}>
          {swapLayers('title')}
        </h2>
        <p className={styles.captionMask}>{swapLayers('caption')}</p>
      </div>

      {N > 1 && (
        <div className={styles.dots} style={{ opacity: fullOpen ? 0 : 1 }}>
          {srcList.map((src, i) => (
            <button
              key={`dot-${src}-${i}`}
              type="button"
              className={styles.dot}
              aria-label={titleOf(i)}
              aria-current={i === index}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => go(i)}
              style={{ width: i === index ? 26 : 12, opacity: i === index ? 1 : 0.27 }}
            />
          ))}
        </div>
      )}

      {full && (
        <div
          className={styles.full}
          role="dialog"
          aria-modal="true"
          aria-label={titleOf(full.i)}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div
            ref={fvOuter}
            className={styles.fullClip}
            style={{ clipPath: insetFrom }}
            onClick={closeFull}
          >
            <img
              ref={fvImg}
              className={styles.fullImg}
              src={srcList[full.i]}
              alt={`${titleOf(full.i)}${captionList[full.i] ? ` — ${captionList[full.i]}` : ''}`}
              draggable={false}
              onError={markFailed(srcList[full.i])}
              style={{
                transform: imgFrom,
                visibility: failed[srcList[full.i]] ? 'hidden' : undefined,
              }}
            />
            <div
              aria-hidden="true"
              className={styles.fullScrim}
              style={{ opacity: full.phase === 'closing' ? 0 : 1 }}
            />
          </div>

          {full.phase !== 'closing' && (
            <>
              <div className={styles.fullMeta}>
                <div className={styles.fullIndex} style={{ animationDelay: `${Math.round(fvDur * 0.6)}ms` }}>
                  {pad2(full.i + 1)} / {pad2(N)}
                </div>
                <div className={styles.fullTitleMask}>
                  <h3
                    className={styles.fullTitle}
                    style={{ animationDelay: `${Math.round(fvDur * 0.55)}ms` }}
                  >
                    {titleOf(full.i)}
                  </h3>
                </div>
                {captionList[full.i] && (
                  <p
                    className={styles.fullCaption}
                    style={{ animationDelay: `${Math.round(fvDur * 0.75)}ms` }}
                  >
                    {captionList[full.i]}
                  </p>
                )}
              </div>

              <button
                type="button"
                className={styles.close}
                onClick={closeFull}
                aria-label={closeLabel}
                style={{ animationDelay: `${Math.round(fvDur * 0.7)}ms` }}
              >
                {closeLabel}
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M1 1l8 8M9 1 1 9" stroke="currentColor" strokeWidth="1.2" fill="none" />
                </svg>
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
