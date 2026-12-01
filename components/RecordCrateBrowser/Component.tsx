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
