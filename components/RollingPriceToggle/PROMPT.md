Create a custom element called "Rolling Price Toggle". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: options (label, price, billing period, saving text, included features one per line), currency symbol, accent colour (toggle thumb, focus ring), glow: the price panel's own background, one fluid gradient (four colour points and a colour behind them), edited in the Background panel, every other colour (card, price, period, saving tag, feature text, lines, toggle track) is a normal colour on its own element. Add other settings if they help.

```tsx
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import styles from './Component.module.css';

export interface RollingPriceOption {
  label: string;
  price: number;
  period: string;
  saving: string;
  /** One included feature per line. Lines that appear in several options glide to their new place. */
  features: string;
}

export interface RollingPriceToggleProps {
  options?: RollingPriceOption[];
  currency?: string;
  className?: string;
}

export const defaultOptions: RollingPriceOption[] = [
  {
    label: 'Monthly',
    price: 14,
    period: 'per month',
    saving: '',
    features: [
      'Everyday current account',
      'Round-up savings pot',
      'Free cash withdrawals',
      'Card payments abroad',
      'Monthly statements',
    ].join('\n'),
  },
  {
    label: 'Quarterly',
    price: 39,
    period: 'per quarter',
    saving: 'Save $3 a quarter',
    features: [
      'Everyday current account',
      'Round-up savings pot',
      'Card payments abroad',
      'Free cash withdrawals',
      'Monthly statements',
      'Spending insights',
    ].join('\n'),
  },
  {
    label: 'Yearly',
    price: 140,
    period: 'per year',
    saving: 'Save $28 a year',
    features: [
      'Boosted savings rate',
      'Card payments abroad',
      'Round-up savings pot',
      'Everyday current account',
      'Free cash withdrawals',
      'Priority phone support',
      'Spending insights',
    ].join('\n'),
  },
];

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Ghost extends Rect {
  key: string;
  text: string;
  num: string;
}
interface Pending {
  rects: Map<string, Rect>;
  height: number;
}
interface Slot {
  ch: string | null;
  r: number;
}

const SPRING_EASE = 'cubic-bezier(.22, 1.12, .36, 1)';
const SETTLE_EASE = 'cubic-bezier(.2, .8, .2, 1)';

const parseFeatures = (text: string) =>
  text
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter(Boolean);

const keyed = (list: string[]) => {
  const seen = new Map<string, number>();
  return list.map((text) => {
    const n = seen.get(text) ?? 0;
    seen.set(text, n + 1);
    return { key: `${text}#${n}`, text };
  });
};

const cleanPrice = (v: number) => (Number.isFinite(v) ? Math.round(Math.abs(v) * 100) / 100 : 0);

const formatPrice = (v: number, decimals: number) =>
  cleanPrice(v).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const pad = (n: number) => String(n).padStart(2, '0');

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const HELP = 'Use the left and right arrow keys to switch between options. The price and included features update.';

export default function RollingPriceToggle({
  options = defaultOptions,
  currency = '$',
  className,
}: RollingPriceToggleProps) {
  const opts = options.length > 0 ? options : defaultOptions;
  const [sel, setSel] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const uid = useId();

  const idx = Math.min(sel, opts.length - 1);
  const current = opts[idx];

  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const pending = useRef<Pending | null>(null);
  const ghostTimer = useRef(0);
  const heightTimer = useRef(0);

  const lists = useMemo(() => opts.map((o) => keyed(parseFeatures(o.features))), [opts]);
  const decimals = useMemo(() => (opts.some((o) => !Number.isInteger(cleanPrice(o.price))) ? 2 : 0), [opts]);
  const texts = useMemo(() => opts.map((o) => formatPrice(o.price, decimals)), [opts, decimals]);
  const maxLen = useMemo(() => Math.max(...texts.map((t) => t.length)), [texts]);
  const widthUnits = useMemo(
    () => Math.max(...texts.map((t) => t.replace(/[^0-9]/g, '').length + 0.4 * t.replace(/[0-9]/g, '').length)),
    [texts],
  );

  const priceText = texts[idx];
  const slots: Slot[] = [];
  for (let r = maxLen - 1; r >= 0; r--) {
    slots.push({ ch: priceText[priceText.length - 1 - r] ?? null, r });
  }

  const feats = lists[idx];
  const maxFeatures = Math.max(...lists.map((l) => l.length), 1);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(ghostTimer.current);
      window.clearTimeout(heightTimer.current);
    },
    [],
  );

  const capture = useCallback(
    (next: number) => {
      const ul = listRef.current;
      if (!ul) return;
      const base = ul.getBoundingClientRect();
      const rects = new Map<string, Rect>();
      itemRefs.current.forEach((el, key) => {
        const r = el.getBoundingClientRect();
        rects.set(key, { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height });
      });
      const nextKeys = new Set(lists[next].map((i) => i.key));
      const gone: Ghost[] = [];
      lists[idx].forEach((i, n) => {
        const rect = rects.get(i.key);
        if (rect && !nextKeys.has(i.key)) gone.push({ key: i.key, text: i.text, num: pad(n + 1), ...rect });
      });
      pending.current = { rects, height: ul.offsetHeight };
      setGhosts(gone);
      window.clearTimeout(ghostTimer.current);
      ghostTimer.current = window.setTimeout(() => setGhosts([]), 420);
    },
    [lists, idx],
  );

  const select = (next: number, focus = false) => {
    if (focus) btnRefs.current[next]?.focus();
    if (next === idx) return;
    if (!reduced) capture(next);
    setSel(next);
  };

  // Glide shared features to their new places, fade new ones in, and ease the list height.
  useEffect(() => {
    const pend = pending.current;
    if (!pend) return;
    pending.current = null;
    const ul = listRef.current;
    if (!ul) return;
    const els = itemRefs.current;
    els.forEach((el) => {
      if (typeof el.getAnimations === 'function') el.getAnimations().forEach((a) => a.cancel());
    });

    window.clearTimeout(heightTimer.current);
    ul.style.transition = 'none';
    ul.style.height = '';
    const natural = ul.offsetHeight;
    if (Math.abs(natural - pend.height) > 1) {
      ul.style.height = `${pend.height}px`;
      void ul.offsetHeight;
      ul.style.transition = 'height 560ms cubic-bezier(.22, 1, .36, 1)';
      ul.style.height = `${natural}px`;
      heightTimer.current = window.setTimeout(() => {
        ul.style.transition = '';
        ul.style.height = '';
      }, 620);
    } else {
      ul.style.transition = '';
    }

    if (typeof Element === 'undefined' || typeof Element.prototype.animate !== 'function') return;
    const base = ul.getBoundingClientRect();
    let fresh = 0;
    lists[idx].forEach((item, i) => {
      const el = els.get(item.key);
      if (!el) return;
      const old = pend.rects.get(item.key);
      if (old) {
        const r = el.getBoundingClientRect();
        const dx = old.x - (r.left - base.left);
        const dy = old.y - (r.top - base.top);
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          el.animate(
            [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0px, 0px)' }],
            { duration: 700, delay: i * 26, easing: SPRING_EASE, fill: 'backwards' },
          );
        }
      } else {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(20px)' },
            { opacity: 1, transform: 'translateY(0px)' },
          ],
          { duration: 520, delay: 160 + fresh * 60, easing: SETTLE_EASE, fill: 'backwards' },
        );
        fresh += 1;
      }
    });
  }, [idx, lists]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = opts.length;
    let next = idx;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % n;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    else return;
    e.preventDefault();
    select(next, true);
  };

  const rootStyle = {
    '--rp-n': widthUnits,
    '--rp-opts': opts.length,
    '--rp-i': idx,
    '--rp-rows': Math.ceil(maxFeatures / 2),
  } as CSSProperties;

  const labelId = `${uid}-label`;
  const listId = `${uid}-list`;
  const stack = opts.length > 3;

  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')} style={rootStyle}>
      <div className={styles.toggleWrap}>
        <div
          className={`${styles.track} ${stack ? styles.trackStack : ''}`}
          role="radiogroup"
          aria-label="Billing option"
          aria-description={HELP}
          onKeyDown={onKeyDown}
        >
          <div className={`${styles.rail} ${stack ? styles.railStack : ''}`}>
            <span className={`${styles.thumb} ${stack ? styles.thumbStack : ''}`} aria-hidden="true" />
            {opts.map((o, i) => (
              <button
                key={i}
                ref={(el) => {
                  btnRefs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={i === idx}
                tabIndex={i === idx ? 0 : -1}
                className={`${styles.option} ${i === idx ? styles.optionOn : ''}`}
                onClick={() => select(i)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <span className={styles.counter} aria-hidden="true">
          {pad(idx + 1)} <span className={styles.counterOf}>/ {pad(opts.length)}</span>
        </span>
      </div>

      <section className={styles.card} aria-labelledby={labelId}>
        <div className={styles.hero}>
          <span className={styles.grain} aria-hidden="true" />
          <div className={styles.price} aria-hidden="true">
            <span className={styles.currency}>{currency}</span>
            <span className={styles.digits}>
              {slots.map((s) => {
                const isDigit = s.ch !== null && /[0-9]/.test(s.ch);
                const gone = s.ch === null;
                const cls = [
                  styles.slot,
                  isDigit || gone ? styles.slotDigit : styles.slotPunc,
                  gone ? styles.slotGone : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                const d = isDigit ? Number(s.ch) : 0;
                return (
                  <span key={s.r} className={cls}>
                    {isDigit || gone ? (
                      <span className={styles.window}>
                        <span className={styles.strip} style={{ '--rp-d': d, '--rp-r': s.r } as CSSProperties}>
                          {DIGITS.map((n) => (
                            <span key={n} className={styles.digit}>
                              {n}
                            </span>
                          ))}
                        </span>
                      </span>
                    ) : (
                      <span className={styles.punc}>{s.ch}</span>
                    )}
                  </span>
                );
              })}
            </span>
            <span className={styles.side}>
              {current.saving ? (
                <span key={`s${idx}`} className={styles.saving}>
                  {current.saving}
                </span>
              ) : (
                <span className={styles.savingGap} />
              )}
              <span key={`p${idx}`} className={styles.period}>
                {current.period}
              </span>
            </span>
          </div>
          <p id={labelId} className={styles.sr} aria-live="polite">
            {`${current.label}: ${currency}${priceText} ${current.period}.${current.saving ? ` ${current.saving}.` : ''}`}
          </p>
        </div>

        <ul ref={listRef} id={listId} className={styles.ledger} aria-label={`Included with ${current.label}`}>
          {feats.map((f, i) => (
            <li
              key={f.key}
              ref={(el) => {
                if (el) itemRefs.current.set(f.key, el);
                else itemRefs.current.delete(f.key);
              }}
              className={styles.item}
            >
              <span className={styles.tick} aria-hidden="true">
                {pad(i + 1)}
              </span>
              <span className={styles.text}>{f.text}</span>
            </li>
          ))}
          {ghosts.map((g) => (
            <li
              key={`g-${g.key}`}
              className={`${styles.item} ${styles.ghost}`}
              aria-hidden="true"
              style={{ insetBlockStart: g.y, insetInlineStart: g.x, inlineSize: g.w, blockSize: g.h }}
            >
              <span className={styles.tick}>{g.num}</span>
              <span className={styles.text}>{g.text}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
```

```css
/* Soft editorial light: white card, wide soft shadow, grainy pastel light behind the price, black pill controls. */

.root {
  --accent: #111111;

  container-type: inline-size;
  box-sizing: border-box;
  position: relative;
  isolation: isolate;
  inline-size: 100%;
  padding: 0;
  border-radius: 36px;
  background: #ffffff;
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.04),
    0 30px 80px -30px rgba(0, 0, 0, 0.16);
  color: #111111;
  font-family: 'Inter', 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  accent-color: var(--accent);
}

.root *,
.root *::before,
.root *::after {
  box-sizing: border-box;
}

.root ::selection {
  background: var(--accent);
  color: #ffffff;
}

/* ---------- Top bar: toggle left, position counter right ---------- */

.toggleWrap {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding-block-start: 28px;
  padding-inline: 28px 40px;
}

.track {
  flex: 0 1 calc(var(--rp-opts) * 10.5rem);
  min-inline-size: 0;
  padding: 5px;
  border-radius: 999px;
  background: #f0f0f0;
}

.trackStack {
  border-radius: 28px;
}

.rail {
  position: relative;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
}

.railStack {
  grid-auto-flow: row;
  grid-auto-columns: auto;
  grid-auto-rows: 1fr;
}

.thumb {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  inline-size: calc(100% / var(--rp-opts));
  border-radius: 999px;
  background: var(--accent);
  box-shadow: 0 6px 16px -8px rgba(0, 0, 0, 0.45);
  transform: translateX(calc(var(--rp-i) * 100%));
  transition: transform 620ms cubic-bezier(0.34, 1.32, 0.5, 1);
  pointer-events: none;
}

.thumbStack {
  inset-block: auto;
  inset-block-start: 0;
  inline-size: 100%;
  block-size: calc(100% / var(--rp-opts));
  border-radius: 24px;
  transform: translateY(calc(var(--rp-i) * 100%));
}

.option {
  position: relative;
  z-index: 1;
  appearance: none;
  min-block-size: 48px;
  margin: 0;
  padding-block: 10px;
  padding-inline: 16px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #5c5c5c;
  font: 500 16px/1.2 'Inter', 'Helvetica Neue', system-ui, sans-serif;
  letter-spacing: -0.01em;
  text-align: center;
  overflow-wrap: anywhere;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: color 260ms ease;
}

.option:hover {
  color: #111111;
}

.optionOn,
.optionOn:hover {
  color: #ffffff;
}

.option:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.counter {
  flex: none;
  color: #111111;
  font-size: 17px;
  font-weight: 500;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
}

.counterOf {
  color: #767676;
}

/* ---------- Card body ---------- */

.card {
  position: relative;
  padding-block: 20px 36px;
  padding-inline: 28px;
}

/* ---------- Hero: price on grainy pastel light ---------- */

.hero {
  position: relative;
  isolation: isolate;
  overflow: clip;
  padding-block: 64px 56px;
  padding-inline: 44px;
  border-radius: 26px;
  /* The glow is this panel's own background: one fluid gradient (soft colour points over a
     colour behind them). Select the price panel and change it in the Background panel. */
  background-color: #f3f1ef;
  background-image:
    radial-gradient(at 8% 42%, #68b2f0 0px, transparent 45%),
    radial-gradient(at 34% 34%, #a88ce8 0px, transparent 42%),
    radial-gradient(at 80% 40%, #ff7078 0px, transparent 48%),
    radial-gradient(at 70% 100%, #ffba6e 0px, transparent 46%);
}

.grain {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.grain {
  z-index: -1;
  opacity: 0.55;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.1 -0.2'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
  mix-blend-mode: soft-light;
}

.price {
  position: relative;
  display: flex;
  inline-size: fit-content;
  max-inline-size: 100%;
  flex-wrap: wrap;
  align-items: stretch;
  column-gap: 0.12em;
  font-size: min(260px, calc(52cqi / (0.62 * var(--rp-n) + 0.5)));
  line-height: 1;
  font-family: 'Inter', 'Helvetica Neue', system-ui, sans-serif;
  font-variant-numeric: tabular-nums lining-nums;
  font-feature-settings: 'tnum' 1, 'lnum' 1;
  color: #111111;
}

.currency {
  align-self: flex-start;
  margin-block-start: 0.1em;
  font-size: 0.3em;
  font-weight: 500;
  line-height: 1;
  color: #111111;
  letter-spacing: -0.03em;
}

.digits {
  display: inline-flex;
  align-items: stretch;
  font-weight: 600;
  letter-spacing: -0.06em;
}

.slot {
  display: block;
  flex: none;
  text-align: center;
  overflow: hidden;
  transition:
    inline-size 700ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 420ms ease;
}

.slotDigit {
  inline-size: 0.6em;
}

.slotPunc {
  inline-size: 0.24em;
}

.slotGone {
  inline-size: 0;
  opacity: 0;
}

.punc {
  display: block;
  block-size: 1em;
  font-weight: 600;
}

.window {
  display: block;
  block-size: 1em;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 12%, #000 88%, transparent 100%);
  mask-image: linear-gradient(to bottom, transparent 0, #000 12%, #000 88%, transparent 100%);
}

.strip {
  display: block;
  transform: translateY(calc(var(--rp-d) * -10%));
  transition: transform 1050ms cubic-bezier(0.16, 1, 0.3, 1);
  transition-delay: calc(var(--rp-r) * 70ms);
  will-change: transform;
}

.digit {
  display: block;
  block-size: 1em;
  line-height: 1;
  text-align: center;
}

.side {
  flex: 0 1 auto;
  min-inline-size: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding-block: calc(min(260px, calc(52cqi / (0.62 * var(--rp-n) + 0.5))) * 0.12);
  padding-inline-start: 0.2em;
  font-size: 16px;
  line-height: 1.2;
  letter-spacing: 0;
}

.saving {
  display: inline-block;
  max-inline-size: 100%;
  padding-block: 9px;
  padding-inline: 18px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  color: #111111;
  font-size: 17px;
  font-weight: 500;
  line-height: 1.25;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  animation: rp-rise 560ms cubic-bezier(0.2, 0.8, 0.2, 1) 240ms backwards;
}

.savingGap {
  display: block;
}

.period {
  display: block;
  font-size: 22px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: #3d3d3d;
  animation: rp-rise 560ms cubic-bezier(0.2, 0.8, 0.2, 1) 180ms backwards;
}

@keyframes rp-rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* ---------- Feature list ---------- */

.ledger {
  position: relative;
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: repeat(var(--rp-rows), auto);
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: start;
  column-gap: 56px;
  margin: 0;
  margin-block-start: 28px;
  padding: 0;
  padding-inline: 16px;
  list-style: none;
}

.item {
  display: flex;
  align-items: baseline;
  gap: 24px;
  padding-block: 20px;
  border-block-end: 1px solid #ececec;
  color: #111111;
  font-size: 20px;
  font-weight: 500;
  line-height: 1.35;
  letter-spacing: -0.02em;
}

.tick {
  flex: none;
  min-inline-size: 22px;
  color: #767676;
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
}

.text {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.ghost {
  position: absolute;
  margin: 0;
  pointer-events: none;
  animation: rp-ghost 300ms cubic-bezier(0.4, 0, 1, 1) forwards;
}

@keyframes rp-ghost {
  from {
    opacity: 1;
    transform: translateY(0);
  }
  to {
    opacity: 0;
    transform: translateY(-10px);
  }
}

.sr {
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

/* ---------- Narrow containers ---------- */

@container (max-width: 760px) {
  .ledger {
    grid-auto-flow: row;
    grid-template-rows: none;
    grid-template-columns: minmax(0, 1fr);
    margin-block-start: 20px;
  }

  .item {
    gap: 20px;
    font-size: 18px;
    padding-block: 17px;
  }
}

@container (max-width: 600px) {
  .root {
    border-radius: 28px;
  }

  .toggleWrap {
    padding-block-start: 14px;
    padding-inline: 14px;
  }

  .track {
    flex-basis: 100%;
  }

  .counter {
    display: none;
  }

  .card {
    padding-block: 14px 16px;
    padding-inline: 14px;
  }

  .hero {
    padding-block: 40px 28px;
    padding-inline: 22px;
    border-radius: 20px;
  }

  .ledger {
    padding-inline: 8px;
  }

  .price {
    row-gap: 16px;
    font-size: min(36cqi, calc(74cqi / (0.62 * var(--rp-n) + 0.5)));
  }

  .side {
    flex: 1 1 100%;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-start;
    gap: 10px 16px;
    padding-block: 0;
    padding-inline-start: 0;
  }

  .saving {
    font-size: 16px;
  }

  .period {
    font-size: 19px;
  }

  .option {
    font-size: 15px;
    padding-inline: 8px;
    overflow-wrap: break-word;
  }
}

/* wide-but-stacked options keep the horizontal rail; only narrow containers stack */
@container (min-width: 601px) {
  .trackStack {
    border-radius: 999px;
  }

  .railStack {
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
  }

  .thumbStack {
    inset-block: 0;
    block-size: auto;
    inline-size: calc(100% / var(--rp-opts));
    border-radius: 999px;
    transform: translateX(calc(var(--rp-i) * 100%));
  }
}

/* ---------- Reduced motion: instant, still composed ---------- */

@media (prefers-reduced-motion: reduce) {
  .thumb,
  .thumbStack,
  .strip,
  .slot,
  .option {
    transition: none;
  }

  .strip {
    transition-delay: 0s;
  }

  .saving,
  .period,
  .ghost {
    animation: none;
  }

  .ghost {
    display: none;
  }
}
```
