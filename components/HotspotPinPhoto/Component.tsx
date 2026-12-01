import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface HotspotPinPhotoPin {
  /** 0–100: distance across the photo, in percent */
  x: number;
  /** 0–100: distance down the photo, in percent */
  y: number;
  title: string;
  text?: string;
  link?: string;
  /** where the note opens from: 'side' (default), 'top' or 'bottom' of the pin */
  opensFrom?: 'side' | 'top' | 'bottom';
}

export interface HotspotPinPhotoProps {
  image?: string;
  imageAlt?: string;
  /** word shown after the number of pins in the small chip, for example "items"; leave empty to hide the chip */
  countLabel?: string;
  pins?: HotspotPinPhotoPin[];
  className?: string;
}

export const defaultPins: HotspotPinPhotoPin[] = [
  { x: 54.8, y: 41.5, title: 'Lacquered Wardrobe', text: 'Floor-to-ceiling handleless doors in matte white — €2,950', link: 'https://example.com/white-wardrobe' },
  { x: 58.3, y: 81, title: 'Leather Poufs', text: 'Pair, cognac leather — €420' },
  { x: 50.5, y: 70, title: 'Oak Platform Bed', text: 'Solid oak, linen headboard, 160 × 200 cm — €1,890', link: 'https://example.com/oak-bed', opensFrom: 'top' },
  { x: 12.4, y: 44.3, title: 'Walk-in Oak Wardrobe', text: 'Integrated LED strip, soft-close drawers' },
  { x: 87, y: 80.3, title: 'Woven Storage Basket', text: 'Hand-woven rattan, 40 cm — €79', link: 'https://example.com/woven-basket' },
];

const hasContent = (pin: HotspotPinPhotoPin) => Boolean(pin.title || pin.text || pin.link);

const pinLabel = (pin: HotspotPinPhotoPin, index: number) =>
  [pin.title, pin.text].filter(Boolean).join(' — ') || `Pin ${index + 1}`;

export default function HotspotPinPhoto({
  image = 'https://static.wixstatic.com/media/11062b_9be2d47ecfb542d5b88f6562ad1b9639~mv2.jpg/v1/fill/w_1920,h_1076,al_c,q_90,usm_0.66_1.00_0.01,enc_avif,quality_auto/Modern%20Bedroom%20Design.jpg',
  imageAlt = 'Modern bedroom with an oak platform bed, a glass pendant lamp, leather poufs and a built-in oak wardrobe',
  countLabel = 'items',
  pins = defaultPins,
  className,
}: HotspotPinPhotoProps) {
  const [open, setOpen] = useState<number | null>(null);
  const [reduced, setReduced] = useState(false);
  const [inView, setInView] = useState(true);
  const [entered, setEntered] = useState(false);
  // the note that is on screen: it stays a moment after closing so it can fold back into its pin
  const [shown, setShown] = useState<number | null>(null);
  const uid = useId();
  const noteId = `${uid}-note`;

  const rootRef = useRef<HTMLDivElement>(null);
  const pinRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lastPin = useRef<HotspotPinPhotoPin | undefined>(undefined);
  const depth = useRef({ tx: 0, ty: 0, x: 0, y: 0, raf: 0 });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (entry.intersectionRatio >= 0.3) setEntered(true);
      },
      { threshold: [0.05, 0.3] },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  if (open !== null && shown !== open) setShown(open);
  const leaving = open === null && shown !== null && !reduced;
  const noteIndex = open !== null ? open : leaving ? shown : null;

  useEffect(() => {
    if (open !== null || shown === null) return;
    const timer = window.setTimeout(() => setShown(null), reduced ? 0 : 320);
    return () => window.clearTimeout(timer);
  }, [open, shown, reduced]);

  // Work out where the pin sits relative to the note so the note can grow out of the pin.
  const noteRef = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el || noteIndex === null) return;
      const pinEl = pinRefs.current[noteIndex];
      if (!pinEl) return;
      const nr = el.getBoundingClientRect();
      const pr = pinEl.getBoundingClientRect();
      const cx = pr.left + pr.width / 2 - nr.left;
      const cy = pr.top + pr.height / 2 - nr.top;
      // the note starts as a small glass disc at the end of the line (the point of the note nearest the pin)
      const half = 14;
      const sx = Math.min(Math.max(cx, half), Math.max(nr.width - half, half));
      const sy = Math.min(Math.max(cy, half), Math.max(nr.height - half, half));
      el.style.setProperty('--ct', `${Math.max(sy - half, 0)}px`);
      el.style.setProperty('--cb', `${Math.max(nr.height - sy - half, 0)}px`);
      el.style.setProperty('--cl', `${Math.max(sx - half, 0)}px`);
      el.style.setProperty('--cr', `${Math.max(nr.width - sx - half, 0)}px`);
    },
    [noteIndex],
  );

  // Depth: the photo and the glass layers shift a little against the mouse; eased, no re-render.
  useEffect(() => {
    const d = depth.current;
    return () => window.cancelAnimationFrame(d.raf);
  }, []);

  const runDepth = () => {
    const d = depth.current;
    if (d.raf) return;
    const step = () => {
      d.x += (d.tx - d.x) * 0.12;
      d.y += (d.ty - d.y) * 0.12;
      const el = rootRef.current;
      if (el) {
        el.style.setProperty('--mx', d.x.toFixed(3));
        el.style.setProperty('--my', d.y.toFixed(3));
      }
      if (Math.abs(d.tx - d.x) > 0.002 || Math.abs(d.ty - d.y) > 0.002) {
        d.raf = window.requestAnimationFrame(step);
      } else {
        d.raf = 0;
      }
    };
    d.raf = window.requestAnimationFrame(step);
  };

  const onRootPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (reduced || event.pointerType === 'touch') return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const d = depth.current;
    d.tx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
    d.ty = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1));
    runDepth();
  };

  const onRootPointerLeave = () => {
    const d = depth.current;
    d.tx = 0;
    d.ty = 0;
    runDepth();
  };

  const toggle = (index: number) =>
    setOpen((prev) => (prev === index ? null : hasContent(pins[index]) ? index : prev));

  const onPinFocus = (event: FocusEvent<HTMLButtonElement>, index: number) => {
    // Pointer focus should not fight the click toggle; only keyboard focus opens.
    if (event.currentTarget.matches(':focus-visible')) setOpen(index);
  };

  const onRootBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (open === null) return;
    const next = event.relatedTarget as Node | null;
    if (next && event.currentTarget.contains(next)) return;
    setOpen(null);
  };

  const onRootPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (open === null) return;
    const target = event.target as HTMLElement;
    if (target.closest('[data-note]')) return;
    const spot = target.closest<HTMLElement>('[data-spot-index]');
    if (spot && Number(spot.dataset.spotIndex) === open) return;
    setOpen(null);
  };

  const onRootKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      setOpen(null);
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const spot = (event.target as HTMLElement).closest<HTMLElement>('[data-spot-index]');
    const from = spot ? Number(spot.dataset.spotIndex) : -1;
    if (from < 0 || pins.length === 0) return;
    event.preventDefault();
    const dir = event.key === 'ArrowRight' ? 1 : -1;
    pinRefs.current[(from + dir + pins.length * 2) % pins.length]?.focus();
  };

  const active = noteIndex !== null ? pins[noteIndex] : undefined;
  const showNote = active !== undefined && hasContent(active);
  if (active) lastPin.current = active;
  const focusPin = lastPin.current;
  // spotlight: while a note is open the photo eases in toward the pin and the rest of the photo softens
  const spotlightOn = open !== null && showNote;

  // Notes open beside their pin, or from the top or bottom of it when the pin asks for that.
  const side = active && active.x > 56 ? 'left' : 'right';
  const vpos = active ? (active.y > 66 ? 'above' : active.y < 34 ? 'below' : 'mid') : 'mid';
  const openUp = active?.opensFrom === 'top';
  const openDown = !openUp && active?.opensFrom === 'bottom';

  const anchorClass = openUp
    ? [styles.anchor, styles.anchorUp].join(' ')
    : openDown
    ? [styles.anchor, styles.anchorDown].join(' ')
    : [
        styles.anchor,
        side === 'left' ? styles.anchorLeft : styles.anchorRight,
        vpos === 'above' ? styles.anchorAbove : vpos === 'below' ? styles.anchorBelow : styles.anchorMid,
      ].join(' ');
  const connectorClass = [
    styles.connector,
    openUp ? styles.connectorUp : openDown ? styles.connectorDown : side === 'left' ? styles.connectorLeft : styles.connectorRight,
  ].join(' ');

  const waiting = !entered && !reduced;
  const rootClass = [
    styles.root,
    waiting ? styles.waiting : '',
    !inView ? styles.paused : '',
    reduced ? styles.still : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={rootRef}
      className={rootClass}
      onPointerDown={onRootPointerDown}
      onPointerMove={onRootPointerMove}
      onPointerLeave={onRootPointerLeave}
      onKeyDown={onRootKeyDown}
      onBlur={onRootBlur}
    >
      <figure className={styles.frame}>
        <div className={styles.photoArea}>
          <div className={styles.photoClip}>
            <div className={styles.photoDepth}>
              {image ? (
                <img
                  className={[styles.photo, spotlightOn ? styles.photoZoom : ''].filter(Boolean).join(' ')}
                  style={focusPin ? { transformOrigin: `${focusPin.x}% ${focusPin.y}%` } : undefined}
                  src={image}
                  alt={imageAlt}
                  draggable={false}
                />
              ) : (
                <span className={styles.photoEmpty} aria-hidden="true" />
              )}
            </div>
            {showNote && active && (
              <span
                className={[styles.spotlight, leaving ? styles.spotlightLeaving : ''].filter(Boolean).join(' ')}
                style={{ '--px': active.x, '--py': active.y } as CSSProperties}
                aria-hidden="true"
              />
            )}
          </div>
          <span className={styles.keyline} aria-hidden="true" />

          {countLabel && pins.length > 0 && (
            <div className={styles.chip}>
              <span className={styles.chipNumber}>{pins.length}</span>
              <span>{countLabel}</span>
            </div>
          )}

          {pins.map((pin, index) => (
            <div
              key={index}
              className={[styles.spot, open === index ? styles.spotOpen : ''].filter(Boolean).join(' ')}
              style={{ '--px': pin.x, '--py': pin.y, '--i': index } as CSSProperties}
              data-spot-index={index}
            >
              <button
                ref={(el) => {
                  pinRefs.current[index] = el;
                }}
                type="button"
                className={[styles.pin, open === index ? styles.pinOpen : ''].filter(Boolean).join(' ')}
                aria-expanded={open === index}
                aria-controls={open === index ? noteId : undefined}
                aria-label={pinLabel(pin, index)}
                onClick={() => toggle(index)}
                onFocus={(event) => onPinFocus(event, index)}
              >
                <span className={styles.halo} aria-hidden="true" />
              </button>
              {open === index && showNote && (
                <span
                  className={connectorClass}
                  aria-hidden="true"
                />
              )}
            </div>
          ))}

          {showNote && active && (
            <div
              className={anchorClass}
              style={{ '--px': active.x, '--py': active.y } as CSSProperties}
              data-note="true"
            >
              <div
                ref={noteRef}
                className={[styles.note, leaving ? styles.noteLeaving : ''].filter(Boolean).join(' ')}
                id={noteId}
              >
                <div className={styles.noteBody}>
                  {active.title && <p className={styles.noteTitle}>{active.title}</p>}
                  {active.text && <p className={styles.noteText}>{active.text}</p>}
                  {active.link && (
                    <a
                      className={styles.noteLink}
                      href={active.link}
                      aria-label={active.title ? `${active.title} — open the page` : 'Open the page'}
                    >
                      <svg className={styles.noteLinkIcon} viewBox="0 0 12 12" aria-hidden="true">
                        <path
                          d="M2.4 9.6 9.6 2.4M4.2 2.4h5.4v5.4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </figure>
    </div>
  );
}
