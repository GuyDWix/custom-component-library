Create a custom element called "Flip Filter Grid". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: items (title, image, category, optional detail), categories, columns. Add other settings if they help.

```tsx
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import styles from './Component.module.css';

export interface FlipFilterItem {
  title: string;
  image?: string;
  category?: string;
  detail?: string;
}

export interface FlipFilterCategory {
  name: string;
}

export interface FlipFilterGridProps {
  items?: FlipFilterItem[];
  categories?: FlipFilterCategory[];
  columns?: number;
  allLabel?: string;
  className?: string;
}

export const defaultCategories: FlipFilterCategory[] = [
  { name: 'Produce' },
  { name: 'Bakery' },
  { name: 'Dairy' },
  { name: 'Pantry' },
];

export const defaultItems: FlipFilterItem[] = [
  { title: 'Early strawberries', category: 'Produce', detail: '$6 / punnet', image: 'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&w=900&q=70' },
  { title: 'Sourdough boule', category: 'Bakery', detail: '$7', image: 'https://images.unsplash.com/photo-1486887396153-fa416526c108?auto=format&fit=crop&w=900&q=70' },
  { title: 'Aged blue cheese', category: 'Dairy', detail: '$9 / 200g', image: 'https://images.unsplash.com/photo-1452195100486-9cc805987862?auto=format&fit=crop&w=900&q=70' },
  { title: 'Wildflower honey', category: 'Pantry', detail: '$12 / jar', image: 'https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?auto=format&fit=crop&w=900&q=70' },
  { title: 'Vine tomatoes', category: 'Produce', detail: '$5 / kg', image: 'https://images.unsplash.com/photo-1534940519139-f860fb3c6e38?auto=format&fit=crop&w=900&q=70' },
  { title: 'Butter croissants', category: 'Bakery', detail: '$3.50 each', image: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=900&q=70' },
  { title: 'Farmhouse wheel', category: 'Dairy', detail: '$14', image: 'https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?auto=format&fit=crop&w=900&q=70' },
  { title: 'House spice blend', category: 'Pantry', detail: '$6', image: 'https://images.unsplash.com/photo-1506368249639-73a05d6f6488?auto=format&fit=crop&w=900&q=70' },
  { title: 'Market veg box', category: 'Produce', detail: '$22 / box', image: 'https://images.unsplash.com/photo-1566385101042-1a0aa0c1268c?auto=format&fit=crop&w=900&q=70' },
  { title: 'Seeded rye loaf', category: 'Bakery', detail: '$8', image: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=900&q=70' },
  { title: 'Single-origin beans', category: 'Pantry', detail: '$16 / 250g', image: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=900&q=70' },
  { title: 'Tropical fruit box', category: 'Produce', detail: '$18', image: 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=900&q=70' },
];

/* ---------- layout ---------- */

type Slot = { col: number; row: number; cs: number; rs: number };
type Pose = { x: number; y: number; w: number; h: number; s: number; o: number };
type Body = Pose & { vx: number; vy: number; vw: number; vh: number; vs: number; vo: number; delay: number; t: Pose };

const KP = 170;
const DP = 13;
const KS = 300;
const DS = 28;

const TILE_PAD = 10;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const colsFor = (width: number, wanted: number) => {
  const want = clamp(Math.round(wanted) || 3, 2, 5);
  if (width < 520) return 2;
  if (width < 760) return Math.min(want, 3);
  return want;
};

/* First card is the featured 2x2; every row is stretched full so no lone last card. */
const place = (n: number, c: number): Slot[] => {
  const out: Slot[] = [];
  let idx = 0;
  let featRows = 0;
  if (n >= 4) {
    featRows = n - 1 > c - 2 ? 2 : 1;
    out.push({ col: 0, row: 0, cs: 2, rs: featRows });
    idx = 1;
  }
  let row = 0;
  while (idx < n) {
    const start = row < featRows ? 2 : 0;
    const free = c - start;
    if (free <= 0) {
      row += 1;
      continue;
    }
    const k = Math.min(free, n - idx);
    const span = free / k;
    for (let j = 0; j < k; j++) out.push({ col: start + j * span, row, cs: span, rs: 1 });
    idx += k;
    row += 1;
  }
  return out;
};

const rowsOf = (slots: Slot[]) => slots.reduce((m, s) => Math.max(m, s.row + s.rs), 0);

const makeBody = (t: Pose): Body => ({ ...t, vx: 0, vy: 0, vw: 0, vh: 0, vs: 0, vo: 0, delay: 0, t: { ...t } });

/* ---------- component ---------- */

export default function FlipFilterGrid({
  items = defaultItems,
  categories = defaultCategories,
  columns = 4,
  allLabel = 'All',
  className,
}: FlipFilterGridProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState<Record<number, boolean>>({});

  const rootRef = useRef<HTMLElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const cardEls = useRef<(HTMLLIElement | null)[]>([]);
  const probeEls = useRef<(HTMLDivElement | null)[]>([]);
  const bodies = useRef<Body[]>([]);
  const boardH = useRef({ p: 0, v: 0, t: 0 });
  const raf = useRef(0);
  const lastWidth = useRef(0);
  const inView = useRef(true);
  const revealed = useRef(false);
  const reduced = useRef(false);
  const visibleRef = useRef<number[]>([]);
  const columnsRef = useRef(columns);

  /* which items show, ordered by the order chips were picked */
  const total = items.length;
  const known = new Set(categories.map((c) => c.name));
  const picked = selected.filter((s) => known.has(s));
  const visible = items
    .map((_, i) => i)
    .filter((i) => picked.length === 0 || picked.includes(items[i].category ?? ''))
    .sort((a, b) => {
      if (picked.length === 0) return a - b;
      const d = picked.indexOf(items[a].category ?? '') - picked.indexOf(items[b].category ?? '');
      return d || a - b;
    });
  visibleRef.current = visible;
  columnsRef.current = columns;
  const visibleKey = visible.join(',');
  const featuredIndex = visible.length >= 4 ? visible[0] : -1;

  const counts = categories.map((c) => items.filter((it) => it.category === c.name).length);

  /* ----- painting ----- */
  const paint = useCallback(() => {
    bodies.current.forEach((b, i) => {
      const el = cardEls.current[i];
      if (!el) return;
      const rot = clamp(b.vx * 0.006, -9, 9);
      const gone = b.t.o === 0 && b.o < 0.02;
      el.style.width = `${Math.max(b.w, 0).toFixed(1)}px`;
      el.style.height = `${Math.max(b.h, 0).toFixed(1)}px`;
      el.style.transform = `translate3d(${b.x.toFixed(2)}px, ${b.y.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${Math.max(b.s, 0).toFixed(4)})`;
      el.style.opacity = clamp(b.o, 0, 1).toFixed(3);
      el.style.visibility = gone ? 'hidden' : 'visible';
      el.style.zIndex = b.t.o === 0 ? '1' : '2';
    });
    if (boardRef.current) boardRef.current.style.height = `${Math.max(boardH.current.p, 0).toFixed(1)}px`;
  }, []);

  /* ----- physics loop ----- */
  const tick = useCallback(
    (now: number, last: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
      const h = dt / steps;
      let busy = false;
      bodies.current.forEach((b) => {
        if (b.delay > 0) {
          b.delay -= dt * 1000;
          busy = true;
          return;
        }
        const t = b.t;
        for (let n = 0; n < steps; n++) {
          b.vx += (KP * (t.x - b.x) - DP * b.vx) * h;
          b.vy += (KP * (t.y - b.y) - DP * b.vy) * h;
          b.vw += (KP * (t.w - b.w) - DP * b.vw) * h;
          b.vh += (KP * (t.h - b.h) - DP * b.vh) * h;
          b.vs += (KS * (t.s - b.s) - DS * b.vs) * h;
          b.vo += (KS * (t.o - b.o) - DS * b.vo) * h;
          b.x += b.vx * h;
          b.y += b.vy * h;
          b.w += b.vw * h;
          b.h += b.vh * h;
          b.s += b.vs * h;
          b.o += b.vo * h;
        }
        const moving =
          Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.vw) + Math.abs(b.vh) > 0.5 ||
          Math.abs(t.x - b.x) + Math.abs(t.y - b.y) + Math.abs(t.w - b.w) + Math.abs(t.h - b.h) > 0.3 ||
          Math.abs(t.s - b.s) > 0.002 ||
          Math.abs(t.o - b.o) > 0.004;
        if (moving) busy = true;
        else Object.assign(b, { x: t.x, y: t.y, w: t.w, h: t.h, s: t.s, o: t.o, vx: 0, vy: 0, vw: 0, vh: 0, vs: 0, vo: 0 });
      });
      const hb = boardH.current;
      for (let n = 0; n < steps; n++) {
        hb.v += (KP * (hb.t - hb.p) - DP * hb.v) * h;
        hb.p += hb.v * h;
      }
      if (Math.abs(hb.v) > 0.4 || Math.abs(hb.t - hb.p) > 0.3) busy = true;
      else Object.assign(hb, { p: hb.t, v: 0 });
      paint();
      raf.current = busy ? requestAnimationFrame((t2) => tick(t2, now)) : 0;
    },
    [paint],
  );

  const kick = useCallback(() => {
    if (raf.current) return;
    const start = performance.now();
    raf.current = requestAnimationFrame((t) => tick(t, start - 16));
  }, [tick]);

  /* ----- compute targets and retarget the springs ----- */
  const relayout = useCallback(
    (snap: boolean) => {
      const board = boardRef.current;
      if (!board) return;
      const W = board.clientWidth;
      if (W <= 0) return;
      const vis = visibleRef.current;
      const n = vis.length;
      const c = colsFor(W, columnsRef.current);
      const gap = W < 520 ? 12 : 16;
      const cellW = (W - (c - 1) * gap) / c;

      let cap = 0;
      vis.forEach((i) => {
        const p = probeEls.current[i];
        if (!p) return;
        p.style.width = `${Math.max(cellW - 2 * TILE_PAD, 0)}px`;
        cap = Math.max(cap, p.offsetHeight);
      });
      const rowH = Math.max(112, cellW * 0.64) + 2 * TILE_PAD + cap;
      const slots = place(n, c);
      const rows = rowsOf(slots);
      const boardTarget = rows ? rows * (rowH + gap) - gap : 0;

      const fresh = bodies.current.length !== items.length;
      const instant = snap || fresh || reduced.current || !inView.current;
      let enterRank = 0;
      let moveRank = 0;
      const next: Body[] = [];

      items.forEach((_, i) => {
        const rank = vis.indexOf(i);
        const prev = fresh ? undefined : bodies.current[i];
        let t: Pose;
        if (rank >= 0) {
          const s = slots[rank];
          t = { x: s.col * (cellW + gap), y: s.row * (rowH + gap), w: s.cs * (cellW + gap) - gap, h: s.rs * (rowH + gap) - gap, s: 1, o: 1 };
        } else {
          t = { x: (W - cellW) / 2, y: (boardTarget - rowH) / 2, w: cellW, h: rowH, s: 0.3, o: 0 };
        }
        if (!prev) {
          const b = makeBody(t);
          if (rank < 0) Object.assign(b, { s: 0.3, o: 0 });
          next[i] = b;
        } else {
          next[i] = prev;
        }
        const b = next[i];
        const wasShown = b.t.o === 1;
        b.t = t;
        if (instant) {
          const hold = rank >= 0 && !revealed.current && !reduced.current;
          Object.assign(b, t, { vx: 0, vy: 0, vw: 0, vh: 0, vs: 0, vo: 0, delay: 0 });
          if (hold) Object.assign(b, { y: t.y + 26, s: 0.94, o: 0 });
          return;
        }
        if (rank >= 0 && !wasShown) {
          Object.assign(b, { x: (W - cellW) / 2, y: (boardTarget - rowH) / 2, w: cellW, h: rowH, s: 0.3, o: 0, vx: 0, vy: 0, vw: 0, vh: 0, vs: 0, vo: 0 });
          b.delay = 120 + enterRank * 40;
          enterRank += 1;
        } else if (rank >= 0) {
          const moved = Math.abs(t.x - b.x) + Math.abs(t.y - b.y) + Math.abs(t.w - b.w) + Math.abs(t.h - b.h) > 0.5;
          if (moved) {
            b.delay = 30 + moveRank * 24;
            moveRank += 1;
          }
        } else {
          b.delay = 0;
        }
      });
      bodies.current = next;
      const hb = boardH.current;
      hb.t = boardTarget;
      if (instant) Object.assign(hb, { p: boardTarget, v: 0 });
      lastWidth.current = W;
      paint();
      if (!instant) kick();
    },
    [items, paint, kick],
  );

  const reveal = useCallback(() => {
    if (revealed.current) return;
    revealed.current = true;
    if (reduced.current) {
      relayout(true);
      return;
    }
    visibleRef.current.forEach((i, rank) => {
      const b = bodies.current[i];
      if (b) b.delay = rank * 46;
    });
    kick();
  }, [kick, relayout]);

  /* ----- effects ----- */
  useIsoLayoutEffect(() => {
    setReady(true);
  }, []);

  useIsoLayoutEffect(() => {
    if (!ready) return;
    relayout(false);
  }, [ready, visibleKey, items, columns, relayout]);

  useEffect(() => {
    if (!ready) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reduced.current = mq.matches;
      if (mq.matches) {
        revealed.current = true;
        relayout(true);
      }
    };
    sync();
    mq.addEventListener('change', sync);
    const board = boardRef.current;
    const root = rootRef.current;
    let timer = 0;
    const ro = new ResizeObserver(() => {
      const w = board?.clientWidth ?? 0;
      if (w > 0 && Math.abs(w - lastWidth.current) > 0.5) relayout(true);
    });
    if (board) ro.observe(board);
    const io = new IntersectionObserver(
      ([entry]) => {
        inView.current = entry.isIntersecting;
        if (entry.isIntersecting) reveal();
      },
      { threshold: 0.12 },
    );
    if (root) io.observe(root);
    timer = window.setTimeout(reveal, 1400);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => relayout(false));
    return () => {
      mq.removeEventListener('change', sync);
      ro.disconnect();
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, [ready, relayout, reveal]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  /* ----- interaction ----- */
  const toggle = (name: string) => {
    setSelected((cur) => (cur.includes(name) ? cur.filter((c) => c !== name) : [...cur, name]));
  };
  const clear = () => {
    if (picked.length === 0) return;
    setSelected([]);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && picked.length) {
      e.preventDefault();
      clear();
    }
  };

  const rootStyle = { '--ffg-cols': clamp(Math.round(columns) || 3, 2, 5) } as CSSProperties;

  const caption = (it: FlipFilterItem, index: number, featured: boolean, probe?: (el: HTMLDivElement | null) => void) => (
    <div
      ref={probe}
      className={[styles.caption, featured && styles.captionFeatured, probe && styles.probe].filter(Boolean).join(' ')}
      aria-hidden={probe ? true : undefined}
    >
      <p className={featured ? `${styles.title} ${styles.titleFeatured}` : styles.title}>{it.title}</p>
      <p className={styles.meta}>
        <span className={styles.category}>
          <span className={styles.index} aria-hidden="true">
            {String(index + 1).padStart(2, '0')}
          </span>
          {it.category}
        </span>
        {it.detail && <span className={styles.detail}>{it.detail}</span>}
      </p>
    </div>
  );

  return (
    <section
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      style={rootStyle}
      aria-label="Filterable gallery"
      onKeyDown={onKeyDown}
    >
      <div className={styles.stall}>
        <div className={styles.chips} role="group" aria-label="Filter by category">
          <button type="button" className={picked.length === 0 ? `${styles.chip} ${styles.chipOn}` : styles.chip} aria-pressed={picked.length === 0} onClick={clear}>
            <span className={styles.chipLabel}>{allLabel}</span>
            <span className={styles.chipCount}>{total}</span>
          </button>
          {categories.map((c, ci) =>
            counts[ci] === 0 ? null : (
              <button
                key={`${c.name}-${ci}`}
                type="button"
                className={picked.includes(c.name) ? `${styles.chip} ${styles.chipOn}` : styles.chip}
                aria-pressed={picked.includes(c.name)}
                onClick={() => toggle(c.name)}
              >
                <span className={styles.chipLabel}>{c.name}</span>
                <span className={styles.chipCount}>{counts[ci]}</span>
              </button>
            ),
          )}
        </div>

        <span className={styles.tally} aria-hidden="true">
          {`${String(visible.length).padStart(2, '0')} / ${String(total).padStart(2, '0')} items`}
        </span>

        <p className={styles.srOnly} aria-live="polite">
          {`Showing ${visible.length} of ${total}`}
        </p>

        <div ref={boardRef} className={styles.board}>
          <ul className={ready ? `${styles.grid} ${styles.gridLive}` : styles.grid}>
            {items.map((it, i) => {
              const shown = visible.includes(i);
              const featured = i === featuredIndex;
              return (
                <li
                  key={i}
                  ref={(el) => {
                    cardEls.current[i] = el;
                  }}
                  className={ready ? `${styles.card} ${styles.cardLive}` : styles.card}
                  aria-hidden={!shown}
                >
                  <div className={styles.cardBody}>
                    <div className={ready ? styles.media : `${styles.media} ${styles.mediaStatic}`}>
                      <span className={styles.monogram} aria-hidden="true">
                        {(it.title.trim()[0] ?? '').toUpperCase()}
                      </span>
                      {it.image && !broken[i] && (
                        <img
                          className={styles.image}
                          src={it.image}
                          alt=""
                          draggable={false}
                          loading="lazy"
                          onError={() => setBroken((b) => ({ ...b, [i]: true }))}
                        />
                      )}
                    </div>
                    {caption(it, i, featured)}
                  </div>
                </li>
              );
            })}
          </ul>
          {ready &&
            items.map((it, i) => (
              <Fragment key={i}>
                {caption(it, i, false, (el) => {
                  probeEls.current[i] = el;
                })}
              </Fragment>
            ))}
        </div>
      </div>
    </section>
  );
}
```

```css
/* Soft-UI tray: clay ground, raised tiles, pressed chips, one accent. */
.root {
  --font-display: 'Fraunces';
  --font-mono: 'JetBrains Mono';

  position: relative;
  box-sizing: border-box;
  inline-size: 100%;
  container-type: inline-size;
  container-name: ffg;
  overflow: hidden;
  color: #16140f;
  font-family: var(--font-mono), ui-monospace, 'SF Mono', 'Menlo', 'Consolas', monospace;
  font-synthesis: none;
  background-color: #e7e4dc;
  -webkit-font-smoothing: antialiased;
  -webkit-tap-highlight-color: transparent;
}

.root::selection {
  background: #c2381b;
  color: #ffffff;
}

.stall {
  --pad: clamp(18px, 3.4cqw, 40px);
  box-sizing: border-box;
  padding: clamp(20px, 3cqw, 36px) var(--pad) clamp(28px, 3.6cqw, 48px);
}

/* ---------- chips ---------- */

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin: 0 0 clamp(18px, 2.4cqw, 28px);
  padding: 0;
}

@container ffg (max-width: 719px) {
  .chips {
    flex-wrap: nowrap;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    margin-inline: calc(var(--pad) * -1);
    padding: 8px var(--pad) 14px;
  }

  .chips::-webkit-scrollbar {
    display: none;
  }
}

.chip {
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-block-size: 44px;
  box-sizing: border-box;
  margin: 0;
  padding: 0 20px;
  border: 0;
  border-radius: 999px;
  background: #efece6;
  box-shadow: 8px 10px 22px rgba(88, 80, 62, 0.28), -7px -7px 18px rgba(255, 255, 255, 0.9);
  color: #55514a;
  font-family: var(--font-mono), ui-monospace, 'SF Mono', 'Menlo', 'Consolas', monospace;
  font-weight: 500;
  font-size: 12px;
  line-height: 1;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
  transition:
    box-shadow 260ms cubic-bezier(0.2, 0.8, 0.2, 1),
    color 200ms cubic-bezier(0.2, 0.8, 0.2, 1),
    transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.chip::before {
  content: '';
  inline-size: 8px;
  block-size: 8px;
  border-radius: 50%;
  background: #c2381b;
  scale: 0;
  margin-inline-end: -8px;
  transition:
    scale 320ms cubic-bezier(0.3, 1.6, 0.5, 1),
    margin 320ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.chip:hover {
  color: #16140f;
}

.chip:active {
  transform: scale(0.97);
}

.chip:focus-visible {
  outline: 2px solid #16140f;
  outline-offset: 3px;
}

.chipOn {
  color: #16140f;
  box-shadow: inset 4px 5px 10px rgba(88, 80, 62, 0.28), inset -4px -4px 9px rgba(255, 255, 255, 0.9);
}

.chipOn::before {
  scale: 1;
  margin-inline-end: 0;
}

.chipLabel {
  overflow-wrap: normal;
}

.chipCount {
  color: #55514a;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}

.tally {
  display: block;
  margin: 0 0 clamp(14px, 2cqw, 22px);
  padding-inline-start: 4px;
  color: #55514a;
  font-family: var(--font-mono), ui-monospace, 'SF Mono', 'Menlo', 'Consolas', monospace;
  font-weight: 400;
  font-size: 11px;
  line-height: 1;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
}

/* ---------- board ---------- */

.board {
  position: relative;
  inline-size: 100%;
}

.grid {
  display: grid;
  grid-template-columns: repeat(var(--ffg-cols, 4), minmax(0, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gridLive {
  position: absolute;
  inset: 0;
  display: block;
}

.card {
  position: relative;
  box-sizing: border-box;
  min-inline-size: 0;
}

.cardLive {
  position: absolute;
  inset-block-start: 0;
  inset-inline-start: 0;
  transform-origin: 50% 62%;
  will-change: transform, opacity;
}

.cardBody {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  block-size: 100%;
  padding: 10px;
  border-radius: 22px;
  background: #efece6;
  box-shadow: 8px 10px 22px rgba(88, 80, 62, 0.28), -7px -7px 18px rgba(255, 255, 255, 0.9);
  overflow: hidden;
}

.media {
  position: relative;
  flex: 1 1 auto;
  min-block-size: 0;
  margin-block-end: 10px;
  overflow: hidden;
  border-radius: 14px;
  background: #dcd6c6;
}

.mediaStatic {
  flex: none;
  aspect-ratio: 4 / 3;
}

.monogram {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: rgba(22, 20, 15, 0.22);
  font: 300 italic 72px/1 var(--font-display), 'Iowan Old Style', 'Georgia', 'Times New Roman', serif;
  font-style: italic;
}

.image {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
  transition: transform 900ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.image:hover {
  transform: scale(1.03);
}

.caption {
  display: flex;
  flex-direction: column;
  gap: 5px;
  box-sizing: border-box;
  padding: 0 6px 2px;
}

.captionFeatured {
  gap: 8px;
}

.probe {
  position: absolute;
  inset-block-start: 0;
  inset-inline-start: 0;
  visibility: hidden;
  pointer-events: none;
}

.title {
  margin: 0;
  color: #16140f;
  font: 400 21px/1.1 var(--font-display), 'Iowan Old Style', 'Georgia', 'Times New Roman', serif;
  font-variation-settings: 'opsz' 48;
  letter-spacing: -0.012em;
  text-wrap: balance;
  overflow-wrap: break-word;
  hyphens: auto;
}

.titleFeatured {
  font-size: clamp(28px, 4.2cqw, 56px);
  font-weight: 300;
  font-style: italic;
  font-variation-settings: 'opsz' 144;
  line-height: 1.02;
  letter-spacing: -0.025em;
}

@container ffg (max-width: 519px) {
  .title {
    font-size: 18px;
  }

  .titleFeatured {
    font-size: 26px;
  }
}

.meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 12px;
  margin: 0;
  color: #55514a;
  font-family: var(--font-mono), ui-monospace, 'SF Mono', 'Menlo', 'Consolas', monospace;
  font-weight: 400;
  font-size: 11px;
  line-height: 1.4;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.category {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.index {
  flex: none;
  color: #c2381b;
  font-variant-numeric: tabular-nums;
}

.detail {
  color: #16140f;
  font-variant-numeric: tabular-nums;
}

.srOnly {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .chip,
  .chip::before,
  .image {
    transition: none;
  }

  .image:hover {
    transform: none;
  }
}
```
