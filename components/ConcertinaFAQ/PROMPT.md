Create a custom element called "Collapsible Concertina". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: items (title, content), allow multiple open. Add other settings if they help.

The site owner must be able to select and style each of these separately: title bands, title text, arrow, content sheet, content text.

```tsx
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import styles from './Component.module.css';

export interface CollapsibleConcertinaItem {
  title: string;
  content: string;
}

export interface CollapsibleConcertinaProps {
  items?: CollapsibleConcertinaItem[];
  allowMultipleOpen?: boolean;
}

export const defaultItems: CollapsibleConcertinaItem[] = [
  {
    title: 'How long does a custom print order take?',
    content:
      'Most orders leave the studio within eight working days. Letterpress needs a day to dry between colours, so a two-colour job takes closer to twelve. If the paper is already on the shelf we can often turn a small run around in three.',
  },
  {
    title: 'Can I see a proof before you print?',
    content:
      'Always. You get a photographed proof within two days and a physical proof on request, folded and trimmed exactly as the final piece will be. Nothing goes on the press until you have signed it off.',
  },
  {
    title: 'Which paper stocks do you use?',
    content:
      'Cotton rag, recycled kraft and a soft uncoated white, all sourced from mills within 300 miles of the studio. Swatch cards are free and arrive in a day or two, so you can feel the weight before you commit.',
  },
  {
    title: 'Do you ship abroad?',
    content:
      'Yes, to over forty countries. Tracked shipping is included on orders above 120 euros, and customs paperwork is filled in for you. Parcels are flat-packed between boards so every corner arrives crisp.',
  },
  {
    title: 'How do I change or cancel an order?',
    content:
      'Message us before the plates are made and we will change anything at no cost. After that we can still adjust quantities, but ink and paper already cut are charged at cost.',
  },
];

type Anim = { p: number; v: number; live: boolean };

const STIFFNESS = 110;
const DAMPING = 19;
const STAGGER = 0.12;
const MAX_FOLD = 56;
const FALLBACK_HEIGHT = 168;
const RAD = Math.PI / 180;

/* Brush-painted chevron: loaded start on the left, tapering to a dry, split tip on the right. */
const BRUSH_SHAPE =
  'M5.3 7.6C6 7.3 6.6 7.6 7.1 8.1L12 13C13.7 11.3 15.6 9.4 18.3 7.9C18.9 7.6 19.5 7.7 19.3 8.1C17 10 14.9 12.4 13.2 14.6C12.6 15.4 11.6 15.6 10.9 14.9L4.6 9.3C4 8.7 4.5 7.9 5.3 7.6Z';
const BRUSH_DRY = 'M15 11.5C16 10.5 17.1 9.6 18.4 8.6';
const BRUSH_SPINE = 'M3.6 6.8L12 14.3L20.8 6.4';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/*
 * Always an even number of pleats, folded in pairs. Each pair makes a "V" whose crease points
 * out at the viewer: the top of the sheet stays hinged to the band above, the foot stays level
 * with the band below, and only the creases in between come forward.
 */
const pleatCountFor = (width: number) => (width < 760 ? 2 : 4);

/** Smooth in-out curve, so each pleat eases into and out of its turn. */
const ease = (v: number) => v * v * (3 - 2 * v);

/**
 * Fold angles (degrees, MAX_FOLD = shut, 0 = flat) for each pleat at spring position p.
 * Both pleats of a pair share one angle, so every pair lands its lower edge back on the sheet's
 * plane at every moment. The sheet never folds past MAX_FOLD; the last stretch is a gentle squash.
 */
function pose(p: number, n: number): number[] {
  const pairs = Math.max(1, Math.floor(n / 2));
  const span = 1 - STAGGER * (pairs - 1);
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const pair = Math.floor(k / 2);
    const base = ease(clamp01((clamp01(p) - STAGGER * pair) / span));
    out.push(MAX_FOLD * (1 - base));
  }
  return out;
}

export default function CollapsibleConcertina({
  items = defaultItems,
  allowMultipleOpen = false,
}: CollapsibleConcertinaProps) {
  const entries = items.filter((entry) => entry.title);
  const count = entries.length;
  const uid = useId();
  const brushId = `cf-brush${uid.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const [open, setOpen] = useState<number[]>([0]);
  const [pleats, setPleats] = useState(4);
  const [sizes, setSizes] = useState<number[]>([]);
  const [reduced, setReduced] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const wrapRefs = useRef<(HTMLDivElement | null)[]>([]);
  const copyRefs = useRef<(HTMLDivElement | null)[]>([]);
  const bandRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const anim = useRef<Anim[]>([]);
  const targets = useRef<number[]>([]);
  const heights = useRef<number[]>([]);
  const pleatsRef = useRef(4);
  const reducedRef = useRef(false);
  const inViewRef = useRef(true);
  const raf = useRef(0);
  const last = useRef(0);

  const openNow = allowMultipleOpen ? open : open.slice(-1);
  const openKey = openNow.join(',');

  heights.current = entries.map((_, i) => Math.ceil((sizes[i] || FALLBACK_HEIGHT) / pleats));
  pleatsRef.current = pleats;
  reducedRef.current = reduced;

  /* Paint one item at spring position p (inline styles override the resting CSS). */
  const paint = useCallback((i: number, p: number) => {
    const item = itemRefs.current[i];
    const wrap = wrapRefs.current[i];
    if (!item || !wrap) return;
    const n = pleatsRef.current;
    const h = heights.current[i] ?? 0;
    const thetas = pose(p, n);
    const facets = wrap.querySelectorAll<HTMLElement>('[data-facet]');
    let total = 0;
    thetas.forEach((t) => {
      total += Math.cos(t * RAD);
    });
    /* Visible share of the sheet follows p; whatever the shallow folds cannot hide is squashed away. */
    const squash = Math.min(1, clamp01(p) / Math.max(total / n, 0.001));
    let prev = 0;
    thetas.forEach((t, k) => {
      const el = facets[k];
      if (!el) return;
      const a = (k % 2 === 0 ? 1 : -1) * t;
      const turn = `rotateX(${(a - prev).toFixed(2)}deg)`;
      el.style.transform = k === 0 ? `scaleY(${squash.toFixed(4)}) ${turn}` : turn;
      el.style.setProperty('--sh', (Math.sin(t * RAD) / Math.sin(MAX_FOLD * RAD)).toFixed(3));
      prev = a;
    });
    const textFrom = n <= 2 ? 0.5 : 0.15;
    wrap.style.blockSize = `${(h * total * squash).toFixed(2)}px`;
    wrap.style.visibility = p > 0.002 ? 'visible' : 'hidden';
    item.style.setProperty('--mv', '1');
    item.style.setProperty('--p', clamp01(p).toFixed(3));
    item.style.setProperty('--tx', clamp01((p - textFrom) / 0.32).toFixed(3));
    const lift = clamp01((p - 0.72) / 0.28);
    item.style.setProperty('--cv', (lift * lift * (3 - 2 * lift)).toFixed(3));
  }, []);

  /* Hand an item back to the resting CSS (also the reduced-motion and SSR state). */
  const rest = useCallback((i: number) => {
    const item = itemRefs.current[i];
    const wrap = wrapRefs.current[i];
    if (!item || !wrap) return;
    ['--mv', '--p', '--tx', '--cv'].forEach((k) => item.style.removeProperty(k));
    wrap.style.removeProperty('block-size');
    wrap.style.removeProperty('visibility');
    wrap.querySelectorAll<HTMLElement>('[data-facet]').forEach((el) => {
      el.style.removeProperty('transform');
      el.style.removeProperty('--sh');
    });
  }, []);

  const tick = useCallback(
    (now: number) => {
      raf.current = 0;
      const dt = Math.min((now - last.current) / 1000, 1 / 30);
      last.current = now;
      let active = false;
      anim.current.forEach((a, i) => {
        if (!a.live) return;
        const goal = targets.current[i] ?? 0;
        if (!inViewRef.current) {
          a.p = goal;
          a.v = 0;
          a.live = false;
          rest(i);
          return;
        }
        const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
        const step = dt / steps;
        for (let s = 0; s < steps; s++) {
          a.v += (STIFFNESS * (goal - a.p) - DAMPING * a.v) * step;
          a.p += a.v * step;
        }
        if (Math.abs(a.p - goal) < 0.0006 && Math.abs(a.v) < 0.004) {
          a.p = goal;
          a.v = 0;
          a.live = false;
          rest(i);
        } else {
          paint(i, a.p);
          active = true;
        }
      });
      if (active) raf.current = requestAnimationFrame(tick);
    },
    [paint, rest],
  );

  /* Retarget every item whenever the open set changes; runs before paint so nothing flashes. */
  useIsoLayoutEffect(() => {
    while (anim.current.length < count) {
      const i = anim.current.length;
      anim.current.push({ p: i === 0 ? 1 : 0, v: 0, live: false });
    }
    let any = false;
    for (let i = 0; i < count; i++) {
      const goal = openNow.includes(i) ? 1 : 0;
      targets.current[i] = goal;
      const a = anim.current[i];
      if (a.p === goal && !a.live) continue;
      if (reducedRef.current || !inViewRef.current) {
        a.p = goal;
        a.v = 0;
        a.live = false;
        rest(i);
      } else {
        a.live = true;
        paint(i, a.p);
        any = true;
      }
    }
    if (any && !raf.current) {
      last.current = performance.now();
      raf.current = requestAnimationFrame(tick);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, count, reduced, paint, rest, tick]);

  useEffect(
    () => () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
    },
    [],
  );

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
    const io = new IntersectionObserver(([entry]) => {
      inViewRef.current = entry.isIntersecting;
    });
    io.observe(root);
    const ro = new ResizeObserver(([entry]) => setPleats(pleatCountFor(entry.contentRect.width)));
    ro.observe(root);
    return () => {
      io.disconnect();
      ro.disconnect();
    };
  }, []);

  /* Measure each item's content at its flat height so the pleats can be cut from it. */
  useIsoLayoutEffect(() => {
    const measure = () => {
      const next = entries.map((_, i) => copyRefs.current[i]?.offsetHeight ?? 0);
      setSizes((prev) => (prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    copyRefs.current.slice(0, count).forEach((el) => el && ro.observe(el));
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, pleats, items]);

  const toggle = (i: number) => {
    setOpen((prev) => {
      const current = allowMultipleOpen ? prev : prev.slice(-1);
      if (current.includes(i)) return current.filter((v) => v !== i);
      return allowMultipleOpen ? [...current, i] : [i];
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const from = bandRefs.current.findIndex((el) => el === e.target);
    if (from < 0) return;
    let to = from;
    if (e.key === 'ArrowDown') to = (from + 1) % count;
    else if (e.key === 'ArrowUp') to = (from - 1 + count) % count;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = count - 1;
    else return;
    e.preventDefault();
    bandRefs.current[to]?.focus();
  };

  const renderFacet = (i: number, k: number, text: string): ReactNode => (
    <div
      key={k}
      data-facet=""
      className={k === 0 ? `${styles.facet} ${styles.facetFirst}` : styles.facet}
      style={{ '--k': k } as CSSProperties}
    >
      <div
        className={
          k + 1 < pleats
            ? styles.slice
            : i === count - 1
              ? `${styles.slice} ${styles.sliceLast}`
              : `${styles.slice} ${styles.sliceFoot}`
        }
      >
        {/* Folding look-alike of the content; the real, selectable text is the flat layer. */}
        <div className={`${styles.copy} ${styles.copyGhost}`} aria-hidden="true">
          <p className={styles.answerText}>{text}</p>
        </div>
        <span className={k % 2 === 0 ? styles.shadeLit : styles.shadeDark} aria-hidden="true" />
        <span className={styles.crease} aria-hidden="true" />
      </div>
      {k + 1 < pleats ? renderFacet(i, k + 1, text) : null}
    </div>
  );


  return (
    <div ref={rootRef} className={styles.root}>
      <div className={styles.frame}>
        <ul
          className={styles.list}
          role="list"
          aria-description="Use the up and down arrow keys to move between titles; Enter or Space opens or closes an item."
          onKeyDown={onKeyDown}
        >
          {entries.map((item, i) => {
            const isOpen = openNow.includes(i);
            const bandId = `${uid}-q${i}`;
            const panelId = `${uid}-a${i}`;
            const itemStyle = { '--h': `${heights.current[i]}px`, '--n': pleats } as CSSProperties;
            return (
              <li
                key={i}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                className={isOpen ? `${styles.item} ${styles.itemOpen}` : styles.item}
                style={itemStyle}
              >
                <h3 className={styles.heading}>
                  <button
                    ref={(el) => {
                      bandRefs.current[i] = el;
                    }}
                    id={bandId}
                    type="button"
                    className={i === count - 1 ? `${styles.band} ${styles.bandLast}` : styles.band}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggle(i)}
                  >
                    <span className={styles.qText}>{item.title}</span>
                    <span className={isOpen ? `${styles.mark} ${styles.markOpen}` : styles.mark} aria-hidden="true">
                      <svg className={styles.chev} viewBox="0 0 24 24" width="24" height="24" focusable="false">
                        <defs>
                          <filter id={`${brushId}-${i}-f`} x="-20%" y="-20%" width="140%" height="140%">
                            <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed={i + 3} result="grain" />
                            <feDisplacementMap in="SourceGraphic" in2="grain" scale="0.6" />
                          </filter>
                          {/* Each mask is a fat stroke along the chevron's spine; unrolling it paints the brush left to right. */}
                          <mask id={`${brushId}-${i}-d`} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
                            <path className={isOpen ? styles.drawOff : styles.drawOn} d={BRUSH_SPINE} pathLength={1} />
                          </mask>
                          <mask id={`${brushId}-${i}-u`} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
                            <path className={isOpen ? styles.drawOn : styles.drawOff} d={BRUSH_SPINE} pathLength={1} />
                          </mask>
                        </defs>
                        {/* Pointing down (shut) */}
                        <g className={isOpen ? styles.strokeOff : styles.strokeOn}>
                          <g mask={`url(#${brushId}-${i}-d)`}>
                            <g filter={`url(#${brushId}-${i}-f)`}>
                              <path className={styles.chevBrush} d={BRUSH_SHAPE} />
                              <path className={styles.chevDry} d={BRUSH_DRY} />
                            </g>
                          </g>
                        </g>
                        {/* Pointing up (open): the same stroke mirrored, still painted left to right */}
                        <g className={isOpen ? styles.strokeOn : styles.strokeOff}>
                          <g transform="matrix(1 0 0 -1 0 24)">
                            <g mask={`url(#${brushId}-${i}-u)`}>
                              <g filter={`url(#${brushId}-${i}-f)`}>
                                <path className={styles.chevBrush} d={BRUSH_SHAPE} />
                                <path className={styles.chevDry} d={BRUSH_DRY} />
                              </g>
                            </g>
                          </g>
                        </g>
                      </svg>
                    </span>
                  </button>
                </h3>
                <div
                  ref={(el) => {
                    wrapRefs.current[i] = el;
                  }}
                  id={panelId}
                  role="region"
                  aria-labelledby={bandId}
                  className={[
                    styles.answer,
                    isOpen ? styles.answerOpen : '',
                    reduced ? (isOpen ? styles.answerStaticOpen : styles.answerStatic) : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {renderFacet(i, 0, item.content)}
                  {/* The real content: flat, selectable, shown whenever the sheet is at rest. */}
                  <div
                    ref={(el) => {
                      copyRefs.current[i] = el;
                    }}
                    className={`${styles.copy} ${styles.flat}`}
                  >
                    <p className={styles.answerText}>{item.content}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
```

```css
.root {
  --font: 'Corben';
  position: relative;
  isolation: isolate;
  overflow: clip;
  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  border-radius: 20px;
  background: #d8d7d4;
  color: #252422;
  font-family: var(--font), Georgia, 'Times New Roman', serif;
  box-shadow:
    0 0 0 1px rgba(37, 36, 34, 0.1),
    0 24px 40px -32px rgba(37, 36, 34, 0.32);
}

.frame {
  --pad: clamp(1.1rem, 5.5cqi, 3.5rem);
  position: relative;
  z-index: 1;
  display: block;
  padding: clamp(0.75rem, 3.4cqi, 2.5rem);
}

.list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.item {
  position: relative;
  margin: 0;
  padding: 0;
}

.heading {
  margin: 0;
  font: inherit;
}

/* ---- Question bands: one even warm-grey stock, a hairline between folds ---- */

.band {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: clamp(0.75rem, 3cqi, 2rem);
  box-sizing: border-box;
  inline-size: 100%;
  margin: 0;
  padding-block: clamp(1rem, 2.8cqi, 1.75rem);
  padding-inline: var(--pad) clamp(1rem, 3.5cqi, 2.5rem);
  border: 0;
  border-radius: 0;
  background: #eae9e6;
  color: #252422;
  font-family: var(--font), Georgia, 'Times New Roman', serif;
  text-align: start;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.45),
    inset 0 -1px 0 rgba(37, 36, 34, 0.14);
}

.item:first-child .band {
  border-start-start-radius: 8px;
  border-start-end-radius: 8px;
}

/* The last band rounds its foot while shut, and hands the corners to the sheet as it opens. */
.bandLast {
  border-end-start-radius: calc((1 - var(--p, 0)) * 8px);
  border-end-end-radius: calc((1 - var(--p, 0)) * 8px);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45);
}

.itemOpen .bandLast {
  border-end-start-radius: calc((1 - var(--p, 1)) * 8px);
  border-end-end-radius: calc((1 - var(--p, 1)) * 8px);
}

.band::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: rgba(255, 255, 255, 0.35);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.22s ease-out;
}

.band:hover::before {
  opacity: 1;
}

.band:focus-visible {
  outline: 3px solid #252422;
  outline-offset: -6px;
}

.qText {
  position: relative;
  z-index: 2;
  display: block;
  min-inline-size: 0;
  max-inline-size: 30em;
  font-weight: normal;
  font-size: clamp(1.0625rem, 0.92rem + 1.15cqi, 1.5rem);
  line-height: 1.3;
  letter-spacing: -0.01em;
  text-wrap: balance;
  overflow-wrap: break-word;
  hyphens: manual;
  transform: translateY(0);
  transition: transform 0.12s ease-out;
}

.band:active .qText {
  transform: translateY(1px);
}

.qText::selection {
  background: #3a3835;
  color: #f7f7f5;
}

.mark {
  position: relative;
  z-index: 2;
  flex: none;
  display: grid;
  place-items: center;
  inline-size: 2.25rem;
  block-size: 2.25rem;
  color: #252422;
  opacity: 0.85;
  transition: opacity 0.2s ease-out;
}

.band:hover .mark {
  opacity: 1;
}

.markOpen {
  opacity: 1;
}

.chev {
  display: block;
  inline-size: 1.75rem;
  block-size: 1.75rem;
  overflow: visible;
}

/*
 * Arrow redraw: the old stroke fades out, then the new one is painted left to right.
 * The visible stroke appears as its mask starts to unroll; the hidden one rewinds its mask once faded.
 */
.strokeOn {
  opacity: 1;
  transition: opacity 0s linear 0.16s;
}

.strokeOff {
  opacity: 0;
  transition: opacity 0.16s ease-out;
}

.drawOn,
.drawOff {
  fill: none;
  stroke: #ffffff;
  stroke-width: 5.5;
  stroke-linecap: butt;
  stroke-linejoin: round;
  stroke-dasharray: 1 2;
}

.drawOn {
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 0.55s cubic-bezier(0.5, 0.05, 0.3, 1) 0.18s;
}

.drawOff {
  stroke-dashoffset: 1;
  transition: stroke-dashoffset 0s linear 0.16s;
}

@media (prefers-reduced-motion: reduce) {
  .strokeOn,
  .strokeOff,
  .drawOn,
  .drawOff {
    transition: none;
  }
}

/* Brush-painted chevron: a tapered filled stroke with a slightly ragged edge. */
.chevBrush {
  fill: currentColor;
  stroke: none;
}

/* Bristles splitting as the brush runs dry at the tip (same stock as the band). */
.chevDry {
  fill: none;
  stroke: #eae9e6;
  stroke-width: 0.3;
  stroke-linecap: round;
}

/* ---- The answer: a clean sheet cut into pleats that fold flat ---- */

.answer {
  position: relative;
  z-index: 2;
  margin: 0;
  block-size: calc(var(--h) * var(--n) * var(--p, 0));
  visibility: hidden;
  opacity: clamp(0, calc(var(--p, 0) * 10), 1);
  perspective: 1600px;
  perspective-origin: 50% -2rem;
}

.answerOpen {
  visibility: visible;
}

.itemOpen .answer {
  block-size: calc(var(--h) * var(--n) * var(--p, 1));
  opacity: clamp(0, calc(var(--p, 1) * 10), 1);
}

.answerStatic {
  transition:
    block-size 0.22s ease-out,
    visibility 0s linear 0.22s;
}

.answerStaticOpen {
  transition:
    block-size 0.22s ease-out,
    visibility 0s;
}

.facet {
  position: absolute;
  inset-inline: 0;
  inset-block-start: 100%;
  block-size: var(--h);
  transform-origin: 50% 0;
  transform-style: preserve-3d;
}

.facetFirst {
  inset-block-start: 0;
}

/* Each pleat runs 1px under the next one, so no hairline seam shows where two pleats meet. */
.slice {
  position: absolute;
  inset: 0 0 -1px;
  overflow: hidden;
  background: #f7f7f5;
}

/* Only the very last answer rounds its foot, to sit inside the frame's rounded corner. */
.sliceLast {
  inset-block-end: 0;
  border-end-start-radius: 8px;
  border-end-end-radius: 8px;
}

/*
 * Soft, long shadow the question band casts onto the sheet sliding out from under it.
 * A strip sits just above the sheet (clipped away) so only its shadow falls inside.
 */
.facetFirst > .slice::before {
  content: '';
  position: absolute;
  inset-inline: -3rem;
  inset-block-start: -3rem;
  block-size: 3rem;
  z-index: 1;
  pointer-events: none;
  box-shadow:
    0 0.35rem 0.9rem -0.45rem rgba(37, 36, 34, 0.16),
    0 1.6rem 2.8rem -1.5rem rgba(37, 36, 34, 0.2);
}

/* Same dark hairline the bands carry, so the fold below an open sheet matches the closed ones. */
.sliceFoot {
  inset-block-end: 0;
  box-shadow: inset 0 -1px 0 rgba(37, 36, 34, 0.14);
}

/* The same soft shadow, mirrored: the next band casts it up onto the foot of the open sheet. */
.sliceFoot::after {
  content: '';
  position: absolute;
  inset-inline: -3rem;
  inset-block-end: -3rem;
  block-size: 3rem;
  z-index: 1;
  pointer-events: none;
  box-shadow:
    0 -0.35rem 0.9rem -0.45rem rgba(37, 36, 34, 0.16),
    0 -1.6rem 2.8rem -1.5rem rgba(37, 36, 34, 0.2);
}

.copy {
  position: absolute;
  inset-inline: 0;
  inset-block-start: calc(var(--k) * var(--h) * -1);
  box-sizing: border-box;
  padding-block: clamp(1.25rem, 3cqi, 2rem) clamp(1.5rem, 3.6cqi, 2.4rem);
  padding-inline: var(--pad) clamp(1rem, 4cqi, 3rem);
  color: #252422;
  opacity: var(--tx, 1);
}

/* Pleat copies only show while the sheet is folding (--mv is 1 then, unset at rest). */
.copyGhost {
  pointer-events: none;
  user-select: none;
  opacity: calc(var(--tx, 1) * var(--mv, 0));
}

/* One flat, selectable copy on top of the pleats, shown whenever the sheet is at rest. */
.flat {
  inset-block-start: 0;
  z-index: 3;
  opacity: calc(1 - var(--mv, 0));
}

.answerText {
  margin: 0;
  max-inline-size: 62ch;
  font-weight: normal;
  font-size: clamp(0.9375rem, 0.9rem + 0.3cqi, 1.0625rem);
  line-height: 1.75;
  letter-spacing: 0;
  color: #383633;
  text-wrap: pretty;
  overflow-wrap: break-word;
  hyphens: manual;
}

.answerText::selection {
  background: #3a3835;
  color: #f7f7f5;
}

/* Pleat shading: facets turned up catch the light, facets turned down fall into shade. */
.shadeLit,
.shadeDark,
.crease {
  position: absolute;
  inset-inline: 0;
  pointer-events: none;
  opacity: var(--sh, 0);
}

.shadeLit {
  inset-block: 0;
  background: linear-gradient(
    180deg,
    rgba(255, 255, 255, 0.24) 0%,
    rgba(255, 255, 255, 0) 45%,
    rgba(37, 36, 34, 0.05) 100%
  );
}

.shadeDark {
  inset-block: 0;
  background: linear-gradient(
    180deg,
    rgba(37, 36, 34, 0.14) 0%,
    rgba(37, 36, 34, 0.05) 55%,
    rgba(255, 255, 255, 0.06) 100%
  );
}

.crease {
  inset-block-start: 0;
  block-size: 1px;
  background: rgba(37, 36, 34, 0.12);
}
```
