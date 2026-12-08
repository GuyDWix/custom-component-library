import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import styles from './Component.module.css';

export interface ClapGalleryWork {
  /** Picture address. A missing or broken picture shows a quiet tinted card instead. */
  image?: string;
  /** What the picture shows, for screen readers. */
  alt?: string;
  title?: string;
  /** Artist and year, or any second line. */
  credit?: string;
  /** Medium, or any third line. */
  medium?: string;
}

export interface ClapGalleryProps {
  /** The works on the ring, in order. The ring has no end: it keeps turning past the last work. */
  works?: ClapGalleryWork[];
  previousLabel?: string;
  nextLabel?: string;
  className?: string;
}

const U = 'https://images.unsplash.com/photo-';
const Q = '?auto=format&fit=crop&w=480&q=70';

const SEED: [string, string, string, string][] = [
  ['1486718448742-163732cd1544', 'Stair, north light', 'Ines Varga, 2024', 'Pigment print'],
  ['1541701494587-cb58502866ab', 'Soft collision', 'Tomas Reyes, 2023', 'Acrylic on canvas'],
  ['1487958449943-2429e8be8625', 'White facade', 'Ines Varga, 2022', 'Pigment print'],
  ['1549490349-8643362247b5', 'Fold study', 'Mara Lind, 2024', 'Oil on linen'],
  ['1558591710-4b4a1ae0f04d', 'Quiet field', 'Mara Lind, 2023', 'Oil on linen'],
  ['1506905925346-21bda4d32df4', 'Above the cloud line', 'Jonas Peck, 2021', 'C-type print'],
  ['1469474968028-56623f02e42e', 'Valley, first hour', 'Jonas Peck, 2022', 'C-type print'],
  ['1470071459604-3b5ec3a7fe05', 'Low fog', 'Aya Moreno, 2020', 'Silver gelatin print'],
  ['1441974231531-c6227db76b6e', 'Understory', 'Aya Moreno, 2021', 'Silver gelatin print'],
  ['1501785888041-af3ef285b470', 'Still water', 'Jonas Peck, 2023', 'C-type print'],
  ['1472214103451-9374bd1c798e', 'Green hour', 'Lena Osei, 2022', 'Pigment print'],
  ['1447752875215-b2761acb3c5d', 'Clearing', 'Lena Osei, 2023', 'Pigment print'],
  ['1433086966358-54859d0ed716', 'Fall line', 'Aya Moreno, 2019', 'Silver gelatin print'],
  ['1465146344425-f00d5f5c8f07', 'Meadow notes', 'Lena Osei, 2024', 'Pigment print'],
  ['1426604966848-d7adac402bff', 'Granite and pine', 'Jonas Peck, 2020', 'C-type print'],
  ['1518837695005-2083093ee35b', 'Swell', 'Noa Castell, 2023', 'Pigment print'],
  ['1500530855697-b586d89ba3ee', 'Long road west', 'Noa Castell, 2021', 'Pigment print'],
  ['1519681393784-d120267933ba', 'Night ridge', 'Jonas Peck, 2024', 'C-type print'],
  ['1507525428034-b723cf961d3e', 'Shoreline', 'Noa Castell, 2022', 'Pigment print'],
  ['1470770841072-f978cf4d019e', 'Lake house', 'Aya Moreno, 2022', 'Silver gelatin print'],
  ['1464822759023-fed622ff2c3b', 'High pass', 'Jonas Peck, 2019', 'C-type print'],
  ['1454496522488-7a8e488e8606', 'Snow study', 'Lena Osei, 2021', 'Pigment print'],
  ['1444703686981-a3abbc4d4fe3', 'A field of stars', 'Noa Castell, 2020', 'Pigment print'],
  ['1579783902614-a3fb3927b6a5', 'Studio wall', 'Tomas Reyes, 2022', 'Acrylic on canvas'],
  ['1547826039-bfc35e0f1ea8', 'Gesture, red', 'Tomas Reyes, 2021', 'Acrylic on canvas'],
  ['1536924940846-227afb31e2a5', 'Marble drift', 'Mara Lind, 2022', 'Ink on paper'],
  ['1578301978693-85fa9c0320b9', 'Portrait with shadow', 'Mara Lind, 2021', 'Oil on linen'],
  ['1574169208507-84376144848b', 'Second layer', 'Tomas Reyes, 2024', 'Acrylic on canvas'],
  ['1550859492-d5da9d8e45f3', 'Afterglow', 'Sami Oduya, 2023', 'Digital print'],
  ['1557672172-298e090bd0f1', 'Colour weather', 'Sami Oduya, 2024', 'Digital print'],
];

const DEFAULT_WORKS: ClapGalleryWork[] = SEED.map(([id, title, credit, medium]) => ({
  image: `${U}${id}${Q}`,
  alt: title,
  title,
  credit,
  medium,
}));

const STAGE_HELP =
  'Left and right arrows turn the ring. It has no end: it keeps turning past the last work to the first.';

/* Ring geometry, in stage units (one unit is one percent of the component width). */
const RADIUS = 33;
const BLADE = 64;
const TARGET_CARDS = 64;
const KEY_LIGHT = (-38 * Math.PI) / 180;
const RAD = Math.PI / 180;
const BLUR = ['', 'blur(0.35px)', 'blur(0.8px)', 'blur(1.5px)'];

/* Turn spring: on the smooth side of critical, so the ring glides and settles without a wobble. */
const SPRING_K = 58;
const SPRING_C = 15.2;

/* The reveal when the gallery first comes into view: each channel eases inside its own window (ms). */
type Channel = 'wall' | 'pool' | 'lift';
const CHANNELS: Channel[] = ['wall', 'pool', 'lift'];
const REVEAL: Record<Channel, [number, number]> = { wall: [60, 900], pool: [0, 1100], lift: [380, 1150] };

interface Light {
  wall: number;
  pool: number;
  lift: number;
}

interface Card {
  /** Work this card belongs to. */
  k: number;
  /** Place inside the work's group; 0 is the work itself. */
  j: number;
  /** Picture shown. */
  w: number;
}

interface Pose {
  a: number;
  tw: number;
  e: number;
  z: number;
  sc: number;
  hl: number;
  dk: number;
  fg: number;
  bk: number;
  blur: number;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function smoother(t: number) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function mod(v: number, n: number) {
  return n > 0 ? ((v % n) + n) % n : 0;
}

/** Shortest signed distance around a ring of n. */
function wrap(d: number, n: number) {
  return n > 0 ? d - n * Math.round(d / n) : 0;
}

function buildCards(n: number): { cards: Card[]; reps: number } {
  if (n < 1) return { cards: [], reps: 0 };
  const reps = clamp(Math.round(TARGET_CARDS / n), 1, 13);
  const lo = -Math.floor((reps - 1) / 2);
  const stride = Math.max(1, Math.round(n / reps));
  const cards: Card[] = [];
  for (let k = 0; k < n; k += 1) {
    for (let j = lo; j < lo + reps; j += 1) {
      cards.push({ k, j, w: mod(k + j * stride, n) });
    }
  }
  return { cards, reps };
}

/* The front of the ring opens a gap around the work being shown. The mapping is continuous and
   keeps every card in order, so nothing jumps or crosses while the ring turns. */
const GAP = 40;
const SPREAD = 42;

function wrapDeg(t: number) {
  return mod(t + 180, 360) - 180;
}

function openGap(t: number, gap: number) {
  const side = t < 0 ? -1 : 1;
  const x = Math.min(1, Math.abs(t) / SPREAD);
  return t + side * gap * (1 - (1 - x) * (1 - x) * (1 - x)) - (gap * t) / 180;
}

/** 1 = blade turned one way, -1 = the other, 0 = facing the visitor. Continuous all round the ring. */
function twistAt(g: number) {
  return 1 - 2 * smoother((g + 6) / 12) * (1 - smoother((g - 14) / 30));
}

/** Where one card stands and how the key light falls on it, for a ring turned to `pos`. */
function poseOf(c: Card, pos: number, n: number, reps: number, light: Light): Pose {
  const group = 360 / n;
  const step = (group / reps) * (0.3 + 0.7 * light.pool);
  const d = wrap(c.k - pos, n);
  /* Only one work is ever large: the one leaving shrinks back before the next one grows. */
  const own = c.j === 0 ? smoother(1 - Math.abs(d) * 1.6) : 0;
  const a = openGap(wrapDeg(d * group + c.j * step), GAP * (0.45 + 0.55 * light.pool));
  const tw = BLADE * twistAt(a) * (1 - own);
  const near = 1 - smoother((Math.abs(a) - 22) / 28);

  const ar = a * RAD;
  const depth = Math.cos(ar);
  const lam = Math.abs(Math.cos(ar + tw * RAD - KEY_LIGHT));
  const fg = Math.max(0, (0.55 - depth) / 1.55) * (1 - own);
  return {
    a,
    tw,
    e: own,
    z: own * (1 + light.lift * 2.5),
    sc: own * (0.75 + 0.35 * light.pool),
    hl: Math.pow(lam, 3) * (0.35 + 0.65 * ((depth + 1) / 2)),
    dk: (1 - lam) * 0.85 + (1 - own) * near * 0.12,
    fg,
    bk: clamp(1 - Math.min(6, Math.abs(c.j)) * 0.12 - light.wall * 1.72, 0, 1),
    blur: fg > 0.8 ? 3 : fg > 0.55 ? 2 : fg > 0.3 ? 1 : 0,
  };
}

function poseStyle(p: Pose): CSSProperties {
  return {
    '--a': p.a.toFixed(3),
    '--tw': p.tw.toFixed(3),
    '--e': p.e.toFixed(4),
    '--z': p.z.toFixed(4),
    '--sc': p.sc.toFixed(4),
    '--hl': p.hl.toFixed(3),
    '--dk': p.dk.toFixed(3),
    '--fg': p.fg.toFixed(3),
    '--bk': p.bk.toFixed(3),
    filter: BLUR[p.blur] || undefined,
  } as CSSProperties;
}

function Chevron({ back }: { back?: boolean }) {
  return (
    <svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path
        d={back ? 'M12 4.5 6.5 10l5.5 5.5' : 'M8 4.5 13.5 10 8 15.5'}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function ClapGallery({
  works = DEFAULT_WORKS,
  previousLabel = 'Previous work',
  nextLabel = 'Next work',
  className,
}: ClapGalleryProps) {
  const count = works.length;
  const uid = useId();
  const titleId = `${uid}-title`;

  const [index, setIndex] = useState(0);
  const [lit, setLit] = useState(false);
  const [travelling, setTravelling] = useState(false);
  const [visible, setVisible] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [failed, setFailed] = useState<Record<number, boolean>>({});

  const current = clamp(index, 0, Math.max(0, count - 1));
  const work: ClapGalleryWork | undefined = works[current];

  const { cards, reps } = useMemo(() => buildCards(count), [count]);
  const restStyles = useMemo(
    () => cards.map((c) => poseStyle(poseOf(c, 0, count, reps, { wall: 0, pool: 0, lift: 0 }))),
    [cards, count, reps],
  );

  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const leanRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const cardEls = useRef<(HTMLDivElement | null)[]>([]);
  const blurRef = useRef<number[]>([]);

  const posRef = useRef(0);
  const velRef = useRef(0);
  const targetRef = useRef(0);
  const springRef = useRef(false);
  const rafRef = useRef(0);
  const lastRef = useRef(0);
  const lightRef = useRef<Light>({ wall: 0, pool: 0, lift: 0 });
  const fadeRef = useRef({ active: false, t0: 0 });
  const dipTimerRef = useRef(0);
  const modelRef = useRef({ cards, reps, count });
  const litRef = useRef(lit);
  const travellingRef = useRef(false);
  const reducedRef = useRef(false);
  const dragRef = useRef({ id: -1, active: false, x0: 0, pos0: 0, pitch: 1, lastT: 0, lastP: 0, v: 0 });

  modelRef.current = { cards, reps, count };
  litRef.current = lit;

  /* Write every card's place and light straight to the DOM; React is not asked to re-render per frame. */
  const paint = useCallback(() => {
    const m = modelRef.current;
    const light = lightRef.current;
    const pos = posRef.current;
    for (let i = 0; i < m.cards.length; i += 1) {
      const el = cardEls.current[i];
      if (!el) continue;
      const p = poseOf(m.cards[i], pos, m.count, m.reps, light);
      const st = el.style;
      st.setProperty('--a', p.a.toFixed(3));
      st.setProperty('--tw', p.tw.toFixed(3));
      st.setProperty('--e', p.e.toFixed(4));
      st.setProperty('--z', p.z.toFixed(4));
      st.setProperty('--sc', p.sc.toFixed(4));
      st.setProperty('--hl', p.hl.toFixed(3));
      st.setProperty('--dk', p.dk.toFixed(3));
      st.setProperty('--fg', p.fg.toFixed(3));
      st.setProperty('--bk', p.bk.toFixed(3));
      if (blurRef.current[i] !== p.blur) {
        blurRef.current[i] = p.blur;
        st.filter = BLUR[p.blur];
      }
    }
    ringRef.current?.style.setProperty('--lit', light.wall.toFixed(3));
  }, []);

  const setTravel = useCallback((v: boolean) => {
    if (travellingRef.current === v) return;
    travellingRef.current = v;
    setTravelling(v);
  }, []);

  const run = useCallback(() => {
    if (rafRef.current) return;
    lastRef.current = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastRef.current) / 1000));
      lastRef.current = now;
      let busy = false;

      if (springRef.current) {
        const target = targetRef.current;
        const acc = -SPRING_K * (posRef.current - target) - SPRING_C * velRef.current;
        velRef.current += acc * dt;
        posRef.current += velRef.current * dt;
        if (!Number.isFinite(posRef.current) || !Number.isFinite(velRef.current)) {
          posRef.current = target;
          velRef.current = 0;
        }
        const off = Math.abs(posRef.current - target);
        const speed = Math.abs(velRef.current);
        /* The caption returns a little before the ring has fully come to rest. */
        if (off < 0.07 && speed < 0.7) setTravel(false);
        if (off < 0.0012 && speed < 0.02) {
          posRef.current = target;
          velRef.current = 0;
          springRef.current = false;
          setTravel(false);
        } else {
          busy = true;
        }
      }

      const fade = fadeRef.current;
      if (fade.active) {
        const t = now - fade.t0;
        let open = false;
        for (const ch of CHANNELS) {
          const [a, b] = REVEAL[ch];
          lightRef.current[ch] = smoother((t - a) / (b - a));
          if (t < b) open = true;
        }
        fade.active = open;
        if (open) busy = true;
      }

      paint();
      rafRef.current = busy ? requestAnimationFrame(frame) : 0;
    };
    rafRef.current = requestAnimationFrame(frame);
  }, [paint, setTravel]);

  /* The reveal, once, when the gallery first comes into view. */
  useEffect(() => {
    if (!lit) return;
    if (reducedRef.current) {
      lightRef.current = { wall: 1, pool: 1, lift: 1 };
      fadeRef.current.active = false;
      paint();
      return;
    }
    fadeRef.current = { active: true, t0: performance.now() };
    run();
  }, [lit, paint, run]);

  /* Repaint when the list of works changes shape. */
  useEffect(() => {
    blurRef.current = [];
    if (count > 0) {
      const t = mod(Math.round(targetRef.current), count);
      if (!springRef.current) {
        targetRef.current = t;
        posRef.current = t;
        velRef.current = 0;
      }
      setIndex(mod(Math.round(targetRef.current), count));
    }
    paint();
  }, [count, cards, paint]);

  const settle = useCallback(
    (t: number) => {
      const n = modelRef.current.count;
      if (n < 1) return;
      targetRef.current = t;
      window.clearTimeout(dipTimerRef.current);
      if (reducedRef.current) {
        posRef.current = t;
        velRef.current = 0;
        springRef.current = false;
        paint();
        setIndex(mod(t, n));
        return;
      }
      setTravel(true);
      const go = () => {
        setIndex(mod(t, n));
        springRef.current = true;
        run();
      };
      go();
    },
    [paint, run, setTravel],
  );

  const step = useCallback(
    (dir: number) => {
      if (modelRef.current.count < 2) return;
      settle(Math.round(targetRef.current) + dir);
    },
    [settle],
  );

  const goTo = useCallback(
    (to: number) => {
      const n = modelRef.current.count;
      if (n < 1) return;
      const from = Math.round(targetRef.current);
      const t = from + wrap(to - from, n);
      if (t !== targetRef.current) settle(t);
    },
    [settle],
  );

  /* Announce the work after a turn. */
  const firstAnnounceRef = useRef(true);
  useEffect(() => {
    if (firstAnnounceRef.current) {
      firstAnnounceRef.current = false;
      return;
    }
    const w = works[current];
    if (!w?.title) return;
    setAnnounce(w.title);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  /* Reduced motion, the reveal on first view, and the idle drift paused off screen. */
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedRef.current = mq.matches;
    const onMq = () => {
      reducedRef.current = mq.matches;
    };
    mq.addEventListener?.('change', onMq);

    let lightTimer = 0;
    let started = false;
    const enter = () => {
      if (started) return;
      started = true;
      lightTimer = window.setTimeout(() => setLit(true), 320);
    };

    let io: IntersectionObserver | null = null;
    const el = rootRef.current;
    if (el && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          const e = entries[entries.length - 1];
          setVisible(e.isIntersecting);
          if (e.isIntersecting && e.intersectionRatio >= 0.35) enter();
        },
        { threshold: [0, 0.35, 0.6] },
      );
      io.observe(el);
    } else {
      setVisible(true);
      enter();
    }

    return () => {
      mq.removeEventListener?.('change', onMq);
      io?.disconnect();
      window.clearTimeout(lightTimer);
      window.clearTimeout(dipTimerRef.current);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, []);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target !== stageRef.current) return;
    switch (e.key) {
      case 'ArrowRight':
        e.preventDefault();
        step(1);
        break;
      case 'ArrowLeft':
        e.preventDefault();
        step(-1);
        break;
      default:
    }
  };

  /* The ring leans a little toward the pointer. */
  const lean = (x: number, y: number) => {
    const el = leanRef.current;
    if (el) el.style.transform = `rotateX(${(y * 3.5).toFixed(2)}deg) rotateY(${(x * 7).toFixed(2)}deg)`;
  };

  /* Drag the ring. A flick carries its speed into the spring. */
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || count < 1) return;
    const width = stageRef.current?.clientWidth ?? 600;
    const pitch = Math.max(24, width * (RADIUS / 100) * (360 / count) * RAD * 1.25);
    dragRef.current = {
      id: e.pointerId,
      active: false,
      x0: e.clientX,
      pos0: posRef.current,
      pitch,
      lastT: performance.now(),
      lastP: posRef.current,
      v: 0,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (d.id !== e.pointerId) {
      if (e.pointerType === 'mouse' && !reducedRef.current) {
        const r = e.currentTarget.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          lean(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
        }
      }
      return;
    }
    const dx = e.clientX - d.x0;
    if (!d.active) {
      if (Math.abs(dx) < 8 || count < 2) return;
      d.active = true;
      d.x0 = e.clientX;
      d.pos0 = posRef.current;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* capture is a nicety */
      }
      window.clearTimeout(dipTimerRef.current);
      springRef.current = false;
      velRef.current = 0;
      setTravel(true);
      return;
    }
    const p = d.pos0 - dx / d.pitch;
    const now = performance.now();
    const dt = (now - d.lastT) / 1000;
    if (dt > 0.004) {
      const inst = (p - d.lastP) / dt;
      d.v = d.v * 0.6 + inst * 0.4;
      d.lastT = now;
      d.lastP = p;
    }
    posRef.current = p;
    paint();
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (d.id !== e.pointerId) return;
    d.id = -1;
    if (!d.active) {
      if (cancelled) return;
      const hit = (e.target as HTMLElement).closest?.('[data-work]');
      if (hit) {
        const i = Number(hit.getAttribute('data-work'));
        if (Number.isFinite(i)) goTo(i);
      }
      return;
    }
    d.active = false;
    const stale = performance.now() - d.lastT > 120;
    const v = cancelled || stale ? 0 : clamp(d.v, -9, 9);
    const p = posRef.current;
    const t = Math.round(p + v * 0.16);
    targetRef.current = t;
    setIndex(mod(t, count));
    if (reducedRef.current) {
      posRef.current = t;
      velRef.current = 0;
      paint();
      setTravel(false);
      return;
    }
    velRef.current = v;
    springRef.current = true;
    run();
  };

  const captionOn = lit && !travelling;

  return (
    <section
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      aria-labelledby={work?.title ? titleId : undefined}
      aria-roledescription="gallery"
      onKeyDown={onKeyDown}
    >
      <div
        ref={stageRef}
        className={styles.stage}
        tabIndex={0}
        role="group"
        aria-label={work?.title || undefined}
        aria-description={STAGE_HELP}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endDrag(e, false)}
        onPointerCancel={(e) => endDrag(e, true)}
        onPointerLeave={() => lean(0, 0)}
      >
        <div className={styles.scene}>
          <div ref={leanRef} className={styles.lean}>
            <div className={[styles.float, visible ? styles.floatOn : ''].filter(Boolean).join(' ')}>
              <div ref={ringRef} className={styles.ring}>
                <span className={styles.floor} aria-hidden="true" />
                {cards.map((c, i) => {
                  const w = works[c.w];
                  const front = c.j === 0;
                  const hasImage = Boolean(w?.image) && !failed[c.w];
                  return (
                    <div
                      key={`${c.k}:${c.j}`}
                      ref={(el) => {
                        cardEls.current[i] = el;
                      }}
                      className={[styles.card, front ? styles.cardFront : '', styles[`tone${c.w % 5}`]]
                        .filter(Boolean)
                        .join(' ')}
                      style={restStyles[i]}
                      data-work={c.k}
                      aria-hidden={front && c.k === current ? undefined : true}
                    >
                      {hasImage ? (
                        <img
                          className={styles.image}
                          src={w?.image}
                          alt={front ? w?.alt ?? '' : ''}
                          decoding="async"
                          draggable={false}
                          onError={() => setFailed((f) => ({ ...f, [c.w]: true }))}
                        />
                      ) : null}
                      <span className={styles.sheen} aria-hidden="true" />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
        <div className={styles.grain} aria-hidden="true" />
        <div className={styles.vignette} aria-hidden="true" />
      </div>

      <div className={styles.bar}>
        <div className={[styles.label, captionOn ? styles.labelOn : ''].filter(Boolean).join(' ')}>
          {work?.title ? (
            <h3 id={titleId} className={styles.title}>
              {work.title}
            </h3>
          ) : null}
          {work?.credit ? <p className={styles.credit}>{work.credit}</p> : null}
          {work?.medium ? <p className={styles.medium}>{work.medium}</p> : null}
        </div>

        <div className={styles.nav}>
          <button
            type="button"
            className={styles.navButton}
            aria-label={previousLabel}
            disabled={count < 2}
            onClick={() => step(-1)}
          >
            <Chevron back />
          </button>
          <button
            type="button"
            className={styles.navButton}
            aria-label={nextLabel}
            disabled={count < 2}
            onClick={() => step(1)}
          >
            <Chevron />
          </button>
        </div>
      </div>

      <p className={styles.srOnly} aria-live="polite">
        {announce}
      </p>
    </section>
  );
}
