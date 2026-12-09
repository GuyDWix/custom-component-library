Create a custom element called "Shortlist Swipe Deck". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: items (photo, photo description, title, brand, tag, description), heading, keep label, skip label, remove label, shortlist title, empty-shortlist text, enquire button label, enquire link, end-of-deck title, restart label. Add other settings if they help.

The site owner must be able to select and style each of these separately: background, heading, item counter, card (colour of each of the three stacked cards), card title, card number, card photo, brand, tag, description, keep stamp, skip stamp, skip button, keep button, shortlist title, shortlist count, shortlist rows, enquire button, end-of-deck title, restart button.

```tsx
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface ShortlistItem {
  image?: string;
  imageAlt?: string;
  title: string;
  note?: string;
  brand?: string;
  tag?: string;
}

export interface ShortlistSwipeDeckProps {
  items?: ShortlistItem[];
  heading?: string;
  keepLabel?: string;
  skipLabel?: string;
  trayTitle?: string;
  emptyTrayText?: string;
  enquireLabel?: string;
  enquireLink?: string;
  doneTitle?: string;
  restartLabel?: string;
  removeLabel?: string;
  className?: string;
}

export const defaultItems: ShortlistItem[] = [
  { image: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=720&h=720&fit=crop&auto=format&q=80', title: 'Fern Velvet Sofa', brand: 'Fernwood Studio', tag: 'Sofa', note: 'Deep green three-seater on solid oak legs. Made to order in six weeks.' },
  { image: 'https://images.unsplash.com/photo-1567538096630-e0c55bd6374c?w=720&h=720&fit=crop&auto=format&q=80', title: 'Pearl Boudoir Chair', brand: 'Maison Lune', tag: 'Chair', note: 'Button-tufted cream upholstery on whitewashed turned legs.' },
  { image: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=720&h=720&fit=crop&auto=format&q=80', title: 'Graphite Arc Lamp', brand: 'Northline Home', tag: 'Lighting', note: 'Matte steel floor lamp with a tilting shade for reading corners.' },
  { image: 'https://images.unsplash.com/photo-1503602642458-232111445657?w=720&h=720&fit=crop&auto=format&q=80', title: 'Pale Ash Stool', brand: 'Oak & Ash', tag: 'Stool', note: 'Counter-height stool in limed ash. Sold singly or as a pair.' },
  { image: 'https://images.unsplash.com/photo-1540574163026-643ea20ade25?w=720&h=720&fit=crop&auto=format&q=80', title: 'Saddle Leather Sofa', brand: 'Saddle & Co', tag: 'Leather', note: 'Vegetable-tanned leather that softens and darkens with every year.' },
  { image: 'https://images.unsplash.com/photo-1493663284031-b7e3aefcae8e?w=720&h=720&fit=crop&auto=format&q=80', title: 'Dove Chesterfield', brand: 'Dove House', tag: 'Sofa', note: 'Deep-buttoned grey linen with a low, generous seat.' },
];

type Body = { x: number; y: number; r: number; s: number; vx: number; vy: number; vr: number; vs: number };
type Pose = Pick<Body, 'x' | 'y' | 'r' | 's'>;

const STIFFNESS = 240;
const DAMPING = 23;
const STACK = 2;
const SLOT_R = [0, -4.5, 5];
const SLOT_X = [0, -16, 18];
const FLING_SHARE = 0.28;
const CARD_HELP = 'Drag or swipe right to keep, left to skip. Right and left arrow keys do the same.';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const clamp = (v: number, min = -1, max = 1) => Math.min(max, Math.max(min, v));
const rest = (): Body => ({ x: 0, y: 0, r: 0, s: 1, vx: 0, vy: 0, vr: 0, vs: 0 });
const pad = (n: number) => String(n).padStart(2, '0');

function enquireHref(link: string, titles: string[]) {
  if (!titles.length || !link) return link;
  const [base, hash] = link.split('#');
  const list = titles.join(', ');
  const param = base.startsWith('mailto:') ? `body=${encodeURIComponent(`Shortlist: ${list}`)}` : `shortlist=${encodeURIComponent(list)}`;
  return `${base}${base.includes('?') ? '&' : '?'}${param}${hash === undefined ? '' : `#${hash}`}`;
}

function titleSize(title: string) {
  const n = title.trim().length;
  if (n <= 14) return 48;
  if (n <= 24) return 40;
  if (n <= 40) return 32;
  if (n <= 64) return 26;
  return 20;
}

function SkipIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function KeepIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20.2s-7.6-4.6-7.6-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.6 2.6c0 5.6-7.6 10.2-7.6 10.2z" fill="currentColor" />
    </svg>
  );
}

export default function ShortlistSwipeDeck({
  items = defaultItems,
  heading = 'The autumn edit',
  keepLabel = 'Keep',
  skipLabel = 'Skip',
  trayTitle = 'Your shortlist',
  emptyTrayText = 'Pieces you keep gather here.',
  enquireLabel = 'Enquire about these',
  enquireLink = 'mailto:studio@example.com',
  doneTitle = 'That is the whole collection',
  restartLabel = 'Start again',
  removeLabel = 'Remove',
  className,
}: ShortlistSwipeDeckProps) {
  const count = items.length;
  const [cursor, setCursor] = useState(0);
  const [kept, setKept] = useState<number[]>([]);
  const [reduced, setReduced] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const uid = useId();
  const listId = `${uid}-list`;

  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const restartRef = useRef<HTMLButtonElement>(null);
  const cardEls = useRef<(HTMLElement | null)[]>([]);
  const bodies = useRef<Body[]>([]);
  const flying = useRef(new Map<number, number>());
  const gone = useRef(new Map<number, number>());
  const drag = useRef({ active: false, id: -1, x0: 0, y0: 0, dx: 0, dy: 0, lastX: 0, lastT: 0, vx: 0 });
  const cursorRef = useRef(cursor);
  const reducedRef = useRef(reduced);
  const width = useRef(340);
  const raf = useRef(0);
  const focusNext = useRef(false);

  cursorRef.current = cursor;
  reducedRef.current = reduced;

  const poseFor = useCallback((i: number): Pose => {
    const w = width.current;
    const dir = flying.current.get(i) ?? gone.current.get(i);
    if (dir !== undefined) return { x: dir * w * 1.4, y: -24, r: dir * 24, s: 0.96 };
    const slot = i - cursorRef.current;
    if (slot < 0) return { x: 0, y: 0, r: 0, s: 0.9 };
    if (slot === 0 && drag.current.active) {
      const { dx, dy } = drag.current;
      return { x: dx, y: dy * 0.35, r: clamp(dx * 0.06, -18, 18), s: 1.02 };
    }
    const k = Math.min(slot, STACK + 1);
    return { x: SLOT_X[k] ?? 0, y: k * 8, r: SLOT_R[k] ?? 0, s: 1 - k * 0.03 };
  }, []);

  const paint = useCallback(() => {
    const c = cursorRef.current;
    const d = drag.current;
    const lean = d.active ? clamp(d.dx / (width.current * FLING_SHARE)) : 0;
    rootRef.current?.style.setProperty('--keep-lean', Math.max(0, lean).toFixed(3));
    rootRef.current?.style.setProperty('--skip-lean', Math.max(0, -lean).toFixed(3));
    bodies.current.forEach((b, i) => {
      const el = cardEls.current[i];
      if (!el) return;
      const slot = i - c;
      const dir = flying.current.get(i);
      const stamp = dir ?? (slot === 0 ? lean : 0);
      el.style.transform = `translate3d(${b.x.toFixed(2)}px, ${b.y.toFixed(2)}px, 0) rotate(${b.r.toFixed(2)}deg) scale(${b.s.toFixed(4)})`;
      el.style.zIndex = String(dir !== undefined ? 60 : 40 - slot);
      el.style.pointerEvents = slot === 0 && dir === undefined ? 'auto' : 'none';
      el.style.opacity = dir !== undefined || (slot >= 0 && slot <= STACK && !gone.current.has(i)) ? '1' : '0';
      el.style.setProperty('--keep', Math.max(0, stamp).toFixed(3));
      el.style.setProperty('--skip', Math.max(0, -stamp).toFixed(3));
      el.style.setProperty('--depth', String(clamp(slot, 0, STACK)));
    });
  }, []);

  const tick = useCallback(
    (now: number, last: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
      const h = dt / steps;
      let busy = drag.current.active;
      bodies.current.forEach((b, i) => {
        const t = poseFor(i);
        if (reducedRef.current || (drag.current.active && i === cursorRef.current)) {
          Object.assign(b, t, reducedRef.current ? { vx: 0, vy: 0, vr: 0, vs: 0 } : {});
          return;
        }
        for (let n = 0; n < steps; n++) {
          b.vx += (STIFFNESS * (t.x - b.x) - DAMPING * b.vx) * h;
          b.vy += (STIFFNESS * (t.y - b.y) - DAMPING * b.vy) * h;
          b.vr += (STIFFNESS * (t.r - b.r) - DAMPING * b.vr) * h;
          b.vs += (STIFFNESS * (t.s - b.s) - DAMPING * b.vs) * h;
          b.x += b.vx * h;
          b.y += b.vy * h;
          b.r += b.vr * h;
          b.s += b.vs * h;
        }
        const dir = flying.current.get(i);
        if (dir !== undefined && Math.abs(b.x) > width.current * 1.25) {
          flying.current.delete(i);
          gone.current.set(i, dir);
        }
        const moving =
          Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.vr) * 4 > 0.4 ||
          Math.abs(t.x - b.x) + Math.abs(t.y - b.y) + Math.abs(t.r - b.r) > 0.15 ||
          Math.abs(t.s - b.s) > 0.001;
        busy = busy || moving || flying.current.has(i);
      });
      paint();
      raf.current = busy && !reducedRef.current ? requestAnimationFrame((ts) => tick(ts, now)) : 0;
    },
    [paint, poseFor],
  );

  const kick = useCallback(() => {
    if (raf.current) return;
    const start = performance.now();
    raf.current = requestAnimationFrame((t) => tick(t, start - 16));
  }, [tick]);

  const deal = useCallback(
    (n: number, fromBelow: boolean) => {
      flying.current.clear();
      gone.current.clear();
      bodies.current = Array.from({ length: n }, (_, i) => {
        const b = { ...rest(), ...poseFor(i) };
        if (fromBelow && !reducedRef.current) Object.assign(b, { y: 90 + i * 34, s: 0.9, r: i % 2 ? 4 : -4 });
        return b;
      });
    },
    [poseFor],
  );

  const decide = useCallback(
    (dir: 1 | -1) => {
      const c = cursorRef.current;
      const item = items[c];
      if (!item) return;
      const el = cardEls.current[c];
      if (reducedRef.current) {
        el?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
      } else {
        flying.current.set(c, dir);
        const b = bodies.current[c];
        if (b && !drag.current.active && Math.abs(b.vx) < 200) b.vx = dir * 900;
      }
      if (dir > 0) setKept((k) => (k.includes(c) ? k : [...k, c]));
      setAnnouncement(`${dir > 0 ? keepLabel : skipLabel}: ${item.title}`);
      cursorRef.current = c + 1;
      setCursor(c + 1);
      kick();
    },
    [items, keepLabel, skipLabel, kick],
  );

  const restart = () => {
    cursorRef.current = 0;
    setCursor(0);
    setKept([]);
    deal(count, true);
    focusNext.current = true;
    kick();
  };

  useEffect(() => {
    cursorRef.current = 0;
    setCursor(0);
    setKept([]);
    deal(items.length, false);
  }, [items, deal]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    const root = rootRef.current;
    if (!stage || !root) return;
    const ro = new ResizeObserver(() => {
      width.current = stage.clientWidth || 340;
      kick();
    });
    ro.observe(stage);
    return () => {
      ro.disconnect();
    };
  }, [kick]);

  useIsoLayoutEffect(() => {
    if (bodies.current.length !== count) deal(count, false);
    paint();
    kick();
    if (focusNext.current) {
      focusNext.current = false;
      (cursor < count ? cardEls.current[cursor] : restartRef.current)?.focus({ preventScroll: true });
    }
  }, [cursor, count, reduced, paint, kick, deal]);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    },
    [],
  );

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const front = cardEls.current[cursorRef.current];
    if (reducedRef.current || !front || !front.contains(e.target as Node) || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { active: true, id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, lastX: e.clientX, lastT: e.timeStamp, vx: 0 };
    setDragging(true);
    kick();
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d.active || e.pointerId !== d.id) return;
    d.dx = e.clientX - d.x0;
    d.dy = e.clientY - d.y0;
    const dt = Math.max(e.timeStamp - d.lastT, 1);
    d.vx = d.vx * 0.6 + ((e.clientX - d.lastX) / dt) * 0.4;
    d.lastX = e.clientX;
    d.lastT = e.timeStamp;
    kick();
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d.active || e.pointerId !== d.id) return;
    d.active = false;
    setDragging(false);
    const b = bodies.current[cursorRef.current];
    if (b) b.vx = d.vx * 1000;
    const flung = Math.abs(d.dx) > width.current * FLING_SHARE || Math.abs(d.vx) > 0.6;
    if (flung) decide(Math.sign(d.dx || d.vx) > 0 ? 1 : -1);
    else kick();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    focusNext.current = true;
    decide(e.key === 'ArrowRight' ? 1 : -1);
  };

  const done = cursor >= count;
  const keptItems = kept.map((i) => items[i]).filter(Boolean);
  const cls = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

  return (
    <section ref={rootRef} className={cls(styles.root, className)} aria-label={heading || trayTitle}>

      <div className={styles.layout}>
        <div className={styles.deckCol}>
          <div className={styles.top}>
            {heading && <span className={styles.eyebrow}>{heading}</span>}
            <span className={styles.counter} aria-hidden="true">
              {pad(Math.min(cursor + 1, count))} / {pad(count)}
            </span>
          </div>

          <div
            ref={stageRef}
            className={cls(styles.stage, dragging && styles.stageDragging)}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onKeyDown}
          >
            <div className={cls(styles.done, done && styles.doneShown)} aria-hidden={!done}>
              <span className={styles.doneMark} aria-hidden="true">
                <KeepIcon />
              </span>
              <p className={styles.doneTitle}>{doneTitle}</p>
              <button ref={restartRef} type="button" className={styles.restart} onClick={restart} tabIndex={done ? 0 : -1}>
                {restartLabel}
              </button>
            </div>

            {items.map((item, i) => {
              const slot = i - cursor;
              const front = slot === 0;
              return (
                <article
                  key={i}
                  ref={(el) => {
                    cardEls.current[i] = el;
                  }}
                  className={cls(styles.card, [styles.cardA, styles.cardB, styles.cardC][i % 3])}
                  tabIndex={front ? 0 : -1}
                  aria-hidden={!front}
                  aria-label={item.title}
                  aria-description={front ? CARD_HELP : undefined}
                >
                  <div className={styles.titleRow}>
                    <h3 className={styles.title} style={{ ['--n' as string]: Math.max(item.title.length, 8) }}>
                      {item.title}
                    </h3>
                    <span className={styles.index} aria-hidden="true">
                      ({i + 1})
                    </span>
                  </div>
                  <div className={styles.photoWrap}>
                    {item.image ? (
                      <>
                        <span className={styles.backTop} style={{ backgroundImage: `url("${item.image}")` }} aria-hidden="true" />
                        <span className={styles.backBottom} style={{ backgroundImage: `url("${item.image}")` }} aria-hidden="true" />
                        <img
                          className={styles.photo}
                          src={item.image}
                          alt={item.imageAlt ?? item.title}
                          draggable={false}
                          onLoad={(e) => {
                            const im = e.currentTarget;
                            const ratio = im.naturalWidth / im.naturalHeight;
                            im.dataset.fit = ratio > 1.35 ? 'wide' : ratio < 0.85 ? 'tall' : 'square';
                          }}
                          loading={i <= STACK ? 'eager' : 'lazy'}
                        />
                      </>
                    ) : (
                      <span className={styles.monogram} aria-hidden="true">
                        {item.title.trim().charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className={styles.photoGloss} aria-hidden="true" />
                    <span className={styles.stampKeep} aria-hidden="true">
                      {keepLabel}
                    </span>
                    <span className={styles.stampSkip} aria-hidden="true">
                      {skipLabel}
                    </span>
                  </div>
                  {(item.brand || item.tag) && (
                    <div className={styles.meta}>
                      <span>{item.brand}</span>
                      <span>{item.tag}</span>
                    </div>
                  )}
                  {item.note && <p className={styles.note}>{item.note}</p>}
                  <span className={styles.cardGrain} aria-hidden="true" />
                  <span className={styles.cardShade} aria-hidden="true" />
                  <span className={styles.cardEdge} aria-hidden="true" />
                </article>
              );
            })}
          </div>

          <div className={styles.actions}>
            <button type="button" className={styles.skip} onClick={() => decide(-1)} disabled={done}>
              <SkipIcon />
              <span className={styles.actionLabel}>{skipLabel}</span>
            </button>
            <button type="button" className={styles.keep} onClick={() => decide(1)} disabled={done}>
              <KeepIcon />
              <span className={styles.actionLabel}>{keepLabel}</span>
            </button>
          </div>
        </div>

        <aside className={styles.tray} aria-label={trayTitle}>
          <button
            type="button"
            className={styles.trayHead}
            onClick={() => setTrayOpen((o) => !o)}
            aria-expanded={trayOpen}
            aria-controls={listId}
          >
            <span className={styles.thumbs} aria-hidden="true">
              {keptItems.slice(-3).map((it, n) => (
                <span key={`${kept[kept.length - Math.min(3, kept.length) + n]}`} className={styles.thumb}>
                  {it.image ? <img className={styles.thumbImg} src={it.image} alt="" /> : it.title.charAt(0)}
                </span>
              ))}
            </span>
            <span className={styles.trayTitle}>{trayTitle}</span>
            <span key={keptItems.length} className={styles.badge}>
              {keptItems.length}
            </span>
            <svg className={cls(styles.chevron, trayOpen && styles.chevronOpen)} viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <div id={listId} className={cls(styles.trayBody, !trayOpen && styles.trayBodyClosed)}>
            <div className={styles.railBox}>
              {keptItems.length === 0 ? (
                <>
                  <p className={styles.trayEmpty}>{emptyTrayText}</p>
                  <ul className={styles.slots} aria-hidden="true">
                    {[0, 1, 2].map((n) => (
                      <li key={n} className={styles.slot} />
                    ))}
                  </ul>
                </>
              ) : (
                <ul className={styles.list}>
                  {kept.map((i) => {
                    const it = items[i];
                    if (!it) return null;
                    return (
                      <li key={i} className={styles.row}>
                        <span className={styles.rowThumb} aria-hidden="true">
                          {it.image ? <img className={styles.thumbImg} src={it.image} alt="" /> : it.title.charAt(0)}
                        </span>
                        <span className={styles.rowTitle}>{it.title}</span>
                        <button
                          type="button"
                          className={styles.remove}
                          onClick={() => setKept((k) => k.filter((x) => x !== i))}
                          aria-label={`${removeLabel} ${it.title}`}
                        >
                          <SkipIcon />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {keptItems.length ? (
            <a className={styles.enquire} href={enquireHref(enquireLink, keptItems.map((it) => it.title))}>
              <span className={styles.enquireLabel}>{enquireLabel}</span>
              <Arrow />
            </a>
          ) : (
            <button type="button" className={styles.enquire} disabled>
              <span className={styles.enquireLabel}>{enquireLabel}</span>
              <Arrow />
            </button>
          )}
        </aside>
      </div>

      <p className={styles.srOnly} aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}

function Arrow() {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
```

```css
.root {
  --accent: #5a1d22;
  --sd-font-title: 'Inter';
  --sd-font-ui: 'Inter';

  position: relative;
  isolation: isolate;
  overflow: clip;
  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  padding-block: 32px 28px;
  padding-inline: clamp(16px, 8%, 32px);
  border-radius: 0;
  background: #29100c;
  color: #e5e3da;
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
}



.layout {
  display: grid;
  grid-template-columns: minmax(0, 340px);
  justify-content: center;
  gap: 16px;
  padding-inline: clamp(20px, 6cqi, 22px);
}

.deckCol {
  display: contents;
}

.top {
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  inline-size: 100%;
  margin-block-end: 20px;
  color: #6e4f48;
}

.eyebrow {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.counter {
  flex: none;
  color: #29100c;
  font-variant-numeric: tabular-nums;
}

.stage {
  position: relative;
  inline-size: 100%;
  aspect-ratio: 340 / 480;
  touch-action: pan-y;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  cursor: grab;
}

.stageDragging {
  cursor: grabbing;
}

@container (max-width: 369px) {
  .stage {
    aspect-ratio: 340 / 492;
  }
}
@container (max-width: 339px) {
  .stage {
    aspect-ratio: 340 / 510;
  }
}
@container (max-width: 309px) {
  .stage {
    aspect-ratio: 340 / 530;
  }
}
@container (max-width: 284px) {
  .stage {
    aspect-ratio: 340 / 551;
  }
}
@container (max-width: 250px) {
  .stage {
    aspect-ratio: 340 / 600;
  }
  .actionLabel {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}
@container (max-width: 215px) {
  .stage {
    aspect-ratio: 340 / 680;
  }
}

.card {
  position: absolute;
  inset-block-start: 0;
  inset-inline: 0;
  box-sizing: border-box;
  block-size: calc(100% - 34px);
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 15px 17px 20px;
  border-radius: 0;
  transform-origin: 50% 85%;
  will-change: transform;
  outline: none;
  box-shadow:
    0 24px 40px -24px rgba(43, 27, 23, 0.45),
    0 4px 10px -4px rgba(43, 27, 23, 0.2);
  transition:
    background-color 300ms ease,
    opacity 260ms cubic-bezier(0.2, 0.8, 0.2, 1),
    box-shadow 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.cardA {
  background: #e5e3da;
  color: #29100c;
}
.cardB {
  background: #a9c0cb;
  color: #29100c;
}
.cardC {
  background: #988729;
  color: #29100c;
}

.card:focus-visible {
  box-shadow:
    0 0 0 3px #f7f2ed,
    0 0 0 5px var(--accent),
    0 30px 50px -28px rgba(122, 52, 34, 0.42);
}

.cardGrain,
.cardShade,
.cardEdge {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
}

.cardGrain {
  z-index: 3;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5  0 0 0 0 0.4  0 0 0 0 0.35  0 0 0 .7 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
  opacity: 0.2;
  mix-blend-mode: multiply;
}

.cardShade {
  z-index: 4;
  background: #2b1b17;
  opacity: calc(var(--depth, 0) * 0.03);
}

.cardEdge {
  z-index: 5;
  box-shadow: inset 0 0 0 1px rgba(43, 27, 23, 0.1);
}

.photoWrap {
  position: relative;
  z-index: 2;
  flex: 1 1 auto;
  min-block-size: 0;
  overflow: hidden;
  border-radius: 0;
  background: #d9dadd;
}

.backTop,
.backBottom {
  position: absolute;
  inset-inline: 0;
  block-size: 51%;
  background-repeat: no-repeat;
  background-size: 100% 1200%;
  pointer-events: none;
}

.backTop {
  inset-block-start: 0;
  background-position: 50% 0;
}

.backBottom {
  inset-block-end: 0;
  background-position: 50% 100%;
}

.photo {
  position: relative;
  display: block;
  box-sizing: border-box;
  inline-size: 100%;
  block-size: 100%;
  object-fit: contain;
  pointer-events: none;
}

.photo[data-fit='tall'] {
  object-fit: cover;
  object-position: 50% 40%;
}
.photo[data-fit='square'] {
  object-fit: cover;
  object-position: 50% 50%;
}

.monogram {
  display: grid;
  place-items: center;
  block-size: 100%;
  font-family: var(--sd-font-title), 'Helvetica Neue', Arial, sans-serif;
  font-size: 120px;
  font-weight: 600;
  line-height: 1;
  color: rgba(26, 22, 20, 0.22);
}

.photoGloss {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: none;
  box-shadow: inset 0 0 0 1px rgba(43, 27, 23, 0.08);
  border-radius: inherit;
}

.stampKeep,
.stampSkip {
  position: absolute;
  inset-block-start: 6px;
  max-inline-size: 45%;
  padding: 5px 12px 6px;
  border: 0;
  border-radius: 0;
  background: #5a1d22;
  color: #e5e3da;
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.1;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
  pointer-events: none;
}
.stampSkip {
  inset-inline-start: 6px;
  opacity: var(--skip, 0);
  transform: scale(calc(0.85 + var(--skip, 0) * 0.15));
}
.stampKeep {
  inset-inline-end: 6px;
  opacity: var(--keep, 0);
  transform: scale(calc(0.85 + var(--keep, 0) * 0.15));
}

.title {
  position: relative;
  z-index: 4;
  flex: 0 1 auto;
  min-inline-size: 0;
  margin: 0;
  font-family: var(--sd-font-title), 'Helvetica Neue', Arial, sans-serif;
  font-size: clamp(12px, calc((100cqi - 24px) / (var(--n, 12) * 0.53)), 64px);
  font-weight: 400;
  line-height: 1;
  letter-spacing: -0.05em;
  color: inherit;
  overflow-wrap: anywhere;
  pointer-events: none;
}

.titleRow {
  position: relative;
  z-index: 4;
  flex: none;
  display: flex;
  align-items: flex-start;
  gap: 4px;
  margin: 0 0 10px;
  container-type: inline-size;
  pointer-events: none;
}
.index {
  flex: none;
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  color: inherit;
}
.meta {
  flex: none;
  position: relative;
  z-index: 2;
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin: 12px 0 0;
  padding-block-end: 7px;
  border-block-end: 0.5px solid color-mix(in srgb, currentColor 75%, transparent);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  color: inherit;
}
.note {
  flex: none;
  position: relative;
  z-index: 2;
  margin: 12px 0 0;
  text-align: justify;
  text-wrap: pretty;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  letter-spacing: -0.005em;
  color: inherit;
  overflow-wrap: anywhere;
}

.done {
  position: absolute;
  inset-block-start: 0;
  inset-inline: 0;
  block-size: calc(100% - 34px);
  box-sizing: border-box;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 16px;
  padding: clamp(14px, 6cqi, 28px);
  border-radius: 0;
  border: 1.5px dashed color-mix(in srgb, color-mix(in srgb, #efc5b6 72%, #a8523c) 70%, transparent);
  background: color-mix(in srgb, #fffdfb 60%, transparent);
  text-align: center;
  opacity: 0;
  transform: scale(0.94);
  visibility: hidden;
  transition:
    opacity 360ms cubic-bezier(0.2, 0.8, 0.2, 1),
    transform 520ms cubic-bezier(0.34, 1.56, 0.64, 1),
    visibility 0s linear 360ms;
}

.doneShown {
  opacity: 1;
  transform: scale(1);
  visibility: visible;
  transition-delay: 160ms, 160ms, 0s;
}

.doneMark {
  display: grid;
  place-items: center;
  inline-size: 56px;
  aspect-ratio: 1;
  border-radius: 0;
  color: #e5e3da;
  background: #29100c;
}

.doneTitle {
  margin: 0;
  font-family: var(--sd-font-title), 'Helvetica Neue', Arial, sans-serif;
  font-size: clamp(20px, 9cqi, 32px);
  font-weight: 400;
  line-height: 1.05;
  letter-spacing: -0.05em;
  overflow-wrap: break-word;
  text-wrap: balance;
}

.restart {
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
  box-sizing: border-box;
  min-block-size: 40px;
  padding-inline: 16px;
  border: 0;
  border-radius: 0;
  background: #a9c0cb;
  color: #29100c;
  cursor: pointer;
  overflow-wrap: anywhere;
  transition: background-color 180ms ease, border-color 180ms ease;
}

.restart:hover {
  background: #93aab5;
}

.restart:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.actions {
  display: flex;
  justify-content: center;
  gap: 8px;
  inline-size: 100%;
}

.skip,
.keep {
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
  box-sizing: border-box;
  flex: 0 1 auto;
  min-inline-size: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-block-size: 32px;
  padding: 4px 14px;
  white-space: nowrap;
  border-radius: 0;
  cursor: pointer;
  transition:
    transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1),
    background-color 180ms ease,
    border-color 180ms ease,
    opacity 200ms ease;
}

.skip {
  border: 0;
  background: #5a1d22;
  color: #e5e3da;
  transform: scale(calc(1 + var(--skip-lean, 0) * 0.07));
}

.keep {
  border: 0;
  background: #e5e3da;
  color: #29100c;
  transform: scale(calc(1 + var(--keep-lean, 0) * 0.07));
}

.skip:hover {
  background: #93aab5;
}

.keep:hover {
  background: #aa9a46;
}

.skip:active,
.keep:active {
  transform: scale(0.96);
}

.skip:focus-visible,
.keep:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.skip:disabled,
.keep:disabled {
  opacity: 0.45;
  cursor: default;
}

.actionLabel {
  min-inline-size: 0;
  white-space: nowrap;
}

.icon {
  flex: none;
  inline-size: 16px;
  block-size: 16px;
}

.tray {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  display: contents;
}

.actions { order: 1; }
.enquire { order: 2; }
.trayHead { order: 3; }
.trayBody { order: 4; }

.trayHead {
  display: flex;
  align-items: center;
  gap: 10px;
  min-block-size: 44px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #2b1b17;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.trayHead:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.thumbs {
  flex: none;
  display: flex;
  padding-inline-start: 8px;
}

.thumb,
.thumbEmpty {
  display: grid;
  place-items: center;
  overflow: hidden;
  inline-size: 44px;
  aspect-ratio: 1;
  margin-inline-start: -8px;
  border-radius: 0;
  background: #d9dadd;
  box-shadow: 0 0 0 2px #fbfaf5;
  font: 500 14px/1 sans-serif;
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  animation: pop 520ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
}

.thumbEmpty {
  background: transparent;
  box-shadow: inset 0 0 0 1px rgba(13, 11, 10, 0.3);
  animation: none;
}

.thumbImg {
  display: block;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
}

@keyframes pop {
  from {
    transform: scale(0.3) translateY(-14px);
    opacity: 0;
  }
  to {
    transform: scale(1) translateY(0);
    opacity: 1;
  }
}

.trayTitle {
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
  flex: 1 1 auto;
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.badge {
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
  flex: none;
  display: grid;
  place-items: center;
  min-inline-size: 26px;
  block-size: 26px;
  padding-inline: 7px;
  box-sizing: border-box;
  border-radius: 0;
  background: #29100c;
  color: #e5e3da;
  font-variant-numeric: tabular-nums;
  animation: pop 420ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
}

.chevron {
  flex: none;
  inline-size: 20px;
  block-size: 20px;
  color: #6e4f48;
  transition: transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1);
}

.chevronOpen {
  transform: rotate(180deg);
}

.trayBody {
  position: relative;
  display: grid;
  min-block-size: 0;
}

.trayBodyClosed {
  display: none;
}

.trayEmpty {
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
  margin: 0;
  padding: 2px 0 4px;
  text-align: start;
  color: #6e4f48;
  overflow-wrap: anywhere;
}

.list {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  max-block-size: 220px;
  overflow-y: auto;
}

.slots {
  display: none;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.slot {
  block-size: 56px;
  border-radius: 0;
  box-shadow: inset 0 0 0 1px rgba(13, 11, 10, 0.18);
  opacity: 0.7;
}

.railBox {
  display: grid;
  align-content: start;
  gap: 10px;
  min-block-size: 0;
}

.row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0;
  border-radius: 0;
  background: none;
  animation: rowIn 460ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
}

@keyframes rowIn {
  from {
    transform: translateY(-8px) scale(0.96);
    opacity: 0;
  }
  to {
    transform: none;
    opacity: 1;
  }
}

.rowThumb {
  flex: none;
  display: grid;
  place-items: center;
  overflow: hidden;
  inline-size: 44px;
  aspect-ratio: 1;
  border-radius: 0;
  background: #d9dadd;
  font: 500 16px/1 sans-serif;
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
}

.rowTitle {
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
  flex: 1 1 auto;
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.remove {
  flex: none;
  display: grid;
  place-items: center;
  inline-size: 20px;
  block-size: 32px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #6e4f48;
  cursor: pointer;
  transition: background-color 180ms ease, color 180ms ease;
}

.remove:hover {
  background: color-mix(in srgb, #2b1b17 8%, transparent);
  color: #2b1b17;
}

.remove:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.enquire {
  font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  justify-self: center;
  min-block-size: 32px;
  padding: 4px 14px;
  border: 0;
  border-radius: 0;
  background: #a9c0cb;
  color: #29100c;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 180ms ease, box-shadow 180ms ease, transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.enquire:disabled {
  background: none;
  color: #6e4f48;
  box-shadow: inset 0 0 0 1px rgba(13, 11, 10, 0.25);
  cursor: not-allowed;
}

.enquire:not(:disabled):active {
  transform: scale(0.98);
}

.enquire:not(:disabled):hover {
  background: #732830;
}

.enquire:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.enquireLabel {
  min-inline-size: 0;
  overflow-wrap: anywhere;
  text-align: center;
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
  border: 0;
}

@container (min-width: 720px) {
  .root {
    padding-block: 52px 44px;
    padding-inline: 40px;
  }

  .layout {
    grid-template-columns: minmax(280px, 360px) minmax(240px, 380px);
    grid-template-rows: auto auto auto;
    justify-content: space-between;
    padding-inline: clamp(40px, 8cqi, 160px);
    padding-inline-start: calc(clamp(40px, 8cqi, 160px) + 40px);
    column-gap: clamp(56px, 8cqi, 144px);
  }

  .top {
    font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: -0.01em;
    grid-column: 1;
    grid-row: 1;
  }

  .stage {
    grid-column: 1;
    grid-row: 2;
  }

  .actions {
    grid-column: 1;
    grid-row: 3;
    justify-content: center;
  }

  .enquire {
    justify-self: start;
  }

  .actions,
  .enquire,
  .trayHead,
  .trayBody {
    order: 0;
  }

  .tray {
    display: grid;
    grid-column: 2;
    grid-row: 1 / 4;
    grid-template-rows: subgrid;
    gap: 16px;
    padding: 0;
    border-radius: 0;
    background: none;
    box-shadow: none;
  }

  .trayHead {
    align-self: baseline;
    min-block-size: 0;
    padding: 0;
    cursor: default;
    pointer-events: none;
  }

  .thumbs,
  .chevron {
    display: none;
  }

  .trayTitle {
    font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: -0.01em;
    color: #6e4f48;
  }

  .badge {
    font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: -0.01em;
    min-inline-size: 0;
    block-size: auto;
    padding: 0;
    background: none;
    color: #29100c;
  }

  .trayBody,
  .trayBodyClosed {
    display: block;
    position: relative;
    min-block-size: 0;
  }

  .railBox {
    position: absolute;
    inset-block: -18px 34px;
    inset-inline: 0;
    padding: 0;
    border-block-start: 1px solid color-mix(in srgb, #2b1b17 14%, transparent);
    gap: 14px;
    grid-template-rows: auto minmax(0, 1fr);
    overflow: hidden;
  }

  .list {
    max-block-size: none;
    min-block-size: 0;
    gap: 0;
    overscroll-behavior: contain;
  }

  .row {
    padding: 10px 0;
    border-radius: 0;
    background: none;
  }

  .trayEmpty {
    font-family: var(--sd-font-ui), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: -0.01em;
    padding: 8px 0 0;
    max-inline-size: none;
  }

  .slots {
    display: none;
  }

}

@media (prefers-reduced-motion: reduce) {
  .thumb,
  .badge,
  .row {
    animation: none;
  }

  .skip,
  .keep,
  .done,
  .chevron,
  .enquire {
    transition-property: opacity, background-color, border-color, box-shadow;
  }
}

.onPhoto .top,
.onPhoto .counter,
.onPhoto .trayTitle,
.onPhoto .badge,
.onPhoto .trayEmpty,
.onPhoto .rowTitle,
.onPhoto .remove,
.onPhoto .chevron {
  color: #ffffff;
  text-shadow: 0 1px 12px rgba(20, 12, 4, 0.5);
}

.onPhoto .railBox {
  border-block-start-color: rgba(255, 255, 255, 0.55);
}

.onPhoto .enquire:disabled {
  background: rgba(251, 250, 245, 0.92);
  color: #6e4f48;
  box-shadow: none;
}

.onPhoto .done {
  color: #29100c;
}

.root .top,
.root .trayEmpty {
  color: #b8b6ad;
}

.root .counter,
.root .trayTitle,
.root .rowTitle,
.root .remove,
.root .chevron {
  color: #e5e3da;
}

.root .remove:hover {
  background: rgba(229, 227, 218, 0.12);
  color: #e5e3da;
}

.root .badge,
.root .doneMark {
  background: #e5e3da;
  color: #29100c;
}

.root .railBox {
  border-block-start-color: rgba(229, 227, 218, 0.3);
}

.root .thumb {
  background: #a9c0cb;
  box-shadow: 0 0 0 2px #29100c;
}

.root .done {
  color: #e5e3da;
  border-color: rgba(229, 227, 218, 0.35);
  background: rgba(229, 227, 218, 0.06);
}

.root .enquire:disabled {
  background: none;
  color: #b8b6ad;
  box-shadow: inset 0 0 0 1px rgba(229, 227, 218, 0.35);
}

.root .skip:focus-visible,
.root .keep:focus-visible,
.root .enquire:focus-visible,
.root .trayHead:focus-visible,
.root .remove:focus-visible,
.root .restart:focus-visible {
  outline-color: #e5e3da;
}

@container (min-width: 720px) {
  .root .badge {
    background: none;
    color: #e5e3da;
  }
}

.root .top,
.root .counter,
.root .trayTitle,
.root .trayEmpty,
.root .rowTitle,
.root .badge {
  color: #e5e3da;
  text-shadow: 0 1px 10px rgba(26, 10, 2, 0.55);
}

.root .badge {
  color: #29100c;
  text-shadow: none;
}

@container (min-width: 720px) {
  .root .badge {
    color: #e5e3da;
  }
}

.thumbs:empty {
  display: none;
}

@container (max-width: 300px) {
  .thumbs {
    display: none;
  }

  .trayTitle {
    white-space: nowrap;
  }

  .rowThumb {
    inline-size: 36px;
  }

  .row {
    gap: 10px;
  }

  .enquire {
    padding: 4px 10px;
    gap: 6px;
  }
}
```
