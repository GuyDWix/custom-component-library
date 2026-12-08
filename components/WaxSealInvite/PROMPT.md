Create a custom element called "Wax Seal Invite". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: corner title (top left), corner text (top left), dates (top right), card heading, card text (put **stars** around words to make them bold), details (address, times), footer line, seal initials, photo, photo description (for screen readers). Add other settings if they help.

The site owner must be able to select and style each of these separately: wax seal, envelope, photo print, card, corner title, corner text, dates, heading, card text, details, footer line.

```tsx
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import styles from './Component.module.css';

export interface WaxSealInviteProps {
  cornerTitle?: string;
  cornerText?: string;
  dateLine?: string;
  heading?: string;
  text?: string;
  details?: string;
  footer?: string;
  sealInitials?: string;
  imageUrl?: string;
  imageAlt?: string;
  className?: string;
}

type Point = [number, number];
type Vars = Record<string, string | number>;

/* Heading scale: long headings shrink so worst-case content keeps the composition.
   Length thresholds -> font multiplier + measure in ch. */
const headingFit = (len: number) =>
  len <= 26 ? { hf: 1, hch: 16 } : len <= 60 ? { hf: 0.78, hch: 20 } : len <= 120 ? { hf: 0.6, hch: 26 } : { hf: 0.44, hch: 32 };

const round = (n: number) => Math.round(n * 10) / 10;
const lump = (t: number, at: number, width: number) => {
  const d = Math.atan2(Math.sin(t - at), Math.cos(t - at));
  return Math.exp(-((d / width) ** 2));
};

function smoothClosedPath(pts: Point[]) {
  const n = pts.length;
  const p = (i: number) => pts[(i + n) % n];
  let d = `M${round(pts[0][0])},${round(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${round(c1[0])},${round(c1[1])} ${round(c2[0])},${round(c2[1])} ${round(p2[0])},${round(p2[1])}`;
  }
  return `${d}Z`;
}

const BLOB = smoothClosedPath(
  Array.from({ length: 44 }, (_, i): Point => {
    const t = (i / 44) * Math.PI * 2;
    const r =
      84 *
        (1 +
          0.03 * Math.sin(3 * t + 0.7) +
          0.022 * Math.sin(5 * t + 2.1) +
          0.014 * Math.sin(9 * t + 1.3) +
          0.008 * Math.sin(14 * t + 0.4)) +
      8 * lump(t, 0.85, 0.2) +
      5 * lump(t, 3.9, 0.16) +
      4 * lump(t, 5.35, 0.13);
    return [100 + r * Math.cos(t), 100 + r * Math.sin(t)];
  }),
);

const POCKET = [
  { d: 'M0,5 Q0,0 5,3 L276,186 Q292,197 276,208 L5,381 Q0,384 0,379 Z', fill: 'left' },
  { d: 'M600,5 Q600,0 595,3 L324,186 Q308,197 324,208 L595,381 Q600,384 600,379 Z', fill: 'right' },
  { d: 'M0,384 L0,372 C90,322 196,254 282,212 Q300,203 318,212 C404,254 510,322 600,372 L600,384 Z', fill: 'bottom' },
];
const FLAP_BASE = 'M0,0 L600,0 L600,6 L433,131 L167,131 L0,6 Z';
const FLAP_TIP = 'M165.7,0 L434.3,0 L330,78 Q300,100 270,78 Z';

/* "Seven courses and **natural wines**" -> plain text with the starred part in bold. */
function withBold(value: string) {
  return value.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

const sanitize = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '');

function WaxSeal({ id, initials, glint }: { id: string; initials: string; glint: boolean }) {
  const size = initials.length <= 1 ? 92 : initials.length === 2 ? 68 : initials.length === 3 ? 50 : 40;
  return (
    <svg className={styles.sealSvg} viewBox="-20 -20 240 240" aria-hidden="true">
      <defs>
        <path id={`${id}-blob`} d={BLOB} />
        <clipPath id={`${id}-clip`}>
          <use href={`#${id}-blob`} />
        </clipPath>
        <linearGradient id={`${id}-glint`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <filter id={`${id}-wax`} x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceAlpha" stdDeviation="9" result="pool" />
          <feColorMatrix in="SourceGraphic" type="luminanceToAlpha" result="relief" />
          <feGaussianBlur in="relief" stdDeviation="2" result="reliefSoft" />
          <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="7" result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.035 0 0 0 0" result="mottle" />
          <feComposite in="pool" in2="reliefSoft" operator="arithmetic" k1="1" result="relief2" />
          <feComposite in="relief2" in2="mottle" operator="arithmetic" k2="1" k3="1" result="height" />
          <feDiffuseLighting in="height" surfaceScale="7" diffuseConstant="1.2" lightingColor="#fff" result="diffuse">
            <feDistantLight azimuth="235" elevation="48" />
          </feDiffuseLighting>
          <feSpecularLighting in="height" surfaceScale="7" specularConstant="1.05" specularExponent="34" lightingColor="#fff" result="spec">
            <feDistantLight azimuth="235" elevation="54" />
          </feSpecularLighting>
          <feFlood className={styles.floodWax} result="wax" />
          <feComposite in="wax" in2="diffuse" operator="arithmetic" k1="0.98" result="lit" />
          <feComposite in="SourceAlpha" in2="pool" operator="arithmetic" k2="1" k3="-1" result="rim" />
          <feFlood className={styles.floodGlow} result="glowColor" />
          <feComposite in="glowColor" in2="rim" operator="in" result="glow" />
          <feComposite in="glow" in2="lit" operator="arithmetic" k2="0.55" k3="1" result="translucent" />
          <feComposite in="spec" in2="translucent" operator="arithmetic" k2="0.55" k3="1" result="shine" />
          <feComposite in="shine" in2="SourceAlpha" operator="in" />
        </filter>
      </defs>
      {/* Smooth poured wax: a rounded raised rim, a flat pressed centre and a tone-on-tone script monogram. */}
      <g id={`${id}-body`} filter={`url(#${id}-wax)`}>
        <use href={`#${id}-blob`} fill="#8c8c8c" />
        <circle cx="100" cy="100" r="72" fill="none" stroke="#b2b2b2" strokeWidth="5" />
        <circle cx="100.5" cy="99.5" r="68" fill="none" stroke="#d4d4d4" strokeWidth="6" />
        <circle cx="100" cy="100" r="64" fill="none" stroke="#e6e6e6" strokeWidth="5" />
        <circle cx="100" cy="100" r="60.5" fill="none" stroke="#c2c2c2" strokeWidth="3" />
        <circle cx="100" cy="100" r="59" fill="#767676" />
        <text x="100" y="104" className={styles.sealType} fontSize={size} fill="#a2a2a2" textAnchor="middle" dominantBaseline="central">
          {initials}
        </text>
      </g>
      <g clipPath={`url(#${id}-clip)`}>
        {glint && <rect className={styles.glint} x="-20" y="-20" width="120" height="240" fill={`url(#${id}-glint)`} />}
      </g>
    </svg>
  );
}

export default function WaxSealInvite({
  cornerTitle = 'Summer supper /\nat the studio',
  cornerText = 'One long table.\nBring someone dear.',
  dateLine = 'Friday 20\nJune 2027\n8 pm',
  heading = 'Cherry Supper',
  text = 'Seven courses and **natural wines**',
  details = 'Friday 20 June\n8 pm till late\n14 Orchard Lane',
  footer = 'Kindly reply by **6 June** so we can set your place.',
  sealInitials = 'CS',
  imageUrl = 'https://static.wixstatic.com/media/a9d1be_b2b9776ae545405a850706aaed5871fc~mv2.png/v1/fill/w_720,h_1008,al_c,q_80/photo.jpg',
  imageAlt = 'Cherries in a crystal bowl and coupe on a sunlit tablecloth',
  className,
}: WaxSealInviteProps) {
  const [open, setOpen] = useState(false);
  const [played, setPlayed] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [seen, setSeen] = useState(false);
  const uid = sanitize(useId());
  const cardId = `${uid}-card`;
  const headingId = `${uid}-heading`;

  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const envRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLElement>(null);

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
        if (!entry.isIntersecting) return;
        setSeen(true);
        io.disconnect();
      },
      { threshold: 0.4 },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const env = envRef.current;
    const card = cardRef.current;
    if (!root || !env || !card) return;
    const measure = () => {
      const envH = env.offsetHeight;
      const top = env.offsetTop;
      const baseH = card.offsetHeight;
      // Both prints grow once they are out of the envelope (--ws-grow, set in CSS).
      const grow = parseFloat(getComputedStyle(frameRef.current ?? root).getPropertyValue('--ws-grow')) || 1;
      const cardH = baseH * grow;
      const closedH = envH + 2 * top;
      // Extra headroom for the photo print that peeks above the card.
      const photoRoom = env.offsetWidth * 0.18 * grow;
      const inset = envH * 0.05;
      const rise = Math.min(-envH * 0.2, envH * 0.62 - (inset + baseH));
      // How far the envelope drops while opening: enough that the rising prints (photo sits at 2%)
      // never pass the top edge mid-flight, at any width.
      const margin = 8;
      const sink = Math.max(envH * 0.38, margin - top - envH * 0.02 - rise);
      // Tall enough for the settled prints and for the dropped envelope.
      const openH = Math.max(closedH, cardH + 2 * Math.max(28, top * 0.55) + photoRoom, top + sink + envH + margin);
      const settledTop = (openH - cardH + photoRoom) / 2 - top - envH * 0.02;
      const settle = settledTop - sink - inset - rise;
      const set = (k: string, v: number) => root.style.setProperty(k, `${Math.round(v)}px`);
      set('--ws-open-h', openH);
      set('--ws-center', (openH - closedH) / 2);
      set('--ws-card-h', baseH);
      set('--ws-sink', sink);
      set('--ws-rise', rise);
      set('--ws-settle', settle);

      // Fit a fixed-height host (e.g. a Studio box sized when the component was placed):
      // find the nearest ancestor that ends before our open height and scale the scene into it.
      // Hosts that grow with us (auto height) never trigger this, so the scale stays 1.
      const rect = root.getBoundingClientRect();
      const zoom = root.offsetHeight ? rect.height / root.offsetHeight : 1;
      let avail = Infinity;
      let node = root.parentElement;
      for (let i = 0; node && i < 4; i++, node = node.parentElement) {
        const room = (node.getBoundingClientRect().bottom - rect.top) / (zoom || 1);
        if (room > 40) avail = Math.min(avail, room);
      }
      const fit = avail < openH - 1 ? Math.max(0.3, avail / openH) : 1;
      root.style.setProperty('--ws-fit', String(Math.round(fit * 1000) / 1000));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    ro.observe(card);
    let host = root.parentElement;
    for (let i = 0; host && i < 4; i++, host = host.parentElement) ro.observe(host);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!played || !reduced) return;
    frameRef.current?.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
  }, [open, played, reduced]);

  const toggle = useCallback(() => {
    setPlayed(true);
    setOpen((v) => !v);
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Escape' && open) toggle();
  };
  const hover = (on: boolean) => rootRef.current?.style.setProperty('--ws-h', on ? '1' : '0');

  const initials = sealInitials.trim().slice(0, 4);
  const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

  // State classes drive a fixed keyframe timeline (see Component.module.css):
  // .open = full open choreography, .close = reverse, .staticOpen = reduced-motion end state.
  const stateClass = reduced ? (open ? styles.staticOpen : undefined) : open ? styles.open : played ? styles.close : undefined;

  const { hf, hch } = headingFit(heading.length);

  const rootStyle: Vars = {
    '--ws-o': open ? 1 : 0,
    '--ws-hf': hf,
    '--ws-hch': hch,
  };

  return (
    <div ref={rootRef} className={cx(styles.root, stateClass, className)} style={rootStyle as CSSProperties}>
      <span className={styles.lamp} aria-hidden="true" />
      <span className={styles.grain} aria-hidden="true" />
      <div ref={frameRef} className={styles.frame}>
        <div ref={envRef} className={styles.envelope}>
          <span className={cx(styles.layer, styles.back)} aria-hidden="true">
            <span className={styles.backLiner} />
          </span>

          <span className={cx(styles.layer, styles.flapLayer)} aria-hidden="true">
            <span className={styles.flapTug}>
              <span className={styles.flap}>
                <svg className={styles.face} viewBox="0 0 600 131" preserveAspectRatio="none">
                  <path className={styles.flapShadow} d={FLAP_BASE} filter={`url(#${uid}-soft)`} />
                  <path d={FLAP_BASE} fill={`url(#${uid}-g-flap)`} />
                  <path className={styles.paperEdge} d={FLAP_BASE} fill={`url(#${uid}-laid)`} />
                  <path className={styles.crease} d="M2,2.5 L598,2.5" />
                </svg>
                <span className={cx(styles.face, styles.lining, styles.liningBase)}>
                  <span className={cx(styles.liner, styles.linerBase)} />
                </span>
                <span className={styles.tipHinge}>
                  <svg className={cx(styles.face, styles.faceFull)} viewBox="0 0 600 92" preserveAspectRatio="none">
                    <path className={styles.flapShadow} d={FLAP_TIP} filter={`url(#${uid}-soft)`} />
                    <path d={FLAP_TIP} fill={`url(#${uid}-g-tip)`} />
                    <path className={styles.paperEdge} d={FLAP_TIP} fill={`url(#${uid}-laid)`} />
                  </svg>
                  <span className={cx(styles.face, styles.faceFull, styles.lining, styles.liningTip)}>
                    <span className={cx(styles.liner, styles.linerTip)} />
                  </span>
                  {/* The seal rides on the flap tip: it lets go of the pocket whole and swings away with the flap. */}
                  <span className={styles.sealMount}>
                    <span className={styles.sealWhole}>
                      <svg className={styles.sealShadow} viewBox="-20 -20 240 240">
                        <filter id={`${uid}-blurS`}>
                          <feGaussianBlur stdDeviation="2.4" />
                        </filter>
                        <filter id={`${uid}-blurL`} x="-40%" y="-40%" width="180%" height="180%">
                          <feGaussianBlur stdDeviation="10" />
                        </filter>
                        <use className={styles.shadowFar} href={`#${uid}-blob`} filter={`url(#${uid}-blurL)`} />
                        <use className={styles.shadowNear} href={`#${uid}-blob`} filter={`url(#${uid}-blurS)`} />
                      </svg>
                      <span className={styles.sealLift}>
                        <WaxSeal id={uid} initials={initials} glint={seen && !reduced} />
                      </span>
                    </span>
                  </span>
                </span>
              </span>
            </span>
          </span>

          <div className={cx(styles.layer, styles.cardTrack)}>
            <div className={styles.photoLift}>
              <div className={styles.photoSettle}>
                <figure className={styles.photo}>
                  <span className={styles.photoFrame}>
                    {imageUrl && <img className={styles.photoImg} src={imageUrl} alt={imageAlt} loading="lazy" decoding="async" />}
                  </span>
                </figure>
              </div>
            </div>
            <div className={styles.cardLift}>
              <div className={styles.cardSettle}>
                <article ref={cardRef} id={cardId} className={styles.card} aria-hidden={!open} aria-labelledby={headingId}>
                  {(cornerTitle || cornerText || dateLine) && (
                    <div className={styles.top}>
                      {(cornerTitle || cornerText) && (
                        <div className={styles.corner}>
                          {cornerTitle && <p className={styles.cornerTitle}>{cornerTitle}</p>}
                          {cornerText && <p className={styles.cornerText}>{withBold(cornerText)}</p>}
                        </div>
                      )}
                      {dateLine && <p className={styles.date}>{dateLine}</p>}
                    </div>
                  )}
                  <div className={styles.body}>
                    <h3 id={headingId} className={styles.heading}>
                      {heading}
                    </h3>
                    {text && <p className={styles.text}>{withBold(text)}</p>}
                    {details && <p className={styles.details}>{withBold(details)}</p>}
                  </div>
                  {footer && <p className={styles.footer}>{withBold(footer)}</p>}
                </article>
              </div>
            </div>
          </div>

          <svg className={cx(styles.layer, styles.pocket)} viewBox="0 0 600 384" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={`${uid}-g-left`} x1="0" y1="0" x2="1" y2="0.4">
                <stop offset="0" className={styles.stopLit} />
                <stop offset="1" className={styles.stopBase} />
              </linearGradient>
              <linearGradient id={`${uid}-g-right`} x1="1" y1="0" x2="0" y2="0.4">
                <stop offset="0" className={styles.stopShade} />
                <stop offset="1" className={styles.stopDeep} />
              </linearGradient>
              <linearGradient id={`${uid}-g-bottom`} x1="0" y1="0" x2="0.15" y2="1">
                <stop offset="0" className={styles.stopLit} />
                <stop offset="0.55" className={styles.stopBase} />
                <stop offset="1" className={styles.stopShade} />
              </linearGradient>
              <linearGradient id={`${uid}-g-flap`} x1="0" y1="0" x2="0.2" y2="1">
                <stop offset="0" className={styles.stopShade} />
                <stop offset="0.18" className={styles.stopBase} />
                <stop offset="1" className={styles.stopLit} />
              </linearGradient>
              <linearGradient id={`${uid}-g-tip`} x1="0" y1="0" x2="0.2" y2="1">
                <stop offset="0" className={styles.stopLit} />
                <stop offset="1" className={styles.stopBright} />
              </linearGradient>
              <pattern id={`${uid}-laid`} width="54" height="2.6" patternUnits="userSpaceOnUse">
                <rect width="54" height="0.7" className={styles.laidLine} />
                <rect width="1.1" height="2.6" className={styles.chainLine} />
              </pattern>
              <filter id={`${uid}-soft`} x="-10%" y="-10%" width="120%" height="140%">
                <feGaussianBlur stdDeviation="5" />
              </filter>
              <filter id={`${uid}-fold`} x="-10%" y="-10%" width="120%" height="130%">
                <feDropShadow dx="0" dy="2.5" stdDeviation="3.5" floodColor="#000" floodOpacity="0.14" />
              </filter>
            </defs>
            {POCKET.map((p) => (
              <g key={p.fill} filter={`url(#${uid}-fold)`}>
                <path d={p.d} fill={`url(#${uid}-g-${p.fill})`} />
                <path className={styles.paperEdge} d={p.d} fill={`url(#${uid}-laid)`} />
              </g>
            ))}
          </svg>

        </div>
      </div>

      <button
        type="button"
        className={styles.button}
        aria-expanded={open}
        aria-controls={cardId}
        aria-label={open ? `Close the invitation: ${heading}` : `Open the invitation: ${heading}`}
        onClick={toggle}
        onKeyDown={onKeyDown}
        onPointerEnter={() => hover(true)}
        onPointerLeave={() => hover(false)}
        onFocus={() => hover(true)}
        onBlur={() => hover(false)}
      />
    </div>
  );
}
```

```css
.root {
  --seal: #6e0f19;
  --envelope: #ecebe8;
  --ws-font-display: 'Pinyon Script', 'Snell Roundhand', cursive;
  --ws-font-ui: 'Montserrat', 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  --ws-font-seal: 'Didot', 'Bodoni 72', 'Bodoni Moda', 'Playfair Display', Georgia, serif;
  --ws-spring: linear(0, 0.006, 0.025 2.8%, 0.101 6.1%, 0.539 18.9%, 0.721 25.3%, 0.849 31.5%, 0.937 38.1%, 0.968 41.8%, 0.991 45.7%, 1.006 50.1%, 1.015 55%, 1.017 63.9%, 1.001 85.3%, 1);
  --ws-easeOut: cubic-bezier(0.22, 1, 0.36, 1);
  --ws-gutter: clamp(16px, 6cqi, 64px);
  --ws-w: min(calc(100cqi - 2 * var(--ws-gutter)), 400px);
  --ws-o: 0;
  --ws-h: 0;

  position: relative;
  isolation: isolate;
  overflow: clip;
  container-type: inline-size;
  container-name: wsroot;
  box-sizing: border-box;
  inline-size: 100%;
  /* Always as tall as the open state, so a fixed-height host frame never clips the cards. */
  min-block-size: var(--ws-open-h, calc(var(--ws-w) * 1.3));
  border-radius: 28px;
  background: radial-gradient(120% 90% at 50% 40%, #141414 0%, #070707 70%), #070707;
  color: #c0272b;
  font-family: var(--ws-font-ui);
}

.root::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: radial-gradient(80% 60% at 50% 100%, color-mix(in oklab, var(--seal) 7%, transparent) 0%, transparent 62%);
  pointer-events: none;
}

/* Open/close state classes (set from TSX) drive the fixed keyframe timeline below. */

.lamp {
  position: absolute;
  inset-block-start: -30%;
  inset-inline-start: -10%;
  inline-size: 80%;
  aspect-ratio: 1;
  z-index: -1;
  pointer-events: none;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgba(255, 255, 255, 0.07), transparent);
  filter: blur(30px);
}

.grain {
  position: absolute;
  inset: 0;
  z-index: 20;
  pointer-events: none;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 .8 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
  opacity: 0.11;
  mix-blend-mode: overlay;
}

.frame {
  /* --ws-fit (set in TSX) shrinks the whole scene when the host box is shorter than the open state. */
  transform: scale(var(--ws-fit, 1));
  transform-origin: 50% 0;
  --ws-ink: #c0272b;
  --ws-paper: #f3f0ea;
  --ws-grow: 1.32;
  /* Nudges the open pair right so it sits centred on the envelope. */
  --ws-shift: 0.08;

  display: grid;
  justify-items: center;
  padding-block: clamp(44px, 11cqi, 96px);
  padding-inline: var(--ws-gutter);
}

.envelope {
  position: relative;
  inline-size: var(--ws-w);
  aspect-ratio: 600 / 384;
  transform-origin: 50% 60%;
  /* --ws-center (set in TSX) drops the closed envelope to the middle of the reserved height. */
  transform: translateY(var(--ws-center, 0px)) rotate(-2.4deg);
}

.layer {
  position: absolute;
  inset: 0;
}

.back {
  z-index: 1;
  border-radius: 6px;
  background: linear-gradient(180deg, color-mix(in oklab, var(--envelope) 90%, black) 0%, color-mix(in oklab, var(--envelope) 84%, black) 60%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.6),
    0 1px 2px rgba(0, 0, 0, 0.45),
    0 6px 12px -4px rgba(0, 0, 0, 0.45),
    calc(var(--ws-w) * 0.04) calc(var(--ws-w) * 0.07) calc(var(--ws-w) * 0.09) calc(var(--ws-w) * -0.02) rgba(0, 0, 0, 0.6);
}

.backLiner {
  position: absolute;
  inset-block: 2.6% 38%;
  inset-inline: 2.4%;
  border-radius: 3px 3px 0 0;
  box-shadow: inset 0 calc(var(--ws-w) * 0.02) calc(var(--ws-w) * 0.03) rgba(0, 0, 0, 0.12);
}

.liner,
.backLiner {
  background:
    radial-gradient(120% 90% at 30% 0%, rgba(255, 255, 255, 0.3) 0%, transparent 70%),
    color-mix(in oklab, var(--envelope) 88%, black);
}

.flapLayer {
  z-index: calc(5 - var(--ws-o) * 3);
}

.open .flapLayer {
  transition: z-index 0s linear 520ms;
}

.close .flapLayer {
  /* Back in front of the pocket and cards as soon as the closing flap passes upright. */
  transition: z-index 0s linear 800ms;
}

.flapTug {
  position: absolute;
  inset-block-start: 0;
  inset-inline: 0;
  block-size: calc(223 / 384 * 100%);
  transform-origin: 50% 0;
  transform-style: preserve-3d;
  transform: perspective(1500px) rotateX(calc(var(--ws-h) * (1 - var(--ws-o)) * 9deg));
  transition: transform 420ms cubic-bezier(0.34, 1.4, 0.64, 1);
}

.flap {
  position: absolute;
  inset: 0;
  transform-origin: 50% 0;
  transform-style: preserve-3d;
}

.open .flap {
  animation: flapOpen 960ms var(--ws-spring) 420ms both;
}

.close .flap {
  animation: flapClose 560ms cubic-bezier(0.5, 0, 0.25, 1) 560ms both;
}

.face {
  position: absolute;
  inset-block-start: 0;
  inset-inline: 0;
  inline-size: 100%;
  block-size: calc(131 / 223 * 100%);
  overflow: visible;
  backface-visibility: hidden;
}

.tipHinge {
  position: absolute;
  inset-block-start: calc(130 / 223 * 100%);
  inset-inline: 0;
  block-size: calc(92 / 223 * 100%);
  transform-origin: 50% 0;
  transform-style: preserve-3d;
}

.faceFull {
  block-size: 100%;
}

/* The tip folds against the flap swing: the readable 3D bend beat. */
.open .tipHinge {
  animation: tipBendOpen 960ms var(--ws-spring) 420ms both;
}

.close .tipHinge {
  animation: tipBendClose 520ms cubic-bezier(0.3, 0, 0.3, 1) 560ms both;
}

@keyframes tipBendOpen {
  0% { transform: rotateX(0deg); }
  34% { transform: rotateX(-38deg); }
  64% { transform: rotateX(15deg); }
  100% { transform: rotateX(0deg); }
}

@keyframes tipBendClose {
  0% { transform: rotateX(0deg); }
  40% { transform: rotateX(26deg); }
  100% { transform: rotateX(0deg); }
}

.lining {
  transform: rotateY(180deg);
  background: color-mix(in oklab, var(--envelope) 92%, black);
}

.liningBase {
  clip-path: polygon(0% 0%, 100% 0%, 100% 4.6%, 72.2% 100%, 27.8% 100%, 0% 4.6%);
}

.liningTip {
  clip-path: polygon(27.6% 0%, 72.4% 0%, 55% 84.8%, 50% 96%, 45% 84.8%);
}

.liner {
  position: absolute;
  inset: 0;
}

.linerBase {
  clip-path: polygon(2.6% 6%, 97.4% 6%, 97.4% 9.5%, 70.6% 100%, 29.4% 100%, 2.6% 9.5%);
  background-position: 0 0;
}

.linerTip {
  clip-path: polygon(29.4% 0%, 70.6% 0%, 54% 76%, 50% 86%, 46% 76%);
}

.flapShadow {
  fill: rgba(0, 0, 0, 0.16);
  transform: translateY(4px);
  opacity: calc(1 - var(--ws-o));
}

.open .flapShadow {
  transition: opacity 220ms ease 160ms;
}

.close .flapShadow {
  transition: opacity 320ms ease 950ms;
}

.crease {
  fill: none;
  stroke: rgba(0, 0, 0, 0.1);
  stroke-width: 1.4;
  vector-effect: non-scaling-stroke;
}

.paperEdge {
  stroke: #fff;
  stroke-opacity: 0.55;
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

/* Glassine has no laid lines: a faint frost replaces them. */
.laidLine {
  fill: rgba(255, 255, 255, 0.05);
}

.chainLine {
  fill: rgba(255, 255, 255, 0);
}

/* Solid paper: nothing inside shows through before the cards come out. */
.stopBright {
  stop-color: color-mix(in oklab, var(--envelope) 60%, white);
  stop-opacity: 1;
}

.stopLit {
  stop-color: color-mix(in oklab, var(--envelope) 80%, white);
  stop-opacity: 1;
}

.stopBase {
  stop-color: var(--envelope);
  stop-opacity: 1;
}

.stopShade {
  stop-color: color-mix(in oklab, var(--envelope) 92%, black);
  stop-opacity: 1;
}

.stopDeep {
  stop-color: color-mix(in oklab, var(--envelope) 86%, black);
  stop-opacity: 1;
}

.cardTrack {
  z-index: calc(3 + var(--ws-o) * 4);
  clip-path: inset(-400% -40% 0% -40%);
}

.open .cardTrack {
  animation: clipOpen 760ms ease-in 700ms both;
  transition: z-index 0s linear 1140ms;
}

.close .cardTrack {
  /* Trim at the pocket's bottom edge the moment the cards drop behind it. */
  animation: clipClose 60ms linear 520ms both;
  transition: z-index 0s linear 520ms;
}

.cardLift {
  position: absolute;
  inset-block-start: 6%;
  inset-inline-start: 30%;
  inline-size: 50%;
}

.open .cardLift {
  animation: cardRise 640ms var(--ws-easeOut) 700ms both;
}

.close .cardLift {
  animation: cardRiseIn 460ms cubic-bezier(0.4, 0, 0.2, 1) 380ms both;
}

.cardSettle {
  transform-origin: 50% 0;
}

.open .cardSettle {
  animation: settleOut 980ms var(--ws-spring) 1240ms both;
}

.close .cardSettle {
  animation: settleIn 480ms cubic-bezier(0.5, 0, 0.3, 1) 40ms both;
}

.card {
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  container-type: inline-size;
  aspect-ratio: 5 / 7;
  padding-block: 8% 7%;
  padding-inline: 7%;
  border-radius: 2px;
  isolation: isolate;
  background-color: var(--ws-paper);
  background-image: radial-gradient(120% 80% at 18% 0%, #fbfaf7 0%, transparent 60%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    0 1px 2px rgba(0, 0, 0, 0.3),
    0 calc(4px + var(--ws-o) * 26px) calc(8px + var(--ws-o) * 46px) calc(var(--ws-o) * -8px) rgba(0, 0, 0, calc(0.3 + var(--ws-o) * 0.32));
  color: var(--ws-ink);
}

.card::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='140'><path d='M0 2h160M0 13h160M0 25h160M0 36h160M0 48h160M0 60h160M0 71h160M0 83h160M0 94h160M0 106h160M0 118h160M0 129h160' stroke='rgb(90,60,40)' stroke-opacity='.018' stroke-width='.8'/><path d='M0 6h160M0 17h160M0 29h160M0 41h160M0 52h160M0 64h160M0 76h160M0 87h160M0 99h160M0 111h160M0 123h160M0 134h160' stroke='rgb(90,60,40)' stroke-opacity='.012' stroke-width='.6'/><path d='M30 0v140M92 0v140M151 0v140' stroke='rgb(90,60,40)' stroke-opacity='.008' stroke-width='1.2'/></svg>") 0 0 / 160px 140px 0 0 / 160px 140px;
  pointer-events: none;
}

.open .card {
  transition: box-shadow 900ms ease 1240ms;
}

.close .card {
  transition: box-shadow 520ms ease 320ms;
}

.top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8%;
}

/* The note takes what the dates leave, and wraps at word gaps only. */
.corner {
  flex: 1 1 auto;
  min-inline-size: 0;
  display: grid;
  gap: 0.15em;
}

.cornerTitle,
.cornerText,
.date,
.details {
  margin: 0;
  font-size: clamp(10px, 3.6cqi, 17px);
  line-height: 1.14;
  letter-spacing: 0.045em;
  white-space: pre-line;
  overflow-wrap: break-word;
  hyphens: auto;
}

.cornerTitle {
  font-weight: 700;
  text-transform: uppercase;
  text-wrap: balance;
}

.cornerText {
  font-weight: 500;
  letter-spacing: 0.035em;
}

.date {
  flex: 0 0 auto;
  max-inline-size: 48%;
  font-size: clamp(10.8px, 4.2cqi, 20px);
  font-weight: 700;
  line-height: 1.02;
  text-align: end;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums lining-nums;
}

/* Heading sits just above the middle; the line and details hang right under it. */
.body {
  display: grid;
  justify-items: center;
  gap: 0.55em;
  margin-block: auto;
  padding-block: 6% 12%;
  text-align: center;
}

.heading {
  margin: 0 0 0.05em;
  max-inline-size: 100%;
  font-family: var(--ws-font-display);
  font-size: calc(clamp(30px, 19cqi, 100px) * var(--ws-hf, 1));
  font-weight: 400;
  line-height: 1.04;
  letter-spacing: 0;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.text {
  margin: 0;
  font-size: clamp(10px, 3.4cqi, 16px);
  font-weight: 500;
  line-height: 1.35;
  letter-spacing: 0.045em;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.details {
  margin-block-start: 0.5em;
  font-size: clamp(10px, 3.7cqi, 17px);
  font-weight: 700;
  line-height: 1.1;
  text-transform: uppercase;
}

.footer {
  margin: 0;
  font-size: clamp(10px, 2.9cqi, 14px);
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0.045em;
  text-align: center;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.text strong,
.details strong,
.footer strong,
.cornerText strong {
  font-weight: 700;
}

/* Photo print tucked behind the card: white border, rises a beat earlier and tilts the other way. */
.photoLift {
  position: absolute;
  inset-block-start: 2%;
  inset-inline-start: 14%;
  inline-size: 50%;
}

.photo {
  margin: 0;
  box-sizing: border-box;
  inline-size: 100%;
  aspect-ratio: 5 / 7;
  block-size: var(--ws-card-h, auto);
  padding: 0;
  overflow: hidden;
  border-radius: 2px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 10px 28px -10px rgba(0, 0, 0, 0.55);
}

.photoFrame {
  position: relative;
  display: block;
  block-size: 100%;
  overflow: hidden;
  background: radial-gradient(70% 60% at 35% 35%, color-mix(in oklab, var(--seal) 70%, white) 0%, transparent 70%), color-mix(in oklab, var(--seal) 80%, black);
}

.photoImg {
  position: absolute;
  inset: 0;
  display: block;
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
}

.open .photoLift {
  animation: photoRise 680ms var(--ws-easeOut) 640ms both;
}

.close .photoLift {
  animation: photoRiseIn 460ms cubic-bezier(0.4, 0, 0.2, 1) 420ms both;
}

.open .photoSettle {
  animation: photoOut 1000ms var(--ws-spring) 1160ms both;
}

.close .photoSettle {
  animation: photoIn 480ms cubic-bezier(0.5, 0, 0.3, 1) 60ms both;
}

.photoSettle {
  transform-origin: 50% 0;
}

@keyframes photoRise {
  from { transform: translateY(0); }
  to { transform: translateY(var(--ws-rise, 0px)); }
}

@keyframes photoRiseIn {
  from { transform: translateY(var(--ws-rise, 0px)); }
  to { transform: translateY(0); }
}

@keyframes photoOut {
  from { transform: translate(0, 0) rotate(0deg) scale(1); }
  to { transform: translate(calc(var(--ws-w) * (var(--ws-shift) - 0.08)), calc(var(--ws-settle, 0px) - var(--ws-w) * 0.15)) rotate(-1deg) scale(var(--ws-grow)); }
}

@keyframes photoIn {
  from { transform: translate(calc(var(--ws-w) * (var(--ws-shift) - 0.08)), calc(var(--ws-settle, 0px) - var(--ws-w) * 0.15)) rotate(-1deg) scale(var(--ws-grow)); }
  to { transform: translate(0, 0) rotate(0deg) scale(1); }
}

.heading::selection,
.text::selection,
.date::selection,
.cornerTitle::selection,
.cornerText::selection,
.details::selection,
.footer::selection {
  background: color-mix(in oklab, var(--seal) 22%, transparent);
  color: var(--ws-ink);
}

.pocket {
  z-index: 4;
  inline-size: 100%;
  block-size: 100%;
  overflow: visible;
}

/* On the flap tip: 90.2% of the tip height lands the seal where the flap meets the pocket. */
.sealMount {
  position: absolute;
  inset-inline-start: 50%;
  inset-block-start: 90.2%;
  inline-size: 24.5%;
  aspect-ratio: 1;
  transform: translate(-50%, -50%) translateZ(1px);
  backface-visibility: hidden;
}

.sealWhole {
  position: absolute;
  inset: 0;
}

.open .sealWhole {
  animation: sealRelease 460ms cubic-bezier(0.3, 0, 0.3, 1) both;
}

@keyframes sealRelease {
  0% { transform: translateY(0) scale(1); }
  45% { transform: translateY(-4%) scale(1.05); }
  100% { transform: translateY(-2%) scale(1.02); }
}

.sealShadow,
.sealSvg {
  position: absolute;
  inset: -10%;
  inline-size: 120%;
  block-size: 120%;
  overflow: visible;
}

.shadowFar {
  fill: rgba(4, 6, 14, 0.75);
  transform-box: fill-box;
  transform-origin: center;
  transform: translate(calc(5px + var(--ws-h) * 7px), calc(9px + var(--ws-h) * 12px)) scale(calc(1 + var(--ws-h) * 0.05));
  opacity: calc(0.85 - var(--ws-h) * 0.25);
  transition: transform 420ms cubic-bezier(0.34, 1.3, 0.64, 1), opacity 420ms ease;
}

.shadowNear {
  fill: rgba(4, 6, 14, 0.8);
  transform-box: fill-box;
  transform-origin: center;
  transform: translate(1.5px, 3px);
  opacity: calc(0.9 - var(--ws-h) * 0.7);
  transition: opacity 300ms ease;
}

.sealLift {
  position: absolute;
  inset: 0;
  transform: translateY(calc(var(--ws-h) * -6%)) scale(calc(1 + var(--ws-h) * 0.045)) rotate(calc(var(--ws-h) * -4deg));
  transition: transform 460ms cubic-bezier(0.34, 1.5, 0.64, 1);
}

.floodWax {
  flood-color: var(--seal);
}

.floodGlow {
  flood-color: color-mix(in oklab, var(--seal) 72%, #ff7a6a);
}

.sealType {
  font-family: var(--ws-font-display);
  font-weight: 400;
  letter-spacing: -0.02em;
}

.glint {
  mix-blend-mode: screen;
  transform: translateX(-160px) skewX(-18deg);
  animation: glintSweep 1500ms cubic-bezier(0.45, 0, 0.25, 1) 900ms both;
}

@keyframes glintSweep {
  to {
    transform: translateX(260px) skewX(-18deg);
  }
}

.button {
  position: absolute;
  inset: 0;
  z-index: 30;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: inherit;
  background: transparent;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.button:focus-visible {
  outline: 2px solid color-mix(in oklab, var(--seal) 70%, white);
  outline-offset: -6px;
}

/* --- Open choreography (fixed timeline, every beat capturable) ---
   0-460ms    the seal lets go of the pocket whole (lift and swell)
   420-1380ms flap swings open in 3D, carrying the seal, while the tip folds against it
   480-1380ms envelope sinks into the stage
   640-1460ms photo print and card rise out together
   1160-2220ms both fan apart and settle on a spring
   Closing mirrors it: the cards slide back in and the flap brings the seal down onto the pocket. */

.open .envelope {
  animation: envTilt 900ms var(--ws-easeOut) 480ms both;
}

.close .envelope {
  animation: envTiltIn 700ms cubic-bezier(0.4, 0, 0.2, 1) 380ms both;
}

@keyframes envTilt {
  from { transform: translate(0, var(--ws-center, 0px)) rotate(-2.4deg); }
  to {
    transform: translate(calc(var(--ws-w) * -0.045), var(--ws-sink, 0px)) rotate(-5deg);
  }
}

@keyframes envTiltIn {
  from {
    transform: translate(calc(var(--ws-w) * -0.045), var(--ws-sink, 0px)) rotate(-5deg);
  }
  to { transform: translate(0, var(--ws-center, 0px)) rotate(-2.4deg); }
}

@keyframes flapOpen {
  from { transform: rotateX(0deg); }
  to { transform: rotateX(166deg); }
}

@keyframes flapClose {
  from { transform: rotateX(166deg); }
  to { transform: rotateX(0deg); }
}

@keyframes cardRise {
  from { transform: translateY(0); }
  to { transform: translateY(var(--ws-rise, 0px)); }
}

@keyframes cardRiseIn {
  from { transform: translateY(var(--ws-rise, 0px)); }
  to { transform: translateY(0); }
}

@keyframes settleOut {
  from { transform: translate(0, 0) rotate(0deg) scale(1); }
  to {
    transform: translate(calc(var(--ws-w) * (var(--ws-shift) + 0.07)), var(--ws-settle, 0px)) rotate(12deg) scale(var(--ws-grow));
  }
}

@keyframes settleIn {
  from {
    transform: translate(calc(var(--ws-w) * (var(--ws-shift) + 0.07)), var(--ws-settle, 0px)) rotate(12deg) scale(var(--ws-grow));
  }
  to { transform: translate(0, 0) rotate(0deg) scale(1); }
}

@keyframes clipOpen {
  from { clip-path: inset(-400% -40% 0% -40%); }
  to { clip-path: inset(-400% -40% -400% -40%); }
}

@keyframes clipClose {
  from { clip-path: inset(-400% -40% -400% -40%); }
  to { clip-path: inset(-400% -40% 0% -40%); }
}

/* Reduced motion: jump straight to the open end state (with the JS crossfade). */
.staticOpen .envelope {
  transform: translate(calc(var(--ws-w) * -0.045), var(--ws-sink, 0px)) rotate(-5deg);
}

.staticOpen .flap {
  transform: rotateX(166deg);
}

.staticOpen .flapShadow {
  opacity: 0;
}

.staticOpen .cardTrack {
  z-index: 7;
  clip-path: inset(-400% -40% -400% -40%);
}

.staticOpen .cardLift {
  transform: translateY(var(--ws-rise, 0px));
}

.staticOpen .cardSettle {
  transform: translate(calc(var(--ws-w) * (var(--ws-shift) + 0.07)), var(--ws-settle, 0px)) rotate(12deg) scale(var(--ws-grow));
}

.staticOpen .photoLift {
  transform: translateY(var(--ws-rise, 0px));
}

.staticOpen .photoSettle {
  transform: translate(calc(var(--ws-w) * (var(--ws-shift) - 0.08)), calc(var(--ws-settle, 0px) - var(--ws-w) * 0.15)) rotate(-1deg) scale(var(--ws-grow));
}

@container wsroot (max-width: 520px) {
  .frame {
    --ws-grow: 1.08;
    --ws-shift: 0;
  }

  /* Phones: fine-print type, about half the desktop scale (owner's call, 2026-11-26); shown 1.08x once out. */
  .cornerTitle,
  .cornerText,
  .text,
  .details,
  .footer {
    font-size: 7px;
  }

  .date {
    font-size: 7.5px;
  }

  .heading {
    font-size: calc(28px * var(--ws-hf, 1));
  }

  /* Keep the dates up in the top-right corner beside the note, as on desktop. */
  .top {
    flex-wrap: nowrap;
  }

  .corner {
    flex: 1 1 auto;
    min-inline-size: 0;
  }

  .date {
    flex: 0 0 auto;
    max-inline-size: 48%;
  }

  .photoLift {
    inset-inline-start: 17%;
    inline-size: 62%;
  }

  .cardLift {
    inset-inline-start: 30%;
    inline-size: 62%;
  }
}
```
