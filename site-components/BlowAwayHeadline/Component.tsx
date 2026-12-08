import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import styles from './Component.module.css';

export interface BlowAwayHeadlineMessage {
  text: string;
}

export type BlowAwayHeadlinePreset =
  | 'dust'
  | 'switch'
  | 'halftone'
  | 'dingbats'
  | 'typed'
  | 'scanline'
  | 'knockout';

export interface BlowAwayHeadlineProps {
  /** The look of the headline: fine dust, or one of six cell-grid styles. */
  preset?: BlowAwayHeadlinePreset;
  /** The announcements, shown one at a time. Each blow moves on to the next. */
  messages?: BlowAwayHeadlineMessage[];
  /** Label of the main button. Holding it is the same as blowing. */
  holdLabel?: string;
  /** Label of the quiet button that asks for the microphone. */
  micLabel?: string;
  /** Label of that button while the microphone is listening. */
  micOnLabel?: string;
  /** Shown when the microphone is blocked or missing. */
  micDeniedLabel?: string;
  /** How easily a breath or a swipe moves the dust. 1 is normal, 2 is twice as easy. */
  sensitivity?: number;
  /** How many grains the headline is made of. */
  particleDensity?: 'light' | 'rich';
  /** After the last message, start again from the first. */
  loop?: boolean;
  className?: string;
}

const DEFAULT_MESSAGES: BlowAwayHeadlineMessage[] = [
  { text: 'Something new' },
  { text: 'Arrives 12 June' },
  { text: 'Doors open at nine' },
];

const HOLD_HELP =
  'Press and hold to blow the headline away. A short press only ruffles it; a longer one scatters it and the next message settles in its place.';

type MicState = 'idle' | 'requesting' | 'on' | 'denied';

interface Mic {
  stream: MediaStream;
  audio: AudioContext;
  analyser: AnalyserNode;
  bins: Float32Array;
  floorDb: number;
  frames: number;
  sustained: number;
  strength: number;
}

interface Engine {
  hold: (on: boolean) => void;
  gust: () => void;
  wake: () => void;
}

interface Piece {
  str: string;
  w: number;
  glue: boolean;
}

interface Layout {
  size: number;
  lines: string[];
}

interface Sample {
  tx: Float32Array;
  ty: Float32Array;
  edge: Float32Array;
  spacing: number;
  cov?: Float32Array;
  ix?: Int16Array;
  iy?: Int16Array;
  ghost?: Uint8Array;
}

interface Scan {
  list: number[];
  occ: Uint8Array;
  nx: number;
  ny: number;
  n: number;
}

// A cell-grid look: the headline is read as cells on one fixed grid and each cell is one grain.
interface CellLook {
  /** 1 squares and circles, 2 halftone dots, 3 symbols, 4 characters, 5 raster lines, 6 knocked-out plate. */
  draw: 1 | 2 | 3 | 4 | 5 | 6;
  cell: (size: number) => [number, number];
  th?: number;
  win?: number;
  gaps?: number;
  fat?: number;
  invert?: boolean;
  snap?: boolean;
  rows?: boolean;
  field?: [number, number];
  stretch?: (w: number) => number;
  dir?: [number, number];
  lift?: [number, number];
  enter?: [number, number];
  /** Most cells this look may use; defaults to CELL_CAP. */
  cap?: number;
}

const REF = 100;
const ALPHAS = [1, 0.8, 0.56];
const CELL_CAP = 7000;

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(a: number, b: number) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function blob(ix: number, iy: number, f: number) {
  return (
    (Math.sin(ix * f + 1.3) +
      Math.sin(iy * f * 1.27 + 4.1) +
      Math.sin((ix + iy) * f * 0.71 + 2.2) +
      Math.sin((ix - iy) * f * 0.53 + 0.6)) /
    4
  );
}

const square =
  (k: number, lo: number, hi: number) =>
  (size: number): [number, number] => {
    const g = clamp(size * k, lo, hi);
    return [g, g];
  };

const CELLS: Record<BlowAwayHeadlinePreset, CellLook | null> = {
  dust: null,
  switch: { draw: 1, cell: square(0.04, 4.2, 8), gaps: 0.045 },
  halftone: { draw: 2, cell: square(0.05, 3.6, 10), win: 2.1, th: 0.14, lift: [0, -0.35], field: [0.115, 0.62] },
  dingbats: {
    draw: 3,
    cell: square(0.07, 4.8, 12),
    th: 0.4,
    fat: 0.15,
    lift: [0, 1.1],
    enter: [0, 1],
    stretch: (w) => (w < 430 ? 1.7 : 1.3),
  },
  typed: {
    draw: 4,
    cell: (size) => {
      const g = clamp(size * 0.058, 6, 11);
      return [g * 0.6, g];
    },
    th: 0.62,
    snap: true,
    field: [0.16, 0.13],
    stretch: (w) => (w < 430 ? 1.6 : 1),
  },
  scanline: { draw: 5, cell: square(0.058, 4, 9), dir: [1, 0], rows: true, stretch: () => 1.7 },
  knockout: {
    draw: 6,
    cell: square(0.05, 3.6, 8),
    invert: true,
    th: 0.62,
    // the plate is most of the frame, so it gets more cells than the other looks to keep counters open
    cap: 13000,
    dir: [0.75, 0.66],
    stretch: (w) => (w < 430 ? 1.4 : 1),
  },
};

const SUFFIX: Record<BlowAwayHeadlinePreset, string> = {
  dust: '',
  switch: 'Switch',
  halftone: 'Halftone',
  dingbats: 'Dingbats',
  typed: 'Typed',
  scanline: 'Scanline',
  knockout: 'Knockout',
};

function tile(w: number, h: number, fn: (g: CanvasRenderingContext2D) => void) {
  const s = document.createElement('canvas');
  s.width = w;
  s.height = h;
  const g = s.getContext('2d');
  if (g) fn(g);
  return s;
}

function disc(col: string) {
  return tile(48, 48, (g) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(24, 24, 23.5, 0, 6.2832);
    g.fill();
  });
}

// Six small symbols, drawn rather than typed so they never depend on a font.
function dingbats(col: string) {
  const base = (g: CanvasRenderingContext2D) => {
    g.fillStyle = col;
    g.strokeStyle = col;
    g.lineCap = 'round';
    g.lineJoin = 'round';
  };
  const ring = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    g.beginPath();
    g.arc(x, y, r, 0, 6.2832);
  };
  return [
    tile(48, 48, (g) => {
      base(g);
      g.lineWidth = 8;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4;
        g.beginPath();
        g.moveTo(24 - Math.cos(a) * 19, 24 - Math.sin(a) * 19);
        g.lineTo(24 + Math.cos(a) * 19, 24 + Math.sin(a) * 19);
        g.stroke();
      }
    }),
    tile(48, 48, (g) => {
      base(g);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ring(g, 24 + Math.cos(a) * 13, 24 + Math.sin(a) * 13, 9);
        g.fill();
      }
      ring(g, 24, 24, 9);
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      ring(g, 24, 24, 5);
      g.fill();
    }),
    tile(48, 48, (g) => {
      base(g);
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(24, 6);
      g.lineTo(44, 41);
      g.lineTo(4, 41);
      g.closePath();
      g.stroke();
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(24, 20);
      g.lineTo(24, 28);
      g.stroke();
      ring(g, 24, 35, 2.6);
      g.fill();
    }),
    tile(48, 48, (g) => {
      base(g);
      g.lineWidth = 8;
      ring(g, 24, 14, 8);
      g.stroke();
      ring(g, 24, 33, 10);
      g.stroke();
    }),
    tile(48, 48, (g) => {
      base(g);
      g.beginPath();
      g.moveTo(24, 3);
      g.lineTo(45, 24);
      g.lineTo(24, 45);
      g.lineTo(3, 24);
      g.closePath();
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.fillRect(8, 21, 32, 6);
    }),
    tile(48, 48, (g) => {
      base(g);
      g.lineWidth = 5;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        g.beginPath();
        g.moveTo(24 + Math.cos(a) * 15, 24 + Math.sin(a) * 15);
        g.lineTo(24 + Math.cos(a) * 21, 24 + Math.sin(a) * 21);
        g.stroke();
      }
      ring(g, 24, 24, 10);
      g.fill();
    }),
  ];
}

function pad2(n: number) {
  return n < 10 ? `0${n}` : `${n}`;
}

export default function BlowAwayHeadline({
  preset = 'knockout',
  messages = DEFAULT_MESSAGES,
  holdLabel = 'Hold to blow',
  micLabel = 'Use microphone',
  micOnLabel = 'Microphone on',
  micDeniedLabel = 'Microphone unavailable. The button works without it.',
  sensitivity = 1,
  particleDensity = 'rich',
  loop = true,
  className,
}: BlowAwayHeadlineProps) {
  const texts = useMemo(() => {
    const list = (messages ?? []).map((m) => (m && typeof m.text === 'string' ? m.text.trim() : '')).filter(Boolean);
    return list.length ? list : DEFAULT_MESSAGES.map((m) => m.text);
  }, [messages]);
  const textsKey = texts.join('\u0001');
  const count = texts.length;

  const [index, setIndex] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [micState, setMicState] = useState<MicState>('idle');

  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const meterRef = useRef<HTMLSpanElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const micRef = useRef<Mic | null>(null);
  const aliveRef = useRef(true);
  const sensRef = useRef(1);
  const loopRef = useRef(loop);
  const keyHeldRef = useRef(false);

  sensRef.current = clamp(Number.isFinite(sensitivity) ? sensitivity : 1, 0.25, 4);
  loopRef.current = loop;

  const shown = Math.min(index, count - 1);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const stopMic = useCallback(() => {
    const mic = micRef.current;
    micRef.current = null;
    if (!mic) return;
    mic.stream.getTracks().forEach((t) => t.stop());
    mic.audio.close().catch(() => undefined);
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      stopMic();
    };
  }, [stopMic]);

  const toggleMic = useCallback(async () => {
    if (micRef.current) {
      stopMic();
      setMicState('idle');
      return;
    }
    const AudioCtor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !AudioCtor) {
      setMicState('denied');
      return;
    }
    setMicState('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (!aliveRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const audio = new AudioCtor();
      if (audio.state === 'suspended') await audio.resume().catch(() => undefined);
      const analyser = audio.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.55;
      audio.createMediaStreamSource(stream).connect(analyser);
      micRef.current = {
        stream,
        audio,
        analyser,
        bins: new Float32Array(analyser.frequencyBinCount),
        floorDb: -60,
        frames: 0,
        sustained: 0,
        strength: 0,
      };
      stream.getTracks().forEach((t) =>
        t.addEventListener('ended', () => {
          if (micRef.current && micRef.current.stream === stream) {
            stopMic();
            if (aliveRef.current) setMicState('idle');
          }
        }),
      );
      setMicState('on');
      engineRef.current?.wake();
    } catch {
      stopMic();
      if (aliveRef.current) setMicState('denied');
    }
  }, [stopMic]);

  useEffect(() => {
    const frame = frameRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const heading = headingRef.current;
    if (!frame || !stage || !canvas || !heading) return;
    const ctx = canvas.getContext('2d');
    const off = document.createElement('canvas');
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (!ctx || !octx) return;

    const rand = seeded(20260612);
    const rich = particleDensity !== 'light';
    const look = CELLS[preset] ?? null;
    const d0x = look && look.dir ? look.dir[0] : 0.99;
    const d0y = look && look.dir ? look.dir[1] : -0.12;
    const liftX = look && look.lift ? look.lift[0] : 0;
    const liftY = look && look.lift ? look.lift[1] : 0;

    let gx = 8;
    let gy = 8;
    let stretch = 1;
    let scans: Scan[] = [];
    let fieldCv: HTMLCanvasElement | null = null;
    let spr: HTMLCanvasElement[] = [];
    let sprKey = '';
    let fontGen = 0;
    let kind = new Uint8Array(0);
    let col = new Uint8Array(0);
    let ghost = new Uint8Array(0);
    let rad = new Float32Array(0);
    let accent = '#c9f24a';
    let tint = '#5dff7a';
    let ground = '#0c0d0f';
    let mono = 'monospace';
    let drawn = texts;
    let letters: string[] = [];
    let uniq: string[] = [];
    let plateY = 0;
    let plateH = 0;

    let W = 0;
    let H = 0;
    let dpr = 1;
    let boxX = 0;
    let boxY = 0;
    let boxW = 0;
    let boxH = 0;
    let family = 'sans-serif';
    let weight = '800';
    let color = '#ece7dc';
    let tracking = -0.045;
    let leading = 0.9;
    let rtl = false;

    let layouts: Layout[] = [];
    let samples: (Sample | undefined)[] = [];

    let N = 0;
    let px = new Float32Array(0);
    let py = new Float32Array(0);
    let vx = new Float32Array(0);
    let vy = new Float32Array(0);
    let tx = new Float32Array(0);
    let ty = new Float32Array(0);
    let grip = new Float32Array(0);
    let hold = new Float32Array(0);
    let light = new Float32Array(0);
    let size = new Float32Array(0);
    let delay = new Float32Array(0);
    let away = new Uint8Array(0);
    let born = new Float32Array(0);
    let aloft = new Float32Array(0);
    let gate = new Float32Array(0);
    let spacing = 2;
    let spacingTo = 2;

    let cur = 0;
    let phase: 'rest' | 'storm' | 'settle' = 'rest';
    let phaseT = 0;
    let maxDelay = 0;
    let release = 0;
    let started = false;
    let inView = false;
    let raf = 0;
    let last = 0;
    let time = 0;
    let disposed = false;

    let holding = false;
    let heldT = 0;
    let holdS = 0;
    let autoT = 0;
    let autoS = 0;
    let gustS = 0;
    let dirX = d0x;
    let dirY = d0y;
    let wantX = d0x;
    let wantY = d0y;
    let swipeT = 0;

    let ptrX = -9999;
    let ptrY = -9999;
    let ptrVX = 0;
    let ptrVY = 0;
    let ptrT = 0;
    let ptrLastX = 0;
    let ptrLastY = 0;
    let ptrLastAt = 0;
    let gustAt = 0;

    let fadeFrom = -1;
    let fadeT = 1;

    let offTimer = 0;

    const applyFont = (c: CanvasRenderingContext2D, px: number) => {
      c.font = `${weight} ${px}px ${family}`;
      const spaced = c as CanvasRenderingContext2D & { letterSpacing?: string };
      if ('letterSpacing' in spaced) spaced.letterSpacing = `${(tracking * px).toFixed(2)}px`;
      c.direction = rtl ? 'rtl' : 'ltr';
      c.textAlign = rtl ? 'right' : 'left';
      c.textBaseline = 'alphabetic';
    };

    const readStyle = () => {
      const cs = getComputedStyle(heading);
      family = cs.fontFamily || family;
      weight = cs.fontWeight || weight;
      color = cs.color || color;
      const fs = parseFloat(cs.fontSize) || 16;
      const ls = parseFloat(cs.letterSpacing);
      tracking = Number.isFinite(ls) ? ls / fs : 0;
      const lh = parseFloat(cs.lineHeight);
      leading = Number.isFinite(lh) ? clamp(lh / fs, 0.8, 1.6) : 0.9;
      rtl = cs.direction === 'rtl';
      drawn = cs.textTransform === 'uppercase' ? texts.map((t) => t.toUpperCase()) : texts;
      if (!look) return;
      const root = frame.parentElement;
      accent = (root && getComputedStyle(root).getPropertyValue('--accent').trim()) || accent;
      ground = getComputedStyle(frame).backgroundColor || ground;
      const meter = meterRef.current;
      if (meter) {
        tint = getComputedStyle(meter).color || tint;
        if (meter.parentElement) mono = getComputedStyle(meter.parentElement).fontFamily || mono;
      }
      letters = drawn.map((t) => t.toUpperCase().replace(/\s+/g, '') || '.');
      uniq = [];
      for (const word of letters) {
        for (const ch of word) if (uniq.length < 80 && uniq.indexOf(ch) < 0) uniq.push(ch);
      }
    };

    const makeSprites = () => {
      if (!look) return;
      const key = [look.draw, color, accent, tint, mono, uniq.join(''), fontGen].join('|');
      if (key === sprKey) return;
      sprKey = key;
      if (look.draw === 1) spr = [disc(accent)];
      else if (look.draw === 2) spr = [disc(color)];
      else if (look.draw === 3) spr = dingbats(color);
      else if (look.draw === 4) {
        spr = [];
        for (const c of [color, accent, tint]) {
          for (const ch of uniq) {
            spr.push(
              tile(30, 50, (g) => {
                g.fillStyle = c;
                g.font = `600 44px ${mono}`;
                g.textAlign = 'center';
                g.textBaseline = 'alphabetic';
                g.fillText(ch, 15, 41);
              }),
            );
          }
        }
      } else spr = [];
    };

    const pieces = (text: string): { list: Piece[]; space: number; widest: number } => {
      applyFont(octx, REF);
      const space = octx.measureText(' ').width + tracking * REF;
      const list: Piece[] = [];
      let widest = 0;
      for (const word of text.split(/\s+/)) {
        if (!word) continue;
        const parts = word.match(/[^-‐-—]+[-‐-—]*|[-‐-—]+/g) ?? [word];
        parts.forEach((str, i) => {
          const w = octx.measureText(str).width;
          if (w > widest) widest = w;
          list.push({ str, w, glue: i > 0 });
        });
      }
      return { list, space, widest };
    };

    const wrap = (list: Piece[], space: number, maxW: number) => {
      const lines: string[] = [];
      let line = '';
      let lineW = 0;
      for (const p of list) {
        const gap = line && !p.glue ? space : 0;
        if (line && lineW + gap + p.w > maxW) {
          lines.push(line);
          line = p.str;
          lineW = p.w;
        } else {
          line += (gap ? ' ' : '') + p.str;
          lineW += gap + p.w;
        }
      }
      if (line) lines.push(line);
      return lines;
    };

    const minSize = () => clamp(boxW * 0.042, 22, 46);

    const fit = (text: string, availH: number): Layout => {
      const { list, space, widest } = pieces(text);
      if (!list.length || boxW <= 0) return { size: minSize(), lines: [] };
      const floor = Math.min(minSize(), (boxW / Math.max(1, widest)) * REF);
      let s = Math.min(availH / leading, boxW * 0.62);
      while (s > floor) {
        const maxW = (boxW / s) * REF;
        if (widest <= maxW) {
          const lines = wrap(list, space, maxW);
          if (lines.length * leading * s <= availH) return { size: s, lines };
        }
        s *= 0.965;
      }
      return { size: floor, lines: wrap(list, space, (boxW / floor) * REF + 0.5) };
    };

    const paint = (c: CanvasRenderingContext2D, layout: Layout, fat = 0) => {
      applyFont(c, layout.size);
      const step = layout.size * leading;
      const block = layout.lines.length * step;
      const top = boxY + (boxH - block) / 2;
      const x = rtl ? boxX + boxW : boxX;
      if (stretch !== 1) {
        // Some looks set the lettering taller so coarse cells still get enough rows.
        const cy = boxY + boxH / 2;
        c.save();
        c.translate(0, cy);
        c.scale(1, stretch);
        c.translate(0, -cy);
      }
      if (fat) {
        c.lineJoin = 'round';
        c.lineWidth = fat;
      }
      layout.lines.forEach((line, i) => {
        const y = top + i * step + layout.size * 0.79;
        c.fillText(line, x, y);
        if (fat) c.strokeText(line, x, y);
      });
      if (stretch !== 1) c.restore();
    };

    // Read one message as cells on the fixed grid, by how much of each cell the lettering covers.
    const scan = (i: number, cfg: CellLook): Scan => {
      const ow = Math.max(1, Math.ceil(W));
      const oh = Math.max(1, Math.ceil(H));
      off.width = ow;
      off.height = oh;
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.fillStyle = '#fff';
      octx.strokeStyle = '#fff';
      paint(octx, layouts[i], cfg.fat ? cfg.fat * gx : 0);
      const data = octx.getImageData(0, 0, ow, oh).data;
      const a = (x: number, y: number) => {
        const xi = x | 0;
        const yi = y | 0;
        return xi >= 0 && yi >= 0 && xi < ow && yi < oh && data[(yi * ow + xi) * 4 + 3] > 120 ? 1 : 0;
      };
      const y0 = cfg.invert ? plateY : 0;
      const y1 = cfg.invert ? plateY + plateH : H;
      const nx = Math.ceil(W / gx);
      const ny = Math.ceil(H / gy);
      const occ = new Uint8Array(nx * ny);
      const list: number[] = [];
      const win = (cfg.win ?? 1) * 0.33;
      const th = cfg.th ?? 0.5;
      for (let iy = 0; iy < ny; iy++) {
        const cy = (iy + 0.5) * gy;
        if (cy < y0 || cy > y1) continue;
        for (let ix = 0; ix < nx; ix++) {
          const cx = (ix + 0.5) * gx;
          let c = 0;
          for (let v = -1; v <= 1; v++) {
            for (let u = -1; u <= 1; u++) c += a(cx + u * gx * win, cy + v * gy * win);
          }
          c /= 9;
          if (cfg.invert ? c >= th : c < th) continue;
          if (cfg.gaps && hash(ix, iy) < cfg.gaps) continue;
          occ[iy * nx + ix] = 1;
          list.push(ix, iy, c);
        }
      }
      return { list, occ, nx, ny, n: list.length / 3 };
    };

    // One grid for all messages, so a dot field and the cells always line up. Returns the grain count.
    const build = (cfg: CellLook) => {
      let ms = Infinity;
      for (const l of layouts) if (l.size < ms) ms = l.size;
      const c = cfg.cell(Number.isFinite(ms) ? ms : 40);
      gx = c[0];
      gy = c[1];
      const cap = cfg.cap ?? CELL_CAP;
      let mx = 0;
      for (let pass = 0; pass < 3; pass++) {
        scans = [];
        mx = 0;
        for (let i = 0; i < layouts.length; i++) {
          scans[i] = scan(i, cfg);
          if (scans[i].n > mx) mx = scans[i].n;
        }
        if (mx <= cap) break;
        const f = Math.sqrt(mx / cap) * 1.03;
        gx *= f;
        gy *= f;
      }
      fieldCv = null;
      if (cfg.field) {
        const r = cfg.field[0] * gx;
        const alpha = cfg.field[1];
        fieldCv = tile(canvas.width, canvas.height, (g) => {
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
          g.fillStyle = color;
          g.globalAlpha = alpha;
          g.beginPath();
          for (let y = gy * 0.5; y < H; y += gy) {
            for (let x = gx * 0.5; x < W; x += gx) {
              g.moveTo(x + r, y);
              g.arc(x, y, r, 0, 6.2832);
            }
          }
          g.fill();
        });
      }
      return clamp(mx, 1, cap);
    };

    const sampleCells = (i: number): Sample => {
      const sc = scans[i];
      const n = sc ? sc.n : 0;
      const out: Sample = {
        tx: new Float32Array(N),
        ty: new Float32Array(N),
        edge: new Float32Array(N),
        spacing: gx,
        cov: new Float32Array(N),
        ix: new Int16Array(N),
        iy: new Int16Array(N),
        ghost: new Uint8Array(N),
      };
      const open = (x: number, y: number) =>
        x < 0 || y < 0 || x >= sc.nx || y >= sc.ny || !sc.occ[y * sc.nx + x] ? 1 : 0;
      for (let k = 0; k < N; k++) {
        if (!n) {
          out.tx[k] = boxX + rand() * boxW;
          out.ty[k] = boxY + boxH / 2;
          out.ghost![k] = 1;
          continue;
        }
        const j = k < n ? k : Math.floor(rand() * n);
        const ix = sc.list[j * 3];
        const iy = sc.list[j * 3 + 1];
        // Spare grains wait unseen until a longer message needs them.
        out.ghost![k] = k < n ? 0 : 1;
        out.ix![k] = ix;
        out.iy![k] = iy;
        out.cov![k] = sc.list[j * 3 + 2];
        out.tx[k] = (ix + 0.5) * gx;
        out.ty[k] = (iy + 0.5) * gy;
        out.edge[k] = (open(ix - 1, iy) + open(ix + 1, iy) + open(ix, iy - 1) + open(ix, iy + 1)) / 4;
      }
      samples[i] = out;
      return out;
    };

    const sample = (i: number): Sample => {
      const hit = samples[i];
      if (hit) return hit;
      if (look) return sampleCells(i);
      // Small type is sampled at double resolution so thin strokes keep their shape.
      const ss = layouts[i].size < 96 ? 2 : 1;
      const ow = Math.max(1, Math.ceil(W * ss));
      const oh = Math.max(1, Math.ceil(H * ss));
      off.width = ow;
      off.height = oh;
      octx.setTransform(ss, 0, 0, ss, 0, 0);
      octx.fillStyle = '#fff';
      paint(octx, layouts[i]);
      octx.setTransform(1, 0, 0, 1, 0, 0);
      const data = octx.getImageData(0, 0, ow, oh).data;
      const g = layouts[i].size * ss < 60 ? 1 : 2;
      const cand: number[] = [];
      for (let y = 0; y < oh; y += g) {
        for (let x = 0; x < ow; x += g) {
          if (data[(y * ow + x) * 4 + 3] > 120) cand.push(y * ow + x);
        }
      }
      const C = cand.length;
      const out: Sample = {
        tx: new Float32Array(N),
        ty: new Float32Array(N),
        edge: new Float32Array(N),
        spacing: 2,
      };
      if (!C) {
        for (let k = 0; k < N; k++) {
          out.tx[k] = boxX + rand() * boxW;
          out.ty[k] = boxY + boxH / 2 + (rand() - 0.5) * 4;
        }
        samples[i] = out;
        return out;
      }
      out.spacing = Math.sqrt((C * g * g) / N) / ss;
      const e = Math.max(2, Math.round(out.spacing * ss * 1.4));
      const solid = (x: number, y: number) =>
        x >= 0 && y >= 0 && x < ow && y < oh && data[(y * ow + x) * 4 + 3] > 120;
      for (let k = 0; k < N; k++) {
        let pick: number;
        if (k < C) {
          const j = k + Math.floor(rand() * (C - k));
          pick = cand[j];
          cand[j] = cand[k];
          cand[k] = pick;
        } else {
          pick = cand[Math.floor(rand() * C)];
        }
        const x = pick % ow;
        const y = (pick - x) / ow;
        let open = 0;
        if (!solid(x - e, y)) open++;
        if (!solid(x + e, y)) open++;
        if (!solid(x, y - e)) open++;
        if (!solid(x, y + e)) open++;
        out.edge[k] = open / 4;
        out.tx[k] = (x + (rand() - 0.5) * g) / ss;
        out.ty[k] = (y + (rand() - 0.5) * g) / ss;
      }
      samples[i] = out;
      return out;
    };

    const aim = (i: number) => {
      const s = sample(i);
      tx.set(s.tx);
      ty.set(s.ty);
      spacingTo = s.spacing;
      if (!look || !s.ix || !s.iy || !s.cov || !s.ghost) {
        for (let k = 0; k < N; k++) hold[k] = grip[k] * 0.68 + (1 - s.edge[k]) * 0.32;
        return;
      }
      ghost.set(s.ghost);
      const word = letters[i] || '.';
      for (let k = 0; k < N; k++) {
        const e = s.edge[k];
        const ix = s.ix[k];
        const iy = s.iy[k];
        // Raster rows let go together, so they slide as rows.
        hold[k] = look.rows ? hash(iy, 7) * 0.62 + grip[k] * 0.24 + (1 - e) * 0.14 : grip[k] * 0.68 + (1 - e) * 0.32;
        if (look.draw === 1) kind[k] = blob(ix, iy, 0.42) > 0.12 ? 1 : 0;
        else if (look.draw === 2) rad[k] = (0.14 + 0.35 * Math.pow(s.cov[k], 0.85)) * gx;
        else if (look.draw === 3) {
          kind[k] =
            light[k] > 0.78
              ? Math.floor(hash(ix, iy) * 6) % 6
              : clamp(Math.floor((blob(ix, iy, 0.5) + 1) * 3.4), 0, 5);
        } else if (look.draw === 4) {
          kind[k] = Math.max(0, uniq.indexOf(word[k % word.length]));
          const h = hash(ix + 11, iy + 3);
          col[k] = h < 0.1 ? 1 : h < 0.2 ? 2 : 0;
        } else if (look.draw === 6) col[k] = blob(ix, iy, 0.3) > 0.08 ? 1 : 0;
      }
    };

    const stagger = (spread: number) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = 0; k < N; k++) {
        const p = tx[k] * dirX + ty[k] * dirY;
        if (p < lo) lo = p;
        if (p > hi) hi = p;
      }
      const span = Math.max(1, hi - lo);
      maxDelay = 0;
      for (let k = 0; k < N; k++) {
        const p = (tx[k] * dirX + ty[k] * dirY - lo) / span;
        const d = (p * 0.8 + light[k] * 0.55) * spread;
        delay[k] = d;
        if (d > maxDelay) maxDelay = d;
      }
    };

    const allocate = (n: number) => {
      N = n;
      px = new Float32Array(n);
      py = new Float32Array(n);
      vx = new Float32Array(n);
      vy = new Float32Array(n);
      tx = new Float32Array(n);
      ty = new Float32Array(n);
      grip = new Float32Array(n);
      hold = new Float32Array(n);
      light = new Float32Array(n);
      size = new Float32Array(n);
      delay = new Float32Array(n);
      away = new Uint8Array(n);
      born = new Float32Array(n).fill(-1);
      aloft = new Float32Array(n);
      gate = new Float32Array(n);
      kind = new Uint8Array(n);
      col = new Uint8Array(n);
      ghost = new Uint8Array(n);
      rad = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        grip[k] = rand();
        light[k] = rand();
        const r = rand();
        size[k] = 0.62 + r * r * 0.9;
      }
    };

    // Every grain waits off-stage and is let in on its own beat, so the word is
    // written by a narrow sweep from upwind while the rest of the frame stays dark.
    const scatterIn = () => {
      away.fill(1);
      stagger(0.5);
      phase = 'settle';
      phaseT = 0;
    };

    const drawCells = (cfg: CellLook) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (fieldCv) ctx.drawImage(fieldCv, 0, 0, W, H);
      const mode = cfg.draw;
      const passes = mode === 6 ? 2 : 1;
      const nch = uniq.length;
      for (let p = 0; p < passes; p++) {
        ctx.fillStyle = p === 1 ? accent : color;
        for (let k = 0; k < N; k++) {
          if (away[k] || ghost[k]) continue;
          if (passes > 1 && col[k] !== p) continue;
          let sc = 1;
          const age = time - born[k];
          if (age < 0.16) sc *= age / 0.16;
          if (aloft[k] > 0) {
            const f = aloft[k] / (0.24 + light[k] * 0.5);
            sc *= 1 - f * f;
          }
          if (sc < 0.06) continue;
          let x = px[k];
          let y = py[k];
          if (cfg.snap) {
            x = tx[k] + Math.round((x - tx[k]) / gx) * gx;
            y = ty[k] + Math.round((y - ty[k]) / gy) * gy;
          }
          if (mode === 1) {
            if (kind[k] && spr[0]) {
              const s = gx * 0.94 * sc;
              ctx.drawImage(spr[0], x - s / 2, y - s / 2, s, s);
            } else {
              const s = gx * 0.82 * sc;
              ctx.fillRect(x - s / 2, y - s / 2, s, s);
            }
          } else if (mode === 2) {
            const s = rad[k] * 2 * sc;
            if (spr[0]) ctx.drawImage(spr[0], x - s / 2, y - s / 2, s, s);
          } else if (mode === 3) {
            const img = spr[kind[k]];
            const s = gx * sc;
            if (img) ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
          } else if (mode === 4) {
            const img = spr[col[k] * nch + kind[k]];
            const w = gx * 1.08 * sc;
            const h = gy * 1.08 * sc;
            if (img) ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
          } else if (mode === 5) {
            // A raster line stays on its row and stretches with speed.
            y = ty[k] + Math.round((y - ty[k]) / gy) * gy;
            const sp = vx[k] < 0 ? -vx[k] : vx[k];
            const w = gx + 0.7 + Math.min(gx * 5, sp * 0.018);
            const h = gy * 0.54 * sc;
            ctx.fillRect(x - w / 2, y - h / 2, w, h);
          } else {
            const s = gx * 0.9 * sc;
            ctx.fillRect(x - s / 2, y - s / 2, s, s);
          }
        }
      }
    };

    const drawDust = () => {
      if (look) {
        drawCells(look);
        return;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = color;
      const third = Math.ceil(N / 3);
      const base = Math.max(0.62, spacing * 0.96);
      for (let b = 0; b < 3; b++) {
        ctx.globalAlpha = ALPHAS[b];
        const end = Math.min(N, (b + 1) * third);
        for (let k = b * third; k < end; k++) {
          if (away[k]) continue;
          let s = Math.max(0.55, size[k] * base);
          const age = time - born[k];
          if (age < 0.16) s *= age / 0.16;
          if (aloft[k] > 0) {
            // A grain thins out the further it is carried, so the plume fades with distance.
            const f = aloft[k] / (0.24 + light[k] * 0.5);
            s *= 1 - f * f;
          }
          if (s < 0.2) continue;
          const ax = vx[k] < 0 ? -vx[k] : vx[k];
          const w = s + (ax > 60 ? Math.min(s * 4, ax * 0.006) : 0);
          ctx.fillRect(px[k] - w / 2, py[k] - s / 2, w, s);
        }
      }
      ctx.globalAlpha = 1;
    };

    const drawFlat = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      if (fieldCv) ctx.drawImage(fieldCv, 0, 0, W, H);
      ctx.fillStyle = color;
      if (look && look.invert) {
        // Knocked-out look: a solid plate with the letters in the ground colour.
        ctx.fillRect(0, plateY, W, plateH);
        ctx.fillStyle = ground;
      }
      if (fadeT < 1 && fadeFrom >= 0 && layouts[fadeFrom]) {
        ctx.globalAlpha = 1 - fadeT;
        paint(ctx, layouts[fadeFrom]);
      }
      ctx.globalAlpha = fadeT < 1 ? fadeT : 1;
      if (layouts[cur]) paint(ctx, layouts[cur]);
      ctx.globalAlpha = 1;
    };

    const rebuild = () => {
      const fw = frame.clientWidth;
      if (fw <= 0) return;
      readStyle();
      stretch = look && look.stretch ? look.stretch(fw) : 1;
      const sameWidth = Math.abs(fw - W) < 0.5;
      boxX = stage.offsetLeft;
      boxW = stage.offsetWidth;
      if (!sameWidth || !layouts.length) {
        const ms = minSize();
        let need = 0;
        for (const t of drawn) {
          const { list, space, widest } = pieces(t);
          const s = Math.min(ms, (boxW / Math.max(1, widest)) * REF);
          const lines = wrap(list, space, (boxW / s) * REF + 0.5);
          need = Math.max(need, (lines.length * leading * s + s * 0.2) * stretch);
        }
        stage.style.minBlockSize = `${Math.ceil(need)}px`;
      }
      const fh = frame.clientHeight;
      if (sameWidth && Math.abs(fh - H) < 0.5 && layouts.length) return;
      W = fw;
      H = fh;
      boxY = stage.offsetTop;
      boxH = stage.offsetHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      layouts = drawn.map((t) => fit(t, (boxH * (look && look.invert ? 0.86 : 1)) / stretch));
      samples = [];
      if (cur >= texts.length) cur = 0;
      let cells = 0;
      if (look) {
        // The plate of the knocked-out look runs edge to edge, from the controls to the far edge of the frame.
        const controls = controlsRef.current;
        const cTop = controls ? controls.offsetTop : H;
        const cBottom = controls ? cTop + controls.offsetHeight : H;
        const above = cTop < boxY;
        plateY = above ? (cBottom + boxY) / 2 : 0;
        plateH = (above ? H : (boxY + boxH + cTop) / 2) - plateY;
        makeSprites();
        cells = build(look);
      }
      if (reduced) {
        drawFlat();
        return;
      }
      const want = look
        ? cells
        : Math.round(clamp((W * H) / (rich ? 12 : 30), rich ? 6000 : 3000, rich ? 36000 : 14000));
      const fresh = want !== N;
      if (fresh) allocate(want);
      aim(cur);
      if (fresh && !started) {
        spacing = spacingTo;
        if (inView) {
          started = true;
          scatterIn();
        }
      } else if (fresh) {
        px.set(tx);
        py.set(ty);
        spacing = spacingTo;
        phase = 'rest';
      } else if (phase === 'rest') {
        delay.fill(0);
        maxDelay = 0;
        phase = 'settle';
        phaseT = 0.5;
      }
      if (started) drawDust();
      ensure();
    };

    const readMic = (dt: number) => {
      const mic = micRef.current;
      if (!mic) return 0;
      mic.analyser.getFloatFrequencyData(mic.bins);
      const hz = mic.audio.sampleRate / mic.analyser.fftSize;
      const lo = Math.max(1, Math.floor(70 / hz));
      const hi = Math.min(mic.bins.length - 1, Math.ceil(650 / hz));
      const top = Math.min(mic.bins.length - 1, Math.ceil(1500 / hz));
      let power = 0;
      let sumDb = 0;
      let sumP = 0;
      for (let i = lo; i <= top; i++) {
        const db = clamp(mic.bins[i], -120, 0);
        const p = Math.pow(10, db / 10);
        if (i <= hi) power += p;
        sumDb += db;
        sumP += p;
      }
      const level = 10 * Math.log10(power / (hi - lo + 1) + 1e-12);
      const n = top - lo + 1;
      // Breath is flat noise; a voice is a few tall harmonics. Flatness near 0 dB means noise.
      const flatness = sumDb / n - 10 * Math.log10(sumP / n + 1e-12);
      const noisy = clamp((flatness + 17) / 8, 0, 1);
      mic.frames++;
      if (mic.frames < 20) {
        mic.floorDb = mic.frames === 1 ? level : mic.floorDb + (level - mic.floorDb) * 0.2;
        return 0;
      }
      const excess = level - mic.floorDb - 9 / sensRef.current;
      const raw = clamp(excess / 20, 0, 1) * noisy;
      if (raw > 0.04) mic.sustained += dt;
      else mic.sustained = 0;
      if (level < mic.floorDb) mic.floorDb += (level - mic.floorDb) * 0.12;
      else if (raw <= 0.04) mic.floorDb += (level - mic.floorDb) * 0.004;
      const target = mic.sustained >= 0.15 ? raw : 0;
      mic.strength += (target - mic.strength) * (target > mic.strength ? 0.3 : 0.1);
      if (mic.strength < 0.004) mic.strength = 0;
      return mic.strength;
    };

    const advance = () => {
      const n = texts.length;
      cur = (cur + 1) % n;
      setIndex(cur);
    };

    const canAdvance = () => texts.length < 2 || loopRef.current || cur < texts.length - 1;

    const frameStep = (now: number) => {
      raf = 0;
      if (disposed) return;
      const dt = last ? clamp((now - last) / 1000, 0.001, 0.034) : 0.016;
      last = now;
      time += dt;

      if (holding) {
        heldT += dt;
        holdS = Math.min(1, 0.3 + (heldT / 0.85) * 0.7);
      } else {
        heldT = 0;
        holdS *= Math.exp(-dt * 7);
        if (holdS < 0.004) holdS = 0;
      }
      if (autoT > 0) {
        autoT -= dt;
        autoS = 1;
      } else {
        autoS *= Math.exp(-dt * 5);
        if (autoS < 0.004) autoS = 0;
      }
      gustS *= Math.exp(-dt * 2.6);
      if (gustS < 0.004) gustS = 0;
      const micS = readMic(dt);
      /* The button shows only what the visitor does to the button (or the mic):
         a pointer gust over the letters moves the grains, not the button. */
      const S = Math.min(1, Math.max(holdS, autoS, micS));
      const meter = meterRef.current;
      if (meter) {
        meter.style.transform = `scaleX(${S.toFixed(3)})`;
        // Some looks shape the button itself with blow strength.
        if (meter.parentElement) meter.parentElement.style.setProperty('--s', S.toFixed(3));
      }

      if (swipeT > 0) swipeT -= dt;
      else {
        wantX = rtl ? -d0x : d0x;
        wantY = d0y;
      }
      const turn = Math.min(1, dt * 9);
      dirX += (wantX - dirX) * turn;
      dirY += (wantY - dirY) * turn;
      const dl = Math.hypot(dirX, dirY) || 1;
      dirX /= dl;
      dirY /= dl;

      const open = canAdvance();
      const ready = phase === 'rest' || (phase === 'settle' && phaseT > maxDelay + 0.7);
      if (ready || reduced) {
        if (S > 0.5) release += (S - 0.5) * 2.3 * dt;
        else release = Math.max(0, release - dt * 0.5);
        if (!open) release = Math.min(release, 0.42);
      }

      if (reduced) {
        if (fadeT < 1) fadeT = Math.min(1, fadeT + dt / 0.45);
        if (release >= 0.6 && fadeT >= 1) {
          fadeFrom = cur;
          advance();
          fadeT = 0;
          release = 0;
        }
        drawFlat();
        if (fadeT < 1 || S > 0 || release > 0 || micRef.current) ensure();
        else last = 0;
        return;
      }

      phaseT += dt;
      if (ready && release >= 0.6) {
        // The wind front crosses the word from the upwind side: each grain lets go as it passes.
        let lo = Infinity;
        let hi = -Infinity;
        for (let k = 0; k < N; k++) {
          const p = tx[k] * dirX + ty[k] * dirY;
          if (p < lo) lo = p;
          if (p > hi) hi = p;
        }
        const span = Math.max(1, hi - lo);
        for (let k = 0; k < N; k++) {
          gate[k] = ((tx[k] * dirX + ty[k] * dirY - lo) / span) * 0.62 + hold[k] * 0.16;
        }
        advance();
        phase = 'storm';
        phaseT = 0;
        release = 0;
      } else if (phase === 'storm' && phaseT > 1.05) {
        aim(cur);
        stagger(0.8);
        phase = 'settle';
        phaseT = 0;
      } else if (phase === 'settle' && phaseT > maxDelay + 1.9) {
        phase = 'rest';
        release = 0;
      }

      spacing += (spacingTo - spacing) * Math.min(1, dt * 3);

      const A = clamp(W * 2.3, 900, 3400);
      const T = A * 0.5;
      const freeS = phase === 'storm' ? Math.max(S, 0.8) : Math.max(S, 0.45);
      const reach = clamp(W / 1280, 0.45, 1);
      const cut = release * 1.25;
      const drag = Math.exp(-dt * 1.7);
      const k1 = 6.5 / Math.max(240, H);
      const k2 = 4.2 / Math.max(240, W);
      const ptrOn = ptrT > 0;
      if (ptrOn) ptrT -= dt;
      else {
        ptrVX = 0;
        ptrVY = 0;
      }
      const R = clamp(W * 0.075, 46, 120);
      const R2 = R * R;
      const margin = 60;
      let energy = 0;
      const ex = look && look.enter ? look.enter[0] : dirX;
      const ey = look && look.enter ? look.enter[1] : dirY;
      const scoop = look && look.enter ? 0 : 1;

      for (let k = 0; k < N; k++) {
        const free =
          (phase === 'storm' && phaseT > gate[k]) ||
          (phase === 'settle' && phaseT < delay[k]) ||
          (ready && hold[k] < cut);
        if (away[k]) {
          if (free) continue;
          // Back on stage: enter a short way upwind of home, already moving with the wind.
          const dist = (70 + light[k] * 230) * reach;
          const side = (grip[k] - 0.5) * dist * 0.5;
          px[k] = tx[k] - ex * dist - ey * side;
          py[k] = ty[k] - ey * dist + ex * side + dist * 0.16 * scoop;
          vx[k] = ex * dist * 3.2;
          vy[k] = ey * dist * 3.2 - dist * 0.5 * scoop;
          away[k] = 0;
          born[k] = time;
        }
        let x = px[k];
        let y = py[k];
        let ux = vx[k];
        let uy = vy[k];
        let ax = 0;
        let ay = 0;
        let push = 0;
        if (free) {
          push = freeS * (0.55 + light[k]);
          aloft[k] += dt;
        } else {
          aloft[k] = 0;
          const ramp = phase === 'settle' ? clamp((phaseT - delay[k]) / 0.55, 0, 1) : 1;
          const K = 72 * (0.12 + 0.88 * ramp);
          ax = K * (tx[k] - x) - 10.5 * ux;
          ay = K * (ty[k] - y) - 10.5 * uy;
          const lift = S * 1.25 - hold[k];
          if (lift > 0) push = lift * 0.9;
        }
        if (push > 0) {
          const ph = light[k] * 6.283;
          const n1 = Math.sin(y * k1 + time * 1.9 + ph) + Math.sin((x + y) * k2 - time * 1.1);
          const n2 = Math.cos(x * k2 * 1.6 - time * 1.4 + ph) + Math.sin((x - y) * k1 * 0.6 + time * 2.3);
          ax += (dirX * A + n1 * T * 0.5) * push;
          ay += (dirY * A + n2 * T * (free ? 0.16 : 1)) * push;
          if (free) {
            ax += liftX * A * push;
            ay += liftY * A * push;
          }
        }
        if (ptrOn) {
          const dx = x - ptrX;
          const dy = y - ptrY;
          const d2 = dx * dx + dy * dy;
          if (d2 < R2) {
            const f = 1 - d2 / R2;
            const ff = f * f * 4.5 * (0.5 + light[k]);
            ax += ptrVX * ff;
            ay += ptrVY * ff;
          }
        }
        ux += ax * dt;
        uy += ay * dt;
        if (free) {
          ux *= drag;
          uy *= drag;
        }
        x += ux * dt;
        y += uy * dt;
        if (
          free &&
          (aloft[k] > 0.24 + light[k] * 0.5 || x > W + margin || x < -margin || y > H + margin || y < -margin)
        ) {
          // Blown clear of the frame: park it until it is needed again.
          away[k] = 1;
          aloft[k] = 0;
          vx[k] = 0;
          vy[k] = 0;
          continue;
        }
        if (!(x === x) || !(y === y)) {
          x = tx[k];
          y = ty[k];
          ux = 0;
          uy = 0;
        }
        px[k] = x;
        py[k] = y;
        vx[k] = ux;
        vy[k] = uy;
        const m = (ux < 0 ? -ux : ux) + (uy < 0 ? -uy : uy) + (free ? 50 : 0);
        if (m > energy) energy = m;
      }

      const calm =
        phase === 'rest' && S === 0 && release === 0 && !ptrOn && energy < 1.2 && !micRef.current &&
        Math.abs(spacingTo - spacing) < 0.01;
      if (calm) {
        px.set(tx);
        py.set(ty);
        vx.fill(0);
        vy.fill(0);
        drawDust();
        last = 0;
        return;
      }
      drawDust();
      ensure();
    };

    function ensure() {
      if (!raf && inView && !disposed) raf = requestAnimationFrame(frameStep);
    }

    const onMove = (ev: PointerEvent) => {
      const controls = controlsRef.current;
      if (controls && ev.target instanceof Node && controls.contains(ev.target)) return;
      const rect = frame.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      const now = ev.timeStamp;
      const gap = now - ptrLastAt;
      if (gap > 0 && gap < 120) {
        const ivx = clamp(((x - ptrLastX) / gap) * 1000, -1800, 1800);
        const ivy = clamp(((y - ptrLastY) / gap) * 1000, -1800, 1800);
        ptrVX += (ivx - ptrVX) * 0.45;
        ptrVY += (ivy - ptrVY) * 0.45;
        const speed = Math.hypot(ptrVX, ptrVY);
        const limit = clamp(W * 1.05, 620, 1250) / sensRef.current;
        if (speed > limit && now - gustAt > 260) {
          gustAt = now;
          const over = clamp((speed / limit - 1) / 0.6, 0, 1);
          gustS = Math.max(gustS, 0.62 + over * 0.38);
          wantX = ptrVX / speed;
          wantY = ptrVY / speed;
          swipeT = 1.6;
          if (phase !== 'storm' || reduced) release += 0.2 + over * 0.3;
        }
      }
      ptrX = x;
      ptrY = y;
      ptrLastX = x;
      ptrLastY = y;
      ptrLastAt = now;
      ptrT = 0.16;
      ensure();
    };

    engineRef.current = {
      hold: (on) => {
        holding = on;
        ensure();
      },
      gust: () => {
        autoT = 0.75;
        ensure();
      },
      wake: ensure,
    };

    const ro = new ResizeObserver(() => rebuild());
    ro.observe(frame);
    if (controlsRef.current) ro.observe(controlsRef.current);

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        inView = entry.isIntersecting;
        window.clearTimeout(offTimer);
        if (inView) {
          last = 0;
          if (!started && N && !reduced) {
            started = true;
            scatterIn();
          }
          ensure();
        } else {
          holding = false;
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          offTimer = window.setTimeout(() => {
            if (micRef.current) {
              stopMic();
              setMicState('idle');
            }
          }, 20000);
        }
      },
      { threshold: 0.05 },
    );
    io.observe(frame);

    frame.addEventListener('pointermove', onMove);
    rebuild();
    const fonts = document.fonts;
    if (fonts && fonts.load) {
      const loads = [fonts.load(`${weight} 64px ${family}`)];
      if (look && look.draw === 4) loads.push(fonts.load(`600 44px ${mono}`));
      Promise.all(loads)
        .then(() => {
          if (disposed) return;
          fontGen++;
          layouts = [];
          rebuild();
        })
        .catch(() => undefined);
    }

    return () => {
      disposed = true;
      engineRef.current = null;
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(offTimer);
      ro.disconnect();
      io.disconnect();
      frame.removeEventListener('pointermove', onMove);
      stage.style.minBlockSize = '';
    };
    // texts is derived from textsKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textsKey, particleDensity, preset, reduced, stopMic]);

  useEffect(() => {
    setIndex(0);
  }, [textsKey]);

  const holdOn = () => engineRef.current?.hold(true);
  const holdOff = () => engineRef.current?.hold(false);

  const onPointerDown = (ev: ReactPointerEvent<HTMLButtonElement>) => {
    if (ev.button !== 0) return;
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId);
    } catch {
      /* capture is a nicety */
    }
    holdOn();
  };
  const onKeyDown = (ev: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (ev.key !== ' ' && ev.key !== 'Enter') return;
    ev.preventDefault();
    if (ev.repeat || keyHeldRef.current) return;
    keyHeldRef.current = true;
    holdOn();
  };
  const onKeyUp = (ev: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (ev.key !== ' ' && ev.key !== 'Enter') return;
    ev.preventDefault();
    keyHeldRef.current = false;
    holdOff();
  };
  const onBlur = () => {
    keyHeldRef.current = false;
    holdOff();
  };
  const onClick = (ev: ReactMouseEvent<HTMLButtonElement>) => {
    // A click with no press behind it comes from assistive tech: give it one full gust.
    if (ev.detail === 0) engineRef.current?.gust();
  };

  const suffix = SUFFIX[preset] ?? '';
  const cx = (name: string, extra?: string) =>
    [styles[name], suffix ? styles[name + suffix] : '', extra].filter(Boolean).join(' ');

  const micOn = micState === 'on';
  const micGone = micState === 'denied';

  return (
    <div className={cx('root', className)}>
      <div ref={frameRef} className={cx('frame')}>
        <canvas ref={canvasRef} className={cx('canvas')} aria-hidden="true" />
        <div ref={stageRef} className={cx('stage')} aria-live="polite" aria-atomic="true">
          <h2 ref={headingRef} className={cx('heading')}>
            {texts[shown]}
          </h2>
        </div>
        <div ref={controlsRef} className={cx('controls')}>
          <button
            type="button"
            className={cx('hold')}
            aria-description={HOLD_HELP}
            onPointerDown={onPointerDown}
            onPointerUp={holdOff}
            onPointerCancel={holdOff}
            onLostPointerCapture={holdOff}
            onKeyDown={onKeyDown}
            onKeyUp={onKeyUp}
            onBlur={onBlur}
            onClick={onClick}
            onContextMenu={(ev) => ev.preventDefault()}
          >
            <span ref={meterRef} className={cx('meter')} aria-hidden="true" />
            <svg className={cx('icon')} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M2 8.5h11.5a3 3 0 1 0-3-3M2 12.5h17a3 3 0 1 1-3 3M2 16.5h8.5a2.5 2.5 0 1 1-2.5 2.5" />
            </svg>
            <span className={cx('holdLabel')}>{holdLabel}</span>
          </button>
          {!micGone && (
            <button
              type="button"
              className={cx('mic')}
              aria-pressed={micOn}
              aria-busy={micState === 'requesting'}
              onClick={toggleMic}
            >
              <span className={micOn ? styles.dotOn : styles.dot} aria-hidden="true" />
              <span className={cx('micLabel')}>{micOn ? micOnLabel : micLabel}</span>
            </button>
          )}
          <p className={cx('note')} role="status">
            {micGone ? micDeniedLabel : ''}
          </p>
          {count > 1 && (
            <p className={cx('count')} aria-hidden="true">
              {pad2(shown + 1)} / {pad2(count)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
