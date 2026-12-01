import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import styles from './Component.module.css';

export interface HoloPassCardProps {
  /** Name of the event, printed large at the top of the pass. */
  eventName?: string;
  /** Who the pass belongs to. */
  holderName?: string;
  /** The holder's role (Speaker, Crew, Guest). Leave empty to hide it. */
  role?: string;
  /** Pass or membership number, set in large tabular numerals. */
  passNumber?: string;
  /** Date line under the event name. Leave empty to hide it. */
  date?: string;
  /** Venue, shown after the date. Leave empty to hide it. */
  venue?: string;
  /** How far the pass tilts. 0 keeps it flat, 1 is the default, 2 is dramatic. */
  tiltStrength?: number;
  /** A slow light sweep while nobody is touching the pass. */
  idleMotion?: boolean;
  /** Label of the button that turns on tilt-by-phone (only shown where a tap is needed). */
  enableTiltLabel?: string;
  /** Label of the same button once phone tilt is on. */
  tiltOnLabel?: string;
  /** Message shown when the phone refuses motion access. */
  tiltDeniedLabel?: string;
  className?: string;
}

type SensorState = 'hidden' | 'ask' | 'on' | 'denied';

interface PermissionCapable {
  requestPermission?: () => Promise<'granted' | 'denied' | 'default'>;
}

const TAU = Math.PI * 2;
const MAX_ANGLE = 13;
const CARD_HELP =
  'Tiltable pass. Move the pointer over it, drag it, or use the arrow keys to tilt it and catch the light. Escape levels it.';

const clamp1 = (v: number) => (v < -1 ? -1 : v > 1 ? 1 : v);

/** One closed guilloche line: a circle whose radius is modulated by a sine, with an optional slow envelope. */
function rosette(R: number, a: number, n: number, phase: number, seg: number, env = 0): string {
  const steps = n * seg;
  let d = '';
  for (let i = 0; i <= steps; i += 1) {
    const th = (i / steps) * TAU;
    const amp = env ? a * (0.55 + 0.45 * Math.cos(env * th)) : a;
    const r = R + amp * Math.sin(n * th + phase);
    d += `${i ? 'L' : 'M'}${(200 + r * Math.cos(th)).toFixed(1)} ${(200 + r * Math.sin(th)).toFixed(1)}`;
  }
  return `${d}Z`;
}

function band(R: number, a: number, n: number, count: number, seg: number, env = 0): string[] {
  const out: string[] = [];
  for (let k = 0; k < count; k += 1) out.push(rosette(R, a, n, (k / count) * TAU, seg, env));
  return out;
}

/** A woven ribbon of sine lines for the foil strip (viewBox 400 x 36). */
function ribbon(phase: number): string {
  let d = '';
  for (let i = 0; i <= 200; i += 1) {
    const x = i * 2;
    const y = 18 + 10.5 * Math.sin((x / 400) * TAU * 6 + phase);
    d += `${i ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
  }
  return d;
}

const SPECTRUM = ['#ff3d6e', '#ffb02e', '#f4ff5c', '#3dffa2', '#2ee6ff', '#5a7bff', '#c14dff', '#ff3d6e'];

function microLine(a: string, b: string, length: number): string {
  const unit = `${a} ${b}`.replace(/\s+/g, ' ').trim().toUpperCase();
  if (!unit) return '';
  let s = '';
  while (s.length < length) s += `${unit} · `;
  return s.slice(0, length);
}

export default function HoloPassCard({
  eventName = 'Northlight Forum on Light and Material',
  holderName = 'Maya Okafor',
  role = 'Speaker',
  passNumber = '0427',
  date = '12 to 14 March 2027',
  venue = 'Pier 9, Lisbon',
  tiltStrength = 1,
  idleMotion = true,
  enableTiltLabel = 'Enable tilt',
  tiltOnLabel = 'Tilt is on',
  tiltDeniedLabel = 'Motion access is blocked on this device. Drag the pass to tilt it instead.',
  className,
}: HoloPassCardProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const idA = `hpA${uid}`;
  const idB = `hpB${uid}`;
  const idGlow = `hpG${uid}`;
  const idMask = `hpM${uid}`;
  const idRing = `hpR${uid}`;

  const cardRef = useRef<HTMLDivElement>(null);
  const gradARef = useRef<SVGLinearGradientElement>(null);
  const gradBRef = useRef<SVGLinearGradientElement>(null);
  const specRef = useRef<SVGCircleElement>(null);

  const [entered, setEntered] = useState(false);
  const [sensor, setSensor] = useState<SensorState>('hidden');

  const strengthRef = useRef(tiltStrength);
  const idleRef = useRef(idleMotion);
  strengthRef.current = tiltStrength;
  idleRef.current = idleMotion;

  const sim = useRef({
    x: 0, y: 0, vx: 0, vy: 0, // smoothed tilt, -1..1
    inX: 0, inY: 0, // live input target
    kx: 0, ky: 0, // keyboard offset
    sw: 0, vsw: 0, // pendulum swing, degrees
    idleW: 0,
    last: 0,
    lastInput: 0,
    visible: false,
    reduced: false,
    dragging: false,
    started: false,
  });
  const rafRef = useRef<number | null>(null);
  const baseRef = useRef<{ b: number; g: number } | null>(null);
  const listeningRef = useRef(false);

  const seal = useMemo(
    () => ({
      outer: band(180, 8, 36, 6, 12),
      mid: band(128, 26, 12, 8, 22, 6),
      inner: band(66, 28, 8, 6, 24),
      core: band(20, 12, 5, 4, 28),
    }),
    [],
  );
  const ribbons = useMemo(() => [0, 1, 2, 3].map((k) => ribbon((k / 4) * TAU)), []);
  const microRing = useMemo(() => microLine(eventName, passNumber, 250), [eventName, passNumber]);
  const microStrip = useMemo(() => microLine(passNumber, holderName, 150), [passNumber, holderName]);

  const write = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    const s = sim.current;
    const raw = Number.isFinite(strengthRef.current) ? strengthRef.current : 1;
    const strength = Math.max(0, Math.min(2.5, raw)) * (s.reduced ? 0.4 : 1);
    const px = s.x * Math.min(strength, 1.6);
    const py = s.y * Math.min(strength, 1.6);
    const st = el.style;
    st.setProperty('--rx', `${(-s.y * MAX_ANGLE * strength).toFixed(2)}deg`);
    st.setProperty('--ry', `${(s.x * MAX_ANGLE * strength).toFixed(2)}deg`);
    st.setProperty('--tx', px.toFixed(3));
    st.setProperty('--ty', py.toFixed(3));
    st.setProperty('--sw', `${s.sw.toFixed(2)}deg`);
    st.setProperty('--gx', `${(50 + s.x * 42).toFixed(1)}%`);
    st.setProperty('--gy', `${(38 + s.y * 42).toFixed(1)}%`);
    st.setProperty('--ph', (s.x * 30 + s.y * 16).toFixed(2));
    gradARef.current?.setAttribute(
      'gradientTransform',
      `rotate(${(24 + s.x * 46).toFixed(1)} 200 200) translate(${(s.x * 150 + s.y * 90).toFixed(1)} 0)`,
    );
    gradBRef.current?.setAttribute(
      'gradientTransform',
      `rotate(${(-38 + s.y * 46).toFixed(1)} 200 200) translate(${(s.y * 150 - s.x * 110).toFixed(1)} 0)`,
    );
    const spec = specRef.current;
    if (spec) {
      spec.setAttribute('cx', (200 + s.x * 150).toFixed(1));
      spec.setAttribute('cy', (190 + s.y * 150).toFixed(1));
    }
  }, []);

  const tick = useCallback(
    (now: number) => {
      rafRef.current = null;
      const s = sim.current;
      const dt = Math.min(0.034, Math.max(0.001, (now - s.last) / 1000));
      s.last = now;
      const idleOn = idleRef.current && !s.reduced;
      const quiet = now - s.lastInput > 1400 && !s.dragging;
      s.idleW += ((idleOn && quiet ? 1 : 0) - s.idleW) * Math.min(1, dt * 1.5);
      const t = now / 1000;
      const tx = clamp1(s.inX + s.idleW * Math.sin(t * 0.62) * 0.42);
      const ty = clamp1(s.inY + s.idleW * Math.sin(t * 0.41 + 1.3) * 0.24);

      // Critically damped spring towards the target tilt.
      const W = 11;
      s.vx += (W * W * (tx - s.x) - 2 * W * s.vx) * dt;
      s.vy += (W * W * (ty - s.y) - 2 * W * s.vy) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      // The pass hangs from its slot: an underdamped pendulum that lags the tilt.
      let swTarget = 0;
      if (s.reduced) {
        s.sw = 0;
        s.vsw = 0;
      } else {
        swTarget = -s.x * 2.4 - s.vx * 0.35;
        const Ws = 7.5;
        s.vsw += (Ws * Ws * (swTarget - s.sw) - 2 * 0.2 * Ws * s.vsw) * dt;
        s.sw += s.vsw * dt;
      }
      if (!Number.isFinite(s.x + s.y + s.vx + s.vy + s.sw + s.vsw)) {
        s.x = 0; s.y = 0; s.vx = 0; s.vy = 0; s.sw = 0; s.vsw = 0;
      }
      s.sw = Math.max(-14, Math.min(14, s.sw));
      write();

      const moving =
        Math.abs(s.vx) + Math.abs(s.vy) > 0.002 ||
        Math.abs(tx - s.x) + Math.abs(ty - s.y) > 0.002 ||
        Math.abs(s.vsw) > 0.03 ||
        Math.abs(s.sw - swTarget) > 0.03 ||
        s.idleW > 0.002;
      if (s.visible && (moving || idleOn)) rafRef.current = requestAnimationFrame(tick);
    },
    [write],
  );

  const wake = useCallback(() => {
    const s = sim.current;
    if (rafRef.current !== null || !s.visible) return;
    s.last = performance.now();
    rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  const touchInput = useCallback(() => {
    sim.current.lastInput = performance.now();
    wake();
  }, [wake]);

  const onOrientation = useCallback(
    (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      let b = e.beta;
      let g = e.gamma;
      const angle = typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : 0;
      if (angle === 90) [b, g] = [-g, b];
      else if (angle === 270) [b, g] = [g, -b];
      else if (angle === 180) [b, g] = [-b, -g];
      if (!baseRef.current) baseRef.current = { b, g }; // calibrate to how the phone is held right now
      const s = sim.current;
      if (s.dragging) return;
      const nx = clamp1((g - baseRef.current.g) / 22);
      const ny = clamp1((b - baseRef.current.b) / 22);
      const changed = Math.abs(nx - s.inX) + Math.abs(ny - s.inY) > 0.02;
      s.inX = nx;
      s.inY = ny;
      if (changed) touchInput();
    },
    [touchInput],
  );

  const listen = useCallback(() => {
    if (listeningRef.current) return;
    baseRef.current = null;
    window.addEventListener('deviceorientation', onOrientation);
    listeningRef.current = true;
  }, [onOrientation]);

  const unlisten = useCallback(() => {
    if (!listeningRef.current) return;
    window.removeEventListener('deviceorientation', onOrientation);
    listeningRef.current = false;
    baseRef.current = null;
  }, [onOrientation]);

  // Sensor detection: the button only exists where a tap is required (iOS).
  useEffect(() => {
    const DOE = (window as unknown as { DeviceOrientationEvent?: PermissionCapable }).DeviceOrientationEvent;
    if (!DOE) return undefined;
    const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    if (!touch) return undefined; // desktops have no tilt sensor: pointer and keys only
    if (typeof DOE.requestPermission === 'function') {
      setSensor('ask');
    } else {
      listen(); // phones that need no permission just work
    }
    return unlisten;
  }, [listen, unlisten]);

  // Reduced motion, visibility, entrance.
  useEffect(() => {
    const s = sim.current;
    const el = cardRef.current;
    if (!el) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMq = () => {
      s.reduced = mq.matches;
      wake();
    };
    s.reduced = mq.matches;
    mq.addEventListener('change', onMq);

    const enter = () => {
      if (s.started) return;
      s.started = true;
      if (!s.reduced) {
        s.x = -0.85; // the foil sweeps across as the pass settles
        s.y = 0.3;
        s.sw = 6.5; // and it swings in on its lanyard
        s.lastInput = performance.now() + 700;
      }
      write();
      setEntered(true);
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === 'undefined') {
      s.visible = true;
      enter();
      wake();
    } else {
      io = new IntersectionObserver(
        (entries) => {
          const hit = entries[entries.length - 1];
          s.visible = hit.isIntersecting;
          if (s.visible) {
            enter();
            wake();
          } else if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
        },
        { threshold: 0.05 },
      );
      io.observe(el);
    }
    return () => {
      mq.removeEventListener('change', onMq);
      io?.disconnect();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [wake, write]);

  useEffect(() => {
    wake();
  }, [idleMotion, tiltStrength, wake]);

  const pointTo = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    const s = sim.current;
    s.inX = clamp1(((e.clientX - r.left) / r.width) * 2 - 1);
    s.inY = clamp1(((e.clientY - r.top) / r.height) * 2 - 1);
    touchInput();
  };

  const release = () => {
    const s = sim.current;
    s.dragging = false;
    s.inX = s.kx;
    s.inY = s.ky;
    baseRef.current = null;
    touchInput();
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return;
    sim.current.dragging = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety */
    }
    pointTo(e);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' && !sim.current.dragging) return;
    pointTo(e);
  };
  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return;
    release();
  };
  const onPointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    release();
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const s = sim.current;
    const step = 0.34;
    if (e.key === 'ArrowLeft') s.kx = clamp1(s.kx - step);
    else if (e.key === 'ArrowRight') s.kx = clamp1(s.kx + step);
    else if (e.key === 'ArrowUp') s.ky = clamp1(s.ky - step);
    else if (e.key === 'ArrowDown') s.ky = clamp1(s.ky + step);
    else if (e.key === 'Escape' || e.key === 'Home') {
      s.kx = 0;
      s.ky = 0;
    } else return;
    e.preventDefault();
    s.inX = s.kx;
    s.inY = s.ky;
    touchInput();
  };
  const onBlur = () => {
    const s = sim.current;
    s.kx = 0;
    s.ky = 0;
    if (!s.dragging) {
      s.inX = 0;
      s.inY = 0;
    }
    touchInput();
  };

  const onEnableClick = () => {
    if (sensor === 'on') {
      unlisten();
      const s = sim.current;
      s.inX = s.kx;
      s.inY = s.ky;
      touchInput();
      setSensor('ask');
      return;
    }
    const DOE = (window as unknown as { DeviceOrientationEvent?: PermissionCapable }).DeviceOrientationEvent;
    if (!DOE || typeof DOE.requestPermission !== 'function') {
      setSensor('denied');
      return;
    }
    // Must be called straight from the tap.
    DOE.requestPermission()
      .then((result) => {
        if (result === 'granted') {
          listen();
          setSensor('on');
          touchInput();
        } else {
          setSensor('denied');
        }
      })
      .catch(() => setSensor('denied'));
  };

  const digits = Math.max(4, passNumber.length);
  const numberStyle = { '--digits': digits } as CSSProperties;
  const metaLine = [date, venue].filter(Boolean).join(' · ');
  const eventClass = [styles.event, eventName.length > 44 ? styles.eventLong : ''].filter(Boolean).join(' ');
  const holderClass = [styles.holder, holderName.length > 26 ? styles.holderLong : ''].filter(Boolean).join(' ');
  const label = [eventName, holderName, passNumber].filter(Boolean).join(', ');

  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')}>
      <div className={styles.frame}>
      <div className={styles.scene}>
        <span className={styles.strapLeft} aria-hidden="true" />
        <span className={styles.strapRight} aria-hidden="true" />

        <div
          ref={cardRef}
          className={[styles.card, entered ? styles.entered : ''].filter(Boolean).join(' ')}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onPointerLeave={onPointerLeave}
        >
          <span className={styles.shadow} aria-hidden="true" />
          <div className={styles.swing}>
            <span className={styles.clasp} aria-hidden="true" />
            <div
              className={styles.body}
              role="group"
              tabIndex={0}
              aria-label={label}
              aria-description={CARD_HELP}
              onKeyDown={onKeyDown}
              onBlur={onBlur}
            >
              <span className={styles.edge} aria-hidden="true" />
              <span className={styles.plate} aria-hidden="true" />
              <span className={styles.slot} aria-hidden="true" />
              <span className={styles.ring} aria-hidden="true" />

              <span className={styles.sealClip} aria-hidden="true">
                <svg className={styles.seal} viewBox="0 0 400 400" focusable="false">
                  <defs>
                    <linearGradient
                      id={idA}
                      ref={gradARef}
                      gradientUnits="userSpaceOnUse"
                      x1="0"
                      y1="0"
                      x2="190"
                      y2="0"
                      spreadMethod="repeat"
                      gradientTransform="rotate(24 200 200)"
                    >
                      {SPECTRUM.map((c, i) => (
                        <stop key={i} offset={i / (SPECTRUM.length - 1)} stopColor={c} />
                      ))}
                    </linearGradient>
                    <linearGradient
                      id={idB}
                      ref={gradBRef}
                      gradientUnits="userSpaceOnUse"
                      x1="0"
                      y1="0"
                      x2="130"
                      y2="0"
                      spreadMethod="repeat"
                      gradientTransform="rotate(-38 200 200)"
                    >
                      {SPECTRUM.map((c, i) => (
                        <stop key={i} offset={i / (SPECTRUM.length - 1)} stopColor={c} />
                      ))}
                    </linearGradient>
                    <radialGradient id={idGlow}>
                      <stop offset="0" stopColor="#fff" stopOpacity="1" />
                      <stop offset="0.55" stopColor="#fff" stopOpacity="0.35" />
                      <stop offset="1" stopColor="#fff" stopOpacity="0" />
                    </radialGradient>
                    <mask id={idMask} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="400">
                      <rect width="400" height="400" fill="#fff" fillOpacity="0.5" />
                      <circle ref={specRef} cx="200" cy="190" r="190" fill={`url(#${idGlow})`} />
                    </mask>
                    <path id={idRing} d="M200 37.5a162.500 162.500 0 1 1 -0.01 0" />
                  </defs>
                  <g mask={`url(#${idMask})`} fill="none" strokeWidth="0.62">
                    <g stroke={`url(#${idA})`}>
                      <circle cx="200" cy="200" r="191.500" />
                      {seal.outer.map((d, i) => (
                        <path key={i} className={styles.ringA} d={d} pathLength={1} />
                      ))}
                      <circle cx="200" cy="200" r="168.500" />
                    </g>
                    <g stroke={`url(#${idB})`}>
                      <circle cx="200" cy="200" r="158" />
                      {seal.mid.map((d, i) => (
                        <path key={i} className={styles.ringB} d={d} pathLength={1} />
                      ))}
                    </g>
                    <g stroke={`url(#${idA})`}>
                      {seal.inner.map((d, i) => (
                        <path key={i} className={styles.ringC} d={d} pathLength={1} />
                      ))}
                    </g>
                    <g stroke={`url(#${idB})`}>
                      {seal.core.map((d, i) => (
                        <path key={i} className={styles.ringD} d={d} pathLength={1} />
                      ))}
                    </g>
                    <text className={styles.microRing} fill={`url(#${idB})`} stroke="none">
                      <textPath href={`#${idRing}`} textLength="1016" lengthAdjust="spacing">
                        {microRing}
                      </textPath>
                    </text>
                  </g>
                </svg>
              </span>

              <div className={styles.head}>
                <h3 className={eventClass}>{eventName}</h3>
                {metaLine ? <p className={styles.meta}>{metaLine}</p> : null}
              </div>

              <div className={styles.gap} aria-hidden="true" />

              <div className={styles.numberLayer}>
                <p className={styles.number} style={numberStyle}>
                  {passNumber}
                </p>
              </div>

              <div className={styles.stripLayer} aria-hidden="true">
                <div className={styles.strip}>
                  <span className={styles.stripTiles} />
                  <svg className={styles.stripArt} viewBox="0 0 400 36" preserveAspectRatio="none" focusable="false">
                    {ribbons.map((d, i) => (
                      <path key={i} d={d} fill="none" stroke="#0b0b0f" strokeOpacity="0.5" strokeWidth="0.7" />
                    ))}
                    <text className={styles.microStrip} x="4" y="34.300" textLength="290" lengthAdjust="spacing">
                      {microStrip}
                    </text>
                  </svg>
                </div>
              </div>

              <div className={styles.foot}>
                <p className={holderClass}>{holderName}</p>
                {role ? <p className={styles.role}>{role}</p> : null}
              </div>
            </div>
          </div>
        </div>
      </div>

      {sensor === 'ask' || sensor === 'on' ? (
        <button
          type="button"
          className={[styles.enable, sensor === 'on' ? styles.enableOn : ''].filter(Boolean).join(' ')}
          aria-pressed={sensor === 'on'}
          onClick={onEnableClick}
        >
          <svg className={styles.enableIcon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <rect x="6.500" y="2.500" width="7" height="12" rx="1.600" transform="rotate(-18 10 8.500)" />
            <path d="M3 15.500c2.200 1.700 4.500 2.500 7 2.500s4.800-.8 7-2.500" />
            <path d="M15.200 14.300l1.900 1.100-.6 2.100" />
          </svg>
          {sensor === 'on' ? tiltOnLabel : enableTiltLabel}
        </button>
      ) : null}
      <p className={styles.denied} role="status">
        {sensor === 'denied' ? (
          <>
            <svg className={styles.deniedIcon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
              <rect x="6.500" y="3" width="7" height="12" rx="1.600" />
              <path d="M3.500 3.500l13 13" />
            </svg>
            <span>{tiltDeniedLabel}</span>
          </>
        ) : null}
      </p>
      </div>
    </div>
  );
}
