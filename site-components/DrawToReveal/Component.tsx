import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export type DrawToRevealShapeName = 'circle' | 'heart' | 'check';

/** One drawable shape and what it reveals. */
export interface DrawToRevealShape {
  /** Which shape the visitor draws to trigger this entry. */
  shape: DrawToRevealShapeName;
  /** The action name shown on the shape's button. */
  label?: string;
  /** Headline shown once the shape is recognised. */
  revealTitle?: string;
  /** Supporting text under the headline. */
  revealText?: string;
  /** Text of the link in the revealed panel. */
  linkLabel?: string;
  /** Where the link goes. */
  linkUrl?: string;
}

export interface DrawToRevealProps {
  /** The large line that invites the visitor to draw. */
  prompt?: string;
  /** What each shape reveals. One entry per shape; the first entry for a shape wins. */
  shapes?: DrawToRevealShape[];
  /** Label of the button that returns to the blank pad. */
  retryLabel?: string;
  /** Shown briefly when a drawing is not recognised. */
  missLabel?: string;
  /** How closely a drawing has to match a shape. */
  strictness?: 'forgiving' | 'normal' | 'strict';
  className?: string;
}

const DEFAULT_SHAPES: DrawToRevealShape[] = [
  {
    shape: 'circle',
    label: 'See the menu',
    revealTitle: 'Tonight, five courses.',
    revealText:
      'Written this morning around what came off the boats: grilled turbot, brown butter, the first blood oranges of the winter.',
    linkLabel: 'Read the full menu',
    linkUrl: '#menu',
  },
  {
    shape: 'heart',
    label: 'Save for later',
    revealTitle: 'Saved for later.',
    revealText: 'We will hold this evening on your list and send one reminder the day before the book opens.',
    linkLabel: 'Open your saved list',
    linkUrl: '#saved',
  },
  {
    shape: 'check',
    label: 'RSVP yes',
    revealTitle: 'You are on the list.',
    revealText: 'A place for two is held under your name. Doors open at seven; the first course leaves the kitchen at half past.',
    linkLabel: 'Add it to your calendar',
    linkUrl: '#calendar',
  },
];

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

interface Pt {
  x: number;
  y: number;
}

const TAU = Math.PI * 2;
/** Points used by the matcher. */
const MATCH_N = 64;
/** Points used by the morph. */
const MORPH_N = 96;

const CHECK_A: Pt = { x: -0.5, y: 0.02 };
const CHECK_B: Pt = { x: -0.16, y: 0.36 };
const CHECK_C: Pt = { x: 0.5, y: -0.36 };
/** Half thickness of the flooded check mark, as a share of its size. */
const CHECK_HALF = 0.09;

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function pathLength(pts: Pt[]) {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
  return total;
}

/** Resample a path to n points spaced evenly along its length, carrying a width per point. */
function resampleWithWidths(pts: Pt[], widths: number[], n: number) {
  const total = pathLength(pts);
  const outP: Pt[] = [{ x: pts[0].x, y: pts[0].y }];
  const outW: number[] = [widths[0]];
  if (total > 0) {
    const step = total / (n - 1);
    let acc = 0;
    let prev = pts[0];
    let prevW = widths[0];
    let i = 1;
    while (i < pts.length && outP.length < n) {
      const cur = pts[i];
      const d = dist(prev, cur);
      if (d > 0 && acc + d >= step) {
        const t = (step - acc) / d;
        const q = { x: prev.x + (cur.x - prev.x) * t, y: prev.y + (cur.y - prev.y) * t };
        const qw = prevW + (widths[i] - prevW) * t;
        outP.push(q);
        outW.push(qw);
        prev = q;
        prevW = qw;
        acc = 0;
      } else {
        acc += d;
        prev = cur;
        prevW = widths[i];
        i++;
      }
    }
  }
  const last = pts[pts.length - 1];
  const lastW = widths[widths.length - 1];
  while (outP.length < n) {
    outP.push({ x: last.x, y: last.y });
    outW.push(lastW);
  }
  return { pts: outP, widths: outW };
}

function resample(pts: Pt[], n: number) {
  return resampleWithWidths(
    pts,
    pts.map(() => 0),
    n,
  ).pts;
}

function bounds(pts: Pt[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

/** Scale to a unit square and move the centroid to the origin. */
function normalise(pts: Pt[]) {
  const b = bounds(pts);
  const sx = 1 / Math.max(b.w, 1e-6);
  const sy = 1 / Math.max(b.h, 1e-6);
  let cx = 0;
  let cy = 0;
  const scaled = pts.map((p) => {
    const q = { x: (p.x - b.minX) * sx, y: (p.y - b.minY) * sy };
    cx += q.x;
    cy += q.y;
    return q;
  });
  cx /= pts.length;
  cy /= pts.length;
  return scaled.map((p) => ({ x: p.x - cx, y: p.y - cy }));
}

function rotateAbout(pts: Pt[], angle: number) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return pts.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
}

function heartAt(t: number): Pt {
  const s = Math.sin(t);
  const x = 16 * s * s * s;
  const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
  return { x: x / 32, y: (y - 2.55) / 32 };
}

/**
 * The perfect shape in unit coordinates (about 1 wide, centred on 0,0).
 * circle: variant 0 clockwise, 1 anticlockwise.
 * heart: 0/1 start at the top dip, 2/3 start at the bottom tip; odd runs the other way.
 * check: even variants short leg first, odd drawn backwards.
 */
function unitShape(shape: DrawToRevealShapeName, variant: number, startAngle = -Math.PI / 2): Pt[] {
  const out: Pt[] = [];
  if (shape === 'circle') {
    const dir = variant === 0 ? 1 : -1;
    for (let i = 0; i <= 120; i++) {
      const a = startAngle + (dir * TAU * i) / 120;
      out.push({ x: Math.cos(a) * 0.5, y: Math.sin(a) * 0.5 });
    }
    return out;
  }
  if (shape === 'heart') {
    const t0 = variant < 2 ? 0 : Math.PI;
    const dir = variant % 2 === 0 ? 1 : -1;
    for (let i = 0; i <= 160; i++) out.push(heartAt(t0 + (dir * TAU * i) / 160));
    return out;
  }
  return variant % 2 === 0 ? [CHECK_A, CHECK_B, CHECK_C] : [CHECK_C, CHECK_B, CHECK_A];
}

/** People draw check marks with very different leg lengths, so the matcher knows three proportions. */
const CHECK_BUILDS: Pt[][] = [
  [CHECK_A, CHECK_B, CHECK_C],
  [{ x: -0.5, y: 0.14 }, { x: -0.24, y: 0.36 }, CHECK_C],
  [{ x: -0.5, y: -0.14 }, { x: -0.08, y: 0.36 }, CHECK_C],
];

function matchShape(shape: DrawToRevealShapeName, variant: number): Pt[] {
  if (shape !== 'check') return unitShape(shape, variant);
  const build = CHECK_BUILDS[Math.floor(variant / 2)];
  return variant % 2 === 0 ? build : build.slice().reverse();
}

const VARIANTS: Record<DrawToRevealShapeName, number> = { circle: 2, heart: 4, check: 6 };

interface Template {
  shape: DrawToRevealShapeName;
  variant: number;
  pts: Pt[];
}

const TEMPLATES: Template[] = (['circle', 'heart', 'check'] as DrawToRevealShapeName[]).flatMap((shape) =>
  Array.from({ length: VARIANTS[shape] }, (_, variant) => ({
    shape,
    variant,
    pts: normalise(resample(matchShape(shape, variant), MATCH_N)),
  })),
);

function meanDistance(a: Pt[], b: Pt[], shift = 0) {
  const n = a.length;
  let d = 0;
  for (let i = 0; i < n; i++) d += dist(a[i], b[(i + shift) % n]);
  return d / n;
}

const LIMITS = {
  forgiving: { score: 0.115, gap: 0.45, legs: 1.3 },
  normal: { score: 0.09, gap: 0.34, legs: 1.2 },
  strict: { score: 0.066, gap: 0.22, legs: 1.12 },
} as const;

interface Match {
  shape: DrawToRevealShapeName;
  variant: number;
  error: number;
}

/**
 * Template matcher in the spirit of the "$1" recogniser: resample, scale, translate, then take the
 * mean point-to-point distance against each template in both drawing directions. The circle is
 * tested at every start point (which is the same as every rotation); heart and check get a small
 * rotation tolerance.
 */
function recognise(raw: Pt[], allowed: DrawToRevealShapeName[], strictness: keyof typeof LIMITS): Match | null {
  const limit = LIMITS[strictness] ?? LIMITS.normal;
  const pts = resample(raw, MATCH_N);
  const b = bounds(pts);
  const diag = Math.hypot(b.w, b.h);
  if (diag < 1) return null;
  if (Math.min(b.w, b.h) / Math.max(b.w, b.h) < 0.22) return null;
  const gap = dist(pts[0], pts[pts.length - 1]) / diag;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const centred = pts.map((p) => ({ x: p.x - cx, y: p.y - cy }));
  const flat = normalise(pts);
  const tilted = [-24, -16, -8, 8, 16, 24].map((deg) => normalise(rotateAbout(centred, (deg * Math.PI) / 180)));
  /* A loop usually runs a little past its own start; cut the overlap before comparing. */
  let cut = MATCH_N - 1;
  for (let i = Math.floor(MATCH_N * 0.72); i < MATCH_N; i++) {
    if (dist(pts[i], pts[0]) < dist(pts[cut], pts[0])) cut = i;
  }
  const loop = cut < MATCH_N - 1 ? resample(pts.slice(0, cut + 1), MATCH_N) : pts;
  const lb = bounds(loop);
  const loopCentred = loop.map((p) => ({ x: p.x - (lb.minX + lb.maxX) / 2, y: p.y - (lb.minY + lb.maxY) / 2 }));
  const loopGap = dist(loop[0], loop[MATCH_N - 1]) / diag;
  const loopFlat = normalise(loop);
  const loopTilted = [-24, -16, -8, 8, 16, 24].map((deg) => normalise(rotateAbout(loopCentred, (deg * Math.PI) / 180)));

  /* A check mark is two fairly straight legs: compare the drawn length with the two-leg shortcut. */
  const first = pts[0];
  const end = pts[MATCH_N - 1];
  const chord = dist(first, end) || 1;
  let corner = first;
  let reach = 0;
  for (const p of pts) {
    const off = Math.abs((end.x - first.x) * (first.y - p.y) - (first.x - p.x) * (end.y - first.y)) / chord;
    if (off > reach) {
      reach = off;
      corner = p;
    }
  }
  const twoLegs = pathLength(pts) / (dist(first, corner) + dist(corner, end) || 1) <= limit.legs;

  let best: Match | null = null;
  for (const tpl of TEMPLATES) {
    if (!allowed.includes(tpl.shape)) continue;
    if (tpl.shape === 'check' ? gap < 0.3 || !twoLegs : loopGap > limit.gap) continue;
    let error = Infinity;
    if (tpl.shape === 'circle') {
      for (let shift = 0; shift < MATCH_N; shift += 2) error = Math.min(error, meanDistance(loopFlat, tpl.pts, shift));
    } else {
      const straight = tpl.shape === 'heart' ? loopFlat : flat;
      error = meanDistance(straight, tpl.pts);
      for (const cand of tpl.shape === 'heart' ? loopTilted : tilted) {
        error = Math.min(error, meanDistance(cand, tpl.pts) + 0.004);
      }
    }
    if (!best || error < best.error) best = { shape: tpl.shape, variant: tpl.variant, error };
  }
  return best && best.error <= limit.score ? best : null;
}

/** Outline of a thick check mark with round ends and a round corner. */
function checkOutline(a: Pt, b: Pt, c: Pt, half: number): Pt[] {
  const out: Pt[] = [];
  const a1 = Math.atan2(b.y - a.y, b.x - a.x);
  const a2 = Math.atan2(c.y - b.y, c.x - b.x);
  let turn = a2 - a1;
  while (turn > Math.PI) turn -= TAU;
  while (turn < -Math.PI) turn += TAU;
  const arc = (o: Pt, from: number, to: number, steps: number) => {
    for (let i = 0; i <= steps; i++) {
      const t = from + ((to - from) * i) / steps;
      out.push({ x: o.x + Math.cos(t) * half, y: o.y + Math.sin(t) * half });
    }
  };
  arc(a, a1 + Math.PI / 2, a1 + (3 * Math.PI) / 2, 10);
  arc(b, a1 - Math.PI / 2, a1 - Math.PI / 2 + turn, 8);
  arc(c, a2 - Math.PI / 2, a2 + Math.PI / 2, 10);
  arc(b, a2 + Math.PI / 2, a2 + Math.PI / 2 - turn, 8);
  return out;
}

const place = (p: Pt, centre: Pt, size: number): Pt => ({ x: centre.x + p.x * size, y: centre.y + p.y * size });

const HEART_PATH =
  unitShape('heart', 0)
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(3)} ${p.y.toFixed(3)}`)
    .join('') + 'Z';
const CHECK_PATH = `M${CHECK_A.x} ${CHECK_A.y}L${CHECK_B.x} ${CHECK_B.y}L${CHECK_C.x} ${CHECK_C.y}`;
const CIRCLE_PATH = 'M0 -0.5A0.5 0.5 0 1 1 0 0.5A0.5 0.5 0 1 1 0 -0.5Z';
const GLYPH_PATH: Record<DrawToRevealShapeName, string> = {
  circle: CIRCLE_PATH,
  heart: HEART_PATH,
  check: CHECK_PATH,
};
const SHAPE_WORD: Record<DrawToRevealShapeName, string> = { circle: 'Circle', heart: 'Heart', check: 'Check mark' };

function Glyph({ shape, className, delay }: { shape: DrawToRevealShapeName; className: string; delay?: number }) {
  return (
    <svg
      className={className}
      style={delay ? { animationDelay: `${delay}ms` } : undefined}
      viewBox="-0.64 -0.64 1.28 1.28"
      aria-hidden="true"
      focusable="false"
    >
      <path d={GLYPH_PATH[shape]} pathLength={1} />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Ink                                                                 */
/* ------------------------------------------------------------------ */

function strokePass(ctx: CanvasRenderingContext2D, pts: Pt[], widths: number[], count: number, inset: number) {
  if (count < 1) return;
  if (count === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, Math.max(0.5, (widths[0] - inset) / 2), 0, TAU);
    ctx.fill();
    return;
  }
  let fromX = pts[0].x;
  let fromY = pts[0].y;
  for (let i = 1; i < count; i++) {
    const p = pts[i];
    const last = i === count - 1;
    const toX = last ? p.x : (p.x + pts[i + 1].x) / 2;
    const toY = last ? p.y : (p.y + pts[i + 1].y) / 2;
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.quadraticCurveTo(p.x, p.y, toX, toY);
    ctx.lineWidth = Math.max(0.6, widths[i] - inset);
    ctx.stroke();
    fromX = toX;
    fromY = toY;
  }
}

/** Darker rim for the wet edge, derived from the ink colour. */
function rimOf(ctx: CanvasRenderingContext2D, ink: string) {
  ctx.fillStyle = ink;
  const hex = String(ctx.fillStyle);
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return ink;
  const part = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.8);
  return `rgb(${part(1)}, ${part(3)}, ${part(5)})`;
}

type Stage = 'pad' | 'resolving' | 'expanding' | 'revealed' | 'closing';

interface Sim {
  kind: 'none' | 'live' | 'auto' | 'morph' | 'expand' | 'miss' | 'close';
  el: number;
  pts: Pt[];
  widths: number[];
  lastT: number;
  /* morph */
  from: Pt[];
  to: Pt[];
  fromW: number[];
  prog: number[];
  vel: number[];
  shape: DrawToRevealShapeName;
  centre: Pt;
  size: number;
  poly: Pt[];
  pivot: Pt;
  index: number;
  /* expand */
  p: number;
  pv: number;
  s0: number;
  sMax: number;
  /* close */
  origin: Pt;
  radius: number;
}

const blankSim = (): Sim => ({
  kind: 'none',
  el: 0,
  pts: [],
  widths: [],
  lastT: 0,
  from: [],
  to: [],
  fromW: [],
  prog: [],
  vel: [],
  shape: 'circle',
  centre: { x: 0, y: 0 },
  size: 0,
  poly: [],
  pivot: { x: 0, y: 0 },
  index: 0,
  p: 0,
  pv: 0,
  s0: 1,
  sMax: 1,
  origin: { x: 0, y: 0 },
  radius: 0,
});

const AUTO_MS = 760;
const FLOOD_AT = 380;
const FLOOD_MS = 420;
const MISS_MS = 1000;
const CLOSE_MS = 560;

export default function DrawToReveal({
  prompt = 'Draw a circle, a heart or a check.',
  shapes = DEFAULT_SHAPES,
  retryLabel = 'Draw again',
  missLabel = 'That one got away. Try a circle, a heart or a check.',
  strictness = 'normal',
  className,
}: DrawToRevealProps) {
  const entries = useMemo(() => {
    const seen = new Set<string>();
    const list = (Array.isArray(shapes) ? shapes : []).filter((entry) => {
      if (!entry || !(entry.shape in VARIANTS) || seen.has(entry.shape)) return false;
      seen.add(entry.shape);
      return true;
    });
    return list.length ? list : DEFAULT_SHAPES;
  }, [shapes]);

  const [stage, setStage] = useState<Stage>('pad');
  const [active, setActive] = useState<number | null>(null);
  const [inked, setInked] = useState(false);
  const [missCount, setMissCount] = useState(0);
  const [missOn, setMissOn] = useState(false);
  const [announce, setAnnounce] = useState('');

  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const promptRef = useRef<HTMLParagraphElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const sim = useRef<Sim>(blankSim());
  const stageRef = useRef<Stage>('pad');
  const entriesRef = useRef(entries);
  const strictRef = useRef(strictness);
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const colours = useRef({ ink: '#eb3b0f', rim: '#bc2f0c' });
  const rafRef = useRef(0);
  const frameTime = useRef(0);
  const inView = useRef(true);
  const reduced = useRef(false);
  const viaButton = useRef(false);
  const focusBack = useRef<number | null>(null);
  const missTimer = useRef(0);
  const pointerId = useRef<number | null>(null);
  const origin = useRef({ x: 0, y: 0 });

  entriesRef.current = entries;
  strictRef.current = strictness;

  const goStage = useCallback((next: Stage) => {
    stageRef.current = next;
    setStage(next);
  }, []);

  const clearCanvas = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, sizeRef.current.w, sizeRef.current.h);
  }, []);

  const baseWidth = () => clamp(sizeRef.current.w * 0.011, 6, 12);

  const paintStroke = useCallback((pts: Pt[], widths: number[], count: number) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = colours.current.rim;
    ctx.fillStyle = colours.current.rim;
    strokePass(ctx, pts, widths, count, 0);
    ctx.strokeStyle = colours.current.ink;
    ctx.fillStyle = colours.current.ink;
    strokePass(ctx, pts, widths, count, 1.8);
  }, []);

  const finishReveal = useCallback(
    (index: number) => {
      const entry = entriesRef.current[index];
      const panel = panelRef.current;
      if (panel) panel.style.clipPath = '';
      sim.current.kind = 'none';
      clearCanvas();
      setAnnounce(entry ? entry.revealTitle || entry.label || '' : '');
      goStage('revealed');
    },
    [clearCanvas, goStage],
  );

  const tick = useCallback(
    (now: number) => {
      rafRef.current = 0;
      const s = sim.current;
      const dt = Math.min(34, Math.max(0, now - frameTime.current));
      frameTime.current = now;
      if (s.kind === 'none' || !inView.current) return;
      s.el += dt;
      const { w, h } = sizeRef.current;
      const ctx = canvasRef.current?.getContext('2d');
      const uniform = baseWidth() * 0.85;

      if (s.kind === 'live') {
        clearCanvas();
        paintStroke(s.pts, s.widths, s.pts.length);
      } else if (s.kind === 'auto') {
        const u = easeInOut(clamp(s.el / AUTO_MS, 0, 1));
        clearCanvas();
        paintStroke(s.from, s.fromW, Math.max(1, Math.round(u * s.from.length)));
        if (s.el >= AUTO_MS) {
          s.kind = 'morph';
          s.el = 0;
        }
      } else if (s.kind === 'morph') {
        const n = s.from.length;
        const widthMix = easeInOut(clamp(s.el / 320, 0, 1));
        const sub = dt / 2000;
        for (let i = 0; i < n; i++) {
          if (s.el < (i / n) * 150) {
            s.pts[i] = s.from[i];
            s.widths[i] = s.fromW[i];
            continue;
          }
          for (let k = 0; k < 2; k++) {
            const acc = 210 * (1 - s.prog[i]) - 17 * s.vel[i];
            s.vel[i] += acc * sub;
            s.prog[i] += s.vel[i] * sub;
          }
          const p = clamp(s.prog[i], -0.5, 1.6);
          s.pts[i] = {
            x: s.from[i].x + (s.to[i].x - s.from[i].x) * p,
            y: s.from[i].y + (s.to[i].y - s.from[i].y) * p,
          };
          s.widths[i] = s.fromW[i] + (uniform - s.fromW[i]) * widthMix;
        }
        clearCanvas();
        paintStroke(s.pts, s.widths, n);
        const q = easeInOut(clamp((s.el - FLOOD_AT) / FLOOD_MS, 0, 1));
        if (ctx && q > 0) {
          ctx.fillStyle = colours.current.ink;
          ctx.beginPath();
          if (s.shape === 'check') {
            const half = uniform / 2 + (s.size * CHECK_HALF - uniform / 2) * q;
            const outline = checkOutline(
              place(CHECK_A, s.centre, s.size),
              place(CHECK_B, s.centre, s.size),
              place(CHECK_C, s.centre, s.size),
              half,
            );
            outline.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
            ctx.closePath();
            ctx.fill();
          } else {
            s.poly.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
            ctx.closePath();
            const inner = 1 - q;
            if (inner > 0.004) {
              s.poly.forEach((pt, i) => {
                const x = s.pivot.x + (pt.x - s.pivot.x) * inner;
                const y = s.pivot.y + (pt.y - s.pivot.y) * inner;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              });
              ctx.closePath();
            }
            ctx.fill('evenodd');
          }
        }
        if (s.el >= FLOOD_AT + FLOOD_MS) {
          let inner = Infinity;
          for (const pt of s.poly) inner = Math.min(inner, dist(pt, s.pivot));
          const far = Math.max(
            dist(s.pivot, { x: 0, y: 0 }),
            dist(s.pivot, { x: w, y: 0 }),
            dist(s.pivot, { x: 0, y: h }),
            dist(s.pivot, { x: w, y: h }),
          );
          s.s0 = s.shape === 'check' ? 1 : 1 + uniform / Math.max(40, s.size);
          s.sMax = Math.max(s.s0 * 1.5, (far * 1.1) / Math.max(4, inner));
          s.p = 0;
          s.pv = 0;
          s.kind = 'expand';
          s.el = 0;
          goStage('expanding');
        }
      }

      if (s.kind === 'expand') {
        const sub = dt / 2000;
        for (let k = 0; k < 2; k++) {
          const acc = 46 * (1 - s.p) - 12.5 * s.pv;
          s.pv += acc * sub;
          s.p += s.pv * sub;
        }
        const scale = s.s0 * Math.pow(s.sMax / s.s0, clamp(s.p * 1.02, 0, 1));
        const panel = panelRef.current;
        if (panel) {
          let path = '';
          for (let i = 0; i < s.poly.length; i++) {
            const x = s.pivot.x + (s.poly[i].x - s.pivot.x) * scale;
            const y = s.pivot.y + (s.poly[i].y - s.pivot.y) * scale;
            path += `${i ? ',' : ''}${x.toFixed(1)}px ${y.toFixed(1)}px`;
          }
          panel.style.clipPath = `polygon(${path})`;
        }
        if (s.p * 1.02 >= 1 || s.el > 2400) {
          finishReveal(s.index);
          return;
        }
      } else if (s.kind === 'miss') {
        const u = clamp(s.el / MISS_MS, 0, 1);
        const shake = Math.sin(Math.PI * clamp(s.el / 620, 0, 1)) * baseWidth() * 0.7;
        const n = s.from.length;
        for (let i = 0; i < n; i++) {
          const a = s.from[Math.max(0, i - 1)];
          const b = s.from[Math.min(n - 1, i + 1)];
          const len = dist(a, b) || 1;
          const off = Math.sin(i * 0.55 + s.el * 0.034) * shake;
          s.pts[i] = { x: s.from[i].x - ((b.y - a.y) / len) * off, y: s.from[i].y + ((b.x - a.x) / len) * off };
          s.widths[i] = s.fromW[i] * (1 - 0.45 * u);
        }
        clearCanvas();
        paintStroke(s.pts, s.widths, n);
        const canvas = canvasRef.current;
        if (canvas) canvas.style.opacity = String(1 - easeInOut(clamp((s.el - 260) / (MISS_MS - 260), 0, 1)));
        if (u >= 1) {
          s.kind = 'none';
          clearCanvas();
          if (canvas) canvas.style.opacity = '1';
          setInked(false);
          return;
        }
      } else if (s.kind === 'close') {
        const u = easeInOut(clamp(s.el / CLOSE_MS, 0, 1));
        const panel = panelRef.current;
        if (panel) {
          panel.style.clipPath = `circle(${(s.radius * (1 - u)).toFixed(1)}px at ${s.origin.x.toFixed(1)}px ${s.origin.y.toFixed(1)}px)`;
        }
        if (u >= 1) {
          s.kind = 'none';
          setActive(null);
          setInked(false);
          goStage('pad');
          return;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    },
    [clearCanvas, finishReveal, goStage, paintStroke],
  );

  const run = useCallback(() => {
    if (rafRef.current) return;
    frameTime.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  const readColours = useCallback(() => {
    const frame = frameRef.current;
    const ctx = canvasRef.current?.getContext('2d');
    if (!frame || !ctx) return;
    const ink = getComputedStyle(frame).getPropertyValue('--ink').trim() || '#eb3b0f';
    colours.current = { ink, rim: rimOf(ctx, ink) };
  }, []);

  /** Begin the recognised sequence: messy points spring onto the perfect shape, then flood. */
  const beginMorph = useCallback(
    (index: number, shape: DrawToRevealShapeName, variant: number, from: Pt[], fromW: number[], auto: boolean) => {
      const s = sim.current;
      const { w, h } = sizeRef.current;
      const b = bounds(from);
      const centre = auto ? s.centre : { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
      const size = auto ? s.size : clamp(Math.max(b.w, b.h), 84, Math.max(120, Math.min(w, h) * 0.8));
      const startAngle = Math.atan2(from[0].y - centre.y, from[0].x - centre.x);
      const to = resample(unitShape(shape, variant, startAngle), MORPH_N).map((p) => place(p, centre, size));
      s.shape = shape;
      s.centre = centre;
      s.size = size;
      s.index = index;
      s.from = from;
      s.fromW = fromW;
      s.to = to;
      s.pts = from.map((p) => ({ x: p.x, y: p.y }));
      s.widths = fromW.slice();
      s.prog = from.map(() => 0);
      s.vel = from.map(() => 0);
      if (shape === 'check') {
        s.pivot = place(CHECK_B, centre, size);
        s.poly = checkOutline(
          place(CHECK_A, centre, size),
          s.pivot,
          place(CHECK_C, centre, size),
          size * CHECK_HALF,
        );
      } else {
        s.pivot = centre;
        s.poly = resample(unitShape(shape, 0), 90).map((p) => place(p, centre, size));
      }
      s.el = 0;
      s.kind = auto ? 'auto' : 'morph';
      setActive(index);
      goStage('resolving');
      run();
    },
    [goStage, run],
  );

  const revealNow = useCallback(
    (index: number) => {
      setActive(index);
      setInked(true);
      finishReveal(index);
    },
    [finishReveal],
  );

  const stopMiss = () => {
    window.clearTimeout(missTimer.current);
    setMissOn(false);
  };

  /** The accessible path: the shape draws itself, then the same reveal plays. */
  const playShape = useCallback(
    (index: number) => {
      if (stageRef.current !== 'pad') return;
      const entry = entriesRef.current[index];
      if (!entry) return;
      stopMiss();
      viaButton.current = true;
      focusBack.current = index;
      const canvas = canvasRef.current;
      if (canvas) canvas.style.opacity = '1';
      if (reduced.current || sizeRef.current.w === 0) {
        revealNow(index);
        return;
      }
      readColours();
      const { w, h } = sizeRef.current;
      const promptEl = promptRef.current;
      const barEl = barRef.current;
      const top = promptEl ? promptEl.offsetTop + promptEl.offsetHeight : 0;
      const bottom = barEl ? barEl.offsetTop : h;
      const room = bottom - top;
      const wide = w > 700;
      const zoneTop = room > 150 ? top : 0;
      const zoneH = room > 150 ? room : h;
      const size = clamp(Math.min(zoneH * 0.74, w * (wide ? 0.3 : 0.5)), 110, 320);
      const s = sim.current;
      s.centre = { x: w * (wide ? 0.66 : 0.5), y: zoneTop + zoneH / 2 };
      s.size = size;
      const perfect = resample(unitShape(entry.shape, 0), MORPH_N);
      const base = baseWidth();
      const seed = index * 1.7 + 0.6;
      const from = perfect.map((p, i) => {
        const wob = size * 0.02;
        return {
          x: s.centre.x + p.x * size * 1.03 + (Math.sin(i * 0.19 + seed) + Math.sin(i * 0.071 + seed * 2)) * wob,
          y: s.centre.y + p.y * size * 0.97 + (Math.cos(i * 0.16 + seed * 3) + Math.sin(i * 0.05 + seed)) * wob,
        };
      });
      const fromW = perfect.map((_, i) => {
        const t = i / (MORPH_N - 1);
        return base * (1.3 - 0.75 * Math.sin(Math.PI * t) + 0.12 * Math.sin(t * 23 + seed));
      });
      setInked(true);
      beginMorph(index, entry.shape, 0, from, fromW, true);
    },
    [beginMorph, readColours, revealNow],
  );

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (stageRef.current !== 'pad' || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const frame = frameRef.current;
    if (!frame) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic or already-released pointer cannot be captured; drawing still works */
    }
    e.preventDefault();
    const rect = frame.getBoundingClientRect();
    origin.current = { x: rect.left, y: rect.top };
    pointerId.current = e.pointerId;
    stopMiss();
    readColours();
    const canvas = canvasRef.current;
    if (canvas) canvas.style.opacity = '1';
    const s = sim.current;
    s.kind = 'live';
    s.el = 0;
    s.pts = [{ x: e.clientX - rect.left, y: e.clientY - rect.top }];
    s.widths = [baseWidth() * 1.35];
    s.lastT = e.timeStamp;
    viaButton.current = false;
    setInked(true);
    run();
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = sim.current;
    if (s.kind !== 'live' || e.pointerId !== pointerId.current) return;
    const native = e.nativeEvent;
    const batch = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const events = batch.length ? batch : [native];
    const base = baseWidth();
    for (const ev of events) {
      const p = { x: ev.clientX - origin.current.x, y: ev.clientY - origin.current.y };
      const prev = s.pts[s.pts.length - 1];
      const d = dist(prev, p);
      if (d < 2) continue;
      const time = ev.timeStamp || e.timeStamp;
      const speed = d / Math.max(4, time - s.lastT);
      const target = base * (1.35 - 0.93 * clamp(speed / 1.7, 0, 1));
      const prevW = s.widths[s.widths.length - 1];
      s.pts.push(p);
      s.widths.push(prevW + (target - prevW) * 0.28);
      s.lastT = time;
    }
  };

  const endStroke = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const s = sim.current;
    if (s.kind !== 'live' || e.pointerId !== pointerId.current) return;
    pointerId.current = null;
    if (cancelled || s.pts.length < 4 || pathLength(s.pts) < 48) {
      s.kind = 'none';
      clearCanvas();
      setInked(false);
      return;
    }
    const list = entriesRef.current;
    const match = recognise(
      s.pts,
      list.map((entry) => entry.shape),
      strictRef.current,
    );
    const index = match ? list.findIndex((entry) => entry.shape === match.shape) : -1;
    if (match && index >= 0) {
      focusBack.current = index;
      if (reduced.current) {
        revealNow(index);
        return;
      }
      const sampled = resampleWithWidths(s.pts, s.widths, MORPH_N);
      beginMorph(index, match.shape, match.variant, sampled.pts, sampled.widths, false);
      return;
    }
    setMissCount((c) => c + 1);
    setMissOn(true);
    setAnnounce('');
    window.setTimeout(() => setAnnounce(missLabel), 30);
    window.clearTimeout(missTimer.current);
    missTimer.current = window.setTimeout(() => setMissOn(false), 3200);
    s.from = s.pts.map((p) => ({ x: p.x, y: p.y }));
    s.fromW = s.widths.slice();
    s.el = reduced.current ? MISS_MS * 0.55 : 0;
    s.kind = 'miss';
    run();
  };

  const drawAgain = (e: { currentTarget: HTMLElement }) => {
    if (stageRef.current !== 'revealed') return;
    setAnnounce('');
    const frame = frameRef.current;
    const s = sim.current;
    if (reduced.current || !frame) {
      setActive(null);
      setInked(false);
      goStage('pad');
      return;
    }
    const fr = frame.getBoundingClientRect();
    const br = e.currentTarget.getBoundingClientRect();
    s.origin = { x: br.left + br.width / 2 - fr.left, y: br.top + br.height / 2 - fr.top };
    s.radius =
      Math.max(
        dist(s.origin, { x: 0, y: 0 }),
        dist(s.origin, { x: fr.width, y: 0 }),
        dist(s.origin, { x: 0, y: fr.height }),
        dist(s.origin, { x: fr.width, y: fr.height }),
      ) + 4;
    s.el = 0;
    s.kind = 'close';
    goStage('closing');
    run();
  };

  /* Canvas size, visibility and motion preference. */
  useEffect(() => {
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    if (!frame || !canvas) return;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = frame.clientWidth;
      const h = frame.clientHeight;
      if (w === sizeRef.current.w && h === sizeRef.current.h && dpr === sizeRef.current.dpr) return;
      sizeRef.current = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    readColours();
    const ro = new ResizeObserver(fit);
    ro.observe(frame);
    const io = new IntersectionObserver(([entry]) => {
      inView.current = entry.isIntersecting;
      if (entry.isIntersecting && sim.current.kind !== 'none') run();
    });
    io.observe(frame);
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMq = () => {
      reduced.current = mq.matches;
    };
    onMq();
    mq.addEventListener('change', onMq);
    return () => {
      ro.disconnect();
      io.disconnect();
      mq.removeEventListener('change', onMq);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      window.clearTimeout(missTimer.current);
    };
  }, [readColours, run]);

  /* Focus follows the keyboard path into the revealed panel and back out to the pad. */
  useEffect(() => {
    if (stage === 'revealed' && viaButton.current) {
      titleRef.current?.focus({ preventScroll: true });
    } else if (stage === 'pad' && focusBack.current !== null) {
      buttonRefs.current[focusBack.current]?.focus({ preventScroll: true });
      focusBack.current = null;
    }
  }, [stage]);

  const entry = active !== null ? entries[active] : undefined;
  const title = entry ? entry.revealTitle || entry.label || '' : '';
  const hasLink = Boolean(entry && entry.linkLabel && entry.linkUrl);
  const panelLive = stage === 'expanding' || stage === 'revealed' || stage === 'closing';
  const live = (name: string) => (panelLive ? name : '');

  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')}>
      <div ref={frameRef} className={styles.frame} role="group" aria-label={prompt}>
        <div
          className={[styles.pad, stage === 'revealed' ? styles.padGone : ''].filter(Boolean).join(' ')}
          aria-hidden={stage === 'revealed' ? true : undefined}
        >
          <p ref={promptRef} className={[styles.prompt, inked ? styles.promptDim : ''].filter(Boolean).join(' ')}>
            {prompt}
          </p>
          <p className={[styles.miss, missOn ? styles.missOn : ''].filter(Boolean).join(' ')} aria-hidden="true">
            {missLabel}
          </p>
          <div className={styles.room} />
          <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
          <div
            className={styles.surface}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => endStroke(e, false)}
            onPointerCancel={(e) => endStroke(e, true)}
          />
          <div ref={barRef} className={styles.bar}>
            {entries.map((item, i) => (
              <button
                key={item.shape}
                ref={(el) => {
                  buttonRefs.current[i] = el;
                }}
                type="button"
                className={styles.option}
                aria-label={item.label || item.revealTitle ? undefined : SHAPE_WORD[item.shape]}
                aria-description={`Draws a ${SHAPE_WORD[item.shape].toLowerCase()} for you and opens this.`}
                onClick={() => playShape(i)}
              >
                <span
                  key={missCount}
                  className={[styles.glyphWrap, missCount > 0 ? styles.glyphPulse : ''].filter(Boolean).join(' ')}
                  style={{ animationDelay: `${i * 90}ms` }}
                >
                  <Glyph
                    shape={item.shape}
                    delay={i * 90}
                    className={[styles.glyph, missCount > 0 ? styles.glyphRedraw : ''].filter(Boolean).join(' ')}
                  />
                </span>
                {(item.label || item.revealTitle) && (
                  <span className={styles.optionLabel}>{item.label || item.revealTitle}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {entry && (
          <div
            ref={panelRef}
            className={[styles.panel, stage === 'resolving' ? styles.panelClipped : ''].filter(Boolean).join(' ')}
            aria-hidden={stage === 'resolving' ? true : undefined}
          >
            <Glyph shape={entry.shape} className={[styles.mark, live(styles.markLive)].filter(Boolean).join(' ')} />
            <div className={styles.copy}>
              {title && (
                <h3 ref={titleRef} className={[styles.title, live(styles.titleLive)].filter(Boolean).join(' ')} tabIndex={-1}>
                  {title}
                </h3>
              )}
              {entry.revealText && <p className={[styles.text, live(styles.textLive)].filter(Boolean).join(' ')}>{entry.revealText}</p>}
            </div>
            <div className={[styles.actions, live(styles.actionsLive)].filter(Boolean).join(' ')}>
              {hasLink && (
                <a className={styles.link} href={entry.linkUrl}>
                  <span>{entry.linkLabel}</span>
                  <svg className={styles.arrow} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                    <path d="M2 8h11M8.5 3.5 13 8l-4.5 4.5" />
                  </svg>
                </a>
              )}
              <button type="button" className={styles.retry} onClick={drawAgain}>
                {retryLabel}
              </button>
            </div>
          </div>
        )}

        <p className={styles.srOnly} aria-live="polite">
          {announce}
        </p>
      </div>
    </div>
  );
}
