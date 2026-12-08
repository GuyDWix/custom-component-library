import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface StepCard {
  /** Short name of the step */
  title: string;
  /** One or two sentences about the step */
  text?: string;
}

export interface StepCardFanProps {
  /** The heading above the cards (leave empty to hide it) */
  heading?: string;
  /** The steps, in order; each card shows its number */
  steps?: StepCard[];
  /** How many steps to show (the first ones in the list) */
  stepsToShow?: number;
  /** What brings a card forward: hover (also click, tap and keyboard) or click only (also tap and keyboard) */
  trigger?: 'hover' | 'click';
  /** How messy the cards lie when nobody touches them, from 0 (neat) to 1 (very messy) */
  messiness?: number;
  /** Animation speed, from 0.5 (slow) to 2 (fast) */
  speed?: number;
  /** How tall the cards are: short, medium or long */
  cardLength?: 'short' | 'medium' | 'long';
  /** Let visitors drag the cards around and change their order */
  allowDrag?: boolean;
  /** Name of the card group read by screen readers */
  label?: string;
  /** Word read by screen readers before each step number */
  stepWord?: string;
  className?: string;
}

const DEFAULT_STEPS: StepCard[] = [
  { title: 'Tell us what you need', text: 'Answer a few questions about your project.' },
  { title: 'Get a clear quote', text: 'A fixed price and timeline within one working day.' },
  { title: 'Pick a start date', text: 'Choose a time that suits you from our calendar.' },
  { title: 'We get to work', text: 'Your own team keeps you updated at every stage.' },
  { title: 'Review and launch', text: 'Ask for changes until it is right, then we go live.' },
];

const TONES = [styles.tone0, styles.tone1, styles.tone2, styles.tone3, styles.tone4, styles.tone5, styles.tone6, styles.tone7, styles.tone8];
const HELP =
  'Use the arrow keys to move between steps. The focused step comes forward. Hold Shift and press an arrow key to move the card. Press Escape to put the cards back.';
const DRAG_START_PX = 6;

/** Stable pseudo-random number in 0..1 for a seed (same on server and client). */
function seeded(seed: number): number {
  const v = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function pad(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

interface Pose {
  t: number; // 0..1 across the free width of the stage
  y: number; // px
  r: number; // deg
  s: number; // scale
  z: number;
  d: number; // delay in ms (before speed scaling)
  lifted: boolean;
}

/**
 * Where every card lies.
 * gap = the share of the free width that keeps the front card readable.
 */
function layout(n: number, active: number | null, dealt: boolean, mess: number, gap: number): Pose[] {
  const poses: Pose[] = [];
  const base = (i: number) => (n === 1 ? 0.5 : i / (n - 1));

  for (let i = 0; i < n; i++) {
    const j1 = seeded(i + 1) - 0.5;
    const j2 = seeded(i + 31) - 0.5;
    const j3 = seeded(i + 61);

    if (!dealt) {
      // A squared-up deck in the middle, waiting to be dealt.
      poses.push({ t: 0.5, y: 36 - i * 2, r: j1 * 6, s: 0.94, z: n - i, d: 0, lifted: false });
      continue;
    }

    // The loose spread; earlier steps lie on top so the order reads left to right.
    const t = clamp(base(i) + j2 * 0.06 * mess, 0, 1);
    const r = (i % 2 === 0 ? -1 : 1) * (3 + j3 * 7) * mess + j1 * 3 * mess;
    const y = (j3 * 44 - 10) * mess;

    if (active === null) {
      poses.push({ t, y, r, s: 1, z: n - i, d: i * 55, lifted: false });
      continue;
    }

    if (i === active) {
      // The picked card lifts and straightens in place.
      poses.push({ t, y: y - 26, r: r * 0.15, s: 1.06, z: n + 2, d: 0, lifted: true });
      continue;
    }

    // Everyone else keeps the same composition and only leans out of the way:
    // the nearest neighbours move most, far cards barely move.
    const dist = Math.abs(i - active);
    const side = i < active ? -1 : 1;
    const push = (gap * 0.28) / dist;
    poses.push({
      t: clamp(t + side * push, 0, 1),
      y: y + 6 / dist,
      r: r + (side * 2.5) / dist,
      s: 1,
      z: n - i,
      d: 30 + dist * 35,
      lifted: false,
    });
  }
  return poses;
}

export default function StepCardFan({
  heading = 'How it works',
  steps = DEFAULT_STEPS,
  stepsToShow = 5,
  trigger = 'hover',
  messiness = 0.7,
  speed = 1,
  cardLength = 'medium',
  allowDrag = true,
  label = 'Steps',
  stepWord = 'Step',
  className,
}: StepCardFanProps) {
  const uid = useId();
  const headingId = `${uid}-heading`;
  const helpId = `${uid}-help`;

  const shown = useMemo(() => {
    const count = clamp(Math.round(Number.isFinite(stepsToShow) ? stepsToShow : 5), 1, Math.max(1, steps.length));
    return steps.slice(0, count);
  }, [steps, stepsToShow]);
  const n = shown.length;

  const mess = clamp(Number.isFinite(messiness) ? messiness : 0.7, 0, 1);
  const pace = clamp(Number.isFinite(speed) && speed > 0 ? speed : 1, 0.5, 2);

  const stageRef = useRef<HTMLOListElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);

  // order[position] = which step card lies at that position. Cards keep their own number.
  const [order, setOrder] = useState<number[]>(() => Array.from({ length: n }, (_, i) => i));
  // Hover, pin and focus remember a card (its step index), not a position.
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const [dealt, setDealt] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [gap, setGap] = useState(0.2);
  const [drag, setDrag] = useState<{ id: number; t: number; y: number; r: number } | null>(null);
  const [announce, setAnnounce] = useState('');

  const press = useRef<{
    id: number;
    pointerId: number;
    x0: number;
    y0: number;
    t0: number;
    free: number;
    lastX: number;
    lastTime: number;
    vx: number;
    moved: boolean;
  } | null>(null);
  const justDragged = useRef(false);

  // Keep the order in step with the number of cards the owner shows.
  useEffect(() => {
    setOrder((prev) => {
      if (prev.length === n && prev.every((v) => v < n)) return prev;
      return Array.from({ length: n }, (_, i) => i);
    });
  }, [n]);

  const safeOrder = order.length === n ? order : Array.from({ length: n }, (_, i) => i);
  const posOf = (id: number) => safeOrder.indexOf(id);

  // Reduced motion: no deal-in, no travel.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setReduced(mq.matches);
      if (mq.matches) setDealt(true);
    };
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Deal the cards when the group scrolls into view.
  useEffect(() => {
    const el = stageRef.current;
    if (!el || dealt) return;
    if (typeof IntersectionObserver === 'undefined') {
      setDealt(true);
      return;
    }
    // Already on screen at load: deal right away instead of waiting for the observer.
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.82 && rect.bottom > 0) {
      const id = window.setTimeout(() => setDealt(true), 150);
      return () => window.clearTimeout(id);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          window.setTimeout(() => setDealt(true), 120);
          io.disconnect();
        }
      },
      { threshold: 0, rootMargin: '0px 0px -18% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [dealt]);

  // Measure how wide a card is next to the stage, so the front card always stays readable.
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const stageW = el.clientWidth;
      const card = cardRefs.current.find(Boolean);
      const cardW = card ? card.offsetWidth : stageW * 0.25;
      const free = Math.max(1, stageW - cardW);
      // Neighbours move at least 62% of a card width away from the front card.
      setGap(clamp((cardW * 0.62) / free, 0.08, 0.6));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [n]);

  const activeId = drag ? drag.id : focused ?? (trigger === 'hover' ? hovered : null) ?? pinned;
  const activePos = activeId === null ? null : posOf(activeId);
  const poses = useMemo(
    () => layout(n, activePos !== null && activePos >= 0 ? activePos : null, dealt, mess, gap),
    [n, activePos, dealt, mess, gap],
  );

  const reset = useCallback(() => {
    setHovered(null);
    setPinned(null);
    setFocused(null);
  }, []);

  /** Move a card to a new position; the others close up around it. */
  const moveTo = useCallback(
    (id: number, pos: number) => {
      setOrder((prev) => {
        const from = prev.indexOf(id);
        const to = clamp(pos, 0, prev.length - 1);
        if (from < 0 || from === to) return prev;
        const next = prev.slice();
        next.splice(from, 1);
        next.splice(to, 0, id);
        return next;
      });
    },
    [],
  );

  const onCardKey = (e: KeyboardEvent<HTMLElement>, id: number) => {
    const pos = posOf(id);
    const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    const fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    if (allowDrag && e.shiftKey && (back || fwd)) {
      e.preventDefault();
      const to = clamp(pos + (fwd ? 1 : -1), 0, n - 1);
      if (to !== pos) {
        moveTo(id, to);
        setAnnounce(`${shown[id]?.title ?? ''}: ${to + 1} / ${n}`);
      }
      return;
    }
    let nextPos: number | null = null;
    if (fwd) nextPos = Math.min(n - 1, pos + 1);
    else if (back) nextPos = Math.max(0, pos - 1);
    else if (e.key === 'Home') nextPos = 0;
    else if (e.key === 'End') nextPos = n - 1;
    else if (e.key === 'Escape') {
      e.preventDefault();
      reset();
      cardRefs.current[id]?.blur();
      return;
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setPinned((p) => (p === id ? null : id));
      return;
    }
    if (nextPos !== null) {
      e.preventDefault();
      cardRefs.current[safeOrder[nextPos]]?.focus();
    }
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>, id: number, poseT: number) => {
    if (!allowDrag || e.button !== 0) return;
    const stage = stageRef.current;
    const card = cardRefs.current[id];
    if (!stage || !card) return;
    const free = Math.max(1, stage.clientWidth - card.offsetWidth);
    press.current = {
      id,
      pointerId: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      t0: poseT,
      free,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      vx: 0,
      moved: false,
    };
  };

  const onPointerDrag = (e: PointerEvent<HTMLElement>) => {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    const dx = e.clientX - p.x0;
    const dy = e.clientY - p.y0;
    if (!p.moved) {
      if (Math.hypot(dx, dy) < DRAG_START_PX) return;
      p.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const dt = Math.max(1, e.timeStamp - p.lastTime);
    // Smoothed sideways speed tilts the card like a real card held by a corner.
    p.vx = p.vx * 0.7 + ((e.clientX - p.lastX) / dt) * 0.3;
    p.lastX = e.clientX;
    p.lastTime = e.timeStamp;
    const t = p.t0 + dx / p.free;
    const r = clamp(p.vx * 9, -14, 14);
    setDrag({ id: p.id, t, y: dy - 18, r });
    // The card lands where its centre is now; the others make room as it passes.
    const pos = n === 1 ? 0 : Math.round(clamp(t, 0, 1) * (n - 1));
    moveTo(p.id, pos);
  };

  const endDrag = (e: PointerEvent<HTMLElement>) => {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    press.current = null;
    if (p.moved) {
      justDragged.current = true;
      setDrag(null);
      setPinned(p.id);
      const pos = posOf(p.id);
      setAnnounce(`${shown[p.id]?.title ?? ''}: ${pos + 1} / ${n}`);
    }
  };

  const lengthClass = cardLength === 'short' ? styles.lengthShort : cardLength === 'long' ? styles.lengthLong : '';
  const rootClass = [styles.root, reduced ? styles.still : '', className].filter(Boolean).join(' ');

  return (
    <section className={rootClass} aria-labelledby={heading ? headingId : undefined} aria-label={heading ? undefined : label}>
      {heading ? (
        <h2 id={headingId} className={styles.heading}>
          {heading}
        </h2>
      ) : null}

      <p id={helpId} className={styles.srOnly}>
        {HELP}
      </p>
      <p className={styles.srOnly} aria-live="polite">
        {announce}
      </p>

      {n === 0 ? (
        <div className={styles.empty} aria-hidden="true">
          <span className={[styles.emptyCard, styles.emptyLeft].join(' ')} />
          <span className={styles.emptyCard} />
          <span className={[styles.emptyCard, styles.emptyRight].join(' ')} />
        </div>
      ) : (
        <ol
          ref={stageRef}
          className={[styles.stage, lengthClass].filter(Boolean).join(' ')}
          aria-label={heading ? label : undefined}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse' && !press.current) setHovered(null);
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(null);
          }}
        >
          {safeOrder.map((id, pos) => {
            const step = shown[id];
            if (!step) return null;
            const base = poses[pos];
            const dragging = drag !== null && drag.id === id;
            const pose = dragging ? { ...base, t: drag.t, y: drag.y, r: drag.r, s: 1.1, z: n + 5, lifted: true } : base;
            const style = {
              '--t': pose.t,
              '--y': `${pose.y}px`,
              '--r': `${pose.r}deg`,
              '--s': pose.s,
              '--d': dragging ? '0ms' : `${Math.round(pose.d / pace)}ms`,
              '--dur': `${Math.round(720 / pace)}ms`,
              zIndex: pose.z,
            } as CSSProperties;
            const titleId = `${uid}-title-${id}`;
            return (
              <li key={id} className={[styles.slot, dragging ? styles.dragging : ''].filter(Boolean).join(' ')} style={style}>
                <article
                  ref={(el) => {
                    cardRefs.current[id] = el;
                  }}
                  className={[
                    styles.card,
                    TONES[id % TONES.length],
                    pose.lifted ? styles.lifted : '',
                    allowDrag ? styles.draggable : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  tabIndex={0}
                  aria-labelledby={titleId}
                  aria-describedby={pos === 0 ? helpId : undefined}
                  aria-current={activeId === id ? 'step' : undefined}
                  onPointerDown={(e) => onPointerDown(e, id, base.t)}
                  onPointerMove={(e) => {
                    if (press.current) {
                      onPointerDrag(e);
                      return;
                    }
                    // Only a real mouse movement picks a card, never a card sliding under a still cursor.
                    if (e.pointerType !== 'mouse' || (e.movementX === 0 && e.movementY === 0)) return;
                    if (hovered !== id) setHovered(id);
                  }}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onLostPointerCapture={endDrag}
                  onClick={() => {
                    if (justDragged.current) {
                      justDragged.current = false;
                      return;
                    }
                    setPinned((p) => (p === id && trigger === 'click' ? null : id));
                  }}
                  onFocus={(e) => {
                    // Only keyboard focus arranges; a mouse click is handled by onClick.
                    if (e.currentTarget.matches(':focus-visible')) setFocused(id);
                  }}
                  onKeyDown={(e) => onCardKey(e, id)}
                >
                  <span className={styles.number} aria-hidden="true">
                    {pad(id + 1)}
                  </span>
                  <div className={styles.body}>
                    <h3 id={titleId} className={styles.title}>
                      <span className={styles.srOnly}>{`${stepWord} ${id + 1}: `}</span>
                      {step.title}
                    </h3>
                    {step.text ? <p className={styles.text}>{step.text}</p> : null}
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
