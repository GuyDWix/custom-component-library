import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import styles from './Component.module.css';

/** One panel. */
export interface PanelAccordionItem {
  /** Name shown along the closed panel and as the large title when open. */
  title: string;
  /** A sentence or two shown when the panel is open. */
  detail?: string;
  /** Short label in the corner of the open panel, such as a place or a year. */
  tag?: string;
  /** Photo that fills the panel. */
  image?: string;
  /** Description of the photo for screen readers. */
  imageAlt?: string;
  /** Where the button goes. Leave empty to hide the button. */
  href?: string;
}

export interface PanelAccordionProps {
  /** The panels, three to six work best. */
  items?: PanelAccordionItem[];
  /** Words on the button inside the open panel. */
  linkLabel?: string;
  /** What opens a panel. */
  openTrigger?: 'click' | 'hover';
  /** How tall the row of panels is. */
  size?: 'compact' | 'regular' | 'tall';
  className?: string;
}

const U = 'https://images.unsplash.com/photo-';
const Q = '?w=1400&h=1100&fit=crop';

const DEFAULT_ITEMS: PanelAccordionItem[] = [
  { title: 'Casa Ombra', tag: 'Comporta, 2025', detail: 'A low concrete house that keeps the afternoon out. Every room opens onto the same strip of shade.', href: '#casa-ombra', image: `${U}1600585154340-be6161a56a0c${Q}`, imageAlt: 'A modern house with a lit terrace at dusk' },
  { title: 'The Quiet Stair', tag: 'Antwerp, 2024', detail: 'A townhouse rebuilt around one oak staircase, so the family passes each other all day long.', href: '#quiet-stair', image: `${U}1600607687644-c7171b42498f${Q}`, imageAlt: 'A bright bedroom with a low bed' },
  { title: 'Pavilion No. 4', tag: 'Hudson Valley, 2024', detail: 'Glass on three sides and a roof that floats. Built for a painter who wanted north light and nothing else.', href: '#pavilion-4', image: `${U}1600566753190-17f0baa2a6c3${Q}`, imageAlt: 'A flat-roofed house with dark timber cladding' },
  { title: 'Lantern House', tag: 'Kyoto, 2023', detail: 'At night the timber screens glow from inside, and the whole street borrows the light.', href: '#lantern-house', image: `${U}1600585154526-990dced4db0d${Q}`, imageAlt: 'A house facade glowing at night' },
  { title: 'Atelier Nord', tag: 'Oslo, 2023', detail: 'A studio kitchen for twelve, planned around one very long table and one very good oven.', href: '#atelier-nord', image: `${U}1600607687920-4e2a09cf159d${Q}`, imageAlt: 'An open kitchen with pale timber' },
];

const GROW = 6;

export default function PanelAccordion({
  items = DEFAULT_ITEMS,
  linkLabel = 'View the project',
  openTrigger = 'click',
  size = 'regular',
  className,
}: PanelAccordionProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(false);

  const list = items.filter((it) => it && it.title);
  const count = Math.max(1, list.length);
  const open = Math.min(active, count - 1);
  const openShare = (GROW / (GROW + count - 1)) * 100;

  // The panels rise in one after another the first time they are on screen.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const rowStyle = { '--open-w': `${openShare.toFixed(2)}cqi` } as CSSProperties;
  const sizeClass = size === 'compact' ? `${styles.row} ${styles.rowCompact}` : size === 'tall' ? `${styles.row} ${styles.rowTall}` : `${styles.row} ${styles.rowRegular}`;

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')}>
      <div className={sizeClass} style={rowStyle}>
        {list.map((item, i) => {
          const isOpen = i === open;
          const panelClass = [isOpen ? `${styles.panel} ${styles.panelOpen}` : styles.panel, shown ? '' : styles.wait]
            .filter(Boolean)
            .join(' ');
          return (
            <div
              key={i}
              className={panelClass}
              style={{ '--wait': `${i * 70}ms` } as CSSProperties}
              onPointerEnter={
                openTrigger === 'hover' ? (e) => e.pointerType === 'mouse' && setActive(i) : undefined
              }
            >
              <div className={styles.media} aria-hidden={item.imageAlt ? undefined : 'true'}>
                {item.image ? (
                  <img
                    className={isOpen ? `${styles.img} ${styles.imgOpen}` : styles.img}
                    src={item.image}
                    alt={item.imageAlt || ''}
                    draggable={false}
                  />
                ) : null}
                <span className={styles.scrim} />
              </div>

              <button
                type="button"
                className={isOpen ? `${styles.hit} ${styles.hitOpen}` : styles.hit}
                aria-expanded={isOpen}
                tabIndex={isOpen ? -1 : 0}
                onClick={() => setActive(i)}
              >
                <span className={isOpen ? `${styles.spine} ${styles.spineOff}` : styles.spine}>
                  <span className={styles.spineText}>{item.title}</span>
                </span>
                <span className={isOpen ? `${styles.plus} ${styles.plusOff}` : styles.plus} aria-hidden="true">
                  <svg className={styles.plusIcon} viewBox="0 0 24 24">
                    <path d="M12 5.500v13M5.500 12h13" />
                  </svg>
                </span>
              </button>

              <div className={isOpen ? `${styles.fold} ${styles.foldOpen}` : styles.fold}>
                <div className={styles.clip}>
                  <div className={isOpen ? `${styles.content} ${styles.contentOpen}` : styles.content}>
                    {item.tag ? <span className={isOpen ? `${styles.tag} ${styles.tagOpen}` : styles.tag}>{item.tag}</span> : null}
                    <div className={styles.text}>
                      <span className={styles.titleClip}>
                        <h3 className={isOpen ? `${styles.title} ${styles.titleOpen}` : styles.title}>{item.title}</h3>
                      </span>
                      {item.detail ? (
                        <p className={isOpen ? `${styles.detail} ${styles.detailOpen}` : styles.detail}>{item.detail}</p>
                      ) : null}
                      {item.href && linkLabel ? (
                        <a className={isOpen ? `${styles.link} ${styles.linkOpen}` : styles.link} href={item.href}>
                          {linkLabel}
                          <svg className={styles.linkIcon} viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M6 18 18 6M8.500 6H18v9.500" />
                          </svg>
                        </a>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
