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
  /** The twelve month names, separated by commas */
  monthNames?: string;
  className?: string;
}

const DEFAULT_MONTHS = 'JAN,FEB,MAR,APR,MAY,JUN,JUL,AUG,SEP,OCT,NOV,DEC';
const INTRO = 1.4; /* seconds the hands take to swing in from twelve */

type Parts = { h: number; m: number; s: number; month: number; day: number };

const pad = (n: number) => String(n).padStart(2, '0');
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
  monthNames = DEFAULT_MONTHS,
  className,
}: CornerClockProps) {
  const rootRef = useRef<HTMLDivElement>(null);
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

  const hour = now ? (use12Hour ? now.h % 12 || 12 : now.h) : null;
  const label = now ? `${pad(hour as number)}:${pad(now.m)}, ${monthName(now.month)} ${now.day}` : 'Clock';

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')} role="img" aria-label={label}>
      <div className={styles.frame}>
        <div className={styles.dots} aria-hidden="true" />
        <div className={styles.glow} aria-hidden="true" />
        <div className={styles.dotsLit} aria-hidden="true" />

        <Drop className={styles.hours} value={hour === null ? null : pad(hour)} />
        <Drop className={styles.minutes} value={now ? pad(now.m) : null} />
        <Drop
          className={styles.month}
          value={now ? monthName(now.month) : null}
          style={{ '--letters': Math.max(3, now ? Array.from(monthName(now.month)).length : 3) } as CSSProperties}
        />
        <Drop className={styles.day} value={now ? pad(now.day) : null} />

        <svg className={styles.face} viewBox="-100 -100 200 200" aria-hidden="true">
          <g ref={hourRef}>
            <line className={styles.hand} x1="0" y1="0" x2="0" y2="-49" />
            <circle className={styles.handTip} cx="0" cy="-49" r="2" />
          </g>
          <g ref={minuteRef}>
            <line className={styles.hand} x1="0" y1="0" x2="0" y2="-66" />
            <circle className={styles.handTip} cx="0" cy="-66" r="2" />
          </g>
          {showSeconds && (
            <g ref={secondRef}>
              <line className={styles.secondHand} x1="0" y1="0" x2="0" y2="-82" />
              <circle className={styles.secondTip} cx="0" cy="-82" r="1.8" />
            </g>
          )}
          <circle className={styles.handTip} cx="0" cy="0" r="2.4" />
        </svg>
      </div>
    </div>
  );
}
