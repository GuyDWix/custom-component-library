Create a custom element called "Embroidered Word". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: text, text position (top; middle, default; bottom), frame shape (landscape, default; portrait), top-left caption (small text in the corner; leave empty to hide), top-right caption (leave empty to hide), bottom-left caption (leave empty to hide), bottom-right caption (leave empty to hide), re-sew a letter on hover (on/off, default off). Add other settings if they help.

The site owner must be able to select and style each of these separately: embroidered panel (background photo or colour, thread colour, font, corner radius), top corner captions (font, size, colour), bottom corner captions (font, size, colour).

```tsx
/*
 * Embroidered Word: a word or phrase that a needle sews onto a photo, stitch by stitch.
 * 1. The text is laid out in the script font and each letter is traced to a single centre line.
 * 2. Each centre line is split into short backstitches, drawn from pre-rendered cotton-floss images.
 * 3. A small animation loop moves the needle and thread along the stitches and lays each one down.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export type TextPosition = 'top' | 'middle' | 'bottom';

export type FrameShape = 'landscape' | 'portrait';

export interface EmbroideredWordProps {
  text?: string;
  resewOnHover?: boolean;
  textPosition?: TextPosition;
  frameShape?: FrameShape;
  captionTopLeft?: string;
  captionTopRight?: string;
  captionBottomLeft?: string;
  captionBottomRight?: string;
  className?: string;
}

type RGB = [number, number, number];
type Pt = [number, number];
type Link = { ax: number; ay: number; bx: number; by: number; mx: number; my: number; ang: number; sew: boolean; v: number };
type Box = { x0: number; y0: number; x1: number; y1: number };
type Palette = { base: RGB; shade: RGB; hi: RGB };
type Scene = {
  w: number;
  h: number;
  dpr: number;
  row: number;
  needleLen: number;
  links: Link[];
  boxes: Box[];
  glyphLinks: number[][];
  firstSew: number;
  lastSew: number;
  spool: Pt;
  sprites: HTMLCanvasElement[][];
  spriteSize: number;
  dark: HTMLCanvasElement;
  light: HTMLCanvasElement;
  bed: HTMLCanvasElement;
  tone: Palette;
};
type Node = { x: number; y: number; px: number; py: number };
type Fiber = { x: number; y: number; vx: number; vy: number; a: number; life: number };
type Phase = 'idle' | 'enter' | 'sew' | 'finish' | 'done';

const TAU = Math.PI * 2;
const ANGLES = 32;
const VARIANTS = [0.93, 1, 1.06];
const TIGHTEN_MS = 300;
const LIGHT: Pt = [-0.5, -0.866];
const NEEDLE_AXIS: Pt = [0.38, -0.925];
const ROPE_EYE = 6;
const ROPE_END = 26;
const HELP = 'Script lettering hand-embroidered in cotton thread. Press Enter to sew the whole word again.';
const HELP_RESEW = 'Script lettering hand-embroidered in cotton thread. Hover or tap a letter to sew it again; press Enter to sew the whole word again.';
const SHADOW = (a: number) => `rgba(28,26,8,${a})`;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scaleRGB = (a: RGB, k: number): RGB => [clamp(a[0] * k, 0, 255), clamp(a[1] * k, 0, 255), clamp(a[2] * k, 0, 255)];
const rgba = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const rot = (p: Pt, a: number): Pt => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
const makeCanvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d') as CanvasRenderingContext2D;

function parseColor(value: string, fallback: string): RGB {
  const c = ctx2d(makeCanvas(1, 1));
  c.fillStyle = fallback;
  c.fillStyle = value.trim() || fallback;
  c.fillRect(0, 0, 1, 1);
  const d = c.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}

const palette = (base: RGB): Palette => ({ base, shade: mix(base, [60, 10, 16], 0.25), hi: mix(base, [255, 236, 226], 0.45) });

/* ---------- lettering layout ---------- */

type Placed = { ch: string; x: number; y: number; rot: number; cw: number };

function layoutText(c: CanvasRenderingContext2D, text: string, family: string, availW: number, oneLine: boolean) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const maxF = clamp(availW * (oneLine ? 0.24 : 0.42), 44, 260);
  const minF = clamp(availW * 0.11, 40, 80);
  let f = maxF;
  let lines: string[] = [];
  const setFont = (size: number) => {
    c.font = `400 ${size}px ${family}`;
  };
  const width = (s: string) => {
    let wsum = 0;
    for (const ch of Array.from(s)) wsum += c.measureText(ch).width;
    return wsum;
  };
  for (let i = 0; i < 40 && words.length; i++) {
    setFont(f);
    const widest = Math.max(...words.map(width));
    if (widest > availW) {
      f = (f * availW * 0.97) / widest;
      continue;
    }
    lines = [];
    let cur = '';
    for (const wd of words) {
      const next = cur ? `${cur} ${wd}` : wd;
      if (cur && width(next) > availW) {
        lines.push(cur);
        cur = wd;
      } else cur = next;
    }
    if (cur) lines.push(cur);
    if (lines.length <= 3 || f <= minF) break;
    f = Math.max(minF, f * 0.9);
  }
  setFont(f);
  const asc = c.measureText('Hdlkb').actualBoundingBoxAscent || f * 0.74;
  const desc = c.measureText('gjpqy').actualBoundingBoxDescent || f * 0.22;
  const sag = f * 0.08;
  const lineW = lines.map(width);
  const maxW = Math.max(1, ...lineW);
  const R = (maxW * maxW) / (8 * sag) + sag / 2;
  const adv = asc + desc * 0.35 + f * 0.02 + sag * 0.6;
  const blockH = asc + (lines.length - 1) * adv + desc + sag * 0.6;
  const placed: Placed[] = [];
  lines.forEach((line, li) => {
    const yb = asc + li * adv;
    let x = -lineW[li] / 2;
    for (const ch of Array.from(line)) {
      const cw = c.measureText(ch).width;
      const u = x + cw / 2;
      const th = u / R;
      const px = R * Math.sin(th);
      const py = yb + R * (1 - Math.cos(th));
      if (ch.trim()) placed.push({ ch, x: px, y: py, rot: th, cw });
      x += cw;
    }
  });
  return { font: f, placed, blockH };
}

/* ---------- single-line strokes (skeleton of the script) ---------- */

function thin(img: Uint8Array, w: number, h: number) {
  const del: number[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!img[i]) continue;
          const p2 = img[i - w];
          const p3 = img[i - w + 1];
          const p4 = img[i + 1];
          const p5 = img[i + w + 1];
          const p6 = img[i + w];
          const p7 = img[i + w - 1];
          const p8 = img[i - 1];
          const p9 = img[i - w - 1];
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          const ring = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let a = 0;
          for (let k = 0; k < 8; k++) if (!ring[k] && ring[k + 1]) a++;
          if (a !== 1) continue;
          if (pass === 0 ? (p2 && p4 && p6) || (p4 && p6 && p8) : (p2 && p4 && p8) || (p2 && p6 && p8)) continue;
          del.push(i);
        }
      }
      del.forEach((i) => {
        img[i] = 0;
      });
      if (del.length) changed = true;
    }
  }
}

const NB: Pt[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

function tracePaths(img: Uint8Array, w: number, h: number): Pt[][] {
  const seen = new Uint8Array(w * h);
  const deg = (i: number) => NB.reduce((n, [dx, dy]) => n + img[i + dy * w + dx], 0);
  const walk = (start: number, skipFirst: boolean) => {
    const out: Pt[] = [];
    let cur = start;
    let dir: Pt | null = null;
    seen[cur] = 1;
    if (!skipFirst) out.push([cur % w, Math.floor(cur / w)]);
    for (;;) {
      let best = -1;
      let bs = -Infinity;
      let bd: Pt = [0, 0];
      NB.forEach(([dx, dy]) => {
        const j = cur + dy * w + dx;
        if (!img[j] || seen[j]) return;
        const l = Math.hypot(dx, dy);
        const score = (dir ? (dx * dir[0] + dy * dir[1]) / l : 0) + (l > 1 ? 0 : 0.05);
        if (score > bs) {
          bs = score;
          best = j;
          bd = [dx / l, dy / l];
        }
      });
      if (best < 0) break;
      dir = dir ? [dir[0] * 0.5 + bd[0] * 0.5, dir[1] * 0.5 + bd[1] * 0.5] : bd;
      cur = best;
      seen[cur] = 1;
      out.push([cur % w, Math.floor(cur / w)]);
    }
    return out;
  };
  const paths: Pt[][] = [];
  for (let i = w; i < w * (h - 1); i++) if (img[i] && !seen[i] && deg(i) === 1) paths.push(walk(i, false));
  for (let i = w; i < w * (h - 1); i++) {
    if (!img[i] || seen[i]) continue;
    const a = walk(i, false);
    const b = walk(i, true);
    paths.push([...b.reverse(), ...a]);
  }
  return paths;
}

function smoothResample(raw: Pt[], step: number): Pt[] {
  const n = raw.length;
  const sm: Pt[] = raw.map((_, k) => {
    let x = 0;
    let y = 0;
    let c = 0;
    for (let j = Math.max(0, k - 2); j <= Math.min(n - 1, k + 2); j++) {
      x += raw[j][0];
      y += raw[j][1];
      c++;
    }
    return [x / c, y / c];
  });
  if (n > 6 && Math.hypot(raw[0][0] - raw[n - 1][0], raw[0][1] - raw[n - 1][1]) < 2.2) sm.push([...sm[0]] as Pt);
  const out: Pt[] = [sm[0]];
  let need = step;
  for (let k = 1; k < sm.length; k++) {
    let [ax, ay] = sm[k - 1];
    const [bx, by] = sm[k];
    let seg = Math.hypot(bx - ax, by - ay);
    while (seg >= need) {
      const t = need / seg;
      ax += (bx - ax) * t;
      ay += (by - ay) * t;
      out.push([ax, ay]);
      seg -= need;
      need = step;
    }
    need -= seg;
  }
  const lastP = sm[sm.length - 1];
  const prev = out[out.length - 1];
  if (Math.hypot(lastP[0] - prev[0], lastP[1] - prev[1]) > step * 0.45) out.push(lastP);
  return out;
}

function threadStroke(c: CanvasRenderingContext2D, pts: Pt[], tw: number, pal: Palette, row: number) {
  const path = (dx: number, dy: number) => {
    c.beginPath();
    c.moveTo(pts[0][0] + dx, pts[0][1] + dy);
    if (pts.length === 3) c.quadraticCurveTo(pts[1][0] + dx, pts[1][1] + dy, pts[2][0] + dx, pts[2][1] + dy);
    else for (let k = 1; k < pts.length; k++) c.lineTo(pts[k][0] + dx, pts[k][1] + dy);
  };
  c.lineCap = 'round';
  path(row * 0.18, row * 0.32);
  c.strokeStyle = SHADOW(0.22);
  c.lineWidth = tw * 1.2;
  c.stroke();
  path(0, 0);
  c.strokeStyle = rgba(pal.shade);
  c.lineWidth = tw;
  c.stroke();
  path(-tw * 0.06, -tw * 0.1);
  c.strokeStyle = rgba(pal.base);
  c.lineWidth = tw * 0.7;
  c.stroke();
  path(-tw * 0.14, -tw * 0.22);
  c.strokeStyle = rgba(pal.hi, 0.55);
  c.lineWidth = tw * 0.22;
  c.stroke();
}

/* ---------- stitch sprites ---------- */

function flossSprites(row: number, step: number, dpr: number, tone: Palette) {
  const L = step * 0.97;
  const S = Math.ceil(L + row * 5);
  const px = Math.ceil(S * dpr);
  const sprites = VARIANTS.map((k, vi) => {
    const base = scaleRGB(tone.base, k);
    const deep = mix(base, [50, 10, 16], 0.42);
    const shade = scaleRGB(tone.shade, k);
    return Array.from({ length: ANGLES }, (_, a) => {
      const th = (a / ANGLES) * TAU;
      const cv = makeCanvas(px, px);
      const c = ctx2d(cv);
      c.setTransform(dpr, 0, 0, dpr, px / 2, px / 2);
      c.rotate(th);
      c.lineCap = 'round';
      const ll = rot(LIGHT, -th);
      const tw = row * 1.5;
      const xa = -L / 2 + tw * 0.15;
      const xb = L / 2 - tw * 0.15;
      const rnd = (n: number) => hash(n * 1.37 + vi * 7.1 + a * 0.61);
      const bowAll = (rnd(1) - 0.5) * tw * 0.25;
      [xa - tw * 0.22, xb + tw * 0.22].forEach((x) => {
        c.beginPath();
        c.arc(x, 0, tw * 0.13, 0, TAU);
        c.fillStyle = SHADOW(0.3);
        c.fill();
      });
      c.save();
      c.shadowColor = SHADOW(0.32);
      c.shadowBlur = row * 0.6 * dpr;
      c.shadowOffsetX = row * 0.12 * dpr;
      c.shadowOffsetY = row * 0.28 * dpr;
      c.beginPath();
      c.ellipse(0, bowAll * 0.5, (xb - xa) / 2, tw * 0.42, 0, 0, TAU);
      c.fillStyle = rgba(deep);
      c.fill();
      c.restore();
      [-1, 0, 1].forEach((sd, si) => {
        const spread = tw * (0.33 + 0.05 * rnd(si + 3));
        const ws = tw * (0.4 + 0.06 * rnd(si + 9));
        const lit = 1 + 0.08 * -sd * ll[1];
        const sb = scaleRGB(base, lit * (0.96 + 0.08 * rnd(si + 21)));
        const strand = (dx: number, dy: number) => {
          c.beginPath();
          c.moveTo(xa + dx, sd * spread * 0.22 + dy);
          c.quadraticCurveTo(dx, sd * spread + bowAll + dy, xb + dx, sd * spread * 0.22 + dy);
        };
        strand(0, 0);
        c.strokeStyle = rgba(shade);
        c.lineWidth = ws;
        c.stroke();
        strand(ll[0] * ws * 0.1, ll[1] * ws * 0.1);
        c.strokeStyle = rgba(sb);
        c.lineWidth = ws * 0.6;
        c.stroke();
        strand(ll[0] * ws * 0.22, ll[1] * ws * 0.22);
        c.strokeStyle = rgba(mix(sb, [255, 236, 230], 0.18), 0.5);
        c.lineWidth = ws * 0.18;
        c.stroke();
        const n = Math.max(5, Math.round((xb - xa) / (ws * 0.42)));
        for (let q = 1; q < n; q++) {
          const u = q / n;
          const x = xa + (xb - xa) * u;
          const y = 2 * u * (1 - u) * (sd * spread + bowAll) + (1 - 2 * u * (1 - u)) * sd * spread * 0.22;
          c.beginPath();
          c.moveTo(x - ws * 0.2, y - ws * 0.34);
          c.lineTo(x + ws * 0.2, y + ws * 0.34);
          c.strokeStyle = rgba(deep, 0.55);
          c.lineWidth = ws * 0.16;
          c.stroke();
          c.beginPath();
          c.moveTo(x - ws * 0.32, y - ws * 0.3);
          c.lineTo(x + ws * 0.05, y + ws * 0.32);
          c.strokeStyle = rgba(mix(sb, [255, 240, 235], 0.22), 0.4);
          c.lineWidth = ws * 0.1;
          c.stroke();
        }
      });
      c.lineWidth = Math.max(0.3, tw * 0.05);
      for (let h = 0; h < 7; h++) {
        const u = 0.08 + 0.84 * rnd(h * 2 + 40);
        const x = xa + (xb - xa) * u;
        const side = rnd(h + 70) > 0.5 ? 1 : -1;
        const y0 = side * tw * (0.36 + 0.08 * rnd(h + 90));
        const hl = tw * (0.1 + 0.18 * rnd(h + 110));
        c.beginPath();
        c.moveTo(x, y0);
        c.quadraticCurveTo(x + hl * 0.5, y0 + side * hl * 0.4, x + hl * (rnd(h + 130) - 0.3), y0 + side * hl);
        c.strokeStyle = rgba(base, 0.45);
        c.stroke();
      }
      return cv;
    });
  });
  return { sprites, size: px / dpr };
}

function softDot(dpr: number, size: number, color: string) {
  const px = Math.ceil(size * dpr);
  const cv = makeCanvas(px, px);
  const c = ctx2d(cv);
  const g = c.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
  g.addColorStop(0, color);
  g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  c.fillStyle = g;
  c.fillRect(0, 0, px, px);
  return cv;
}

/* ---------- scene ---------- */

type SceneInput = { w: number; text: string; family: string; thread: RGB; dpr: number; pos: TextPosition; capTop: number; capBottom: number; shape: FrameShape };

function buildScene({ w, text, family, thread, dpr, pos, capTop, capBottom, shape }: SceneInput): Scene {
  const padX = clamp(w * 0.07, 20, 90);
  const padMin = clamp(w * 0.16, 56, 200);
  const probe = ctx2d(makeCanvas(1, 1));
  const lay = layoutText(probe, text, family, w - padX * 2, pos !== 'middle' || shape === 'landscape');
  const f = lay.font;
  const gap = clamp(w * 0.035, 10, 24);
  const topClear = Math.max(padMin * 0.55, capTop ? capTop + gap : 0);
  const botClear = Math.max(padMin * 0.55, capBottom ? capBottom + gap : 0);
  const h = Math.ceil(Math.max(topClear + lay.blockH + botClear, (shape === 'landscape' ? padMin : padMin * 2) + lay.blockH, w * (shape === 'landscape' ? 0.66 : 1.4)));
  const room = h - lay.blockH;
  const padTop = pos === 'top' ? topClear : pos === 'bottom' ? room - botClear : clamp(room * 0.46, topClear, room - botClear);
  const row = clamp(f * 0.038, 2.1, 6);
  const step = row * 1.95;
  const tone = palette(thread);
  const G = clamp(220 / f, 1, 2.4);

  const links: Link[] = [];
  const glyphLinks: number[][] = [];
  let cursor: Pt | null = null;
  const push = (a: Pt, b: Pt, glyph: number, sew: boolean) => {
    const idx = links.length;
    links.push({
      ax: a[0], ay: a[1], bx: b[0], by: b[1],
      mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2,
      ang: Math.atan2(b[1] - a[1], b[0] - a[0]),
      sew, v: Math.floor(hash(idx * 0.73) * VARIANTS.length),
    });
    glyphLinks[glyph].push(idx);
  };

  lay.placed.forEach((g, gi) => {
    glyphLinks[gi] = [];
    const ox = w / 2 + g.x;
    const oy = padTop + g.y;
    const x0 = ox - g.cw / 2 - f * 0.6;
    const y0 = oy - f * 1.25;
    const bw = Math.ceil((g.cw + f * 1.2) * G);
    const bh = Math.ceil(f * 2.05 * G);
    const mc = ctx2d(makeCanvas(bw, bh));
    mc.setTransform(G, 0, 0, G, (ox - x0) * G, (oy - y0) * G);
    mc.rotate(g.rot);
    mc.font = `400 ${f}px ${family}`;
    mc.fillStyle = '#fff';
    mc.fillText(g.ch, -g.cw / 2, 0);
    const alpha = mc.getImageData(0, 0, bw, bh).data;
    const bin = new Uint8Array(bw * bh);
    for (let y = 1; y < bh - 1; y++) for (let x = 1; x < bw - 1; x++) bin[y * bw + x] = alpha[(y * bw + x) * 4 + 3] > 110 ? 1 : 0;
    const solid = bin.slice();
    const insideSeg = (p: Pt, q: Pt) => {
      for (let k = 1; k < 10; k++) {
        const x = Math.round(p[0] + ((q[0] - p[0]) * k) / 10);
        const y = Math.round(p[1] + ((q[1] - p[1]) * k) / 10);
        if (!solid[y * bw + x]) return false;
      }
      return true;
    };
    const closeGaps = (p: Pt[]) => {
      const a0 = p[0];
      const a1 = p[p.length - 1];
      const d = Math.hypot(a0[0] - a1[0], a0[1] - a1[1]);
      return p.length > 12 && d > 2.2 && (d < f * 0.1 * G || (d < f * 0.24 * G && insideSeg(a1, a0))) ? [...p, a0] : p;
    };
    thin(bin, bw, bh);
    const toPx = ([x, y]: Pt): Pt => [x0 + (x + 0.5) / G, y0 + (y + 0.5) / G];
    const remaining = tracePaths(bin, bw, bh)
      .filter((p) => p.length > row * 0.7 * G)
      .map((p) => smoothResample(closeGaps(p), step * G).map(toPx))
      .filter((p) => p.length >= 2);
    while (remaining.length) {
      let pick = 0;
      let rev = false;
      let bd = Infinity;
      remaining.forEach((p, pi) => {
        const ends: [Pt, boolean][] = [[p[0], false], [p[p.length - 1], true]];
        ends.forEach(([q, r]) => {
          const dd = cursor ? (q[0] - cursor[0]) ** 2 + (q[1] - cursor[1]) ** 2 : q[0] * 4 + q[1];
          if (dd < bd) {
            bd = dd;
            pick = pi;
            rev = r;
          }
        });
      });
      const raw = remaining.splice(pick, 1)[0];
      const pts = rev ? [...raw].reverse() : raw;
      if (cursor) push(cursor, pts[0], gi, false);
      for (let k = 0; k < pts.length - 1; k++) push(pts[k], pts[k + 1], gi, true);
      cursor = pts[pts.length - 1];
    }
  });

  const boxes = glyphLinks.map((ids) => {
    const b: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    ids.forEach((i) => {
      const l = links[i];
      if (!l.sew) return;
      b.x0 = Math.min(b.x0, l.mx - row * 3);
      b.x1 = Math.max(b.x1, l.mx + row * 3);
      b.y0 = Math.min(b.y0, l.my - row * 3);
      b.y1 = Math.max(b.y1, l.my + row * 3);
    });
    return b;
  });
  const sewIdx = links.map((l, i) => (l.sew ? i : -1)).filter((i) => i >= 0);
  const { sprites, size } = flossSprites(row, step, dpr, tone);

  return {
    w, h, dpr, row,
    needleLen: clamp(f * 0.62, 58, 118),
    links, boxes, glyphLinks,
    firstSew: sewIdx[0] ?? -1,
    lastSew: sewIdx[sewIdx.length - 1] ?? -1,
    spool: [w + 50, -70],
    sprites, spriteSize: size,
    dark: softDot(dpr, row * 3.4, SHADOW(0.9)),
    light: softDot(dpr, row * 3, 'rgba(255,255,255,0.9)'),
    bed: softDot(dpr, row * 1.6, SHADOW(0.4)),
    tone,
  };
}

/* ---------- engine ---------- */

function createEngine(sc: Scene, fabric: HTMLCanvasElement, stitches: HTMLCanvasElement, live: HTMLCanvasElement) {
  const { dpr, row, links } = sc;
  [fabric, stitches, live].forEach((c) => {
    c.width = Math.ceil(sc.w * dpr);
    c.height = Math.ceil(sc.h * dpr);
  });
  const fx = ctx2d(fabric);
  const sx = ctx2d(stitches);
  const lx = ctx2d(live);
  const all = links.map((_, i) => i);
  const done = new Uint8Array(links.length);
  const born = new Float64Array(links.length).fill(-1);

  let seq: number[] = [];
  let s = 0;
  let bornN = 0;
  let commitN = 0;
  let tSew = 0;
  let r0 = 2.4;
  let rmax = 600;
  let phase: Phase = 'idle';
  let phaseT = 0;
  let pending = false;
  let visible = false;
  let raf = 0;
  let last = 0;
  let hoverGlyph = -1;
  let runGlyph = -1;
  let pinned0 = false;
  let fibers: Fiber[] = [];
  let endTailShown = false;
  const nd = { x: sc.spool[0], y: sc.spool[1], vx: 0, vy: 0, z: -sc.needleLen, alpha: 0, amp: 1, pierce: 0 };
  let rope: Node[] = [];

  const drawLink = (c: CanvasRenderingContext2D, l: Link, scale: number, lift: number, alpha: number) => {
    const a = ((l.ang % TAU) + TAU) % TAU;
    const ai = Math.round((a / TAU) * ANGLES) % ANGLES;
    const res = a - (ai * TAU) / ANGLES;
    const k = dpr * scale;
    const cs = Math.cos(res) * k;
    const sn = Math.sin(res) * k;
    const S = sc.spriteSize;
    c.setTransform(cs, sn, -sn, cs, l.mx * dpr, (l.my + lift) * dpr);
    c.globalAlpha = alpha;
    c.drawImage(sc.sprites[l.v][ai], -S / 2, -S / 2, S, S);
    c.globalAlpha = 1;
  };

  const pucker = (l: Link) => {
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const D = row * 3.4;
    fx.globalAlpha = 0.07;
    fx.drawImage(sc.dark, l.mx + row * 0.3 - D / 2, l.my + row * 0.5 - D / 2, D, D);
    fx.globalCompositeOperation = 'screen';
    fx.globalAlpha = 0.06;
    const E = row * 3;
    fx.drawImage(sc.light, l.mx - row * 0.9 - E / 2, l.my - row * 1.3 - E / 2, E, E);
    fx.globalCompositeOperation = 'source-over';
    fx.globalAlpha = 1;
    const Bd = row * 2.6;
    fx.drawImage(sc.bed, l.mx - Bd / 2, l.my - Bd / 2, Bd, Bd);
  };

  const tail = (c: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number) => {
    const pal = sc.tone;
    const len = row * 4.2;
    const nx = -dy;
    const ny = dx;
    const end: Pt = [x + dx * len + nx * len * 0.45, y + dy * len + ny * len * 0.45];
    const mid: Pt = [x + dx * len * 0.65 - nx * len * 0.1, y + dy * len * 0.65 - ny * len * 0.1];
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    threadStroke(c, [[x, y], mid, end], row * 0.85, pal, row);
    c.lineCap = 'round';
    c.strokeStyle = rgba(pal.hi, 0.75);
    c.lineWidth = row * 0.14;
    [-0.6, -0.1, 0.45].forEach((da, k) => {
      const [ux, uy] = rot([end[0] - mid[0], end[1] - mid[1]], da);
      const ul = Math.hypot(ux, uy) || 1;
      const fl = row * (0.9 + 0.35 * k);
      c.beginPath();
      c.moveTo(end[0], end[1]);
      c.quadraticCurveTo(end[0] + (ux / ul) * fl * 0.6, end[1] + (uy / ul) * fl * 0.6 + row * 0.2, end[0] + (ux / ul) * fl, end[1] + (uy / ul) * fl + row * 0.4);
      c.stroke();
    });
  };

  const linkDir = (l: Link): Pt => {
    const d = Math.hypot(l.bx - l.ax, l.by - l.ay) || 1;
    return [(l.bx - l.ax) / d, (l.by - l.ay) / d];
  };
  const startTail = () => {
    const l = links[sc.firstSew];
    const [dx, dy] = linkDir(l);
    tail(sx, l.ax - dx * row * 0.3, l.ay - dy * row * 0.3, -dx, -dy);
  };
  const endTail = () => {
    const l = links[sc.lastSew];
    const [dx, dy] = linkDir(l);
    tail(sx, l.bx, l.by, dx, -Math.abs(dy) - 0.4);
  };

  const layStitch = (l: Link) => {
    drawLink(sx, l, 1, 0, 1);
    pucker(l);
  };

  const commit = (i: number) => {
    done[i] = 1;
    if (!links[i].sew) return;
    layStitch(links[i]);
    if (i === sc.firstSew) startTail();
  };

  const repaint = () => {
    fx.setTransform(1, 0, 0, 1, 0, 0);
    fx.clearRect(0, 0, fabric.width, fabric.height);
    sx.setTransform(1, 0, 0, 1, 0, 0);
    sx.clearRect(0, 0, stitches.width, stitches.height);
    links.forEach((l, i) => {
      if (done[i] && l.sew) layStitch(l);
    });
    if (sc.firstSew >= 0 && done[sc.firstSew]) startTail();
    if (endTailShown) endTail();
  };

  const clearLive = () => {
    lx.setTransform(1, 0, 0, 1, 0, 0);
    lx.clearRect(0, 0, live.width, live.height);
  };

  const eye = (): Pt => [nd.x - NEEDLE_AXIS[0] * nd.z + NEEDLE_AXIS[0] * sc.needleLen * 0.86, nd.y - NEEDLE_AXIS[1] * nd.z + NEEDLE_AXIS[1] * sc.needleLen * 0.86];

  const resetRope = () => {
    const e = eye();
    rope = Array.from({ length: ROPE_END + 1 }, (_, k) => {
      const t = k <= ROPE_EYE ? 0 : (k - ROPE_EYE) / (ROPE_END - ROPE_EYE);
      const x = k <= ROPE_EYE ? e[0] - (ROPE_EYE - k) * row * 0.8 * 0.3 : e[0] + (sc.spool[0] - e[0]) * t;
      const y = k <= ROPE_EYE ? e[1] + (ROPE_EYE - k) * row * 0.8 : e[1] + (sc.spool[1] - e[1]) * t;
      return { x, y, px: x, py: y };
    });
  };

  const stepRope = (dt: number, anchor: Pt | null, slack: number) => {
    const g = 1400 * dt * dt;
    rope.forEach((p) => {
      const vx = (p.x - p.px) * 0.982;
      const vy = (p.y - p.py) * 0.982;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + g;
    });
    const e = eye();
    const free = row * 0.9;
    const l1 = anchor ? (Math.hypot(e[0] - anchor[0], e[1] - anchor[1]) * slack) / ROPE_EYE : free;
    const l2 = (Math.hypot(sc.spool[0] - e[0], sc.spool[1] - e[1]) * (1.02 + (slack - 1) * 0.3)) / (ROPE_END - ROPE_EYE);
    for (let it = 0; it < 14; it++) {
      if (anchor) {
        rope[0].x = anchor[0];
        rope[0].y = anchor[1];
      }
      rope[ROPE_EYE].x = e[0];
      rope[ROPE_EYE].y = e[1];
      rope[ROPE_END].x = sc.spool[0];
      rope[ROPE_END].y = sc.spool[1];
      for (let k = 0; k < ROPE_END; k++) {
        const a = rope[k];
        const b = rope[k + 1];
        const rest = k < ROPE_EYE ? l1 : l2;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1e-6;
        const diff = (d - rest) / d / 2;
        a.x += dx * diff;
        a.y += dy * diff;
        b.x -= dx * diff;
        b.y -= dy * diff;
      }
    }
    if (anchor) {
      rope[0].x = anchor[0];
      rope[0].y = anchor[1];
    }
    rope[ROPE_EYE].x = e[0];
    rope[ROPE_EYE].y = e[1];
  };

  const drawRope = (alpha: number) => {
    if (!rope.length || alpha < 0.01) return;
    const pal = sc.tone;
    const tw = row * 0.8;
    const path = (dx: number, dy: number) => {
      lx.beginPath();
      lx.moveTo(rope[0].x + dx, rope[0].y + dy);
      for (let k = 1; k < rope.length - 1; k++) {
        const a = rope[k];
        const b = rope[k + 1];
        lx.quadraticCurveTo(a.x + dx, a.y + dy, (a.x + b.x) / 2 + dx, (a.y + b.y) / 2 + dy);
      }
      lx.lineTo(rope[rope.length - 1].x + dx, rope[rope.length - 1].y + dy);
    };
    lx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lx.globalAlpha = alpha;
    lx.lineCap = 'round';
    lx.lineJoin = 'round';
    path(row * 1.6, row * 2.8);
    lx.strokeStyle = SHADOW(0.14);
    lx.lineWidth = tw * 1.8;
    lx.stroke();
    path(0, 0);
    lx.strokeStyle = rgba(pal.shade);
    lx.lineWidth = tw;
    lx.stroke();
    path(-tw * 0.12, -tw * 0.16);
    lx.strokeStyle = rgba(pal.base);
    lx.lineWidth = tw * 0.62;
    lx.stroke();
    path(-tw * 0.2, -tw * 0.26);
    lx.setLineDash([tw * 0.5, tw * 0.55]);
    lx.strokeStyle = rgba(pal.hi, 0.85);
    lx.lineWidth = tw * 0.24;
    lx.stroke();
    lx.setLineDash([]);
    lx.globalAlpha = 1;
  };

  const drawNeedleAt = (z: number, alpha: number) => {
    const len = sc.needleLen;
    const [ax, ay] = NEEDLE_AXIS;
    const nx = -ay;
    const ny = ax;
    const nw = clamp(len * 0.036, 1.8, 3.6);
    const u0 = Math.max(0, z);
    const P: Pt = [nd.x, nd.y];
    const at = (u: number): Pt => [P[0] + ax * (u - z), P[1] + ay * (u - z)];
    const shadowAt = (u: number): Pt => {
      const e = Math.max(0, u - z);
      return [P[0] + ax * e * 0.3 + 0.55 * e * 0.55, P[1] + ay * e * 0.3 + 0.85 * e * 0.55];
    };
    const width = (u: number) => nw * clamp(u / (len * 0.32), 0.08, 1);
    lx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lx.globalAlpha = alpha;
    lx.lineCap = 'round';
    const s0 = shadowAt(u0);
    const s1 = shadowAt(len);
    [[2.4, 0.12], [1.1, 0.2]].forEach(([k, a]) => {
      lx.beginPath();
      lx.moveTo(s0[0], s0[1]);
      lx.lineTo(s1[0], s1[1]);
      lx.strokeStyle = SHADOW(a * 0.8);
      lx.lineWidth = nw * k;
      lx.stroke();
    });
    const us = [u0, Math.max(u0, len * 0.32), len * 0.97];
    const pts = us.map((u): Pt => {
      const c = at(u);
      return [c[0] + nx * width(u), c[1] + ny * width(u)];
    });
    const top = at(len);
    const back = [...us].reverse().map((u) => {
      const c = at(u);
      return [c[0] - nx * width(u), c[1] - ny * width(u)] as Pt;
    });
    const mid = at(len * 0.6);
    const grad = lx.createLinearGradient(mid[0] + nx * nw, mid[1] + ny * nw, mid[0] - nx * nw, mid[1] - ny * nw);
    grad.addColorStop(0, '#4c5259');
    grad.addColorStop(0.32, '#f5f7f9');
    grad.addColorStop(0.6, '#a4abb3');
    grad.addColorStop(1, '#3f444a');
    lx.beginPath();
    lx.moveTo(pts[0][0], pts[0][1]);
    pts.slice(1).forEach((p) => lx.lineTo(p[0], p[1]));
    lx.quadraticCurveTo(top[0] + nx * nw, top[1] + ny * nw, top[0], top[1]);
    lx.quadraticCurveTo(top[0] - nx * nw, top[1] - ny * nw, back[0][0], back[0][1]);
    back.slice(1).forEach((p) => lx.lineTo(p[0], p[1]));
    lx.closePath();
    lx.fillStyle = grad;
    lx.fill();
    const e0 = at(len * 0.8);
    const e1 = at(len * 0.93);
    lx.beginPath();
    lx.moveTo(e0[0], e0[1]);
    lx.lineTo(e1[0], e1[1]);
    lx.strokeStyle = 'rgba(20,24,30,0.85)';
    lx.lineWidth = nw * 0.55;
    lx.stroke();
    const h0 = at(u0 + len * 0.06);
    const h1 = at(len * 0.78);
    lx.beginPath();
    lx.moveTo(h0[0] + nx * nw * 0.3, h0[1] + ny * nw * 0.3);
    lx.lineTo(h1[0] + nx * nw * 0.3, h1[1] + ny * nw * 0.3);
    lx.strokeStyle = 'rgba(255,255,255,0.75)';
    lx.lineWidth = nw * 0.28;
    lx.stroke();
    lx.globalAlpha = 1;
  };

  const drawDimple = (k: number) => {
    if (k < 0.02) return;
    lx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = row * 2.6;
    const g = lx.createRadialGradient(nd.x, nd.y, 0, nd.x, nd.y, r);
    g.addColorStop(0, SHADOW(0.32 * k));
    g.addColorStop(0.45, SHADOW(0.1 * k));
    g.addColorStop(0.75, `rgba(255,255,255,${0.3 * k})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    lx.fillStyle = g;
    lx.beginPath();
    lx.ellipse(nd.x, nd.y, r, r * 0.8, 0, 0, TAU);
    lx.fill();
  };

  const pointAt = (pos: number): Pt => {
    const n = seq.length;
    const i = clamp(Math.floor(pos), 0, n - 1);
    const l = links[seq[i]];
    const f = clamp(pos - i, 0, 1);
    return [l.ax + (l.bx - l.ax) * f, l.ay + (l.by - l.ay) * f];
  };

  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    phaseT += dt;
    const n = seq.length;
    const len = sc.needleLen;
    let anchor: Pt | null = pinned0 ? [rope[0].x, rope[0].y] : null;
    let slack = 1.04;

    if (phase === 'enter') {
      const target = pointAt(0);
      const k = 120;
      nd.vx += (k * (target[0] - nd.x) - 2 * 0.9 * Math.sqrt(k) * nd.vx) * dt;
      nd.vy += (k * (target[1] - nd.y) - 2 * 0.9 * Math.sqrt(k) * nd.vy) * dt;
      nd.x += nd.vx * dt;
      nd.y += nd.vy * dt;
      nd.z += (-len * 0.3 - nd.z) * Math.min(1, dt * 8);
      nd.alpha = Math.min(1, nd.alpha + dt * 5);
      if (phaseT > 0.42) {
        phase = 'sew';
        phaseT = 0;
        pinned0 = true;
        anchor = target;
        rope[0].x = target[0];
        rope[0].y = target[1];
      }
    } else if (phase === 'sew') {
      tSew += dt;
      let r = Math.min(rmax, r0 * Math.exp(4.3 * tSew));
      r = Math.min(r, 3 + Math.sqrt(2 * 2600 * Math.max(0, n - s)));
      s = Math.min(n, s + r * dt);
      while (bornN < Math.floor(s) && bornN < n) born[seq[bornN++]] = now;
      nd.amp += (clamp(1 - (r - 2) / 24, 0, 1) - nd.amp) * Math.min(1, dt * 10);
      const phi = s - Math.floor(s);
      nd.pierce = 0.5 - 0.5 * Math.cos(TAU * phi);
      const P = pointAt(s);
      nd.x = P[0];
      nd.y = P[1];
      nd.z = nd.amp * (-len * 0.3 + (len * 0.52) * nd.pierce) + (1 - nd.amp) * -len * 0.06;
      slack = 1 + 0.22 * nd.amp * nd.pierce + 0.04 * (1 - nd.amp);
      anchor = pointAt(Math.floor(s));
      if (s >= n) {
        while (bornN < n) born[seq[bornN++]] = now;
        phase = 'finish';
        phaseT = 0;
        anchor = pointAt(n);
      }
    } else if (phase === 'finish') {
      nd.amp = 1;
      nd.pierce = 0;
      nd.z += (-len * 1.1 - nd.z) * Math.min(1, dt * 6);
      if (phaseT > 0.3) {
        const k = 40;
        const tx = sc.spool[0] - len * 0.4;
        const ty = sc.spool[1] + len * 0.2;
        nd.vx += (k * (tx - nd.x) - 2 * 0.95 * Math.sqrt(k) * nd.vx) * dt;
        nd.vy += (k * (ty - nd.y) - 2 * 0.95 * Math.sqrt(k) * nd.vy) * dt;
        nd.x += nd.vx * dt;
        nd.y += nd.vy * dt;
        nd.alpha = Math.max(0, nd.alpha - dt * 1.6);
      }
      if (pinned0 && phaseT > 0.34) {
        pinned0 = false;
        anchor = null;
        const cut = rope[0];
        for (let k = 0; k < 7; k++) {
          const a = hash(k * 3.3 + now) * TAU;
          const sp = 40 + 90 * hash(k * 7.1 + now);
          fibers.push({ x: cut.x, y: cut.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, a: a, life: 1 });
        }
        if (seq.includes(sc.lastSew)) {
          endTailShown = true;
          endTail();
        }
      }
      if (phaseT > 1.25) phase = 'done';
    }

    if (rope.length) {
      if (!pinned0 && phase === 'finish') {
        const e = eye();
        rope.slice(0, ROPE_EYE).forEach((p, k) => {
          const t = (ROPE_EYE - k) / ROPE_EYE;
          p.x += (e[0] - p.x) * Math.min(1, dt * 3.5 * t);
          p.y += (e[1] - p.y) * Math.min(1, dt * 2.2 * t);
        });
      }
      stepRope(dt, anchor, slack);
    }

    while (commitN < bornN && (now - born[seq[commitN]] >= TIGHTEN_MS || phase === 'done')) commit(seq[commitN++]);

    clearLive();
    if (phase === 'sew') drawDimple(nd.amp * Math.max(0, (nd.pierce - 0.35) / 0.65) + (1 - nd.amp) * 0.55);
    for (let c = commitN; c < bornN; c++) {
      const l = links[seq[c]];
      if (!l.sew) continue;
      const age = clamp((now - born[seq[c]]) / TIGHTEN_MS, 0, 1);
      const sc2 = 1 + 0.3 * Math.exp(-5 * age) * Math.cos(9 * age);
      drawLink(lx, l, sc2, -(sc2 - 1) * row * 1.4, 1);
    }
    if (phase === 'sew' && bornN < n && nd.amp > 0.2) {
      const l = links[seq[bornN]];
      if (l.sew) {
        const f = s - Math.floor(s);
        const up = f > 0.5 ? (f - 0.5) * 2 : 0;
        drawLink(lx, l, 0.55 + 0.75 * f, -row * 1.6 * up, nd.amp * Math.min(1, f * 3));
      }
    }
    drawRope(nd.alpha);
    if (phase === 'sew' && nd.amp < 0.9) {
      const ghost = (1 - nd.amp) * 0.3;
      drawNeedleAt(len * 0.18, ghost);
      drawNeedleAt(-len * 0.28, ghost);
    }
    if (nd.alpha > 0.01) drawNeedleAt(nd.z, nd.alpha * (phase === 'sew' ? 0.55 + 0.45 * nd.amp : 1));

    fibers = fibers.filter((p) => p.life > 0);
    if (fibers.length) {
      const pal = sc.tone;
      lx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lx.lineCap = 'round';
      lx.lineWidth = row * 0.16;
      fibers.forEach((p) => {
        p.vy += 260 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.a += dt * 6;
        p.life -= dt * 2.4;
        lx.strokeStyle = rgba(pal.hi, Math.max(0, p.life));
        lx.beginPath();
        lx.moveTo(p.x, p.y);
        lx.lineTo(p.x + Math.cos(p.a) * row * 1.1, p.y + Math.sin(p.a) * row * 1.1);
        lx.stroke();
      });
    }

    if (phase === 'done' && commitN >= bornN && !fibers.length) {
      clearLive();
      raf = 0;
      runGlyph = -1;
      return;
    }
    raf = requestAnimationFrame(tick);
  };

  const kick = () => {
    if (raf || !visible) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };

  const settleNow = () => {
    if (phase === 'idle' || phase === 'done') return;
    const now = performance.now() - TIGHTEN_MS;
    while (bornN < seq.length) born[seq[bornN++]] = now;
    while (commitN < bornN) commit(seq[commitN++]);
    if (seq.includes(sc.lastSew) && !endTailShown) {
      endTailShown = true;
      endTail();
    }
    phase = 'done';
    nd.alpha = 0;
    fibers = [];
    clearLive();
  };

  const start = (ids: number[], fast: boolean) => {
    settleNow();
    seq = ids;
    ids.forEach((i) => {
      done[i] = 0;
      born[i] = -1;
    });
    if (ids.includes(sc.lastSew)) endTailShown = false;
    repaint();
    s = 0;
    bornN = 0;
    commitN = 0;
    tSew = 0;
    r0 = fast ? 6 : 2.4;
    rmax = Math.max(500, (ids.length - 260) / 1.9);
    phase = 'enter';
    phaseT = 0;
    pinned0 = false;
    if (nd.alpha < 0.05) {
      nd.x = sc.spool[0] - sc.needleLen;
      nd.y = Math.max(0, sc.spool[1] + sc.needleLen);
      nd.vx = 0;
      nd.vy = 0;
      nd.z = -sc.needleLen * 0.5;
      resetRope();
    }
    kick();
  };

  return {
    play() {
      if (visible) start(all, false);
      else pending = true;
    },
    finished() {
      done.fill(1);
      endTailShown = sc.lastSew >= 0;
      phase = 'done';
      repaint();
      clearLive();
    },
    replay() {
      if (links.length) start(all, false);
    },
    setVisible(v: boolean) {
      visible = v;
      if (v && pending) {
        pending = false;
        start(all, false);
      } else if (v && phase !== 'done' && phase !== 'idle') kick();
      else if (!v && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    hover(x: number, y: number) {
      const g = sc.boxes.findIndex((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
      if (g === hoverGlyph) return;
      hoverGlyph = g;
      const idle = phase === 'done' || (runGlyph >= 0 && phase !== 'idle');
      if (g < 0 || !idle || g === runGlyph || !sc.glyphLinks[g]?.length) return;
      runGlyph = g;
      start(sc.glyphLinks[g], true);
    },
    leave() {
      hoverGlyph = -1;
    },
    destroy() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
  };
}

type Engine = ReturnType<typeof createEngine>;

/* ---------- component ---------- */

export default function EmbroideredWord({
  text = 'Made by hand',
  resewOnHover = false,
  textPosition = 'middle',
  frameShape = 'landscape',
  captionTopLeft = 'Small-batch pieces\nsewn by hand',
  captionTopRight = 'Made to order\nin our studio',
  captionBottomLeft = 'Every piece is\none of a kind',
  captionBottomRight = 'Visit the\nstudio shop',
  className,
}: EmbroideredWordProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const fabricRef = useRef<HTMLCanvasElement>(null);
  const stitchRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const sheenRef = useRef<HTMLCanvasElement>(null);
  const sheenFrame = useRef(0);
  const [sheenOn, setSheenOn] = useState(false);
  const engine = useRef<Engine | null>(null);
  const inView = useRef(false);
  const played = useRef(false);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState<number | null>(null);
  const [reduced, setReduced] = useState(false);
  const helpId = `${useId()}-help`;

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
    const ro = new ResizeObserver(() => setWidth(Math.round(root.clientWidth)));
    ro.observe(root);
    const io = new IntersectionObserver(
      ([e]) => {
        inView.current = e.isIntersecting;
        engine.current?.setVisible(e.isIntersecting);
      },
      { threshold: 0.25 },
    );
    io.observe(root);
    return () => {
      ro.disconnect();
      io.disconnect();
      engine.current?.destroy();
      cancelAnimationFrame(sheenFrame.current);
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !width) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const family = getComputedStyle(root).getPropertyValue('--ew-font').trim() || 'sans-serif';
      try {
        await document.fonts?.load(`400 64px ${family}`);
        await document.fonts?.ready;
      } catch {
        /* draw with whatever face is available */
      }
      const fab = fabricRef.current;
      const sti = stitchRef.current;
      const live = liveRef.current;
      if (cancelled || !fab || !sti || !live) return;
      const cs = getComputedStyle(root);
      const scene = buildScene({
        w: width,
        text: text.trim() || ' ',
        family,
        thread: parseColor(cs.color, '#cf2430'),
        capTop: Math.max(0, ...Array.from(root.querySelectorAll<HTMLElement>(`.${styles.capTop}`)).map((el) => el.offsetTop + el.offsetHeight)),
        capBottom: Math.max(0, ...Array.from(root.querySelectorAll<HTMLElement>(`.${styles.capBottom}`)).map((el) => root.clientHeight - el.offsetTop)),
        shape: frameShape === 'portrait' ? 'portrait' : 'landscape',
        pos: textPosition === 'top' || textPosition === 'bottom' ? textPosition : 'middle',
        dpr: Math.min(2, window.devicePixelRatio || 1),
      });
      engine.current?.destroy();
      const eng = createEngine(scene, fab, sti, live);
      engine.current = eng;
      setHeight(scene.h);
      eng.setVisible(inView.current);
      if (reduced || played.current) eng.finished();
      else {
        played.current = true;
        eng.play();
      }
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [width, text, textPosition, frameShape, captionTopLeft, captionTopRight, captionBottomLeft, captionBottomRight, reduced]);

  useEffect(() => {
    played.current = false;
  }, [text, textPosition]);

  const local = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const drawSheen = (x: number, y: number) => {
    const sheen = sheenRef.current;
    const src = stitchRef.current;
    if (!sheen || !src || sheenFrame.current) return;
    sheenFrame.current = requestAnimationFrame(() => {
      sheenFrame.current = 0;
      if (sheen.width !== src.width || sheen.height !== src.height) {
        sheen.width = src.width;
        sheen.height = src.height;
      }
      const c = ctx2d(sheen);
      const k = src.width / Math.max(1, src.clientWidth);
      c.globalCompositeOperation = 'source-over';
      c.clearRect(0, 0, sheen.width, sheen.height);
      c.drawImage(src, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.setTransform(k, 0, 0, k * 0.55, 0, y * k * 0.45);
      const r = Math.max(120, src.clientWidth * 0.32);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,236,230,0.3)');
      g.addColorStop(0.5, 'rgba(255,236,230,0.08)');
      g.addColorStop(1, 'rgba(255,236,230,0)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r * 3, r * 2, r * 6);
      c.setTransform(1, 0, 0, 1, 0, 0);
    });
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || reduced) return;
    const [x, y] = local(e);
    if (resewOnHover) engine.current?.hover(x, y);
    drawSheen(x, y);
    if (!sheenOn) setSheenOn(true);
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || reduced || !resewOnHover) return;
    engine.current?.leave();
    engine.current?.hover(...local(e));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (reduced || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    engine.current?.replay();
  };

  const rootStyle = { blockSize: height ? `${height}px` : undefined } as CSSProperties;

  return (
    <div
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      style={rootStyle}
      role="group"
      aria-label={text}
      aria-describedby={helpId}
      tabIndex={0}
      onPointerMove={onPointerMove}
      onPointerDown={onPointerDown}
      onPointerLeave={() => {
        engine.current?.leave();
        setSheenOn(false);
      }}
      onKeyDown={onKeyDown}
    >
      <span id={helpId} className={styles.srOnly}>
        {resewOnHover ? HELP_RESEW : HELP}
      </span>
      {height === null && (
        <span className={styles.fallback} aria-hidden="true">
          {text}
        </span>
      )}
      <canvas ref={fabricRef} className={styles.layer} aria-hidden="true" />
      <canvas ref={stitchRef} className={styles.layer} aria-hidden="true" />
      <canvas ref={sheenRef} className={[styles.sheen, sheenOn ? styles.sheenOn : ''].filter(Boolean).join(' ')} aria-hidden="true" />
      <canvas ref={liveRef} className={styles.layer} aria-hidden="true" />
      {[
        [captionTopLeft, styles.capTop, styles.capTopLeft],
        [captionTopRight, styles.capTop, styles.capTopRight],
        [captionBottomLeft, styles.capBottom, styles.capBottomLeft],
        [captionBottomRight, styles.capBottom, styles.capBottomRight],
      ].map(([value, row, corner]) => {
        const words = value.trim();
        return words ? (
          <p key={corner} className={`${styles.caption} ${row} ${corner}`}>
            {words}
          </p>
        ) : null;
      })}
    </div>
  );
}
```

```css
.root {
  --ew-font: 'Sacramento', cursive;
  --ew-radius: 18px;

  position: relative;
  isolation: isolate;
  box-sizing: border-box;
  inline-size: 100%;
  container-type: inline-size;
  min-block-size: 220px;
  overflow: clip;
  border-radius: var(--ew-radius);
  background: #d8c9b6 url('https://static.wixstatic.com/media/2245eb_add36420548e4e86ac430578f8738101~mv2.jpg') 50% 46% / 142% auto no-repeat;
  color: #cf2430;
  box-shadow:
    0 1px 2px rgba(28, 26, 8, 0.18),
    0 24px 56px -34px rgba(28, 26, 8, 0.45);
  touch-action: manipulation;
  outline: none;
}

.root:focus-visible {
  box-shadow:
    0 0 0 3px #ffffff,
    0 0 0 5px currentColor,
    0 24px 56px -34px rgba(28, 26, 8, 0.45);
}

.layer {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  display: block;
  pointer-events: none;
}

.sheen {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  display: block;
  pointer-events: none;
  mix-blend-mode: screen;
  opacity: 0;
  transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
}

.sheenOn {
  opacity: 1;
}

.fallback {
  display: grid;
  place-items: center;
  min-block-size: 220px;
  padding: 48px 24px;
  font-family: var(--ew-font);
  font-weight: 400;
  font-size: 64px;
  line-height: 1.1;
  text-align: center;
}

.srOnly {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

.caption {
  position: absolute;
  z-index: 2;
  margin: 0;
  max-inline-size: 42%;
  font-family: 'Manrope', sans-serif;
  font-weight: 400;
  font-size: clamp(12px, 1.7cqi, 13px);
  letter-spacing: 0.01em;
  line-height: 1.3;
  white-space: pre-line;
  overflow-wrap: anywhere;
  pointer-events: none;
}

.capTop {
  color: #3a2e25;
}

.capBottom {
  color: #3a2e25;
}

.capTopLeft {
  inset-block-start: clamp(16px, 5cqi, 40px);
  inset-inline-start: clamp(16px, 6cqi, 48px);
  text-align: start;
}

.capTopRight {
  inset-block-start: clamp(16px, 5cqi, 40px);
  inset-inline-end: clamp(16px, 6cqi, 48px);
  text-align: end;
}

.capBottomLeft {
  inset-block-end: clamp(16px, 5cqi, 40px);
  inset-inline-start: clamp(16px, 6cqi, 48px);
  text-align: start;
}

.capBottomRight {
  inset-block-end: clamp(16px, 5cqi, 40px);
  inset-inline-end: clamp(16px, 6cqi, 48px);
  text-align: end;
}
```
