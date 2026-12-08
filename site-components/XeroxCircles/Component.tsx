import { useEffect, useId, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import styles from './Component.module.css';

export interface XeroxCirclesProps {
  firstWord?: string;
  secondWord?: string;
  noteTitle?: string;
  noteSubtitle?: string;
  noteDetails?: string;
  noteLink?: string;
  noteSign?: string;
  circleSize?: number;
  floatSpeed?: number;
  cursorReach?: number;
  cursorPush?: number;
  className?: string;
}

/* Layout is drawn on a 100-unit-wide board (1 unit = 1% of the width). */
const BOARD_RATIO = 1080 / 1920;
const S = 100 / 1920;

const PATH_ONE = [
  [424, 230],
  [619, 170],
  [806, 260],
  [1010, 190],
  [1206, 280],
  [1435, 220],
].map(([x, y]) => [x * S, y * S]);

const PATH_TWO = [
  [449, 850],
  [653, 780],
  [857, 890],
  [1061, 800],
  [1265, 910],
  [1486, 830],
].map(([x, y]) => [x * S, y * S]);

interface Circle {
  key: string;
  letter: string;
  ax: number;
  ay: number;
  d: number;
  filter: number;
  ph: number[];
  fr: number[];
}

function rng(seed: number) {
  let a = seed * 2654435761 + 1013904223;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function along(path: number[][], count: number) {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const l = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    seg.push(l);
    total += l;
  }
  const gap = count > 1 ? total / (count - 1) : 0;
  const out: number[][] = [];
  for (let n = 0; n < count; n++) {
    let dist = n * gap;
    let i = 0;
    while (i < seg.length - 1 && dist > seg[i]) {
      dist -= seg[i];
      i++;
    }
    const t = Math.min(1, dist / seg[i]);
    out.push([
      path[i][0] + (path[i + 1][0] - path[i][0]) * t,
      path[i][1] + (path[i + 1][1] - path[i][1]) * t,
    ]);
  }
  return out;
}

function build(first: string, second: string, size: number): Circle[] {
  const words = [Array.from(first.replace(/\s/g, '')), Array.from(second.replace(/\s/g, ''))];
  const longest = Math.max(words[0].length, words[1].length, 1);
  const d = size * Math.max(0.5, Math.min(1, 6 / longest));
  const list: Circle[] = [];
  const add = (letter: string, x: number, y: number, i: number, isExtra: boolean) => {
    const r = rng(i + 7);
    list.push({
      key: `${isExtra ? 'x' : 'l'}${i}`,
      letter,
      ax: x,
      ay: y,
      d: d * (isExtra ? 0.95 + r() * 0.1 : 1),
      filter: i % 3,
      ph: [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28],
      fr: [0.35 + r() * 0.35, 0.3 + r() * 0.4, 0.55 + r() * 0.5, 0.5 + r() * 0.45],
    });
  };
  let idx = 0;
  [PATH_ONE, PATH_TWO].forEach((path, w) => {
    const pts = along(path, words[w].length);
    words[w].forEach((ch, n) => add(ch, pts[n][0], pts[n][1], idx++, false));
  });
  return list;
}

export default function XeroxCircles({
  firstWord = 'SILENT',
  secondWord = 'ORBITS',
  noteTitle = 'NO SIGNAL FROM THE ARCHIVE',
  noteSubtitle = 'PRINTED MATTER FROM THE LAB',
  noteDetails = '40.7128° N      74.0060° W',
  noteLink = 'SILENTORBITS.COM',
  noteSign = 'SO©',
  circleSize = 11,
  floatSpeed = 1,
  cursorReach = 12,
  cursorPush = 1,
  className,
}: XeroxCirclesProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const circles = useMemo(
    () => build(firstWord, secondWord, circleSize),
    [firstWord, secondWord, circleSize],
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const nodes = useRef<(HTMLDivElement | null)[]>([]);
  const live = useRef({ floatSpeed, cursorReach, cursorPush });
  live.current = { floatSpeed, cursorReach, cursorPush };

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const state = circles.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }));
    const pointer = { x: 0, y: 0, on: false };
    let visible = true;
    let raf = 0;
    let last = 0;
    let clock = 0;

    const place = (i: number, ox: number, oy: number, u: number) => {
      const el = nodes.current[i];
      if (el) el.style.transform = `translate3d(${(ox * u).toFixed(2)}px, ${(oy * u).toFixed(2)}px, 0)`;
    };

    const settle = () => {
      const u = root.getBoundingClientRect().width / 100;
      circles.forEach((_, i) => place(i, 0, 0, u));
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      if (!visible) return;
      const rect = root.getBoundingClientRect();
      const u = rect.width / 100;
      if (!u) return;
      const { floatSpeed: fs, cursorReach: reach, cursorPush: push } = live.current;
      clock += dt * fs;
      const px = (pointer.x - rect.left) / u;
      const py = (pointer.y - rect.top) / u;

      circles.forEach((c, i) => {
        const s = state[i];
        const wx =
          Math.sin(clock * c.fr[0] + c.ph[0]) * 1.7 + Math.sin(clock * c.fr[2] * 1.7 + c.ph[2]) * 0.6;
        const wy =
          Math.sin(clock * c.fr[1] + c.ph[1]) * 1.7 + Math.sin(clock * c.fr[3] * 1.7 + c.ph[3]) * 0.6;
        let fx = -s.x * 5;
        let fy = -s.y * 5;
        if (pointer.on) {
          const cx = c.ax + wx + s.x;
          const cy = c.ay + wy + s.y;
          let dx = cx - px;
          let dy = cy - py;
          const dist = Math.hypot(dx, dy) || 0.001;
          const range = reach + c.d / 2;
          if (dist < range) {
            const k = 1 - dist / range;
            const force = push * 120 * k * k;
            dx /= dist;
            dy /= dist;
            fx += dx * force;
            fy += dy * force;
          }
        }
        s.vx += fx * dt;
        s.vy += fy * dt;
        const damp = Math.exp(-3.1 * dt);
        s.vx *= damp;
        s.vy *= damp;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const mag = Math.hypot(s.x, s.y);
        if (mag > 14) {
          s.x *= 14 / mag;
          s.y *= 14 / mag;
        }
        const r = c.d / 2;
        const cx = Math.min(100 - r, Math.max(r, c.ax + wx + s.x));
        const cy = Math.min(100 * BOARD_RATIO - r, Math.max(r, c.ay + wy + s.y));
        place(i, cx - c.ax, cy - c.ay, u);
      });
    };

    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.on = true;
    };
    const onOff = () => {
      pointer.on = false;
    };
    const onLeaveDoc = (e: MouseEvent) => {
      if (!e.relatedTarget) pointer.on = false;
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(root);

    const apply = () => {
      if (reduce.matches) {
        cancelAnimationFrame(raf);
        settle();
      } else {
        start();
      }
    };
    apply();
    reduce.addEventListener('change', apply);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    const onUp = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') onOff();
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onOff);
    document.addEventListener('mouseout', onLeaveDoc);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      reduce.removeEventListener('change', apply);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onOff);
      document.removeEventListener('mouseout', onLeaveDoc);
    };
  }, [circles]);

  const label = [firstWord, secondWord, noteTitle, noteSubtitle, noteDetails, noteLink, noteSign].filter(Boolean).join('. ');
  const filterId = (n: number) => `${uid}-rough${n}`;

  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')}>
      <svg className={styles.defs} width="0" height="0" aria-hidden="true" focusable="false">
        {[0, 1, 2].map((n) => (
          <filter key={n} id={filterId(n)} x="-8%" y="-8%" width="116%" height="116%">
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed={3 + n * 5} result="warp" />
            <feDisplacementMap in="SourceGraphic" in2="warp" scale="5" xChannelSelector="R" yChannelSelector="G" result="rough" />
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed={11 + n * 7} result="grain" />
            <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  22 0 0 0 -5.6" result="holes" />
            <feComposite in="rough" in2="holes" operator="in" />
          </filter>
        ))}
      </svg>
      <div ref={rootRef} className={styles.board} role="img" aria-label={label} style={{ aspectRatio: `1 / ${BOARD_RATIO}` }}>
        {(noteTitle || noteSubtitle || noteDetails || noteLink || noteSign) && (
          <div className={styles.note} aria-hidden="true">
            {noteTitle && <p className={styles.noteTitle}>{noteTitle}</p>}
            {noteSubtitle && <p className={styles.noteSubtitle}>{noteSubtitle}</p>}
            {noteDetails && <p className={styles.noteDetails}>{noteDetails}</p>}
            {noteLink && <p className={styles.noteLink}>{noteLink}</p>}
            {noteSign && <p className={styles.noteSign}>{noteSign}</p>}
          </div>
        )}
        {circles.map((c, i) => {
          const pos = {
            '--d': `${c.d}cqi`,
            insetInlineStart: `${c.ax}cqi`,
            insetBlockStart: `${c.ay}cqi`,
          } as CSSProperties;
          return (
            <div
              key={c.key}
              ref={(el) => {
                nodes.current[i] = el;
              }}
              className={styles.mover}
              style={pos}
              aria-hidden="true"
            >
              <div className={styles.circle} style={{ filter: `url(#${filterId(c.filter)})` }}>
                {c.letter && <span className={styles.letter}>{c.letter}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
