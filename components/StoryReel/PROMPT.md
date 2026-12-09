Create a custom element called "Story Reel". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: slides (photo, caption and alt text for each), seconds per slide (default 5, from 1.5 to 15), start playing automatically (default on), repeat from the start (default on), arrow buttons: hidden, on the photo, or in the bottom panel (default bottom panel), color mode: dark or light (default dark), show pause button (default on), show slide numbers (default on), show more text (default "Show more"), show less text (default "Show less"). Add other settings if they help.

The site owner must be able to select and style each of these separately: card frame, progress bar, photo, caption, show more link, arrow buttons, play/pause button, slide numbers.

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface StoryReelSlide {
  image?: string;
  caption?: string;
  alt?: string;
}

export type StoryReelArrowButtons = 'hidden' | 'onPhoto' | 'belowPhoto';
export type StoryReelColorMode = 'dark' | 'light';

export interface StoryReelProps {
  slides?: StoryReelSlide[];
  secondsPerSlide?: number;
  autoPlay?: boolean;
  loop?: boolean;
  arrowButtons?: StoryReelArrowButtons;
  colorMode?: StoryReelColorMode;
  showPauseButton?: boolean;
  showSlideNumbers?: boolean;
  showMoreLabel?: string;
  showLessLabel?: string;
  className?: string;
}

export const defaultSlides: StoryReelSlide[] = [
  {
    image: 'https://images.unsplash.com/photo-1559339352-11d035aa65de?q=80&w=760&h=950&auto=format&fit=crop',
    alt: 'Candlelit tables in the dining room at dusk',
    caption: 'Doors at six — the room still smells of cedar, citrus and fresh paint.',
  },
  {
    image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?q=80&w=760&h=950&auto=format&fit=crop',
    alt: 'A set table with plates and glassware',
    caption: 'First plates from the pass: ember-roasted beets, hazelnut, brown butter.',
  },
  {
    image: 'https://images.unsplash.com/photo-1466978913421-dad2ebd01d17?q=80&w=760&h=950&auto=format&fit=crop',
    alt: 'A plated dish being finished in the kitchen',
    caption: 'Chef Nadia calls it dusk service — the low light does half the plating.',
  },
  {
    image: 'https://images.unsplash.com/photo-1552566626-52f8b828add9?q=80&w=760&h=950&auto=format&fit=crop',
    alt: 'Guests at the counter under warm lamps',
    caption: 'By seven every stool is taken and the coral lamps take over.',
  },
  {
    image: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?q=80&w=760&h=950&auto=format&fit=crop',
    alt: 'A final coffee poured at the counter',
    caption: 'Last pour at midnight. Same corner, same time, next week.',
  },
];

function Chevron({ dir }: { dir: -1 | 1 }) {
  return (
    <svg className={styles.toggleIcon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d={dir < 0 ? 'M14.5 5.5 8 12l6.5 6.5' : 'M9.5 5.5 16 12l-6.5 6.5'}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PlayPauseIcon({ paused }: { paused: boolean }) {
  return paused ? (
    <svg className={styles.toggleIcon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
    </svg>
  ) : (
    <svg className={styles.toggleIcon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M9 5v14M15 5v14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

const REEL_HELP =
  'Story reel: click the photo to pause or play, hover to pause, or use the left and right arrow keys to move between photos.';

export default function StoryReel({
  slides = defaultSlides,
  secondsPerSlide = 5,
  autoPlay = true,
  loop = true,
  arrowButtons = 'belowPhoto',
  colorMode = 'dark',
  showPauseButton = true,
  showSlideNumbers = true,
  showMoreLabel = 'Show more',
  showLessLabel = 'Show less',
  className,
}: StoryReelProps) {
  const count = slides.length;
  const [rawIndex, setRawIndex] = useState(0);
  const index = Math.min(rawIndex, Math.max(0, count - 1));

  const [reduced, setReduced] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabHidden, setTabHidden] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [expandedIndex, setExpandedIndex] = useState(-1);
  const [overflowing, setOverflowing] = useState(false);
  const [fadeTop, setFadeTop] = useState(false);
  const [fadeBottom, setFadeBottom] = useState(false);

  const expanded = expandedIndex === index;

  const rootRef = useRef<HTMLDivElement>(null);
  const segRef = useRef<HTMLSpanElement | null>(null);
  const setActiveSeg = useCallback((el: HTMLSpanElement | null) => {
    // Runs during React's commit, before paint: the bar that stops being
    // active hands its progress over to its done/upcoming class, so it never
    // shows an empty frame in between.
    if (segRef.current && segRef.current !== el) segRef.current.style.removeProperty('--p');
    if (el) el.style.removeProperty('--p');
    segRef.current = el;
  }, []);
  const textRef = useRef<HTMLParagraphElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bankedRef = useRef(0);
  const resumedAtRef = useRef(0);
  const lastIndexRef = useRef(0);

  const duration = Math.min(15000, Math.max(1500, secondsPerSlide * 1000));
  const canPlay = autoPlay && count > 1 && !reduced;
  const playing = canPlay && !userPaused && !ended && !hoverPaused && !expanded && inView && !tabHidden;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (reduced) setUserPaused(true);
  }, [reduced]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.05 });
    io.observe(root);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const sync = () => setTabHidden(document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  // Does the active caption need more than 3 lines? Measured while clamped.
  useEffect(() => {
    if (expanded) return;
    const el = textRef.current;
    if (!el) {
      setOverflowing(false);
      return;
    }
    const measure = () => setOverflowing(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [index, slides, expanded]);

  const syncFades = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !expanded) {
      setFadeTop(false);
      setFadeBottom(false);
      return;
    }
    setFadeTop(el.scrollTop > 2);
    setFadeBottom(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
  }, [expanded]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = 0;
    syncFades();
    if (!el || !expanded) return;
    const ro = new ResizeObserver(syncFades);
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded, index, syncFades]);

  const goTo = useCallback(
    (next: number) => {
      if (count === 0) return;
      const target = ((next % count) + count) % count;
      bankedRef.current = 0;
      setEnded(false);
      setRawIndex(target);
    },
    [count],
  );

  useEffect(() => {
    if (!playing) return;
    if (index !== lastIndexRef.current) {
      bankedRef.current = 0;
      lastIndexRef.current = index;
    }
    resumedAtRef.current = performance.now();
    let id = 0;
    const tick = (now: number) => {
      const elapsed = Math.min(duration, bankedRef.current + (now - resumedAtRef.current));
      segRef.current?.style.setProperty('--p', (elapsed / duration).toFixed(4));
      if (elapsed >= duration) {
        if (loop || index < count - 1) goTo(index + 1);
        else setEnded(true);
        return;
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      const now = performance.now();
      if (now > resumedAtRef.current) {
        bankedRef.current = Math.min(duration, bankedRef.current + (now - resumedAtRef.current));
      }
    };
  }, [playing, index, duration, loop, count, goTo]);

  const showPaused = userPaused || ended;

  const togglePause = () => {
    if (ended) {
      setUserPaused(false);
      setHoverPaused(false);
      goTo(0);
    } else if (userPaused) {
      setUserPaused(false);
      setHoverPaused(false);
    } else {
      setUserPaused(true);
    }
  };

  const onViewportEnter = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') setHoverPaused(true);
  };

  const onViewportLeave = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') setHoverPaused(false);
  };

  const onFrameKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(index + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(index - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      goTo(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      goTo(count - 1);
    }
  };

  if (count === 0) return null;

  const pad = (n: number) => String(n).padStart(2, '0');
  const hasArrows = count > 1;
  const arrowsBelow = hasArrows && arrowButtons === 'belowPhoto';
  const arrowsOnPhoto = hasArrows && arrowButtons === 'onPhoto';
  const pauseBelow = showPauseButton && canPlay;
  const showFooter = showSlideNumbers || pauseBelow || arrowsBelow;
  const light = colorMode === 'light';
  const tone = (base: string, lightClass: string) => (light ? `${base} ${lightClass}` : base);
  const toggleClass = tone(styles.toggle, styles.toggleLight);

  return (
    <div ref={rootRef} className={[styles.root, light ? styles.rootLight : '', className].filter(Boolean).join(' ')}>
      <span className={styles.glowCool} aria-hidden="true" />
      <span className={styles.glowCoral} aria-hidden="true" />
      <span className={styles.grain} aria-hidden="true" />

      <section
        className={tone(styles.frame, styles.frameLight)}
        role="group"
        aria-roledescription="story reel"
        aria-label="Photo story reel"
        aria-description={REEL_HELP}
        onKeyDown={onFrameKeyDown}
      >
        <div className={styles.segments} aria-hidden="true">
          {slides.map((_, n) => (
            <span
              key={n}
              ref={n === index ? setActiveSeg : undefined}
              className={[styles.seg, light ? styles.segLight : '', n < index ? styles.segDone : '', n === index ? styles.segActive : '']
                .filter(Boolean)
                .join(' ')}
            >
              <span className={styles.segFill} />
            </span>
          ))}
        </div>

        <div className={tone(styles.viewport, styles.viewportLight)} onPointerEnter={onViewportEnter} onPointerLeave={onViewportLeave}>
          <div className={styles.stack}>
            {slides.map((s, n) => {
              const active = n === index;
              const glyph = (s.caption ?? '').trim().charAt(0).toUpperCase();
              return (
                <div key={n} className={active ? styles.slideActive : styles.slide} aria-hidden={!active}>
                  {s.image ? (
                    <img
                      className={styles.photo}
                      src={s.image}
                      alt={s.alt ?? s.caption ?? ''}
                      loading={n < 2 ? 'eager' : 'lazy'}
                      decoding="async"
                      draggable={false}
                    />
                  ) : (
                    <span className={tone(styles.fallback, styles.fallbackLight)} aria-hidden="true">
                      {glyph}
                    </span>
                  )}
                  <span className={styles.vignette} aria-hidden="true" />
                  {s.caption && <span className={styles.scrim} aria-hidden="true" />}
                </div>
              );
            })}
          </div>

          {canPlay && (
            <button
              type="button"
              className={styles.imageToggle}
              aria-label={showPaused ? 'Play reel' : 'Pause reel'}
              aria-hidden={pauseBelow || undefined}
              tabIndex={pauseBelow ? -1 : undefined}
              onClick={togglePause}
            />
          )}

          <div className={styles.captions} aria-live={playing ? 'off' : 'polite'}>
            {slides.map((s, n) => {
              if (!s.caption) return null;
              const active = n === index;
              const open = active && expanded;
              return (
                <div
                  key={n}
                  className={[
                    active ? styles.captionBoxActive : styles.captionBox,
                    open ? styles.captionBoxOpen : '',
                    open && arrowsOnPhoto ? styles.captionBoxBelowArrows : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-hidden={!active}
                >
                  <div
                    ref={active ? scrollRef : undefined}
                    className={[
                      open ? styles.captionScrollOpen : styles.captionScroll,
                      open && fadeTop && fadeBottom ? styles.fadeBoth : '',
                      open && fadeTop && !fadeBottom ? styles.fadeTop : '',
                      open && !fadeTop && fadeBottom ? styles.fadeBottom : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onScroll={active ? syncFades : undefined}
                    tabIndex={open && fadeBottom ? 0 : undefined}
                  >
                    <p
                      ref={active ? textRef : undefined}
                      className={open ? styles.captionTextOpen : styles.captionText}
                    >
                      {s.caption}
                    </p>
                  </div>
                  {active && (overflowing || expanded) && (
                    <button
                      type="button"
                      className={styles.more}
                      aria-expanded={expanded}
                      onClick={() => setExpandedIndex(expanded ? -1 : index)}
                    >
                      {expanded ? showLessLabel : showMoreLabel}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {arrowsOnPhoto && (
            <>
              <button
                type="button"
                className={[styles.navOnPhoto, styles.navOnPhotoPrev].join(' ')}
                aria-label="Previous photo"
                onClick={() => goTo(index - 1)}
              >
                <Chevron dir={-1} />
              </button>
              <button
                type="button"
                className={[styles.navOnPhoto, styles.navOnPhotoNext].join(' ')}
                aria-label="Next photo"
                onClick={() => goTo(index + 1)}
              >
                <Chevron dir={1} />
              </button>
            </>
          )}
        </div>

        {showFooter && (
          <div className={styles.footer}>
            {showSlideNumbers ? (
              <span className={tone(styles.counter, styles.counterLight)}>
                {pad(index + 1)} / {pad(count)}
              </span>
            ) : (
              <span />
            )}
            <div className={styles.controls}>
              {arrowsBelow && (
                <button
                  type="button"
                  className={toggleClass}
                  aria-label="Previous photo"
                  onClick={() => goTo(index - 1)}
                >
                  <Chevron dir={-1} />
                </button>
              )}
              {arrowsBelow && (
                <button type="button" className={toggleClass} aria-label="Next photo" onClick={() => goTo(index + 1)}>
                  <Chevron dir={1} />
                </button>
              )}
              {pauseBelow && (
                <button
                  type="button"
                  className={toggleClass}
                  aria-label={showPaused ? 'Play reel' : 'Pause reel'}
                  onClick={togglePause}
                >
                  <PlayPauseIcon paused={showPaused} />
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
```

```css
.root {
  --accent: #ff6f5e;
  --font: 'Inter';
  --radius: 24px;

  position: relative;
  isolation: isolate;
  overflow: clip;
  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  display: grid;
  justify-items: center;
  padding-block: 52px;
  padding-inline: 20px;
  background: linear-gradient(180deg, #1a1d22 0%, #0f1114 100%);
  color: #f3efe6;
  font-family: var(--font), 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
}

.root::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background:
    repeating-linear-gradient(180deg, rgba(244, 240, 232, 0.018) 0 1px, transparent 1px 11px),
    radial-gradient(52% 40% at 16% 6%, rgba(148, 166, 190, 0.14) 0%, transparent 70%);
}

.root ::selection {
  background: var(--accent);
  color: #14161a;
}

.glowCool,
.glowCoral,
.grain {
  position: absolute;
  pointer-events: none;
  z-index: -1;
}

.glowCool {
  inset-block-start: 4%;
  inset-inline-start: -14%;
  inline-size: 64%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgba(148, 166, 190, 0.18), transparent);
  filter: blur(46px);
  animation: drift 26s ease-in-out infinite alternate;
}

.glowCoral {
  inset-block-end: -8%;
  inset-inline-end: -16%;
  inline-size: 60%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 16%, transparent), transparent);
  filter: blur(50px);
  animation: drift 32s ease-in-out -13s infinite alternate-reverse;
}

.grain {
  inset: 0;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 .7 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
  opacity: 0.12;
  mix-blend-mode: overlay;
}

@keyframes drift {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(5%, 4%, 0) scale(1.07);
  }
}

.frame {
  position: relative;
  z-index: 0;
  inline-size: min(100%, 412px);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border-radius: var(--radius);
  background:
    radial-gradient(120% 60% at 50% -10%, #272b31 0%, transparent 60%),
    linear-gradient(180deg, #1d2026 0%, #181b20 100%);
  border: 1px solid rgba(244, 240, 232, 0.08);
  box-shadow:
    inset 0 1px 0 rgba(244, 240, 232, 0.05),
    0 42px 90px -34px rgba(0, 0, 0, 0.72),
    0 14px 34px -18px rgba(0, 0, 0, 0.55);
}

.segments {
  display: flex;
  gap: 5px;
  padding-inline: 2px;
}

.seg {
  position: relative;
  flex: 1 1 0;
  block-size: 4px;
  border-radius: 999px;
  background: rgba(243, 239, 230, 0.13);
  overflow: clip;
}

.segFill {
  display: block;
  inline-size: 100%;
  block-size: 100%;
  border-radius: inherit;
  background: var(--accent);
  transform-origin: 0 50%;
  transform: scaleX(var(--p, 0));
}

.segDone .segFill {
  transform: scaleX(1);
}

.segActive .segFill {
  box-shadow:
    0 0 12px color-mix(in srgb, var(--accent) 60%, transparent),
    0 0 3px color-mix(in srgb, var(--accent) 80%, transparent);
}

.viewport {
  position: relative;
  aspect-ratio: 4 / 5;
  border-radius: 14px;
  overflow: clip;
  background: #0c0e10;
  container-type: inline-size;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}

.stack {
  position: absolute;
  inset: 0;
}

.slide,
.slideActive {
  position: absolute;
  inset: 0;
  opacity: 0;
  transform: scale(1.04);
  transition:
    opacity 620ms cubic-bezier(0.32, 0.72, 0.18, 1),
    transform 900ms cubic-bezier(0.22, 0.68, 0.24, 1);
  will-change: opacity, transform;
}

.slideActive {
  opacity: 1;
  transform: scale(1);
  z-index: 1;
}

.photo {
  display: block;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
}

.fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: radial-gradient(80% 60% at 50% 30%, #2a2e35 0%, #15171b 75%);
  font-size: clamp(64px, 30cqi, 130px);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.04em;
  color: rgba(243, 239, 230, 0.14);
}

.vignette {
  position: absolute;
  inset: 0;
  background: radial-gradient(120% 90% at 50% 38%, transparent 58%, rgba(10, 12, 14, 0.38) 100%);
  pointer-events: none;
}

.scrim {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  block-size: 46%;
  background: linear-gradient(180deg, transparent 0%, rgba(12, 14, 16, 0.32) 42%, rgba(12, 14, 16, 0.82) 100%);
  pointer-events: none;
}

.imageToggle {
  position: absolute;
  inset: 0;
  z-index: 2;
  border: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.imageToggle:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -4px;
  border-radius: 14px;
}

.captions {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
}

.captionBox,
.captionBoxActive {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  max-block-size: 100%;
  padding: 48px 18px 18px;
  background: linear-gradient(180deg, transparent 0, rgba(12, 14, 16, 0.42) 48px, rgba(12, 14, 16, 0.42) 100%);
  opacity: 0;
  visibility: hidden;
  transform: translateY(12px);
  transition:
    opacity 520ms cubic-bezier(0.32, 0.72, 0.18, 1),
    transform 640ms cubic-bezier(0.22, 0.68, 0.24, 1),
    visibility 0s linear 520ms;
}

.captionBoxActive {
  opacity: 1;
  visibility: visible;
  transform: translateY(0);
  transition:
    opacity 520ms cubic-bezier(0.32, 0.72, 0.18, 1) 120ms,
    transform 640ms cubic-bezier(0.22, 0.68, 0.24, 1) 120ms,
    visibility 0s;
}

.captionBoxOpen {
  background: linear-gradient(180deg, transparent 0, rgba(12, 14, 16, 0.62) 48px, rgba(12, 14, 16, 0.7) 100%);
}

.captionBoxBelowArrows {
  max-block-size: calc(50% + 21px);
}

.captionScroll,
.captionScrollOpen {
  align-self: stretch;
  min-block-size: 0;
  flex: 0 1 auto;
  overflow: hidden;
}

.captionScrollOpen {
  overflow-y: auto;
  overscroll-behavior: contain;
  pointer-events: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(243, 239, 230, 0.32) transparent;
  padding-inline-end: 6px;
  margin-inline-end: -6px;
}

.captionScrollOpen:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 6px;
}

.fadeTop {
  mask-image: linear-gradient(180deg, transparent 0, #000 28px);
}

.fadeBottom {
  mask-image: linear-gradient(180deg, #000 calc(100% - 28px), transparent 100%);
}

.fadeBoth {
  mask-image: linear-gradient(180deg, transparent 0, #000 28px, #000 calc(100% - 28px), transparent 100%);
}

.captionText,
.captionTextOpen {
  margin: 0;
  font-size: clamp(13px, 4.4cqi, 16.5px);
  line-height: 1.5;
  letter-spacing: 0.002em;
  color: #f3efe6;
  text-shadow: 0 1px 14px rgba(0, 0, 0, 0.4);
  overflow-wrap: anywhere;
}

.captionText {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.more {
  flex: none;
  pointer-events: auto;
  border: 0;
  padding: 2px 0;
  background: transparent;
  font: inherit;
  font-size: 13.5px;
  line-height: 1.4;
  color: #ffffff;
  opacity: 0.8;
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-thickness: 1px;
  cursor: pointer;
  transition: opacity 200ms ease;
}

.more:hover {
  opacity: 1;
}

.more:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  border-radius: 4px;
}

.navOnPhoto {
  position: absolute;
  z-index: 4;
  inset-block-start: 50%;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  inline-size: 30px;
  block-size: 30px;
  margin-block-start: -15px;
  padding: 0;
  font: inherit;
  line-height: 0;
  appearance: none;
  border-radius: 50%;
  border: 1px solid rgba(243, 239, 230, 0.22);
  background: rgba(18, 20, 24, 0.46);
  color: rgba(243, 239, 230, 0.88);
  cursor: pointer;
  transition:
    color 200ms ease,
    border-color 200ms ease,
    background-color 200ms ease;
}

.navOnPhotoPrev {
  inset-inline-start: 10px;
}

.navOnPhotoNext {
  inset-inline-end: 10px;
}

.navOnPhoto:hover {
  color: #f3efe6;
  border-color: rgba(243, 239, 230, 0.36);
  background: rgba(18, 20, 24, 0.62);
}

.navOnPhoto:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-inline: 4px;
}

.controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.counter {
  font-variant-numeric: tabular-nums;
  font-size: 12.5px;
  letter-spacing: 0.14em;
  color: rgba(243, 239, 230, 0.62);
}

.toggle {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  inline-size: 30px;
  block-size: 30px;
  margin: 0;
  padding: 0;
  font: inherit;
  line-height: 0;
  appearance: none;
  border-radius: 50%;
  border: 1px solid rgba(243, 239, 230, 0.16);
  background: rgba(243, 239, 230, 0.06);
  color: rgba(243, 239, 230, 0.62);
  cursor: pointer;
  transition:
    color 200ms ease,
    border-color 200ms ease,
    background-color 200ms ease;
}

.toggle:hover {
  color: #f3efe6;
  border-color: rgba(243, 239, 230, 0.3);
  background: rgba(243, 239, 230, 0.1);
}

.toggle:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.toggleIcon {
  display: block;
  flex: none;
  inline-size: 14px;
  block-size: 14px;
}

/* Light mode: same layout, cool light surfaces. The caption scrim, on-photo
   buttons and Show more stay dark/white because they sit on the photo. */
.rootLight {
  background: linear-gradient(180deg, #f1f3f6 0%, #e4e8ed 100%);
  color: #1b1f24;
}

.rootLight::before {
  background:
    repeating-linear-gradient(180deg, rgba(27, 31, 36, 0.022) 0 1px, transparent 1px 11px),
    radial-gradient(52% 40% at 16% 6%, rgba(120, 142, 172, 0.16) 0%, transparent 70%);
}

.frameLight {
  background: linear-gradient(180deg, #ffffff 0%, #f8f9fb 100%);
  border-color: rgba(27, 31, 36, 0.08);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    0 42px 90px -40px rgba(30, 40, 56, 0.32),
    0 14px 34px -20px rgba(30, 40, 56, 0.22);
}

.segLight {
  background: rgba(27, 31, 36, 0.11);
}

.viewportLight {
  background: #e6e9ed;
}

.fallbackLight {
  background: radial-gradient(80% 60% at 50% 30%, #eef1f4 0%, #d3d9df 75%);
  color: rgba(27, 31, 36, 0.16);
}

.counterLight {
  color: #5b636d;
}

.toggleLight {
  border-color: rgba(27, 31, 36, 0.16);
  background: rgba(27, 31, 36, 0.035);
  color: #4d555e;
}

.toggleLight:hover {
  color: #14171b;
  border-color: rgba(27, 31, 36, 0.3);
  background: rgba(27, 31, 36, 0.07);
}

@container (min-width: 640px) {
  .root {
    padding-block: 72px;
  }

  .frame {
    inline-size: min(100%, 448px);
    padding: 16px;
    gap: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .glowCool,
  .glowCoral {
    animation: none;
  }

  .slide,
  .slideActive,
  .captionBox,
  .captionBoxActive {
    transition: none;
  }

  .segActive .segFill {
    transform: scaleX(1);
    opacity: 0.45;
    box-shadow: none;
  }
}
```
