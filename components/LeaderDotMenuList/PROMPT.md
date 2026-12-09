Create a custom element called "Leader Dot Menu List". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: big title, name in the oval badge, note on the left (e.g. open days), note on the right (e.g. hours), dishes (name, price, description), currency symbol, footer details (address, phone, website). Add other settings if they help.

The site owner must be able to select and style each of these separately: big title, oval name badge, side notes, dish names, leader dots, prices, dish descriptions, footer details.

```tsx
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import styles from './Component.module.css';

export interface LeaderDotMenuItem {
  name: string;
  price?: string;
  description?: string;
}

export interface LeaderDotMenuFooterItem {
  text: string;
}

export interface LeaderDotMenuListProps {
  heading?: string;
  badge?: string;
  leftNote?: string;
  rightNote?: string;
  items?: LeaderDotMenuItem[];
  currencySymbol?: string;
  footerItems?: LeaderDotMenuFooterItem[];
  className?: string;
}

export const defaultItems: LeaderDotMenuItem[] = [
  { name: 'Smoked mackerel toast', price: '11', description: 'Whipped horseradish, pickled cucumber and dill on rye.' },
  { name: 'Tuna crudo', price: '15', description: 'Blood orange, chili oil, toasted sesame and sea salt.' },
  { name: 'Fried calamari', price: '13', description: 'Light semolina crust, charred lemon and garlic yogurt.' },
  { name: 'Scallop skewers', price: '17', description: 'Grilled over charcoal with brown butter and capers.' },
  { name: 'Shrimp tacos', price: '12', description: 'Corn tortillas, mango salsa, lime crema and cilantro.' },
  { name: 'Seaweed fries', price: '7', description: 'Hand-cut potatoes, nori salt and spicy mayo.' },
];

export const defaultFooterItems: LeaderDotMenuFooterItem[] = [
  { text: '8 Wharf Street, Monterey' },
  { text: '(831) 555-0147' },
  { text: 'harbortable.com' },
];


export default function LeaderDotMenuList({
  heading = 'Menu',
  badge = 'Harbor Table',
  leftNote = 'Open every day',
  rightNote = 'Noon - 10 pm',
  items = defaultItems,
  currencySymbol = '$',
  footerItems = defaultFooterItems,
  className,
}: LeaderDotMenuListProps) {
  const [open, setOpen] = useState<number | null>(0);
  const [reduced, setReduced] = useState(false);
  const uid = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const last = items.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: i === last ? 0 : i + 1,
      ArrowUp: i === 0 ? last : i - 1,
      Home: 0,
      End: last,
    };
    const next = moves[e.key];
    if (next === undefined) return;
    e.preventDefault();
    buttons.current[next]?.focus();
  };

  const formatPrice = (price?: string) => (price ? `${currencySymbol}${price}` : '');
  // Scale the big title so short words fill the width and long ones still fit.
  const long = heading.length > 10;
  const fit = Math.min(27, 112 / Math.max(heading.length, 1));
  const footer = footerItems.filter((f) => f.text);

  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')}>
      <div className={styles.sheet}>
        <header className={styles.header}>
          {heading && (
            <h2
              className={[styles.heading, long ? styles.headingLong : ''].filter(Boolean).join(' ')}
              style={long ? undefined : { fontSize: `clamp(34px, ${fit}cqi, 230px)` }}
            >
              {heading}
            </h2>
          )}
          {(leftNote || badge || rightNote) && (
            <div className={[styles.infoRow, long ? styles.infoRowLoose : ''].filter(Boolean).join(' ')}>
              <p className={styles.note}>{leftNote}</p>
              {badge ? <p className={styles.badge}>{badge}</p> : <span />}
              <p className={styles.noteEnd}>{rightNote}</p>
            </div>
          )}
        </header>

        <section className={styles.section}>
          <ul className={styles.list}>
            {items.map((item, i) => {
              const isOpen = reduced || open === i;
              const nameId = `${uid}-n${i}`;
              const panelId = `${uid}-p${i}`;
              const price = formatPrice(item.price);
              const hasDescription = Boolean(item.description);
              const line = (
                <>
                  <span id={nameId} className={styles.name}>
                    {item.name}
                  </span>
                  <span className={styles.leader} aria-hidden="true">
                    <span className={styles.leaderFill} />
                  </span>
                  {price && <span className={styles.price}>{price}</span>}
                </>
              );

              return (
                <li
                  key={i}
                  className={[styles.item, isOpen && !reduced ? styles.itemOpen : ''].filter(Boolean).join(' ')}
                >
                  {hasDescription && !reduced ? (
                    <button
                      ref={(el) => {
                        buttons.current[i] = el;
                      }}
                      type="button"
                      className={styles.row}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      aria-description="Shows the description. Arrow keys move between dishes."
                      onClick={() => setOpen(isOpen ? null : i)}
                      onKeyDown={(e) => onKeyDown(e, i)}
                    >
                      {line}
                    </button>
                  ) : (
                    <div className={styles.rowStatic}>{line}</div>
                  )}

                  {hasDescription && (
                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={nameId}
                      className={[styles.panel, isOpen ? styles.panelOpen : ''].filter(Boolean).join(' ')}
                      aria-hidden={!isOpen}
                    >
                      <div className={styles.panelInner}>
                        <p className={styles.description}>{item.description}</p>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {footer.length > 0 && (
        <footer className={styles.footer}>
          <ul className={styles.footerList}>
            {footer.map((f, i) => (
              <li key={i} className={styles.footerItem}>
                {f.text}
              </li>
            ))}
          </ul>
        </footer>
      )}
    </div>
  );
}
```

```css
.root {
  --main: #1b4fa6;

  position: relative;
  overflow: clip;
  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  background: #ebebe8;
  color: var(--main);
  font-family: 'Montserrat', 'Helvetica Neue', Arial, sans-serif;
  box-shadow:
    0 1px 2px color-mix(in srgb, #0d1f40 10%, transparent),
    0 24px 48px -28px color-mix(in srgb, #0d1f40 35%, transparent);
}

.root ::selection {
  background: var(--main);
  color: #ebebe8;
}

.sheet {
  padding-block: 22px 26px;
  padding-inline: 20px;
}

/* ---------- header: giant title + oval name badge ---------- */

.header {
  display: grid;
  justify-items: center;
}

.heading {
  margin: 0;
  max-inline-size: 100%;
  font-weight: 900;
  line-height: 0.82;
  letter-spacing: -0.035em;
  text-align: center;
  text-transform: uppercase;
  overflow-wrap: anywhere;
  hyphens: auto;
  animation: ldmRise 900ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.headingLong {
  font-size: clamp(26px, 7.5cqi, 60px);
  font-weight: 800;
  line-height: 0.95;
  letter-spacing: -0.02em;
  text-wrap: balance;
}

@keyframes ldmRise {
  from {
    transform: translateY(14px);
  }
  to {
    transform: none;
  }
}

.infoRow {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  grid-template-areas:
    'badge badge'
    'left right';
  align-items: center;
  gap: 14px 16px;
  inline-size: 100%;
  margin-block-start: -18px;
}

.infoRowLoose {
  margin-block-start: 18px;
}

.note {
  grid-area: left;
}

.noteEnd {
  grid-area: right;
}

.note,
.noteEnd {
  margin: 0;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.35;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  overflow-wrap: anywhere;
  align-self: end;
}

.noteEnd {
  text-align: end;
}

.badge {
  grid-area: badge;
  justify-self: center;
  max-inline-size: 13em;
  margin: 0;
  padding-block: 12px;
  padding-inline: 22px;
  border: 2px solid var(--main);
  border-radius: 50%;
  background: #ebebe8;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: 0.02em;
  text-align: center;
  text-transform: uppercase;
  overflow-wrap: anywhere;
  animation: ldmPop 800ms cubic-bezier(0.34, 1.4, 0.64, 1) 250ms both;
}

@keyframes ldmPop {
  from {
    transform: scale(0.85) rotate(-6deg);
  }
  to {
    transform: none;
  }
}

/* ---------- section ---------- */

.section {
  padding-block-start: 30px;
}

.list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  margin: 0;
  padding: 0;
  list-style: none;
}

.item {
  position: relative;
}

.row,
.rowStatic {
  box-sizing: border-box;
  display: flex;
  align-items: baseline;
  align-items: last baseline;
  inline-size: 100%;
  min-block-size: 44px;
  padding-block: 8px 4px;
  padding-inline: 0;
  margin: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
}

.row {
  cursor: pointer;
  border-radius: 2px;
  -webkit-tap-highlight-color: transparent;
}

.row:focus-visible {
  outline: 2px solid var(--main);
  outline-offset: 4px;
}

.name {
  flex: 0 1 auto;
  min-inline-size: 0;
  font-size: 17px;
  font-weight: 400;
  line-height: 1.3;
  hyphens: auto;
  overflow-wrap: anywhere;
  transition: font-weight 300ms ease;
}

.leader {
  position: relative;
  flex: 1 1 20px;
  min-inline-size: 20px;
  block-size: 4px;
  margin-inline: 10px;
  background: radial-gradient(circle, color-mix(in srgb, var(--main) 35%, #ebebe8) 1px, transparent 1.4px) right center / 7px 4px repeat-x;
}

.leaderFill {
  position: absolute;
  inset-block: 1.5px;
  inset-inline: 0;
  background: var(--main);
  clip-path: inset(0 100% 0 0);
  transition: clip-path 620ms cubic-bezier(0.65, 0, 0.35, 1);
}

.price {
  flex: none;
  max-inline-size: 45%;
  font-size: 17px;
  font-weight: 400;
  font-variant-numeric: lining-nums tabular-nums;
  line-height: 1.3;
  text-align: end;
  overflow-wrap: anywhere;
  transition: font-weight 300ms ease 120ms;
}

.item:hover :is(.name, .price),
.item:focus-within :is(.name, .price),
.itemOpen :is(.name, .price) {
  font-weight: 600;
}

.item:hover .leaderFill,
.item:focus-within .leaderFill,
.itemOpen .leaderFill {
  clip-path: inset(0 0 0 0);
}

.panel {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 460ms cubic-bezier(0.22, 1, 0.36, 1);
}

.panelOpen {
  grid-template-rows: 1fr;
}

.panelInner {
  min-block-size: 0;
  overflow: hidden;
}

.description {
  max-inline-size: 52ch;
  margin: 0;
  padding-block: 0 10px;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.5;
  color: color-mix(in srgb, var(--main) 85%, #0d1f40);
  overflow-wrap: anywhere;
  opacity: 0;
  transform: translateY(-5px);
  transition:
    opacity 340ms cubic-bezier(0.22, 1, 0.36, 1) 90ms,
    transform 460ms cubic-bezier(0.22, 1, 0.36, 1);
}

.panelOpen .description {
  opacity: 1;
  transform: translateY(0);
}

/* ---------- footer: small print ---------- */

.footer {
  padding-block: 0 24px;
  padding-inline: 20px;
  text-align: center;
}

.footerList {
  display: grid;
  justify-items: center;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.footerItem {
  min-inline-size: 0;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  overflow-wrap: anywhere;
}

/* ---------- wider containers ---------- */

@container (min-width: 560px) {
  .sheet,
  .footer {
    padding-inline: 44px;
  }

  .sheet {
    padding-block: 36px 30px;
  }

  .footer {
    padding-block-end: 36px;
  }

  .footerList {
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    justify-items: stretch;
    align-items: start;
    gap: 24px;
  }

  .footerItem:first-child {
    text-align: start;
  }

  .footerItem:last-child {
    text-align: end;
  }

  .footerItem:only-child {
    text-align: center;
  }

  .infoRow {
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    grid-template-areas: 'left badge right';
    margin-block-start: -22px;
  }

  .infoRowLoose {
    margin-block-start: 22px;
  }

  .note,
  .noteEnd {
    font-size: 14px;
  }

  .badge {
    padding-block: 16px;
    padding-inline: 34px;
    font-size: 17px;
  }

  .section {
    padding-block-start: 40px;
  }

  .name,
  .price {
    font-size: 20px;
  }

  .description {
    font-size: 15px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .heading,
  .badge {
    animation: none;
  }

  .name,
  .leaderFill,
  .price,
  .panel,
  .description {
    transition: none;
  }
}
```
