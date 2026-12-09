Create a custom element called "Record Crate Browser". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: items (image, title, subtitle or price label), records visible in the fan (default 6). Add other settings if they help.

The site owner must be able to select and style each of these separately: big title behind the records, record sleeve image, price label, crate, title under the crate, counter, previous and next buttons, jump-to list.

```tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface CrateItem {
  image?: string;
  title: string;
  subtitle?: string;
}

export interface RecordCrateBrowserProps {
  items?: CrateItem[];
  visibleCount?: number;
  className?: string;
}

const DEFAULT_ITEMS: CrateItem[] = [
  {
    image: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?q=80&w=640&h=640&fit=crop&auto=format',
    title: 'Midnight Pressing',
    subtitle: '£9.50 · VG+',
  },
  {
    image: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?q=80&w=640&h=640&fit=crop&auto=format',
    title: 'Blue Hour Static',
    subtitle: '£12 · NM',
  },
  {
    image: 'https://images.unsplash.com/photo-1471478331149-c72f17e33c73?q=80&w=640&h=640&fit=crop&auto=format',
    title: 'Neon District',
    subtitle: '£8 · VG',
  },
  {
    image: 'https://images.unsplash.com/photo-1603048588665-791ca8aea617?q=80&w=640&h=640&fit=crop&auto=format',
    title: 'Tide Charts',
    subtitle: '£14 · M',
  },
  {
    image: 'https://images.unsplash.com/photo-1550684376-efcbd6e3f031?q=80&w=640&h=640&fit=crop&auto=format',
    title: 'Low Light Room',
    subtitle: '£7.50 · G+',
  },
  {
    image: 'https://images.unsplash.com/photo-1458560871784-56d23406c091?q=80&w=640&h=640&fit=crop&auto=format',
    title: 'First Verse',
    subtitle: '£11 · VG+',
  },
];

// Fan: the front sleeve stands upright in the middle, the rest alternate right and left behind it.
const SLOTS = Array.from({ length: 8 }, (_, rel) => ({
  lean: rel === 0 ? 8 : 13,
  fan: rel === 0 ? 0 : (rel % 2 === 1 ? 1 : -1) * Math.ceil(rel / 2) * 10,
}));

const HIDDEN_SLOT = { lean: 20, fan: 0 } as const;

const HELP =
  'Use the previous and next buttons, arrow keys, scroll or swipe to flick through the crate. Press Enter or Space to open the front sleeve, Escape to put it back.';

const pad = (v: number) => String(v).padStart(2, '0');

const cx = (...parts: Array<string | false | undefined>) => parts.filter(Boolean).join(' ');

export default function RecordCrateBrowser({
  items = DEFAULT_ITEMS,
  visibleCount = 6,
  className,
}: RecordCrateBrowserProps) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [inView, setInView] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [nudge, setNudge] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mover, setMover] = useState<{ i: number; k: number; dir: number } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const crateRef = useRef<HTMLDivElement>(null);
  const jumpRef = useRef<HTMLDivElement>(null);
  const jumpBtnRef = useRef<HTMLButtonElement>(null);
  const drag = useRef({ y: 0, active: false, moved: false });

  const n = items.length;
  const vis = Math.max(2, Math.min(SLOTS.length, visibleCount, Math.max(n, 2)));
  const current = items[index];

  const rels = useMemo(() => items.map((_, i) => (i - index + n) % n), [items, index, n]);

  const advance = useCallback(
    (dir: number) => {
      if (n < 2) return;
      setOpen(false);
      setMover((m) => ({ i: dir > 0 ? index : (index - 1 + n) % n, k: (m?.k ?? 0) + 1, dir }));
      setIndex((i) => (i + dir + n) % n);
      setNudge((k) => k + 1);
    },
    [n, index],
  );

  const goTo = useCallback(
    (target: number) => {
      if (target === index) return;
      setOpen(false);
      setMover(null);
      setIndex(target);
      setNudge((k) => k + 1);
    },
    [index],
  );

  useEffect(() => {
    if (!mover) return;
    const t = window.setTimeout(() => setMover(null), 1000);
    return () => window.clearTimeout(t);
  }, [mover]);

  useEffect(() => {
    if (!menuOpen) return;
    jumpRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus();
    const onDown = (e: globalThis.PointerEvent) => {
      if (!jumpRef.current?.contains(e.target as Node) && !jumpBtnRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [menuOpen]);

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
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.05 });
    io.observe(root);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    let acc = 0;
    let lock = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = performance.now();
      if (now < lock) return;
      acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(acc) > 55) {
        advance(acc > 0 ? 1 : -1);
        acc = 0;
        lock = now + 240;
      }
    };
    scene.addEventListener('wheel', onWheel, { passive: false });
    return () => scene.removeEventListener('wheel', onWheel);
  }, [advance]);

  useEffect(() => {
    if (!nudge || reduced) return;
    const crate = crateRef.current;
    if (!crate) return;
    crate.classList.remove(styles.crateNudged);
    void crate.offsetWidth;
    crate.classList.add(styles.crateNudged);
    const t = window.setTimeout(() => crate.classList.remove(styles.crateNudged), 420);
    return () => window.clearTimeout(t);
  }, [nudge, reduced]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { y: e.clientY, active: true, moved: false };
    setDragging(true);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d.active) {
      if (e.pointerType === 'mouse' && !reduced && sceneRef.current) {
        const r = sceneRef.current.getBoundingClientRect();
        const px = ((e.clientX - r.left) / r.width - 0.5) * 2;
        sceneRef.current.style.setProperty('--px', px.toFixed(3));
      }
      return;
    }
    const dy = d.y - e.clientY;
    if (Math.abs(dy) > 8) d.moved = true;
    if (d.moved && !reduced) {
      const tip = Math.max(-12, Math.min(16, dy * 0.12));
      sceneRef.current?.style.setProperty('--sceneDrag', `${tip.toFixed(2)}deg`);
    }
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d.active) return;
    d.active = false;
    const dy = d.y - e.clientY;
    setDragging(false);
    sceneRef.current?.style.setProperty('--sceneDrag', '0deg');
    sceneRef.current?.style.setProperty('--px', '0');
    if (d.moved && Math.abs(dy) > 44) advance(dy > 0 ? 1 : -1);
  };

  const onFrontClick = () => {
    if (drag.current.moved) {
      drag.current.moved = false;
      return;
    }
    setOpen((o) => !o);
  };

  const onNeighbourClick = (target: number) => {
    if (drag.current.moved) {
      drag.current.moved = false;
      return;
    }
    goTo(target);
  };

  const closeMenu = (restoreFocus: boolean) => {
    setMenuOpen(false);
    if (restoreFocus) jumpBtnRef.current?.focus();
  };

  const onRootKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      if (menuOpen) closeMenu(true);
      return;
    }
    if (menuOpen || e.altKey || e.ctrlKey || e.metaKey) return;
    const fwd = e.key === 'ArrowUp' || e.key === 'ArrowRight';
    const back = e.key === 'ArrowDown' || e.key === 'ArrowLeft';
    if (!fwd && !back) return;
    e.preventDefault();
    advance(fwd ? 1 : -1);
  };


  const renderFace = (item: CrateItem, visible: boolean, flip?: string) => (
    <span className={cx(styles.flip, flip)}>
      <span className={styles.sleeveFace}>
        {item.image ? (
          <img className={styles.sleeveImg} src={item.image} alt="" loading="lazy" draggable={false} />
        ) : (
          <span className={styles.sleeveBlank} />
        )}
        <span className={styles.artShade} />
        <span className={styles.artSheen} />
      </span>
      {visible && item.subtitle ? (
        <span className={styles.sticker}>
          <span className={styles.stickerText}>{item.subtitle}</span>
        </span>
      ) : null}
      <span className={styles.sleeveRim} />
    </span>
  );

  return (
    <div
      ref={rootRef}
      className={cx(styles.root, !inView && styles.rootPaused, reduced && styles.rootReduced, className)}
      onKeyDown={onRootKey}
    >
      <span className={styles.bulb} aria-hidden="true" />

      <div
        ref={sceneRef}
        role="group"
        aria-label="Record crate"
        className={cx(styles.scene, open && styles.sceneOpen, dragging && styles.sceneDragging)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={endDrag}
      >
        <span className={styles.wallType} aria-hidden="true">
          <span key={index} className={styles.wallTypeInner}>
            {current?.title}
          </span>
        </span>

        <span className={styles.crateBack} aria-hidden="true" />

        <div className={styles.stack}>
          <span className={styles.disc} aria-hidden="true">
            <span className={styles.discLabel}>
              <span className={styles.discHole} />
            </span>
          </span>

          {items.map((item, i) => {
            const rel = rels[i];
            const isFront = rel === 0;
            const visible = rel < vis;
            const slot = visible ? SLOTS[rel] : HIDDEN_SLOT;
            const isMover = !reduced && mover?.i === i;
            const flip = undefined;
            // Next (right arrow): the front sleeve slides out to the right, then goes to the back.
            // Previous (left arrow): the last sleeve comes out on the left and returns to the front.
            const moverCls = isMover
              ? cx(
                  mover.dir > 0 ? styles.moverOut : styles.moverIn,
                  mover.dir > 0 ? (mover.k % 2 ? styles.outA : styles.outB) : mover.k % 2 ? styles.inA : styles.inB,
                )
              : undefined;
            const fromRel = mover?.dir && mover.dir > 0 ? 0 : n - 1;
            const fromSlot = fromRel < vis ? SLOTS[fromRel] : HIDDEN_SLOT;
            const style = {
              '--lean': `${slot.lean}deg`,
              '--fan': `${slot.fan}deg`,
              '--rel': rel,
              ...(isMover
                ? {
                    '--from-lean': `${fromSlot.lean}deg`,
                    '--from-fan': `${fromSlot.fan}deg`,
                    '--from-z': `${Math.min(fromRel, vis) * -20}px`,
                  }
                : null),
              zIndex: visible ? 100 - rel : 1,
              opacity: visible ? 1 : 0,
            } as CSSProperties;

            // One element type for every sleeve (a stable div), so a sleeve that moves between the
            // front and the back is animated instead of being re-created.
            return (
              <div
                key={`${item.title}-${i}`}
                className={cx(styles.sleeve, isFront && styles.isFront, !isFront && visible && styles.neighbour, moverCls)}
                style={style}
                aria-hidden={isFront ? undefined : true}
                onClick={!isFront && visible ? () => onNeighbourClick(i) : undefined}
              >
                {isFront && current ? (
                  <button
                    type="button"
                    className={styles.frontBtn}
                    aria-expanded={open}
                    aria-label={`${current.title} — record ${index + 1} of ${n}`}
                    aria-description={HELP}
                    onClick={onFrontClick}
                  >
                    {renderFace(item, visible, flip)}
                  </button>
                ) : (
                  renderFace(item, false, flip)
                )}
              </div>
            );
          })}
        </div>

        <span className={styles.floorShadow} aria-hidden="true" />

        <div ref={crateRef} className={styles.crate} aria-hidden="true">
          <span className={styles.crateFace} />
          <span className={styles.crateLip} />
          <span className={cx(styles.crateHandle, styles.crateHandleStart)} />
          <span className={cx(styles.crateHandle, styles.crateHandleEnd)} />
        </div>
      </div>

      {current && (
        <div className={styles.nav}>
          <button
            type="button"
            className={styles.navBtn}
            aria-label="Previous record"
            disabled={n < 2}
            onClick={() => advance(-1)}
          >
            <svg viewBox="0 0 24 24" className={styles.navIcon} aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>

          <div className={styles.navMeta}>
            <span className={styles.navTitle} aria-live="polite">
              {current.title}
            </span>
            <button
              ref={jumpBtnRef}
              type="button"
              className={styles.navCount}
              aria-haspopup="true"
              aria-expanded={menuOpen}
              aria-label={`Record ${index + 1} of ${n}. Choose a record`}
              disabled={n < 2}
              onClick={() => setMenuOpen((m) => !m)}
            >
              {pad(index + 1)} / {pad(n)}
            </button>
            {menuOpen && (
              <div ref={jumpRef} className={styles.jump} role="group" aria-label="Choose a record">
                {items.map((item, i) => (
                  <button
                    key={`${item.title}-${i}`}
                    type="button"
                    className={styles.jumpItem}
                    aria-current={i === index}
                    onClick={() => {
                      goTo(i);
                      closeMenu(true);
                    }}
                  >
                    <span className={styles.jumpNum}>{pad(i + 1)}</span>
                    <span className={styles.jumpTitle}>{item.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className={styles.navBtn}
            aria-label="Next record"
            disabled={n < 2}
            onClick={() => advance(1)}
          >
            <svg viewBox="0 0 24 24" className={styles.navIcon} aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      )}

      <span className={styles.grain} aria-hidden="true" />
    </div>
  );
}
```

```css
.root {
  --font-display: 'Montserrat';
  --font-ui: 'Montserrat';

  position: relative;
  isolation: isolate;
  overflow: clip;
  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  padding: clamp(20px, 5cqi, 56px) clamp(12px, 3cqi, 32px);
  border-radius: 24px;
  background: linear-gradient(180deg, #241f1a 0%, #16120d 100%);
  color: #f2e8d4;
  font-family: var(--font-ui), sans-serif;
}

.root::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background:
    radial-gradient(56% 42% at 50% 0%, rgba(224, 163, 46, 0.1) 0%, transparent 70%),
    radial-gradient(120% 90% at 50% 110%, rgba(0, 0, 0, 0.55), transparent 62%);
}

.bulb {
  position: absolute;
  inset-inline: 18%;
  inset-block-start: -14%;
  aspect-ratio: 2 / 1;
  background: radial-gradient(closest-side, rgba(228, 168, 60, 0.18), transparent 72%);
  filter: blur(8px);
  pointer-events: none;
}

.grain {
  position: absolute;
  inset: 0;
  z-index: 60;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 .7 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
  opacity: 0.06;
  mix-blend-mode: overlay;
  pointer-events: none;
}

.scene {
  --sleeve: clamp(190px, 44cqi, 400px);
  --title-size: clamp(40px, 12cqi, 128px);

  position: relative;
  inline-size: min(100%, 920px);
  margin-inline: auto;
  block-size: calc(var(--title-size) * 1.85 + var(--sleeve) * 1.3 + calc(var(--sleeve) * 0.3) * 0.8 + 28px);
  perspective: 1200px;
  perspective-origin: calc(50% + var(--px, 0) * 10%) 6%;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}

.wallType {
  position: absolute;
  inset-inline: 0;
  inset-block-start: 0;
  z-index: 1;
  display: flex;
  justify-content: center;
  block-size: calc(var(--title-size) * 1.9);
  overflow: hidden;
  pointer-events: none;
  -webkit-mask-image: linear-gradient(180deg, #000 55%, transparent 100%);
  mask-image: linear-gradient(180deg, #000 55%, transparent 100%);
}

.wallTypeInner {
  font-family: var(--font-display), sans-serif;
  font-size: var(--title-size);
  font-weight: 800;
  letter-spacing: -0.035em;
  line-height: 0.94;
  text-align: center;
  text-transform: uppercase;
  text-wrap: balance;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  color: color-mix(in srgb, #e0a32e 34%, transparent);
  transform: translateX(calc(var(--px, 0) * -18px));
  transition: transform 300ms ease-out;
  animation: typeIn 720ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

@keyframes typeIn {
  from {
    opacity: 0;
    translate: 0 18px;
  }

  to {
    opacity: 1;
    translate: 0 0;
  }
}

.stack {
  position: absolute;
  inset-inline: 0;
  inset-block-end: calc(calc(var(--sleeve) * 0.3) * 0.62 + 12px);
  z-index: 10;
  block-size: calc(var(--sleeve) * 1.3);
  transform-style: preserve-3d;
  animation: stackSway 9s ease-in-out infinite alternate;
}

@keyframes stackSway {
  from {
    transform: rotate(-0.4deg);
  }

  to {
    transform: rotate(0.5deg);
  }
}

.sleeve {
  position: absolute;
  inset-block-end: 0;
  inset-inline-start: 50%;
  inline-size: var(--sleeve);
  aspect-ratio: 1;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: start;
  transform-origin: 50% 100%;
  transform: translateX(-50%) translate3d(0, 0, calc(var(--rel) * -20px)) rotateZ(var(--fan)) rotateX(var(--lean));
  transition:
    transform 620ms cubic-bezier(0.3, 1.36, 0.42, 1),
    opacity 480ms ease;
  transition-delay: calc(var(--rel) * 16ms);
  will-change: transform;
  pointer-events: none;
}

.outA {
  animation: slideOutA 900ms both;
}

.outB {
  animation: slideOutB 900ms both;
}

.inA {
  animation: slideInA 900ms both;
}

.inB {
  animation: slideInB 900ms both;
}

@keyframes slideOutA {
  0% {
    transform: translateX(-50%) translate3d(0, 0, var(--from-z, 0px)) rotateZ(var(--from-fan, 0deg)) rotateX(var(--from-lean, 8deg));
    animation-timing-function: cubic-bezier(0.3, 0.1, 0.3, 1);
  }

  42% {
    transform: translateX(-50%) translate3d(calc(var(--sleeve) * 0.66), -2%, 70px) rotateZ(9deg) rotateX(8deg);
    animation-timing-function: cubic-bezier(0.5, 0, 0.3, 1);
  }

  100% {
    transform: translateX(-50%) translate3d(0, 0, calc(var(--rel) * -20px)) rotateZ(var(--fan)) rotateX(var(--lean));
  }
}

@keyframes slideOutB {
  0% {
    transform: translateX(-50%) translate3d(0, 0, var(--from-z, 0px)) rotateZ(var(--from-fan, 0deg)) rotateX(var(--from-lean, 8deg));
    animation-timing-function: cubic-bezier(0.3, 0.1, 0.3, 1);
  }

  42% {
    transform: translateX(-50%) translate3d(calc(var(--sleeve) * 0.66), -2%, 70px) rotateZ(9deg) rotateX(8deg);
    animation-timing-function: cubic-bezier(0.5, 0, 0.3, 1);
  }

  100% {
    transform: translateX(-50%) translate3d(0, 0, calc(var(--rel) * -20px)) rotateZ(var(--fan)) rotateX(var(--lean));
  }
}

@keyframes slideInA {
  0% {
    transform: translateX(-50%) translate3d(0, 0, var(--from-z, 0px)) rotateZ(var(--from-fan, 0deg)) rotateX(var(--from-lean, 8deg));
    animation-timing-function: cubic-bezier(0.3, 0.1, 0.3, 1);
  }

  42% {
    transform: translateX(-50%) translate3d(calc(var(--sleeve) * -0.66), -2%, 70px) rotateZ(-9deg) rotateX(8deg);
    animation-timing-function: cubic-bezier(0.5, 0, 0.3, 1);
  }

  100% {
    transform: translateX(-50%) translate3d(0, 0, calc(var(--rel) * -20px)) rotateZ(var(--fan)) rotateX(var(--lean));
  }
}

@keyframes slideInB {
  0% {
    transform: translateX(-50%) translate3d(0, 0, var(--from-z, 0px)) rotateZ(var(--from-fan, 0deg)) rotateX(var(--from-lean, 8deg));
    animation-timing-function: cubic-bezier(0.3, 0.1, 0.3, 1);
  }

  42% {
    transform: translateX(-50%) translate3d(calc(var(--sleeve) * -0.66), -2%, 70px) rotateZ(-9deg) rotateX(8deg);
    animation-timing-function: cubic-bezier(0.5, 0, 0.3, 1);
  }

  100% {
    transform: translateX(-50%) translate3d(0, 0, calc(var(--rel) * -20px)) rotateZ(var(--fan)) rotateX(var(--lean));
  }
}

.moverOut {
  transition: opacity 200ms ease 480ms;
}

.moverIn {
  transition: opacity 100ms ease 0ms;
}

.isFront {
  transform: translateX(-50%) translate3d(0, 0, calc(var(--rel) * -20px)) rotateZ(var(--fan)) rotateX(calc(var(--lean) + var(--sceneDrag, 0deg)));
  pointer-events: auto;
}

.frontBtn {
  position: absolute;
  inset: 0;
  display: block;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: start;
  cursor: pointer;
  appearance: none;
}

.frontBtn:focus-visible {
  outline: 3px solid #3aa08c;
  outline-offset: 5px;
  border-radius: 10px;
}

.sleeveFace {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: 7px;
  background: linear-gradient(165deg, #ded4c0 0%, #cfc3ab 100%);
  filter: brightness(calc(1 - var(--rel) * 0.075));
  transition: filter 480ms ease;
  box-shadow:
    0 24px 38px -22px rgba(0, 0, 0, 0.7),
    0 6px 14px -8px rgba(0, 0, 0, 0.5);
}

.sleeveImg {
  display: block;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
  filter: saturate(0.9) contrast(0.95) brightness(0.94);
  user-select: none;
}

.sleeveBlank {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 50% 50%, transparent 0 33.5%, rgba(120, 100, 60, 0.14) 34% 35%, transparent 36%),
    linear-gradient(165deg, #e6dcc9 0%, #d5c9b1 100%);
}

.artShade {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(200deg, rgba(255, 255, 255, 0.14) 0%, transparent 30%, transparent 62%, rgba(40, 24, 6, 0.22) 100%);
}

.artSheen {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.8;
  background: linear-gradient(
    115deg,
    transparent 42%,
    rgba(255, 255, 255, 0.1) 47%,
    rgba(255, 255, 255, 0.16) 50%,
    rgba(255, 255, 255, 0.1) 53%,
    transparent 58%
  );
}

.sleeveRim {
  position: absolute;
  inset: 0;
  border-radius: 7px;
  pointer-events: none;
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.22),
    inset 0 0 18px rgba(66, 48, 20, 0.14);
}

.sticker {
  position: absolute;
  inset-block-start: 6%;
  inset-inline-end: 6%;
  max-inline-size: 62%;
  padding: 5px 9px 6px;
  border-radius: 3px;
  background: #e0a32e;
  color: #231703;
  box-shadow: 0 2px 6px -2px rgba(20, 12, 2, 0.5);
  pointer-events: none;
}

.isFront .sticker {
  animation: stickerIn 420ms cubic-bezier(0.2, 0.8, 0.2, 1) 160ms both;
}

@keyframes stickerIn {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.stickerText {
  display: block;
  font-family: var(--font-ui), sans-serif;
  font-size: clamp(12px, 1.9cqi, 14px);
  font-weight: 600;
  letter-spacing: 0.01em;
  line-height: 1.25;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

.stickerText::selection {
  background: #231703;
  color: #e0a32e;
}

.disc {
  position: absolute;
  inset-block-end: -2%;
  inset-inline-start: 50%;
  z-index: 95;
  inline-size: calc(var(--sleeve) * 0.56);
  aspect-ratio: 1;
  border-radius: 50%;
  background:
    radial-gradient(circle at 38% 34%, rgba(255, 255, 255, 0.16) 0 18%, transparent 42%),
    repeating-radial-gradient(circle at 50% 50%, #201d19 0 2.5px, #2a251f 2.5px 5px),
    #1a1713;
  box-shadow:
    0 6px 18px -6px rgba(0, 0, 0, 0.7),
    inset 0 0 0 1px rgba(255, 255, 255, 0.06);
  transform: translateX(-50%) translateX(calc(var(--sleeve) * -0.06)) translateY(10px) scale(0.94);
  opacity: 0;
  transition:
    transform 600ms cubic-bezier(0.3, 1.3, 0.42, 1) 110ms,
    opacity 380ms ease 60ms;
  pointer-events: none;
}

.sceneOpen .disc {
  z-index: 96;
  transform: translateX(-50%) translateX(calc(var(--sleeve) * -0.34)) translateY(2px) scale(1);
  opacity: 1;
}

.discLabel {
  position: absolute;
  inset: 36%;
  border-radius: 50%;
  background: radial-gradient(
    circle at 42% 36%,
    color-mix(in srgb, #3aa08c 70%, #fff) 0%,
    #3aa08c 55%,
    color-mix(in srgb, #3aa08c 72%, #0c2a22) 100%
  );
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2);
}

.discHole {
  position: absolute;
  inset: 46%;
  border-radius: 50%;
  background: #241f1a;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.5);
}

.floorShadow {
  position: absolute;
  inset-inline: 10%;
  inset-block-end: 0;
  z-index: 30;
  block-size: 54px;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.55), transparent 72%);
  filter: blur(6px);
  pointer-events: none;
}

.crate {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 12px;
  z-index: 40;
  inline-size: min(calc(var(--sleeve) * 1.8), 100%);
  block-size: calc(var(--sleeve) * 0.3);
  margin-inline: auto;
}

.crateBack {
  position: absolute;
  inset-inline: 0;
  inset-block-end: calc(12px + calc(var(--sleeve) * 0.3) * 0.55);
  z-index: 5;
  inline-size: min(calc(var(--sleeve) * 1.8), 100%);
  block-size: calc(var(--sleeve) * 0.5);
  margin-inline: auto;
  border-radius: 12px 12px 4px 4px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.07) 0, transparent 3px),
    linear-gradient(180deg, #2c2822 0%, #15120e 100%);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.05);
  transform: translateX(calc(var(--px, 0) * 6px));
  transition: transform 300ms ease-out;
  pointer-events: none;
}

.crateNudged {
  animation: crateNudge 320ms ease-out;
}

@keyframes crateNudge {
  35% {
    transform: translateY(4px);
  }

  0%,
  100% {
    transform: none;
  }
}

.crateFace {
  position: absolute;
  inset: 0;
  border-radius: 6px 6px 14px 14px;
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.35) 0, transparent 6%, transparent 94%, rgba(0, 0, 0, 0.35) 100%),
    linear-gradient(90deg, transparent calc(100% - 1px), rgba(255, 255, 255, 0.05) 0),
    linear-gradient(180deg, #4a453e 0%, #38342e 22%, #2a2722 100%);
  /* 8 equal slats at any width: 7 hairlines, evenly spaced across the whole front */
  background-size:
    100% 100%,
    12.5% 100%,
    100% 100%;
  background-repeat: no-repeat, repeat-x, no-repeat;
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.06),
    inset 0 -10px 18px -8px rgba(0, 0, 0, 0.5),
    0 24px 36px -14px rgba(0, 0, 0, 0.75);
}

.crateLip {
  position: absolute;
  inset-inline: 0;
  inset-block-start: 0;
  block-size: 10px;
  border-radius: 6px 6px 0 0;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.05));
  box-shadow: 0 1px 0 rgba(0, 0, 0, 0.45);
  pointer-events: none;
}

.crateHandle {
  position: absolute;
  inset-block-start: 32%;
  inline-size: 18%;
  block-size: 24%;
  border-radius: 999px;
  background: #0f0d0a;
  box-shadow:
    inset 0 3px 6px rgba(0, 0, 0, 0.8),
    0 1px 0 rgba(255, 255, 255, 0.09);
  pointer-events: none;
}

.crateHandleStart {
  inset-inline-start: 6%;
}

.crateHandleEnd {
  inset-inline-end: 6%;
}

.neighbour {
  cursor: pointer;
  pointer-events: auto;
}

.neighbour:hover .sleeveFace {
  filter: brightness(calc(1.08 - var(--rel) * 0.04));
}

.nav {
  position: relative;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(10px, 3cqi, 28px);
  inline-size: min(100%, 560px);
  margin: clamp(10px, 2cqi, 20px) auto 0;
}

.navBtn {
  display: grid;
  place-items: center;
  flex: none;
  inline-size: 44px;
  block-size: 44px;
  padding: 0;
  border: 1px solid rgba(242, 232, 212, 0.2);
  border-radius: 50%;
  background: transparent;
  color: #f2e8d4;
  cursor: pointer;
  transition:
    background-color 160ms ease,
    border-color 160ms ease,
    transform 160ms ease;
}

.navBtn:hover:not(:disabled) {
  background: rgba(242, 232, 212, 0.08);
  border-color: rgba(242, 232, 212, 0.4);
}

.navBtn:active:not(:disabled) {
  transform: scale(0.94);
}

.navBtn:disabled,
.navCount:disabled {
  opacity: 0.4;
  cursor: default;
}

.navBtn:focus-visible,
.navCount:focus-visible,
.jumpItem:focus-visible {
  outline: 2px solid #3aa08c;
  outline-offset: 3px;
}

.navIcon {
  inline-size: 20px;
  block-size: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.navMeta {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 2px;
  min-inline-size: 0;
  flex: 1;
  text-align: center;
}

.navTitle {
  max-inline-size: 100%;
  font-family: var(--font-display), sans-serif;
  font-size: clamp(16px, 3cqi, 21px);
  font-weight: 700;
  letter-spacing: -0.015em;
  line-height: 1.2;
  color: #f2e8d4;
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.navCount {
  min-block-size: 44px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: color-mix(in srgb, #f2e8d4 72%, transparent);
  font: inherit;
  font-size: 13px;
  letter-spacing: 0.2em;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: color 160ms ease;
}

.navCount:hover:not(:disabled),
.navCount[aria-expanded='true'] {
  color: #f2e8d4;
}

.jump {
  position: absolute;
  inset-block-end: 100%;
  inset-inline: 50%;
  inline-size: min(300px, 80cqi);
  max-block-size: 240px;
  margin-block-end: 4px;
  margin-inline-start: calc(min(300px, 80cqi) / -2);
  overflow-y: auto;
  padding: 6px;
  border: 1px solid rgba(242, 232, 212, 0.14);
  border-radius: 12px;
  background: #1f1b17;
  box-shadow: 0 18px 36px -12px rgba(0, 0, 0, 0.8);
  text-align: start;
}

.jumpItem {
  display: flex;
  align-items: baseline;
  gap: 12px;
  inline-size: 100%;
  min-block-size: 40px;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: color-mix(in srgb, #f2e8d4 78%, transparent);
  font: inherit;
  font-size: 14px;
  text-align: start;
  cursor: pointer;
}

.jumpItem:hover {
  background: rgba(242, 232, 212, 0.07);
  color: #f2e8d4;
}

.jumpItem[aria-current='true'] {
  background: rgba(242, 232, 212, 0.1);
  color: #f2e8d4;
}

.jumpNum {
  flex: none;
  font-size: 12px;
  letter-spacing: 0.12em;
  font-variant-numeric: tabular-nums;
  color: #e0a32e;
}

.jumpTitle {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.sceneOpen .isFront {
  transform: translateX(-50%) translateY(calc(var(--sleeve) * -0.42)) scale(1.18) rotateX(5deg);
  transition-duration: 560ms;
}

.sceneDragging .sleeve {
  transition-duration: 90ms;
  transition-delay: 0ms;
}

.rootPaused .stack,
.rootPaused .wallTypeInner,
.rootPaused .sticker {
  animation-play-state: paused;
}

@media (prefers-reduced-motion: reduce) {
  .stack,
  .wallTypeInner,
  .sticker,
  .crateNudged {
    animation: none;
  }

  .outA,
  .outB,
  .inA,
  .inB {
    animation: none;
  }

  .sleeve,
  .disc,
  .navBtn {
    transition-duration: 1ms;
    transition-delay: 0ms;
  }
}
```
