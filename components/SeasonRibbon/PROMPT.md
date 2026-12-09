Create a custom element called "Season Ribbon". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: items (name, first month, last month), current month marker on or off, season range text next to each name on or off (off by default), month names, in season now label, accessible description for screen readers. Add other settings if they help.

The site owner must be able to select and style each of these separately: sky header, month labels, current month label, item names, season ranges, in season now tags, season ribbons.

```tsx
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
```

```css
.root {
  --font: 'Fredoka', 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;

  position: relative;
  isolation: isolate;
  overflow: clip;
  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  border-radius: 14px;
  color: #1d2430;
  font-family: var(--font);
  font-variant-numeric: tabular-nums;
  background: #f4f4f0;
  box-shadow:
    0 0 0 1px rgba(38, 48, 43, 0.1),
    0 24px 48px -30px rgba(38, 48, 43, 0.35);
}

/* sky band -------------------------------------------------------- */

.sky {
  position: absolute;
  inset-block-start: 0;
  inset-inline: 0;
  block-size: 52px;
  background: #5b8fe0;
  border-block-end: 1px solid rgba(19, 33, 58, 0.25);
  z-index: 1;
  pointer-events: none;
}

.root::selection {
  background: color-mix(in srgb, #5b8fe0 40%, transparent);
  color: #26302b;
}

.sheet {
  position: relative;
  z-index: 1;
  --bar-height: 26px;
  --bar-radius: 4px;
  box-sizing: border-box;
  padding-block: 0 20px;
  padding-inline: 48px;
}

.plot {
  position: relative;
}

/* ledger columns ------------------------------------------------------- */

.ledger {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  pointer-events: none;
  z-index: 0;
}

.col {
  position: relative;
  border-inline-start: 1px dashed rgba(29, 36, 48, 0.16);
  transform-origin: top;
  transition: background-color 0.3s ease;
}

.col:last-child {
  border-inline-end: 1px dashed rgba(29, 36, 48, 0.16);
}

.colOn {
  background-color: color-mix(in srgb, #26302b 7%, transparent);
}

.root[data-tone='0'] .colOn {
  background-color: color-mix(in srgb, #a83f63 7%, transparent);
}

.root[data-tone='1'] .colOn {
  background-color: color-mix(in srgb, #6f8a45 7%, transparent);
}

.root[data-tone='2'] .colOn {
  background-color: color-mix(in srgb, #a87c14 7%, transparent);
}

.root[data-tone='3'] .colOn {
  background-color: color-mix(in srgb, #d9602f 7%, transparent);
}

.root[data-tone='4'] .colOn {
  background-color: color-mix(in srgb, #4c6430 7%, transparent);
}

.colNow::before {
  content: '';
  position: absolute;
  inset: 0;
  background: rgba(19, 33, 58, 0.07);
  transform-origin: top;
}


/* month ruler ---------------------------------------------------------- */

.ruler {
  position: relative;
  z-index: 2;
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  align-items: center;
  block-size: 52px;
  margin-block-end: 22px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #13213a;
  text-align: center;
}

.month {
  display: grid;
  place-items: center;
  block-size: 34px;
  margin-inline: 3px;
  border-radius: 4px;
  transition:
    color 0.3s ease,
    background-color 0.3s ease;
}

.monthOn {
  color: #fff;
}

.monthInit {
  display: none;
}

.pin {
  position: absolute;
  inset-block-start: 9px;
  inset-inline-start: calc(var(--sr-now) / 12 * 100% + 3px);
  inline-size: calc(100% / 12 - 6px);
  block-size: 34px;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  color: #fff;
  font-weight: 700;
  transform-origin: 50% 100%;
}

/* the ruler's own label for this month hides under the marker */
.monthHide {
  color: transparent;
}

/* rows ----------------------------------------------------------------- */

.list {
  position: relative;
  z-index: 1;
  margin: 0;
  padding: 0;
  list-style: none;
}

.row {
  position: relative;
  border-block-end: 1px solid rgba(29, 36, 48, 0.1);
  opacity: 1;
  transition: opacity 0.35s ease;
}

.row:last-child {
  border-block-end: 0;
}

.measure {
  position: absolute;
  inset-block-start: 0;
  inset-inline-start: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding-inline: 1px;
  white-space: nowrap;
  visibility: hidden;
  pointer-events: none;
}

.rowDim {
  opacity: 0.36;
}

.hit {
  appearance: none;
  display: block;
  box-sizing: border-box;
  inline-size: 100%;
  margin: 0;
  padding-block: 18px 22px;
  padding-inline: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: start;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.hit:focus-visible {
  outline: 2px solid #26302b;
  outline-offset: -2px;
  border-radius: 10px;
}

.label {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  row-gap: 6px;
  inline-size: fit-content;
  max-inline-size: var(--sr-lw);
  margin-inline-start: var(--sr-lx);
  margin-block-end: 12px;
  padding-inline: 1px;
}

.labelEnd {
  align-items: flex-end;
  text-align: end;
  margin-inline-start: auto;
  margin-inline-end: var(--sr-rx);
}

.head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 14px;
  row-gap: 4px;
  min-inline-size: 0;
}

.name {
  font-size: clamp(20px, 3cqi, 30px);
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.02em;
  text-wrap: balance;
  overflow-wrap: break-word;
  min-inline-size: 0;
}

.range {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--row-color, #c2557a) 58%, #1a1a1a);
  transition: color 0.3s ease;
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding-block: 3px;
  padding-inline: 8px 9px;
  border-radius: 4px;
  text-transform: uppercase;
  background: color-mix(in srgb, var(--row-color, #c2557a) 16%, #f6eddc);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--row-color, #c2557a) 40%, transparent);
  color: color-mix(in srgb, var(--row-color, #c2557a) 50%, #1a1a1a);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.08em;
}

.badge::before {
  content: '';
  inline-size: 6px;
  block-size: 6px;
  border-radius: 50%;
  background: var(--row-color, #c2557a);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--row-color, #c2557a) 20%, transparent);
  animation: live 1.6s ease-in-out 3;
}

@keyframes live {
  50% {
    box-shadow: 0 0 0 6px color-mix(in srgb, var(--row-color, #c2557a) 0%, transparent);
  }
}

/* the ribbon ----------------------------------------------------------- */

.lane {
  position: relative;
  display: block;
  block-size: var(--bar-height);
}

.seg {
  position: absolute;
  inset-block: 0;
  inset-inline-start: calc(var(--sr-a) / 12 * 100%);
  inline-size: calc(var(--sr-w) / 12 * 100%);
  transition: transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.rowOn .seg {
  transform: translateY(-3px);
}

.band {
  position: absolute;
  inset: 0;
  border-radius: var(--bar-radius);
  overflow: hidden;
  background: var(--row-color, #c2557a);
}

/* month divisions inside each bar */
.band::after {
  content: '';
  position: absolute;
  inset: 0;
  background-image: repeating-linear-gradient(
    90deg,
    transparent 0,
    transparent calc(100% / var(--sr-w) - 1px),
    rgba(255, 255, 255, 0.5) calc(100% / var(--sr-w) - 1px),
    rgba(255, 255, 255, 0.5) calc(100% / var(--sr-w))
  );
}

.flatStart .band {
  border-start-start-radius: 0;
  border-end-start-radius: 0;
}

.flatEnd .band {
  border-start-end-radius: 0;
  border-end-end-radius: 0;
}

.track {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.curl {
  display: none;
}


/* motion --------------------------------------------------------------- */

.hidden .col {
  transform: scaleY(0);
}

.hidden .band {
  clip-path: inset(0 100% 0 0);
}

.hidden .track {
  transform: translateX(-100%);
}

.hidden .label,
.hidden .pin,
.hidden .badge {
  opacity: 0;
}

.hidden .colNow::before {
  transform: scaleY(0);
}

.play .col {
  animation: colDraw 0.7s cubic-bezier(0.2, 0.7, 0.2, 1) both;
  animation-delay: calc(var(--sr-n) * 26ms);
}

.play .label {
  animation: labelIn 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  animation-delay: calc(140ms + var(--sr-i) * 95ms);
}

.play .band {
  animation: unfurl 1s cubic-bezier(0.5, 0.05, 0.2, 1) both;
  animation-delay: calc(240ms + var(--sr-i) * 95ms);
}

.play .track {
  animation: trackIn 1s cubic-bezier(0.5, 0.05, 0.2, 1) both;
  animation-delay: calc(240ms + var(--sr-i) * 95ms);
}

.play .curl {
  animation: curlFade 1s linear both;
  animation-delay: calc(240ms + var(--sr-i) * 95ms);
}

.play .pin {
  animation: pinDrop 0.85s cubic-bezier(0.3, 0, 0.4, 1) both;
  animation-delay: var(--sr-pin);
}

.play .colNow::before {
  animation: washDown 0.8s cubic-bezier(0.3, 0.7, 0.2, 1) both;
  animation-delay: calc(var(--sr-pin) + 420ms);
}



.play .badge {
  animation: labelIn 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  animation-delay: calc(var(--sr-pin) + 700ms + var(--sr-i) * 70ms);
}

@keyframes colDraw {
  from {
    transform: scaleY(0);
  }
  to {
    transform: scaleY(1);
  }
}

@keyframes labelIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes unfurl {
  from {
    clip-path: inset(0 100% 0 0);
  }
  to {
    clip-path: inset(0 0 0 0);
  }
}

@keyframes trackIn {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(0);
  }
}

@keyframes curlFade {
  0% {
    opacity: 0;
  }
  5% {
    opacity: 1;
  }
  84% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

@keyframes pinDrop {
  0% {
    opacity: 0;
    transform: translateY(-24px);
  }
  30% {
    opacity: 1;
  }
  100% {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes washDown {
  from {
    transform: scaleY(0);
  }
  to {
    transform: scaleY(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .seg,
  .col,
  .row,
  .month,
  .range {
    transition-duration: 0.01ms;
  }

  .badge::before {
    animation: none;
  }
}

/* narrow containers: rows stack, compact month initials ---------------- */

@container (max-width: 640px) {
  .sheet {
    padding-block: 0 12px;
    padding-inline: 14px;
  }

  .lane {
    block-size: calc(var(--bar-height) - 4px);
  }

  .band {
    border-radius: calc(var(--bar-radius) - 1px);
  }

  .sky {
    block-size: 44px;
  }

    .ruler {
    block-size: 44px;
    margin-block-end: 18px;
    font-size: 13px;
  }


  .month {
    block-size: 30px;
    margin-inline: 2px;
    border-radius: 4px;
  }

  .pin {
    inset-block-start: 7px;
    inset-inline-start: calc(var(--sr-now) / 12 * 100% + 2px);
    inline-size: calc(100% / 12 - 4px);
    block-size: 30px;
    border-radius: 4px;
  }


  .monthFull {
    display: none;
  }

  .monthInit {
    display: inline;
  }

  .hit {
    padding-block: 12px 16px;
  }

  .label,
  .labelEnd {
    margin-inline: 0;
    max-inline-size: 100%;
    align-items: flex-start;
    text-align: start;
    margin-block-end: 10px;
  }

  .name {
    font-size: 20px;
  }

  .range {
    font-size: 14px;
  }

}
```
