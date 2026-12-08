import { useEffect, useId, useRef, useState } from 'react';
import styles from './Component.module.css';

/** One destination in the menu. */
export interface IslandNavLink {
  /** The name of the page. */
  label: string;
  /** Where the link goes. */
  href?: string;
  /** One short line shown over the photo while this link is highlighted. */
  note?: string;
  /** Photo shown beside the list while this link is highlighted. */
  image?: string;
  /** Description of the photo for screen readers. */
  imageAlt?: string;
}

/** A small secondary link in the bottom row of the open menu. */
export interface IslandNavSocial {
  label: string;
  href?: string;
}

export interface IslandNavProps {
  /** Site or brand name at the start of the bar. */
  brand?: string;
  /** Where the brand name links to. */
  brandHref?: string;
  /** The pages in the menu. The first four also sit in the closed bar. */
  links?: IslandNavLink[];
  /** The one highlighted button in the bar. Leave empty to hide it. */
  ctaLabel?: string;
  /** Where the highlighted button goes. */
  ctaHref?: string;
  /** Word on the menu button while the menu is closed. */
  menuLabel?: string;
  /** Word on the menu button while the menu is open. */
  closeLabel?: string;
  /** Contact line in the bottom row of the open menu. */
  contactLabel?: string;
  /** Where the contact line goes. */
  contactHref?: string;
  /** Small secondary links in the bottom row of the open menu. */
  socials?: IslandNavSocial[];
  /** What opens the menu. */
  openTrigger?: 'click' | 'hover';
  /** How springy the opening feels. */
  motionFeel?: 'calm' | 'lively';
  className?: string;
}

const U = 'https://images.unsplash.com/photo-';
const Q = '?w=900&h=1100&fit=crop';

const DEFAULT_LINKS: IslandNavLink[] = [
  { label: 'Collections', href: '#collections', note: 'Autumn 26, shot in Lisbon', image: `${U}1509631179647-0177331693ae${Q}`, imageAlt: 'Model in a flowing dress against a teal wall' },
  { label: 'Campaigns', href: '#campaigns', note: 'Six films, one long take each', image: `${U}1470259078422-826894b933aa${Q}`, imageAlt: 'Portrait with hair caught mid-motion' },
  { label: 'Atelier', href: '#atelier', note: 'Cut and sewn two streets away', image: `${U}1539109136881-3be0616acf4b${Q}`, imageAlt: 'Person in layered denim on a city street' },
  { label: 'Journal', href: '#journal', note: 'Notes from the fitting room', image: `${U}1589156191108-c762ff4b96ab${Q}`, imageAlt: 'Portrait against a red backdrop' },
  { label: 'Stockists', href: '#stockists', note: '41 doors in 12 cities', image: `${U}1517841905240-472988babdf9${Q}`, imageAlt: 'Person in a hooded jacket looking up' },
];

const DEFAULT_SOCIALS: IslandNavSocial[] = [
  { label: 'Instagram', href: '#instagram' },
  { label: 'Vimeo', href: '#vimeo' },
  { label: 'Newsletter', href: '#newsletter' },
];

export default function IslandNav({
  brand = 'Maison Orrin',
  brandHref = '#',
  links = DEFAULT_LINKS,
  ctaLabel = 'Book a fitting',
  ctaHref = '#book',
  menuLabel = 'Menu',
  closeLabel = 'Close',
  contactLabel = 'studio@maisonorrin.com',
  contactHref = 'mailto:studio@maisonorrin.com',
  socials = DEFAULT_SOCIALS,
  openTrigger = 'click',
  motionFeel = 'lively',
  className,
}: IslandNavProps) {
  const uid = useId();
  const panelId = `${uid}-panel`;
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const seq = useRef(0);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const [pill, setPill] = useState({ x: 0, w: 0, on: false });
  const [layers, setLayers] = useState([{ id: 0, idx: 0 }]);

  const items = links.filter((l) => l.label);
  const inline = items.slice(0, 4);
  const active = Math.min(layers[layers.length - 1].idx, Math.max(0, items.length - 1));

  // Mount the panel first, then open it on the next frame so the height can animate.
  useEffect(() => {
    if (open) {
      setMounted(true);
      let second = 0;
      const first = requestAnimationFrame(() => {
        second = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(first);
        cancelAnimationFrame(second);
      };
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), 560);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const pick = (i: number) => {
    setLayers((prev) => {
      const top = prev[prev.length - 1];
      if (top.idx === i) return prev;
      seq.current += 1;
      return [top, { id: seq.current, idx: i }];
    });
  };

  const movePill = (el: HTMLElement) => setPill({ x: el.offsetLeft, w: el.offsetWidth, on: true });
  const hidePill = () => setPill((p) => ({ ...p, on: false }));

  const hoverOpens = openTrigger === 'hover';
  const calm = motionFeel === 'calm';
  const islandClass = shown
    ? calm ? `${styles.island} ${styles.islandCalm} ${styles.islandOpenCalm}` : `${styles.island} ${styles.islandOpen}`
    : calm ? `${styles.island} ${styles.islandCalm}` : styles.island;
  const panelClass = shown
    ? calm ? `${styles.panel} ${styles.panelOpenCalm}` : `${styles.panel} ${styles.panelOpen}`
    : styles.panel;

  return (
    <div
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      onPointerEnter={hoverOpens ? (e) => e.pointerType === 'mouse' && setOpen(true) : undefined}
      onPointerLeave={hoverOpens ? (e) => e.pointerType === 'mouse' && setOpen(false) : undefined}
    >
      <div className={islandClass}>
        <div className={styles.bar}>
          <a className={styles.brand} href={brandHref}>
            {brand}
          </a>

          <nav
            className={open ? `${styles.inline} ${styles.inlineHidden}` : styles.inline}
            aria-label="Quick links"
            aria-hidden={open || undefined}
            onPointerLeave={hidePill}
          >
            <span
              className={pill.on ? `${styles.inlinePill} ${styles.inlinePillOn}` : styles.inlinePill}
              style={{ transform: `translateX(${pill.x}px)`, width: pill.w }}
              aria-hidden="true"
            />
            {inline.map((link, i) => (
              <a
                key={`${link.label}-${i}`}
                className={styles.inlineLink}
                href={link.href || '#'}
                tabIndex={open ? -1 : undefined}
                onPointerEnter={(e) => movePill(e.currentTarget)}
                onFocus={(e) => movePill(e.currentTarget)}
                onBlur={hidePill}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className={styles.actions}>
            {ctaLabel ? (
              <a className={styles.cta} href={ctaHref}>
                {ctaLabel}
              </a>
            ) : null}
            <button
              ref={toggleRef}
              type="button"
              className={styles.toggle}
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen((v) => !v)}
            >
              <span className={styles.toggleWords}>
                <span className={open ? `${styles.toggleStack} ${styles.toggleStackOpen}` : styles.toggleStack}>
                  <span className={styles.toggleWord} aria-hidden={open || undefined}>
                    {menuLabel}
                  </span>
                  <span className={styles.toggleWord} aria-hidden={!open || undefined}>
                    {closeLabel}
                  </span>
                </span>
              </span>
              <span className={styles.icon} aria-hidden="true">
                <span className={open ? `${styles.iconLine} ${styles.iconLineA} ${styles.iconLineAOpen}` : `${styles.iconLine} ${styles.iconLineA}`} />
                <span className={open ? `${styles.iconLine} ${styles.iconLineB} ${styles.iconLineBOpen}` : `${styles.iconLine} ${styles.iconLineB}`} />
              </span>
            </button>
          </div>
        </div>

        {mounted ? (
          <div id={panelId} className={panelClass}>
            <div className={styles.panelClip}>
              <div className={styles.panelInner}>
                <ul className={styles.list}>
                  {items.map((link, i) => (
                    <li
                      key={`${link.label}-${i}`}
                      className={styles.row}
                      style={{ animationDelay: `${120 + i * 55}ms` }}
                    >
                      <a
                        className={styles.rowLink}
                        href={link.href || '#'}
                        onPointerEnter={() => pick(i)}
                        onFocus={() => pick(i)}
                      >
                        <span
                          className={i === active ? `${styles.rowDot} ${styles.rowDotOn}` : styles.rowDot}
                          aria-hidden="true"
                        />
                        <span className={i === active ? `${styles.rowLabel} ${styles.rowLabelOn}` : styles.rowLabel}>
                          {link.label}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>

                <div className={styles.media}>
                  {layers.map((layer, n) => {
                    const item = items[Math.min(layer.idx, items.length - 1)];
                    const entering = n === layers.length - 1 && layers.length > 1;
                    return (
                      <div
                        key={layer.id}
                        className={entering ? `${styles.mediaLayer} ${styles.mediaLayerIn}` : styles.mediaLayer}
                      >
                        {item?.image ? (
                          <img
                            className={entering ? `${styles.mediaImg} ${styles.mediaImgIn}` : styles.mediaImg}
                            src={item.image}
                            alt={item.imageAlt || ''}
                            draggable={false}
                          />
                        ) : null}
                        {item?.note ? <span className={styles.mediaNote}>{item.note}</span> : null}
                      </div>
                    );
                  })}
                </div>

                {contactLabel || socials.length ? (
                  <div className={styles.foot}>
                    {contactLabel ? (
                      <a className={styles.contact} href={contactHref}>
                        {contactLabel}
                      </a>
                    ) : (
                      <span />
                    )}
                    {socials.length ? (
                      <ul className={styles.socials}>
                        {socials.map((s, i) => (
                          <li key={`${s.label}-${i}`}>
                            <a className={styles.social} href={s.href || '#'}>
                              {s.label}
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
