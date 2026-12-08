Create a custom element called "Black Hole Intro". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: centre label, label font, size and colour, star density, star size, black hole size, content shown beneath (children). Add other settings if they help.

```tsx
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import styles from './Component.module.css';

export interface BlackHoleIntroProps {
  label?: string;
  children?: ReactNode;
  onOpen?: () => void;
  onClose?: () => void;
  density?: number;
  starSize?: number;
  holeSize?: number;
  className?: string;
}

type Mode = 'rest' | 'hover' | 'open';
type Kind = 'lens' | 'loop' | 'disk' | 'drift';
type Star = {
  kind: Kind;
  r: number;
  rest: number;
  a: number;
  speed: number;
  j: number;
  lift: number;
  tone: number;
  depth: number;
  size: number;
  stray: boolean;
  fall: number;
  glow: number;
  // each star has its own orbit plane: how flat it looks, how it is turned, how it slowly wobbles
  squash: number;
  rot: number;
  prec: number;
  px: number;
  py: number;
  front: boolean;
};
type Bokeh = {
  a: number;
  r: number;
  rest: number;
  speed: number;
  squash: number;
  rot: number;
  rad: number;
  alpha: number;
  tone: number;
  solid: boolean;
};

const BASE_STARS = 1800;
const LENS_SHARE = 0.46;
const STRAY_SHARE = 0.12;
// stars on steep orbits that pass in front of the hole, then behind it
const LOOP_SHARE = 0.14;
// extra fine stars hugging the hole's edge, so the edge reads from the motion (60% of the ring)
const EDGE_SHARE = 0.6;
// extra stars in the wide outer disk (30% more than its base share)
const DISK_EXTRA = 0.3;
// and another 30% there in the in-between sizes
const DISK_MID_EXTRA = 0.3;
// stars out at the edges: some hang there, some slowly spiral in
const DRIFT_SHARE = 0.16;
// out-of-focus stars right in front of the "telescope"
// a full range: many small-to-mid soft stars, a few huge ones
const BOKEH_COUNT = 34;
// per-star size spread on top of the depth layer
// mostly tiny, few in the middle, a real tail of big ones (big ones are drawn as round dots, not trails)
const SIZES = [0.22, 0.45, 1, 2.6, 4.2, 6.5];
const SIZE_ODDS = [0.38, 0.32, 0.12, 0.11, 0.05, 0.02];
const DOT_SIZE = 4;
const ALPHA_STEPS = 5;
const OPEN_FADE_MS = 3200;
const OPEN_FLOOR = 0.22;
const TILT = 0.17;
// far dust (soft) -> focus plane (sharp)
const DEPTHS = [
  { share: 0.45, width: 0.35, bright: 0.45, speed: 0.55, lift: 0 },
  { share: 0.31, width: 0.75, bright: 0.7, speed: 0.8, lift: 0.01 },
  { share: 0.17, width: 1.4, bright: 0.95, speed: 1, lift: 0.03 },
  { share: 0.07, width: 3.2, bright: 0.85, speed: 1.35, lift: 0.05 },
];
// the ring round the hole skips most dust and leans bigger
const LENS_SHARES = [0.3, 0.3, 0.24, 0.16];
// star colours, cool to hot: blue, blue-white, white, yellow-white, yellow, orange, deep orange, red
const TONE_ODDS = [0.13, 0.15, 0.1, 0.14, 0.14, 0.15, 0.11, 0.08];

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const pick = (odds: number[]) => {
  const v = Math.random();
  let acc = 0;
  for (let i = 0; i < odds.length; i++) {
    acc += odds[i];
    if (v < acc) return i;
  }
  return 0;
};
const spread = () => Math.random() + Math.random() - 1;

export default function BlackHoleIntro({
  label = 'Enter the void',
  children,
  onOpen,
  onClose,
  density = 1,
  starSize = 1,
  holeSize = 1,
  className,
}: BlackHoleIntroProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const contentRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const holeRef = useRef<HTMLDivElement>(null);
  const kickRef = useRef<() => void>(() => {});
  const modeRef = useRef<Mode>('rest');
  const openedAtRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [staticMode, setStaticMode] = useState(false);
  const contentId = useId();

  const setMode = useCallback((mode: Mode) => {
    if (modeRef.current === 'open' && mode !== 'open' && mode !== 'rest') return;
    modeRef.current = mode;
    if (mode === 'open') openedAtRef.current = performance.now();
    kickRef.current();
  }, []);

  const toggle = useCallback(() => {
    const next = !open;
    setOpen(next);
    (next ? onOpen : onClose)?.();
    modeRef.current = next ? 'open' : 'rest';
    if (next) openedAtRef.current = performance.now();
    kickRef.current();
    if (next) window.setTimeout(() => contentRef.current?.focus({ preventScroll: true }), 420);
    else window.setTimeout(() => buttonRef.current?.focus({ preventScroll: true }), 560);
  }, [open, onOpen, onClose]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && open) toggle();
  };

  useEffect(() => {
    const root = rootRef.current;
    const canvases = canvasRefs.current.slice(0, 5);
    if (!root || canvases.length < 5 || canvases.some((c) => !c)) return;
    const els = canvases as HTMLCanvasElement[];
    const maybe = els.map((c) => c.getContext('2d'));
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (maybe.some((g) => !g)) {
      setStaticMode(true);
      return;
    }
    // behind the hole: 0 far trails (soft), 1 focus-plane trails (sharp), 2 big stars as dots;
    // in front: 3 the near half of steep orbits, 4 out-of-focus stars
    const ctxs = maybe as CanvasRenderingContext2D[];
    const trailCtxs = [ctxs[0], ctxs[1], ctxs[3]];
    const gd = ctxs[2];
    const gk = ctxs[4];

    const toRgb = (c: string) => {
      gk.fillStyle = '#000';
      gk.fillStyle = c;
      const v = String(gk.fillStyle);
      if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
      return (v.match(/[\d.]+/g) ?? ['255', '255', '255']).slice(0, 3).map(Number);
    };
    const star = toRgb(getComputedStyle(els[0]).color);
    const accent = toRgb(getComputedStyle(root).getPropertyValue('--accent').trim() || '#ff8a4c');
    const white = [255, 255, 255];
    const rgb = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    // real star colours, built from the two owner colours: cool end = star colour, hot end = accent
    const toneRgb = [
      rgb(star, [110, 140, 255], 0.55),
      star,
      rgb(star, white, 0.75),
      rgb(accent, white, 0.72),
      rgb(accent, [255, 214, 120], 0.6),
      accent,
      rgb(accent, [214, 70, 40], 0.45),
      rgb(accent, [190, 40, 50], 0.7),
    ];
    const tones = toneRgb.map((c) => `rgb(${c.join(',')})`);
    const sizeK = clamp(starSize, 0.4, 3);
    const holeK = clamp(holeSize, 0.4, 2);
    let reduced = mql.matches;
    setStaticMode(reduced);

    let w = 0;
    let h = 0;
    let dpr = 1;
    let ringR = 0;
    let diskR = 1;
    let rMax = 1;
    let openT = 0;
    let labelHalf = 0;
    let stars: Star[] = [];
    let bokeh: Bokeh[] = [];
    let raf = 0;
    let visible = true;
    let last = 0;


    const spawnDrift = (s: Star, first: boolean) => {
      s.a = Math.random() * Math.PI * 2;
      s.r = first ? diskR * 0.75 + (rMax * 1.1 - diskR * 0.75) * Math.random() : rMax * (0.95 + 0.2 * Math.random());
      s.rest = s.r;
      s.fall = Math.random() < 0.35 ? 0 : 0.0005 + Math.random() * 0.0022;
      s.squash = 0.3 + 0.45 * Math.random();
      s.rot = spread() * 0.35;
      s.px = NaN;
      s.py = NaN;
    };

    const seed = () => {
      const count = Math.round(BASE_STARS * clamp(density, 0.3, 2));
      const lensCount = Math.round(count * LENS_SHARE);
      const loopCount = Math.round(count * LOOP_SHARE);
      const driftCount = Math.round(count * DRIFT_SHARE);
      const diskBase = count - lensCount - loopCount - driftCount;
      const diskExtra = Math.round(diskBase * DISK_EXTRA);
      const midFrom = count + diskExtra;
      const midExtra = Math.round(diskBase * DISK_MID_EXTRA);
      // a few clumps, so the ring is uneven like a real cluster
      const clumps = Array.from({ length: 6 }, () => Math.random() * Math.PI * 2);
      const inner = ringR * 1.08;
      stars = Array.from({ length: midFrom + midExtra }, (_, i) => {
        const mid = i >= midFrom;
        const kind: Kind =
          i < lensCount
            ? 'lens'
            : i < lensCount + loopCount
              ? 'loop'
              : i < lensCount + loopCount + driftCount
                ? 'drift'
                : 'disk';
        const ringy = kind === 'lens' || kind === 'loop';
        const depth = mid ? 2 + Math.round(Math.random() * 0.6) : kind === 'loop' ? 2 + Math.round(Math.random() * 0.7) : pick(ringy ? LENS_SHARES : DEPTHS.map((d) => d.share));
        const stray = kind === 'disk' && Math.random() < STRAY_SHARE;
        const t = Math.pow(Math.random(), kind === 'lens' ? 1.4 : 1.25);
        const r =
          kind === 'lens'
            ? ringR * (1.0 + 1.9 * Math.pow(t, 1.6) * (0.6 + 0.8 * Math.random()))
            : kind === 'loop'
              ? ringR * (1.1 + 0.9 * Math.random())
              : stray
              ? inner + (diskR * 1.25 - inner) * Math.random()
              : inner + (diskR - inner) * t;
        const kepler = Math.pow((ringR * 1.2) / r, 0.85);
        // speeds vary a lot, so trails run from dots to long arcs
        const pace = Math.exp(spread() * 0.45);
        const a =
          kind === 'lens' && Math.random() < 0.5
            ? clumps[Math.floor(Math.random() * clumps.length)] + spread() * 0.5
            : Math.random() * Math.PI * 2;
        const s: Star = {
          kind,
          r,
          rest: r,
          a,
          speed: (0.006 + Math.random() * 0.009) * kepler * DEPTHS[depth].speed * pace,
          j: Math.random(),
          lift: spread(),
          tone: pick(TONE_ODDS),
          depth,
          size: mid ? 2 + Math.round(Math.random() * 0.6) : kind === 'loop' ? Math.min(pick(SIZE_ODDS), 3) : kind === 'lens' ? Math.max(pick(SIZE_ODDS), 1) : pick(SIZE_ODDS),
          stray,
          fall: 0,
          glow: (stray ? 0.4 : 0.35) + 0.65 * Math.random(),
          // the disk is a loose bundle of planes around one main tilt; the lensed ring is near face-on, any angle
          squash:
            kind === 'lens'
              ? 0.8 + 0.2 * Math.random()
              : kind === 'loop'
                ? 0
                : TILT + Math.pow(Math.random(), 2) * 0.22,
          rot: kind === 'lens' ? Math.random() * Math.PI : spread() * 0.12,
          prec: 0,
          px: NaN,
          py: NaN,
          front: false,
        };
        if (kind === 'loop') {
          // every steep orbit is its own, at any angle and height, so crossings cover the whole hole, not lanes
          s.squash = 0.05 + 0.75 * Math.random();
          s.rot = Math.random() * Math.PI;
          // tilted towards or away from us: decides whether the near half shows above or below
          s.lift = Math.random() < 0.5 ? 1 : -1;
        }
        if (kind === 'drift') {
          spawnDrift(s, true);
          s.speed = (0.004 + Math.random() * 0.006) * DEPTHS[depth].speed;
        }
        return s;
      });
      const edgeCount = Math.round(lensCount * EDGE_SHARE);
      for (let i = 0; i < edgeCount; i++) {
        const r = ringR * (1.0 + 0.55 * Math.pow(Math.random(), 2));
        const depth = Math.random() < 0.5 ? 2 : 3;
        stars.push({
          kind: 'lens',
          r,
          rest: r,
          a: Math.random() * Math.PI * 2,
          speed: (0.006 + Math.random() * 0.009) * Math.pow((ringR * 1.2) / r, 0.85) * DEPTHS[depth].speed * Math.exp(spread() * 0.45),
          j: Math.random(),
          lift: 0,
          tone: pick(TONE_ODDS),
          depth,
          size: 0,
          stray: false,
          fall: 0,
          glow: 0.55 + 0.45 * Math.random(),
          squash: 0.85 + 0.15 * Math.random(),
          rot: Math.random() * Math.PI,
          prec: 0,
          px: NaN,
          py: NaN,
          front: false,
        });
      }
      // out-of-focus stars come in loose groups of 1-3 that overlap and share a colour family
      const total = Math.max(4, Math.round(BOKEH_COUNT * clamp(density, 0.3, 2)));
      bokeh = [];
      while (bokeh.length < total) {
        const r = ringR * 1.8 + (rMax * 1.1 - ringR * 1.8) * Math.random();
        const a = Math.random() * Math.PI * 2;
        const squash = 0.35 + 0.5 * Math.random();
        const rot = spread() * 0.6;
        const speed = 0.0006 + Math.random() * 0.0012;
        const tone = pick(TONE_ODDS);
        const group = Math.min(total - bokeh.length, 1 + Math.floor(Math.random() * 3));
        for (let g = 0; g < group; g++) {
          // sizes run smoothly from just-soft to huge, weighted to the smaller end
          const size = Math.pow(Math.random(), 1.7);
          const rad = Math.min(w, h) * 0.012 * Math.pow(0.26 / 0.012, size) * sizeK;
          // a few of the big ones are solid: close enough to hide what is behind them
          const solid = size > 0.7 && bokeh.filter((x) => x.solid).length < 3;
          const rr = r * (1 + spread() * 0.08);
          bokeh.push({
            a: a + spread() * (0.05 + 0.12 * size),
            r: rr,
            rest: rr,
            speed,
            squash,
            rot,
            rad,
            // smaller ones are less spread out, so they look brighter
            alpha: solid ? 0.85 + 0.12 * Math.random() : (0.3 + 0.3 * Math.random()) * (1.6 - 0.8 * size),
            tone: clamp(tone + Math.round(spread()), 0, TONE_ODDS.length - 1),
            solid,
          });
        }
      }
    };

    const resize = () => {
      w = root.clientWidth;
      h = root.clientHeight;
      if (!w || !h) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const c of els) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      ringR = Math.min(w, h) * 0.16 * holeK;
      diskR = Math.max(w * 0.55, ringR * 3.2);
      rMax = Math.hypot(w, h) / 2;
      // size goes on the hole and the button only, never on the root (root variables become editor controls)
      const core = `${Math.round(ringR * 2)}px`;
      holeRef.current?.style.setProperty('--bh-core', core);
      buttonRef.current?.style.setProperty('--bh-core', core);
      labelHalf = (buttonRef.current?.firstElementChild?.getBoundingClientRect().width ?? 0) / 2 + 12;
      seed();
      ctxs.forEach((g) => g.setTransform(dpr, 0, 0, dpr, 0, 0));
      if (reduced) drawStatic();
    };

    // a point on a tilted, turned ellipse; opening flattens every plane to face the viewer
    const project = (a: number, r: number, squash: number, rot: number, lift: number, o: number) => {
      const sq = squash + (1 - squash) * o;
      const ro = rot * (1 - o);
      const ex = Math.cos(a) * r;
      const ey = Math.sin(a) * r * sq + lift * (1 - o);
      const c = Math.cos(ro);
      const s = Math.sin(ro);
      return { x: w / 2 + ex * c - ey * s, y: h / 2 + ex * s + ey * c };
    };

    const place = (s: Star, a: number, r: number, o: number) => {
      if (s.kind === 'lens') return project(a, r, s.squash, s.rot, 0, o);
      if (s.kind === 'loop') {
        // the near half of the orbit runs in front of the hole
        return { ...project(a, r, s.squash, s.rot, 0, o), front: Math.sin(a) * s.lift > 0 && o < 0.5 };
      }
      if (s.kind === 'drift') {
        // out at the edge they fill the box; as they fall in they settle onto the disk
        const k = clamp((r - ringR * 2) / (rMax - ringR * 2), 0, 1);
        return project(a, r, TILT + (s.squash - TILT) * k, s.rot * k, s.lift * r * 0.03, o);
      }
      // a tidy disk, plus a few strays drifting off it
      const lift = s.lift * (r * 0.016 + DEPTHS[s.depth].lift * diskR + (s.stray ? 0.28 * diskR : 0));
      return project(a, r, s.squash, s.rot, lift, o);
    };

    const paint = (
      frame: (s: Star) => { alpha: number; x0: number; y0: number; x1: number; y1: number; front?: boolean } | null,
    ) => {
      // one path per canvas / width / tone / alpha step, so each group is one stroke call
      const groups = new Map<string, { path: Path2D; layer: number; width: number; tone: number; alpha: number }>();
      gd.clearRect(0, 0, w, h);
      for (const s of stars) {
        const f = frame(s);
        if (!f) continue;
        let alpha = clamp(f.alpha * s.glow * DEPTHS[s.depth].bright, 0, 1);
        // stars passing in front fade where they would cross the label
        if (f.front && Math.abs(f.y1 - h / 2) < 16 && Math.abs(f.x1 - w / 2) < labelHalf) alpha *= 0.15;
        if (alpha < 0.03) continue;
        if (s.size >= DOT_SIZE && !f.front) {
          // big stars: a round point with a soft halo, never a comet
          const rad = (DEPTHS[s.depth].width * SIZES[s.size] * sizeK) / 2;
          gd.fillStyle = tones[s.tone];
          gd.globalAlpha = alpha * 0.08;
          gd.beginPath();
          gd.arc(f.x1, f.y1, rad * 1.8, 0, Math.PI * 2);
          gd.fill();
          gd.globalAlpha = alpha;
          gd.beginPath();
          gd.arc(f.x1, f.y1, rad, 0, Math.PI * 2);
          gd.fill();
          continue;
        }
        const step = Math.min(ALPHA_STEPS - 1, Math.floor(alpha * ALPHA_STEPS));
        const layer = f.front ? 2 : s.depth <= 1 ? 0 : 1;

        const key = `${layer}.${s.depth}.${s.size}.${s.tone}.${step}`;
        let grp = groups.get(key);
        if (!grp) {
          grp = {
            path: new Path2D(),
            layer,
            width: DEPTHS[s.depth].width * SIZES[s.size] * sizeK,
            tone: s.tone,
            alpha: ((step + 1) / ALPHA_STEPS) * 0.95,
          };
          groups.set(key, grp);
        }
        grp.path.moveTo(f.x0, f.y0);
        grp.path.lineTo(f.x1, f.y1);
      }
      trailCtxs.forEach((g) => {
        g.lineCap = 'round';
      });
      groups.forEach((grp) => {
        const g = trailCtxs[grp.layer];
        g.lineWidth = grp.width;
        g.strokeStyle = tones[grp.tone];
        g.globalAlpha = grp.alpha;
        g.stroke(grp.path);
      });
      trailCtxs.forEach((g) => {
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      });
      gd.globalAlpha = 1;
    };

    const drawBokeh = (o: number, fade: number) => {
      gk.clearRect(0, 0, w, h);
      for (const b of [...bokeh].sort((x, y) => Number(x.solid) - Number(y.solid))) {
        const p = project(b.a, b.r, b.squash, b.rot, 0, o);
        // fade as they pass over the hole and label
        const dist = Math.hypot(p.x - w / 2, p.y - h / 2) / (ringR + b.rad);
        const near = dist < 1 ? dist * dist : 1;
        const alpha = b.alpha * near * fade;
        if (alpha < 0.005) continue;
        const tone = toneRgb[b.tone];
        if (b.solid) {
          // close enough to block the stars behind it: a dim soft disc first
          const d = rgb(tone, [8, 9, 14], 0.7).join(',');
          const cover = gk.createRadialGradient(p.x, p.y, 0, p.x, p.y, b.rad);
          cover.addColorStop(0, `rgba(${d},1)`);
          cover.addColorStop(0.75, `rgba(${d},0.96)`);
          cover.addColorStop(1, `rgba(${d},0)`);
          gk.globalCompositeOperation = 'source-over';
          gk.globalAlpha = alpha;
          gk.fillStyle = cover;
          gk.beginPath();
          gk.arc(p.x, p.y, b.rad, 0, Math.PI * 2);
          gk.fill();
        }
        // then the star itself, out of focus: an even disc of its own colour with a soft edge;
        // overlapping discs add up, like light through a lens
        const c = tone.join(',');
        const glow = gk.createRadialGradient(p.x, p.y, 0, p.x, p.y, b.rad);
        glow.addColorStop(0, `rgba(${c},0.5)`);
        glow.addColorStop(0.6, `rgba(${c},0.55)`);
        glow.addColorStop(0.82, `rgba(${c},0.42)`);
        glow.addColorStop(1, `rgba(${c},0)`);
        gk.globalCompositeOperation = 'lighter';
        gk.globalAlpha = b.solid ? alpha * 0.55 : alpha;
        gk.fillStyle = glow;
        gk.beginPath();
        gk.arc(p.x, p.y, b.rad, 0, Math.PI * 2);
        gk.fill();
      }
      gk.globalAlpha = 1;
      gk.globalCompositeOperation = 'source-over';
    };

    const brightness = (s: Star, a: number, r: number) => {
      if (s.kind === 'drift') {
        const k = clamp((r - ringR) / (rMax - ringR), 0, 1);
        return 0.3 + 1.1 * Math.pow(1 - k, 1.6);
      }
      if (s.kind === 'loop') return 1.5;
      if (s.kind === 'lens') {
        const top = Math.sin(a) < 0 ? 1.4 : 0.95;
        return top * (0.6 + 1.1 * Math.pow(1 - clamp((r - ringR) / (ringR * 1.7), 0, 1), 1.3));
      }
      const t = clamp((r - ringR) / (diskR - ringR), 0, 1);
      // the side turning towards the viewer is brighter
      const beam = 0.78 + 0.22 * Math.cos(a + Math.PI);
      return (s.stray ? 0.7 : 1.6) * (0.5 + 0.8 * Math.pow(1 - t, 1.1)) * beam;
    };

    function drawStatic() {
      ctxs.forEach((g) => g.clearRect(0, 0, w, h));
      paint((s) => {
        const p0 = place(s, s.a, s.rest, 0);
        const p1 = place(s, s.a + s.speed * 8, s.rest, 0);
        const f0 = 'front' in p0 && p0.front;
        const f1 = 'front' in p1 && p1.front;
        if (f0 !== f1) return null;
        return { alpha: brightness(s, s.a, s.rest), x0: p0.x, y0: p0.y, x1: p1.x, y1: p1.y, front: f1 };
      });
      drawBokeh(0, 1);
    }

    const tick = (now: number) => {
      raf = 0;
      if (!visible || reduced) return;
      const mode = modeRef.current;
      const openAge = now - openedAtRef.current;
      const step = clamp((now - (last || now)) / 16.67, 0.2, 3);
      last = now;

      trailCtxs.forEach((g) => {
        g.globalCompositeOperation = 'destination-out';
        g.globalAlpha = mode === 'open' ? 0.08 : 0.11;
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'source-over';
      });

      const ease = 1 - Math.pow(1 - (mode === 'hover' ? 0.07 : mode === 'open' ? 0.025 : 0.045), step);
      const spin = mode === 'open' ? 0.5 : mode === 'hover' ? 1.7 : 1;
      const fade = mode === 'open' ? OPEN_FLOOR + (1 - OPEN_FLOOR) * clamp(1 - openAge / OPEN_FADE_MS, 0, 1) : 1;
      openT += ((mode === 'open' ? 1 : 0) - openT) * ease * 0.6;

      for (const s of stars) {
        s.rot += s.prec * step;
        if (s.kind === 'drift' && mode !== 'open') {
          s.a += s.speed * step * spin * Math.pow(rMax / Math.max(s.r, ringR), 0.6);
          s.r -= s.r * s.fall * step * (mode === 'hover' ? 3 : 1);
          s.rest = s.r;
          if (s.r < ringR * 1.3) spawnDrift(s, false);
          continue;
        }
        const target =
          mode === 'open'
            ? rMax * (0.1 + 1.05 * s.j)
            : mode === 'hover'
              ? s.kind === 'lens'
                ? ringR * (1.02 + (s.rest / ringR - 1.02) * 0.5)
                : ringR * 1.1 + (s.rest - ringR * 1.1) * 0.78
              : s.rest;
        s.r += (target - s.r) * ease * (mode === 'open' ? 0.3 + s.j : 1);
        s.a += s.speed * step * spin;
      }
      for (const b of bokeh) {
        b.a += b.speed * step * spin;
        b.r += ((mode === 'open' ? rMax * 1.4 : b.rest) - b.r) * ease * 0.5;
      }
      paint((s) => {
        const p = place(s, s.a, s.r, openT);
        const front = 'front' in p && p.front;
        const x0 = s.px;
        const y0 = s.py;
        const crossed = front !== s.front;
        s.px = p.x;
        s.py = p.y;
        s.front = front;
        if (Number.isNaN(x0) || crossed) return null;
        const hover = mode === 'hover' ? 1.25 : 1;
        return { alpha: brightness(s, s.a, s.r) * hover * fade, x0, y0, x1: p.x, y1: p.y, front };
      });
      drawBokeh(openT, fade);
      raf = requestAnimationFrame(tick);
    };

    kickRef.current = () => {
      if (reduced) {
        drawStatic();
        return;
      }
      last = 0;
      if (!raf && visible) raf = requestAnimationFrame(tick);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(root);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) kickRef.current();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    });
    io.observe(root);
    const onMotion = () => {
      reduced = mql.matches;
      setStaticMode(reduced);
      if (reduced) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        drawStatic();
      } else {
        kickRef.current();
      }
    };
    mql.addEventListener('change', onMotion);
    resize();
    kickRef.current();

    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mql.removeEventListener('change', onMotion);
      kickRef.current = () => {};
    };
  }, [density, starSize, holeSize]);

  return (
    <div
      ref={rootRef}
      className={`${styles.root} ${className ?? ''}`}
      data-open={open}
      data-static={staticMode}
      onKeyDown={onKeyDown}
    >
      <div className={styles.cover} aria-hidden="true" />
      {[`${styles.canvas} ${styles.far}`, styles.canvas, styles.canvas].map((cls, i) => (
        <canvas
          key={i}
          ref={(el) => {
            canvasRefs.current[i] = el;
          }}
          className={cls}
          aria-hidden="true"
        />
      ))}
      <div ref={holeRef} className={styles.hole} aria-hidden="true" />
      {[styles.front, styles.front].map((cls, i) => (
        <canvas
          key={i}
          ref={(el) => {
            canvasRefs.current[i + 3] = el;
          }}
          className={cls}
          aria-hidden="true"
        />
      ))}
      <button
        ref={buttonRef}
        type="button"
        className={styles.core}
        aria-expanded={open}
        aria-controls={children ? contentId : undefined}
        onClick={toggle}
        onPointerEnter={() => !open && setMode('hover')}
        onPointerLeave={() => !open && setMode('rest')}
        onFocus={(e) => !open && e.currentTarget.matches(':focus-visible') && setMode('hover')}
        onBlur={() => !open && setMode('rest')}
      >
        <span className={styles.label}>{label}</span>
      </button>
      <div ref={contentRef} id={contentId} className={styles.page} tabIndex={-1}>
        {children}
      </div>
    </div>
  );
}
```

```css
.root {
  --accent: #ff8a4c;
  position: relative;
  isolation: isolate;
  container-type: inline-size;
  display: grid;
  place-items: center;
  inline-size: 100%;
  block-size: 100%;
  min-block-size: 34rem;
  overflow: hidden;
  background: #0b0d14;
  color: #f2f4ff;
  font-family: 'Instrument Sans', system-ui, sans-serif;
}

.cover {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: #06070b;
  pointer-events: none;
  transition: opacity 1.1s ease 0.2s;
}

.root[data-open='true'] .cover {
  opacity: 0;
}

.canvas {
  position: absolute;
  color: #cfd8ff;
  inset: 0;
  z-index: 3;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;
}

.root[data-static='true'][data-open='true'] .canvas {
  opacity: 0;
}

.front {
  position: absolute;
  inset: 0;
  z-index: 5;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;
}

.root[data-static='true'][data-open='true'] .front {
  opacity: 0;
}

.far {
  filter: blur(1.1px);
}

.hole {
  --bh-core: 132px;
  position: absolute;
  z-index: 4;
  inset: 0;
  margin: auto;
  inline-size: calc(var(--bh-core) * 1.25);
  block-size: calc(var(--bh-core) * 1.25);
  border-radius: 50%;
  /* no hard rim: the edge fades, and the stars circling it draw the outline */
  background: radial-gradient(
    closest-side,
    #030305 0,
    #030305 72%,
    rgb(3 3 5 / 0.85) 80%,
    rgb(3 3 5 / 0.4) 90%,
    rgb(3 3 5 / 0) 100%
  );
  pointer-events: none;
  transition: opacity 0.7s ease, scale 0.9s cubic-bezier(0.5, 0, 0.2, 1);
}

.root[data-open='true'] .hole {
  opacity: 0;
  scale: 0.4;
}

.core {
  --bh-core: 132px;
  position: relative;
  z-index: 6;
  grid-area: 1 / 1;
  inline-size: var(--bh-core);
  block-size: var(--bh-core);
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  display: grid;
  place-items: center;
  transition: opacity 0.5s ease, visibility 0s linear 0.5s;
}

.core:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 4px;
}

.label {
  font-family: 'Instrument Sans', system-ui, sans-serif;
  font-weight: 500;
  color: #f2f4ff;
  font-size: clamp(1.5rem, 0.96rem + 2.88cqi, 3.3rem);
  line-height: 1.15;
  text-align: center;
  letter-spacing: 0.28em;
  text-indent: 0.28em;
  text-transform: uppercase;
  text-shadow: 0 0 0.6em #030305, 0 0 1.2em #030305;
  transition: letter-spacing 0.5s cubic-bezier(0.2, 0.7, 0.2, 1), color 0.4s ease;
}

.core:hover .label,
.core:focus-visible .label {
  letter-spacing: 0.4em;
  text-indent: 0.4em;
  color: var(--accent);
}

.root[data-open='true'] .core {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}

.page {
  position: relative;
  z-index: 1;
  grid-area: 1 / 1;
  box-sizing: border-box;
  inline-size: 100%;
  block-size: 100%;
  min-block-size: 0;
  outline: none;
  visibility: hidden;
  transition: visibility 0s linear 1s;
}

.root[data-open='true'] .page {
  visibility: visible;
  transition-delay: 0s;
}

.root[data-static='true'] .page,
.root[data-static='true'] .core,
.root[data-static='true'] .label,
.root[data-static='true'] .cover,
.root[data-static='true'] .hole {
  transition: none;
}
```
