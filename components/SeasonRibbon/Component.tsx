import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface SeasonItem {
  name: string;
  /** 1 = January … 12 = December */
  firstMonth: number;
  /** 1 = January … 12 = December. A last month before the first one wraps over New Year. */
  lastMonth: number;
}

export interface SeasonRibbonProps {
  items?: SeasonItem[];
  showCurrentMonth?: boolean;
  showSeasonRange?: boolean;
  monthNames?: string[];
  nowLabel?: string;
  ariaLabel?: string;
  className?: string;
}

export const defaultItems: SeasonItem[] = [
  { name: 'Forced rhubarb', firstMonth: 2, lastMonth: 4 },
  { name: 'Strawberries', firstMonth: 5, lastMonth: 8 },
  { name: 'Sweetcorn', firstMonth: 8, lastMonth: 9 },
  { name: 'Pumpkins', firstMonth: 9, lastMonth: 11 },
  { name: 'Clementines', firstMonth: 11, lastMonth: 2 },
];

const DEFAULT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TONE_COUNT = 5;
const ROW_COLORS = ['#c2557a', '#8ea563', '#e2b13c', '#ee7444', '#5f7a3c'];
const MAX_STAGGER = 8;

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const clampMonth = (n: number) => Math.min(12, Math.max(1, Math.round(Number.isFinite(n) ? n : 1)));
const inSeason = (first: number, last: number, m: number) => (first <= last ? m >= first && m <= last : m >= first || m <= last);

type Seg = { a: number; b: number; startRound: boolean; endRound: boolean };

const segmentsFor = (first: number, last: number): Seg[] =>
  first <= last
    ? [{ a: first, b: last, startRound: true, endRound: true }]
    : [
        { a: first, b: 12, startRound: true, endRound: false },
        { a: 1, b: last, startRound: false, endRound: true },
      ];

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Phase = 'static' | 'hidden' | 'play';
/* where a row's name sits: from its first month, from January of the next year, or ending with the bar */
type LabelMode = 'start' | 'next' | 'end';


export default function SeasonRibbon({
  items = defaultItems,
  showCurrentMonth = true,
  showSeasonRange = false,
  monthNames = DEFAULT_MONTHS,
  nowLabel = 'In season now',
  ariaLabel = 'Seasonal availability by month',
  className,
}: SeasonRibbonProps) {
  const [phase, setPhase] = useState<Phase>('static');
  const [now, setNow] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const hitRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const plotRef = useRef<HTMLDivElement>(null);
  const measureRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [modes, setModes] = useState<LabelMode[]>([]);

  useIsoLayoutEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPhase('hidden');
  }, []);

  useEffect(() => {
    setNow(new Date().getMonth() + 1);
  }, []);

  useEffect(() => {
    if (phase !== 'hidden') return;
    const el = rootRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setPhase('play');
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setPhase('play');
          io.disconnect();
        }
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [phase]);

  const name = (m: number) => monthNames[m - 1] ?? DEFAULT_MONTHS[m - 1];

  const rows = items.map((item, i) => {
    const first = clampMonth(item.firstMonth);
    const last = clampMonth(item.lastMonth);
    const segs = segmentsFor(first, last);
    const wraps = segs.length === 2;
    const mode: LabelMode = modes[i] ?? 'start';
    const anchorEnd = mode === 'end';
    const s = mode === 'next' ? 0 : (first - 1) / 12;
    const e = last / 12;
    const range = first === last ? name(first) : `${name(first)} – ${name(last)}`;
    const live = now !== null && showCurrentMonth && inSeason(first, last, now);
    return { item, i, first, last, segs, wraps, s, e, anchorEnd, range, live };
  });

  // Does each name fit from its first month to the edge? If not, start it in January (next year),
  // or, for a season that doesn't run into next year, end it with the bar.
  const measureKey = items.map((it) => `${it.name}|${it.firstMonth}|${it.lastMonth}`).join('~');
  useIsoLayoutEffect(() => {
    const plot = plotRef.current;
    if (!plot) return;
    const run = () => {
      const w = plot.clientWidth;
      const next: LabelMode[] = items.map((item, i) => {
        const first = clampMonth(item.firstMonth);
        const last = clampMonth(item.lastMonth);
        const need = measureRefs.current[i]?.offsetWidth ?? 0;
        const room = w * (1 - (first - 1) / 12) - 4;
        if (need <= room) return 'start';
        return first > last ? 'next' : 'end';
      });
      setModes((prev) => (prev.join() === next.join() ? prev : next));
    };
    run();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(run);
    ro.observe(plot);
    return () => ro.disconnect();
  }, [measureKey, showSeasonRange, nowLabel, now, showCurrentMonth]);

  const active = hovered ?? focused ?? pinned;
  const activeRow = active !== null ? rows[active] : undefined;
  const nowOn = showCurrentMonth && now !== null;
  const visibleRows = Math.min(items.length, MAX_STAGGER + 1);

  const rootStyle = {
    '--sr-pin': `${240 + visibleRows * 95 + 700}ms`,
  } as CSSProperties;

  const move = (from: number, dir: number) => {
    const n = hitRefs.current[from + dir];
    if (n) n.focus();
  };

  const onKey = (i: number) => (ev: KeyboardEvent<HTMLButtonElement>) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      move(i, 1);
    } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') {
      ev.preventDefault();
      move(i, -1);
    } else if (ev.key === 'Escape') {
      setPinned(null);
    }
  };

  const onEnter = (i: number) => (ev: PointerEvent<HTMLButtonElement>) => {
    if (ev.pointerType !== 'touch') setHovered(i);
  };

  return (
    <section
      ref={rootRef}
      className={cx(styles.root, phase === 'hidden' && styles.hidden, phase === 'play' && styles.play, className)}
      style={rootStyle}
      data-tone={activeRow ? activeRow.i % TONE_COUNT : undefined}
      aria-label={ariaLabel}
    >

      <div className={styles.sky} aria-hidden="true" />

      <div className={styles.sheet}>
        <div className={styles.plot} ref={plotRef}>
          <div className={styles.ledger} aria-hidden="true">
            {Array.from({ length: 12 }, (_, m) => (
              <span
                key={m}
                className={cx(
                  styles.col,
                  activeRow && inSeason(activeRow.first, activeRow.last, m + 1) && styles.colOn,
                  nowOn && now === m + 1 && styles.colNow,
                )}
                style={{ '--sr-n': m } as CSSProperties}
              />
            ))}
          </div>

          <div className={styles.ruler} aria-hidden="true">
            {Array.from({ length: 12 }, (_, m) => (
              <span
                key={m}
                className={cx(
                  styles.month,
                  activeRow && inSeason(activeRow.first, activeRow.last, m + 1) && styles.monthOn,
                  nowOn && now === m + 1 && styles.monthHide,
                )}
              >
                <span className={styles.monthFull}>{name(m + 1)}</span>
                <span className={styles.monthInit}>{(name(m + 1) || '').charAt(0)}</span>
              </span>
            ))}
            {nowOn && now !== null && (
              <span className={styles.pin} style={{ '--sr-now': now - 1 } as CSSProperties}>
                <span className={styles.monthFull}>{name(now)}</span>
                <span className={styles.monthInit}>{(name(now) || '').charAt(0)}</span>
              </span>
            )}
          </div>

          <ul className={styles.list}>
            {rows.map((r) => {
              const rowStyle = {
                '--row-color': ROW_COLORS[r.i % ROW_COLORS.length],
                '--sr-i': Math.min(r.i, MAX_STAGGER),
                '--sr-lx': `${r.s * 100}%`,
                '--sr-rx': `${(1 - r.e) * 100}%`,
                '--sr-lw': r.anchorEnd ? `${r.e * 100}%` : `${(1 - r.s) * 100}%`,
              } as CSSProperties;
              const measure = (
                <span
                  className={styles.measure}
                  aria-hidden="true"
                  ref={(n) => {
                    measureRefs.current[r.i] = n;
                  }}
                >
                  <span className={styles.head}>
                    <span className={styles.name}>{r.item.name}</span>
                    {showSeasonRange && <span className={styles.range}>{r.range}</span>}
                  </span>
                  {r.live && nowLabel && <span className={styles.badge}>{nowLabel}</span>}
                </span>
              );
              return (
                <li
                  key={r.i}
                  className={cx(styles.row, active === r.i && styles.rowOn, active !== null && active !== r.i && styles.rowDim)}
                  style={rowStyle}
                >
                  {measure}
                  <button
                    type="button"
                    ref={(n) => {
                      hitRefs.current[r.i] = n;
                    }}
                    className={styles.hit}
                    aria-pressed={pinned === r.i}
                    aria-label={`${r.item.name}: ${r.range}${r.live && nowLabel ? `, ${nowLabel}` : ''}`}
                    onPointerEnter={onEnter(r.i)}
                    onPointerLeave={() => setHovered((h) => (h === r.i ? null : h))}
                    onFocus={(ev) => {
                      let visible = true;
                      try {
                        visible = ev.currentTarget.matches(':focus-visible');
                      } catch {
                        visible = true;
                      }
                      if (visible) setFocused(r.i);
                    }}
                    onBlur={() => setFocused((f) => (f === r.i ? null : f))}
                    onClick={() => setPinned((p) => (p === r.i ? null : r.i))}
                    onKeyDown={onKey(r.i)}
                  >
                    <span className={cx(styles.label, r.anchorEnd && styles.labelEnd)}>
                      <span className={styles.head}>
                        <span className={styles.name}>{r.item.name}</span>
                        {showSeasonRange && <span className={styles.range}>{r.range}</span>}
                      </span>
                      {r.live && nowLabel && <span className={styles.badge}>{nowLabel}</span>}
                    </span>
                    <span className={styles.lane}>
                      {r.segs.map((g) => (
                        <span
                          key={g.a}
                          className={cx(styles.seg, !g.startRound && styles.flatStart, !g.endRound && styles.flatEnd)}
                          style={
                            {
                              '--sr-a': g.a - 1,
                              '--sr-w': g.b - g.a + 1,
                            } as CSSProperties
                          }
                        >
                          <span className={styles.band} />
                          <span className={styles.track}>
                            <span className={styles.curl} />
                          </span>
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
