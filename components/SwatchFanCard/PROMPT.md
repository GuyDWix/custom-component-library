Create a custom element called "Swatch Fan Card". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: main product image, main image description, product name, price, colours (name, colour, photo and photo description for each), save button label, add button label, colours group label, show all colours label, accent color (focus ring and text highlight). Add other settings if they help.

The site owner must be able to select and style each of these separately: card background, photo area, save button, add button, product name, colour name, colour chips, selected chip ring, show all colours button, price.

```tsx
import { useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import styles from './Component.module.css';

export interface SwatchFanSwatch {
  name: string;
  color: string;
  /** Optional photo of the product in this colour. Falls back to the main image. */
  image?: string;
  /** Optional description of that photo. Falls back to the main image description. */
  imageAlt?: string;
}

export interface SwatchFanCardProps {
  image?: string;
  imageAlt?: string;
  productName?: string;
  price?: string;
  swatches?: SwatchFanSwatch[];
  saveLabel?: string;
  addLabel?: string;
  colorsLabel?: string;
  moreLabel?: string;
  className?: string;
}

export const defaultSwatches: SwatchFanSwatch[] = [
  { name: 'Yolk yellow', color: '#f0c04a' },
  { name: 'Ultramarine', color: '#3a1fe0' },
  { name: 'Rust', color: '#a8381f' },
  { name: 'Moss green', color: '#4f7a1f' },
];

export default function SwatchFanCard({
  image = 'https://images.unsplash.com/photo-1567538096630-e0c55bd6374c?w=1400&h=1000&fit=crop&auto=format&q=80',
  imageAlt = 'Lounge armchair in the studio corner',
  productName = 'Marlowe Lounge Chair',
  price = '$820',
  swatches: swatchesProp,
  saveLabel = 'Save',
  addLabel = 'Add',
  colorsLabel = 'Colours',
  moreLabel = 'Show all colours',
  className,
}: SwatchFanCardProps) {
  const swatches = swatchesProp ?? defaultSwatches;
  const n = swatches.length;

  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [added, setAdded] = useState(false);

  const uid = useId();
  const titleId = `${uid}-title`;
  const listId = `${uid}-colors`;
  const chipRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const sel = n ? Math.min(selected, n - 1) : -1;
  const current = sel >= 0 ? swatches[sel] : null;
  const hidden = n - 1;

  /* One stacked photo per distinct image, so picking a colour crossfades with no reload flash. */
  const layers: string[] = [];
  if (image) layers.push(image);
  swatches.forEach((sw) => {
    if (sw.image && !layers.includes(sw.image)) layers.push(sw.image);
  });
  const wanted = current?.image || image;
  const activeLayer = Math.max(layers.indexOf(wanted), 0);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!n) return;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (sel + 1) % n;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (sel - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next === null) return;
    e.preventDefault();
    setSelected(next);
    chipRefs.current[next]?.focus();
  };

  const visible = open ? swatches.map((sw, i) => ({ sw, i })) : current ? [{ sw: current, i: sel }] : [];

  return (
    <article
      className={[styles.root, className].filter(Boolean).join(' ')}
      aria-labelledby={productName ? titleId : undefined}
      aria-label={productName ? undefined : 'Product'}
    >
      <div className={styles.photoWrap}>
        {layers.map((src, li) => (
          <img
            key={src}
            className={[styles.photo, li === activeLayer && styles.photoOn].filter(Boolean).join(' ')}
            src={src}
            alt={li === activeLayer ? current?.imageAlt || imageAlt : ''}
            aria-hidden={li === activeLayer ? undefined : true}
            draggable={false}
            decoding="async"
          />
        ))}

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label={saveLabel}
            aria-pressed={saved}
            onClick={() => setSaved((v) => !v)}
          >
            <svg viewBox="0 0 24 24" className={styles.icon} aria-hidden="true">
              <path
                d="M7 4.5h10a1 1 0 0 1 1 1V20l-6-4.2L6 20V5.5a1 1 0 0 1 1-1z"
                className={saved ? styles.iconFilled : styles.iconLine}
              />
            </svg>
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label={addLabel}
            aria-pressed={added}
            onClick={() => setAdded((v) => !v)}
          >
            <svg viewBox="0 0 24 24" className={styles.icon} aria-hidden="true">
              {added ? (
                <path d="M5.5 12.5l4.2 4.2L18.5 8" className={styles.iconLine} />
              ) : (
                <path d="M12 5v14M5 12h14" className={styles.iconLine} />
              )}
            </svg>
          </button>
        </div>
      </div>

      <div className={styles.body}>
        {productName && (
          <h3 id={titleId} className={styles.title}>
            {productName}
          </h3>
        )}

        {(n > 0 || price) && (
          <div className={styles.metaRow}>
            {n > 0 && (
              <div className={styles.colors}>
                <span className={styles.colorName} aria-live="polite">
                  {current?.name}
                </span>
                <div
                  id={listId}
                  className={styles.chips}
                  role="radiogroup"
                  aria-label={colorsLabel}
                  onKeyDown={onKeyDown}
                >
                  {visible.map(({ sw, i }) => (
                    <button
                      key={`${sw.name}-${i}`}
                      type="button"
                      role="radio"
                      aria-checked={i === sel}
                      aria-label={sw.name}
                      tabIndex={i === sel ? 0 : -1}
                      className={[styles.chip, i === sel && styles.chipOn].filter(Boolean).join(' ')}
                      style={{ background: sw.color }}
                      ref={(el) => {
                        chipRefs.current[i] = el;
                      }}
                      onClick={() => setSelected(i)}
                    />
                  ))}
                  {hidden > 0 && (
                    <button
                      type="button"
                      className={styles.more}
                      aria-expanded={open}
                      aria-controls={listId}
                      aria-label={moreLabel}
                      onClick={() => setOpen((v) => !v)}
                    >
                      <svg viewBox="0 0 24 24" className={styles.moreIcon} aria-hidden="true">
                        <path d={open ? 'M5 12h14' : 'M12 5v14M5 12h14'} />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            )}
            {price && <p className={styles.price}>{price}</p>}
          </div>
        )}
      </div>
    </article>
  );
}
```

```css
.root {
  --accent: #111111;

  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  max-inline-size: 640px;
  margin-inline: auto;
  overflow: hidden;
  border-radius: 4px;
  background-color: #f8f8f6;
  color-scheme: light;
  font-family: 'Inter', 'Helvetica Neue', system-ui, sans-serif;
}

.root ::selection {
  background: color-mix(in srgb, var(--accent) 22%, transparent);
}

/* ---------- photo ---------- */

.photoWrap {
  position: relative;
  aspect-ratio: 1.04 / 0.75;
  background-color: #cfcfcc;
  overflow: hidden;
}

.photo {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
  display: block;
  opacity: 0;
  transition: opacity 0.45s ease;
}

.photoOn {
  opacity: 1;
}

.actions {
  position: absolute;
  inset-block-start: 3.2cqi;
  inset-inline-end: 3.2cqi;
  display: flex;
  gap: 1.5cqi;
}

.iconBtn {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  inline-size: max(36px, 4.95cqi);
  block-size: max(36px, 4.95cqi);
  padding: 0;
  border: 1px solid;
  border-radius: max(10px, 1cqi);
  background-color: transparent;
  color: #111111;
  border-color: #111111;
  cursor: pointer;
  transition: background-color 0.18s ease, transform 0.18s ease;
}

.iconBtn:hover {
  background-color: rgba(255, 255, 255, 0.45);
}

.iconBtn:active {
  transform: scale(0.95);
}

.iconBtn:focus-visible,
.chip:focus-visible,
.more:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.icon {
  inline-size: 40%;
  block-size: 40%;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.iconLine {
  fill: none;
}

.iconFilled {
  fill: currentColor;
}

/* ---------- text ---------- */

.body {
  display: grid;
  gap: 5.4cqi;
  padding: 3.8cqi 3.3cqi 3.3cqi;
}

.title {
  margin: 0;
  font-size: clamp(20px, 6.9cqi, 48px);
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.035em;
  color: #000000;
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.metaRow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 24px;
}

.colors {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 2.8cqi;
  min-inline-size: 0;
}

.colorName,
.price {
  margin: 0;
  font-size: clamp(13px, 3.5cqi, 24px);
  font-weight: 400;
  color: #000000;
  line-height: 1.2;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.price {
  margin-inline-start: auto;
  white-space: nowrap;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: max(6px, 1.2cqi);
}

.chip {
  box-sizing: border-box;
  inline-size: max(22px, 3cqi);
  block-size: max(22px, 3cqi);
  padding: 0;
  border: max(2px, 0.28cqi) solid transparent;
  background-clip: padding-box;
  border-radius: max(6px, 0.6cqi);
  cursor: pointer;
  transition: border-color 0.18s ease, transform 0.18s ease;
}

.chip:hover {
  transform: translateY(-2px);
}

.chipOn {
  border-color: #b3b3b0;
}

.more {
  display: grid;
  place-items: center;
  min-inline-size: max(22px, 3cqi);
  block-size: max(22px, 3cqi);
  padding: 0;
  border: 0;
  background-color: transparent;
  color: #000000;
  cursor: pointer;
}

.moreIcon {
  inline-size: clamp(14px, 2.8cqi, 22px);
  block-size: clamp(14px, 2.8cqi, 22px);
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
}

@media (prefers-reduced-motion: reduce) {
  .iconBtn,
  .chip,
  .photo {
    transition: none;
  }
  .iconBtn:active,
  .chip:hover {
    transform: none;
  }
}
```
