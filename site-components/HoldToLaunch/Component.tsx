import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export interface HoldToLaunchProps {
  /** The very large line beside and behind the button. */
  headline?: string;
  /** What the visitor is asked to do. Also the button's spoken name. */
  label?: string;
  /** The short word or two on the button itself, gone once charging starts. */
  buttonText?: string;
  /** Shown while the button is charging. */
  chargingLabel?: string;
  /** Shown at full charge, before release. */
  readyLabel?: string;
  /** Shown once it has launched. */
  launchedLabel?: string;
  /** The quiet text button that resets it. */
  againLabel?: string;
  /** Shown instead of the label when the button is switched off. */
  disabledLabel?: string;
  /** The unit after the charge number. */
  unit?: string;
  /** Seconds of holding needed for a full charge. */
  holdSeconds?: number;
  /** Pulse the device while charging, where the device supports it. */
  vibrate?: boolean;
  /** Where to go after the launch. Leave empty to stay on the page. */
  linkUrl?: string;
  /** Switch the button off. */
  disabled?: boolean;
  /** Called at the moment of launch. */
  onLaunch?: () => void;
  className?: string;
}

type Phase = 'idle' | 'charging' | 'ready' | 'launching' | 'launched';
type Mode = 'rest' | 'launch' | 'gone' | 'drop';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
}

interface Sim {
  holding: boolean;
  hold: number;
  c: number;
  level: number;
  levelV: number;
  tilt: number;
  tiltV: number;
  agit: number;
  scale: number;
  scaleV: number;
  tx: number;
  ty: number;
  rot: number;
  y: number;
  yV: number;
  t: number;
  mode: Mode;
  lt: number;
  burst: boolean;
  landed: boolean;
  ready: boolean;
  lastVib: number;
  lastPct: number;
  last: number;
  raf: number;
  size: number;
  exit: number;
  particles: Particle[];
}

const HELP = 'Press and hold, or hold Space or Enter, until it is fully charged, then release.';
const REST = 0.09;
const POINTS = 32;
const TICKS = 96;

function newSim(): Sim {
  return {
    holding: false,
    hold: 0,
    c: 0,
    level: 0,
    levelV: 0,
    tilt: 0,
    tiltV: 0,
    agit: 0,
    scale: 1,
    scaleV: 0,
    tx: 0,
    ty: 0,
    rot: 0,
    y: 0,
    yV: 0,
    t: 0,
    mode: 'rest',
    lt: 0,
    burst: false,
    landed: true,
    ready: false,
    lastVib: 0,
    lastPct: -1,
    last: 0,
    raf: 0,
    size: 400,
    exit: 900,
    particles: [],
  };
}

function f(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

/** Builds the liquid outlines in a 0..100 box (y grows downward). */
function buildWave(level: number, c: number, agit: number, tilt: number, t: number, off: boolean) {
  const y0 = off ? 104 : 100 - (REST + 0.8 * level) * 100;
  const amp = (0.5 + 4.4 * c) * agit;
  let front = '';
  let back = '';
  let line = '';
  let clip = '';
  for (let i = 0; i <= POINTS; i++) {
    const x = i / POINTS;
    const slope = tilt * 22 * (x - 0.5) * 2;
    const yf = y0 + slope + amp * (0.6 * Math.sin(x * 9.4 + t * 5.2) + 0.4 * Math.sin(x * 17.3 - t * 7.7));
    const yb =
      y0 - 1.7 - amp * 0.55 - slope * 0.6 + amp * (0.7 * Math.sin(x * 7.1 - t * 4.1 + 1.3) + 0.3 * Math.sin(x * 14 + t * 6.3));
    const px = f(x * 100);
    front += `${i === 0 ? 'M' : 'L'}${px} ${f(yf)}`;
    back += `${i === 0 ? 'M' : 'L'}${px} ${f(yb)}`;
    line += `${px},${f(yf)} `;
    clip += `${px}% ${f(yf)}%,`;
  }
  return {
    front: `${front}L100 110L0 110Z`,
    back: `${back}L100 110L0 110Z`,
    line: line.trim(),
    clip: `polygon(${clip}100% 110%,0% 110%)`,
  };
}

const INITIAL = buildWave(0, 0, 0, 0, 0, false);
const INITIAL_OFF = buildWave(0, 0, 0, 0, 0, true);

const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const a = (i / TICKS) * Math.PI * 2 - Math.PI / 2;
  const r1 = 108;
  const r2 = i % 8 === 0 ? 118 : 113;
  return {
    x1: f(Math.cos(a) * r1),
    y1: f(Math.sin(a) * r1),
    x2: f(Math.cos(a) * r2),
    y2: f(Math.sin(a) * r2),
  };
});

export default function HoldToLaunch({
  headline = 'Be first through the door.',
  label = 'Press and hold to join the waitlist.',
  buttonText = 'Hold to join',
  chargingLabel = 'Charging',
  readyLabel = 'Ready. Release to launch.',
  launchedLabel = 'You are on the list. We will write the moment doors open.',
  againLabel = 'Again',
  disabledLabel = 'The waitlist is closed for now.',
  unit = '%',
  holdSeconds = 1.8,
  vibrate = true,
  linkUrl = '',
  disabled = false,
  onLaunch,
  className,
}: HoldToLaunchProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `htl-grad-${uid}`;

  const [phase, setPhase] = useState<Phase>('idle');
  const [announce, setAnnounce] = useState('');

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const headlineRef = useRef<HTMLHeadingElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLSpanElement>(null);
  const frontRef = useRef<SVGPathElement>(null);
  const backRef = useRef<SVGPathElement>(null);
  const lineRef = useRef<SVGPolylineElement>(null);
  const inkRef = useRef<HTMLSpanElement>(null);
  const inkHeadRef = useRef<HTMLSpanElement>(null);
  const litRef = useRef<SVGSVGElement>(null);
  const digitsRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const sim = useRef<Sim>(newSim());
  const reduced = useRef(false);
  const inView = useRef(true);
  const accent = useRef('#c8ff2e');
  const navTimer = useRef(0);
  const refocus = useRef<'none' | 'again' | 'main'>('none');
  const live = useRef({ holdSeconds, vibrate, linkUrl, onLaunch, disabled, chargingLabel, readyLabel, launchedLabel });
  live.current = { holdSeconds, vibrate, linkUrl, onLaunch, disabled, chargingLabel, readyLabel, launchedLabel };

  const buzz = useCallback((pattern: number | number[]) => {
    if (!live.current.vibrate) return;
    try {
      if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
      // browsers refuse vibration until the visitor has really touched the page
      const act = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
      if (act && !act.hasBeenActive) return;
      navigator.vibrate(pattern);
    } catch {
      /* not supported */
    }
  }, []);

  const paint = useCallback(() => {
    const s = sim.current;
    const off = live.current.disabled;
    const w = buildWave(Math.max(-0.06, s.level), s.c, s.agit, s.tilt, s.t, off);
    frontRef.current?.setAttribute('d', w.front);
    backRef.current?.setAttribute('d', w.back);
    lineRef.current?.setAttribute('points', w.line);
    if (inkRef.current) inkRef.current.style.clipPath = w.clip;

    const body = bodyRef.current;
    if (body) {
      let sx = s.scale;
      let sy = s.scale;
      let y = s.ty + s.y;
      if (s.mode === 'launch' && !reduced.current) {
        if (s.lt < 0.14) {
          const k = s.lt / 0.14;
          const e = k * k * (3 - 2 * k);
          sx = s.scale * (1 + 0.07 * e);
          sy = s.scale * (1 - 0.13 * e);
          y += (s.size * 0.13 * e) / 2;
        } else {
          const st = Math.min(1, (s.lt - 0.14) / 0.08);
          sx = s.scale * (1.07 - 0.14 * st);
          sy = s.scale * (0.87 + 0.3 * st);
        }
      } else if (s.mode === 'drop' && s.y > 0) {
        const q = Math.min(0.12, (s.y / s.size) * 2);
        sy = 1 - q;
        sx = 1 + q * 0.5;
      }
      body.style.transform = `translate3d(${f(s.tx)}px, ${f(y)}px, 0) rotate(${f(s.rot)}deg) scale(${sx}, ${sy})`;
      // the dark twin of the headline undoes the button's own movement, so it stays in register
      // with the headline behind while the liquid edge moves across it
      if (inkHeadRef.current) {
        inkHeadRef.current.style.transform = `scale(${1 / sx}, ${1 / sy}) rotate(${f(-s.rot)}deg) translate3d(${f(-s.tx)}px, ${f(-y)}px, 0)`;
      }
      body.style.visibility = s.mode === 'gone' ? 'hidden' : 'visible';
    }

    const pct = s.c >= 1 ? 100 : Math.min(99, Math.round(s.c * 100));
    if (pct !== s.lastPct) {
      s.lastPct = pct;
      if (digitsRef.current) digitsRef.current.textContent = pct < 10 ? `0${pct}` : `${pct}`;
      litRef.current?.style.setProperty('--sweep', `${f(pct * 3.6)}deg`);
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      const dpr = canvas.width / Math.max(1, canvas.clientWidth);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      if (s.particles.length) {
        ctx.strokeStyle = accent.current;
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.5;
        for (const p of s.particles) {
          const a = Math.max(0, p.life / p.max);
          ctx.globalAlpha = a * a;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }
  }, []);

  const spawn = useCallback(() => {
    const s = sim.current;
    const root = rootRef.current;
    const dock = dockRef.current;
    if (!root || !dock) return;
    const r = root.getBoundingClientRect();
    const d = dock.getBoundingClientRect();
    const cx = d.left - r.left + d.width / 2;
    const cy = d.top - r.top + d.height / 2;
    const rad = d.width / 2;
    const k = d.width / 500;
    for (let i = 0; i < 46; i++) {
      // biased toward the lower half: the exhaust side of an upward launch
      const a = Math.PI / 2 + (Math.random() - 0.5) * Math.PI * (i % 4 === 0 ? 2 : 1.25);
      const sp = (260 + Math.random() * 760) * k;
      const max = 0.45 + Math.random() * 0.55;
      s.particles.push({
        x: cx + Math.cos(a) * rad * 0.96,
        y: cy + Math.sin(a) * rad * 0.96,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: max,
        max,
      });
    }
  }, []);

  const step = useCallback(
    (now: number) => {
      const s = sim.current;
      s.raf = 0;
      const dt = Math.min(0.05, Math.max(0.001, (now - (s.last || now)) / 1000));
      s.last = now;
      const calm = reduced.current;
      const cfg = live.current;
      let keep = true;

      if (s.mode === 'rest' || s.mode === 'drop') {
        if (s.holding) {
          s.hold += dt;
          const x = Math.min(1, s.hold / Math.max(0.2, cfg.holdSeconds));
          s.c = Math.min(1, x * (1.7 - 0.7 * x));
          if (x >= 1 && !s.ready) {
            s.ready = true;
            s.c = 1;
            setPhase('ready');
            setAnnounce(cfg.readyLabel);
            buzz([30, 40, 30]);
            s.lastVib = now + 100;
          }
          if (now - s.lastVib > (s.ready ? 90 : 260 - 200 * s.c)) {
            s.lastVib = now;
            buzz(Math.round(8 + 10 * s.c));
          }
        } else if (s.c > 0) {
          s.c = Math.max(0, s.c - (0.35 + 3.2 * s.c) * dt);
        }

        if (calm) {
          s.level = s.c;
          s.levelV = s.tilt = s.tiltV = s.agit = s.tx = s.ty = s.rot = 0;
          s.scale = 1;
          s.scaleV = 0;
        } else {
          s.levelV += ((s.c - s.level) * 90 - s.levelV * 9) * dt;
          s.level += s.levelV * dt;
          if (s.holding) s.tiltV += (Math.random() - 0.5) * s.c * 26 * dt;
          s.tiltV += (-s.tilt * 38 - s.tiltV * 3.2) * dt;
          s.tilt = Math.max(-0.5, Math.min(0.5, s.tilt + s.tiltV * dt));
          const target = s.holding ? 0.25 + 0.75 * s.c : 0;
          s.agit += (target - s.agit) * Math.min(1, dt * (s.holding ? 8 : 1.5));
          const st = s.holding ? 0.955 - 0.02 * s.c : 1;
          s.scaleV += ((st - s.scale) * 320 - s.scaleV * 20) * dt;
          s.scale += s.scaleV * dt;
          const amp = s.holding ? (s.c * s.c * 4.2 + (s.ready ? 1.6 : 0)) * (s.size / 500 + 0.4) : 0;
          s.tx += ((Math.random() * 2 - 1) * amp - s.tx) * 0.6;
          s.ty += ((Math.random() * 2 - 1) * amp - s.ty) * 0.6;
          s.rot += ((Math.random() * 2 - 1) * amp * 0.16 - s.rot) * 0.6;
        }
        s.t += dt * (1 + s.c * 1.6);

        if (s.mode === 'drop') {
          if (calm) {
            s.y = 0;
            s.yV = 0;
            s.mode = 'rest';
          } else {
            s.yV += (-s.y * 120 - s.yV * 11) * dt;
            s.y += s.yV * dt;
            if (!s.landed && s.y >= 0) {
              s.landed = true;
              s.tiltV += 2.4;
              s.agit = 0.9;
              s.levelV += 0.5;
            }
            if (s.landed && Math.abs(s.y) < 0.3 && Math.abs(s.yV) < 3) {
              s.y = 0;
              s.yV = 0;
              s.mode = 'rest';
            }
          }
        }

        const still =
          s.mode === 'rest' &&
          !s.holding &&
          s.c === 0 &&
          Math.abs(s.level) < 0.002 &&
          Math.abs(s.levelV) < 0.01 &&
          Math.abs(s.tilt) < 0.003 &&
          Math.abs(s.tiltV) < 0.02 &&
          s.agit < 0.02 &&
          Math.abs(s.scale - 1) < 0.001 &&
          Math.abs(s.tx) + Math.abs(s.ty) < 0.05;
        if (still) {
          s.level = s.levelV = s.tilt = s.tiltV = s.agit = s.tx = s.ty = s.rot = 0;
          s.scale = 1;
          keep = s.particles.length > 0;
        }
      } else if (s.mode === 'launch') {
        s.lt += dt;
        s.t += dt * 2.6;
        if (calm) {
          if (s.lt > 0.35) {
            s.mode = 'gone';
            setPhase('launched');
            setAnnounce(cfg.launchedLabel);
          }
        } else {
          if (s.lt < 0.14) {
            const amp = 5 * (s.size / 500 + 0.4);
            s.tx = (Math.random() * 2 - 1) * amp;
            s.ty = (Math.random() * 2 - 1) * amp * 0.4;
          } else {
            const tt = s.lt - 0.14;
            s.tx *= 0.5;
            s.ty = 0;
            s.rot *= 0.5;
            s.y = -(700 * tt + 5600 * tt * tt) * (s.size / 500);
            if (!s.burst) {
              s.burst = true;
              spawn();
            }
          }
          if (s.lt > 0.85) {
            s.mode = 'gone';
            setPhase('launched');
            setAnnounce(cfg.launchedLabel);
          }
        }
      } else {
        keep = s.particles.length > 0;
      }

      if (s.particles.length) {
        for (const p of s.particles) {
          p.life -= dt;
          const drag = Math.exp(-2.8 * dt);
          p.vx *= drag;
          p.vy = p.vy * drag + 520 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
        s.particles = s.particles.filter((p) => p.life > 0);
      }

      paint();
      if (keep && inView.current) s.raf = requestAnimationFrame(step);
      else s.last = 0;
    },
    [buzz, paint, spawn],
  );

  const run = useCallback(() => {
    const s = sim.current;
    if (!s.raf && inView.current) {
      s.last = 0;
      s.raf = requestAnimationFrame(step);
    }
  }, [step]);

  const begin = useCallback(() => {
    const s = sim.current;
    if (live.current.disabled || s.holding || s.mode === 'launch' || s.mode === 'gone') return;
    s.holding = true;
    s.ready = false;
    // re-enter the ramp at the charge that is still in the button
    s.hold = ((1.7 - Math.sqrt(Math.max(0, 2.89 - 2.8 * s.c))) / 1.4) * Math.max(0.2, live.current.holdSeconds);
    s.lastVib = 0;
    setPhase('charging');
    setAnnounce(live.current.chargingLabel);
    buzz(10);
    run();
  }, [buzz, run]);

  const end = useCallback(
    (commit: boolean) => {
      const s = sim.current;
      if (!s.holding) return;
      s.holding = false;
      if (commit && s.ready && s.c >= 1) {
        const root = rootRef.current;
        const dock = dockRef.current;
        if (root && dock) {
          const r = root.getBoundingClientRect();
          const d = dock.getBoundingClientRect();
          s.exit = d.bottom - r.top + d.height * 0.3;
          s.size = d.width;
          accent.current = getComputedStyle(root).getPropertyValue('--accent').trim() || '#c8ff2e';
        }
        s.mode = 'launch';
        s.lt = 0;
        s.burst = false;
        refocus.current =
          typeof document !== 'undefined' && document.activeElement === buttonRef.current ? 'again' : 'none';
        setPhase('launching');
        buzz([20, 50, 110]);
        live.current.onLaunch?.();
        const url = live.current.linkUrl;
        if (url) {
          window.clearTimeout(navTimer.current);
          navTimer.current = window.setTimeout(() => window.location.assign(url), 1500);
        }
      } else {
        s.ready = false;
        s.tiltV += (1.2 + 2.2 * s.c) * (Math.random() < 0.5 ? -1 : 1);
        s.agit = Math.max(s.agit, 0.5 + 0.5 * s.c);
        setPhase('idle');
        setAnnounce('');
        buzz(0);
      }
      run();
    },
    [buzz, run],
  );

  const reset = useCallback(() => {
    const s = sim.current;
    window.clearTimeout(navTimer.current);
    const size = s.size;
    const exit = s.exit;
    const particles = s.particles;
    Object.assign(s, newSim(), { size, exit, particles, raf: s.raf, mode: 'drop', y: -exit, landed: false });
    refocus.current = 'main';
    setPhase('idle');
    setAnnounce('');
    run();
  }, [run]);

  // sizing, reduced motion, off-screen pause
  useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    const dock = dockRef.current;
    const head = headlineRef.current;
    const canvas = canvasRef.current;
    if (!root || !stage || !dock || !head || !canvas) return;
    const s = sim.current;

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMq = () => {
      reduced.current = mq.matches;
    };
    onMq();
    mq.addEventListener('change', onMq);

    /* The headline steps down in size until its longest unbreakable piece
       (a word, or a part between hyphens) fits its column, so no word is
       ever split in the middle. The dark twin inside the liquid follows. */
    const fitCanvas = document.createElement('canvas').getContext('2d');
    const fitHeadline = () => {
      const ink = inkHeadRef.current;
      head.style.fontSize = '';
      if (ink) ink.style.fontSize = '';
      const cs = getComputedStyle(head);
      const size = parseFloat(cs.fontSize) || 0;
      const room = head.clientWidth;
      if (!fitCanvas || !size || !room) return;
      fitCanvas.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
      const track = (parseFloat(cs.letterSpacing) || 0);
      const pieces = (head.textContent || '').split(/\s+|(?<=-)/).filter(Boolean);
      const widest = Math.max(0, ...pieces.map((p) => fitCanvas.measureText(p).width + track * p.length));
      if (widest <= room) return;
      const next = `${Math.floor(size * (room / widest) * 0.97 * 10) / 10}px`;
      head.style.fontSize = next;
      if (ink) ink.style.fontSize = next;
    };

    const measure = () => {
      fitHeadline();
      const r = root.getBoundingClientRect();
      const d = dock.getBoundingClientRect();
      const h = head.getBoundingClientRect();
      s.size = d.width || 400;
      const ink = inkHeadRef.current;
      if (ink) {
        ink.style.left = `${f(h.left - d.left)}px`;
        ink.style.top = `${f(h.top - d.top)}px`;
        ink.style.width = `${f(h.width)}px`;
        ink.style.transformOrigin = `${f(d.width / 2 - (h.left - d.left))}px ${f(d.height / 2 - (h.top - d.top))}px`;
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.max(1, Math.round(r.width * dpr));
      const ch = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      paint();
    };
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    ro.observe(stage);
    ro.observe(head);
    ro.observe(dock);
    measure();
    document.fonts?.ready.then(measure).catch(() => undefined);

    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries[entries.length - 1]?.isIntersecting ?? true;
        inView.current = vis;
        if (vis) run();
        else {
          end(false);
          if (s.raf) cancelAnimationFrame(s.raf);
          s.raf = 0;
          s.last = 0;
        }
      },
      { threshold: 0 },
    );
    io.observe(root);

    return () => {
      mq.removeEventListener('change', onMq);
      ro.disconnect();
      io.disconnect();
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
      window.clearTimeout(navTimer.current);
    };
  }, [end, paint, run]);

  // a button switched off mid-hold lets go, and the liquid is repainted for the new state
  useEffect(() => {
    if (disabled) {
      const s = sim.current;
      s.holding = false;
      s.ready = false;
      s.c = 0;
      s.level = 0;
      if (s.mode !== 'gone') setPhase('idle');
    }
    sim.current.lastPct = -1;
    paint();
  }, [disabled, paint]);

  // keep the keyboard visitor's place when the main button leaves and returns
  useEffect(() => {
    if (phase === 'launched' && refocus.current === 'again') {
      refocus.current = 'none';
      againRef.current?.focus();
    } else if (phase === 'idle' && refocus.current === 'main') {
      refocus.current = 'none';
      buttonRef.current?.focus();
    }
  }, [phase]);

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety */
    }
    begin();
  };
  const onPointerEnter = () => {
    const s = sim.current;
    if (live.current.disabled || s.holding || s.mode !== 'rest' || reduced.current) return;
    s.agit = Math.max(s.agit, 0.9);
    s.tiltV += 0.5;
    run();
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (!e.repeat) begin();
  };
  const onKeyUp = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    end(true);
  };

  const launched = phase === 'launched';
  const away = phase === 'launching' || launched;
  const status = phase === 'charging' ? chargingLabel : phase === 'ready' ? readyLabel : '';
  const message = disabled ? disabledLabel : launched ? launchedLabel : label;
  const wave = disabled ? INITIAL_OFF : INITIAL;

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')}>
      <div ref={stageRef} className={styles.stage}>
        <h2 ref={headlineRef} className={`${styles.type} ${styles.headline}`}>
          {headline}
        </h2>

        <div ref={dockRef} className={styles.dock}>
          <svg className={disabled ? styles.ticksOff : styles.ticks} viewBox="-120 -120 240 240" aria-hidden="true">
            {TICK_LINES.map((t, i) => (
              <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <svg ref={litRef} className={styles.ticksLit} viewBox="-120 -120 240 240" aria-hidden="true">
            {TICK_LINES.map((t, i) => (
              <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>

          {away && <span className={styles.socket} aria-hidden="true" />}
          {phase === 'launching' && <span className={styles.flash} aria-hidden="true" />}
          {phase === 'launching' && <span className={styles.shock} aria-hidden="true" />}
          {phase === 'launching' && <span className={styles.shockLate} aria-hidden="true" />}
          {launched && (
            <svg className={styles.check} viewBox="0 0 100 100" aria-hidden="true">
              <path d="M22 53 L42 73 L80 29" pathLength={100} />
            </svg>
          )}

          <button
            ref={buttonRef}
            type="button"
            className={disabled ? styles.buttonOff : styles.button}
            disabled={disabled || away}
            aria-label={label}
            aria-description={HELP}
            onPointerDown={onPointerDown}
            onPointerUp={() => end(true)}
            onPointerCancel={() => end(false)}
            onLostPointerCapture={() => end(false)}
            onPointerEnter={onPointerEnter}
            onKeyDown={onKeyDown}
            onKeyUp={onKeyUp}
            onBlur={() => end(false)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <span ref={bodyRef} className={phase === 'launching' ? styles.bodyAway : styles.body}>
              <svg className={styles.liquid} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop className={styles.stopTop} offset="0" />
                    <stop className={styles.stopBottom} offset="1" />
                  </linearGradient>
                </defs>
                <path ref={backRef} className={styles.liquidBack} d={wave.back} />
                <path ref={frontRef} d={wave.front} fill={`url(#${gradId})`} />
                <polyline
                  ref={lineRef}
                  className={styles.meniscus}
                  points={wave.line}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <span ref={inkRef} className={styles.ink} style={{ clipPath: wave.clip }} aria-hidden="true">
                <span ref={inkHeadRef} className={`${styles.type} ${styles.inkHeadline}`}>
                  {headline}
                </span>
              </span>
              {buttonText && !disabled ? (
                <span className={phase === 'idle' ? styles.buttonText : styles.buttonTextGone} aria-hidden="true">
                  {buttonText}
                </span>
              ) : null}
              <span className={disabled ? styles.rimOff : styles.rim} aria-hidden="true" />
              {disabled && <span className={styles.slash} aria-hidden="true" />}
            </span>
          </button>
        </div>

        <div className={styles.panel}>
          <p className={phase === 'ready' ? styles.statusReady : styles.status} aria-hidden="true">
            {status}
          </p>
          <p className={disabled ? styles.readoutOff : styles.readout} aria-hidden="true">
            <span ref={digitsRef} className={styles.digits}>
              00
            </span>
            <span className={styles.unit}>{unit}</span>
          </p>
          <p key={launched ? 'done' : 'ask'} className={launched ? styles.messageDone : styles.message}>
            {message}
          </p>
          {launched && (
            <button ref={againRef} type="button" className={styles.again} onClick={reset}>
              {againLabel}
            </button>
          )}
        </div>
      </div>

      <canvas ref={canvasRef} className={styles.sparks} aria-hidden="true" />
      <div className={styles.live} role="status" aria-live="polite">
        {announce}
      </div>
    </div>
  );
}
