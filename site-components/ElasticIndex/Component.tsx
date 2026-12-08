import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import styles from './Component.module.css';

export interface ElasticIndexItem {
  title: string;
  meta?: string;
  year?: string;
  image?: string;
  alt?: string;
  url?: string;
}

export type ElasticIndexSpringiness = 'soft' | 'snappy' | 'loose';

export interface ElasticIndexProps {
  /** The rows of the index, in order. */
  items?: ElasticIndexItem[];
  /** How far rows stretch under a fast scroll. 0 turns the stretch off, 1 is the default, 2 is the most. */
  stretch?: number;
  /** How the rows settle after the scroll stops. */
  springiness?: ElasticIndexSpringiness;
  /** Show the running number beside each row. */
  showNumbers?: boolean;
  /** Name of the list for screen readers. */
  label?: string;
  className?: string;
}

const photo = (id: string) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=70`;

const DEFAULT_ITEMS: ElasticIndexItem[] = [
  {
    title: 'House Nine',
    meta: 'Private residence, Lisbon',
    year: '2026',
    image: photo('1487958449943-2429e8be8625'),
    alt: 'White modern building with sharp balconies against a clear sky',
    url: '#house-nine',
  },
  {
    title: 'Salt Works',
    meta: 'Cultural centre, Aveiro',
    year: '2026',
    image: photo('1511818966892-d7d671e672a2'),
    alt: 'Glass towers seen from street level',
    url: '#salt-works',
  },
  {
    title: 'North Pier',
    meta: 'Ferry terminal, Bergen',
    year: '2025',
    image: photo('1486718448742-163732cd1544'),
    alt: 'Two curved, ribbed facades meeting the sky',
    url: '#north-pier',
  },
  {
    title: 'Kiln Yard',
    meta: 'Studio housing, Ghent',
    year: '2025',
    image: photo('1494526585095-c41746248156'),
    alt: 'Low concrete house lit at dusk',
    url: '#kiln-yard',
  },
  {
    title: 'Glass Annex',
    meta: 'Office extension, Rotterdam',
    year: '2024',
    image: photo('1518005020951-eccb494ad742'),
    alt: 'Curved white balconies in hard light',
    url: '#glass-annex',
  },
  {
    title: 'Orchard Hall',
    meta: 'School and library, Girona',
    year: '2024',
    image: photo('1479839672679-a46483c0e7c8'),
    alt: 'White apartment block with square balconies',
    url: '#orchard-hall',
  },
  {
    title: 'Tide Rooms',
    meta: 'Coastal hotel, Faro',
    year: '2023',
    image: photo('1431576901776-e539bd916ba2'),
    alt: 'Glass and steel facades seen from below',
    url: '#tide-rooms',
  },
  {
    title: 'Low Bridge',
    meta: 'Footbridge and landing, Porto',
    year: '2023',
    image: photo('1449157291145-7efd050a4d0e'),
    alt: 'Looking up between two towers into a bright sky',
    url: '#low-bridge',
  },
];

interface SpringPreset {
  k: number;
  zeta: number;
  kick: number;
}

const PRESETS: Record<ElasticIndexSpringiness, SpringPreset> = {
  soft: { k: 120, zeta: 0.42, kick: 2.2 },
  snappy: { k: 230, zeta: 0.3, kick: 3.8 },
  loose: { k: 84, zeta: 0.16, kick: 3.4 },
};

const TONES = [styles.tone0, styles.tone1, styles.tone2, styles.tone3, styles.tone4, styles.tone5];

/** Longest unbreakable run in a title (spaces and hyphens are break points). */
function longestRun(title: string): number {
  let longest = 0;
  for (const word of title.split(/\s+/)) {
    const parts = word.split('-');
    parts.forEach((part, i) => {
      const len = part.length + (i < parts.length - 1 ? 1 : 0);
      if (len > longest) longest = len;
    });
  }
  return longest;
}

function cx(...parts: Array<string | false | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export default function ElasticIndex({
  items = DEFAULT_ITEMS,
  stretch = 1,
  springiness = 'snappy',
  showNumbers = true,
  label = 'Project index',
  className,
}: ElasticIndexProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const rowRefs = useRef<Array<HTMLLIElement | null>>([]);
  const titleRefs = useRef<Array<HTMLElement | null>>([]);
  const thumbRefs = useRef<Array<HTMLElement | null>>([]);
  const sideRefs = useRef<Array<HTMLElement | null>>([]);
  const [active, setActive] = useState(-1);
  const [failed, setFailed] = useState<Record<number, boolean>>({});

  const count = items.length;
  const strength = Math.max(0, Math.min(2, Number.isFinite(stretch) ? stretch : 1));
  const preset = PRESETS[springiness] ?? PRESETS.snappy;

  const fits = useMemo(
    () =>
      items.map((item) => {
        const title = item.title || '';
        const byWord = 9.8 / Math.max(1, longestRun(title));
        const byLength = Math.max(0.56, Math.sqrt(24 / Math.max(1, title.length)));
        return Math.min(1, byWord, byLength);
      }),
    [items],
  );

  const markFailed = useCallback((index: number) => {
    setFailed((prev) => (prev[index] ? prev : { ...prev, [index]: true }));
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined') return;

    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = reduceQuery.matches;
    let inView = false;
    let raf = 0;

    // Per-row spring state.
    const x = new Float32Array(count); // title stretch
    const xv = new Float32Array(count);
    const t = new Float32Array(count); // thumbnail lag (heavier)
    const tv = new Float32Array(count);
    const target = new Float32Array(count); // delayed velocity target
    const rowTop = new Float32Array(count);
    const rowH = new Float32Array(count);
    const room = new Float32Array(count); // how much taller a title may grow, as a fraction
    const dirty = new Uint8Array(count);

    let scroller: HTMLElement | null = null;
    let originX = '0%';

    const findScroller = () => {
      scroller = null;
      let node = root.parentElement;
      while (node && node !== document.body && node !== document.documentElement) {
        const oy = window.getComputedStyle(node).overflowY;
        if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && node.scrollHeight > node.clientHeight + 1) {
          scroller = node;
          break;
        }
        node = node.parentElement;
      }
      originX = window.getComputedStyle(root).direction === 'rtl' ? '100%' : '0%';
    };

    const measure = () => {
      findScroller();
      for (let i = 0; i < count; i += 1) {
        const row = rowRefs.current[i];
        if (!row) continue;
        rowTop[i] = row.offsetTop;
        rowH[i] = row.offsetHeight;
        // Free space around the title inside its own row, so a stretched title never lands on other text.
        const title = titleRefs.current[i];
        const box = title ? title.parentElement : null;
        room[i] = 0.25;
        if (title && box) {
          const top = title.offsetTop;
          const bottom = top + title.offsetHeight;
          let above = top - box.offsetTop;
          for (let c = 0; c < box.children.length; c += 1) {
            const el = box.children[c] as HTMLElement;
            if (el === title) continue;
            const elBottom = el.offsetTop + el.offsetHeight;
            if (elBottom <= top + 2) above = Math.min(above, top - elBottom);
          }
          const below = box.offsetTop + box.offsetHeight - bottom;
          const free = Math.max(8, Math.min(above, below) + 3);
          room[i] = free / Math.max(1, title.offsetHeight);
        }
      }
    };

    const scrollPos = () => (scroller ? scroller.scrollTop : window.scrollY);

    const clearAll = () => {
      for (let i = 0; i < count; i += 1) {
        x[i] = 0;
        xv[i] = 0;
        t[i] = 0;
        tv[i] = 0;
        target[i] = 0;
        dirty[i] = 0;
        const row = rowRefs.current[i];
        const title = titleRefs.current[i];
        const thumb = thumbRefs.current[i];
        const side = sideRefs.current[i];
        if (row) row.style.transform = '';
        if (title) {
          title.style.transform = '';
          title.style.willChange = '';
        }
        if (thumb) thumb.style.transform = '';
        if (side) side.style.transform = '';
      }
    };

    let lastTime = 0;
    let lastPos = 0;
    let smooth = 0;
    let stillMs = 0;
    let movingMs = 0;
    let peak = 0;
    let kicked = true;
    let idle = true;
    let restFrames = 0;

    const frame = (now: number) => {
      raf = window.requestAnimationFrame(frame);
      const dt = Math.min(34, now - lastTime);
      lastTime = now;
      if (dt <= 0) return;

      const pos = scrollPos();
      let delta = pos - lastPos;
      lastPos = pos;
      if (!Number.isFinite(delta)) delta = 0;
      // A jump (wheel notch without smoothing, page-down key) still counts, as one shove.
      if (delta > 640) delta = 640;
      if (delta < -640) delta = -640;
      const v = delta / dt; // px per ms
      smooth += (v - smooth) * (1 - Math.exp(-dt / 16));

      // Hard stop: the page was travelling fast for a while and has now been still for ~3 frames.
      if (Math.abs(v) > 0.3) {
        movingMs += dt;
        kicked = false;
      }
      if (Math.abs(v) >= Math.abs(peak)) peak = Math.max(-6, Math.min(6, v));
      else peak *= Math.exp(-dt / 110);
      stillMs = Math.abs(v) < 0.04 ? stillMs + dt : 0;
      let kick = 0;
      if (stillMs >= 44) {
        if (!kicked && movingMs >= 60 && Math.abs(peak) > 0.6) {
          kick = -Math.sign(peak) * Math.min(Math.abs(peak) * 1.5, 4.5) * preset.kick;
          smooth *= 0.2;
        }
        kicked = true;
        peak = 0;
        movingMs = 0;
      }

      if (idle && Math.abs(smooth) < 0.002 && kick === 0) {
        // While resting, re-check now and then which ancestor actually scrolls.
        restFrames += 1;
        if (restFrames >= 90) {
          restFrames = 0;
          const before = scroller;
          findScroller();
          if (scroller !== before) lastPos = scrollPos();
        }
        return;
      }

      const rootRect = root.getBoundingClientRect();
      let viewTop = 0;
      let viewH = window.innerHeight;
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        viewTop = r.top;
        viewH = r.height;
      }
      const viewMid = viewTop + viewH / 2;
      const half = Math.max(1, viewH / 2);
      const drive = smooth / 3;
      const damp = 2 * preset.zeta * Math.sqrt(preset.k);
      const h = dt / 2000; // two sub-steps, in seconds
      let energy = 0;

      for (let i = 0; i < count; i += 1) {
        const mid = rootRect.top + rowTop[i] + rowH[i] / 2;
        const dist = Math.min(1.6, Math.abs(mid - viewMid) / half);
        const variance = ((i * 5) % 4) / 3;

        // The wave: rows further from the centre hear about the scroll later.
        const tau = 16 + dist * 95 + (i % 3) * 9;
        target[i] += (drive - target[i]) * (1 - Math.exp(-dt / tau));

        const mass = 1 + 0.34 * variance + 0.22 * dist;
        const thumbMass = mass + 0.9;
        if (kick !== 0) {
          xv[i] += kick / mass;
          tv[i] += (kick * 0.7) / thumbMass;
        }
        for (let s = 0; s < 2; s += 1) {
          xv[i] += ((-preset.k * (x[i] - target[i]) - damp * xv[i]) / mass) * h;
          x[i] += xv[i] * h;
          tv[i] += ((-preset.k * 0.5 * (t[i] - target[i]) - damp * 0.8 * tv[i]) / thumbMass) * h;
          t[i] += tv[i] * h;
        }
        if (!Number.isFinite(x[i]) || !Number.isFinite(xv[i])) {
          x[i] = 0;
          xv[i] = 0;
        }
        if (!Number.isFinite(t[i]) || !Number.isFinite(tv[i])) {
          t[i] = 0;
          tv[i] = 0;
        }
        if (x[i] > 6) x[i] = 6;
        if (x[i] < -6) x[i] = -6;
        if (t[i] > 6) t[i] = 6;
        if (t[i] < -6) t[i] = -6;
        energy += Math.abs(x[i]) + Math.abs(xv[i]) * 0.05 + Math.abs(t[i]) + Math.abs(tv[i]) * 0.05;

        // Only touch rows near the viewport.
        const near = mid > viewTop - viewH * 0.6 && mid < viewTop + viewH * 1.6;
        if (!near && !dirty[i]) continue;

        const row = rowRefs.current[i];
        const title = titleRefs.current[i];
        const thumb = thumbRefs.current[i];
        const side = sideRefs.current[i];
        if (!near) {
          if (row) row.style.transform = '';
          if (title) {
            title.style.transform = '';
            title.style.willChange = '';
          }
          if (thumb) thumb.style.transform = '';
          if (side) side.style.transform = '';
          dirty[i] = 0;
          continue;
        }

        const e = Math.tanh(x[i]); // signed, soft-clamped to -1..1
        const et = Math.tanh(t[i]);
        const scale = 1 + Math.min(0.44, room[i], Math.abs(e) * 0.25 * strength);
        const skew = Math.max(-4, Math.min(4, e * 2.1 * strength));
        const shift = e * 9 * strength * (0.35 + dist);
        if (row) row.style.transform = `translate3d(0, ${shift.toFixed(2)}px, 0)`;
        if (title) {
          // The trailing edge stays put; the glyphs pull out in the direction of travel.
          title.style.transformOrigin = `${originX} ${e >= 0 ? '100%' : '0%'}`;
          title.style.transform = `skewY(${skew.toFixed(3)}deg) scaleY(${scale.toFixed(4)})`;
          title.style.willChange = 'transform';
        }
        if (thumb) {
          thumb.style.transform = `translate3d(0, ${(et * 30 * strength).toFixed(2)}px, 0) rotate(${(
            et *
            -1.6 *
            strength
          ).toFixed(3)}deg) scaleY(${(1 + Math.abs(et) * 0.07 * strength).toFixed(4)})`;
        }
        if (side) side.style.transform = `translate3d(0, ${(et * 9 * strength).toFixed(2)}px, 0)`;
        dirty[i] = 1;
      }

      if (energy < 0.004 * Math.max(1, count) && Math.abs(smooth) < 0.002) {
        clearAll();
        idle = true;
      } else {
        idle = false;
      }
    };

    const start = () => {
      if (raf || reduced || !inView || strength === 0) return;
      measure();
      lastTime = performance.now();
      lastPos = scrollPos();
      smooth = 0;
      stillMs = 0;
      movingMs = 0;
      peak = 0;
      kicked = true;
      raf = window.requestAnimationFrame(frame);
    };

    const stop = () => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
      clearAll();
      idle = true;
    };

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
        if (inView) start();
        else stop();
      },
      { rootMargin: '15% 0px' },
    );
    io.observe(root);

    const ro = new ResizeObserver(() => measure());
    ro.observe(root);

    const onReduce = () => {
      reduced = reduceQuery.matches;
      if (reduced) stop();
      else start();
    };
    reduceQuery.addEventListener('change', onReduce);

    return () => {
      io.disconnect();
      ro.disconnect();
      reduceQuery.removeEventListener('change', onReduce);
      stop();
    };
  }, [count, strength, preset]);

  return (
    <nav ref={rootRef} className={cx(styles.root, className)} aria-label={label}>
      <ol className={styles.list}>
        {items.map((item, index) => {
          const on = active === index;
          const number = String(index + 1).padStart(2, '0');
          const hasImage = Boolean(item.image) && !failed[index];
          const fitStyle = { '--fit': fits[index].toFixed(3) } as CSSProperties;
          const body = (
            <>
              {showNumbers ? (
                <span className={styles.num}>
                  <span className={cx(styles.numInner, on && styles.numInnerOn)}>
                    <span className={styles.numFront}>{number}</span>
                    <span className={styles.numBack} aria-hidden="true">
                      {number}
                    </span>
                  </span>
                </span>
              ) : null}
              <h3
                className={styles.title}
                style={fitStyle}
                ref={(node) => {
                  titleRefs.current[index] = node;
                }}
              >
                <span className={cx(styles.titleText, on && styles.titleTextOn)}>{item.title}</span>
              </h3>
              <span
                className={styles.thumb}
                ref={(node) => {
                  thumbRefs.current[index] = node;
                }}
              >
                <span className={cx(styles.thumbClip, TONES[index % TONES.length], on && styles.thumbClipOn)}>
                  {hasImage ? (
                    <img
                      className={cx(styles.img, on && styles.imgOn)}
                      src={item.image}
                      alt={item.alt ?? ''}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      onError={() => markFailed(index)}
                    />
                  ) : (
                    <span className={cx(styles.blank, on && styles.blankOn)} aria-hidden="true">
                      {showNumbers ? number : (item.title || '').trim().charAt(0)}
                    </span>
                  )}
                </span>
              </span>
              <span
                className={styles.side}
                ref={(node) => {
                  sideRefs.current[index] = node;
                }}
              >
                {item.year ? <span className={styles.year}>{item.year}</span> : null}
                {item.meta ? <span className={styles.meta}>{item.meta}</span> : null}
              </span>
            </>
          );
          const rowClass = cx(styles.link, !showNumbers && styles.linkNoNum);
          const handlers = {
            onPointerEnter: () => setActive(index),
            onPointerLeave: () => setActive((cur) => (cur === index ? -1 : cur)),
          };
          return (
            <li
              key={`${index}-${item.title}`}
              className={cx(styles.row, index === count - 1 && styles.rowLast)}
              ref={(node) => {
                rowRefs.current[index] = node;
              }}
            >
              {item.url ? (
                <a
                  className={rowClass}
                  href={item.url}
                  {...handlers}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive((cur) => (cur === index ? -1 : cur))}
                >
                  {body}
                </a>
              ) : (
                <div className={rowClass} {...handlers}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
