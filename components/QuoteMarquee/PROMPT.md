Create a custom element called "Glass Quote Deck". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: quotes (text with **bold** words, person name, role, photo, star rating), seconds per quote, auto-play, side card tilt, side card blur, background image, heading, section label, previous button label, next button label, pause button label, play button label, rating label. Add other settings if they help.

The site owner must be able to select and style each of these separately: background image, heading, quote cards, quote mark, quote text, bold quote words, person photo, person name, person role, star rating, navigation buttons, counter.

```tsx
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export type Quote = {
  /** Wrap words in **double stars** to show them bold. */
  text: string;
  name: string;
  role?: string;
  photo?: string;
  rating?: number;
};

export type QuoteMarqueeProps = {
  quotes?: Quote[];
  /** Seconds each quote stays in front before the deck turns. */
  interval?: number;
  autoPlay?: boolean;
  /** Side card tilt in degrees. */
  tilt?: number;
  /** Side card blur in pixels. */
  sideBlur?: number;
  backgroundImage?: string;
  /** Heading shown above the cards. Leave empty to hide it. */
  title?: string;
  label?: string;
  previousLabel?: string;
  nextLabel?: string;
  pauseLabel?: string;
  playLabel?: string;
  ratingLabel?: string;
  className?: string;
};

const BG = 'https://static.wixstatic.com/media/a9d1be_2d2f402503b140bbace6e77b63e407f8~mv2.png';

const DEFAULT_QUOTES: Quote[] = [
  {
    text: 'Bookings went **up 38%** in our **first quarter**',
    name: 'Daniel Okafor',
    photo: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=160&h=160&q=70&auto=format&fit=crop&crop=faces',
    role: 'Founder, Northline Studio',
    rating: 5,
  },
  {
    text: 'Our shop finally **looks like** the brand **in our heads**',
    name: 'Hannah Becker',
    photo: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=160&h=160&q=70&auto=format&fit=crop&crop=faces',
    role: 'Co-owner, Field & Fern',
    rating: 5,
  },
  {
    text: 'The team replied in **eleven minutes.** On a **Sunday.**',
    name: 'Tomás Herrera',
    photo: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160&h=160&q=70&auto=format&fit=crop&crop=faces',
    role: 'Head of Ops, Casa Verde',
    rating: 5,
  },
  {
    text: 'My students **pay and start** without ever **emailing me**',
    name: 'Priya Raman',
    photo: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=160&h=160&q=70&auto=format&fit=crop&crop=faces',
    role: 'Yoga teacher & course creator',
    rating: 5,
  },
  {
    text: 'Clean, fast and it **never gets** in the **way**',
    name: 'Kenji Watanabe',
    photo: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=160&h=160&q=70&auto=format&fit=crop&crop=faces',
    role: 'CTO, Tidewater Apps',
    rating: 4,
  },
];

const STAR_PATH = 'M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.3L12 16.9 6.3 20l1.2-6.3-4.7-4.4 6.4-.8z';

function Highlighted({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className={styles.strong}>
            {part}
          </strong>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function QuoteMark() {
  return (
    <svg className={styles.quoteMark} viewBox="0 0 48 36" aria-hidden="true">
      <path d="M0 36V22C0 10 6.5 2.2 18 0l2 5.2C13.4 7.3 10.4 12 10.2 18H19v18H0zM27 36V22c0-12 6.5-19.8 18-22l2 5.2c-6.6 2.1-9.6 6.8-9.8 12.8H46v18H27z" />
    </svg>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function Avatar({ photo, name }: { photo?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={styles.avatar} aria-hidden="true">
      <span className={styles.monogram}>{initials(name)}</span>
      {photo && !failed ? (
        <img className={styles.avatarImage} src={photo} alt="" draggable={false} onError={() => setFailed(true)} />
      ) : null}
    </span>
  );
}

function sizeClass(text: string) {
  const len = text.replace(/\*\*/g, '').length;
  if (len > 190) return styles.quoteLong;
  if (len > 90) return styles.quoteMid;
  return styles.quoteShort;
}

function wrapOffset(i: number, active: number, n: number) {
  let d = i - active;
  if (d > n / 2) d -= n;
  if (d < -n / 2) d += n;
  return d;
}

export default function QuoteMarquee({
  quotes = DEFAULT_QUOTES,
  interval = 5,
  autoPlay = true,
  tilt = 14,
  sideBlur = 4,
  backgroundImage = BG,
  title = 'What our customers say',
  label = 'Customer quotes',
  previousLabel = 'Previous quote',
  nextLabel = 'Next quote',
  pauseLabel = 'Pause quotes',
  playLabel = 'Play quotes',
  ratingLabel = 'out of 5 stars',
  className,
}: QuoteMarqueeProps) {
  const count = quotes.length;
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(autoPlay);
  const [held, setHeld] = useState(false);
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [bgFailed, setBgFailed] = useState(false);

  const rootRef = useRef<HTMLElement>(null);
  const deckRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; w: number; moved: boolean } | null>(null);

  const go = (step: number) => count > 0 && setActive((a) => (((a + step) % count) + count) % count);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const seen = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.2 });
    seen.observe(root);
    return () => seen.disconnect();
  }, []);

  const running = playing && !reduced && !held && visible && drag === null && count > 1;

  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => go(1), Math.max(2, interval) * 1000);
    return () => window.clearTimeout(id);
  }, [running, active, interval, count]);

  useEffect(() => {
    if (active >= count) setActive(0);
  }, [count, active]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (count < 2 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const w = deckRef.current?.firstElementChild?.getBoundingClientRect().width ?? 320;
    dragStart.current = { x: e.clientX, w, moved: false };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    if (!start.moved && Math.abs(dx) > 6) {
      start.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (start.moved) setDrag(Math.max(-1.2, Math.min(1.2, dx / (start.w * 0.8))));
  };

  const onPointerUp = () => {
    const start = dragStart.current;
    dragStart.current = null;
    if (!start?.moved || drag === null) return setDrag(null);
    if (drag < -0.22) go(1);
    else if (drag > 0.22) go(-1);
    setDrag(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(-1);
    }
  };

  const rootClass = [styles.root, className].filter(Boolean).join(' ');
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <section
      ref={rootRef}
      className={rootClass}
      aria-label={title || label}
      aria-roledescription="carousel"
      onKeyDown={onKeyDown}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setHeld(false)}
    >
      <div className={styles.stage} aria-hidden="true">
        {backgroundImage && !bgFailed ? (
          <img
            className={styles.photo}
            src={backgroundImage}
            alt=""
            draggable={false}
            onError={() => setBgFailed(true)}
          />
        ) : null}
        <div className={styles.scrim} />
      </div>

      {title ? <h2 className={styles.title}>{title}</h2> : null}

      {count === 0 ? null : (
        <div
          ref={deckRef}
          className={drag !== null ? styles.deckDragging : styles.deck}
          aria-live={running ? 'off' : 'polite'}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {quotes.map((quote, i) => {
            const d = wrapOffset(i, active, count) + (drag ?? 0);
            const ad = Math.abs(d);
            const front = i === active;
            const shown = ad < 2.6;
            const cardStyle = {
              '--o': Math.max(0, 1 - ad * 0.42).toFixed(3),
              transform: `perspective(1400px) translate3d(${(d * 58).toFixed(2)}%, 0, ${(-ad * 160).toFixed(1)}px) rotateY(${(-Math.max(-1.6, Math.min(1.6, d)) * tilt).toFixed(2)}deg) scale(${Math.max(0.6, 1 - ad * 0.1).toFixed(3)})`,
              filter: ad > 0.05 ? `blur(${Math.min(ad, 2) * sideBlur}px)` : 'none',
              zIndex: 20 - Math.round(ad * 4),
              visibility: shown ? 'visible' : 'hidden',
            } as CSSProperties;
            return (
              <figure
                key={i}
                className={front ? styles.cardFront : styles.card}
                style={cardStyle}
                aria-hidden={front ? undefined : true}
                aria-roledescription="slide"
                aria-label={`${i + 1} / ${count}`}
                onClick={() => !front && drag === null && setActive(i)}
              >
                <span className={styles.sheen} aria-hidden="true" />
                <div className={styles.cardTop}>
                  <QuoteMark />
                </div>

                <blockquote className={`${styles.quote} ${sizeClass(quote.text)}`}>
                  <Highlighted text={quote.text} />
                </blockquote>

                <figcaption className={styles.person}>
                  <Avatar photo={quote.photo} name={quote.name} />
                  <span className={styles.who}>
                    <span className={styles.name}>{quote.name}</span>
                    {quote.role ? <span className={styles.role}>{quote.role}</span> : null}
                  </span>
                  {quote.rating ? (
                    <span className={styles.rating} role="img" aria-label={`${Math.round(quote.rating)} ${ratingLabel}`}>
                      {[0, 1, 2, 3, 4].map((s) => (
                        <svg
                          key={s}
                          className={s < Math.round(quote.rating ?? 0) ? styles.starOn : styles.starOff}
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <path d={STAR_PATH} />
                        </svg>
                      ))}
                    </span>
                  ) : null}
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}

      {count > 1 ? (
        <div className={styles.controls}>
          <button type="button" className={styles.navButton} aria-label={previousLabel} onClick={() => go(-1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M14 7l-5 5 5 5" />
            </svg>
          </button>
          <span className={styles.counter} aria-hidden="true">
            <span className={styles.counterNow}>{pad(active + 1)}</span>
            <span className={styles.counterBar}>
              <span
                key={`${active}-${running}`}
                className={running ? styles.counterFillRunning : styles.counterFill}
                style={{ animationDuration: `${Math.max(2, interval)}s` }}
              />
            </span>
            <span>{pad(count)}</span>
          </span>
          <button type="button" className={styles.navButton} aria-label={nextLabel} onClick={() => go(1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10 7l5 5-5 5" />
            </svg>
          </button>
          {!reduced ? (
            <button
              type="button"
              className={styles.navButton}
              aria-label={playing ? pauseLabel : playLabel}
              aria-pressed={!playing}
              onClick={() => setPlaying((p) => !p)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.fillIcon}>
                {playing ? <path d="M8 6h2.6v12H8zM13.4 6H16v12h-2.6z" /> : <path d="M8.5 5.6v12.8L18.5 12z" />}
              </svg>
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
```

```css
.root {
  --accent: #ffffff;
  --qm-font: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif;
  --qm-ease: cubic-bezier(0.2, 0.9, 0.25, 1);

  position: relative;
  isolation: isolate;
  container-type: inline-size;
  overflow: hidden;
  overflow: clip;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 28px;
  padding-block: 72px 40px;
  padding-inline: 16px;
  background: #10170f;
  color: #ffffff;
  font-family: var(--qm-font);
}

.root ::selection {
  background: rgba(255, 255, 255, 0.85);
  color: #10170f;
}

/* ---------- stage ---------- */

.stage {
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    radial-gradient(60% 50% at 12% 22%, #5d8fb8 0%, transparent 70%),
    radial-gradient(40% 35% at 70% 30%, #e0612a 0%, transparent 70%),
    radial-gradient(35% 30% at 8% 70%, #d9541f 0%, transparent 70%),
    linear-gradient(160deg, #2a4a3a 0%, #142016 60%, #0b120b 100%);
}

.photo {
  position: absolute;
  inset: -40px;
  inline-size: calc(100% + 80px);
  block-size: calc(100% + 80px);
  object-fit: cover;
  filter: blur(2px);
  transform: scale(1.04);
  -webkit-user-drag: none;
}

.scrim {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(80% 70% at 50% 50%, rgba(8, 14, 8, 0) 0%, rgba(8, 14, 8, 0.4) 100%),
    linear-gradient(180deg, rgba(8, 14, 8, 0.1) 0%, rgba(8, 14, 8, 0.2) 100%);
}

.title {
  margin: 0;
  max-inline-size: 36ch;
  text-align: center;
  font-size: 15px;
  font-weight: 400;
  line-height: 1.4;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  text-wrap: balance;
  color: rgba(255, 255, 255, 0.88);
}

/* ---------- deck ---------- */

.deck,
.deckDragging {
  position: relative;
  display: grid;
  justify-items: center;
  inline-size: 100%;
  touch-action: pan-y;
  cursor: grab;
  user-select: none;
}

.deckDragging {
  cursor: grabbing;
}

.card,
.cardFront {
  --o: 1;
  grid-area: 1 / 1;
  position: relative;
  box-sizing: border-box;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  inline-size: min(450px, 86cqi);
  min-block-size: min(444px, 84cqi);
  margin: 0;
  padding: 26px 28px 24px;
  border: 1px solid rgba(255, 255, 255, 0.34);
  border-radius: 26px;
  background: linear-gradient(150deg, rgba(255, 255, 255, 0.2) 0%, rgba(255, 255, 255, 0.07) 42%, rgba(255, 255, 255, 0.04) 100%);
  -webkit-backdrop-filter: blur(22px) saturate(1.3);
  backdrop-filter: blur(22px) saturate(1.3);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.32),
    inset 0 0 0 1px rgba(255, 255, 255, 0.04),
    0 30px 60px -28px rgba(0, 0, 0, 0.55);
  opacity: var(--o);
  transform-origin: 50% 50%;
  will-change: transform;
  transition:
    transform 900ms var(--qm-ease),
    opacity 700ms var(--qm-ease),
    filter 700ms var(--qm-ease);
}

.card {
  cursor: pointer;
}

.deckDragging .card,
.deckDragging .cardFront {
  transition: none;
}

.sheen {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: linear-gradient(115deg, transparent 30%, rgba(255, 255, 255, 0.16) 45%, transparent 60%);
  background-size: 260% 100%;
  background-position: 120% 0;
  opacity: 0;
}

.cardFront .sheen {
  animation: qmSheen 1400ms 260ms var(--qm-ease) both;
}

/* ---------- card content ---------- */

.cardTop {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.quoteMark {
  flex: none;
  inline-size: 44px;
  block-size: 33px;
  fill: var(--accent);
  opacity: 0.95;
}

.quote {
  margin: 0;
  margin-block: auto 0;
  padding-block: 40px 34px;
  font-weight: 200;
  line-height: 1.02;
  letter-spacing: -0.02em;
  text-wrap: balance;
  overflow-wrap: break-word;
}

.quoteShort {
  font-size: clamp(26px, 9.4cqi, 42px);
  text-transform: uppercase;
}

.quoteMid {
  font-size: clamp(21px, 6.6cqi, 30px);
  line-height: 1.08;
  text-transform: uppercase;
}

.quoteLong {
  font-size: clamp(17px, 4.6cqi, 21px);
  font-weight: 300;
  line-height: 1.35;
  letter-spacing: -0.01em;
  text-wrap: pretty;
}

.strong {
  font-weight: 700;
  color: var(--accent);
}

.person {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 14px;
}

.avatar {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  inline-size: 46px;
  block-size: 46px;
  overflow: hidden;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.16);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.75),
    0 6px 16px -6px rgba(0, 0, 0, 0.45);
}

.monogram {
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.04em;
}

.avatarImage {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
  -webkit-user-drag: none;
}

.who {
  flex: 1 1 180px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-inline-size: 0;
}

.name,
.role {
  font-size: 12px;
  line-height: 1.3;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  overflow-wrap: anywhere;
}

.name {
  font-weight: 500;
}

.role {
  font-weight: 400;
  color: rgba(255, 255, 255, 0.86);
}

.rating {
  flex: none;
  align-self: center;
  margin-inline-start: auto;
  display: flex;
  gap: 3px;
}

.starOn,
.starOff {
  inline-size: 13px;
  block-size: 13px;
}

.starOn {
  fill: currentColor;
}

.starOff {
  fill: none;
  stroke: rgba(255, 255, 255, 0.6);
  stroke-width: 1.6;
}

.navButton svg {
  inline-size: 16px;
  block-size: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* staged entrance of the front card's content */

.cardFront .quoteMark,
.cardFront .quote,
.cardFront .person {
  animation: qmRise 800ms var(--qm-ease) both;
}

.cardFront .quoteMark { animation-delay: 120ms; }
.cardFront .quote { animation-delay: 220ms; }
.cardFront .person { animation-delay: 380ms; }

/* ---------- controls ---------- */

.controls {
  display: flex;
  align-items: center;
  gap: 10px;
}

.navButton {
  display: grid;
  place-items: center;
  inline-size: 40px;
  block-size: 40px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.4);
  border-radius: 50%;
  background: rgba(10, 16, 10, 0.22);
  color: #ffffff;
  cursor: pointer;
  transition:
    background-color 200ms ease-out,
    border-color 200ms ease-out,
    color 200ms ease-out;
}

.fillIcon {
  fill: currentColor;
  stroke: none;
}

.navButton .fillIcon {
  fill: currentColor;
  stroke: none;
}

.counter {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-inline: 6px;
  font-size: 12px;
  letter-spacing: 0.06em;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.86);
}

.counterNow {
  color: #ffffff;
  font-weight: 500;
}

.counterBar {
  position: relative;
  overflow: hidden;
  inline-size: 56px;
  block-size: 1px;
  background: rgba(255, 255, 255, 0.3);
}

.counterFill,
.counterFillRunning {
  position: absolute;
  inset: 0;
  background: #ffffff;
  transform-origin: 0 50%;
  transform: scaleX(1);
}

.counterFillRunning {
  animation-name: qmFill;
  animation-timing-function: linear;
  animation-fill-mode: both;
}

.navButton:focus-visible {
  outline: 2px solid #ffffff;
  outline-offset: 3px;
}

@media (hover: hover) {
  .navButton:hover {
    background: #ffffff;
    border-color: #ffffff;
    color: #10170f;
  }
}

@keyframes qmRise {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes qmSheen {
  0% {
    opacity: 1;
    background-position: 120% 0;
  }
  100% {
    opacity: 1;
    background-position: -40% 0;
  }
}

@keyframes qmFill {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

@container (max-width: 520px) {
  .root {
    gap: 22px;
    padding-block: 48px 32px;
  }

  .card,
  .cardFront {
    padding: 20px 20px 18px;
    border-radius: 22px;
  }

  .quote {
    padding-block: 30px 24px;
  }

  .quoteMark {
    inline-size: 36px;
    block-size: 27px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .card,
  .cardFront {
    transition: none;
  }

  .cardFront .quoteMark,
  .cardFront .quote,
  .cardFront .person,
  .cardFront .sheen {
    animation: none;
  }
}
```
