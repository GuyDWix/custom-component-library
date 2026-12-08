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
      tilt.style.setProperty('--fm-tx', tx.toFixed(3));
      tilt.style.setProperty('--fm-ty', ty.toFixed(3));
    }
  };

  const onPointerLeave = () => {
    const tilt = tiltRef.current;
    if (tilt) {
      tilt.style.setProperty('--fm-tx', '0');
      tilt.style.setProperty('--fm-ty', '0');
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
