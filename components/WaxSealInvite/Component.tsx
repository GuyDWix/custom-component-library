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

// Keep in step with `@container wsroot (max-width: 520px)` in the CSS.
const NARROW_ROOT = 520;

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
      // Both prints grow once they are out of the envelope; on wide roots the pair also nudges right to sit centred.
      const narrow = parseFloat(getComputedStyle(root).width) <= NARROW_ROOT;
      const grow = narrow ? 1.08 : 1.32;
      root.style.setProperty('--ws-grow', String(grow));
      root.style.setProperty('--ws-shift', narrow ? '0' : '0.08');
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
