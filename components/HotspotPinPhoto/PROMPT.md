Create a custom element called "Hotspot Pin Photo". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: image, image description, item count label (the word after the number; leave empty to hide the chip and the item list), pins (position, title, text, link, which side the note opens from). Add other settings if they help.

The site owner must be able to select and style each of these separately: photo, item count chip, item list, pin, note card, note title, note text, note link button.

```tsx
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
  const [listOpen, setListOpen] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [inView, setInView] = useState(true);
  const [entered, setEntered] = useState(false);
  // the note that is on screen: it stays a moment after closing so it can fold back into its pin
  const [shown, setShown] = useState<number | null>(null);
  const uid = useId();
  const noteId = `${uid}-note`;
  const listId = `${uid}-list`;

  const rootRef = useRef<HTMLDivElement>(null);
  const pinRefs = useRef<(HTMLButtonElement | null)[]>([]);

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

  const pickFromList = (index: number) => {
    setListOpen(false);
    setOpen(index);
    pinRefs.current[index]?.focus({ preventScroll: true });
  };

  const toggle = (index: number) => {
    setListOpen(false);
    setOpen((prev) => (prev === index ? null : hasContent(pins[index]) ? index : prev));
  };

  const onPinFocus = (event: FocusEvent<HTMLButtonElement>, index: number) => {
    // Pointer focus should not fight the click toggle; only keyboard focus opens.
    if (event.currentTarget.matches(':focus-visible')) setOpen(index);
  };

  const onRootBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    if (next && event.currentTarget.contains(next)) return;
    setListOpen(false);
    setOpen(null);
  };

  const onRootPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (!target.closest('[data-list]')) setListOpen(false);
    if (open === null) return;
    if (target.closest('[data-note]')) return;
    const spot = target.closest<HTMLElement>('[data-spot-index]');
    if (spot && Number(spot.dataset.spotIndex) === open) return;
    setOpen(null);
  };

  const onRootKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      setListOpen(false);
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
      onKeyDown={onRootKeyDown}
      onBlur={onRootBlur}
    >
      <figure className={styles.frame}>
        <div className={styles.photoArea}>
          <div className={styles.photoClip}>
            <div className={styles.photoDepth}>
              {image ? (
                <img
                  className={styles.photo}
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

          {countLabel && pins.length > 0 && (
            <div className={styles.chipWrap} data-list="true">
              <button
                type="button"
                className={styles.chip}
                aria-expanded={listOpen}
                aria-controls={listOpen ? listId : undefined}
                onClick={() => setListOpen((prev) => !prev)}
              >
                <span className={styles.chipNumber}>{pins.length}</span>
                <span>{countLabel}</span>
                <svg
                  className={[styles.chipChevron, listOpen ? styles.chipChevronOpen : ''].filter(Boolean).join(' ')}
                  viewBox="0 0 12 12"
                  aria-hidden="true"
                >
                  <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {listOpen && (
                <ul className={styles.chipList} id={listId}>
                  {pins.map((pin, index) =>
                    hasContent(pin) ? (
                      <li key={index} className={styles.chipItem}>
                        <button type="button" className={styles.chipItemButton} onClick={() => pickFromList(index)}>
                          <span className={styles.chipItemNumber}>{pins.slice(0, index + 1).filter(hasContent).length}</span>
                          <span className={styles.chipItemName}>{pin.title || pin.text || pin.link}</span>
                        </button>
                      </li>
                    ) : null,
                  )}
                </ul>
              )}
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
                  {(active.title || active.link) && (
                    <div className={styles.noteHead}>
                      {active.title && <p className={styles.noteTitle}>{active.title}</p>}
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
                  )}
                  {active.text && <p className={styles.noteText}>{active.text}</p>}
                </div>
              </div>
            </div>
          )}
        </div>
      </figure>
    </div>
  );
}
```

```css
.root {
  --font: 'IBM Plex Mono';

  position: relative;
  box-sizing: border-box;
  inline-size: 100%;
  container-type: inline-size;
  color: #3e3027;
  font-family: var(--font), ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
}

.root ::selection {
  background: color-mix(in srgb, #dc4b2f 26%, transparent);
}

.frame {
  position: relative;
  margin: 0;
}

.photoArea {
  position: relative;
  aspect-ratio: 16 / 10;
  /* no clipping: notes may reach past the photo edge when a pin sits close to it */
}

.photoClip {
  position: absolute;
  inset: 0;
  border-radius: 10px;
  overflow: hidden;
}

.photoDepth {
  position: absolute;
  inset: 0;
}

.photo {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
  border-radius: 10px;
  filter: saturate(0.92) contrast(1.03);
  transition:
    transform 1s cubic-bezier(0.16, 1, 0.3, 1),
    transform-origin 0.8s cubic-bezier(0.16, 1, 0.3, 1);
}

/* the rest of the photo softens and dims around the open pin; the pin's own spot stays clear and a touch brighter */
.spotlight {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    circle at calc(var(--px) * 1%) calc(var(--py) * 1%),
    rgba(255, 255, 255, 0.16) 0,
    rgba(255, 255, 255, 0) 80px,
    rgba(20, 15, 10, 0.22) 280px
  );
  -webkit-backdrop-filter: blur(0.75px);
  backdrop-filter: blur(0.75px);
  -webkit-mask-image: radial-gradient(
    circle at calc(var(--px) * 1%) calc(var(--py) * 1%),
    transparent 70px,
    #000 250px
  );
  mask-image: radial-gradient(circle at calc(var(--px) * 1%) calc(var(--py) * 1%), transparent 70px, #000 250px);
  pointer-events: none;
  animation: hp-spot-in 0.7s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.spotlightLeaving {
  animation: hp-spot-out 0.3s ease-in forwards;
}

@keyframes hp-spot-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes hp-spot-out {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}

.photoEmpty {
  position: absolute;
  inset: 0;
  border-radius: 10px;
  background-color: #ece5d8;
  background-image: radial-gradient(color-mix(in srgb, #3e3027 8%, transparent) 1px, transparent 1.4px);
  background-size: 16px 16px;
}

.spot {
  position: absolute;
  z-index: 3;
  inline-size: 44px;
  block-size: 44px;
  inset-inline-start: calc(var(--px) * 1%);
  inset-block-start: calc(var(--py) * 1%);
  margin-block-start: -22px;
  margin-inline-start: -22px;
  animation: hp-arrive 0.6s cubic-bezier(0.16, 1, 0.3, 1) backwards;
  animation-delay: calc(0.21s + var(--px) * 0.0107s);
}

@keyframes hp-arrive {
  from {
    opacity: 0;
    transform: scale(0.3);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

.pin {
  position: relative;
  display: block;
  inline-size: 100%;
  block-size: 100%;
  padding: 0;
  border: none;
  background: none;
  border-radius: 50%;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

.halo {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  pointer-events: none;
}

/* soft ripple behind the pin: one calm pulse, no glow */
.halo::before {
  content: '';
  position: absolute;
  inset: 18%;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.4);
  opacity: 0;
  animation: hp-ripple 3s cubic-bezier(0.16, 1, 0.3, 1) infinite;
}

@keyframes hp-ripple {
  0% {
    transform: scale(0.9);
    opacity: 0.7;
  }
  70%,
  100% {
    transform: scale(2.1);
    opacity: 0;
  }
}

/* glass edge: a 1px gradient line, bright in some places and clear in others */
.halo::after {
  content: '';
  position: absolute;
  inset: 0;
  margin: auto;
  inline-size: 34px;
  block-size: 34px;
  box-sizing: border-box;
  border-radius: 50%;
  padding: 1px;
  background: linear-gradient(
    140deg,
    rgba(255, 255, 255, 0.5) 0%,
    rgba(255, 255, 255, 0.14) 38%,
    rgba(255, 255, 255, 0) 55%,
    rgba(255, 255, 255, 0.36) 100%
  );
  -webkit-mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask:
    linear-gradient(#000 0 0) content-box exclude,
    linear-gradient(#000 0 0);
  transition: transform 0.4s cubic-bezier(0.24, 1.3, 0.32, 1);
}

.pin:hover .halo::after,
.pinOpen .halo::after {
  transform: scale(1.12);
}

/* the pin itself: a translucent white ring around a solid inner dot */
.pin::before,
.pin::after {
  content: '';
  position: absolute;
  inset: 0;
  margin: auto;
  box-sizing: border-box;
  border-radius: 50%;
  transition:
    transform 0.4s cubic-bezier(0.24, 1.3, 0.32, 1),
    background-color 0.25s cubic-bezier(0.16, 1, 0.3, 1),
    border-color 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

.pin::before {
  inline-size: 34px;
  block-size: 34px;
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.04));
  -webkit-backdrop-filter: blur(7px) saturate(1.3);
  backdrop-filter: blur(7px) saturate(1.3);
  box-shadow: inset 0 0 8px rgba(255, 255, 255, 0.12);
}

.pin::after {
  inline-size: 8px;
  block-size: 8px;
  background-color: #ffffff;
}

.pin:hover::before {
  transform: scale(1.12);
}

.pin:hover::after {
  transform: scale(1.2);
}

.pinOpen::before,
.pinOpen:hover::before {
  transform: scale(1.12);
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.32), rgba(255, 255, 255, 0.1));
}

.pinOpen::after,
.pinOpen:hover::after {
  transform: scale(1.3);
}

.pin:focus-visible {
  outline: 2px solid #dc4b2f;
  outline-offset: 4px;
  border-radius: 50%;
}

.anchor {
  position: absolute;
  z-index: 5;
  pointer-events: none;
}

.anchorRight {
  inset-inline-start: calc(var(--px) * 1% + 46px);
  max-inline-size: min(210px, calc(100% - var(--px) * 1% - 60px));
}

.anchorLeft {
  inset-inline-end: calc(100% - var(--px) * 1% + 46px);
  max-inline-size: min(210px, calc(var(--px) * 1% - 60px));
}

/* the note is placed so a straight line from the pin always meets its side */
.anchorMid {
  inset-block-start: calc(var(--py) * 1%);
  transform: translateY(-50%);
}

.anchorBelow {
  inset-block-start: calc(var(--py) * 1% - 24px);
}

.anchorAbove {
  inset-block-start: calc(var(--py) * 1% + 24px);
  transform: translateY(-100%);
}

/* used only when a side note would cover the corner card: opens below the pin, kept inside the photo */
.anchorDown {
  inline-size: min(200px, calc(100% - 24px));
  inset-block-start: calc(var(--py) * 1% + 46px);
  inset-inline-start: clamp(
    max(12px, calc(var(--px) * 1% - 180px)),
    calc(var(--px) * 1% - 100px),
    min(calc(100% - 200px), calc(var(--px) * 1% - 20px))
  );
}

/* opens above the pin, for pins that ask for it */
.anchorUp {
  inline-size: min(200px, calc(100% - 24px));
  inset-block-end: calc(100% - var(--py) * 1% + 46px);
  inset-inline-start: clamp(
    max(12px, calc(var(--px) * 1% - 180px)),
    calc(var(--px) * 1% - 100px),
    min(calc(100% - 200px), calc(var(--px) * 1% - 20px))
  );
}

/* line from the pin to the note (sits inside the pin's box) */
.connector {
  position: absolute;
  border-radius: 1px;
  background: rgba(255, 255, 255, 0.95);
  filter: drop-shadow(0 0 1px rgba(20, 14, 10, 0.4));
  pointer-events: none;
  animation: hp-line-in 0.3s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.connectorRight,
.connectorLeft {
  inset-block-start: calc(50% - 0.75px);
  inline-size: 29px;
  block-size: 1.5px;
}

.connectorRight {
  inset-inline-start: calc(50% + 17px);
  transform-origin: left center;
}

.connectorLeft {
  inset-inline-end: calc(50% + 17px);
  transform-origin: right center;
}

.connectorDown {
  inset-inline-start: calc(50% - 0.75px);
  inset-block-start: calc(50% + 17px);
  inline-size: 1.5px;
  block-size: 29px;
  transform-origin: center top;
  animation-name: hp-line-down;
}

.connectorUp {
  inset-inline-start: calc(50% - 0.75px);
  inset-block-end: calc(50% + 17px);
  inline-size: 1.5px;
  block-size: 29px;
  transform-origin: center bottom;
  animation-name: hp-line-down;
}

@keyframes hp-line-in {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
}

@keyframes hp-line-down {
  from {
    transform: scaleY(0);
  }
  to {
    transform: scaleY(1);
  }
}

/* the opened note: a light frosted card over a blurred photo */
.note {
  pointer-events: auto;
  position: relative;
  box-sizing: border-box;
  padding: 12px 14px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.42);
  -webkit-backdrop-filter: blur(24px) saturate(1.4);
  backdrop-filter: blur(24px) saturate(1.4);
  color: #2b211b;
  animation: hp-note-in 0.6s cubic-bezier(0.32, 0.72, 0, 1) 0.1s backwards;
}

/* the note grows out of its pin: it starts as a small glass disc where the line ends, then opens up into the card */
@keyframes hp-note-in {
  from {
    clip-path: inset(var(--ct, 0px) var(--cr, 0px) var(--cb, 0px) var(--cl, 0px) round 14px);
  }
  to {
    clip-path: inset(0px 0px 0px 0px round 14px);
  }
}

@keyframes hp-note-out {
  from {
    clip-path: inset(0px 0px 0px 0px round 14px);
  }
  to {
    clip-path: inset(var(--ct, 0px) var(--cr, 0px) var(--cb, 0px) var(--cl, 0px) round 14px);
  }
}

@keyframes hp-body-in {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.noteLeaving {
  animation: hp-note-out 0.3s cubic-bezier(0.5, 0, 0.75, 0) forwards;
}

.noteBody {
  animation: hp-body-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) 0.3s backwards;
}

.noteLeaving .noteBody {
  animation: none;
  opacity: 0;
  transition: opacity 0.12s linear;
}

/* glass edge: 1px gradient line, bright in some places and clear in others */
.note::after,
.chip::after {
  content: '';
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  border-radius: inherit;
  padding: 1px;
  background: linear-gradient(
    140deg,
    rgba(255, 255, 255, 1) 0%,
    rgba(255, 255, 255, 0.3) 35%,
    rgba(255, 255, 255, 0.05) 60%,
    rgba(255, 255, 255, 0.85) 100%
  );
  -webkit-mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask:
    linear-gradient(#000 0 0) content-box exclude,
    linear-gradient(#000 0 0);
  pointer-events: none;
}

/* small glass chip in the top-left corner: how many pins there are; it opens the list of items below it */
.chipWrap {
  position: absolute;
  z-index: 6;
  inset-block-start: 24px;
  inset-inline-start: 24px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}

.chip {
  position: relative;
  box-sizing: border-box;
  border: none;
  font-family: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 0.3em;
  block-size: 28px;
  padding: 2px 14px 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.55);
  -webkit-backdrop-filter: blur(24px) saturate(1.4);
  backdrop-filter: blur(24px) saturate(1.4);
  color: #2b211b;
  font-size: 13px;
  line-height: 1;
  font-weight: 500;
  white-space: nowrap;
  animation: hp-chip-in 0.7s cubic-bezier(0.16, 1, 0.3, 1) 0.3s backwards;
}

.chipNumber {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.chipChevron {
  inline-size: 10px;
  block-size: 10px;
  margin-inline-start: 2px;
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}

.chipChevronOpen {
  transform: rotate(180deg);
}

.chip:focus-visible,
.chipItemButton:focus-visible {
  outline: 2px solid #dc4b2f;
  outline-offset: 2px;
}

.chipList {
  position: relative;
  box-sizing: border-box;
  margin: 0;
  padding: 6px;
  list-style: none;
  min-inline-size: 180px;
  max-inline-size: min(280px, 70cqi);
  max-block-size: 60cqi;
  overflow-y: auto;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.42);
  -webkit-backdrop-filter: blur(24px) saturate(1.4);
  backdrop-filter: blur(24px) saturate(1.4);
  color: #2b211b;
  scrollbar-width: thin;
  animation: hp-list-in 0.3s cubic-bezier(0.16, 1, 0.3, 1) backwards;
}

.chipItemButton {
  display: flex;
  align-items: baseline;
  gap: 10px;
  inline-size: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border: none;
  border-radius: 9px;
  background: none;
  color: inherit;
  font-family: inherit;
  font-size: 12px;
  line-height: 1.3;
  text-align: start;
  cursor: pointer;
  transition: background-color 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.chipItemButton:hover {
  background: rgba(255, 255, 255, 0.5);
}

.chipItemNumber {
  flex: none;
  font-variant-numeric: tabular-nums;
  color: rgba(43, 33, 27, 0.6);
}

.chipItemName {
  min-inline-size: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

@keyframes hp-list-in {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes hp-chip-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.noteHead {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-block-end: 3px;
}

.noteTitle {
  margin: 0;
  min-inline-size: 0;
  overflow-wrap: break-word;
  font-size: 13px;
  line-height: 1.3;
  font-weight: 600;
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.noteText {
  margin: 0;
  font-size: 12px;
  line-height: 1.4;
  color: rgba(43, 33, 27, 0.78);
  font-variant-numeric: tabular-nums;
  overflow-wrap: break-word;
}

.noteLink {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 18px;
  block-size: 18px;
  flex: none;
  margin-inline-start: auto;
  margin-block-start: -1px;
  border-radius: 50%;
  border: 1px solid rgba(43, 33, 27, 0.16);
  background: rgba(255, 255, 255, 0.5);
  color: #2b211b;
  transition:
    background-color 0.25s cubic-bezier(0.16, 1, 0.3, 1),
    color 0.25s cubic-bezier(0.16, 1, 0.3, 1),
    border-color 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

.noteLink:hover {
  background: #2b211b;
  border-color: #2b211b;
  color: #ffffff;
}

.noteLink:focus-visible {
  outline: 2px solid #2b211b;
  outline-offset: 2px;
}

.noteLinkIcon {
  display: block;
  inline-size: 9px;
  block-size: 9px;
}

.waiting .spot,
.waiting .chip {
  animation: none;
  opacity: 0;
}

.still .photo {
  transition: none;
}


.still .pin {
  transform: none;
}

.still .spot,
.still .chip,
.still .chipList,
.still .spotlight,
.still .connector,
.still .noteBody,
.still .note {
  animation: none;
}

.still .halo::before {
  animation: none;
  opacity: 0;
}

.paused .spot,
.paused .chip,
.paused .spotlight,
.paused .connector,
.paused .halo::before,
.paused .noteBody,
.paused .note {
  animation-play-state: paused;
}

@keyframes hp-sheet-in {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes hp-sheet-out {
  to {
    opacity: 0;
    transform: translateY(14px);
  }
}

@container (width < 34rem) {
  .photoArea {
    aspect-ratio: 4 / 3;
  }

  .chipWrap {
    inset-block-start: 14px;
    inset-inline-start: 14px;
  }

  .chip {
    block-size: 26px;
    padding: 2px 12px 0;
  }

  .spotlight {
    background: radial-gradient(
      circle at calc(var(--px) * 1%) calc(var(--py) * 1%),
      rgba(255, 255, 255, 0.16) 0,
      rgba(255, 255, 255, 0) 56px,
      rgba(20, 15, 10, 0.22) 190px
    );
    -webkit-mask-image: radial-gradient(circle at calc(var(--px) * 1%) calc(var(--py) * 1%), transparent 50px, #000 170px);
    mask-image: radial-gradient(circle at calc(var(--px) * 1%) calc(var(--py) * 1%), transparent 50px, #000 170px);
  }

  .spot {
    inline-size: 52px;
    block-size: 52px;
    margin-block-start: -26px;
    margin-inline-start: -26px;
  }

  .pin::before,
  .halo::after {
    inline-size: 40px;
    block-size: 40px;
  }

  .pin::after {
    inline-size: 10px;
    block-size: 10px;
  }

  .anchorRight,
  .anchorLeft,
  .anchorDown,
  .anchorUp {
    inset-inline-start: 12px;
    inset-inline-end: 12px;
    max-inline-size: none;
    inline-size: auto;
  }

  .anchorAbove,
  .anchorMid,
  .anchorBelow,
  .anchorDown,
  .anchorUp {
    inset-block-start: auto;
    inset-block-end: 12px;
    transform: none;
  }

  .connector {
    display: none;
  }

  /* on phones the note is a card at the bottom: it slides up instead of growing from the pin */
  .note {
    animation: hp-sheet-in 0.35s cubic-bezier(0.16, 1, 0.3, 1) backwards;
  }

  .noteLeaving {
    animation: hp-sheet-out 0.22s ease-in forwards;
  }

  .noteBody {
    max-block-size: 52cqi;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: rgba(43, 33, 27, 0.3) transparent;
  }
}
```
