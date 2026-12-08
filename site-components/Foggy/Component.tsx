import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import styles from './Component.module.css';

export interface CornerClockProps {
  /** Whose time to show, e.g. "Europe/London". Leave empty to show each visitor's own time */
  timeZone?: string;
  /** Show hours 1 to 12 instead of 0 to 23 */
  use12Hour?: boolean;
  /** Show the long second hand */
  showSeconds?: boolean;
  /** The second hand glides instead of ticking once a second */
  smoothSeconds?: boolean;
  /** The launch date shown in the bottom corners, written year-month-day, e.g. 2027-01-15. Leave empty to show today's date */
  launchDate?: string;
  /** The twelve month names, separated by commas */
  monthNames?: string;
  /** How much the dots move aside for the cursor, 0 (still) to 100 */
  dotMovement?: number;
  className?: string;
}

const DEFAULT_MONTHS = 'JAN,FEB,MAR,APR,MAY,JUN,JUL,AUG,SEP,OCT,NOV,DEC';
const INTRO = 1.4; /* seconds the hands take to swing in from twelve */

type Parts = { h: number; m: number; s: number; month: number; day: number };

const pad = (n: number) => String(n).padStart(2, '0');
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/* "2027-01-15" (or 2027/1/15, 2027.1.15) -> month index and day; anything else -> null */
function readDate(text: string) {
  const m = /^\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\s*$/.exec(text);
  if (!m) return null;
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const last = new Date(Date.UTC(Number(m[1]), month + 1, 0)).getUTCDate();
  return month >= 0 && month < 12 && day >= 1 && day <= last ? { month, day } : null;
}
const easeOut = (x: number) => 1 - Math.pow(1 - x, 4);

function makeReader(timeZone: string) {
  let fmt: Intl.DateTimeFormat | null = null;
  if (timeZone.trim()) {
    try {
      fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: timeZone.trim(),
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      });
    } catch {
      fmt = null; /* unknown zone: fall back to the visitor's own time */
    }
  }
  return (d: Date): Parts => {
    if (!fmt) return { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds(), month: d.getMonth(), day: d.getDate() };
    const parts = fmt.formatToParts(d);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    return { h: get('hour') % 24, m: get('minute'), s: get('second'), month: get('month') - 1, day: get('day') };
  };
}

/* A number that drops in from above when it changes; the old one falls away and fades */
function Drop({ value, className, style }: { value: string | null; className: string; style?: CSSProperties }) {
  const [shown, setShown] = useState<{ now: string | null; old: string | null; n: number }>({ now: value, old: null, n: 0 });
  if (value !== shown.now) setShown({ now: value, old: shown.now, n: shown.n + 1 });
  return (
    <span className={className} style={style} aria-hidden="true">
      {shown.now !== null && (
        <span key={`n${shown.n}`} className={styles.valueIn}>
          {shown.now}
        </span>
      )}
      {shown.old !== null && (
        <span key={`o${shown.n}`} className={styles.valueOut}>
          {shown.old}
        </span>
      )}
    </span>
  );
}

export default function CornerClock({
  timeZone = '',
  use12Hour = false,
  showSeconds = true,
  smoothSeconds = true,
  launchDate = '2027-01-15',
  monthNames = DEFAULT_MONTHS,
  dotMovement = 50,
  className,
}: CornerClockProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const dotsRef = useRef<HTMLCanvasElement>(null);
  const hourRef = useRef<SVGGElement>(null);
  const minuteRef = useRef<SVGGElement>(null);
  const secondRef = useRef<SVGGElement>(null);
  const [now, setNow] = useState<Parts | null>(null);

  const months = monthNames.split(',').map((m) => m.trim());
  const monthName = (i: number) => months[i] || DEFAULT_MONTHS.split(',')[i];

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const read = makeReader(timeZone);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const born = performance.now();
    let lastKey = '';
    let raf = 0;
    let timer = 0;
    let inView = true;

    const turn = (g: SVGGElement | null, deg: number) => {
      if (g) g.setAttribute('transform', `rotate(${deg.toFixed(3)})`);
    };

    const paint = () => {
      const d = new Date();
      const p = read(d);
      const key = `${p.h}:${p.m}:${p.month}:${p.day}`;
      if (key !== lastKey) {
        lastKey = key;
        setNow(p);
      }
      const ms = smoothSeconds && !reduced ? d.getMilliseconds() / 1000 : 0;
      const sec = p.s + ms;
      /* the hands swing in from twelve when the clock first appears */
      const k = reduced ? 1 : easeOut(Math.min(1, (performance.now() - born) / 1000 / INTRO));
      turn(hourRef.current, ((p.h % 12) + p.m / 60) * 30 * k);
      turn(minuteRef.current, (p.m + sec / 60) * 6 * k);
      turn(secondRef.current, sec * 6 * k);
    };

    const loop = () => {
      paint();
      raf = inView ? requestAnimationFrame(loop) : 0;
    };
    const start = () => {
      if (smoothSeconds && !reduced) {
        if (!raf) raf = requestAnimationFrame(loop);
      } else if (!timer) {
        paint();
        timer = window.setInterval(paint, 250);
      }
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      if (timer) clearInterval(timer);
      raf = 0;
      timer = 0;
    };

    paint();
    start();
    const io = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) start();
      else stop();
    });
    io.observe(root);
    return () => {
      io.disconnect();
      stop();
    };
  }, [timeZone, smoothSeconds]);

  /* The dot grid: each dot moves aside for the cursor and springs back into place */
  useEffect(() => {
    const root = rootRef.current;
    const canvas = dotsRef.current;
    const ctx = canvas?.getContext('2d');
    if (!root || !canvas || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const strength = reduced ? 0 : clamp(Number.isFinite(dotMovement) ? dotMovement : 50, 0, 100) / 100;

    type Dot = { x: number; y: number; ox: number; oy: number; vx: number; vy: number; lit: number; grow: number };
    let dots: Dot[] = [];
    let w = 0;
    let h = 0;
    let dpr = 1;
    let gap = 0;
    let size = 1;
    let ink = '#000';
    let lit = '#f00';
    let px = 0;
    let py = 0;
    let over = false;
    let raf = 0;
    let inView = true;

    const layout = () => {
      const r = canvas.getBoundingClientRect();
      w = r.width;
      h = r.height;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      /* same proportions as the rest of the clock: wide frame, or tall in narrow columns */
      const cq = w / 100;
      const narrow = w <= 640;
      gap = (narrow ? 16 : 9.9) * cq;
      size = Math.max(1, (narrow ? 0.45 : 0.2) * cq);
      const litIn = (narrow ? 22 : 13) * cq;
      const litOut = (narrow ? 32 : 19) * cq;
      ink = getComputedStyle(canvas).color;
      lit = getComputedStyle(root).backgroundColor;
      const cx = w / 2;
      const cy = h / 2;
      const nx = Math.ceil(cx / gap);
      const ny = Math.ceil(cy / gap);
      dots = [];
      for (let i = -nx; i <= nx; i++) {
        for (let j = -ny; j <= ny; j++) {
          const x = cx + i * gap;
          const y = cy + j * gap;
          const d = Math.hypot(x - cx, y - cy);
          const t = clamp((d - litIn) / (litOut - litIn), 0, 1);
          dots.push({ x, y, ox: 0, oy: 0, vx: 0, vy: 0, lit: 1 - t * t * (3 - 2 * t), grow: 0 });
        }
      }
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const pass of [0, 1]) {
        ctx.fillStyle = pass ? lit : ink;
        for (const d of dots) {
          const a = pass ? d.lit : 1 - d.lit;
          if (a < 0.01) continue;
          ctx.globalAlpha = a;
          ctx.beginPath();
          ctx.arc(d.x + d.ox, d.y + d.oy, size * (1 + 0.7 * d.grow), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    /* a soft spring: dots near the cursor are pushed outward and grow a little */
    const step = () => {
      const reach = gap * 2.4;
      const push = gap * 0.42 * strength;
      let moving = false;
      for (const d of dots) {
        let tx = 0;
        let ty = 0;
        let tg = 0;
        if (over) {
          const dx = d.x - px;
          const dy = d.y - py;
          const dist = Math.hypot(dx, dy);
          if (dist < reach && dist > 0.001) {
            const f = 1 - dist / reach;
            const e = f * f * (3 - 2 * f);
            tx = (dx / dist) * push * e;
            ty = (dy / dist) * push * e;
            tg = e * strength;
          }
        }
        d.vx = (d.vx + (tx - d.ox) * 0.09) * 0.8;
        d.vy = (d.vy + (ty - d.oy) * 0.09) * 0.8;
        d.ox += d.vx;
        d.oy += d.vy;
        d.grow += (tg - d.grow) * 0.15;
        if (Math.abs(d.vx) + Math.abs(d.vy) > 0.01 || Math.abs(d.ox) + Math.abs(d.oy) > 0.05 || Math.abs(tg - d.grow) > 0.005) moving = true;
      }
      return moving;
    };

    const tick = () => {
      const moving = step();
      draw();
      raf = inView && (moving || over) ? requestAnimationFrame(tick) : 0;
    };
    const kick = () => {
      if (!raf && inView && strength > 0) raf = requestAnimationFrame(tick);
    };

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      px = e.clientX - r.left;
      py = e.clientY - r.top;
      over = true;
      kick();
    };
    const onLeave = () => {
      over = false;
      kick();
    };

    layout();
    draw();
    if (strength > 0) {
      root.addEventListener('pointermove', onMove);
      root.addEventListener('pointerleave', onLeave);
      root.addEventListener('pointercancel', onLeave);
    }
    const ro = new ResizeObserver(() => {
      layout();
      draw();
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (!inView && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    });
    io.observe(root);
    return () => {
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      root.removeEventListener('pointercancel', onLeave);
      ro.disconnect();
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [dotMovement]);

  const hour = now ? (use12Hour ? now.h % 12 || 12 : now.h) : null;
  /* the bottom corners show the launch date; with no valid date they show today */
  const launch = readDate(launchDate);
  const date = now ? (launch ?? { month: now.month, day: now.day }) : null;
  const label = now && date ? `${pad(hour as number)}:${pad(now.m)}, ${monthName(date.month)} ${date.day}` : 'Clock';

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')} role="img" aria-label={label}>
      <div className={styles.frame}>
        <div className={styles.glow} aria-hidden="true" />
        <canvas ref={dotsRef} className={styles.dots} aria-hidden="true" />

        <Drop className={styles.hours} value={hour === null ? null : pad(hour)} />
        <Drop className={styles.minutes} value={now ? pad(now.m) : null} />
        <Drop
          className={styles.month}
          value={date ? monthName(date.month) : null}
          style={{ '--letters': Math.max(3, date ? Array.from(monthName(date.month)).length : 3) } as CSSProperties}
        />
        <Drop className={styles.day} value={date ? pad(date.day) : null} />

        <svg className={styles.face} viewBox="-100 -100 200 200" aria-hidden="true">
          <g ref={hourRef}>
            <line className={styles.hand} x1="0" y1="0" x2="0" y2="-49" />
          </g>
          <g ref={minuteRef}>
            <line className={styles.hand} x1="0" y1="0" x2="0" y2="-66" />
          </g>
          {showSeconds && (
            <g ref={secondRef}>
              <line className={styles.secondHand} x1="0" y1="0" x2="0" y2="-82" />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
