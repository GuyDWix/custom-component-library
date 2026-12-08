import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export interface ProjectBook {
  name?: string;
  discipline?: string;
  year?: string;
  image?: string;
  imageAlt?: string;
  link?: string;
}

export interface MyComponentProps {
  title?: string;
  leftWord?: string;
  rightWord?: string;
  books?: ProjectBook[];
  autoplay?: boolean;
  speed?: 'slow' | 'medium' | 'fast';
  leaningBooks?: boolean;
  blackAndWhitePhotos?: boolean;
  className?: string;
}

const PHOTOS = [
  'https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=720&h=880&q=70',
  'https://images.unsplash.com/photo-1558591710-4b4a1ae0f04d?auto=format&fit=crop&w=720&h=880&q=70',
  'https://images.unsplash.com/photo-1515405295579-ba7b45403062?auto=format&fit=crop&w=720&h=880&q=70',
  'https://images.unsplash.com/photo-1618172193622-ae2d025f4032?auto=format&fit=crop&w=720&h=880&q=70',
  'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=720&h=880&q=70',
  'https://images.unsplash.com/photo-1557672172-298e090bd0f1?auto=format&fit=crop&w=720&h=880&q=70',
];

const PHOTO_ALTS = [
  'Swirling smoke shapes',
  'Flowing white wave lines',
  'Broad strokes of paint',
  'Twisting sculptural spiral',
  'Smooth folded curves',
  'Marbled liquid swirls',
];

const DEFAULT_BOOKS: ProjectBook[] = [
  { name: 'Northline', discipline: 'Identity for a coffee roaster', year: '2025', image: PHOTOS[0], imageAlt: PHOTO_ALTS[0], link: '#' },
  { name: 'Soft Machines', discipline: 'Zine on soft robotics', year: '2025', image: PHOTOS[1], imageAlt: PHOTO_ALTS[1], link: '#' },
  { name: 'Field Notes', discipline: 'Packaging for a tea brand', year: '2024', image: PHOTOS[2], imageAlt: PHOTO_ALTS[2], link: '#' },
  { name: 'Common Ground', discipline: 'Museum exhibition graphics', year: '2024', image: PHOTOS[3], imageAlt: PHOTO_ALTS[3], link: '#' },
  { name: 'Pocket Atlas', discipline: 'Illustrated city map', year: '2024', image: PHOTOS[4], imageAlt: PHOTO_ALTS[4], link: '#' },
  { name: 'Signal and Noise', discipline: 'Poster series for a festival', year: '2023', image: PHOTOS[5], imageAlt: PHOTO_ALTS[5], link: '#' },
  { name: 'Halcyon', discipline: 'Visual identity for a hotel', year: '2023', image: PHOTOS[0], imageAlt: PHOTO_ALTS[0], link: '#' },
  { name: 'Quiet Hours', discipline: 'Website for a sleep clinic', year: '2023', image: PHOTOS[1], imageAlt: PHOTO_ALTS[1], link: '#' },
  { name: 'Parcel', discipline: 'Packaging for a bakery', year: '2022', image: PHOTOS[2], imageAlt: PHOTO_ALTS[2], link: '#' },
  { name: 'Tidal', discipline: 'Motion identity for a ferry line', year: '2022', image: PHOTOS[3], imageAlt: PHOTO_ALTS[3], link: '#' },
  { name: 'Oakhouse', discipline: 'Wayfinding for a hospital', year: '2021', image: PHOTOS[4], imageAlt: PHOTO_ALTS[4], link: '#' },
  { name: 'Small Things', discipline: 'Cookbook design', year: '2021', image: PHOTOS[5], imageAlt: PHOTO_ALTS[5], link: '#' },
];

/* Per-style shape of a spine: width and height as a share of the base, lean in degrees. Colours live in the CSS. */
const SHAPES = [
  { w: 1.15, h: 0.92, a: 0.82, t: 0 },
  { w: 1.0, h: 0.8, a: 0.9, t: -7 },
  { w: 0.6, h: 0.9, a: 0.8, t: 0 },
  { w: 1.1, h: 1, a: 0.8, t: 0 },
  { w: 1.25, h: 0.84, a: 0.95, t: 0 },
  { w: 0.68, h: 0.96, a: 0.78, t: 0 },
  { w: 1.4, h: 0.82, a: 0.9, t: 0 },
  { w: 1.05, h: 0.86, a: 0.84, t: 13 },
  { w: 1.2, h: 0.94, a: 0.8, t: 0 },
  { w: 0.64, h: 0.8, a: 0.88, t: -4 },
];

/* The holder of one book: plain inline styles, not a part an owner styles. */
const SLOT = {
  position: 'absolute',
  insetInlineStart: 0,
  insetBlockEnd: 'clamp(30px, 5cqi, 60px)',
  boxSizing: 'border-box',
  perspective: '1250px',
  perspectiveOrigin: '50% 50%',
  transformOrigin: '50% 100%',
} as const;

const SPEEDS = { slow: 0.22, medium: 0.4, fast: 0.7 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function Face({ book, bw }: { book: ProjectBook; bw: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = book.image && !failed ? book.image : '';
  return (
    <div className={styles.coverInner}>
      <div className={[styles.frame, src ? '' : styles.empty].filter(Boolean).join(' ')}>
        {src && (
          <img className={[styles.image, bw ? styles.bw : ''].join(' ')} src={src} alt={book.imageAlt || book.name || ''} draggable={false} onError={() => setFailed(true)} />
        )}
      </div>
      <div className={styles.caption}>
        <span className={styles.coverTitle}>{book.name}</span>
        {(book.discipline || book.year) && (
          <span className={styles.coverSub}>
            <span className={styles.coverSubText}>{book.discipline}</span>
            {book.year && <span className={styles.coverYear}>{book.year}</span>}
          </span>
        )}
      </div>
    </div>
  );
}

export default function MyComponent({
  title = 'Selected Projects',
  leftWord = 'Studio',
  rightWord = 'Contact',
  books = DEFAULT_BOOKS,
  autoplay = true,
  speed = 'medium',
  leaningBooks = true,
  blackAndWhitePhotos = true,
  className,
}: MyComponentProps) {
  const titleId = useId();
  const list = books.filter((b) => b && (b.name || b.image));
  const n = list.length;

  const rootRef = useRef<HTMLElement>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);

  const [size, setSize] = useState({ w: 1000 });
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(0);
  const [reduced, setReduced] = useState(false);

  const st = useRef({ pos: 2, target: 2, hover: false, focus: false, drag: false, inView: true, playing: false, raf: 0, last: 0, active: 0, moved: false, focusAfter: false });
  const cfg = useRef({ n, size, leaningBooks, speed, reduced });
  cfg.current = { n, size, leaningBooks, speed, reduced };
  const playing = autoplay && !reduced;
  st.current.playing = playing;

  const copies = (() => {
    if (!n) return 1;
    const pitch = Math.max(40, size.w * 0.05) * 0.9;
    const need = Math.ceil(size.w / 2 / pitch) + 3;
    const half = Math.max(1, Math.ceil(need / n));
    return Math.min(half, Math.floor(60 / n) || 1) * 2 + 1;
  })();
  const mid = (copies - 1) / 2;

  const layout = useCallback(() => {
    const { n: count, size: sz, leaningBooks: lean_ } = cfg.current;
    const shelf = shelfRef.current;
    if (!shelf || !count) return;
    const W = sz.w;
    const stageH = clamp(W * 0.4, 300, 540);
    const spineW = clamp(W * 0.05, 52, 84);
    const gap = spineW * 0.3;
    shelf.style.setProperty('--stage-h', `${stageH}px`);

    const s = st.current;
    const total = count * (2 * mid + 1);
    const p = (((s.pos % count) + count) % count) + mid * count;
    const f: number[] = new Array(total);
    const wd: number[] = new Array(total);
    const left: number[] = new Array(total);
    const rad = Math.PI / 180;
    const dims = (i: number) => {
      const sh = SHAPES[i % SHAPES.length];
      const H = stageH * sh.h;
      return { sh, T: spineW * sh.w, H, D: Math.min(H * sh.a, W * 0.7) };
    };
    let x = 0;
    for (let j = 0; j < total; j++) {
      const { sh, T, H, D } = dims(j % count);
      f[j] = ease(clamp(1 - Math.abs(j - p), 0, 1));
      const th = -90 * f[j] * rad;
      const lean = lean_ ? Math.abs(Math.sin(sh.t * (1 - f[j]) * rad)) * H * 0.5 : 0;
      wd[j] = Math.abs(T * Math.cos(th)) + D * Math.abs(Math.sin(th)) + lean;
      left[j] = x;
      x += wd[j] + gap;
    }
    const a = clamp(Math.floor(p), 0, total - 2);
    const ca = left[a] + wd[a] / 2;
    const cb = left[a + 1] + wd[a + 1] / 2;
    const anchor = ca + (p - a) * (cb - ca);
    const shift = W / 2 - anchor;
    for (let j = 0; j < total; j++) {
      const el = itemRefs.current[j];
      if (!el) continue;
      const { sh, T, H, D } = dims(j % count);
      const lx = left[j] + shift;
      const off = lx > W + 300 || lx + wd[j] < -300;
      el.style.visibility = off ? 'hidden' : 'visible';
      if (off) continue;
      const tilt = lean_ ? sh.t * (1 - f[j]) : 0;
      el.style.inlineSize = `${wd[j]}px`;
      el.style.blockSize = `${H}px`;
      el.style.transform = `translate3d(${lx}px,0,0) rotateZ(${tilt}deg)`;
      el.style.setProperty('--f', f[j].toFixed(3));
      el.style.setProperty('--t', `${T}px`);
      el.style.setProperty('--d', `${D}px`);
      el.style.setProperty('--tz', `${lerp(-D / 2, -T / 2, f[j])}px`);
      el.style.setProperty('--theta', `${-90 * f[j]}deg`);
    }
    const idx = (((Math.round(s.pos) % count) + count) % count);
    if (idx !== s.active) {
      s.active = idx;
      setActive(idx);
    }
  }, [mid]);

  const loop = useCallback((t: number) => {
    const s = st.current;
    const dt = Math.min(0.05, (t - (s.last || t)) / 1000);
    s.last = t;
    const c = cfg.current;
    const running = s.playing && !s.focus && !s.drag && s.inView;
    if (running) s.target += SPEEDS[c.speed] * dt;
    if (c.reduced) s.pos = s.target;
    else s.pos += (s.target - s.pos) * (1 - Math.exp(-dt * (s.drag ? 18 : 7)));
    layout();
    const settled = Math.abs(s.target - s.pos) < 0.0006;
    if (running || !settled) s.raf = requestAnimationFrame(loop);
    else {
      s.pos = s.target;
      layout();
      s.raf = 0;
      s.last = 0;
    }
  }, [layout]);

  const kick = useCallback(() => {
    const s = st.current;
    if (!s.raf && s.inView) {
      s.last = 0;
      s.raf = requestAnimationFrame(loop);
    }
  }, [loop]);

  const settle = useCallback(() => {
    const s = st.current;
    s.target = Math.round(s.target);
    kick();
  }, [kick]);

  /* measure, motion preference, visibility */
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => setSize({ w: Math.max(240, root.clientWidth) });
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(root);
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const onMq = () => setReduced(!!mq?.matches);
    onMq();
    mq?.addEventListener?.('change', onMq);
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([e]) => {
          st.current.inView = e.isIntersecting;
          if (e.isIntersecting) kick();
        })
      : null;
    io?.observe(root);
    setReady(true);
    return () => {
      ro?.disconnect();
      io?.disconnect();
      mq?.removeEventListener?.('change', onMq);
      cancelAnimationFrame(st.current.raf);
      st.current.raf = 0;
    };
  }, [kick]);

  useEffect(() => {
    layout();
    kick();
  }, [layout, kick, size, n, copies, leaningBooks, playing, ready]);

  /* sideways wheel / trackpad */
  useEffect(() => {
    const shelf = shelfRef.current;
    if (!shelf) return;
    let timer = 0;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      st.current.target += e.deltaX / 90;
      kick();
      window.clearTimeout(timer);
      if (!st.current.playing) timer = window.setTimeout(settle, 140);
    };
    shelf.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      shelf.removeEventListener('wheel', onWheel);
      window.clearTimeout(timer);
    };
  }, [kick, settle]);

  /* move focus to the front book after keyboard moves */
  useEffect(() => {
    if (!st.current.focusAfter) return;
    st.current.focusAfter = false;
    const el = shelfRef.current?.querySelector<HTMLElement>('[data-front="true"]');
    el?.focus({ preventScroll: true });
  }, [active]);

  const drag = useRef({ x: 0, t: 0, id: -1 });
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { x: e.clientX, t: st.current.target, id: e.pointerId };
    st.current.moved = false;
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!st.current.drag && Math.abs(dx) > 6) {
      st.current.drag = true;
      st.current.moved = true;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    if (st.current.drag) {
      const pitch = clamp(size.w * 0.05, 52, 84) * 1.35;
      st.current.target = d.t - dx / pitch;
      kick();
    }
  };
  const endDrag = (e: ReactPointerEvent) => {
    if (drag.current.id !== e.pointerId) return;
    drag.current.id = -1;
    if (st.current.drag) {
      st.current.drag = false;
      if (st.current.playing) kick();
      else settle();
    }
  };

  const select = (j: number) => {
    const s = st.current;
    const p = (((s.pos % n) + n) % n) + mid * n;
    s.target = Math.round(s.pos) + (j - Math.round(p));
    kick();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const s = st.current;
    let handled = true;
    if (e.key === 'ArrowRight') s.target = Math.round(s.target) + 1;
    else if (e.key === 'ArrowLeft') s.target = Math.round(s.target) - 1;
    else if (e.key === 'Home') s.target = Math.round(s.target) - active;
    else if (e.key === 'End') s.target = Math.round(s.target) + (n - 1 - active);
    else handled = false;
    if (handled) {
      e.preventDefault();
      s.focusAfter = true;
      kick();
    }
  };

  if (!n) return <section className={[styles.root, className].filter(Boolean).join(' ')} ref={rootRef} aria-labelledby={titleId}><div className={styles.head}><h2 id={titleId} className={styles.title}>{title}</h2></div></section>;

  const items: JSX.Element[] = [];
  for (let c = 0; c < copies; c++) {
    for (let i = 0; i < n; i++) {
      const j = c * n + i;
      const book = list[i];
      const isFront = c === mid && i === active;
      const label = [book.name, book.discipline].filter(Boolean).join(', ');
      const onHit = (e: React.MouseEvent) => {
        if (st.current.moved) {
          e.preventDefault();
          st.current.moved = false;
          return;
        }
        if (i !== st.current.active) {
          e.preventDefault();
          select(j);
        }
      };
      const common = {
        className: styles.hit,
        'aria-label': label,
        tabIndex: isFront ? 0 : -1,
        'data-front': isFront ? 'true' : undefined,
        onClick: onHit,
        draggable: false,
      };
      items.push(
        <li
          key={j}
          ref={(el) => { itemRefs.current[j] = el; }}
          style={{ ...SLOT, willChange: reduced ? 'auto' : 'transform' }}
          aria-hidden={c !== mid ? true : undefined}
        >
          <div className={styles.box}>
            <div className={[styles.spine, styles[`v${i % 10}`], styles[`p${i % 10}`]].join(' ')} aria-hidden="true">
              <span className={[styles.spineMain, i % 2 ? styles.up : ''].join(' ')}>
                <span className={[styles.spineTitle, styles[`t${i % 10}`]].join(' ')}>{book.name}</span>
                {book.discipline && <span className={[styles.spineSub, styles[`u${i % 10}`]].join(' ')}>{book.discipline}</span>}
              </span>
              {book.year && <span className={[styles.spineMark, i % 2 ? styles.up : ''].join(' ')}>{book.year}</span>}
            </div>
            <div className={[styles.cover, styles[`v${i % 10}`]].join(' ')}>
              <Face book={book} bw={blackAndWhitePhotos} />
            </div>
            <div className={[styles.back, styles[`v${i % 10}`]].join(' ')} aria-hidden="true" />
          </div>
          {book.link ? <a {...common} href={book.link} aria-current={i === active ? 'true' : undefined} /> : <button type="button" {...common} aria-current={i === active ? 'true' : undefined} />}
        </li>,
      );
    }
  }

  return (
    <section
      ref={rootRef}
      aria-labelledby={titleId}
      className={[styles.root, className].filter(Boolean).join(' ')}
      onFocus={(e) => { if (e.target.matches?.(':focus-visible')) { st.current.focus = true; settle(); } }}
      onBlur={() => { st.current.focus = false; kick(); }}
    >
      <div className={styles.head}>
        {leftWord && <span className={styles.leftWord}>{leftWord}</span>}
        <h2 id={titleId} className={styles.title}>{title}</h2>
        {rightWord && <span className={styles.rightWord}>{rightWord}</span>}
      </div>
      <div
        ref={shelfRef}
        className={styles.shelf}
        data-ready={ready ? 'true' : 'false'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      >
        <ul className={styles.list} aria-label={title}>
          {items}
        </ul>
      </div>
    </section>
  );
}
