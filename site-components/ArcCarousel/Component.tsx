import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

/** One card on the wheel. */
export interface ArcCarouselItem {
  /** Photo on the card. */
  image?: string;
  /** Description of the photo for screen readers. */
  imageAlt?: string;
  /** Large title shown while this card is at the top of the arc. */
  title: string;
  /** One quiet line under the title. */
  meta?: string;
  /** Where the button goes for this card. Leave empty to hide the button. */
  href?: string;
}

export interface ArcCarouselProps {
  /** The cards. They repeat around the wheel, so three work as well as twenty. */
  items?: ArcCarouselItem[];
  /** Words on the button under the title. */
  linkLabel?: string;
  /** Shape of the cards. */
  cardShape?: 'portrait' | 'square' | 'landscape';
  /** How strongly the row of cards bends. */
  curve?: 'gentle' | 'deep';
  /** Turn the wheel by itself. Pauses while the visitor points at or focuses it. */
  autoplay?: boolean;
  /** Seconds between automatic turns. */
  autoplaySeconds?: number;
  className?: string;
}

const U = 'https://images.unsplash.com/photo-';
const Q = '?w=720&h=960&fit=crop';

const DEFAULT_ITEMS: ArcCarouselItem[] = [
  { title: 'Sossusvlei at first light', meta: 'Namibia · 9 days on foot and by 4x4', href: '#namibia', image: `${U}1488197047962-b48492212cda${Q}`, imageAlt: 'Wind-shaped sand dunes' },
  { title: 'The red ridge traverse', meta: 'Dolomites · 6 days hut to hut', href: '#dolomites', image: `${U}1508739773434-c26b3d09e071${Q}`, imageAlt: 'A mountain ridge glowing red at dusk' },
  { title: 'Slow boats on Lago di Braies', meta: 'South Tyrol · 4 days, no alarm clocks', href: '#braies', image: `${U}1501785888041-af3ef285b470${Q}`, imageAlt: 'Wooden boats on a turquoise mountain lake' },
  { title: 'Fog line, Marin Headlands', meta: 'California · 5 days by bicycle', href: '#marin', image: `${U}1501594907352-04cda38ebc29${Q}`, imageAlt: 'A red suspension bridge seen from the hills' },
  { title: 'Aurora season in Tromsø', meta: 'Norway · 7 nights above the Arctic Circle', href: '#tromso', image: `${U}1531366936337-7c912a4589a7${Q}`, imageAlt: 'Green northern lights over snow' },
  { title: 'Mesa country by dirt road', meta: 'Utah and Arizona · 8 days, two tents', href: '#mesa', image: `${U}1509316785289-025f5b846b35${Q}`, imageAlt: 'Sandstone buttes in a desert valley' },
  { title: 'Valley floor, Yosemite', meta: 'California · 5 days with a guide', href: '#yosemite', image: `${U}1506744038136-46273834b3fb${Q}`, imageAlt: 'A river valley under granite cliffs' },
  { title: 'Green hours in the Highlands', meta: 'Scotland · 6 days coast to coast', href: '#highlands', image: `${U}1470071459604-3b5ec3a7fe05${Q}`, imageAlt: 'Rolling green hills in low sun' },
];

const RATIO = { portrait: 4 / 3, square: 1, landscape: 3 / 4 } as const;
const SNAP = { k: 130, c: 21 };
const SWING = { k: 46, c: 15 };
// Resting pose of the card at the top of the arc, in degrees: [turn, lean back].
const REST = { ry: -22, rx: 9 };
const DEPTH = 820;

function clamp1(n: number) {
  return Math.max(-1, Math.min(1, n));
}

function wrapDeg(a: number) {
  return ((((a + 180) % 360) + 360) % 360) - 180;
}

export default function ArcCarousel({
  items = DEFAULT_ITEMS,
  linkLabel = 'See the route',
  cardShape = 'portrait',
  curve = 'deep',
  autoplay = false,
  autoplaySeconds = 4,
  className,
}: ArcCarouselProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const layerRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadeRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const sheenRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [width, setWidth] = useState(1200);
  const [title, setTitle] = useState<{ seq: number; cur: number; prev: number | null }>({ seq: 0, cur: 0, prev: null });
  const [entered, setEntered] = useState(false);
  const [inView, setInView] = useState(false);
  const [held, setHeld] = useState(false);
  const [reduce, setReduce] = useState(false);

  const list = items.filter((it) => it && it.title);
  const count = Math.max(1, list.length);

  // Geometry: the cards repeat until they close the circle.
  const cardW = Math.round(Math.min(280, Math.max(150, width * 0.215)));
  const cardH = Math.round(cardW * RATIO[cardShape]);
  const spacing = cardW * 1.14 + 8;
  const targetStep = curve === 'gentle' ? 11 : 16;
  const copies = Math.max(1, Math.ceil(360 / targetStep / count));
  const total = count * copies;
  const step = 360 / total;
  const radius = spacing / ((step * Math.PI) / 180);
  const degPerPx = 180 / (Math.PI * radius);
  const apex = 30;

  // The wheel angle lives outside React so dragging and springing never re-render.
  // The apex card's tilt (ry, rx), its goal and the lean it picks up from speed live here too.
  const sim = useRef({
    x: 0, v: 0, target: 0, k: SNAP.k, c: SNAP.c, raf: 0, last: 0,
    ry: REST.ry, rx: REST.rx, goalRy: REST.ry, goalRx: REST.rx, lean: 0,
  });
  const geo = useRef({ step, total, count, cardH, degPerPx, reduce });
  geo.current = { step, total, count, cardH, degPerPx, reduce };
  const drag = useRef({ down: false, locked: false, moved: false, startX: 0, startY: 0, lastX: 0, lastT: 0, vel: 0 });

  const paint = useCallback(() => {
    const s = sim.current;
    const { x } = s;
    const g = geo.current;
    const ry = g.reduce ? REST.ry : s.ry + s.lean * 16;
    const rx = g.reduce ? REST.rx : s.rx;
    const skew = g.reduce ? 0 : s.lean * -7;
    const half = g.cardH / 2;
    if (wheelRef.current) wheelRef.current.style.transform = `rotate(${x}deg)`;
    for (let k = 0; k < g.total; k++) {
      const d = Math.min(1, Math.abs(wrapDeg(k * g.step + x)) / g.step);
      // Only the card at the top of the arc turns in depth; it flattens as it leaves.
      const e = 1 - d;
      const w = e * e * (3 - 2 * e);
      const card = cardRefs.current[k];
      const shade = shadeRefs.current[k];
      const sheen = sheenRefs.current[k];
      const layer = layerRefs.current[k];
      if (card) {
        card.style.transform =
          w > 0.001
            ? `translateX(-50%) scale(${1.16 - 0.16 * d}) translateY(${half}px) perspective(${DEPTH}px) rotateX(${(rx * w).toFixed(2)}deg) rotateY(${(ry * w).toFixed(2)}deg) skewX(${(skew * w).toFixed(2)}deg) translateY(${-half}px)`
            : 'translateX(-50%) scale(1)';
      }
      if (shade) shade.style.opacity = String(0.52 * d);
      if (sheen) {
        sheen.style.opacity = String(w);
        if (w > 0.001) sheen.style.transform = `translateX(${(-ry * 1.6).toFixed(2)}%)`;
      }
      if (layer) layer.style.zIndex = d < 0.5 ? '2' : '1';
    }
  }, []);

  const indexAt = useCallback((deg: number) => {
    const g = geo.current;
    const slot = Math.round(-deg / g.step);
    return (((slot % g.total) + g.total) % g.total) % g.count;
  }, []);

  const show = useCallback((idx: number) => {
    setTitle((t) => (t.cur === idx ? t : { seq: t.seq + 1, cur: idx, prev: t.cur }));
  }, []);

  const tick = useCallback(
    (now: number) => {
      const s = sim.current;
      const d = drag.current;
      const dt = Math.min(0.032, Math.max(0.001, (now - s.last) / 1000));
      s.last = now;
      const dragging = d.down && d.locked;
      let speed = 0;
      if (dragging) {
        // A held, unmoving pointer lets the lean fall away.
        if (now - d.lastT > 70) d.vel *= Math.exp(-dt * 14);
        speed = d.vel * geo.current.degPerPx;
      } else {
        s.v += (-s.k * (s.x - s.target) - s.c * s.v) * dt;
        s.x += s.v * dt;
        if (Math.abs(s.x - s.target) < 0.01 && Math.abs(s.v) < 0.02) {
          s.x = s.target;
          s.v = 0;
        }
        speed = s.v;
      }
      // The tilt eases to its goal and leans with the wheel's speed.
      const ease = 1 - Math.exp(-dt * 9);
      s.lean += (clamp1(speed / 90) - s.lean) * ease;
      s.ry += (s.goalRy - s.ry) * ease;
      s.rx += (s.goalRx - s.rx) * ease;
      const still =
        !dragging &&
        s.x === s.target &&
        Math.abs(s.lean) < 0.004 &&
        Math.abs(s.goalRy - s.ry) < 0.03 &&
        Math.abs(s.goalRx - s.rx) < 0.03;
      if (still) {
        s.lean = 0;
        s.ry = s.goalRy;
        s.rx = s.goalRx;
        s.raf = 0;
        paint();
        return;
      }
      paint();
      s.raf = requestAnimationFrame(tick);
    },
    [paint],
  );

  const wake = useCallback(() => {
    const s = sim.current;
    if (s.raf || geo.current.reduce) return;
    s.last = performance.now();
    s.raf = requestAnimationFrame(tick);
  }, [tick]);

  const aim = useCallback(
    (ry: number, rx: number) => {
      sim.current.goalRy = ry;
      sim.current.goalRx = rx;
      wake();
    },
    [wake],
  );

  const settle = useCallback(
    (target: number, velocity?: number, feel = SNAP) => {
      const s = sim.current;
      s.target = target;
      s.k = feel.k;
      s.c = feel.c;
      if (velocity !== undefined) s.v = velocity;
      show(indexAt(target));
      if (reduce) {
        s.x = target;
        s.v = 0;
        paint();
        return;
      }
      wake();
    },
    [indexAt, paint, reduce, show, wake],
  );

  const go = useCallback(
    (dir: number) => {
      const st = geo.current.step;
      settle(Math.round(sim.current.target / st) * st - dir * st);
    },
    [settle],
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(w);
    });
    ro.observe(el);
    const io = new IntersectionObserver((entries) => setInView(!!entries[0]?.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
      cancelAnimationFrame(sim.current.raf);
      sim.current.raf = 0;
    };
  }, []);

  // Keep the imperative styles in step with the geometry after every render.
  useEffect(() => {
    paint();
  });

  // Entrance: the wheel swings in from the side once it is on screen.
  useEffect(() => {
    if (!inView || entered) return;
    setEntered(true);
    if (!reduce) {
      sim.current.x = step * 2.4;
      settle(0, 0, SWING);
    }
  }, [entered, inView, reduce, settle, step]);

  useEffect(() => {
    if (!autoplay || !inView || held || reduce || count < 2) return;
    const id = window.setInterval(() => go(1), Math.max(2, autoplaySeconds) * 1000);
    return () => window.clearInterval(id);
  }, [autoplay, autoplaySeconds, count, go, held, inView, reduce]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { down: true, locked: false, moved: false, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastT: e.timeStamp, vel: 0 };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d.down) {
      // The top card turns to follow a mouse pointer.
      if (e.pointerType === 'mouse' && !reduce) {
        const r = e.currentTarget.getBoundingClientRect();
        const px = clamp1((e.clientX - r.left - r.width / 2) / (cardW * 1.5));
        const py = clamp1((e.clientY - r.top - apex - cardH * 0.58) / (cardH * 0.75));
        aim(px * 16, py * -9);
      }
      return;
    }
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.locked) {
      if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
        d.locked = true;
        d.moved = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        sim.current.v = 0;
        aim(REST.ry, REST.rx);
      } else if (Math.abs(dy) > 10) {
        d.down = false;
        return;
      } else {
        return;
      }
    }
    const step1 = e.clientX - d.lastX;
    const dt = Math.max(1, e.timeStamp - d.lastT) / 1000;
    d.vel = d.vel * 0.6 + (step1 / dt) * 0.4;
    d.lastX = e.clientX;
    d.lastT = e.timeStamp;
    sim.current.x += step1 * degPerPx;
    paint();
    show(indexAt(sim.current.x));
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d.down) return;
    d.down = false;
    if (!d.locked) return;
    const still = e.timeStamp - d.lastT > 90;
    const v = still ? 0 : d.vel * degPerPx;
    const throwTo = sim.current.x + Math.max(-step * 3, Math.min(step * 3, v * 0.2));
    settle(Math.round(throwTo / step) * step, v);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(-1);
    }
  };

  const active = Math.min(title.cur, list.length - 1);
  const current = list[active];
  const leaving = title.prev !== null ? list[Math.min(title.prev, list.length - 1)] : undefined;
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      role="group"
      aria-roledescription="carousel"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div
        className={entered || reduce ? `${styles.stage} ${styles.stageIn}` : styles.stage}
        style={{ height: apex + cardH * 1.16 + 44 }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => aim(REST.ry, REST.rx)}
        aria-hidden="true"
      >
        <div ref={wheelRef} className={styles.wheel} style={{ top: apex + radius }}>
          {Array.from({ length: total }, (_, k) => {
            const item = list[k % count];
            if (!item) return null;
            const near = k <= 2 || k >= total - 2;
            return (
              <div
                key={k}
                ref={(el) => {
                  layerRefs.current[k] = el;
                }}
                className={styles.layer}
              >
                <div
                  className={styles.slot}
                  style={{ transform: `rotate(${k * step}deg) translateY(${-radius}px)` }}
                >
                  <div
                    ref={(el) => {
                      cardRefs.current[k] = el;
                    }}
                    className={styles.card}
                    style={{ width: cardW, height: cardH }}
                    onClick={() => {
                      if (drag.current.moved) return;
                      settle(sim.current.x - wrapDeg(k * step + sim.current.x));
                    }}
                  >
                    {item.image ? (
                      <img
                        className={styles.cardImg}
                        src={item.image}
                        alt=""
                        draggable={false}
                        loading={near ? 'eager' : 'lazy'}
                      />
                    ) : null}
                    <span
                      ref={(el) => {
                        sheenRefs.current[k] = el;
                      }}
                      className={styles.sheen}
                    />
                    <span
                      ref={(el) => {
                        shadeRefs.current[k] = el;
                      }}
                      className={styles.shade}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={styles.caption}>
        <div className={styles.titleClip} aria-live="polite">
          {leaving && !reduce ? (
            <div key={`out-${title.seq}`} className={styles.titleOut} aria-hidden="true">
              <p className={styles.title}>{leaving.title}</p>
              {leaving.meta ? <p className={styles.meta}>{leaving.meta}</p> : null}
            </div>
          ) : null}
          <div key={`in-${title.seq}`} className={title.seq && !reduce ? `${styles.titleBlock} ${styles.titleIn}` : styles.titleBlock}>
            <h3 className={styles.title}>{current?.title}</h3>
            {current?.meta ? <p className={styles.meta}>{current.meta}</p> : null}
          </div>
        </div>

        <div className={styles.controls}>
          <button type="button" className={styles.arrow} onClick={() => go(-1)} aria-label="Previous">
            <svg className={styles.arrowIcon} viewBox="0 0 24 24" aria-hidden="true">
              <path d="M14.5 5.5 8 12l6.5 6.5" />
            </svg>
          </button>
          {current?.href && linkLabel ? (
            <a className={styles.link} href={current.href}>
              {linkLabel}
            </a>
          ) : null}
          <button type="button" className={styles.arrow} onClick={() => go(1)} aria-label="Next">
            <svg className={styles.arrowIcon} viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9.5 5.5 16 12l-6.5 6.5" />
            </svg>
          </button>
        </div>

        <p className={styles.count}>
          <span className={styles.countNow}>{pad(active + 1)}</span>
          <span className={styles.countBar} aria-hidden="true">
            <span className={styles.countFill} style={{ transform: `scaleX(${(active + 1) / count})` }} />
          </span>
          <span>{pad(count)}</span>
        </p>
      </div>
    </div>
  );
}
