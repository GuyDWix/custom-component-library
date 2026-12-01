import React, { useEffect, useRef, useState } from 'react';
import styles from './Component.module.css';

export interface TicketDetail {
  label: string;
  value: string;
}

export interface TicketStubRSVPProps {
  className?: string;
  eventName?: string;
  /** Short label + value pairs shown at the bottom of the ticket (date, doors, entry...) */
  details?: TicketDetail[];
  /** Empty hides it */
  venue?: string;
  /** Photo on the tear-off stub. Empty shows a plain dark stub */
  imageUrl?: string;
  imageAlt?: string;
  stubLabel?: string;
  tearButtonLabel?: string;
  confirmMessage?: string;
  /** Empty hides the button */
  ctaLabel?: string;
  ctaLink?: string;
  undoLabel?: string;
  /** Called when the visitor tears the stub (true) or puts it back (false), so the page can save the RSVP */
  onRsvpChange?: (rsvped: boolean) => void;
}

const DEFAULT_DETAILS: TicketDetail[] = [
  { label: 'Date', value: 'Thu 6 Mar' },
  { label: 'Start', value: '19:00' },
  { label: 'Distance', value: '5K' },
];

const DEFAULT_IMAGE =
  'https://static.wixstatic.com/media/2245eb_057d3c15f64742db9eb1a6f34823185b~mv2.png/v1/fit/w_1200,h_1200,q_85,enc_auto/nightclub-party.png';

const TEAR_DISTANCE = 70;

// deterministic barcode: bar thickness in px, alternating bar / gap, read top to bottom
const BARS = '2131121312213112312113221312113122131121341211312231'.split('').map(Number);

function Barcode() {
  let y = 0;
  const rects: React.ReactNode[] = [];
  BARS.forEach((h, i) => {
    if (i % 2 === 0) rects.push(<rect key={i} x={0} y={y} width={40} height={h} />);
    y += h;
  });
  return (
    <svg
      className={styles.barcode}
      viewBox={`0 0 40 ${y}`}
      preserveAspectRatio="none"
      aria-hidden
      focusable="false"
    >
      {rects}
    </svg>
  );
}

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduce(mq.matches);
    const on = (e: MediaQueryListEvent) => setReduce(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduce;
}

export default function TicketStubRSVP(props: TicketStubRSVPProps) {
  const {
    className,
    eventName = 'Run Club',
    details = DEFAULT_DETAILS,
    venue = 'Riverside Steps, Mill Lane',
    imageUrl = DEFAULT_IMAGE,
    imageAlt = 'Runner moving through red evening light',
    stubLabel = 'Join',
    tearButtonLabel = 'Tear to join',
    confirmMessage = "You're on the list. See you at the start line.",
    ctaLabel = 'Add to calendar',
    ctaLink = '#',
    undoLabel = 'Undo',
    onRsvpChange,
  } = props;

  const [torn, setTorn] = useState(false);
  const [pull, setPull] = useState(0);
  const [nudge, setNudge] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const reduce = useReducedMotion();

  const rootRef = useRef<HTMLDivElement>(null);
  const tearRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const down = useRef(false);
  const dragging = useRef(false);
  const startY = useRef(0);
  const pullRef = useRef(0);
  const byKeyboard = useRef(false);
  const nudged = useRef(false);

  useEffect(() => setImgFailed(false), [imageUrl]);

  // one small invitation wiggle the first time the ticket scrolls into view
  useEffect(() => {
    const el = rootRef.current;
    if (!el || reduce || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !nudged.current) {
          nudged.current = true;
          setNudge(true);
          io.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduce]);

  // keep keyboard focus somewhere real when the stub button disappears or returns
  useEffect(() => {
    if (!byKeyboard.current) return;
    byKeyboard.current = false;
    (torn ? undoRef.current : tearRef.current)?.focus({ preventScroll: true });
  }, [torn]);

  const setRsvp = (next: boolean) => {
    setTorn(next);
    setNudge(false);
    if (next && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(14);
    onRsvpChange?.(next);
  };

  // soft light that follows the cursor across the paper (hover devices only)
  const onLight = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
    e.currentTarget.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    e.currentTarget.style.setProperty('--lit', '1');
  };
  const offLight = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty('--lit', '0');
  };

  const setPullBoth = (v: number) => {
    pullRef.current = v;
    setPull(v);
  };

  // A press that starts on the button stays a click until the finger moves; then it becomes a pull.
  const onPointerDown = (e: React.PointerEvent) => {
    if (torn) return;
    down.current = true;
    startY.current = e.clientY;
    setNudge(false);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!down.current) return;
    const dy = e.clientY - startY.current;
    if (!dragging.current) {
      if (dy < 6) return;
      dragging.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setPullBoth(Math.min(160, Math.max(0, dy)));
  };
  const onPointerEnd = () => {
    down.current = false;
    if (!dragging.current) return;
    dragging.current = false;
    const done = pullRef.current > TEAR_DISTANCE;
    setPullBoth(0);
    if (done) setRsvp(true);
  };

  const progress = Math.min(1, pull / TEAR_DISTANCE);
  const stubStyle: React.CSSProperties | undefined =
    !torn && pull > 0
      ? {
          transform: `translateY(${pull * 0.3}px) rotate(${-pull * 0.12}deg)`,
          transition: 'none',
          ['--pull' as string]: progress,
        }
      : undefined;

  // the stacked display type shrinks for long names so it never runs off the paper
  const nameLen = eventName.length;
  const nameScale = nameLen <= 14 ? 1 : nameLen <= 24 ? 0.7 : 0.46;
  // short names get the chopped poster stack; long names wrap as a normal heavy headline
  const stacked = nameLen <= 24;
  const words = eventName.split(/\s+/).filter(Boolean);
  const showImage = Boolean(imageUrl) && !imgFailed;

  const rootClass = [styles.root, torn ? styles.torn : '', nudge ? styles.nudge : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={rootRef} className={rootClass}>
      <div className={styles.ticket}>
        <div className={styles.main} onPointerMove={onLight} onPointerLeave={offLight}>
          <Barcode />
          <div className={styles.body}>
            <div className={styles.details} aria-hidden={torn}>
              <h3
                className={[styles.event, stacked ? styles.stacked : ''].filter(Boolean).join(' ')}
                style={{ ['--name-scale' as string]: nameScale }}
                aria-label={eventName}
              >
                {words.map((w, i) => (
                  <span key={i} className={styles.word} aria-hidden>
                    {w}
                  </span>
                ))}
              </h3>
              <div className={styles.foot}>
                {venue && <p className={styles.venue}>{venue}</p>}
                {details.length > 0 && (
                  <dl className={styles.meta}>
                    {details.map((d, i) => (
                      <div key={i} className={styles.metaItem}>
                        <dt className={styles.metaLabel}>{d.label}</dt>
                        <dd className={styles.metaValue}>{d.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            </div>

            <div className={styles.confirm} role="status">
              {torn && (
                <>
                  <span className={styles.check} aria-hidden>
                    <span className={styles.ring} />
                    <svg viewBox="0 0 24 24" className={styles.checkIcon} focusable="false">
                      <path className={styles.checkPath} d="M5.5 12.5l4.2 4.2L18.5 7.8" />
                    </svg>
                  </span>
                  <p
                    className={styles.confirmText}
                    style={{ ['--msg-scale' as string]: confirmMessage.length > 60 ? 0.6 : 1 }}
                  >
                    {confirmMessage}
                  </p>
                  <p className={styles.summary}>
                    {[eventName, details[0]?.value].filter(Boolean).join('  ·  ')}
                  </p>
                  <div className={styles.actions}>
                    {ctaLabel && (
                      <a className={styles.cta} href={ctaLink}>
                        {ctaLabel}
                      </a>
                    )}
                    <button
                      ref={undoRef}
                      type="button"
                      className={styles.undo}
                      onClick={(e) => {
                        byKeyboard.current = e.detail === 0;
                        setRsvp(false);
                      }}
                    >
                      {undoLabel}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {torn && !reduce && <span className={styles.rip} aria-hidden />}

        <div
          className={styles.stub}
          style={stubStyle}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          aria-hidden={torn}
        >
          <div className={styles.photo}>
            {showImage && (
              <img
                className={styles.image}
                src={imageUrl}
                alt={imageAlt}
                draggable={false}
                onError={() => setImgFailed(true)}
              />
            )}
          </div>
          <span className={styles.tag}>
            <svg viewBox="0 0 24 24" className={styles.chevrons} aria-hidden focusable="false">
              <path d="M6 5.5l6 5 6-5M6 12.5l6 5 6-5" />
            </svg>
            <span className={styles.stubLabel}>{stubLabel}</span>
          </span>
          <button
            ref={tearRef}
            type="button"
            className={styles.tearBtn}
            tabIndex={torn ? -1 : 0}
            aria-description="You can also drag this stub downward to tear it off."
            onClick={(e) => {
              byKeyboard.current = e.detail === 0;
              setRsvp(true);
            }}
          >
            {tearButtonLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
