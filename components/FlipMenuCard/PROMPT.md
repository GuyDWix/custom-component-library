Create a custom element called "Flip Menu Card". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: photo, dish name, category (shown large behind the name on desktop), price, back-side details (ingredients, allergens, tasting note), dietary tags, photo grid lines, zoom on the grid squares (hover on desktop, automatic sweep on phones), ribbon text along the wave behind the card (desktop), ribbon curviness (0 straight to 100 very curvy), number of ribbon waves, ribbon height (0 top to 100 bottom). Add other settings if they help.

The site owner must be able to select and style each of these separately: dish photo, card outline, offset backing sheet, photo frame, photo grid lines, wave ribbon, ribbon text, dish name, category word, price sticker, dietary tags, ingredients list, allergens list, chef's note.

```tsx
import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface FlipMenuCardProps {
  photo?: string;
  dishName?: string;
  price?: string;
  tags?: string[];
  category?: string;
  photoGrid?: boolean;
  hoverZoom?: boolean;
  ribbonText?: string;
  ribbonCurviness?: number;
  ribbonWaves?: number;
  ribbonHeight?: number;
  ingredients?: string[];
  allergens?: string[];
  tastingNote?: string;
  ingredientsLabel?: string;
  allergensLabel?: string;
  noteLabel?: string;
  className?: string;
}

const DEFAULT_PHOTO =
  'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?w=900&h=900&q=80&auto=format&fit=crop';

const DEFAULT_INGREDIENTS = [
  'Bucatini',
  'Guanciale',
  'San Marzano tomatoes',
  'Pecorino Romano',
  'Dried chilli',
  'Extra-virgin olive oil',
];

/* The photo is cut into a GRID x GRID mosaic; each square can zoom on its own. */
const GRID = 6;
const CELLS = Array.from({ length: GRID * GRID }, (_, i) => ({ c: i % GRID, r: Math.floor(i / GRID) }));

/* The ribbon: a wave behind the card that its text glides along. */
const RIBBON_FONT = 19;
const RIBBON_SPEED = 0.045; // path units per millisecond
const RIBBON_INTRO_MS = 4500;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/* The wave across the frame, running a little past both edges. At the defaults it makes one full
   wave: it crosses both side margins at mid-height, dips under the card on the left and arcs over its
   top edge on the right.
   curviness 0–100 (0 is a straight band), waves 0.5–4 across the frame, height 0–100 (top to bottom). */
function wavePath(w: number, h: number, curviness: number, waves: number, height: number) {
  const points: string[] = [];
  const amp = h * 0.47 * (clamp(curviness, 0, 100) / 100);
  const mid = h * (clamp(height, 0, 100) / 100);
  const turns = Math.PI * 2 * clamp(waves, 0.5, 4);
  let length = 0;
  let px = 0;
  let py = 0;
  for (let k = 0; k <= 96; k += 1) {
    const along = -0.08 + (k / 96) * 1.16;
    const x = along * w;
    const y = mid + Math.sin(along * turns) * amp;
    if (k > 0) length += Math.hypot(x - px, y - py);
    px = x;
    py = y;
    points.push(`${k === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return { d: points.join(' '), length };
}

/* Split a name into handwritten "words": whitespace and hyphens are the only places a line may break. */
function splitName(name: string) {
  const out: { text: string; gap: boolean }[] = [];
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .forEach((word, wi, all) => {
      const parts = word.match(/[^-–—]+[-–—]?|[-–—]+/g) ?? [word];
      parts.forEach((p, pi) => out.push({ text: p, gap: pi === parts.length - 1 && wi < all.length - 1 }));
    });
  return out;
}

export default function FlipMenuCard({
  photo = DEFAULT_PHOTO,
  dishName = "Rigatoni all'Amatriciana",
  price = '€18',
  tags = ['Spicy'],
  category = 'Pasta',
  photoGrid = true,
  hoverZoom = true,
  ribbonText = 'Fresh pasta · Made in house',
  ribbonCurviness = 100,
  ribbonWaves = 1,
  ribbonHeight = 50,
  ingredients = DEFAULT_INGREDIENTS,
  allergens = ['Gluten', 'Dairy'],
  tastingNote = 'The chilli is a whisper, not a shout. Ask for extra pecorino if you like it bold — Nonna always did.',
  ingredientsLabel = 'Ingredients',
  allergensLabel = 'Allergens',
  noteLabel = "Chef's note",
  className,
}: FlipMenuCardProps) {
  const [flipped, setFlipped] = useState(false);
  const [flipping, setFlipping] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [inView, setInView] = useState(true);
  const [seen, setSeen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const waveId = `fm-wave-${uid}`;

  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const inViewRef = useRef(inView);
  inViewRef.current = inView;

  const rootRef = useRef<HTMLElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const flipTimer = useRef<number | undefined>(undefined);
  const press = useRef({ x: 0, y: 0, moved: false });

  const matRef = useRef<HTMLDivElement>(null);
  const [matSize, setMatSize] = useState({ w: 0, h: 0 });
  const ribbonTextRef = useRef<SVGTextElement>(null);
  const textPathRef = useRef<SVGTextPathElement>(null);
  const stageHover = useRef(false);
  const wakeRibbon = useRef<() => void>(() => {});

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
        if (entry.isIntersecting) setSeen(true);
      },
      { threshold: 0.35 },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  useEffect(() => () => window.clearTimeout(flipTimer.current), []);

  const showPhoto = Boolean(photo) && !photoFailed;

  /* The ribbon is drawn to the frame's real size, so its text keeps a steady size at any width. */
  useEffect(() => {
    const mat = matRef.current;
    if (!mat) return;
    const ro = new ResizeObserver(() => {
      const w = mat.offsetWidth;
      const h = mat.offsetHeight;
      setMatSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    });
    ro.observe(mat);
    return () => ro.disconnect();
  }, []);

  // only the wide desktop frame has tablecloth to spare around the card for the ribbon
  const ribbonLabel = ribbonText.trim();
  const ribbonOn = Boolean(ribbonLabel) && matSize.w >= 600;
  const ribbonUnit = `${ribbonLabel}  ·  `;
  const wave = ribbonOn ? wavePath(matSize.w, matSize.h, ribbonCurviness, ribbonWaves, ribbonHeight) : null;
  // enough copies to cover the whole wave even if the owner sets the ribbon text smaller
  const ribbonRepeats = wave
    ? Math.ceil((wave.length * 1.3) / Math.max(1, ribbonUnit.length * RIBBON_FONT * 0.42)) + 2
    : 0;
  const ribbonRun = ribbonOn ? ribbonUnit.repeat(ribbonRepeats) : '';

  /* The ribbon's text glides along the wave for a few seconds once the card is seen,
     then again whenever the mouse is over the component; it rests off-screen. */
  useEffect(() => {
    const textPath = textPathRef.current;
    const text = ribbonTextRef.current;
    if (!ribbonOn || !textPath || !text || reduced) return;

    let unitLength = text.getComputedTextLength() / ribbonRepeats;
    document.fonts?.ready.then(() => {
      unitLength = text.getComputedTextLength() / ribbonRepeats;
    });
    let offset = -unitLength * 0.3;
    let raf = 0;
    let last = 0;
    let introUntil = 0;
    textPath.setAttribute('startOffset', offset.toFixed(1));

    const tick = (now: number) => {
      const running = inViewRef.current && (stageHover.current || now < introUntil);
      if (!running) {
        raf = 0;
        last = 0;
        return;
      }
      const dt = last ? Math.min(now - last, 50) : 16;
      last = now;
      offset -= dt * RIBBON_SPEED;
      if (offset <= -unitLength) offset += unitLength;
      textPath.setAttribute('startOffset', offset.toFixed(1));
      raf = requestAnimationFrame(tick);
    };

    const wake = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    wakeRibbon.current = wake;

    const introTimer = seen
      ? window.setTimeout(() => {
          introUntil = performance.now() + RIBBON_INTRO_MS;
          wake();
        }, 600)
      : 0;

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(introTimer);
      wakeRibbon.current = () => {};
    };
  }, [seen, reduced, ribbonOn, ribbonRepeats, ribbonRun, wave?.d]);

  const onStageEnter = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    stageHover.current = true;
    wakeRibbon.current();
  };

  const onStageLeave = () => {
    stageHover.current = false;
  };

  useEffect(() => {
    setPhotoFailed(false);
  }, [photo]);

  const toggleFlip = useCallback(() => {
    setFlipped((f) => !f);
    if (reducedRef.current) return;
    setFlipping(true);
    window.clearTimeout(flipTimer.current);
    flipTimer.current = window.setTimeout(() => setFlipping(false), 980);
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    press.current = { x: e.clientX, y: e.clientY, moved: false };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) press.current.moved = true;
    if (e.pointerType !== 'mouse' || reducedRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const tx = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1) - 0.5;
    const ty = Math.min(Math.max((e.clientY - rect.top) / rect.height, 0), 1) - 0.5;
    const tilt = tiltRef.current;
    if (tilt) {
      tilt.style.setProperty('--tx', tx.toFixed(3));
      tilt.style.setProperty('--ty', ty.toFixed(3));
    }
  };

  const onPointerLeave = () => {
    const tilt = tiltRef.current;
    if (tilt) {
      tilt.style.setProperty('--tx', '0');
      tilt.style.setProperty('--ty', '0');
    }
  };

  const onKeyFlip = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    toggleFlip();
  };

  const onClickFlip = () => {
    if (press.current.moved) return;
    toggleFlip();
  };

  const rootClasses = [styles.root, className].filter(Boolean).join(' ');
  const monogram = (Array.from(dishName.trim())[0] ?? '·').toUpperCase();

  // Fit the handwriting to the slip so no word ever has to break mid-word.
  const nameWords = splitName(dishName);
  const longest = Math.max(1, ...dishName.split(/[\s\-–—]+/).map((w) => w.length));
  const total = dishName.trim().length;
  const cap = total > 46 ? 7.6 : total > 30 ? 10 : 14;
  // the script runs a little over two fifths of an em per letter
  const fit = Math.max(3.4, Math.min(cap, 79 / (longest * 0.42)));

  // The big category word behind the name fills its column; bold condensed caps run ~half an em.
  // A short one sits on one line; a long one wraps, sized so its longest word still fits.
  const categoryText = category.trim();
  const categoryLongest = Math.max(1, ...categoryText.split(/\s+/).map((w) => w.length));
  const categorySize = Math.max(
    8,
    Math.min(categoryText.length > 14 ? 16 : 34, 92 / (Math.max(categoryLongest, categoryText.length > 14 ? 1 : categoryText.length) * 0.5)),
  );

  // Each word is written in after the one before it, taking longer for longer words.
  let writeAt = 0.45;
  const writeTimes = nameWords.map((w) => {
    const start = writeAt;
    const length = 0.16 + w.text.length * 0.05;
    writeAt += length + 0.06;
    return { start, length };
  });

  // "€18" or "$ 1.99": a leading currency mark is set small and raised; anything else prints as written.
  const priceParts = price.trim().match(/^([^\d\s]{1,3})\s?(\d[\d.,]*)$/);
  const figure = priceParts ? priceParts[2] : price;
  const priceSize = figure.length > 8 ? 4.8 : figure.length > 5 ? 6 : figure.length > 3 ? 7.4 : 10.5;

  return (
    <section
      ref={rootRef}
      className={rootClasses}
      data-flipped={flipped}
      data-flipping={flipping}
      data-crossfade={reduced}
      data-inview={inView}
      data-grid={photoGrid}
      data-zoom={photoGrid && hoverZoom}
      data-seen={seen}
      onPointerEnter={onStageEnter}
      onPointerLeave={onStageLeave}
    >
      <div className={styles.mat} ref={matRef}>
        {ribbonOn && wave && (
          <svg
            className={styles.ribbon}
            width={matSize.w}
            height={matSize.h}
            viewBox={`0 0 ${matSize.w} ${matSize.h}`}
            aria-hidden="true"
            focusable="false"
          >
            <path id={waveId} className={styles.ribbonBand} d={wave.d} />
            <text ref={ribbonTextRef} className={styles.ribbonText} dominantBaseline="central">
              <textPath ref={textPathRef} href={`#${waveId}`} startOffset="0">
                {ribbonRun}
              </textPath>
            </text>
          </svg>
        )}
        <div
          ref={tiltRef}
          className={styles.tilt}
          role="button"
          tabIndex={0}
          aria-pressed={flipped}
          aria-label={`${dishName} menu card. Press to flip for ingredients, allergens and a tasting note.`}
          onClick={onClickFlip}
          onKeyDown={onKeyFlip}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
        >
        <div className={styles.stack}>
          <div className={styles.liftInner}>
            <div className={styles.flipper}>
              {/* ───────── FRONT ───────── */}
              <div className={`${styles.face} ${styles.faceFront}`} aria-hidden={flipped}>
                <div className={styles.paper}>
                  <div className={styles.frontInner}>
                    <div className={styles.colPhoto}>
                    <figure className={styles.polaroid}>
                      <div className={styles.photo}>
                      <div className={styles.print}>
                        {showPhoto ? (
                          <>
                            <img
                              className={styles.heroImg}
                              src={photo}
                              alt={`${dishName}, plated`}
                              draggable={false}
                              loading="lazy"
                              onError={() => setPhotoFailed(true)}
                            />
                            {photoGrid && (
                              <span className={styles.grid} aria-hidden="true">
                                {CELLS.map(({ c, r }) => (
                                  <span
                                    key={`${c}-${r}`}
                                    className={styles.cell}
                                    style={
                                      {
                                        '--c': c,
                                        '--r': r,
                                        // order of the phone's sweep: row by row, snaking back and forth
                                        '--o': r * GRID + (r % 2 === 0 ? c : GRID - 1 - c),
                                      } as CSSProperties
                                    }
                                  >
                                    <img className={styles.cellImg} src={photo} alt="" draggable={false} loading="lazy" />
                                  </span>
                                ))}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className={styles.fallback} aria-hidden="true">
                            <span className={styles.fbPlate}>
                              <span className={styles.fbMono}>{monogram}</span>
                            </span>
                          </span>
                        )}
                      </div>

                      {price && (
                        <span className={styles.sticker}>
                          <span className={styles.stickerDisc}>
                            <span className={styles.stickerText} style={{ '--fm-price': priceSize } as CSSProperties}>
                              {priceParts ? (
                                <>
                                  <span className={styles.priceCur}>{priceParts[1]}</span>
                                  {priceParts[2]}
                                </>
                              ) : (
                                price
                              )}
                            </span>
                          </span>
                        </span>
                      )}
                      </div>

                      {tags.length > 0 ? (
                        <ul className={styles.tags}>
                          {tags.map((tag, i) => (
                            <li key={i} className={styles.tag}>
                              {tag}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className={styles.blank} aria-hidden="true" />
                      )}
                    </figure>
                    </div>

                    <div className={styles.colText} style={{ '--fm-cat': categorySize.toFixed(2) } as CSSProperties}>
                    {categoryText && <p className={styles.category}>{categoryText}</p>}
                    <h3 className={styles.name} style={{ '--fm-name': fit.toFixed(2) } as CSSProperties}>
                      {nameWords.map((w, i) => (
                        <Fragment key={i}>
                          <span
                            className={styles.word}
                            style={
                              {
                                '--w-at': `${writeTimes[i].start.toFixed(2)}s`,
                                '--w-len': `${writeTimes[i].length.toFixed(2)}s`,
                              } as CSSProperties
                            }
                          >
                            {w.text}
                          </span>
                          {w.gap ? ' ' : null}
                        </Fragment>
                      ))}
                    </h3>
                    </div>
                  </div>
                </div>
              </div>

              {/* ───────── BACK ───────── */}
              <div className={`${styles.face} ${styles.faceBack}`} aria-hidden={!flipped}>
                <div className={`${styles.paper} ${styles.paperBack}`}>
                  <div className={styles.backInner}>
                    <div className={styles.backMain}>
                      <p className={styles.backTitle} style={{ '--fm-name': fit.toFixed(2) } as CSSProperties}>
                        {dishName}
                      </p>

                      {ingredients.length > 0 && (
                        <section className={styles.rise} style={{ '--d': '0.34s' } as CSSProperties}>
                          <h4 className={styles.sectionLabel}>{ingredientsLabel}</h4>
                          <ol className={styles.ingredientList}>
                            {ingredients.map((item, i) => (
                              <li key={i} className={styles.ingredient}>
                                {item}
                              </li>
                            ))}
                          </ol>
                        </section>
                      )}

                      {allergens.length > 0 && (
                        <section className={styles.rise} style={{ '--d': '0.44s' } as CSSProperties}>
                          <h4 className={styles.sectionLabel}>{allergensLabel}</h4>
                          <ul className={styles.allergens}>
                            {allergens.map((item, i) => (
                              <li key={i} className={styles.allergen} style={{ '--i': i } as CSSProperties}>
                                {item}
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                    </div>

                    {tastingNote && (
                      <section className={`${styles.noteStrip} ${styles.rise}`} style={{ '--d': '0.56s' } as CSSProperties}>
                        <h4 className={styles.noteLabel}>{noteLabel}</h4>
                        <p className={styles.note}>{tastingNote}</p>
                      </section>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>
    </section>
  );
}
```

```css
/* ───────── stage: a plain cream page, the card framed in a torn gingham mat ───────── */

.root {
  /* the two colours an owner picks in the editor: the wave ribbon and the words running along it */
  --ribbon: #4a6fc4;
  --ribbon-text: #fffaee;

  --font-hand: 'Yellowtail';
  --font-display: 'Oswald';
  --font-serif: 'Instrument Serif';
  --font-ui: 'Instrument Sans';
  --mat-cell: clamp(9px, 1.7cqw, 17px);

  position: relative;
  isolation: isolate;
  container: fm-root / inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  display: grid;
  justify-items: center;
  padding: clamp(30px, 5.4cqw, 64px) clamp(14px, 4cqw, 40px) clamp(38px, 6cqw, 72px);
  border-radius: 24px;
  overflow: clip;
  background: #fbf1db;
  color: #2a1c14;
  font-family: var(--font-ui), system-ui, -apple-system, 'Segoe UI', sans-serif;
  font-weight: 500;
  /* the lettering faces come in one weight; never let the browser fake a bold version */
  font-synthesis: none;
}

.root::selection {
  background: #c43a14;
  color: #fbf5e4;
}

/* a torn gingham mat framing the slip, like a picnic-blanket mount */

.mat {
  position: relative;
  box-sizing: border-box;
  inline-size: min(100%, calc(490px + clamp(44px, 7.6cqw, 76px)));
  display: grid;
  place-items: center;
  padding: clamp(20px, 3.6cqw, 36px);
  border-radius: 3.2% 4.2% 2.6% 3.8% / 4% 2.4% 4.4% 2.8%;
  background-color: #fceef0;
  background-image:
    repeating-linear-gradient(
      90deg,
      rgba(193, 46, 52, 0.42) 0,
      rgba(193, 46, 52, 0.42) calc(var(--mat-cell) / 2),
      transparent calc(var(--mat-cell) / 2),
      transparent var(--mat-cell)
    ),
    repeating-linear-gradient(
      0deg,
      rgba(193, 46, 52, 0.42) 0,
      rgba(193, 46, 52, 0.42) calc(var(--mat-cell) / 2),
      transparent calc(var(--mat-cell) / 2),
      transparent var(--mat-cell)
    );
  filter:
    drop-shadow(0 1.6cqw 2.4cqw rgba(60, 16, 10, 0.22))
    drop-shadow(0 0.3cqw 0.5cqw rgba(60, 16, 10, 0.16));
}

/* ───────── the slip on the counter ───────── */

.tilt {
  position: relative;
  container: fm-card / inline-size;
  inline-size: 100%;
  perspective: 1800px;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  border-radius: 1.4cqw;
}

.tilt:focus-visible {
  outline: 2px solid #fffcef;
  outline-offset: 10px;
}

.stack {
  position: relative;
  transform: rotate(var(--slant, -1.2deg)) rotateX(calc(var(--ty, 0) * -2.6deg)) rotateY(calc(var(--tx, 0) * 3.4deg));
  transition: transform 320ms ease-out;
}

.liftInner {
  position: relative;
  perspective: 1500px;
  transform-style: preserve-3d;
}

.flipper {
  display: grid;
  min-block-size: 136cqw;
  transform-style: preserve-3d;
  transform-origin: 50% 54%;
  transition: transform 900ms cubic-bezier(0.3, 1.22, 0.42, 1);
}

/* ───────── a printed menu card (both sides share this) ───────── */

/* flat cream card with a solid vermilion sheet peeking out behind it, up and to the right */
.face {
  grid-area: 1 / 1;
  position: relative;
  display: grid;
  background: #fbf4e4;
  box-shadow: 1.2cqw -1cqw 0 0 #e2471b;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}

.paper {
  grid-area: 1 / 1;
  position: relative;
  min-block-size: 0;
  overflow: clip;
  background: #fbf4e4;
}

/* a faint print grain, so the cream reads as card stock rather than a screen fill */
.paper::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.32  0 0 0 0 0.22  0 0 0 0 0.1  0 0 0 .55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
  mix-blend-mode: multiply;
  opacity: 0.18;
}

/* the thin printed outline around the card's edge */
.paper::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  border: max(1px, 0.22cqw) solid #e2471b;
}

.faceFront {
  z-index: 1;
}

.faceBack {
  transform: rotateY(180deg);
  contain: size;
  grid-template-rows: minmax(0, 1fr);
  color: #c43a14;
}

[data-flipped='true'] .flipper {
  transform: rotateY(180deg);
}

[data-inview='false'] .stack {
  transition: none;
}

/* ───────── front: a mosaic photo, a price sticker, the name in script ───────── */

.frontInner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  min-block-size: 100%;
  padding: 7cqw 5cqw 8cqw;
}

/* the photo sits in a flat printed frame: a cream border and a thin vermilion rule, no shadow */
.polaroid {
  position: relative;
  margin: 0 auto;
  inline-size: 94%;
  padding: 2.4cqw 2.4cqw 0;
  background: #fffaee;
  border: max(1px, 0.22cqw) solid #e2471b;
}

.photo {
  position: relative;
}

.print {
  position: relative;
  z-index: 1;
  aspect-ratio: 1;
  overflow: hidden;
  background: #2b2623;
}

.heroImg {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
  filter: saturate(1.1) contrast(1.05);
}

.grid {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  grid-template-rows: repeat(6, 1fr);
}

/* the vermilion rules of the grid, printed over the photo like the menu's tablecloth grid */
.grid::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    linear-gradient(90deg, #e2471b 1px, transparent 1px) 0 0 / calc(100% / 6) 100%,
    linear-gradient(180deg, #e2471b 1px, transparent 1px) 0 0 / 100% calc(100% / 6);
}

/* Each square holds its own slice of the photo. Hovered, it grows over its neighbours like a loupe,
   anchored toward the middle of the photo so edge squares grow inward and are never cut off. */
.cell {
  position: relative;
  overflow: hidden;
  transform-origin: calc(var(--c) * 20%) calc(var(--r) * 20%);
  transition:
    transform 380ms cubic-bezier(0.3, 1.22, 0.42, 1),
    box-shadow 380ms cubic-bezier(0.3, 1.22, 0.42, 1);
}

.cellImg {
  position: absolute;
  inset-inline-start: calc(var(--c) * -100%);
  inset-block-start: calc(var(--r) * -100%);
  inline-size: 600%;
  block-size: 600%;
  max-inline-size: none;
  object-fit: cover;
  filter: saturate(1.1) contrast(1.05);
  /* zoom into the centre of this square's own slice */
  transform-origin: calc((var(--c) + 0.5) * 100% / 6) calc((var(--r) + 0.5) * 100% / 6);
  transition: transform 380ms cubic-bezier(0.3, 1.22, 0.42, 1);
}

@media (hover: hover) {
  /* only the picture grows: no frame, just a soft shadow so the magnified square lifts off the photo */
  [data-zoom='true'] .cell:hover {
    z-index: 2;
    transform: scale(1.8);
    box-shadow: 0 1.2cqw 2.6cqw -0.4cqw rgba(40, 12, 4, 0.45);
  }

  [data-zoom='true'] .cell:hover .cellImg {
    transform: scale(1.25);
  }
}

/* On phones (touch screens, and the narrow portrait card everywhere) the zoom plays by itself: once the
   card is seen, the squares zoom one after another, row by row, snaking back and forth (about five
   seconds), then rest for about seven seconds and sweep again. It pauses while the card is off-screen. */
@media (hover: none) {
  [data-zoom='true'][data-crossfade='false'][data-seen='true'] .cell {
    animation: fm-cell 12s ease-in-out calc(1.2s + var(--o, 0) * 150ms) infinite;
  }
}

@container fm-card (max-width: 499.98px) {
  [data-zoom='true'][data-crossfade='false'][data-seen='true'] .cell {
    animation: fm-cell 12s ease-in-out calc(1.2s + var(--o, 0) * 150ms) infinite;
  }
}

[data-inview='false'] .cell {
  animation-play-state: paused;
}

/* with a mouse over the card the automatic sweep steps aside, so the hover zoom answers the pointer;
   it starts again when the mouse leaves */
@media (hover: hover) {
  [data-zoom][data-crossfade][data-seen] .tilt:hover .cell {
    animation: none;
  }
}

/* ───────── the ribbon: a blue wave behind the card, its text gliding along it (wide frame only) ───────── */

.ribbon {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.ribbonBand {
  fill: none;
  stroke: var(--ribbon);
  stroke-width: 42px;
}

/* font, size and spacing can be restyled by selecting the ribbon text in the editor */
.ribbonText {
  font-family: var(--font-display), 'Arial Narrow', Impact, sans-serif;
  font-weight: 700;
  font-size: 19px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  fill: var(--ribbon-text);
}

.tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4cqw 0;
  box-sizing: border-box;
  min-block-size: 12.5cqw;
  margin: 0;
  padding: 8.5cqw 18cqw 2.6cqw 1cqw;
  list-style: none;
  font-family: var(--font-display), 'Arial Narrow', Impact, sans-serif;
  font-weight: 700;
  font-size: max(12px, 4.2cqw);
  line-height: 1.25;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: #c43a14;
}

.tag {
  white-space: nowrap;
}

.tag + .tag::before {
  content: '';
  display: inline-block;
  inline-size: 0.9cqw;
  block-size: 0.9cqw;
  margin-inline: 1.8cqw;
  border-radius: 50%;
  vertical-align: middle;
  background: #e2471b;
}

.blank {
  display: block;
  block-size: 12.5cqw;
}

/* price: a solid red sale disc with the price in bold condensed caps, slapped over the corner */
.sticker {
  position: absolute;
  z-index: 3;
  inset-inline-end: -5cqw;
  inset-block-start: 100%;
  inline-size: 30cqw;
  aspect-ratio: 1;
  transform: translateY(-58%) rotate(9deg);
}

/* a solid red supermarket "sale" disc with a faint printed grain; it rocks gently from side to side */
.stickerDisc {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  inline-size: 100%;
  block-size: 100%;
  padding: 3.6cqw;
  border-radius: 50%;
  background:
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.25  0 0 0 0 0.02  0 0 0 0 0.02  0 0 0 .22 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"),
    #d1301f;
  transform-origin: 50% 50%;
}

.stickerText {
  position: relative;
  font-family: var(--font-display), 'Arial Narrow', Impact, sans-serif;
  font-weight: 700;
  font-size: calc(var(--fm-price, 8.6) * 1cqw);
  line-height: 0.95;
  letter-spacing: 0;
  text-align: center;
  text-transform: uppercase;
  text-wrap: balance;
  word-break: keep-all;
  overflow-wrap: normal;
  color: #fbf1df;
}

/* the currency mark sits small and raised beside the figure, as on a printed sale sticker */
.priceCur {
  display: inline-block;
  margin-inline-end: 0.04em;
  font-size: 0.5em;
  vertical-align: 0.72em;
}

/* the dish name in vermilion script, centred like a printed menu heading; never breaks inside a word */

.name {
  position: relative;
  margin: 0;
  padding-block-start: 6.5cqw;
  font-family: var(--font-hand), 'Brush Script MT', cursive;
  font-weight: 700;
  font-size: calc(var(--fm-name, 9.6) * 1cqw);
  line-height: 1.02;
  letter-spacing: 0;
  text-align: center;
  color: #c43a14;
  text-wrap: balance;
  word-break: keep-all;
  overflow-wrap: normal;
  hyphens: manual;
}

.word {
  display: inline-block;
}

[data-crossfade='false'] .word {
  animation: fm-write var(--w-len, 0.4s) cubic-bezier(0.5, 0, 0.3, 1) var(--w-at, 0.45s) both;
}

/* the dish's category, set huge in soft blue behind the name; only the wide desktop card has room for it */
.category {
  display: none;
}

/* photo fallback (no photo / photo failed) */

.fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: #f3e6e2;
}

.fbPlate {
  display: grid;
  place-items: center;
  inline-size: 74%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: #fffcf4;
  box-shadow:
    inset 0 0 0 1.4cqw #fffcf4,
    inset 0 0 0 1.8cqw #e2471b;
}

.fbMono {
  font-family: var(--font-hand), 'Brush Script MT', cursive;
  font-weight: 700;
  font-size: 24cqw;
  line-height: 1;
  color: #c43a14;
}

/* ───────── back: the same cream card, printed like a menu in vermilion ───────── */

.backInner {
  position: absolute;
  inset: 0;
  z-index: 1;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 4cqw;
  padding: 8cqw 8cqw 7.5cqw;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: rgba(226, 71, 27, 0.5) transparent;
}

.backMain {
  display: flex;
  flex-direction: column;
  gap: 3.6cqw;
}

.backTitle {
  margin: 0;
  font-family: var(--font-hand), 'Brush Script MT', cursive;
  font-weight: 700;
  font-size: calc(var(--fm-name, 9.6) * 0.64cqw);
  line-height: 1.04;
  text-align: center;
  color: #c43a14;
  word-break: keep-all;
  overflow-wrap: normal;
  text-wrap: balance;
}

.sectionLabel {
  margin: 0 0 0.6cqw;
  font-family: var(--font-display), 'Arial Narrow', Impact, sans-serif;
  font-weight: 700;
  font-size: max(12px, 4.2cqw);
  line-height: 1.1;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: #c43a14;
}

/* each ingredient on its own dashed line in a narrow serif, with a circled number, like the menu's rows */
.ingredientList {
  list-style: none;
  margin: 0;
  padding: 0;
  counter-reset: fm-ing;
  font-family: var(--font-serif), 'Times New Roman', Georgia, serif;
  font-weight: 400;
  font-size: 6.2cqw;
  line-height: 1.05;
  letter-spacing: -0.01em;
  color: #c43a14;
}

.ingredient {
  counter-increment: fm-ing;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 3cqw;
  padding: 1.1cqw 0 0.7cqw;
  border-block-end: max(1px, 0.2cqw) dashed #e2471b;
}

.ingredient::after {
  content: counter(fm-ing);
  flex: none;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  inline-size: 5.8cqw;
  aspect-ratio: 1;
  margin-block-end: 0.3cqw;
  border: max(1px, 0.2cqw) solid #e2471b;
  border-radius: 50%;
  font-family: var(--font-display), 'Arial Narrow', Impact, sans-serif;
  font-weight: 700;
  font-size: max(11px, 3.6cqw);
  line-height: 1;
  letter-spacing: 0;
}

.allergens {
  display: flex;
  flex-wrap: wrap;
  gap: 1.6cqw 1.8cqw;
  list-style: none;
  margin: 0;
  padding: 0;
}

.allergen {
  display: inline-flex;
  padding: 1.1cqw 3.2cqw 1cqw;
  border: max(1px, 0.2cqw) solid #e2471b;
  border-radius: 999px;
  font-family: var(--font-display), 'Arial Narrow', Impact, sans-serif;
  font-weight: 700;
  font-size: max(12px, 3.6cqw);
  line-height: 1.1;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: #c43a14;
}

/* the chef's note: a ruled box printed at the foot of the card */

.noteStrip {
  position: relative;
  margin-block-start: auto;
  padding: 3.2cqw 4.2cqw 3.4cqw;
  border: max(1px, 0.22cqw) solid #e2471b;
  background: #fffaee;
  flex: none;
}

.noteLabel {
  margin: 0 0 1.2cqw;
  font-family: var(--font-display), 'Arial Narrow', Impact, sans-serif;
  font-weight: 700;
  font-size: max(12px, 4.2cqw);
  line-height: 1.1;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: #c43a14;
}

.note {
  margin: 0;
  font-family: var(--font-ui), system-ui, -apple-system, 'Segoe UI', sans-serif;
  font-weight: 500;
  font-size: max(13px, 4.1cqw);
  line-height: 1.38;
  color: #c43a14;
}

/* ───────── motion ───────── */

[data-crossfade='false'] .tilt {
  animation: fm-drop 760ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

[data-crossfade='false'] .sticker {
  animation: fm-slap 520ms cubic-bezier(0.3, 0.8, 0.3, 1) 700ms both;
}

/* once it lands, the sticker rocks gently side to side for a few seconds, then rests;
   it rocks again for as long as the card is hovered */
[data-crossfade='false'] .stickerDisc {
  animation: fm-sway 2000ms ease-in-out 1250ms 2;
}

@media (hover: hover) {
  [data-crossfade='false'] .tilt:hover .stickerDisc {
    animation: fm-sway 2000ms ease-in-out infinite;
  }
}

[data-inview='false'] .stickerDisc {
  animation-play-state: paused;
}

/* turning the card over: lift an edge, swing, drop it flat */

[data-flipping='true'] .liftInner {
  animation: fm-lift 980ms cubic-bezier(0.4, 0, 0.25, 1);
}

[data-flipped='true'] .rise {
  animation: fm-rise 460ms cubic-bezier(0.22, 1, 0.36, 1) both;
  animation-delay: var(--d, 0.4s);
}

/* reduced motion: no turning, a quiet crossfade between the two sides */

[data-crossfade='true'] .flipper {
  transform: none;
  transition: none;
}

[data-crossfade='true'] .faceBack {
  transform: none;
}

[data-crossfade='true'] .face {
  transition: opacity 220ms ease;
}

[data-crossfade='true'] .faceFront,
[data-crossfade='true'][data-flipped='true'] .faceBack {
  opacity: 1;
}

[data-crossfade='true'][data-flipped='true'] .faceFront,
[data-crossfade='true'] .faceBack {
  opacity: 0;
}

[data-crossfade='true'] .faceBack {
  z-index: 0;
}

[data-crossfade='true'][data-flipped='true'] .faceBack {
  z-index: 2;
}

[data-crossfade='true'] .stack,
[data-crossfade='true'] .cell,
[data-crossfade='true'] .cellImg {
  transition: none;
}

[data-crossfade='true'] .rise {
  animation-delay: calc(var(--d, 0.4s) - 0.34s);
}

@media (prefers-reduced-motion: reduce) {
  .tilt,
  .sticker,
  .stickerDisc,
  .word,
  .category,
  .cell {
    animation: none !important;
  }

  .cell,
  .cellImg {
    transition: none !important;
  }
}

/* ───────── wide stages: a landscape slip, photo on the left, the name written large beside it ───────── */

.colText {
  margin-block-start: auto;
}

/* on desktop the card sits smaller inside a wider band of picnic tablecloth */
@container fm-root (min-width: 640px) {
  .mat {
    inline-size: min(100%, 1000px);
    padding: clamp(32px, 5cqw, 60px) clamp(40px, 8.5cqw, 104px);
  }
}
/* The slip is now about twice as wide. Each column becomes its own sizing box, so everything inside
   keeps the proportions it has on the portrait card; only the slip's own frame is rescaled here. */
@container fm-card (min-width: 500px) {
  .tilt {
    --slant: -1deg;
  }

  .flipper {
    min-block-size: 58cqw;
  }

  .face {
    box-shadow: 0.65cqw -0.55cqw 0 0 #e2471b;
  }

  .paper::before {
    border-width: max(1px, 0.12cqw);
  }

  .frontInner {
    display: grid;
    grid-template-columns: 1.3fr 1fr;
    align-items: center;
    column-gap: 4cqw;
    padding: 4cqw 5.5cqw 4.5cqw 4.5cqw;
  }

  .colPhoto,
  .colText {
    container-type: inline-size;
    min-inline-size: 0;
  }

  .polaroid {
    inline-size: 100%;
  }

  .colText {
    align-self: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-block-start: 0;
  }

  .category {
    display: block;
    margin: 0;
    font-family: var(--font-display), 'Arial Narrow', Impact, sans-serif;
    font-weight: 700;
    font-size: calc(var(--fm-cat, 30) * 1cqw);
    line-height: 0.85;
    letter-spacing: -0.01em;
    text-align: center;
    text-transform: uppercase;
    text-wrap: balance;
    word-break: keep-all;
    overflow-wrap: normal;
    color: #c4d7ec;
  }

  [data-crossfade='false'] .category {
    animation: fm-rise-soft 700ms cubic-bezier(0.22, 1, 0.36, 1) 250ms both;
  }

  /* the name is written over the lower half of the category word */
  .name {
    position: relative;
    z-index: 1;
    font-size: calc(var(--fm-name, 9.6) * 1.2cqw);
    padding-block-start: 0;
  }

  .category + .name {
    margin-block-start: calc(var(--fm-cat, 30) * -0.42cqw);
  }

  .backInner {
    display: grid;
    grid-template-columns: 1.15fr 1fr;
    align-items: center;
    gap: 2.5cqw 5cqw;
    padding: 5.5cqw 6cqw 6cqw 5.5cqw;
  }

  .backMain {
    container-type: inline-size;
    min-inline-size: 0;
    gap: 2.3cqw;
  }

  .noteStrip {
    container-type: inline-size;
    min-inline-size: 0;
    margin-block-start: 0;
    padding: 3.4cqw 3cqw 2.8cqw;
  }

  .noteLabel {
    font-size: max(12px, 4.6cqw);
  }

  .note {
    font-size: max(13px, 5.6cqw);
  }
}

/* ───────── keyframes ───────── */

@keyframes fm-drop {
  0% {
    opacity: 0;
    transform: translateY(-3cqw) rotate(1.6deg) scale(1.03);
  }
  55% {
    opacity: 1;
  }
  100% {
    opacity: 1;
    transform: none;
  }
}

@keyframes fm-sway {
  0%,
  100% {
    transform: none;
  }
  25% {
    transform: translateX(-0.7cqw) rotate(-7deg);
  }
  75% {
    transform: translateX(0.7cqw) rotate(7deg);
  }
}

/* each word is written in, left to right, as if by a pen */
@keyframes fm-write {
  from {
    clip-path: inset(-30% 100% -30% -12%);
  }
  to {
    clip-path: inset(-30% -12% -30% -12%);
  }
}

@keyframes fm-rise-soft {
  from {
    opacity: 0;
    transform: translateY(2cqw) scale(0.96);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes fm-slap {
  0% {
    opacity: 0;
    transform: translateY(calc(-58% - 2cqw)) rotate(24deg) scale(1.4);
  }
  58% {
    opacity: 1;
    transform: translateY(-58%) rotate(6deg) scale(0.93);
  }
  100% {
    opacity: 1;
    transform: translateY(-58%) rotate(9deg) scale(1);
  }
}

/* one square's turn in the phone sweep: a gentle zoom of about half a second, then rest until next cycle */
@keyframes fm-cell {
  0% {
    z-index: 2;
    transform: none;
    box-shadow: 0 0 0 rgba(40, 12, 4, 0);
  }
  2.6% {
    z-index: 2;
    transform: scale(1.65);
    box-shadow: 0 1cqw 2.4cqw -0.4cqw rgba(40, 12, 4, 0.42);
  }
  6.5% {
    z-index: 2;
    transform: none;
    box-shadow: 0 0 0 rgba(40, 12, 4, 0);
  }
  6.6%,
  100% {
    z-index: 0;
    transform: none;
    box-shadow: 0 0 0 rgba(40, 12, 4, 0);
  }
}

@keyframes fm-lift {
  0% {
    transform: translateY(0) rotate(0deg) scale(1);
  }
  16% {
    transform: translateY(-1.6cqw) rotate(-1.4deg) scale(1.025);
  }
  46% {
    transform: translateY(-4.2cqw) rotate(2.4deg) scale(1.07);
  }
  74% {
    transform: translateY(-1.8cqw) rotate(-1.2deg) scale(1.035);
  }
  89% {
    transform: translateY(0.5cqw) rotate(0.5deg) scale(0.995);
  }
  100% {
    transform: translateY(0) rotate(0deg) scale(1);
  }
}

@keyframes fm-rise {
  from {
    opacity: 0;
    transform: translateY(2cqw);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
```
