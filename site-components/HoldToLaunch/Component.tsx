import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export interface HoldToLaunchProps {
  /** The big poster line, top left. */
  headline?: string;
  /** What the visitor is asked to do. Also the button's spoken name. */
  label?: string;
  /** The short words on the button itself, gone once charging starts. */
  buttonText?: string;
  /** Shown on the button while it is charging. */
  chargingLabel?: string;
  /** Shown on the button at full charge, before release. */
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
type Mode = 'idle' | 'hold' | 'drain' | 'launch' | 'done' | 'reset';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
}

interface Sim {
  mode: Mode;
  c: number;
  hold: number;
  lv: number;
  lvV: number;
  sl: number;
  slV: number;
  agit: number;
  scale: number;
  scaleV: number;
  rot: number;
  t: number;
  lt: number;
  rx: number;
  rv: number;
  ox: number;
  oy: number;
  sx: number;
  sy: number;
  shx: number;
  shy: number;
  parts: Particle[];
  W: number;
  H: number;
  cx: number;
  cy: number;
  r: number;
  dpr: number;
  rm: boolean;
  ready: boolean;
  burst: boolean;
  visible: boolean;
  awake: boolean;
  landed: boolean;
  lastVib: number;
  raf: number;
  last: number;
  shown: number;
  bg: string;
  accent: string;
  ink: string;
  glow: string;
}

const HELP = 'Press and hold, or hold Space or Enter, until it is fully charged, then release.';
const TAU = Math.PI * 2;
const RAYS = 48;

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ss = (x: number) => {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
};
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

function newSim(): Sim {
  return {
    mode: 'idle',
    c: 0,
    hold: 0,
    lv: 0,
    lvV: 0,
    sl: 0,
    slV: 0,
    agit: 0,
    scale: 1,
    scaleV: 0,
    rot: 0,
    t: 0,
    lt: 0,
    rx: 0,
    rv: 0,
    ox: 0,
    oy: 0,
    sx: 1,
    sy: 1,
    shx: 0,
    shy: 0,
    parts: [],
    W: 0,
    H: 0,
    cx: 0,
    cy: 0,
    r: 40,
    dpr: 1,
    rm: false,
    ready: false,
    burst: false,
    visible: false,
    awake: true,
    landed: true,
    lastVib: 0,
    raf: 0,
    last: 0,
    shown: -1,
    bg: '#2b1d14',
    accent: '#d0489a',
    ink: '#f2e7d3',
    glow: '208,72,154',
  };
}

/** "r,g,b" out of a computed colour, for the glow gradient. */
function triple(color: string): string {
  const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(color);
  if (m) return `${Math.round(+m[1])},${Math.round(+m[2])},${Math.round(+m[3])}`;
  const h = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (h) {
    const n = parseInt(h[1], 16);
    return `${n >> 16},${(n >> 8) & 255},${n & 255}`;
  }
  return '208,72,154';
}

function bar(g: CanvasRenderingContext2D, cx: number, cy: number, a: number, r0: number, r1: number, w: number) {
  if (r1 - r0 < 0.5) return;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const hx = (-s * w) / 2;
  const hy = (c * w) / 2;
  g.beginPath();
  g.moveTo(cx + c * r0 + hx, cy + s * r0 + hy);
  g.lineTo(cx + c * r1 + hx, cy + s * r1 + hy);
  g.lineTo(cx + c * r1 - hx, cy + s * r1 - hy);
  g.lineTo(cx + c * r0 - hx, cy + s * r0 - hy);
  g.fill();
}

const farOf = (s: Sim) => Math.hypot(Math.max(s.cx, s.W - s.cx), Math.max(s.cy, s.H - s.cy)) + 6;
const launching = (s: Sim) => s.mode === 'launch' || s.mode === 'done';

/* socket, shockwave rings, streak burst, glow and the tick that draws itself in the empty socket */
function drawLaunch(s: Sim, f: CanvasRenderingContext2D) {
  if (!launching(s)) return;
  const { lt, r, cx, cy } = s;
  if (!s.rm) {
    const q = (lt - 0.13) / 0.62;
    if (q > 0 && q < 1) {
      const gr = f.createRadialGradient(cx, cy, 0, cx, cy, r * 2.4);
      gr.addColorStop(0, `rgba(${s.glow},.6)`);
      gr.addColorStop(1, `rgba(${s.glow},0)`);
      f.globalAlpha = q < 0.18 ? (q / 0.18) * 0.5 : 0.5 * (1 - (q - 0.18) / 0.82);
      f.fillStyle = gr;
      f.beginPath();
      f.arc(cx, cy, r * 2.4, 0, TAU);
      f.fill();
      f.globalAlpha = 1;
    }
  }
  const sa = s.rm ? 1 : clamp((lt - 0.14) / 0.2);
  if (sa > 0) {
    f.globalAlpha = sa;
    f.beginPath();
    f.arc(cx, cy, r * 0.97, 0, TAU);
    f.lineWidth = Math.max(1.5, r * 0.022);
    f.strokeStyle = s.ink;
    f.stroke();
    f.globalAlpha = 1;
  }
  let tk = s.mode !== 'done' ? 0 : s.rm ? 1 : clamp((lt - 0.9) / 0.55);
  tk = 1 - Math.pow(1 - tk, 2);
  if (tk > 0) {
    const k = r;
    const P = [
      [-0.3, 0.02],
      [-0.08, 0.24],
      [0.34, -0.22],
    ];
    const l1 = Math.hypot(0.22, 0.22);
    const l2 = Math.hypot(0.42, 0.46);
    const d = tk * (l1 + l2);
    f.beginPath();
    f.moveTo(cx + P[0][0] * k, cy + P[0][1] * k);
    const a = Math.min(1, d / l1);
    f.lineTo(cx + lerp(P[0][0], P[1][0], a) * k, cy + lerp(P[0][1], P[1][1], a) * k);
    if (d > l1) {
      const b = Math.min(1, (d - l1) / l2);
      f.lineTo(cx + lerp(P[1][0], P[2][0], b) * k, cy + lerp(P[1][1], P[2][1], b) * k);
    }
    f.lineWidth = Math.max(2, k * 0.085);
    f.lineJoin = 'miter';
    f.lineCap = 'butt';
    f.strokeStyle = s.ink;
    f.stroke();
  }
  if (s.rm) return;
  const rings: [number, number, number, number, number][] = [
    [0.14, 0.72, 1.85, 0.95, 2],
    [0.24, 0.95, 2.6, 0.7, 1],
  ];
  for (const [t0, dur, sc, op, w] of rings) {
    const q = (lt - t0) / dur;
    if (q <= 0 || q >= 1) continue;
    f.globalAlpha = op * (1 - q);
    f.beginPath();
    f.arc(cx, cy, r * lerp(0.92, sc, 1 - Math.pow(1 - q, 3)), 0, TAU);
    f.lineWidth = Math.max(w, r * 0.014 * w);
    f.strokeStyle = s.ink;
    f.stroke();
    f.globalAlpha = 1;
  }
  f.strokeStyle = s.ink;
  f.lineCap = 'round';
  f.lineWidth = Math.max(1.5, r * 0.02);
  for (const p of s.parts) {
    const a = 1 - p.life / p.max;
    if (a <= 0) continue;
    f.globalAlpha = a * a;
    f.beginPath();
    f.moveTo(p.x, p.y);
    f.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
    f.stroke();
  }
  f.globalAlpha = 1;
}

/* the sunburst: 48 rays grow out from the disc with the charge; at launch they fire outward
   and then regrow from the centre; three rings of ground colour cut them into segments */
function drawRays(s: Sim, g: CanvasRenderingContext2D, f: CanvasRenderingContext2D) {
  const { W, H, cx, cy, r } = s;
  g.fillStyle = s.bg;
  g.fillRect(0, 0, W, H);
  const far = farOf(s);
  const w = Math.max(2.5, r * 0.085);
  const L = s.lv * (RAYS + 7);
  const la = launching(s);
  const k1 = la && !s.rm ? ss((s.lt - 0.14) / 0.45) : 0;
  const k2 = la ? (s.rm ? 1 : ss((s.lt - 0.8) / 0.6)) : 0;
  const wob = s.sl * r * 0.12 + (s.shx + s.shy) * 0.6;
  const gaps = [2.05 * r + wob, 3.2 * r + wob * 1.6, 4.6 * r + wob * 2.2];
  const dim = `rgba(${s.glow},.17)`;
  for (let i = 0; i < RAYS; i++) {
    const a = -Math.PI / 2 + (i / RAYS) * TAU;
    const end = i % 2 ? gaps[2] : far;
    const e = ss((L - i) / 7);
    const head = lerp(gaps[0], end, e);
    g.fillStyle = dim;
    bar(g, cx, cy, a, gaps[0], end, w);
    g.fillStyle = s.accent;
    if (la) {
      bar(g, cx, cy, a, lerp(r, far, k1), head, w);
      bar(g, cx, cy, a, r * 0.98, lerp(r, end, k2), w);
    } else bar(g, cx, cy, a, r * 0.98, head, w);
  }
  g.strokeStyle = s.bg;
  g.lineWidth = r * 0.12;
  for (const q of gaps) {
    g.beginPath();
    g.arc(cx, cy, q, 0, TAU);
    g.stroke();
  }
  if (la) {
    g.beginPath();
    g.arc(cx, cy, r * 1.02, 0, TAU);
    g.fillStyle = s.bg;
    g.fill();
  }
  f.clearRect(0, 0, W, H);
  drawLaunch(s, f);
}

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
  const [phase, setPhase] = useState<Phase>('idle');
  const [announce, setAnnounce] = useState('');

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLCanvasElement>(null);
  const frontRef = useRef<HTMLCanvasElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const hundredsRef = useRef<HTMLSpanElement>(null);
  const tensRef = useRef<HTMLSpanElement>(null);
  const onesRef = useRef<HTMLSpanElement>(null);

  const sim = useRef<Sim>(newSim());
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

  const setNum = useCallback((v: number) => {
    const s = sim.current;
    if (v === s.shown) return;
    s.shown = v;
    const h = hundredsRef.current;
    const t = tensRef.current;
    const o = onesRef.current;
    if (!h || !t || !o) return;
    if (v >= 100) {
      h.style.display = '';
      h.textContent = '1';
      t.textContent = '0';
      o.textContent = '0';
    } else {
      h.style.display = 'none';
      t.textContent = String(Math.floor(v / 10));
      o.textContent = String(v % 10);
    }
  }, []);

  const paint = useCallback(() => {
    const s = sim.current;
    const g = backRef.current?.getContext('2d');
    const f = frontRef.current?.getContext('2d');
    if (!g || !f || !s.W) return;
    g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    f.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    drawRays(s, g, f);
    const disc = buttonRef.current;
    if (disc) {
      disc.style.transform = `translate(${f2(s.ox + s.shx)}px,${f2(s.oy + s.shy)}px) rotate(${f2(s.rot)}deg) scale(${(s.sx * s.scale).toFixed(4)},${(s.sy * s.scale).toFixed(4)})`;
    }
  }, []);

  const showDone = useCallback(() => {
    const s = sim.current;
    s.mode = 'done';
    refocus.current =
      typeof document !== 'undefined' && document.activeElement === buttonRef.current ? 'again' : 'none';
    setPhase('launched');
    setAnnounce(live.current.launchedLabel);
  }, []);

  const spawn = useCallback(() => {
    const s = sim.current;
    const k = (s.r * 2) / 500;
    for (let i = 0; i < 46; i++) {
      // biased toward the lower half: the exhaust side of an upward launch
      const a = Math.PI / 2 + (Math.random() - 0.5) * Math.PI * (i % 4 === 0 ? 2 : 1.25);
      const sp = (260 + Math.random() * 760) * k;
      s.parts.push({
        x: s.cx + Math.cos(a) * s.r * 0.96,
        y: s.cy + Math.sin(a) * s.r * 0.96,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0,
        max: 0.45 + Math.random() * 0.55,
      });
    }
  }, []);

  const step = useCallback(
    (dt: number) => {
      const s = sim.current;
      const cfg = live.current;
      const size = s.r * 2;
      const k = size / 500;
      const holding = s.mode === 'hold';
      const now = typeof performance === 'undefined' ? Date.now() : performance.now();
      if (holding) {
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
      } else if (s.mode === 'drain' || s.mode === 'reset' || s.mode === 'idle') {
        if (s.c > 0) s.c = Math.max(0, s.c - (0.35 + 3.2 * s.c) * dt);
        if (s.mode === 'drain' && s.c <= 0) s.mode = 'idle';
      }
      if (s.rm) {
        s.lv = s.c;
        s.lvV = s.sl = s.slV = s.agit = s.shx = s.shy = s.rot = 0;
        s.scale = 1;
        s.scaleV = 0;
      } else {
        s.lvV += ((s.c - s.lv) * 90 - s.lvV * 9) * dt;
        s.lv += s.lvV * dt;
        if (holding) s.slV += (Math.random() - 0.5) * s.c * 26 * dt;
        s.slV += (-s.sl * 38 - s.slV * 3.2) * dt;
        s.sl = clamp(s.sl + s.slV * dt, -0.5, 0.5);
        s.agit += ((holding ? 0.25 + 0.75 * s.c : 0) - s.agit) * Math.min(1, dt * (holding ? 8 : 1.5));
        s.scaleV += (((holding ? 0.955 - 0.02 * s.c : 1) - s.scale) * 320 - s.scaleV * 20) * dt;
        s.scale += s.scaleV * dt;
        const amp = holding ? (s.c * s.c * 4.2 + (s.ready ? 1.6 : 0)) * (k + 0.4) : 0;
        s.shx += ((Math.random() * 2 - 1) * amp - s.shx) * 0.6;
        s.shy += ((Math.random() * 2 - 1) * amp - s.shy) * 0.6;
        s.rot += ((Math.random() * 2 - 1) * amp * 0.16 - s.rot) * 0.6;
      }
      s.t += dt * (1 + s.c * 1.6);

      let off = 0;
      let sa = 1;
      let sp = 1;
      if (s.mode === 'launch') {
        s.lt += dt;
        if (s.rm) {
          if (s.lt > 0.35) showDone();
        } else {
          if (s.lt < 0.14) {
            const e = ss(s.lt / 0.14);
            const ja = 5 * (k + 0.4);
            sa = 1 - 0.13 * e;
            sp = 1 + 0.07 * e;
            off = (-size * 0.13 * e) / 2;
            s.shx = (Math.random() * 2 - 1) * ja;
            s.shy = (Math.random() * 2 - 1) * ja * 0.4;
          } else {
            const tt = s.lt - 0.14;
            const st = Math.min(1, tt / 0.08);
            sp = 1.07 - 0.14 * st;
            sa = 0.87 + 0.3 * st;
            off = (700 * tt + 5600 * tt * tt) * k;
            if (!s.burst) {
              s.burst = true;
              spawn();
            }
          }
          if (s.lt > 0.85) showDone();
        }
      } else if (s.mode === 'done') s.lt += dt;
      else if (s.mode === 'reset') {
        s.rv += (-s.rx * 120 - s.rv * 11) * dt;
        s.rx += s.rv * dt;
        off = s.rx;
        if (s.rx > 0) {
          const q = Math.min(0.12, (s.rx / size) * 2);
          sa = 1 - q;
          sp = 1 + q * 0.5;
        }
        if (!s.landed && s.rx <= 0) {
          s.landed = true;
          s.slV += 2.4;
          s.agit = 0.9;
          s.lvV += 0.5;
        }
        if (s.landed && Math.abs(s.rx) < 0.3 && Math.abs(s.rv) < 3) {
          s.rx = 0;
          off = 0;
          s.mode = 'idle';
        }
      }
      // the launch and the drop back in run straight up and down
      s.ox = 0;
      s.oy = -off;
      s.sx = sp;
      s.sy = sa;
      if (s.parts.length) {
        const d = Math.exp(-2.8 * dt);
        for (const p of s.parts) {
          p.life += dt;
          p.vx *= d;
          p.vy = p.vy * d + 520 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
        s.parts = s.parts.filter((p) => p.life < p.max);
      }
      setNum(s.c >= 1 ? 100 : Math.min(99, Math.round(s.c * 100)));
    },
    [buzz, setNum, showDone, spawn],
  );

  const frame = useCallback(
    (dt: number) => {
      const s = sim.current;
      const n = Math.ceil(dt / 0.017);
      for (let i = 0; i < n; i++) step(dt / n);
      paint();
      const still =
        s.mode === 'idle' &&
        s.c === 0 &&
        Math.abs(s.lv) < 0.002 &&
        Math.abs(s.lvV) < 0.01 &&
        Math.abs(s.sl) < 0.003 &&
        Math.abs(s.slV) < 0.02 &&
        s.agit < 0.02 &&
        Math.abs(s.scale - 1) < 0.001 &&
        Math.abs(s.shx) + Math.abs(s.shy) < 0.05 &&
        !s.parts.length;
      if (still) {
        if (s.lv !== 0 || s.sl !== 0 || s.agit !== 0 || s.scale !== 1) {
          s.lv = s.lvV = s.sl = s.slV = s.agit = s.shx = s.shy = s.rot = 0;
          s.scale = 1;
          s.scaleV = 0;
        } else s.awake = false;
      } else if (s.mode === 'done' && s.lt > 2.4) s.awake = false;
    },
    [paint, step],
  );

  const loop = useCallback(
    (now: number) => {
      const s = sim.current;
      s.raf = 0;
      const dt = Math.min(0.12, Math.max(0.001, (now - (s.last || now - 16)) / 1000));
      s.last = now;
      if (!s.visible) return;
      frame(dt);
      if (s.awake) s.raf = requestAnimationFrame(loop);
      else s.last = 0;
    },
    [frame],
  );

  const wake = useCallback(() => {
    const s = sim.current;
    s.awake = true;
    if (!s.raf && s.visible) {
      s.last = 0;
      s.raf = requestAnimationFrame(loop);
    }
  }, [loop]);

  const begin = useCallback(() => {
    const s = sim.current;
    if (live.current.disabled || (s.mode !== 'idle' && s.mode !== 'drain')) return;
    s.mode = 'hold';
    s.ready = false;
    // re-enter the ramp at the charge that is still in the button
    s.hold = ((1.7 - Math.sqrt(Math.max(0, 2.89 - 2.8 * s.c))) / 1.4) * Math.max(0.2, live.current.holdSeconds);
    s.lastVib = 0;
    setPhase('charging');
    setAnnounce(live.current.chargingLabel);
    buzz(10);
    wake();
  }, [buzz, wake]);

  const drain = useCallback(() => {
    const s = sim.current;
    s.mode = 'drain';
    s.ready = false;
    if (!s.rm) {
      s.slV += (1.2 + 2.2 * s.c) * (Math.random() < 0.5 ? -1 : 1);
      s.agit = Math.max(s.agit, 0.5 + 0.5 * s.c);
    }
    setPhase('idle');
    setAnnounce('');
    buzz(0);
    wake();
  }, [buzz, wake]);

  const end = useCallback(
    (commit: boolean) => {
      const s = sim.current;
      if (s.mode !== 'hold') return;
      if (!(commit && s.ready && s.c >= 1)) {
        drain();
        return;
      }
      s.mode = 'launch';
      s.lt = 0;
      s.burst = false;
      s.parts = [];
      setPhase('launching');
      buzz([20, 50, 110]);
      live.current.onLaunch?.();
      const url = live.current.linkUrl;
      if (url) {
        window.clearTimeout(navTimer.current);
        navTimer.current = window.setTimeout(() => window.location.assign(url), 1500);
      }
      wake();
    },
    [buzz, drain, wake],
  );

  const reset = useCallback(() => {
    const s = sim.current;
    if (s.mode !== 'done') return;
    window.clearTimeout(navTimer.current);
    refocus.current =
      typeof document !== 'undefined' && document.activeElement === againRef.current ? 'main' : 'none';
    s.c = 0;
    s.sl = s.slV = 0;
    s.agit = 0;
    s.parts = [];
    if (s.rm) {
      s.mode = 'idle';
      s.lv = 0;
      s.rx = 0;
    } else {
      s.mode = 'reset';
      s.rx = s.cy + s.r * 1.3;
      s.rv = 0;
      s.landed = false;
    }
    setPhase('idle');
    setAnnounce('');
    wake();
  }, [wake]);

  // sizing, colours, reduced motion, off-screen pause
  useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    const head = headRef.current;
    const disc = buttonRef.current;
    const back = backRef.current;
    const front = frontRef.current;
    if (!root || !stage || !head || !disc || !back || !front) return;
    const s = sim.current;

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMq = () => {
      s.rm = mq.matches;
      wake();
    };
    onMq();
    mq.addEventListener('change', onMq);

    /* The headline steps down in size until its longest unbreakable piece
       (a word, or a part between hyphens) fits its column, so no word is
       ever split in the middle. */
    const fitCanvas = document.createElement('canvas').getContext('2d');
    const fitHeadline = () => {
      head.style.fontSize = '';
      const cs = getComputedStyle(head);
      const size = parseFloat(cs.fontSize) || 0;
      const room = head.clientWidth;
      if (!fitCanvas || !size || !room) return;
      fitCanvas.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
      const track = parseFloat(cs.letterSpacing) || 0;
      const pieces = (head.textContent || '').split(/\s+|(?<=-)/).filter(Boolean);
      const widest = Math.max(0, ...pieces.map((p) => fitCanvas.measureText(p).width + track * p.length));
      if (widest <= room) return;
      head.style.fontSize = `${Math.floor(size * (room / widest) * 0.95 * 10) / 10}px`;
    };

    const measure = () => {
      fitHeadline();
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      if (!W || !H) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      for (const c of [back, front]) {
        const w = Math.round(W * dpr);
        const h = Math.round(H * dpr);
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
      }
      s.W = W;
      s.H = H;
      s.dpr = dpr;
      s.r = disc.offsetWidth / 2;
      // the disc is centred on its own inset point, so its offsets are its centre
      s.cx = disc.offsetLeft;
      s.cy = disc.offsetTop;
      const ground = getComputedStyle(root).backgroundColor;
      if (ground && !/rgba\(\s*\d+[\s,]+\d+[\s,]+\d+[\s,]+0\s*\)/.test(ground)) s.bg = ground;
      s.accent = getComputedStyle(disc).backgroundColor || s.accent;
      s.ink = getComputedStyle(head).color || s.ink;
      s.glow = triple(s.accent);
      paint();
      wake();
    };
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    ro.observe(head);
    measure();
    document.fonts?.ready.then(measure).catch(() => undefined);

    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries[entries.length - 1]?.isIntersecting ?? true;
        s.visible = vis;
        if (vis) wake();
        else {
          if (s.mode === 'hold') drain();
          if (s.raf) cancelAnimationFrame(s.raf);
          s.raf = 0;
          s.last = 0;
        }
      },
      { threshold: 0 },
    );
    io.observe(stage);

    return () => {
      mq.removeEventListener('change', onMq);
      ro.disconnect();
      io.disconnect();
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
      window.clearTimeout(navTimer.current);
    };
  }, [drain, paint, wake]);

  // a button switched off mid-hold lets go, and the rays settle for the new state
  useEffect(() => {
    const s = sim.current;
    if (disabled) {
      if (s.mode === 'hold') s.mode = 'drain';
      s.ready = false;
      s.c = 0;
      if (s.mode !== 'done' && s.mode !== 'launch') setPhase('idle');
    }
    s.shown = -1;
    setNum(0);
    paint();
    wake();
  }, [disabled, paint, setNum, wake]);

  // keep the keyboard visitor's place when the main button leaves and returns
  useEffect(() => {
    if (phase === 'launched' && refocus.current === 'again') {
      refocus.current = 'none';
      againRef.current?.focus({ preventScroll: true });
    } else if (phase === 'idle' && refocus.current === 'main') {
      refocus.current = 'none';
      buttonRef.current?.focus({ preventScroll: true });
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
    if (live.current.disabled || s.mode !== 'idle' || s.rm) return;
    s.agit = Math.max(s.agit, 0.9);
    s.slV += 0.5;
    wake();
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
  const busy = phase === 'charging' || phase === 'ready';
  const status = phase === 'charging' ? chargingLabel : phase === 'ready' ? readyLabel : '';
  const discClass = disabled ? styles.discOff : launched ? styles.discGone : styles.disc;

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')}>
      <div ref={stageRef} className={styles.stage}>
        <canvas ref={backRef} className={styles.back} aria-hidden="true" />

        <h2 ref={headRef} className={styles.headline}>
          <span className={styles.headPlate}>{headline}</span>
        </h2>

        <div className={styles.foot}>
          <p className={disabled ? styles.readoutOff : styles.readout} aria-hidden="true">
            <span className={styles.plate}>
              <span ref={hundredsRef} className={styles.digit} style={{ display: 'none' }}>
                1
              </span>
              <span ref={tensRef} className={styles.digit}>
                0
              </span>
              <span ref={onesRef} className={styles.digit}>
                0
              </span>
              {unit ? <span className={styles.unit}>{unit}</span> : null}
            </span>
          </p>
          {launched ? (
            <div className={styles.done}>
              <p className={styles.doneText}>
                <span className={styles.plate}>{launchedLabel}</span>
              </p>
              <button ref={againRef} type="button" className={styles.again} onClick={reset}>
                {againLabel}
              </button>
            </div>
          ) : (
            <p className={styles.message}>
              <span className={styles.plate}>{disabled ? disabledLabel : label}</span>
            </p>
          )}
        </div>

        <canvas ref={frontRef} className={styles.front} aria-hidden="true" />

        <button
          ref={buttonRef}
          type="button"
          className={discClass}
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
          {buttonText ? (
            <span className={busy || away ? styles.buttonTextGone : styles.buttonText} aria-hidden="true">
              {buttonText}
            </span>
          ) : null}
          <span className={busy ? styles.statusOn : styles.status} aria-hidden="true">
            {status}
          </span>
        </button>

        <div className={styles.live} role="status" aria-live="polite">
          {announce}
        </div>
      </div>
    </div>
  );
}
