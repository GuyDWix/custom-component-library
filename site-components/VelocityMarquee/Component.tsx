import { useEffect, useRef, useState } from 'react';
import styles from './Component.module.css';

/** One phrase in the band. */
export interface VelocityMarqueeItem {
  /** The phrase, shown in capitals. */
  text: string;
  /** Optional photo shown as a pill after the phrase. Without one, a small star is drawn. */
  image?: string;
  /** Description of the photo for screen readers. */
  imageAlt?: string;
}

export interface VelocityMarqueeProps {
  /** The phrases that travel across the band. */
  items?: VelocityMarqueeItem[];
  /** One line, or two lines travelling in opposite directions. */
  rows?: 'one' | 'two';
  /** How fast the band travels at rest. */
  speed?: 'slow' | 'medium' | 'fast';
  /** Which way the first line travels. */
  direction?: 'left' | 'right';
  /** Tilt the band so it cuts across the page. */
  tilt?: boolean;
  /** Speed up and lean with the visitor's scrolling. */
  scrollBoost?: boolean;
  /** Slow down while the visitor points at the band. */
  slowOnHover?: boolean;
  className?: string;
}

const U = 'https://images.unsplash.com/photo-';
const Q = '?w=480&h=300&fit=crop';

const DEFAULT_ITEMS: VelocityMarqueeItem[] = [
  { text: 'Made to move', image: `${U}1542291026-7eec264c27ff${Q}`, imageAlt: 'A red running shoe' },
  { text: 'Small batches', image: `${U}1560343090-f0409e92791a${Q}`, imageAlt: 'A green leather shoe' },
  { text: 'Resoled for life', image: `${U}1549298916-b41d501d3772${Q}`, imageAlt: 'A tan sneaker on an orange cloth' },
  { text: 'Since 2014' },
];

const SPEEDS = { slow: 46, medium: 84, fast: 150 } as const;
const wrap = (v: number, w: number) => ((v % w) + w) % w;

export default function VelocityMarquee({
  items = DEFAULT_ITEMS,
  rows = 'two',
  speed = 'medium',
  direction = 'left',
  tilt = true,
  scrollBoost = true,
  slowOnHover = true,
  className,
}: VelocityMarqueeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const copyRefs = useRef<(HTMLDivElement | null)[]>([]);
  const pace = useRef(1);
  const [paused, setPaused] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [inView, setInView] = useState(false);
  const [copies, setCopies] = useState([2, 2]);

  const list = items.filter((it) => it && it.text);
  const bands = rows === 'two' ? [list, [...list].reverse()] : [list];
  const bandCount = bands.length;
  const measureKey = list.map((it) => it.text).join('|') + rows;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Repeat each line often enough to cover the band at any width.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const need = el.clientWidth * 1.2;
      setCopies((prev) => {
        const next = [0, 1].map((i) => {
          const w = copyRefs.current[i]?.offsetWidth || 0;
          return w ? Math.max(2, Math.ceil(need / w) + 1) : 2;
        });
        return next[0] === prev[0] && next[1] === prev[1] ? prev : next;
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    copyRefs.current.forEach((c) => c && ro.observe(c));
    const io = new IntersectionObserver((entries) => setInView(!!entries[0]?.isIntersecting), { rootMargin: '80px' });
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, [measureKey]);

  const running = inView && !paused && !reduce;

  // One loop moves both lines. Scroll speed is read here and eased, then added to the travel.
  const travel = useRef([0, 0]);
  useEffect(() => {
    if (!running) return;
    const px = SPEEDS[speed];
    const sign = direction === 'left' ? 1 : -1;
    let raf = 0;
    let last = performance.now();
    let lastY = window.scrollY;
    let vel = 0;
    let ease = 1;
    let flip = 1;

    const frame = (now: number) => {
      const dt = Math.min(0.048, Math.max(0.001, (now - last) / 1000));
      last = now;
      const y = window.scrollY;
      const raw = (y - lastY) / dt;
      lastY = y;
      vel += (raw - vel) * Math.min(1, dt * 7);
      ease += (pace.current - ease) * Math.min(1, dt * 4);
      const boost = scrollBoost ? vel / 260 : 0;
      if (boost < -0.02) flip = -1;
      else if (boost > 0.02) flip = 1;
      const skew = scrollBoost ? Math.max(-9, Math.min(9, -vel / 220)) : 0;

      for (let i = 0; i < bandCount; i++) {
        const track = trackRefs.current[i];
        const cw = copyRefs.current[i]?.offsetWidth || 0;
        if (!track || !cw) continue;
        const rowSign = i === 0 ? sign : -sign;
        const rowSpeed = i === 0 ? px : px * 0.8;
        travel.current[i] += rowSign * flip * rowSpeed * dt * (ease + Math.min(6, Math.abs(boost)));
        const x = -wrap(travel.current[i] + cw * (i === 0 ? 0 : 0.45), cw);
        track.style.transform = `translate3d(${x}px, 0, 0) skewX(${skew}deg)`;
        track.style.setProperty('--spin', `${travel.current[i] * 0.35}deg`);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [bandCount, direction, running, scrollBoost, speed]);

  return (
    <div
      ref={rootRef}
      className={[tilt ? `${styles.root} ${styles.rootTilt}` : styles.root, className].filter(Boolean).join(' ')}
      onPointerEnter={(e) => {
        if (slowOnHover && e.pointerType === 'mouse') pace.current = 0.18;
      }}
      onPointerLeave={() => {
        pace.current = 1;
      }}
    >
      <p className={styles.reader}>{list.map((it) => it.text).join(' · ')}</p>
      <div className={tilt ? `${styles.band} ${styles.bandTilt}` : styles.band} aria-hidden="true">
        {bands.map((band, r) => (
          <div
            key={r}
            ref={(el) => {
              trackRefs.current[r] = el;
            }}
            className={styles.track}
          >
            {Array.from({ length: copies[r] }, (_, c) => (
              <div
                key={c}
                ref={
                  c === 0
                    ? (el) => {
                        copyRefs.current[r] = el;
                      }
                    : undefined
                }
                className={styles.copy}
              >
                {band.map((item, i) => (
                  <span key={i} className={styles.unit}>
                    <span className={r === 1 ? `${styles.word} ${styles.wordOutline}` : styles.word}>{item.text}</span>
                    {item.image ? (
                      <span className={styles.chip}>
                        <img className={styles.chipImg} src={item.image} alt="" draggable={false} />
                      </span>
                    ) : (
                      <svg className={styles.star} viewBox="0 0 100 100">
                        <path d="M50 0c3 30 17 44 50 50-33 6-47 20-50 50-3-30-17-44-50-50C33 44 47 30 50 0Z" />
                      </svg>
                    )}
                  </span>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      {reduce ? null : (
        <button
          type="button"
          className={styles.pause}
          aria-label={paused ? 'Play motion' : 'Pause motion'}
          aria-pressed={paused}
          onClick={() => setPaused((v) => !v)}
        >
          <svg className={styles.pauseIcon} viewBox="0 0 24 24" aria-hidden="true">
            {paused ? <path d="M8 5.500v13l11-6.500z" /> : <path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" />}
          </svg>
        </button>
      )}
    </div>
  );
}
