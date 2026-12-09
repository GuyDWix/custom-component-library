Create a custom element called "Rolling Price Toggle". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: options (label, price, billing period, saving text, included features one per line), currency symbol, accent colour (toggle thumb, focus ring), card colour (the card and the saving notch cut into the price panel, they always match), price panel background: solid colour, gradient or image, edited in the Background panel, font: one font for all the text, set on the whole component, every piece follows it, text colours: price, billing period, saving text, feature text, numbers and toggle labels each have their own colour, toggle track and feature lines colours. Add other settings if they help.

The site owner must be able to select and style each of these separately: toggle bar, toggle options, position counter, price panel, price, billing period, saving notch, feature rows.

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
    features: 'Everyday current account\nRound-up savings pot\nFree cash withdrawals\nCard payments abroad\nMonthly statements',
  },
  {
    label: 'Quarterly',
    price: 39,
    period: 'per quarter',
    saving: 'Save $3 a quarter',
    features: 'Everyday current account\nRound-up savings pot\nCard payments abroad\nFree cash withdrawals\nMonthly statements\nSpending insights',
  },
  {
    label: 'Yearly',
    price: 140,
    period: 'per year',
    saving: 'Save $28 a year',
    features: 'Boosted savings rate\nCard payments abroad\nRound-up savings pot\nEveryday current account\nFree cash withdrawals\nPriority phone support\nSpending insights',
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
    '--rp-c': currency.trim().length * 0.66,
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
          {/* Phones only: invisible stand-in for the notch, so the price always starts below it. */}
          <span className={styles.savingSpacer} aria-hidden="true">
            {opts.map((o, oi) =>
              o.saving ? (
                <span key={`gap-${oi}`} className={`${styles.savingText} ${styles.savingSizer}`}>
                  {o.saving}
                </span>
              ) : null,
            )}
          </span>
          <div className={styles.priceWrap}>
          {/* Invisible copies of every option's price block: the tallest sets a fixed panel height. */}
          {opts.map((o, oi) => (
            <div key={`size-${oi}`} className={`${styles.priceBlock} ${styles.sizer}`} aria-hidden="true">
              <div className={styles.price}>
              <span className={styles.currency}>{currency}</span>
              <span className={styles.digits}>
                {texts[oi].split('').map((ch, ci) => (
                  <span key={ci} className={`${styles.slot} ${/[0-9]/.test(ch) ? styles.slotDigit : styles.slotPunc}`}>
                    <span className={styles.digit}>{ch}</span>
                  </span>
                ))}
              </span>
              <span className={styles.side}>
                <span className={styles.period}>{o.period}</span>
              </span>
              </div>
            </div>
          ))}
          <div className={styles.priceBlock} aria-hidden="true">
          <div className={styles.price}>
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
              <span key={`p${idx}`} className={styles.period}>
                {current.period}
              </span>
            </span>
          </div>
          </div>
          </div>
          <p id={labelId} className={styles.sr} aria-live="polite">
            {`${current.label}: ${currency}${priceText} ${current.period}.${current.saving ? ` ${current.saving}.` : ''}`}
          </p>
        </div>

        {/* The notch cut into the price panel's top-right corner. It sits above the panel, not inside it, so its edge stays clean. */}
        <span className={styles.saving} aria-hidden="true">
          {/* Invisible copies of every option's saving text: the longest sets one fixed notch size, so it never changes. */}
          {opts.map((o, oi) =>
            o.saving ? (
              <span key={`size-${oi}`} className={`${styles.savingText} ${styles.savingSizer}`}>
                {o.saving}
              </span>
            ) : null,
          )}
          {current.saving ? (
            <span key={`s${idx}`} className={`${styles.savingText} ${styles.savingLive}`}>
              {current.saving}
            </span>
          ) : null}
        </span>

        <div className={styles.ledgerWrap}>
        {/* Invisible copies of every option's list: the tallest one sets a fixed height, so the card never changes size. */}
        {lists.map((l, li) => (
          <ul key={`size-${li}`} className={`${styles.ledger} ${styles.sizer}`} aria-hidden="true">
            {l.map((f, i) => (
              <li key={f.key} className={styles.item}>
                <span className={styles.tick}>{pad(i + 1)}</span>
                <span className={styles.text}>{f.text}</span>
              </li>
            ))}
          </ul>
        ))}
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
        </div>
      </section>
    </div>
  );
}
```

```css
/* Soft editorial light: white card, wide soft shadow, soft pastel light behind the price, black pill controls. */

.root {
  --accent: #0c1d66;
  --card: #ffffff;

  container-type: inline-size;
  box-sizing: border-box;
  position: relative;
  isolation: isolate;
  inline-size: 90%;
  margin-inline: auto;
  padding: 0;
  border-radius: 31.7px;
  background: var(--card);
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.04),
    0 30px 80px -30px rgba(0, 0, 0, 0.16);
  color: #0c1d66;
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
  gap: 21.1px;
  padding-block-start: 24.6px;
  padding-inline: 24.6px 35.2px;
}

.track {
  flex: 0 1 calc(var(--rp-opts) * 10.5rem);
  min-inline-size: 0;
  padding: 4.4px;
  border-radius: 879.1px;
  background: #e9edfb;
}

.trackStack {
  border-radius: 24.6px;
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
  border-radius: 879.1px;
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
  border-radius: 21.1px;
  transform: translateY(calc(var(--rp-i) * 100%));
}

.option {
  position: relative;
  z-index: 1;
  appearance: none;
  min-block-size: 42.2px;
  margin: 0;
  padding-block: 8.8px;
  padding-inline: 14.1px;
  border: 0;
  border-radius: 879.1px;
  background: transparent;
  color: #5b6aa3;
  font-family: inherit;
  font-size: 14.1px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.01em;
  text-align: center;
  overflow-wrap: anywhere;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: color 260ms ease;
}

.option:hover {
  color: #0c1d66;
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
  color: #0c1d66;
  font-size: 15px;
  font-weight: 500;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
}

.counterOf {
  color: #5f6da5;
}

/* ---------- Card body ---------- */

.card {
  position: relative;
  padding-block: 14.1px 40.5px;
  padding-inline: 24.6px;
}

/* ---------- Hero: price on soft pastel light ---------- */

.hero {
  position: relative;
  isolation: isolate;
  overflow: clip;
  /* Price size and the gap to the panel's bottom-left corner both scale with the component's width. */
  display: flex;
  align-items: flex-end;
  padding-block: clamp(72px, 11.5cqi, 128px) max(0px, calc(clamp(18px, 2.4cqi, 28px) - 0.08 * min(260px, calc(40cqi / (0.62 * var(--rp-n) + 0.5 + var(--rp-c))))));
  padding-inline: clamp(18px, 2.4cqi, 28px);
  border-radius: 22.9px;
  /* The glow is this panel's own background: one fluid gradient (soft colour points over a
     colour behind them). Select the price panel and change it in the Background panel. */
  background-color: #dde1fc;
  background-image: linear-gradient(180deg, #c1cdfd 0%, #ced6fb 25%, #dde1fc 50%, #e4e5fa 70%, #faf5fb 100%);
}

.price {
  position: relative;
  display: flex;
  inline-size: fit-content;
  max-inline-size: 100%;
  flex-wrap: wrap;
  align-items: stretch;
  column-gap: 0.04em;
  font-size: min(260px, calc(40cqi / (0.62 * var(--rp-n) + 0.5 + var(--rp-c))));
  line-height: 1;
  font-variant-numeric: tabular-nums lining-nums;
  font-feature-settings: 'tnum' 1, 'lnum' 1;
  color: #0c1d66;
}

.currency {
  margin-inline-end: -0.04em;
  font-size: 1em;
  font-weight: 300;
  line-height: 1;
  letter-spacing: -0.04em;
  white-space: pre;
}

.digits {
  display: inline-flex;
  align-items: stretch;
  font-weight: 300;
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
  font-weight: 300;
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
  justify-content: flex-end;
  gap: 12.3px;
  padding-block: calc(min(260px, calc(40cqi / (0.62 * var(--rp-n) + 0.5 + var(--rp-c)))) * 0.12);
  padding-inline-start: 0.2em;
  font-size: 14.1px;
  line-height: 1.2;
  letter-spacing: 0;
}

.saving {
  display: block;
  color: #3f4d8c;
  font-size: 15px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
  text-align: end;
  font-variant-numeric: tabular-nums;
}

.savingText {
  grid-area: 1 / 1;
  display: block;
  position: relative;
  margin-inline-start: -4px;
  text-align: start;
}

.savingLive {
  animation: rp-rise 560ms cubic-bezier(0.2, 0.8, 0.2, 1) 240ms backwards;
}

.savingSizer {
  visibility: hidden;
}

.savingSpacer {
  display: none;
}

.period {
  display: block;
  font-size: 19.4px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: #3f4d8c;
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

.priceWrap {
  display: grid;
  align-items: stretch;
  inline-size: fit-content;
  max-inline-size: 100%;
}

.priceWrap > * {
  grid-area: 1 / 1;
  inline-size: auto;
}

.priceBlock {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 19.4px;
}

.ledgerWrap {
  display: grid;
  align-items: start;
}

.ledgerWrap > * {
  grid-area: 1 / 1;
}

.sizer {
  visibility: hidden;
  pointer-events: none;
}

.ledger {
  position: relative;
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: repeat(var(--rp-rows), auto);
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: start;
  column-gap: 49.3px;
  margin: 0;
  margin-block-start: 8.8px;
  padding: 0;
  padding-inline: 14.1px;
  list-style: none;
}

.item {
  display: flex;
  align-items: baseline;
  gap: 21.1px;
  padding-block: 17.6px;
  border-block-end: 1px solid #dfe4f7;
  color: #0c1d66;
  font-size: 17.6px;
  font-weight: 500;
  line-height: 1.35;
  letter-spacing: -0.02em;
}

.tick {
  flex: none;
  min-inline-size: 19.4px;
  color: #5f6da5;
  font-size: 12.3px;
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

/* ---------- Saving: plain text in a notch cut into the panel's top-right corner ----------
   The notch is the card's own white. Two small corner pieces round the panel's edge around it. */

.saving {
  /* One fixed size: as wide as the longest saving text of any option (small minimum if none). It overlaps the panel by 1px so no edge of the panel shows around it. */
  position: absolute;
  inset-block-start: calc(14.1px - 1px);
  inset-inline-end: calc(24.6px - 1px);
  display: grid;
  inline-size: fit-content;
  min-inline-size: 79.2px;
  max-inline-size: 62%;
  min-block-size: 34.3px;
  padding-block: 7px 7.9px;
  padding-inline: 0 12.3px;
  background: var(--card);
}

.saving::before {
  /* The sloped, rounded left side of the notch. It starts level with the panel's top edge and overlaps the notch by 6px so no seam shows between them. */
  content: '';
  position: absolute;
  inset-block: 1px 0;
  inset-inline-end: calc(100% - 6px);
  inline-size: 51px;
  background: var(--card);
  -webkit-mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 51 40' preserveAspectRatio='none'><path d='M0 0H51V40H34C28 40 25 37.5 22.5 32L14 9C11.5 2.5 8 0 3 0Z'/></svg>") 0 0 / 100% 100% no-repeat;
  mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 51 40' preserveAspectRatio='none'><path d='M0 0H51V40H34C28 40 25 37.5 22.5 32L14 9C11.5 2.5 8 0 3 0Z'/></svg>") 0 0 / 100% 100% no-repeat;
}

.saving::after {
  content: '';
  position: absolute;
  inset-block-start: calc(100% - 1px);
  inset-inline-end: 0;
  inline-size: 12px;
  block-size: 13px;
  background: radial-gradient(circle at 0 100%, transparent 11.5px, var(--card) 12px);
}

/* ---------- Narrow containers ---------- */

@container (max-width: 760px) {
  /* One column: no reserved space for the longest list, so the bottom gap matches the top gap. */
  .sizer.ledger {
    display: none;
  }

  .card {
    padding-block-end: 35px;
  }

  .ledger {
    grid-auto-flow: row;
    grid-template-rows: none;
    grid-template-columns: minmax(0, 1fr);
    margin-block-start: 6px;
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
    padding-block: 14px 35px;
    padding-inline: 14px;
  }

  /* Phones: price at the top-left with its period underneath (below the notch), compact panel. */
  .hero {
    flex-direction: column;
    align-items: flex-start;
    padding-block: 0 28px;
    border-radius: 20px;
  }

  .price {
    font-size: min(36cqi, calc(74cqi / (0.62 * var(--rp-n) + 0.5 + var(--rp-c))));
  }

  .saving {
    inset-block-start: calc(14px - 1px);
    inset-inline-end: calc(14px - 1px);
  }

  /* Takes the notch's height (and wraps like it), so the price sits just below the notch. */
  .savingSpacer {
    display: grid;
    visibility: hidden;
    align-self: flex-start;
    inline-size: fit-content;
    min-inline-size: 90px;
    max-inline-size: calc(62% + 17px);
    min-block-size: 39px;
    margin-block-end: 12px;
    padding-block: 8px 9px;
    padding-inline: 0 14px;
    font-size: 17px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: -0.01em;
    text-align: end;
  }

  .ledger {
    padding-inline: 8px;
  }

  .price {
    row-gap: 16px;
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

  .period {
    font-size: 19px;
  }

  .option {
    font-size: 15px;
    padding-inline: 8px;
    overflow-wrap: break-word;
  }
}

/* Very narrow: everything shrinks a little so it still fits on one line. */
@container (max-width: 340px) {
  .toggleWrap {
    padding-inline: 10px;
    padding-block-start: 10px;
  }

  .track {
    padding: 4px;
  }

  .option {
    min-block-size: 42px;
    font-size: 13px;
    padding-inline: 4px;
    letter-spacing: -0.02em;
  }

  .card {
    padding-inline: 10px;
  }

  .saving {
    inset-block-start: calc(10px - 1px);
    inset-inline-end: calc(10px - 1px);
  }

  .saving,
  .savingSpacer {
    min-inline-size: 0;
    max-inline-size: calc(80% + 17px);
    min-block-size: 34px;
    padding-block: 6px 7px;
    padding-inline: 0 10px;
  }

  .saving .savingText,
  .savingSpacer .savingText {
    font-size: 14px;
    white-space: nowrap;
  }

  .savingSpacer {
    font-size: 14px;
    white-space: nowrap;
  }

  .item {
    gap: 14px;
    font-size: 16px;
    padding-block: 14px;
  }

  .period {
    font-size: 16px;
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
