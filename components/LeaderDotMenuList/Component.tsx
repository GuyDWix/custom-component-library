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
