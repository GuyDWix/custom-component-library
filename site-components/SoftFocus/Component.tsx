import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface HoneycombLensPhoto {
  image: string;
  caption?: string;
  alt?: string;
}

export interface HoneycombLensProps {
  photos?: HoneycombLensPhoto[];
  /** Width of the centre card in px (shrinks on narrow containers). */
  cardSize?: number;
  /** Card height as a multiple of its width (1.25 = classic 4:5, 1.5 = tall 2:3). */
  cardHeight?: number;
  /** 0-100: how soft the cards beside the centre one become. */
  blurStrength?: number;
  /** Label read by screen readers for the whole gallery. */
  galleryLabel?: string;
  /** Screen-reader name for a photo that has no alt text or caption; the number is added. */
  photoLabel?: string;
  className?: string;
}

const img = (id: string) => `https://images.unsplash.com/photo-${id}?w=640&h=800&fit=crop&auto=format&q=70`;

export const defaultPhotos: HoneycombLensPhoto[] = [
  { image: img('1665559590885-d87fbe09a5b7'), caption: 'Soft Bloom' },
  { image: img('1760523990626-1887a73ee77f'), caption: 'Marigold Rush' },
  { image: img('1733631815362-f25819d44054'), caption: 'Poppy Haze' },
  { image: img('1781398113190-5669bebdd78a'), caption: 'Cloud Petals' },
  { image: img('1777902609361-a8b8b7a697fb'), caption: 'Violet Drift' },
  { image: img('1530879759346-4406c3067a61'), caption: 'Baby Breath' },
  { image: img('1561967962-fcc935d91813'), caption: 'Rose Smear' },
  { image: img('1709153035650-450b5b61d66f'), caption: 'Tulip Spin' },
  { image: img('1759223293121-9ae1a59fe78e'), caption: 'Blush Pink' },
  { image: img('1705592428575-af71f59b67d1'), caption: 'Peony Sweep' },
  { image: img('1759223293145-017da2722112'), caption: 'Amber Whirl' },
  { image: img('1712580356927-f49dd7760819'), caption: 'Pink Blur' },
  { image: img('1705593647411-218d02a82ba7'), caption: 'Sunset Bloom' },
  { image: img('1447875569765-2b3db822bec9'), caption: 'Dusk Hydrangea' },
  { image: img('1571473418546-b0fdd7118637'), caption: 'Meadow Light' },
  { image: img('1689946242927-0537a5aa6d19'), caption: 'Cosmos Fade' },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Horizontal distance (in card widths) of a card that sits `a` slots from the centre. */
const spread = (a: number) => 0.74 * Math.min(a, 1) + 0.4 * clamp(a - 1, 0, 1) + 0.3 * clamp(a - 2, 0, 1) + 0.2 * clamp(a - 3, 0, 4);

export default function HoneycombLens({
  photos = defaultPhotos,
  cardSize = 294,
  cardHeight = 1.25,
  blurStrength = 60,
  galleryLabel = 'Photo gallery',
  photoLabel = 'Photo',
  className,
}: HoneycombLensProps) {
  const count = photos.length;
  const [active, setActive] = useState(() => Math.max(0, Math.floor((photos.length - 1) / 2)));
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState<Record<number, boolean>>({});

  const rootRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const gesture = useRef({ x: 0, base: 0, moved: false, down: false, stepPx: 200 });
  const keyNav = useRef(false);

  const index = clamp(active, 0, Math.max(0, count - 1));
  const pos = clamp(index - drag, 0, Math.max(0, count - 1));
  const soft = clamp(blurStrength, 0, 100) / 100;

  // Fan the cards out once, after the first paint.
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 60);
    return () => window.clearTimeout(t);
  }, []);

  // Keep keyboard focus on the centre card while navigating with arrow keys.
  useEffect(() => {
    if (keyNav.current) {
      keyNav.current = false;
      cardRefs.current[index]?.focus({ preventScroll: true });
    }
  }, [index]);


  const go = useCallback(
    (next: number) => setActive(clamp(next, 0, Math.max(0, count - 1))),
    [count],
  );

  const onKeyDown = (ev: KeyboardEvent<HTMLDivElement>) => {
    let next = index;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') next = index + 1;
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') next = index - 1;
    else if (ev.key === 'Home') next = 0;
    else if (ev.key === 'End') next = count - 1;
    else return;
    ev.preventDefault();
    keyNav.current = true;
    go(next);
  };

  const onPointerDown = (ev: PointerEvent<HTMLDivElement>) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const width = ev.currentTarget.getBoundingClientRect().width;
    gesture.current = {
      x: ev.clientX,
      base: index,
      moved: false,
      down: true,
      stepPx: Math.max(90, Math.min(cardSize, width * 0.62) * 0.55),
    };
  };

  const onPointerMove = (ev: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g.down) return;
    const dx = ev.clientX - g.x;
    if (!g.moved && Math.abs(dx) < 6) return;
    g.moved = true;
    setDragging(true);
    setDrag(dx / g.stepPx);
  };

  const endGesture = () => {
    const g = gesture.current;
    if (!g.down) return;
    g.down = false;
    if (g.moved) {
      go(Math.round(clamp(g.base - drag, 0, count - 1)));
      setDrag(0);
      setDragging(false);
    }
  };

  const current = photos[index];
  const caption = current ? current.caption || current.alt || '' : '';
  const cardWidth = `min(${Math.max(120, cardSize)}px, 62cqi)`;
  const ratio = clamp(cardHeight, 0.8, 2);

  return (
    <div
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      role="group"
      aria-roledescription="carousel"
      aria-label={galleryLabel}
      onKeyDown={onKeyDown}
    >
      <div
        className={styles.stage}
        style={{ blockSize: `calc(${cardWidth} * ${ratio})` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
        onPointerLeave={endGesture}
      >
        {photos.map((photo, i) => {
          const d = i - pos;
          const a = Math.abs(d);
          const dir = d < 0 ? -1 : 1;
          const x = ready ? dir * spread(a) * 100 : 0;
          const y = ready ? Math.min(a, 3) * 3.2 : 0;
          const rot = ready ? clamp(d, -3, 3) * 3.2 : 0;
          const scale = ready ? 1 - 0.1 * Math.min(a, 3) : 0.9;
          const blur = ready ? Math.min(a, 3.2) * soft * 7 : 0;
          const fade = a <= 3 ? 1 - 0.16 * a : Math.max(0, (3.6 - a) / 0.6) * 0.52;
          const isActive = i === index;
          const hidden = a > 3.4;
          const label = photo.alt || photo.caption || `${photoLabel} ${i + 1}`;
          return (
            <button
              key={i}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              type="button"
              className={[styles.card, dragging ? styles.cardDragging : ''].filter(Boolean).join(' ')}
              style={{
                inlineSize: cardWidth,
                aspectRatio: `1 / ${ratio}`,
                transform: `translateX(${-50 + x}%) translateY(${y}%) rotate(${rot}deg) scale(${scale})`,
                filter: blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : 'none',
                opacity: hidden ? 0 : ready ? fade : 0,
                zIndex: 100 - Math.round(a * 10),
                pointerEvents: hidden ? 'none' : undefined,
              }}
              tabIndex={isActive ? 0 : -1}
              aria-label={label}
              aria-current={isActive ? 'true' : undefined}
              aria-hidden={hidden ? true : undefined}
              onClick={() => {
                if (gesture.current.moved) {
                  gesture.current.moved = false;
                  return;
                }
                if (!isActive) go(i);
              }}
            >
              <span className={styles.cardEmpty} aria-hidden="true" />
              {photo.image && !broken[i] && (
                <img
                  className={styles.cardPhoto}
                  src={photo.image}
                  alt=""
                  draggable={false}
                  loading={Math.abs(i - index) > 4 ? 'lazy' : 'eager'}
                  onError={() => setBroken((b) => ({ ...b, [i]: true }))}
                />
              )}
            </button>
          );
        })}
      </div>

      <div className={styles.captionBlock} aria-live="polite">
        {caption && (
          <p className={styles.caption}>{caption}</p>
        )}
        {count > 0 && (
          <>
            <span className={styles.rule} aria-hidden="true" />
            <span className={styles.number} aria-hidden="true">
              {String(index + 1).padStart(2, '0')}
            </span>
          </>
        )}
      </div>

    </div>
  );
}
