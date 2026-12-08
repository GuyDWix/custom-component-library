import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import styles from './Component.module.css';

export interface PosterItem {
  /** Big poster headline; the first half of the words sits on top, the rest below */
  title?: string;
  /** Short words inside the outlined pill */
  subtitle?: string;
  /** Small serif line in the middle of the poster */
  paragraph?: string;
}

export interface CrumpledPosterProps {
  /** The posters it cycles through, 3 to 6 (each one gets its own colours, in order; extras past 6 are left out) */
  posters?: PosterItem[];
  /** How crumpled the paper looks while it rests (0.3 smooth to 2 very crumpled) */
  crumpleStrength?: number;
  /** Seconds each poster stays open before it crumples into the next one */
  secondsPerPoster?: number;
  /** How fast the crumple plays (0.5 slow to 2 fast) */
  crumpleSpeed?: number;
  /** Name of the poster area for screen readers */
  areaLabel?: string;
  /** Screen-reader name of the "next poster" action (clicking the paper) */
  nextLabel?: string;
  /** Lets visitors turn on their camera and crumple the paper by closing their hand into a fist */
  handControl?: boolean;
  /** Text on the button that turns the camera on */
  handLabel?: string;
  /** Short line shown while the camera is on, telling visitors what to do */
  handHint?: string;
  /** Text on the button that turns the camera off */
  handOffLabel?: string;
  className?: string;
}

const DEFAULT_POSTERS: PosterItem[] = [
  { title: "There's never a good time", subtitle: 'Start today', paragraph: 'May as well start right now.' },
  { title: 'Make the first move', subtitle: 'Open call', paragraph: 'Nobody is coming to hand you permission.' },
  { title: 'Loud ideas only', subtitle: 'Season 03', paragraph: 'Small talk is over. Say the thing out loud.' },
];

const TONES = [styles.tone1, styles.tone2, styles.tone3, styles.tone4, styles.tone5, styles.tone6];
const MAX_POSTERS = 6;
const BASE_TILT = [-4, 3, -2];
const BALL_K = 2.6; // how far the creases deepen while it is a ball
const EDGE_POINTS = 36; // points on the outline that gather into the ball

/* ---------- paper: flat faces split by crease lines, soft hills, curled edges ---------- */

interface Surface {
  iw: number;
  ih: number;
  gx: Float32Array;
  gy: Float32Array;
  line: Float32Array;
  occ: Float32Array;
  edge: Float32Array;
  grain: Uint8Array;
  mapUrl: string;
}

interface Field {
  w: number;
  h: number;
  margin: number;
  rest: Surface;
}

interface SurfaceOptions {
  tris: { cell: number; amp: number; line: number }[]; // mesh sizes (share of width), lift, crease line share
  lineAmp: number; // crease line strength
  hills: number; // soft hills strength
  warp: number; // how much the outline waves and curls
  curl: number; // extra pull at the corners
  folds: number; // long soft fold lines running across the sheet
  soft: number; // how much the crease edges are rounded off (share of a facet)
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function boxBlur(src: Float32Array, cols: number, rows: number, rad: number) {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const win = rad * 2 + 1;
  for (let r = 0; r < rows; r++) {
    let acc = 0;
    for (let c = -rad; c <= rad; c++) acc += src[r * cols + Math.min(cols - 1, Math.max(0, c))];
    for (let c = 0; c < cols; c++) {
      tmp[r * cols + c] = acc / win;
      acc += src[r * cols + Math.min(cols - 1, c + rad + 1)] - src[r * cols + Math.max(0, c - rad)];
    }
  }
  for (let c = 0; c < cols; c++) {
    let acc = 0;
    for (let r = -rad; r <= rad; r++) acc += tmp[Math.min(rows - 1, Math.max(0, r)) * cols + c];
    for (let r = 0; r < rows; r++) {
      out[r * cols + c] = acc / win;
      acc += tmp[Math.min(rows - 1, r + rad + 1) * cols + c] - tmp[Math.max(0, r - rad) * cols + c];
    }
  }
  return out;
}

/* Smooth value noise in -1..1, one value per pixel */
function valueNoise(cols: number, rows: number, cellPx: number, rand: () => number) {
  const out = new Float32Array(cols * rows);
  const gw = Math.ceil(cols / cellPx) + 2;
  const g = new Float32Array(gw * (Math.ceil(rows / cellPx) + 2)).map(() => rand() * 2 - 1);
  for (let r = 0; r < rows; r++) {
    const fy = r / cellPx;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const sy = ty * ty * (3 - 2 * ty);
    for (let c = 0; c < cols; c++) {
      const fx = c / cellPx;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const sx = tx * tx * (3 - 2 * tx);
      const a = g[y0 * gw + x0] + (g[y0 * gw + x0 + 1] - g[y0 * gw + x0]) * sx;
      const b = g[(y0 + 1) * gw + x0] + (g[(y0 + 1) * gw + x0 + 1] - g[(y0 + 1) * gw + x0]) * sx;
      out[r * cols + c] = a + (b - a) * sy;
    }
  }
  return out;
}

function buildSurface(iw: number, ih: number, mc: number, seed: number, o: SurfaceOptions): Surface | null {
  const cols = iw + mc * 2;
  const rows = ih + mc * 2;
  const total = cols * rows;
  const rand = rng(seed);
  const GX = new Float32Array(total);
  const GY = new Float32Array(total);
  const LN = new Float32Array(total);
  const FX = new Float32Array(total); // long folds: light and shadow, only a slight bend of the print
  const FY = new Float32Array(total);

  // Facets: a jittered triangle mesh, each vertex lifted or pushed down at random. Every triangle is a
  // flat face tilted its own way, with a crisp crease where it meets its neighbours, like real crumpled
  // paper. Several mesh sizes are stacked so big faces carry smaller creases.
  // some areas of real paper stay smoother, others get more crinkled
  const busy = valueNoise(cols, rows, 0.5 * iw, rand);
  o.tris.forEach((lv, li) => {
    const cs = Math.max(5, lv.cell * iw);
    const LGX = new Float32Array(total);
    const LGY = new Float32Array(total);
    const LLN = new Float32Array(total);
    const gw = Math.ceil(cols / cs) + 3;
    const gh = Math.ceil(rows / cs) + 3;
    const vx = new Float32Array(gw * gh);
    const vy = new Float32Array(gw * gh);
    const vh = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++) {
        const id = j * gw + i;
        vx[id] = (i - 1 + (rand() - 0.5) * 0.85) * cs;
        vy[id] = (j - 1 + (rand() - 0.5) * 0.85) * cs;
        vh[id] = (rand() + rand() - 1) * lv.amp;
      }
    }
    const tri = (a: number, b: number, c: number) => {
      const x0 = vx[a], y0 = vy[a], x1 = vx[b], y1 = vy[b], x2 = vx[c], y2 = vy[c];
      const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(det) < 1e-6) return;
      const dh1 = vh[b] - vh[a];
      const dh2 = vh[c] - vh[a];
      const tgx = ((dh1 * (y2 - y0) - dh2 * (y1 - y0)) / det) * iw;
      const tgy = (((x1 - x0) * dh2 - (x2 - x0) * dh1) / det) * iw;
      const sgn = det > 0 ? 1 : -1;
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(cols - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(rows - 1, Math.ceil(Math.max(y0, y1, y2)));
      const l0 = Math.hypot(x2 - x1, y2 - y1);
      const l1 = Math.hypot(x0 - x2, y0 - y2);
      const l2 = Math.hypot(x1 - x0, y1 - y0);
      for (let r = minY; r <= maxY; r++) {
        const py = r + 0.5;
        for (let c2 = minX; c2 <= maxX; c2++) {
          const px = c2 + 0.5;
          const w0 = ((x2 - x1) * (py - y1) - (y2 - y1) * (px - x1)) * sgn;
          const w1 = ((x0 - x2) * (py - y2) - (y0 - y2) * (px - x2)) * sgn;
          const w2 = ((x1 - x0) * (py - y0) - (y1 - y0) * (px - x0)) * sgn;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const k = r * cols + c2;
          LGX[k] += tgx;
          LGY[k] += tgy;
          // a faint shadow line right along each crease
          const near = Math.min(w0 / l0, w1 / l1, w2 / l2);
          if (near < 1.2) LLN[k] -= (1 - near / 1.2) * o.lineAmp * lv.line;
        }
      }
    };
    for (let j = 0; j < gh - 1; j++) {
      for (let i = 0; i < gw - 1; i++) {
        const a0 = j * gw + i;
        const b0 = a0 + 1;
        const c0 = a0 + gw;
        const d0 = c0 + 1;
        if (rand() < 0.5) {
          tri(a0, b0, d0);
          tri(a0, d0, c0);
        } else {
          tri(a0, b0, c0);
          tri(b0, d0, c0);
        }
      }
    }
    // round the crease edges off so faces bend into each other like paper, not like cut glass
    const rad = Math.max(2, Math.round(cs * o.soft));
    const bx = boxBlur(LGX, cols, rows, rad);
    const by = boxBlur(LGY, cols, rows, rad);
    const bl = boxBlur(LLN, cols, rows, 1);
    for (let k = 0; k < total; k++) {
      // the small creases gather in the busy areas; the big faces are everywhere
      const m = li === 0 ? 0.75 + busy[k] * 0.25 : Math.max(0.15, 0.7 + busy[k] * 0.7);
      GX[k] += bx[k] * m;
      GY[k] += by[k] * m;
      LN[k] += bl[k] * m;
    }
  });

  // A few long folds right across the sheet, where it was once folded or pressed flat
  for (let f = 0; f < o.folds; f++) {
    const fx = 0.15 + rand() * 0.7;
    const fy = (0.15 + rand() * 0.7) * (ih / iw);
    const ang = rand() * Math.PI;
    const tx = Math.cos(ang);
    const ty = Math.sin(ang);
    const amp = (0.08 + rand() * 0.07) * (rand() < 0.5 ? -1 : 1);
    const len = 0.45 + rand() * 0.5;
    const wid = 0.012 + rand() * 0.012;
    for (let r = 0; r < rows; r++) {
      const y = (r - mc) / iw - fy;
      for (let c = 0; c < cols; c++) {
        const x = (c - mc) / iw - fx;
        const along = x * tx + y * ty;
        const d = -x * ty + y * tx;
        const fall = Math.exp(-(along * along) / (len * len));
        if (fall < 0.02) continue;
        const g = amp * Math.tanh(d / wid) * fall;
        const k = r * cols + c;
        FX[k] += -ty * g;
        FY[k] += tx * g;
        LN[k] -= Math.exp(-(d * d) / (wid * wid * 0.5)) * fall * o.lineAmp * 0.35;
      }
    }
  }

  // Soft hills and dips across the whole sheet
  const hm = new Float32Array(total);
  const octave = (cell: number, amp: number) => {
    const nz = valueNoise(cols, rows, cell * iw, rand);
    for (let k = 0; k < total; k++) hm[k] += amp * nz[k];
  };
  octave(0.45, 0.05 * o.hills);
  octave(0.22, 0.02 * o.hills);
  const blur = boxBlur(hm, cols, rows, Math.max(2, Math.round(iw * 0.06)));

  // Outline warp: slow waves, stronger towards the edges, plus a pull at each corner (curl)
  const waves = Array.from({ length: 5 }, (_, j) => {
    const ang = rand() * Math.PI * 2;
    const f = j < 2 ? 4 + rand() * 3 : 9 + rand() * 7;
    return {
      fx: Math.cos(ang) * f,
      fy: Math.sin(ang) * f,
      px: rand() * 6.28,
      py: rand() * 6.28,
      a: j < 2 ? 0.3 + rand() * 0.2 : 0.1 + rand() * 0.1,
    };
  });
  const aspect = ih / iw;
  const corners = [
    [0, 0],
    [1, 0],
    [0, aspect],
    [1, aspect],
  ].map(([x, y]) => {
    const ang = rand() * Math.PI * 2;
    return { x, y, dx: Math.cos(ang) * o.curl * (0.5 + rand()), dy: Math.sin(ang) * o.curl * (0.5 + rand()) };
  });

  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(cols, rows);
  const n = iw * ih;
  const gx = new Float32Array(n);
  const gy = new Float32Array(n);
  const line = new Float32Array(n);
  const occ = new Float32Array(n);
  const edge = new Float32Array(n);
  const grain = new Uint8Array(n);
  const half = iw / 2;
  for (let r = 0; r < rows; r++) {
    const ru = Math.max(0, r - 1);
    const rd = Math.min(rows - 1, r + 1);
    const y = (r - mc) / iw;
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      const cl = Math.max(0, c - 1);
      const cr = Math.min(cols - 1, c + 1);
      const x = (c - mc) / iw;
      const hx = (hm[r * cols + cr] - hm[r * cols + cl]) * half;
      const hy = (hm[rd * cols + c] - hm[ru * cols + c]) * half;
      const sx = GX[k] + hx + FX[k];
      const sy = GY[k] + hy + FY[k];
      // nearness to the edge of the sheet (1 at the edge, 0 deep inside)
      const inside = Math.min(x, 1 - x, y, aspect - y);
      const near = Math.max(0, Math.min(1, 1 - inside / 0.22));
      let wx = 0;
      let wy = 0;
      for (const v of waves) {
        wx += v.a * Math.sin(x * v.fx + y * v.fy + v.px);
        wy += v.a * Math.sin(x * v.fy - y * v.fx + v.py);
      }
      const ew = o.warp * (0.35 + 0.9 * near * near);
      wx *= ew;
      wy *= ew;
      for (const q of corners) {
        const dd = (x - q.x) * (x - q.x) + (y - q.y) * (y - q.y);
        const fall = Math.exp(-dd / 0.03);
        wx += q.dx * fall;
        wy += q.dy * fall;
      }
      const dx = (sx - FX[k] * 0.85) * 0.32 + wx;
      const dy = (sy - FY[k] * 0.85) * 0.32 + wy;
      const p = k * 4;
      img.data[p] = 128 + Math.max(-127, Math.min(127, dx * 60));
      img.data[p + 1] = 128 + Math.max(-127, Math.min(127, dy * 60));
      img.data[p + 2] = 128;
      img.data[p + 3] = 255;
      const ir = r - mc;
      const ic = c - mc;
      if (ir >= 0 && ir < ih && ic >= 0 && ic < iw) {
        const j = ir * iw + ic;
        gx[j] = sx;
        gy[j] = sy;
        line[j] = LN[k];
        occ[j] = (hm[k] - blur[k]) * iw;
        edge[j] = near;
        grain[j] = Math.floor(rand() * 255);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return { iw, ih, gx, gy, line, occ, edge, grain, mapUrl: canvas.toDataURL('image/png') };
}

const REST: SurfaceOptions = {
  tris: [
    { cell: 0.26, amp: 0.06, line: 0.55 },
    { cell: 0.11, amp: 0.022, line: 0.45 },
    { cell: 0.05, amp: 0.008, line: 0.3 },
  ],
  lineAmp: 15,
  hills: 0.7,
  warp: 1.4,
  curl: 0.8,
  folds: 5,
  soft: 0.03,
};
const BALL: SurfaceOptions = {
  tris: [
    { cell: 0.1, amp: 0.035, line: 0.6 },
    { cell: 0.04, amp: 0.01, line: 0.3 },
  ],
  lineAmp: 22,
  hills: 0.5,
  warp: 0.6,
  curl: 0,
  folds: 0,
  soft: 0.04,
};

function fieldSize(w: number) {
  const res = Math.min(1, 360 / w);
  return { iw: 0, res };
}

function buildField(w: number, h: number, seed: number): Field | null {
  const { res } = fieldSize(w);
  const iw = Math.max(40, Math.round(w * res));
  const ih = Math.max(40, Math.round(h * res));
  const mc = Math.round(iw * 0.2);
  const rest = buildSurface(iw, ih, mc, seed, REST);
  if (!rest) return null;
  return { w, h, margin: (mc / iw) * w, rest };
}

/* Light the paper. Grey 128 is "no change" (the canvas blends in hard-light). */
function shade(s: Surface, canvas: HTMLCanvasElement, lx: number, ly: number, deep: number) {
  if (canvas.width !== s.iw || canvas.height !== s.ih) {
    canvas.width = s.iw;
    canvas.height = s.ih;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.createImageData(s.iw, s.ih);
  const d = img.data;
  const lz = 1;
  const ll = Math.hypot(lx, ly, lz);
  const Lx = lx / ll;
  const Ly = ly / ll;
  const Lz = lz / ll;
  const n = s.iw * s.ih;
  for (let j = 0; j < n; j++) {
    const nx = -s.gx[j] * 1.3;
    const ny = -s.gy[j] * 1.3;
    const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
    const diff = (nx * Lx + ny * Ly + Lz) * inv - Lz;
    // paper: faces turned away go soft grey, faces towards the light go near white
    let v = 134 + (diff > 0 ? diff * 70 : diff * 118 * deep);
    v += s.line[j];
    const hollow = s.occ[j] * 2;
    v += hollow < 0 ? Math.max(-18, hollow * 28) : Math.min(8, hollow * 12);
    v -= s.edge[j] * s.edge[j] * 14; // curled edges catch a little less light
    v += (s.grain[j] - 128) * 0.03;
    v = v < 0 ? 0 : v > 255 ? 255 : v;
    const o = j * 4;
    d[o] = v;
    d[o + 1] = v;
    d[o + 2] = v;
    d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/* ---------- motion ---------- */

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
interface Pose {
  y: number;
  r: number;
  sx: number;
  sy: number;
  k: number;
  ball: number;
  o: number;
}

/*
  One switch is a short stop-motion clip: a handful of held frames, each a fresh pose of the paper
  (new lumps on the outline, new creases, a jump in angle). Frames 0-3 scrunch the open poster into
  a tight round ball that gives a little hop, then the next poster takes over as the ball and pops
  open frame by frame.
*/
const FRAME_MS = 85;
const FRAMES = [
  { b: 0.3, s: 0.9, r: 1, y: -0.3, q: 0.012, t: 0.2 },
  { b: 0.62, s: 0.74, r: -2, y: -0.6, q: -0.02, t: 0.42 },
  { b: 0.88, s: 0.58, r: 3, y: -0.4, q: 0.02, t: 0.64 },
  { b: 1, s: 0.46, r: -4, y: 0, q: 0.015, t: 0.84 }, // a tight ball
  { b: 1, s: 0.45, r: 6, y: -1.2, q: -0.015, t: 1 }, // the ball gives a little hop
  { b: 1, s: 0.46, r: -3, y: 0, q: 0.012, t: 1 }, // the next poster, still a ball
  { b: 0.86, s: 0.58, r: 2, y: -0.4, q: -0.015, t: 0.8 },
  { b: 0.62, s: 0.74, r: -1.2, y: -0.4, q: 0.012, t: 0.58 },
  { b: 0.36, s: 0.87, r: 0.6, y: -0.2, q: -0.008, t: 0.36 },
  { b: 0.14, s: 0.96, r: -0.2, y: 0, q: 0.004, t: 0.16 },
  { b: 0.03, s: 1, r: 0, y: 0, q: 0, t: 0.04 },
];
const LAST_OLD_FRAME = 4;
const FIRST_BALL_FRAME = 5;

function framePose(f: number, baseTilt: number, rest: number): Pose {
  const fr = FRAMES[Math.max(0, Math.min(FRAMES.length - 1, f))];
  return {
    y: fr.y,
    r: baseTilt + fr.r,
    sx: fr.s * (1 + fr.q),
    sy: fr.s * (1 - fr.q),
    k: rest + (BALL_K - rest) * fr.b,
    ball: fr.b,
    o: 1,
  };
}

/* Outline of the sheet: a rectangle at rest, a lumpy round ball when crumpled (percent of the sheet box) */
function makeOutline(seed: number, aspect: number) {
  const rand = rng(seed);
  const pts: { rx: number; ry: number; bx: number; by: number; lag: number }[] = [];
  const lumps = [3, 5, 7].map((n, j) => ({ n, p: rand() * 6.28, a: [0.06, 0.04, 0.025][j] }));
  for (let i = 0; i < EDGE_POINTS; i++) {
    const a = (i / EDGE_POINTS) * Math.PI * 2 + (rand() - 0.5) * 0.08;
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    // ball: a round ball with a few soft lumps, like real scrunched paper
    const lumpy = (ang: number) => 1 + lumps.reduce((acc, l) => acc + l.a * Math.sin(ang * l.n + l.p), 0);
    // rest: where this direction meets a slightly enlarged box, so the wavy edge is never cut
    const ex = 0.62;
    const ey = 0.62;
    const tRect = Math.min(ex / Math.abs(cx || 1e-6), ey / Math.abs(cy || 1e-6));
    // the ball is sized in sheet widths so it stays round on a tall sheet
    const rad = 0.43 * (0.96 + rand() * 0.08);
    const corner = Math.abs(Math.abs(cx) - Math.abs(cy)) < 0.25 ? 1 : 0;
    pts.push({
      rx: 50 + cx * tRect * 100,
      ry: 50 + cy * tRect * 100,
      bx: 50 + cx * rad * lumpy(a) * 100,
      by: 50 + (cy * rad * lumpy(a) * 100) / aspect,
      lag: corner ? 0 : 0.08 + rand() * 0.22, // corners fold in first
    });
  }
  return pts;
}

function outlinePath(pts: ReturnType<typeof makeOutline>, ball: number) {
  if (ball <= 0.001) return 'none';
  return `polygon(${pts
    .map((p) => {
      const b = clamp01((ball - p.lag * (1 - ball)) / 1);
      const e = b * b * (3 - 2 * b);
      return `${(p.rx + (p.bx - p.rx) * e).toFixed(2)}% ${(p.ry + (p.by - p.ry) * e).toFixed(2)}%`;
    })
    .join(', ')})`;
}

function splitTitle(title: string) {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return [words.join(' '), ''];
  const cut = Math.floor(words.length / 2);
  return [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
}

/* ---------- the 3D crumple played during the switch ---------- */
/*
  During the switch the poster is printed onto a real folding sheet (hand-written WebGL, no
  libraries). Big folds bend whole parts of the paper over and behind along crisp creases, each
  flat plane catches its own light, and the last folds and a squeeze turn it into a crumpled lump.
*/

const MESH_X = 56;
const MESH_Y = 74;

interface Fold {
  cx: number;
  cy: number;
  cz: number;
  nx: number;
  ny: number;
  nz: number;
  ax: number;
  ay: number;
  az: number;
  angle: number;
  at: number;
}

function makeFolds(seed: number, w: number, h: number): Fold[] {
  const rand = rng(seed);
  const folds: Fold[] = [];
  const count = 14;
  for (let k = 0; k < count; k++) {
    const early = k < 6;
    const phi = rand() * Math.PI * 2;
    let nx = Math.cos(phi);
    let ny = Math.sin(phi);
    let nz = early ? 0 : (rand() - 0.5) * 0.4;
    const nl = Math.hypot(nx, ny, nz);
    nx /= nl;
    ny /= nl;
    nz /= nl;
    // the crease sits off the middle and only the outer flap bends, so the poster's middle keeps facing you
    const half = Math.abs(nx) * w * 0.5 + Math.abs(ny) * h * 0.5;
    const off = half * (early ? 0.2 + rand() * 0.45 : 0.12 + rand() * 0.55);
    const along = (rand() - 0.5) * 0.6;
    const cx = nx * off - ny * along * w * 0.5;
    const cy = ny * off + nx * along * h * 0.5;
    // the crease line lies in the fold plane and runs across the sheet
    let ax = -ny;
    let ay = nx;
    const al = Math.hypot(ax, ay) || 1;
    ax /= al;
    ay /= al;
    // folds zigzag back and forth (valley, mountain), so every plane still faces you, each lit its own way
    const sign = k % 2 === 0 ? 1 : -1;
    const angle = sign * (early ? 0.8 + rand() * 0.5 : 0.45 + rand() * 0.5);
    folds.push({ cx, cy, cz: 0, nx, ny, nz, ax, ay, az: 0, angle, at: early ? (k / 6) * 0.4 : 0.4 + ((k - 6) / (count - 6)) * 0.45 });
  }
  return folds;
}

interface Sheet3D {
  w: number;
  h: number;
  base: Float32Array;
  noise: Float32Array;
  uv: Float32Array;
  index: Uint16Array;
}

function makeSheet3D(w: number, h: number, seed: number): Sheet3D {
  const n = (MESH_X + 1) * (MESH_Y + 1);
  const base = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const rand = rng(seed);
  const n1 = valueNoise(MESH_X + 1, MESH_Y + 1, 9, rand);
  const n2 = valueNoise(MESH_X + 1, MESH_Y + 1, 3.5, rand);
  const noise = new Float32Array(n);
  for (let j = 0; j <= MESH_Y; j++) {
    for (let i = 0; i <= MESH_X; i++) {
      const k = j * (MESH_X + 1) + i;
      const u = i / MESH_X;
      const v = j / MESH_Y;
      base[k * 3] = (u - 0.5) * w;
      base[k * 3 + 1] = (v - 0.5) * h;
      base[k * 3 + 2] = 0;
      uv[k * 2] = u;
      uv[k * 2 + 1] = v;
      noise[k] = n1[k] * 0.7 + n2[k] * 0.3;
    }
  }
  const index = new Uint16Array(MESH_X * MESH_Y * 6);
  let q = 0;
  for (let j = 0; j < MESH_Y; j++) {
    for (let i = 0; i < MESH_X; i++) {
      const a = j * (MESH_X + 1) + i;
      const b = a + 1;
      const c = a + MESH_X + 1;
      const d = c + 1;
      index.set([a, c, b, b, c, d], q);
      q += 6;
    }
  }
  return { w, h, base, noise, uv, index };
}

/* Fold the sheet: t = 0 flat, t = 1 a crumpled lump */
function crumple(sh: Sheet3D, folds: Fold[], t: number, out: Float32Array) {
  out.set(sh.base);
  const n = sh.base.length / 3;
  const W = sh.w;
  const crinkle = W * 0.04 * Math.min(1, t * 1.6);
  for (let k = 0; k < n; k++) out[k * 3 + 2] += sh.noise[k] * crinkle;
  const band = W * 0.014;
  for (const f of folds) {
    const amt = clamp01((t - f.at) / 0.22);
    if (amt <= 0) continue;
    const full = f.angle * amt * amt * (3 - 2 * amt);
    for (let k = 0; k < n; k++) {
      const px = out[k * 3] - f.cx;
      const py = out[k * 3 + 1] - f.cy;
      const pz = out[k * 3 + 2] - f.cz;
      const d = px * f.nx + py * f.ny + pz * f.nz;
      if (d <= -band) continue;
      const sm = d >= band ? 1 : ((d + band) / (2 * band)) ** 2 * (3 - (2 * (d + band)) / (2 * band));
      const th = full * sm;
      const c = Math.cos(th);
      const si = Math.sin(th);
      // rotate about the crease line (Rodrigues)
      const dot = px * f.ax + py * f.ay + pz * f.az;
      const cxp = f.ay * pz - f.az * py;
      const cyp = f.az * px - f.ax * pz;
      const czp = f.ax * py - f.ay * px;
      out[k * 3] = f.cx + px * c + cxp * si + f.ax * dot * (1 - c);
      out[k * 3 + 1] = f.cy + py * c + cyp * si + f.ay * dot * (1 - c);
      out[k * 3 + 2] = f.cz + pz * c + czp * si + f.az * dot * (1 - c);
    }
  }
  // the paper draws in as it crumples, and the last frames press it into a round lump
  const e = t * t * (3 - 2 * t);
  const shrink = 1 - 0.42 * e;
  const press = clamp01((t - 0.5) / 0.5);
  const pe = press * press * (3 - 2 * press);
  const R = W * 0.34;
  for (let k = 0; k < n; k++) {
    let x = out[k * 3] * shrink;
    let y = out[k * 3 + 1] * shrink;
    let z = out[k * 3 + 2] * shrink;
    if (pe > 0) {
      const r = Math.hypot(x, y);
      if (r > R * 0.4) {
        const target = R * 0.4 + (r - R * 0.4) * 0.3;
        const m = 1 + (target / r - 1) * pe;
        x *= m;
        y *= m;
      }
      // a ball bulges towards you in the middle and falls away at its edge
      const q = Math.min(1, Math.hypot(x, y) / R);
      z = z * (1 - 0.4 * pe) + R * 0.9 * pe * Math.sqrt(Math.max(0, 1 - q * q));
    }
    out[k * 3] = x;
    out[k * 3 + 1] = y;
    out[k * 3 + 2] = z;
  }
}

/* Print the poster as it looks right now onto a canvas, so the folding sheet carries the same words */
function paintPoster(sheet: HTMLElement, slot: HTMLElement, shadeCanvas: HTMLCanvasElement | null, shadeAlpha: number, partClasses: string[]) {
  const prev = slot.style.transform;
  slot.style.transform = 'none';
  const box = sheet.getBoundingClientRect();
  if (box.width < 4 || box.height < 4) {
    slot.style.transform = prev;
    return null;
  }
  const scale = Math.min(Math.min(2, window.devicePixelRatio || 1), 1024 / box.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.width * scale);
  canvas.height = Math.round(box.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    slot.style.transform = prev;
    return null;
  }
  ctx.scale(scale, scale);
  const sheetStyle = getComputedStyle(sheet);
  ctx.fillStyle = sheetStyle.backgroundColor;
  ctx.fillRect(0, 0, box.width, box.height);
  const els = sheet.querySelectorAll<HTMLElement>(partClasses.map((c) => `.${c}`).join(','));
  const range = document.createRange();
  els.forEach((el) => {
    const cs = getComputedStyle(el);
    const bw = parseFloat(cs.borderTopWidth) || 0;
    if (bw > 0) {
      const r = el.getBoundingClientRect();
      ctx.strokeStyle = cs.borderTopColor;
      ctx.lineWidth = bw;
      ctx.beginPath();
      const x = r.left - box.left + bw / 2;
      const y = r.top - box.top + bw / 2;
      const rw = r.width - bw;
      const rh = r.height - bw;
      const rad = Math.min(rh / 2, rw / 2);
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + rw, y, x + rw, y + rh, rad);
      ctx.arcTo(x + rw, y + rh, x, y + rh, rad);
      ctx.arcTo(x, y + rh, x, y, rad);
      ctx.arcTo(x, y, x + rw, y, rad);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.fillStyle = cs.color;
    ctx.textBaseline = 'alphabetic';
    const spaced = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    if ('letterSpacing' in spaced) spaced.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    const upper = cs.textTransform === 'uppercase';
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode() as Text | null;
    while (node) {
      const text = node.data;
      let run = '';
      let runLeft = 0;
      let runTop = 0;
      let runRight = 0;
      const flush = () => {
        if (!run) return;
        const m = ctx.measureText(run);
        const asc = m.fontBoundingBoxAscent ?? parseFloat(cs.fontSize) * 0.8;
        ctx.fillText(run, runLeft - box.left, runTop - box.top + asc);
        run = '';
      };
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (/\s/.test(ch) || ch === '­') {
          flush();
          continue;
        }
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rects = range.getClientRects();
        if (!rects.length) continue;
        const r = rects[0];
        if (run && (Math.abs(r.top - runTop) > 1 || Math.abs(r.left - runRight) > 2)) flush();
        if (!run) {
          runLeft = r.left;
          runTop = r.top;
        }
        run += upper ? ch.toUpperCase() : ch;
        runRight = r.right;
      }
      flush();
      node = walker.nextNode() as Text | null;
    }
  });
  if (shadeCanvas && shadeCanvas.width > 0) {
    ctx.globalCompositeOperation = 'hard-light';
    ctx.globalAlpha = shadeAlpha;
    ctx.drawImage(shadeCanvas, 0, 0, box.width, box.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  slot.style.transform = prev;
  return { canvas, w: box.width, h: box.height, paper: sheetStyle.backgroundColor };
}

const VERT = `
attribute vec3 aPos;
attribute vec2 aUv;
uniform vec2 uStage;
uniform vec2 uCenter;
uniform float uRot;
uniform float uD;
varying vec2 vUv;
varying vec3 vP;
void main() {
  vUv = aUv;
  vP = aPos;
  float c = cos(uRot);
  float s = sin(uRot);
  vec2 r = vec2(aPos.x * c - aPos.y * s, aPos.x * s + aPos.y * c);
  float w = uD - aPos.z;
  vec2 sp = uCenter + r * (uD / w);
  gl_Position = vec4((sp.x / uStage.x * 2.0 - 1.0) * w, (1.0 - sp.y / uStage.y * 2.0) * w, (-aPos.z / uD) * w, w);
}`;

const FRAG = `
#extension GL_OES_standard_derivatives : enable
precision mediump float;
uniform sampler2D uTex;
uniform vec3 uPaper;
uniform float uFront;
varying vec2 vUv;
varying vec3 vP;
void main() {
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
  if (n.z < 0.0) n = -n;
  vec3 l = normalize(vec3(-0.6, -0.5, 0.62));
  float dif = clamp(dot(n, l), 0.0, 1.0);
  float lit = 0.34 + 0.78 * dif + 0.1 * pow(dif, 12.0);
  bool front = (gl_FrontFacing ? 1.0 : -1.0) * uFront > 0.0;
  vec3 col = front ? texture2D(uTex, vUv).rgb : uPaper * 0.96;
  gl_FragColor = vec4(col * lit, 1.0);
}`;

interface GLView {
  gl: WebGLRenderingContext;
  canvas: HTMLCanvasElement;
  prog: WebGLProgram;
  pos: WebGLBuffer;
  uvBuf: WebGLBuffer;
  idx: WebGLBuffer;
  tex: WebGLTexture;
  count: number;
  meshKey: string;
  loc: Record<string, WebGLUniformLocation | null>;
}

function makeGLView(canvas: HTMLCanvasElement): GLView | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl || !gl.getExtension('OES_standard_derivatives')) return null;
  const shader = (type: number, src: string) => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
  };
  const vs = shader(gl.VERTEX_SHADER, VERT);
  const fs = shader(gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram();
  const pos = gl.createBuffer();
  const uvBuf = gl.createBuffer();
  const idx = gl.createBuffer();
  const tex = gl.createTexture();
  if (!vs || !fs || !prog || !pos || !uvBuf || !idx || !tex) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  const loc: GLView['loc'] = {};
  for (const name of ['uStage', 'uCenter', 'uRot', 'uD', 'uTex', 'uPaper', 'uFront']) loc[name] = gl.getUniformLocation(prog, name);
  return { gl, canvas, prog, pos, uvBuf, idx, tex, count: 0, meshKey: '', loc };
}

function parseRgb(c: string) {
  const m = c.match(/[\d.]+/g);
  return m ? [Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255] : [1, 1, 1];
}

interface PaperSide {
  printed: NonNullable<ReturnType<typeof paintPoster>>;
  sheet: Sheet3D;
  folds: Fold[];
}
interface PaperPair {
  from: PaperSide | null;
  to: PaperSide;
}

/* ---------- crumple it with your hand (camera) ---------- */
/*
  The hand tracker is loaded from the web only after a visitor presses the camera button. It finds
  21 points on the hand in each video frame; an open hand that closes into a fist crumples the paper.
*/
const HAND_LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

interface HandPoint {
  x: number;
  y: number;
  z: number;
}
interface HandTracker {
  detectForVideo(video: HTMLVideoElement, time: number): { landmarks: HandPoint[][] };
  close(): void;
}
interface HandLib {
  FilesetResolver: { forVisionTasks(path: string): Promise<unknown> };
  HandLandmarker: { createFromOptions(files: unknown, options: object): Promise<HandTracker> };
}

/* How open the hand is: fingertips' distance from the wrist, measured in palm lengths (about 2 open, 1 in a fist) */
function handOpenness(p: HandPoint[]) {
  const d = (a: HandPoint, b: HandPoint) => Math.hypot(a.x - b.x, a.y - b.y);
  const palm = d(p[0], p[9]) || 1e-6;
  return [8, 12, 16, 20].reduce((sum, i) => sum + d(p[i], p[0]), 0) / 4 / palm;
}

/* ---------- component ---------- */

export default function CrumpledPoster({
  posters = DEFAULT_POSTERS,
  crumpleStrength = 1,
  secondsPerPoster = 4,
  crumpleSpeed = 1,
  areaLabel = 'Posters',
  nextLabel = 'Crumple it into the next poster',
  handControl = false,
  handLabel = 'Crumple it with your hand',
  handHint = 'Open your hand, then squeeze it into a fist',
  handOffLabel = 'Turn camera off',
  className,
}: CrumpledPosterProps) {
  const uid = useId().replace(/:/g, '');
  const list = useMemo(() => (posters.length ? posters : DEFAULT_POSTERS).slice(0, MAX_POSTERS), [posters]);
  const speed = Math.max(0.5, Math.min(2, crumpleSpeed));
  const frameMsRef = useRef(FRAME_MS);
  frameMsRef.current = FRAME_MS / speed;
  const total = list.length;
  const rest = Math.max(0.3, Math.min(2, crumpleStrength));

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const sheetRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadeRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const ballShadeRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const ballLayerRefs = useRef<(HTMLDivElement | null)[]>([]);
  // two fixed crumple filters per poster: open paper and balled-up paper (never changed mid-switch)
  const filterRefs = useRef<(SVGFilterElement | null)[]>([]);
  const imageRefs = useRef<(SVGFEImageElement | null)[]>([]);
  const dispRefs = useRef<(SVGFEDisplacementMapElement | null)[]>([]);
  const ballFilterRefs = useRef<(SVGFilterElement | null)[]>([]);
  const ballImageRefs = useRef<(SVGFEImageElement | null)[]>([]);
  const ballDispRefs = useRef<(SVGFEDisplacementMapElement | null)[]>([]);

  const engine = useRef({
    fields: [] as (Field | null)[],
    balls: [] as Surface[],
    ballShades: [] as HTMLCanvasElement[],
    outlines: [] as ReturnType<typeof makeOutline>[],
    last: [] as string[],
    anim: null as null | { from: number; to: number; t0: number; paper?: PaperPair },
    view: undefined as GLView | null | undefined,
    glKey: '',
    shown: 0,
    light: { x: -0.7, y: -0.9, tx: -0.7, ty: -0.9, lastX: 99, lastY: 99 },
    inView: false,
    entered: false,
    reduced: false,
    raf: 0,
    seed: 11,
    size: { w: 0, h: 0 },
    restK: rest,
    total,
    wake: () => {},
  });
  engine.current.restK = rest;
  engine.current.total = total;

  const applyField = useCallback((i: number) => {
    const e = engine.current;
    const f = e.fields[i];
    const filter = filterRefs.current[i];
    const image = imageRefs.current[i];
    const ballFilter = ballFilterRefs.current[i];
    const ballImage = ballImageRefs.current[i];
    const canvas = shadeRefs.current[i];
    const ballCanvas = ballShadeRefs.current[i];
    if (!f || !filter || !image || !ballFilter || !ballImage || !canvas) return;
    const m = f.margin;
    dispRefs.current[i]?.setAttribute('scale', (e.restK * f.w * 0.09).toFixed(2));
    ballDispRefs.current[i]?.setAttribute('scale', (BALL_K * f.w * 0.09).toFixed(2));
    canvas.style.opacity = Math.min(1, 0.55 + e.restK * 0.28).toFixed(3);
    for (const el of [filter, image, ballFilter, ballImage]) {
      el.setAttribute('x', String(-m));
      el.setAttribute('y', String(-m));
      el.setAttribute('width', String(f.w + m * 2));
      el.setAttribute('height', String(f.h + m * 2));
    }
    image.setAttribute('href', f.rest.mapUrl);
    // the ball creases are set up once; frames only change cheap things (outline, size, angle)
    const ballSurface = e.balls[i % Math.max(1, e.balls.length)];
    const ballShaded = e.ballShades[i % Math.max(1, e.ballShades.length)];
    if (ballSurface) ballImage.setAttribute('href', ballSurface.mapUrl);
    if (ballCanvas && ballShaded) {
      ballCanvas.width = ballShaded.width;
      ballCanvas.height = ballShaded.height;
      ballCanvas.getContext('2d')?.drawImage(ballShaded, 0, 0);
    }
    shade(f.rest, canvas, e.light.x, e.light.y, 1);
    e.last[i] = '';
  }, []);

  const rebuild = useCallback(
    (i: number) => {
      const e = engine.current;
      if (!e.size.w) return;
      e.seed = (e.seed * 48271 + 11) % 2147483647;
      e.fields[i] = buildField(e.size.w, e.size.h, e.seed + i * 977);
      applyField(i);
    },
    [applyField],
  );

  /* Print both posters onto folding 3D sheets for the switch (falls back to the flat crumple without WebGL) */
  const preparePaper = useCallback((from: number, to: number): PaperPair | null => {
    const e = engine.current;
    const canvas = glCanvasRef.current;
    if (!canvas) return null;
    if (e.view === undefined) e.view = makeGLView(canvas);
    if (!e.view) return null;
    const side = (i: number): PaperSide | null => {
      const sheet = sheetRefs.current[i];
      const slot = slotRefs.current[i];
      if (!sheet || !slot) return null;
      const printed = paintPoster(sheet, slot, shadeRefs.current[i], Math.min(1, 0.55 + e.restK * 0.28), [
        styles.title,
        styles.paragraph,
        styles.subtitle,
      ]);
      if (!printed) return null;
      e.seed = (e.seed * 48271 + 11) % 2147483647;
      return { printed, sheet: makeSheet3D(printed.w, printed.h, e.seed), folds: makeFolds(e.seed + 17, printed.w, printed.h) };
    };
    const toSide = side(to);
    if (!toSide) return null;
    return { from: from >= 0 ? side(from) : null, to: toSide };
  }, []);

  /* Draw one held frame of the folding paper */
  const drawPaper = useCallback((side: PaperSide | null, i: number, f: number, tilt: number) => {
    const e = engine.current;
    const v = e.view;
    const canvas = glCanvasRef.current;
    const stage = stageRef.current;
    const slot = i >= 0 ? slotRefs.current[i] : null;
    if (!v || !canvas || !stage) return;
    const gl = v.gl;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const sw = stage.clientWidth;
    const shh = stage.clientHeight;
    const cw = Math.round(sw * dpr);
    const ch = Math.round(shh * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!side || f < 0 || !slot) {
      canvas.style.opacity = '0';
      return;
    }
    const fr = FRAMES[Math.max(0, Math.min(FRAMES.length - 1, f))];
    const sh = side.sheet;
    const pos = new Float32Array(sh.base.length);
    crumple(sh, side.folds, fr.t, pos);
    gl.useProgram(v.prog);
    const key = `${side.printed.canvas.width}x${side.printed.canvas.height}:${side.sheet.base.length}:${side.sheet.w}`;
    gl.bindBuffer(gl.ARRAY_BUFFER, v.uvBuf);
    if (v.meshKey !== key) {
      gl.bufferData(gl.ARRAY_BUFFER, sh.uv, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, v.idx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sh.index, gl.STATIC_DRAW);
      v.count = sh.index.length;
      v.meshKey = key;
    }
    const aUv = gl.getAttribLocation(v.prog, 'aUv');
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, v.pos);
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    const aPos = gl.getAttribLocation(v.prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, v.idx);
    // the printed poster is uploaded once per side
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, v.tex);
    if (e.glKey !== `${i}:${side.printed.canvas.width}:${side.sheet.base[0]}:${side.folds[0]?.angle}`) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, side.printed.canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      e.glKey = `${i}:${side.printed.canvas.width}:${side.sheet.base[0]}:${side.folds[0]?.angle}`;
    }
    const [pr, pg, pb] = parseRgb(side.printed.paper);
    gl.uniform2f(v.loc.uStage, sw, shh);
    gl.uniform2f(
      v.loc.uCenter,
      slot.offsetLeft + slot.offsetWidth / 2,
      slot.offsetTop + slot.offsetHeight / 2 + (fr.y / 100) * slot.offsetHeight,
    );
    gl.uniform1f(v.loc.uRot, ((tilt + fr.r) * Math.PI) / 180);
    gl.uniform1f(v.loc.uD, sh.w * 3.2);
    gl.uniform1i(v.loc.uTex, 0);
    gl.uniform3f(v.loc.uPaper, pr, pg, pb);
    gl.uniform1f(v.loc.uFront, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.drawElements(gl.TRIANGLES, v.count, gl.UNSIGNED_SHORT, 0);
    canvas.style.opacity = '1';
  }, []);

  /* Crumple the open poster into a ball and open the next one out of it */
  const next = useCallback(() => {
    const e = engine.current;
    if (e.anim || e.total < 2) return;
    const to = (e.shown + 1) % e.total;
    if (!e.reduced) e.anim = { from: e.shown, to, t0: performance.now(), paper: preparePaper(e.shown, to) ?? undefined };
    e.shown = to;
    e.wake();
  }, []);

  /* Camera: an open hand closing into a fist crumples the paper */
  const [cam, setCam] = useState<'off' | 'loading' | 'on'>('off');
  const videoRef = useRef<HTMLVideoElement>(null);
  const hand = useRef({ alive: false, stream: null as MediaStream | null, tracker: null as HandTracker | null, timer: 0, openAt: 0 });

  const stopCamera = useCallback(() => {
    const h = hand.current;
    h.alive = false;
    window.clearInterval(h.timer);
    h.stream?.getTracks().forEach((t) => t.stop());
    h.stream = null;
    h.tracker?.close();
    h.tracker = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCam('off');
  }, []);

  const startCamera = useCallback(async () => {
    const h = hand.current;
    const video = videoRef.current;
    if (!video || h.alive || !navigator.mediaDevices?.getUserMedia) return;
    h.alive = true;
    setCam('loading');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: false });
      if (!h.alive) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      h.stream = stream;
      video.srcObject = stream;
      await video.play();
      const lib = (await import(/* @vite-ignore */ `${HAND_LIB}/vision_bundle.mjs`)) as HandLib;
      const files = await lib.FilesetResolver.forVisionTasks(`${HAND_LIB}/wasm`);
      const tracker = await lib.HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
      });
      if (!h.alive) {
        tracker.close();
        return;
      }
      h.tracker = tracker;
      setCam('on');
      h.timer = window.setInterval(() => {
        if (!h.tracker || video.readyState < 2) return;
        const found = h.tracker.detectForVideo(video, performance.now()).landmarks[0];
        if (!found) return;
        const open = handOpenness(found);
        const now = performance.now();
        if (open > 1.55) h.openAt = now;
        else if (open < 1.15 && h.openAt && now - h.openAt < 900) {
          h.openAt = 0;
          next();
        }
      }, 70);
    } catch {
      stopCamera();
    }
  }, [next, stopCamera]);

  useEffect(() => {
    if (!handControl) stopCamera();
    return () => stopCamera();
  }, [handControl, stopCamera]);

  /* Size and paper */
  useEffect(() => {
    const e = engine.current;
    const first = sheetRefs.current[0];
    if (!first) return;
    let timer = 0;
    const measure = () => {
      const w = first.offsetWidth;
      const h = first.offsetHeight;
      if (Math.abs(w - e.size.w) < 2 && Math.abs(h - e.size.h) < 2) return;
      e.size = { w, h };
      const { res } = fieldSize(w);
      const iw = Math.max(40, Math.round(w * res));
      const ih = Math.max(40, Math.round(h * res));
      // a few differently crumpled balls (one per poster); each is set up once
      e.balls = [];
      e.ballShades = [];
      for (let v = 0; v < 3; v++) {
        const b = buildSurface(iw, ih, Math.round(iw * 0.2), 4242 + v * 1013, BALL);
        if (!b) continue;
        const c = document.createElement('canvas');
        shade(b, c, -0.7, -0.9, 1.3);
        e.balls.push(b);
        e.ballShades.push(c);
      }
      e.outlines = FRAMES.map((_, f) => makeOutline(777 + f * 131, h / w));
      for (let i = 0; i < e.total; i++) rebuild(i);
      e.wake();
    };
    measure();
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 120);
    });
    ro.observe(first);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
  }, [rebuild, total, list]);

  /* A new crumple strength only changes the fixed filter depth */
  useEffect(() => {
    for (let i = 0; i < total; i++) applyField(i);
  }, [rest, total, applyField]);

  /* Frame loop: the crumple-and-open, a slow sway, the light following the pointer */
  useEffect(() => {
    const e = engine.current;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    e.reduced = mq.matches;
    const onMq = () => {
      e.reduced = mq.matches;
      e.wake();
    };
    mq.addEventListener('change', onMq);

    let paperKey = '';
    const render = (now: number) => {
      let paperSide: PaperSide | null = null;
      let paperI = -1;
      let paperF = -1;
      let paperTilt = 0;
      for (let i = 0; i < e.total; i++) {
        const tilt = BASE_TILT[i % 3];
        let p: Pose = { y: 0, r: tilt, sx: 1, sy: 1, k: e.restK, ball: 0, o: i === e.shown ? 1 : 0 };
        let f = -1;
        if (e.anim) {
          f = Math.floor((now - e.anim.t0) / frameMsRef.current);
          if (e.anim.from < 0) f = Math.max(f, FIRST_BALL_FRAME);
          const fromTilt = e.anim.from >= 0 ? BASE_TILT[e.anim.from % 3] : tilt;
          if (i === e.anim.from) {
            p = f <= LAST_OLD_FRAME ? framePose(f, fromTilt, e.restK) : { ...p, o: 0 };
          } else if (i === e.anim.to) {
            p = f >= FIRST_BALL_FRAME ? framePose(f, tilt, e.restK) : { ...p, o: 0 };
          } else f = -1;
          // with the 3D paper, the flat poster steps aside while its folding copy plays
          const paper = e.anim.paper;
          const mine = paper && (i === e.anim.from ? paper.from : i === e.anim.to ? paper.to : null);
          if (paper && f >= 0 && p.o > 0 && mine) {
            paperSide = mine;
            paperI = i;
            paperF = Math.min(f, FRAMES.length - 1);
            paperTilt = i === e.anim.from ? fromTilt : tilt;
            p = { y: 0, r: paperTilt, sx: 1, sy: 1, k: e.restK, ball: 0, o: 0 };
          }
        } else if (!e.entered && !e.reduced && i === e.shown) {
          f = FIRST_BALL_FRAME;
          p = { ...framePose(f, tilt, e.restK), o: 0 }; // waits as a ball until it is seen
        }
        if (i === e.shown && !e.reduced && !e.anim) {
          p.r += Math.sin(now / 4100 + i) * 0.8;
          p.y += Math.sin(now / 3300 + i * 2) * 0.6;
        }
        const slot = slotRefs.current[i];
        if (slot) {
          slot.style.transform = `translateY(${p.y.toFixed(2)}%) rotate(${p.r.toFixed(2)}deg) scale(${p.sx.toFixed(4)}, ${p.sy.toFixed(4)})`;
          slot.style.opacity = p.o.toFixed(3);
          // the poster that comes next stays drawn (invisible) so it is ready the moment it opens
          const upcoming = e.total > 1 && i === (e.shown + 1) % e.total;
          slot.style.visibility = p.o > 0 || upcoming ? 'visible' : 'hidden';
          slot.style.zIndex = i === e.shown ? '2' : '1';
        }
        // per frame only cheap things change: the ball layer fades in or out and the outline gathers
        const key = p.ball <= 0.001 ? 'rest' : `f${f}`;
        if (key === e.last[i]) continue;
        e.last[i] = key;
        const layer = ballLayerRefs.current[i];
        if (layer) layer.style.opacity = clamp01((p.ball - 0.4) / 0.5).toFixed(3);
        const outline = e.outlines[Math.max(0, f)];
        if (slot && outline) slot.style.clipPath = outlinePath(outline, p.ball);
      }
      const key = paperSide ? `${paperI}:${paperF}` : '';
      if (key !== paperKey) {
        paperKey = key;
        drawPaper(paperSide, paperI, paperF, paperTilt);
      }
    };

    const frame = (now: number) => {
      e.raf = 0;
      if (e.anim && now - e.anim.t0 >= FRAMES.length * frameMsRef.current) {
        const out = e.anim.from;
        e.anim = null;
        if (out >= 0 && out !== e.shown) window.setTimeout(() => rebuild(out), 700); // fresh creases next time, after the switch has settled
      }
      const L = e.light;
      L.x += (L.tx - L.x) * 0.1;
      L.y += (L.ty - L.y) * 0.1;
      if (Math.abs(L.x - L.lastX) > 0.012 || Math.abs(L.y - L.lastY) > 0.012) {
        const f = e.fields[e.shown];
        const c = shadeRefs.current[e.shown];
        if (f && c) shade(f.rest, c, L.x, L.y, 1);
        L.lastX = L.x;
        L.lastY = L.y;
      }
      render(now);
      const lightMoving = Math.abs(L.tx - L.x) > 0.012 || Math.abs(L.ty - L.y) > 0.012;
      if (e.inView && (!e.reduced || e.anim || lightMoving)) e.raf = requestAnimationFrame(frame);
    };

    e.wake = () => {
      if (!e.raf) e.raf = requestAnimationFrame(frame);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        e.inView = entry.isIntersecting;
        if (e.inView && !e.entered) {
          e.entered = true;
          // the first poster springs open out of a ball
          if (!e.reduced) e.anim = { from: -1, to: e.shown, t0: performance.now() - FIRST_BALL_FRAME * frameMsRef.current };
        }
        if (e.inView) e.wake();
      },
      { threshold: 0.25 },
    );
    if (rootRef.current) io.observe(rootRef.current);
    render(performance.now());

    // Safety net: if the opening never got to play (hidden tab, a still capture), just show the poster
    const fallback = window.setTimeout(() => {
      const playing = e.anim && performance.now() - e.anim.t0 < FRAMES.length * frameMsRef.current * 2;
      if (!playing && (!e.entered || !e.raf)) {
        e.entered = true;
        e.anim = null;
        render(performance.now());
      }
    }, 1500);

    return () => {
      window.clearTimeout(fallback);
      io.disconnect();
      mq.removeEventListener('change', onMq);
      if (e.raf) cancelAnimationFrame(e.raf);
      e.raf = 0;
    };
  }, [total, rebuild, drawPaper]);

  /* Cycle on its own; it waits while the poster is off-screen or the tab is hidden */
  useEffect(() => {
    if (total < 2) return;
    const id = window.setInterval(
      () => {
        const e = engine.current;
        // while a visitor is using their hand, the posters only change when they make a fist
        if (e.inView && !document.hidden && !hand.current.alive) next();
      },
      Math.max(2.5, secondsPerPoster) * 1000 + (FRAMES.length * FRAME_MS) / speed,
    );
    return () => window.clearInterval(id);
  }, [secondsPerPoster, speed, total, next]);

  return (
    <div
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      role="region"
      aria-label={areaLabel}
    >
      <svg className={styles.defs} aria-hidden="true" focusable="false">
        {list.map((_, i) => (
          <g key={i}>
            <filter
              id={`${uid}-crumple-${i}`}
              ref={(el) => {
                filterRefs.current[i] = el;
              }}
              filterUnits="userSpaceOnUse"
              primitiveUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                ref={(el) => {
                  imageRefs.current[i] = el;
                }}
                preserveAspectRatio="none"
                result="map"
              />
              <feDisplacementMap
                ref={(el) => {
                  dispRefs.current[i] = el;
                }}
                in="SourceGraphic"
                in2="map"
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
            <filter
              id={`${uid}-ball-${i}`}
              ref={(el) => {
                ballFilterRefs.current[i] = el;
              }}
              filterUnits="userSpaceOnUse"
              primitiveUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                ref={(el) => {
                  ballImageRefs.current[i] = el;
                }}
                preserveAspectRatio="none"
                result="map"
              />
              <feDisplacementMap
                ref={(el) => {
                  ballDispRefs.current[i] = el;
                }}
                in="SourceGraphic"
                in2="map"
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </g>
        ))}
      </svg>

      <div
        ref={stageRef}
        className={styles.stage}
      >
        {list.map((p, i) => {
          const [top, bottom] = splitTitle(p.title ?? '');
          const longest = Math.max(1, ...(p.title ?? '').split(/\s+/).map((w) => w.length));
          // as big as the longest word allows; very long words wrap at their hyphens instead
          const fit = Math.max(13, Math.min(34, 97 / (longest * 0.42)));
          return (
            <div
              key={i}
              ref={(el) => {
                slotRefs.current[i] = el;
              }}
              className={styles.slot}
            >
              <div
                ref={(el) => {
                  sheetRefs.current[i] = el;
                }}
                className={[styles.sheet, TONES[i % TONES.length]].join(' ')}
                style={{ filter: `url(#${uid}-crumple-${i})` }}
              >
                {p.title ? <h2 className={styles.srOnly}>{p.title}</h2> : null}
                {top ? (
                  <p className={styles.title} style={{ fontSize: `${fit}cqi` }} aria-hidden="true">
                    {top}
                  </p>
                ) : null}
                {p.paragraph || p.subtitle ? (
                  <div className={styles.middle}>
                    {p.paragraph ? <p className={styles.paragraph}>{p.paragraph}</p> : <span />}
                    {p.subtitle ? <p className={styles.subtitle}>{p.subtitle}</p> : null}
                  </div>
                ) : null}
                {bottom ? (
                  <p className={styles.title} style={{ fontSize: `${fit}cqi` }} aria-hidden="true">
                    {bottom}
                  </p>
                ) : null}
                <canvas
                  ref={(el) => {
                    shadeRefs.current[i] = el;
                  }}
                  className={styles.shade}
                  aria-hidden="true"
                />
              </div>
              {/* the same poster balled up, drawn once; the switch only fades it in and out */}
              <div
                ref={(el) => {
                  ballLayerRefs.current[i] = el;
                }}
                className={[styles.sheet, styles.ballSheet, TONES[i % TONES.length]].join(' ')}
                style={{ filter: `url(#${uid}-ball-${i})`, opacity: 0 }}
                aria-hidden="true"
              >
                {top ? (
                  <p className={styles.title} style={{ fontSize: `${fit}cqi` }} aria-hidden="true">
                    {top}
                  </p>
                ) : null}
                {p.paragraph || p.subtitle ? (
                  <div className={styles.middle}>
                    {p.paragraph ? <p className={styles.paragraph}>{p.paragraph}</p> : <span />}
                    {p.subtitle ? <p className={styles.subtitle}>{p.subtitle}</p> : null}
                  </div>
                ) : null}
                {bottom ? (
                  <p className={styles.title} style={{ fontSize: `${fit}cqi` }} aria-hidden="true">
                    {bottom}
                  </p>
                ) : null}
                {/* most of the print hides in the folds, so the ball reads as one lump of paper */}
                <div className={styles.inkFade} />
                <canvas
                  ref={(el) => {
                    ballShadeRefs.current[i] = el;
                  }}
                  className={styles.shade}
                />
                <div className={styles.volume} />
              </div>
            </div>
          );
        })}
        <canvas ref={glCanvasRef} className={styles.paper} aria-hidden="true" />
        <button type="button" className={styles.hit} aria-label={nextLabel} onClick={next} />
      </div>
      {handControl ? (
        <div className={styles.handBar}>
          <video
            ref={videoRef}
            className={styles.handView}
            data-on={cam === 'off' ? 'false' : 'true'}
            muted
            playsInline
            aria-hidden="true"
          />
          {cam === 'on' ? <p className={styles.handHint}>{handHint}</p> : null}
          <button
            type="button"
            className={styles.handButton}
            aria-pressed={cam !== 'off'}
            onClick={cam === 'off' ? startCamera : stopCamera}
          >
            {cam === 'off' ? handLabel : handOffLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
