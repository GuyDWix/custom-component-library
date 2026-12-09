Create a custom element called "Watercolour Wash Field". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: headline, paragraph, button label and link, wash intensity, edge style (soft | torn), pointer paint strength (0 turns the hover painting off). Add other settings if they help.

```tsx
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import styles from './Component.module.css';

export type WashEdgeStyle = 'soft' | 'torn';

export interface WatercolourWashFieldProps {
  title?: string;
  body?: string;
  buttonLabel?: string;
  buttonLink?: string;
  /** 0–100: how much pigment the wash carries. */
  washIntensity?: number;
  /** soft: feathered wet-on-wet edges. torn: crisp, drier edges. */
  edgeStyle?: WashEdgeStyle;
  /** 0–100: how strongly pointing at (or touching) the paper rewets it so the wash blooms again (0 = off). */
  pointerTint?: number;
  ariaLabel?: string;
  children?: ReactNode;
  className?: string;
}

const TOTAL_TICKS = 440;
const TICK_MS = 1000 / 60;
const FLOW_PASSES = 2;
const TARGET_CELLS = 54000;
const BLOOM_TICKS = [150, 192, 236, 284];
const TINT_CELL = 3;
const EDGE_EVAP = 0.7;
const TINT_DECAY = 0.9955;
const TINT_EASE = 0.07;
const TINT_ACTIVE = 0.004;

const VERTEX = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const FRAGMENT = `
precision highp float;
uniform sampler2D u_sim;
uniform sampler2D u_simC;
uniform vec3 u_kD;
uniform vec2 u_res;
uniform float u_scale;
uniform vec2 u_grid;
uniform float u_cell;
uniform float u_intensity;
uniform float u_torn;
uniform vec3 u_kA;
uniform vec3 u_kB;
uniform vec3 u_paper;
uniform vec3 u_kC;
uniform sampler2D u_tint;
uniform float u_pointerTint;
uniform float u_time;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = r * p * 2.03 + 3.1;
    a *= 0.5;
  }
  return v;
}
float tooth(vec2 p) {
  return 0.5 * fbm(p / 6.5) + 0.32 * noise(p / 2.4 + 7.0) + 0.18 * noise(p / 1.15 + 19.0);
}
float dec(float v) { return v * v * 1.6; }
// smooth (cubic) sampling of the paint grid, so edges curve instead of showing grid squares
vec4 cubic(sampler2D tex, vec2 uv) {
  vec2 st = uv * u_grid - 0.5;
  vec2 i = floor(st);
  vec2 f = st - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (-f3 + 3.0 * f2 - 3.0 * f + 1.0) / 6.0;
  vec2 w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0;
  vec2 w2 = (-3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / g0) / u_grid;
  vec2 h1 = (i + 1.5 + w3 / g1) / u_grid;
  vec4 t00 = texture2D(tex, vec2(h0.x, h0.y));
  vec4 t10 = texture2D(tex, vec2(h1.x, h0.y));
  vec4 t01 = texture2D(tex, vec2(h0.x, h1.y));
  vec4 t11 = texture2D(tex, vec2(h1.x, h1.y));
  return g0.y * (g0.x * t00 + g1.x * t10) + g1.y * (g0.x * t01 + g1.x * t11);
}
vec4 simSmooth(vec2 uv) { return cubic(u_sim, uv); }
float greenAt(vec2 uv) { return dec(cubic(u_simC, uv).r); }
float pig(vec2 uv) {
  vec4 t = simSmooth(uv);
  return dec(t.r) + dec(t.g) + greenAt(uv);
}

void main() {
  vec2 px = gl_FragCoord.xy / u_scale;
  vec2 size = u_res / u_scale;
  vec2 pp = vec2(px.x, size.y - px.y);

  float h = tooth(pp);
  float valley = clamp((0.5 - h) * 2.2, -1.0, 1.0);

  vec2 q = vec2(fbm(pp / 54.0), fbm(pp / 54.0 + 31.0)) - 0.5;
  // always-on life: the wet edges drift and breathe very slowly
  vec2 breathe = vec2(
    fbm(pp / 120.0 + vec2(u_time * 0.05, -u_time * 0.035)),
    fbm(pp / 120.0 + vec2(-u_time * 0.04, u_time * 0.045) + 17.0)
  ) - 0.5;
  vec2 fine = vec2(noise(pp / 9.0), noise(pp / 9.0 + 11.0)) - 0.5;
  vec2 warp = q * 0.7 * u_cell * mix(1.5, 2.2, u_torn) + fine * u_cell * (0.35 + 0.5 * u_torn);
  warp += breathe * 22.0;
  vec2 uv = (pp + warp) / size;
  vec2 uv2 = uv + vec2(0.004, -0.003) + q * 0.016;
  vec4 s = simSmooth(uv);
  vec4 s2 = simSmooth(uv2);

  float a = 0.64 * dec(s.r) + 0.42 * dec(s2.r);
  float b = 0.64 * dec(s.g) + 0.42 * dec(s2.g);
  float c = 0.64 * greenAt(uv) + 0.42 * greenAt(uv2);
  float wet = s.b;
  float dep = s.a;

  // some puddles dried with a crisp, visible outline; others stayed soft and melted away
  float outlined = smoothstep(0.52, 0.68, fbm(pp / 260.0 + 21.0));
  float cut = smoothstep(0.002, 0.045, a + b + c);
  float edge = mix(mix(1.0, cut, 0.75 + 0.25 * outlined), smoothstep(0.012, 0.11, a + b + c), u_torn);
  a *= edge;
  b *= edge;
  c *= edge;

  float drift = fbm(pp / 130.0 + 5.0);
  float depth = 0.9 + 0.2 * fbm(pp / 95.0 + 9.0);
  // hue wanders across the sheet: each colour shifts toward the third colour in patches
  float shift = smoothstep(0.3, 0.7, drift);
  vec3 kA = mix(u_kA, u_kC, 0.4 * shift);
  vec3 kB = mix(u_kB, u_kC, 0.4 * (1.0 - shift));

  float gran = 0.3 + 0.7 * dep;
  float gA = clamp(1.0 - valley * 0.28 * gran, 0.7, 1.3);
  float gB = clamp(1.0 - valley * 0.15 * gran, 0.8, 1.2);
  float lustre = 1.0;

  vec3 absorb = (a * gA * kA + b * gB * kB + c * gB * u_kD) * depth * u_intensity * lustre;

  vec2 e1 = vec2(1.8 / u_grid.x, 0.0);
  vec2 e2 = vec2(0.0, 1.8 / u_grid.y);
  float gx = pig(uv + e1) - pig(uv - e1);
  float gy = pig(uv + e2) - pig(uv - e2);
  float rim = smoothstep(0.08, 0.35, length(vec2(gx, gy)));
  absorb *= 1.0 + (0.45 + 0.5 * max(outlined, u_torn)) * rim * smoothstep(0.004, 0.08, a + b + c);

  float tint = texture2D(u_tint, pp / size).r;
  absorb += tint * u_pointerTint * u_kC * (0.7 + 0.3 * drift) * (1.0 - 0.25 * valley * gran);

  absorb /= 1.0 + 0.3 * dot(absorb, vec3(0.333));
  vec3 col = u_paper * exp(-absorb);

  float relief = (h - tooth(pp + vec2(1.4, 0.0))) * 0.9 + (h - tooth(pp + vec2(0.0, 1.4))) * 0.6;
  col *= 1.0 + relief * 0.11 + 0.014 * (h - 0.5);
  col *= 1.015 - 0.04 * (pp.y / size.y);
  col += (hash(pp) - 0.5) * 0.006;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

type Rgb = [number, number, number];

const toRgb = (ctx: CanvasRenderingContext2D, value: string, fallback: Rgb): Rgb => {
  ctx.fillStyle = '#000';
  ctx.fillStyle = value || '#000';
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return a === 0 || !value ? fallback : [r / 255, g / 255, b / 255];
};

const absorbance = (c: Rgb): Rgb => [-Math.log(Math.max(c[0], 0.03)), -Math.log(Math.max(c[1], 0.03)), -Math.log(Math.max(c[2], 0.03))];

const compile = (gl: WebGLRenderingContext, type: number, src: string) => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

const cellHash = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const valueNoise = (x: number, y: number) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(0, 1, x - xi);
  const v = smooth(0, 1, y - yi);
  return lerp(
    lerp(cellHash(xi, yi), cellHash(xi + 1, yi), u),
    lerp(cellHash(xi, yi + 1), cellHash(xi + 1, yi + 1), u),
    v,
  );
};

const seededRandom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967295;
};

interface Stroke {
  from: number;
  to: number;
  path: [number, number][];
  radius: number;
  water: number;
  a: number;
  b: number;
  /** green pigment */
  c?: number;
  /** hard: a puddle laid on dry paper that keeps a sharp edge instead of feathering out */
  hard?: boolean;
}


// Organic puddles of colour around the edges of the sheet, painted in layers like real
// watercolour: pale, wide puddles first; once they dry, smaller puddles land half over
// them (the overlap reads darker, like coloured glass); then a few small, strong drops.
// Most land on dry paper, so they keep an even, see-through fill and a crisp, ragged
// edge with a thin darker line. A few soft, very wet patches go down first for contrast.
const puddleAt = (rnd: () => number, side: number, inset: number, drift: number): [number, number][] => {
  const along = 0.02 + rnd() * 0.96;
  const x = side === 0 || side === 2 ? along : side === 1 ? 1 - inset : inset;
  const y = side === 0 ? inset : side === 2 ? 1 - inset : along;
  const angle = rnd() * Math.PI * 2;
  return [[x, y], [x + Math.cos(angle) * drift, y + Math.sin(angle) * drift]];
};

// sit across an earlier puddle: centred near its rim, so roughly half of the new one covers it
// (sizes are in "unit" = sqrt(gridW * gridH); a typical block is ~2.4:1, so a unit is about
// 0.64 of the width and 1.55 of the height)
const overlap = (rnd: () => number, under: Stroke, drift: number): [number, number][] => {
  const [ux, uy] = under.path[0];
  const angle = rnd() * Math.PI * 2;
  const reach = under.radius * (0.35 + rnd() * 0.6);
  const x = ux + Math.cos(angle) * reach * 0.64;
  const y = uy + Math.sin(angle) * reach * 1.55;
  const a2 = rnd() * Math.PI * 2;
  return [[x, y], [x + Math.cos(a2) * drift, y + Math.sin(a2) * drift]];
};

const layer = (
  count: number,
  seed: number,
  start: number,
  gap: number,
  opts: { drift: [number, number]; width: [number, number]; amount: [number, number]; water: number; hard: number; inset: number },
  over?: Stroke[],
): Stroke[] =>
  Array.from({ length: count }, (_, k) => {
    const rnd = seededRandom(seed + k * 31);
    const pick = ([lo, hi]: [number, number]) => lo + (hi - lo) * rnd();
    const side = (k + Math.floor(seed / 100)) % 4;
    const drift = pick(opts.drift);
    const from = start + k * gap + Math.floor(rnd() * 4);
    const hue = rnd();
    const amount = pick(opts.amount);
    return {
      from,
      to: from + 6 + Math.floor(drift * 60),
      path: over && rnd() < 0.6 ? overlap(rnd, over[Math.floor(rnd() * over.length)], drift) : puddleAt(rnd, side, Math.pow(rnd(), 1.3) * opts.inset - 0.02, drift),
      radius: pick(opts.width),
      water: opts.water,
      a: hue < 0.45 ? amount : 0,
      b: hue >= 0.45 && hue < 0.75 ? amount : 0,
      c: hue >= 0.75 ? amount : 0,
      hard: rnd() < opts.hard,
    };
  });

// sizes run from huge pale washes that spill off the corners down to tiny dots
const HUGE: Stroke[] = layer(4, 401, 0, 7, { drift: [0.02, 0.06], width: [0.27, 0.4], amount: [0.011, 0.02], water: 0.3, hard: 0.75, inset: 0.0 });
const SOFT: Stroke[] = layer(3, 501, 8, 9, { drift: [0.02, 0.06], width: [0.1, 0.16], amount: [0.03, 0.05], water: 0.9, hard: 0, inset: 0.12 });
const LARGE: Stroke[] = layer(9, 607, 40, 11, { drift: [0.03, 0.09], width: [0.12, 0.2], amount: [0.018, 0.034], water: 0.34, hard: 0.8, inset: 0.16 }, HUGE);
const MEDIUM: Stroke[] = layer(11, 709, 175, 9, { drift: [0.02, 0.06], width: [0.06, 0.12], amount: [0.028, 0.052], water: 0.36, hard: 0.8, inset: 0.2 }, LARGE);
const SMALL: Stroke[] = layer(10, 811, 285, 5, { drift: [0.0, 0.025], width: [0.025, 0.05], amount: [0.045, 0.08], water: 0.32, hard: 0.9, inset: 0.22 }, MEDIUM);
const TINY: Stroke[] = layer(18, 853, 330, 2, { drift: [0, 0.006], width: [0.007, 0.018], amount: [0.08, 0.13], water: 0.25, hard: 1, inset: 0.24 });

// splatters: a flick of the brush leaves a spray of dots of mixed sizes fanning out one
// way from a point, plus a couple of short streaks
const spray = (seed: number, start: number, count: number): Stroke[] => {
  const rnd = seededRandom(seed);
  const [[cx, cy]] = puddleAt(rnd, Math.floor(rnd() * 4), Math.pow(rnd(), 1.5) * 0.14, 0);
  const aim = rnd() * Math.PI * 2;
  const hue = rnd();
  const out: Stroke[] = [];
  for (let k = 0; k < count; k++) {
    const angle = aim + (rnd() - 0.5) * 1.8;
    const dist = Math.pow(rnd(), 0.75) * 0.14;
    const x = cx + Math.cos(angle) * dist * 0.64;
    const y = cy + Math.sin(angle) * dist * 1.55;
    const streak = k < 2;
    const amount = 0.09 + rnd() * 0.06;
    const from = start + Math.floor(dist * 40);
    const len = streak ? 0.025 + rnd() * 0.03 : 0;
    out.push({
      from,
      to: from + (streak ? 4 : 1),
      path: [[x, y], [x + Math.cos(angle) * len * 0.64, y + Math.sin(angle) * len * 1.55]],
      radius: streak ? 0.0055 + rnd() * 0.003 : 0.005 + Math.pow(rnd(), 3) * 0.014,
      water: 0.2,
      a: hue < 0.45 ? amount : 0,
      b: hue >= 0.45 && hue < 0.75 ? amount : 0,
      c: hue >= 0.75 ? amount : 0,
      hard: true,
    });
  }
  return out;
};
const SPLATTERS: Stroke[] = [
  ...spray(1201, 300, 26),
  ...spray(1307, 335, 22),
  ...spray(1409, 360, 30),
  ...spray(1511, 385, 18),
];

const STROKES: Stroke[] = [...HUGE, ...SOFT, ...LARGE, ...MEDIUM, ...SMALL, ...TINY, ...SPLATTERS];

const strokePoint = (path: [number, number][], u: number): [number, number] => {
  const f = u * (path.length - 1);
  const i = Math.min(Math.floor(f), path.length - 2);
  const t = f - i;
  return [lerp(path[i][0], path[i + 1][0], t), lerp(path[i][1], path[i + 1][1], t)];
};

function createSim(gw: number, gh: number, reserve: Float32Array, torn: boolean, cellPx = 4) {
  // noise is tuned for 4px cells: scale it so shapes keep the same size on any grid
  const ns = cellPx / 4;
  const n = gw * gh;
  const unit = Math.sqrt(gw * gh);
  const wet = new Float32Array(n);
  const pa = new Float32Array(n);
  const pb = new Float32Array(n);
  const pc = new Float32Array(n);
  const da = new Float32Array(n);
  const db = new Float32Array(n);
  const dc = new Float32Array(n);
  const dw = new Float32Array(n);
  const dpa = new Float32Array(n);
  const dpb = new Float32Array(n);
  const dpc = new Float32Array(n);
  const open = new Float32Array(n);
  const hardMap = new Float32Array(n);
  const stamps = new Int32Array(n).fill(-1);
  const cover = new Float32Array(n);
  const perm = new Float32Array(n);
  const rand = seededRandom(11);
  const flow = torn ? 0.34 : 0.5;
  const mixing = torn ? 0.025 : 0.08;

  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      perm[i] = 0.4 + 1.1 * valueNoise(x * ns * 0.23, y * ns * 0.23) * (0.6 + 0.8 * valueNoise(x * ns * 0.7 + 40, y * ns * 0.7));
      open[i] = 1 - 0.94 * reserve[i];
    }
  }

  const flowPass = () => {
    dw.fill(0);
    dpa.fill(0);
    dpb.fill(0);
    dpc.fill(0);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        for (let k = 0; k < 2; k++) {
          if (k === 0 ? x + 1 >= gw : y + 1 >= gh) continue;
          const j = k === 0 ? i + 1 : i + gw;
          const wi = wet[i];
          const wj = wet[j];
          if (wi === 0 && wj === 0) continue;
          const d = wi - wj;
          const ad = Math.abs(d);
          const lowest = Math.min(wi, wj);
          let gate = (open[i] + open[j]) * 0.5;
          // a sharp-edged puddle barely wicks into the dry paper around it
          if ((wi < 0.01 && hardMap[j] > 0.5) || (wj < 0.01 && hardMap[i] > 0.5)) gate *= 0.08;
          const mean = (wi + wj) * 0.5;
          if (lowest > 0.02 && ad < 0.0002) continue;
          const hi = d > 0 ? i : j;
          const lo = d > 0 ? j : i;
          let q = flow * ((perm[i] + perm[j]) * 0.5) * gate * (mean + 0.03) * ad;
          q = Math.min(q, 0.2 * ad);
          if (q > 0) {
            dw[hi] -= q;
            dw[lo] += q;
            if (wet[hi] > 0.05) {
              const frac = Math.min(q / Math.max(wet[hi], 0.04), 0.2);
              const ma = pa[hi] * frac;
              const mb = pb[hi] * frac;
              const mc = pc[hi] * frac;
              dpa[hi] -= ma;
              dpa[lo] += ma;
              dpb[hi] -= mb;
              dpb[lo] += mb;
              dpc[hi] -= mc;
              dpc[lo] += mc;
            }
          }
          const m = mixing * lowest * gate;
          if (m > 0) {
            const xa = (pa[i] - pa[j]) * m;
            const xb = (pb[i] - pb[j]) * m;
            const xc = (pc[i] - pc[j]) * m;
            dpa[i] -= xa;
            dpa[j] += xa;
            dpb[i] -= xb;
            dpb[j] += xb;
            dpc[i] -= xc;
            dpc[j] += xc;
          }
        }
      }
    }
    for (let i = 0; i < n; i++) {
      wet[i] = Math.max(wet[i] + dw[i], 0);
      pa[i] = Math.max(pa[i] + dpa[i], 0);
      pb[i] = Math.max(pb[i] + dpb[i], 0);
      pc[i] = Math.max(pc[i] + dpc[i], 0);
    }
  };

  const local = () => {
    for (let i = 0; i < n; i++) {
      const w = wet[i];
      if (w === 0 && pa[i] === 0 && pb[i] === 0 && pc[i] === 0) continue;
      let dryNear = 0;
      if (w > 0) {
        const x = i % gw;
        if (x > 0 && wet[i - 1] < 0.02) dryNear++;
        if (x + 1 < gw && wet[i + 1] < 0.02) dryNear++;
        if (i >= gw && wet[i - gw] < 0.02) dryNear++;
        if (i + gw < n && wet[i + gw] < 0.02) dryNear++;
      }
      // the rim of a puddle evaporates faster, so water keeps flowing outward and
      // carries pigment to the edge, where it dries as a darker outline
      const w2 = Math.max(w - 0.0026 * (1 + EDGE_EVAP * (1 + 2.5 * hardMap[i]) * dryNear) * (0.75 + 0.5 * (1 - Math.min(w, 1))) * (0.8 + 0.4 * perm[i]), 0);
      wet[i] = w2;
      const settle = w2 < 0.03 ? 1 : 0.004 + 0.09 * (1 - smooth(0.03, 0.4, w2));
      const sa = pa[i] * settle;
      const sb = pb[i] * settle;
      const sc = pc[i] * settle;
      pa[i] -= sa;
      pb[i] -= sb;
      pc[i] -= sc;
      da[i] += sa;
      db[i] += sb;
      dc[i] += sc;
      if (w2 > 0.2) {
        const lift = (w2 - 0.2) * 0.008;
        const la = da[i] * lift * 0.7;
        const lb = db[i] * lift * 0.4;
        const lc = dc[i] * lift * 0.5;
        da[i] -= la;
        db[i] -= lb;
        dc[i] -= lc;
        pa[i] += la;
        pb[i] += lb;
        pc[i] += lc;
      }
    }
  };

  const drop = (cx: number, cy: number, radius: number, water: number, a: number, b: number, hard = false, stamp = -1, c = 0) => {
    const r = radius * unit;
    const x0 = Math.max(Math.floor(cx - r), 0);
    const x1 = Math.min(Math.ceil(cx + r), gw - 1);
    const y0 = Math.max(Math.floor(cy - r), 0);
    const y1 = Math.min(Math.ceil(cy + r), gh - 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        // irregular, lobed outline instead of a perfect circle
        const seedX = stamp >= 0 ? stamp * 17.3 : cx * 0.37;
        const seedY = stamp >= 0 ? stamp * 9.1 : cy * 0.53;
        const lobe = hard
          ? (() => {
              // smooth wavy outline (a few soft lobes per puddle) plus a little ragged grain
              const th = Math.atan2(y - cy, x - cx);
              return (
                0.82 +
                0.14 * Math.sin(2 * th + seedX) +
                0.09 * Math.sin(3 * th + seedY) +
                0.05 * Math.sin(5 * th + seedX * 1.7) +
                0.07 * (valueNoise(x * ns * 0.35, y * ns * 0.35) - 0.5)
              );
            })()
          : 0.75 + 0.4 * valueNoise(x * ns * 0.11 + seedX, y * ns * 0.11 + seedY);
        const d2 = ((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (r * r * lobe * lobe);
        if (d2 >= 1) continue;
        const f = (1 - d2) * (1 - d2);
        const i = y * gw + x;
        const k = open[i];
        // a hard stroke lays one even coat: track how much this stroke already put here
        // and only top it up (soft, anti-aliased edge; no stripes where the brush overlaps)
        let share = 1;
        if (stamp >= 0) {
          const edgeSoft = Math.min(1, ((1 - Math.sqrt(d2)) * r * lobe) / Math.min(2.6, Math.max(r * 0.45, 0.35)));
          if (stamps[i] !== stamp) {
            stamps[i] = stamp;
            cover[i] = 0;
          }
          share = Math.max(edgeSoft - cover[i], 0);
          if (share <= 0) continue;
          cover[i] += share;
        }
        if (water > 0) wet[i] = Math.max(wet[i], water * Math.min(1, hard ? (1 - d2) * 6 : f * 1.7) * (0.3 + 0.7 * k));
        if (hard) hardMap[i] = 1;
        else if (water > 0) hardMap[i] *= 0.5;
        // a puddle is fairly even inside and ends at a firm edge (a sharp one if hard)
        const fill = hard ? 0.9 + 0.2 * valueNoise(x * ns * 0.2, y * ns * 0.2) : Math.min(1, (1 - d2) * 2.4) * (0.8 + 0.4 * valueNoise(x * ns * 0.3, y * ns * 0.3));
        // a hard stroke lays its whole coat at once (each spot is painted once per stroke)
        const coat = hard ? 9 * share : 1.1;
        pa[i] += a * fill * coat * k;
        pb[i] += b * fill * coat * k;
        pc[i] += c * fill * coat * k;
      }
    }
  };

  // drop clean water on dried paint: it re-dissolves the settled pigment so the flow
  // pushes it outward and it dries again as a pale centre with a dark cauliflower rim
  // (mx, my) is how far the pointer moved since the last rewet, in grid cells: the lifted
  // paint is dragged that way and pushed out from the centre, like a brush through wet paint
  const rewet = (cx: number, cy: number, radius: number, water: number, mx = 0, my = 0) => {
    const r = radius * unit;
    const x0 = Math.max(Math.floor(cx - r), 0);
    const x1 = Math.min(Math.ceil(cx + r), gw - 1);
    const y0 = Math.max(Math.floor(cy - r), 0);
    const y1 = Math.min(Math.ceil(cy + r), gh - 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d2 = ((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (r * r);
        if (d2 >= 1) continue;
        const i = y * gw + x;
        const k = open[i];
        const f = (1 - d2) * k;
        wet[i] = Math.max(wet[i], water * Math.min(1, (1 - d2) * 1.6) * (0.3 + 0.7 * k));
        const lift = 0.7 * f;
        const la = da[i] * lift;
        const lb = db[i] * lift;
        const lc = dc[i] * lift;
        da[i] -= la;
        db[i] -= lb;
        dc[i] -= lc;
        pa[i] += la;
        pb[i] += lb;
        pc[i] += lc;
      }
    }
    // move the loose paint a little along the pointer's path
    const moveLen = Math.hypot(mx, my);
    const cap = r * 0.9;
    const sx = moveLen > cap ? (mx / moveLen) * cap : mx;
    const sy = moveLen > cap ? (my / moveLen) * cap : my;
    dpa.fill(0);
    dpb.fill(0);
    dpc.fill(0);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d2 = (dx * dx + dy * dy) / (r * r);
        if (d2 >= 1) continue;
        const i = y * gw + x;
        const w = 1 - d2;
        const tx = Math.round(x + sx * 1.15 * w);
        const ty = Math.round(y + sy * 1.15 * w);
        if (tx < 0 || ty < 0 || tx >= gw || ty >= gh) continue;
        const j = ty * gw + tx;
        if (j === i) continue;
        const share = 0.6 * w * open[j];
        const ma = pa[i] * share;
        const mb = pb[i] * share;
        const mc = pc[i] * share;
        dpa[i] -= ma;
        dpb[i] -= mb;
        dpc[i] -= mc;
        dpa[j] += ma;
        dpb[j] += mb;
        dpc[j] += mc;
        wet[j] = Math.max(wet[j], wet[i] * 0.8);
      }
    }
    const ex0 = Math.max(x0 - Math.ceil(cap + r), 0);
    const ex1 = Math.min(x1 + Math.ceil(cap + r), gw - 1);
    const ey0 = Math.max(y0 - Math.ceil(cap + r), 0);
    const ey1 = Math.min(y1 + Math.ceil(cap + r), gh - 1);
    for (let y = ey0; y <= ey1; y++) {
      for (let x = ex0; x <= ex1; x++) {
        const i = y * gw + x;
        pa[i] = Math.max(pa[i] + dpa[i], 0);
        pb[i] = Math.max(pb[i] + dpb[i], 0);
        pc[i] = Math.max(pc[i] + dpc[i], 0);
      }
    }
  };

  const pickBloom = () => {
    let best = -1;
    let bx = gw / 2;
    let by = gh / 2;
    for (let s = 0; s < 90; s++) {
      const x = Math.floor(rand() * gw);
      const y = Math.floor(rand() * gh);
      const i = y * gw + x;
      const score = (pa[i] + pb[i] + pc[i] + da[i] + db[i] + dc[i]) * open[i] * (0.6 + rand() * 0.8);
      if (score > best) {
        best = score;
        bx = x;
        by = y;
      }
    }
    return [bx, by];
  };

  // blots added live (from the pointer): each one blooms out from its centre over a few ticks
  type Blot = { cx: number; cy: number; radius: number; water: number; a: number; b: number; c: number; hard: boolean; stamp: number; from: number; to: number };
  let live: Blot[] = [];
  const runLive = (tick: number) => {
    if (!live.length) return;
    for (const blot of live) {
      if (tick < blot.from) continue;
      const u = Math.min((tick - blot.from) / (blot.to - blot.from), 1);
      const grow = 0.45 + 0.55 * Math.sqrt(u);
      const per = blot.hard ? 1 : 1 / (blot.to - blot.from);
      drop(blot.cx, blot.cy, blot.radius * grow, blot.water, blot.a * per, blot.b * per, blot.hard, blot.hard ? blot.stamp : -1, blot.c * per);
    }
    live = live.filter((blot) => tick < blot.to);
  };

  const runScript = (tick: number) => {
    for (let s = 0; s < STROKES.length; s++) {
      const stroke = STROKES[s];
      if (tick < stroke.from || tick >= stroke.to) continue;
      const u = (tick - stroke.from) / (stroke.to - stroke.from);
      const [px, py] = strokePoint(stroke.path, u);
      // the brush runs a little drier toward the end of the stroke
      const dry = stroke.hard ? 1.15 - 0.35 * u : 1 - 0.55 * u;
      const jitter = stroke.hard ? 1 : 0.9 + 0.2 * rand();
      drop(px * gw, py * gh, stroke.radius * jitter, stroke.water, stroke.a * dry, stroke.b * dry, stroke.hard, stroke.hard ? s : -1, (stroke.c ?? 0) * dry);
    }
    if (BLOOM_TICKS.includes(tick)) {
      const [bx, by] = pickBloom();
      drop(bx, by, 0.05 + 0.03 * rand(), 1, 0, 0);
    }
  };

  const tex = new Uint8Array(n * 4);
  const texC = new Uint8Array(n);
  const enc = (v: number) => Math.min(Math.sqrt(v / 1.6) * 255, 255);

  return {
    step(tick: number) {
      if (tick < TOTAL_TICKS) runScript(tick);
      runLive(tick);
      for (let p = 0; p < FLOW_PASSES; p++) flowPass();
      local();
    },
    drop,
    rewet,
    addBlot: (blot: Blot) => {
      live.push(blot);
    },
    bloomSpot: () => pickBloom(),
    green: () => texC,
    wetTotal() {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += wet[i];
      return sum;
    },
    pack() {
      for (let i = 0; i < n; i++) {
        const a = pa[i] + da[i];
        const b = pb[i] + db[i];
        const c = pc[i] + dc[i];
        const total = a + b + c;
        const o = i * 4;
        tex[o] = enc(a);
        tex[o + 1] = enc(b);
        tex[o + 2] = Math.min(wet[i] * 255, 255);
        tex[o + 3] = total > 0.0005 ? ((da[i] + db[i] + dc[i]) / total) * 255 : 0;
        texC[i] = enc(c);
      }
      return tex;
    },
  };
}

type Sim = ReturnType<typeof createSim>;

type Box = { left: number; right: number; top: number; bottom: number };

/** The boxes of the actual text lines and the button, not their full-width containers. */
const measureInk = (content: HTMLElement): Box[] => {
  const boxes: Box[] = [];
  const add = (r: DOMRect) => {
    if (r.width > 0 && r.height > 0) boxes.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
  };
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    if (node.parentElement?.closest('a, button')) continue;
    range.selectNodeContents(node);
    for (const r of Array.from(range.getClientRects())) add(r);
  }
  content.querySelectorAll('a, button, img, svg, input').forEach((el) => add(el.getBoundingClientRect()));
  if (!boxes.length) add(content.getBoundingClientRect());
  return boxes;
};

const buildReserve = (gw: number, gh: number, width: number, height: number, ink: Box[], rootRect: DOMRect) => {
  const reserve = new Float32Array(gw * gh);
  if (!ink.length) return reserve;
  const sx = width / gw;
  const sy = height / gh;
  const ns = sx / 4;
  const lines = ink.map((b) => ({
    left: b.left - rootRect.left - 8,
    right: b.right - rootRect.left + 8,
    top: b.top - rootRect.top - 6,
    bottom: b.bottom - rootRect.top + 6,
  }));
  const left = Math.min(...lines.map((b) => b.left));
  const right = Math.max(...lines.map((b) => b.right));
  const top = Math.min(...lines.map((b) => b.top));
  const bottom = Math.max(...lines.map((b) => b.bottom));
  // organic oval around the text instead of a box
  const ox = (left + right) / 2;
  const oy = (top + bottom) / 2;
  const rx = ((right - left) / 2) * 1.18 + 30;
  const ry = ((bottom - top) / 2) * 1.3 + 30;
  const radius = (rx + ry) * 0.3;
  // gaps between the text and the block edges: a strip along each edge always stays paintable
  const gapX = Math.max(Math.min(left, width - right), 1);
  const gapY = Math.max(Math.min(top, height - bottom), 1);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const cx = (x + 0.5) * sx;
      const cy = (y + 0.5) * sy;
      // guard hugging each text line so the words are always protected
      let near = Infinity;
      for (const b of lines) {
        const d = Math.hypot(Math.max(b.left - cx, 0, cx - b.right), Math.max(b.top - cy, 0, cy - b.bottom));
        if (d < near) near = d;
      }
      const guard = 1 - smooth(4, 30, near - (valueNoise(x * ns * 0.25, y * ns * 0.25) - 0.5) * 16);
      // superellipse oval with large, slow wobble for a hand-painted rim
      const r = Math.pow(Math.pow(Math.abs(cx - ox) / rx, 3) + Math.pow(Math.abs(cy - oy) / ry, 3), 1 / 3);
      const wobble = Math.max((valueNoise(x * ns * 0.06, y * ns * 0.06) - 0.5) * 110 + (valueNoise(x * ns * 0.19 + 9, y * ns * 0.19) - 0.5) * 34, -30);
      const oval = 1 - smooth(-12, 48, (r - 1) * radius - wobble);
      const keep = Math.min(
        smooth(gapX * 0.2, gapX * 0.95, Math.min(cx, width - cx)),
        smooth(gapY * 0.2, gapY * 0.95, Math.min(cy, height - cy)),
      );
      reserve[y * gw + x] = Math.max(guard, oval * keep);
    }
  }
  return reserve;
};

export default function WatercolourWashField({
  title = 'Breathe in, brighten up',
  body = 'Gentle classes for every body, in a bright, airy studio that feels like a deep breath.',
  buttonLabel = 'Try a free class',
  buttonLink = '#classes',
  washIntensity = 62,
  edgeStyle = 'soft',
  pointerTint = 50,
  ariaLabel,
  children,
  className,
}: WatercolourWashFieldProps) {
  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef({ washIntensity, edgeStyle, pointerTint });
  settingsRef.current = { washIntensity, edgeStyle, pointerTint };
  const redrawRef = useRef<() => void>(() => {});
  const rebuildRef = useRef<() => void>(() => {});
  const [painted, setPainted] = useState(false);
  const [revealed, setRevealed] = useState(true);
  const titleId = `${useId()}-title`;

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const content = contentRef.current;
    if (!root || !canvas || !content) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
    if (!gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vs || !fs || !program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    const u = (name: string) => gl.getUniformLocation(program, name);
    const loc = {
      sim: u('u_sim'), res: u('u_res'), scale: u('u_scale'), grid: u('u_grid'), cell: u('u_cell'),
      intensity: u('u_intensity'), torn: u('u_torn'), kA: u('u_kA'), kB: u('u_kB'), kC: u('u_kC'), paper: u('u_paper'), tint: u('u_tint'), pointerTint: u('u_pointerTint'), time: u('u_time'), simC: u('u_simC'), kD: u('u_kD'),
    };
    gl.uniform1i(loc.sim, 0);
    gl.uniform1i(loc.tint, 1);
    gl.uniform1i(loc.simC, 2);
    const greenTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, greenTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const tintTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tintTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);

    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const readColors = () => {
      const style = getComputedStyle(root);
      const read = (value: string, fallback: Rgb) => (probe ? toRgb(probe, value.trim(), fallback) : fallback);
      const kA = absorbance(read(style.getPropertyValue('--color-one'), [1, 0.33, 0.47]));
      const kB = absorbance(read(style.getPropertyValue('--color-two'), [1, 0.58, 0.1]));
      gl.uniform3fv(loc.kA, kA);
      gl.uniform3fv(loc.kB, kB);
      gl.uniform3fv(loc.kC, absorbance(read(style.getPropertyValue('--color-three'), [1, 0.85, 0.2])));
      gl.uniform3fv(loc.kD, absorbance(read(style.getPropertyValue('--color-four'), [0.36, 0.79, 0.25])));
      gl.uniform3fv(loc.paper, read(style.backgroundColor, [0.988, 0.984, 0.969]));
    };

    let sim: Sim | null = null;
    let gridW = 0;
    let gridH = 0;
    let tick = 0;
    let catchTo = 0;
    let acc = 0;
    let started = reduced;
    let visible = false;
    let frame = 0;
    let last = 0;
    let finished = false;
    let tintW = 0;
    let tintH = 0;
    let tintField = new Float32Array(0);
    let tintScratch = new Float32Array(0);
    let tintBytes = new Uint8Array(0);
    let tintEnergy = 0;
    let target: [number, number] | null = null;
    let eased: [number, number] | null = null;
    let lastMove = 0;
    let activeUntil = TOTAL_TICKS + 60;
    let ambientBlooms = 0;
    let paintVersion = 1;
    let paintUploaded = 0;
    let tintVersion = 1;
    let tintUploaded = 0;
    let lastAmbient = 0;
    let lastRewetAt: [number, number] | null = null;
    let rewetCount = Math.floor(Math.random() * 90);
    let brushStamp = 50000;
    let travelled = 0;
    let lastDrag = -99;
    let lastDragAt: [number, number] | null = null;
    let nextBlotAt = 0;

    const stepTint = (frames: number) => {
      if (!tintW) return;
      const idle = performance.now() - lastMove > 450;
      if (target && eased) {
        const k = 1 - Math.pow(1 - TINT_EASE, frames);
        eased[0] += (target[0] - eased[0]) * k;
        eased[1] += (target[1] - eased[1]) * k;
        if (!idle) {
          const r = 0.13 * Math.sqrt(gridW * gridH) / TINT_CELL;
          const cx = eased[0] / TINT_CELL;
          const cy = eased[1] / TINT_CELL;
          const x0 = Math.max(Math.floor(cx - r), 0);
          const x1 = Math.min(Math.ceil(cx + r), tintW - 1);
          const y0 = Math.max(Math.floor(cy - r), 0);
          const y1 = Math.min(Math.ceil(cy + r), tintH - 1);
          for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              const d2 = ((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (r * r);
              if (d2 >= 1) continue;
              const i = y * tintW + x;
              tintField[i] = Math.min(tintField[i] + 0.014 * frames * (1 - d2) * (1 - d2), 0.5);
            }
          }
        }
      }
      const decay = Math.pow(TINT_DECAY, frames);
      let peak = 0;
      for (let y = 0; y < tintH; y++) {
        for (let x = 0; x < tintW; x++) {
          const i = y * tintW + x;
          const l = x > 0 ? tintField[i - 1] : tintField[i];
          const rr = x + 1 < tintW ? tintField[i + 1] : tintField[i];
          const u = y > 0 ? tintField[i - tintW] : tintField[i];
          const d = y + 1 < tintH ? tintField[i + tintW] : tintField[i];
          const v = (tintField[i] * 0.6 + (l + rr + u + d) * 0.1) * decay;
          tintScratch[i] = v < 0.0004 ? 0 : v;
          if (v > peak) peak = v;
        }
      }
      [tintField, tintScratch] = [tintScratch, tintField];
      tintEnergy = peak;
    };

    const draw = () => {
      if (!sim) return;
      gl.uniform1f(loc.time, reduced ? 0 : (performance.now() / 1000) % 10000);
      const { washIntensity: amount, edgeStyle: edge } = settingsRef.current;
      gl.uniform1f(loc.intensity, Math.min(Math.max(amount, 0), 100) / 66);
      gl.uniform1f(loc.torn, edge === 'torn' ? 1 : 0);
      gl.uniform1f(loc.pointerTint, 0);
      // only re-send the paint when it actually changed (the slow drift alone needs no upload)
      if (tintVersion !== tintUploaded) {
        tintUploaded = tintVersion;
        for (let i = 0; i < tintField.length; i++) tintBytes[i] = Math.min(tintField[i] * 510, 255);
        gl.activeTexture(gl.TEXTURE1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, tintW, tintH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, tintBytes);
        gl.activeTexture(gl.TEXTURE0);
      }
      if (paintVersion !== paintUploaded) {
        paintUploaded = paintVersion;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gridW, gridH, 0, gl.RGBA, gl.UNSIGNED_BYTE, sim.pack());
        gl.activeTexture(gl.TEXTURE2);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gridW, gridH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, sim.green());
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const rebuild = () => {
      const rootRect = root.getBoundingClientRect();
      const { width, height } = rootRect;
      if (width === 0 || height === 0) return;
      const narrow = width < 640;
      const scale = narrow ? Math.min(window.devicePixelRatio || 1, 2) : Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      gl.viewport(0, 0, canvas.width, canvas.height);
      const cell = Math.max(2.5, Math.sqrt((width * height) / TARGET_CELLS));
      gridW = Math.ceil(width / cell);
      gridH = Math.ceil(height / cell);
      gl.uniform2f(loc.res, canvas.width, canvas.height);
      gl.uniform1f(loc.scale, scale);
      gl.uniform2f(loc.grid, gridW, gridH);
      gl.uniform1f(loc.cell, width / gridW);
      tintW = Math.ceil(gridW / TINT_CELL);
      tintH = Math.ceil(gridH / TINT_CELL);
      tintField = new Float32Array(tintW * tintH);
      tintScratch = new Float32Array(tintW * tintH);
      tintBytes = new Uint8Array(tintW * tintH);
      tintEnergy = 0;
      tintVersion++;
      paintVersion++;

      const reserve = buildReserve(gridW, gridH, width, height, measureInk(content), rootRect);
      sim = createSim(gridW, gridH, reserve, settingsRef.current.edgeStyle === 'torn', width / gridW);
      catchTo = reduced ? TOTAL_TICKS : started ? Math.max(tick, 1) : 0;
      tick = 0;
      acc = 0;
      activeUntil = TOTAL_TICKS + 60;
      lastRewetAt = null;
      finished = false;
      draw();
      if (catchTo > 0) wake();
    };

    const loop = (now: number) => {
      frame = 0;
      if (!sim) return;
      const dt = last ? Math.min(now - last, 64) : 0;
      last = now;
      const catching = tick < catchTo;
      if (!catching) acc += dt;
      const deadline = performance.now() + (catching ? 12 : 8);
      let steps = 0;
      while (steps < 24 && performance.now() < deadline && (catching ? tick < catchTo : acc >= TICK_MS && steps < 3)) {
        if (tick < activeUntil) {
          sim.step(tick);
          paintVersion++;
        }
        tick++;
        if (!catching) acc -= TICK_MS;
        steps++;
      }
      if (!reduced && !catching && (target || tintEnergy > 0)) {
        stepTint(Math.max(dt / TICK_MS, 0.5));
        tintVersion++;
      }
      const hidingCanvas = reduced || catching;
      if (!hidingCanvas || tick >= catchTo) {
        draw();
        setPainted(true);
      }
      // every few seconds a little clean water lands on the paint and blooms (a dozen at most,
      // so the painting keeps its shape)
      if (!reduced && !catching && tick >= TOTAL_TICKS && ambientBlooms < 12 && now - lastAmbient > 4500) {
        lastAmbient = now;
        ambientBlooms++;
        const [bx, by] = sim.bloomSpot();
        sim.rewet(bx, by, 0.05 + Math.random() * 0.04, 0.7, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
        activeUntil = Math.max(activeUntil, tick + 240);
      }
      const running = !reduced || tick < activeUntil || tintEnergy > TINT_ACTIVE || (!!target && performance.now() - lastMove < 900);
      if (!running && !finished) {
        finished = true;
      }
      if ((running || tick < catchTo) && visible) frame = requestAnimationFrame(loop);
      else last = 0;
    };
    function wake() {
      if (!frame && started && visible && sim) frame = requestAnimationFrame(loop);
    }

    readColors();
    rebuild();
    if (!reduced) setRevealed(false);
    else setRevealed(true);

    redrawRef.current = () => {
      readColors();
      draw();
    };
    rebuildRef.current = () => {
      rebuild();
    };

    let resizeTimer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(rebuild, 90);
    });
    ro.observe(root);
    ro.observe(content);
    document.fonts?.ready.then(() => rebuild());

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && entry.intersectionRatio >= 0.15 && !started) {
          started = true;
          setRevealed(true);
        }
        if (visible) wake();
        else if (frame) {
          cancelAnimationFrame(frame);
          frame = 0;
          last = 0;
        }
      },
      { threshold: [0, 0.15] },
    );
    io.observe(root);

    const onMove = (event: PointerEvent) => {
      if (reduced || !sim || !started || tick < catchTo) return;
      const rect = root.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * gridW;
      const y = ((event.clientY - rect.top) / rect.height) * gridH;
      target = [x, y];
      eased = eased ?? [x, y];
      lastMove = performance.now();
      // rewet the paper: drop clear water (plus a touch of pigment) so the dried wash
      // lifts and blooms again around the pointer; the text area stays protected
      const strength = Math.min(Math.max(settingsRef.current.pointerTint, 0), 100) / 50;
      if (strength > 0) {
        // the pointer drops paint as it travels: every so often a loaded brush touches the
        // paper and a blot blooms out into an organic puddle (varied size, some crisp, some
        // soft), layering over whatever paint is already there
        const [px, py] = lastRewetAt ?? [x, y];
        travelled += Math.hypot(x - px, y - py);
        const unitCells = Math.sqrt(gridW * gridH);
        // smear the existing paint along the pointer's path, like a wet brush pulled through it
        if (tick - lastDrag >= 2) {
          const [qx, qy] = lastDragAt ?? [x, y];
          lastDrag = tick;
          lastDragAt = [x, y];
          const dragR = (0.13 + 0.05 * Math.random()) * Math.min(0.7 + 0.3 * strength, 1.3);
          sim.rewet(x, y, dragR, Math.min(0.6 + 0.2 * strength, 0.9), x - qx, y - qy);
          activeUntil = Math.max(activeUntil, tick + 300);
        }
        lastRewetAt = [x, y];
        if (travelled >= nextBlotAt) {
          travelled = 0;
          nextBlotAt = unitCells * (0.045 + Math.random() * 0.06) / Math.min(0.6 + 0.4 * strength, 1.4);
          rewetCount++;
          const colour = Math.floor(rewetCount / 5) % 3;
          const size = Math.random();
          const radius = (0.02 + Math.pow(size, 1.7) * 0.1) * Math.min(0.7 + 0.3 * strength, 1.3);
          const hard = Math.random() < 0.72;
          const amount = (hard ? 0.025 + Math.random() * 0.045 : 0.05 + Math.random() * 0.05) * Math.min(strength, 1.5);
          const spread = unitCells * 0.025;
          sim.addBlot({
            cx: x + (Math.random() - 0.5) * spread,
            cy: y + (Math.random() - 0.5) * spread,
            radius,
            water: hard ? 0.38 : 0.85,
            a: colour === 0 ? amount : 0,
            b: colour === 1 ? amount : 0,
            c: colour === 2 ? amount : 0,
            hard,
            stamp: brushStamp++,
            from: tick,
            to: tick + 8 + Math.floor(radius * 120),
          });
          activeUntil = Math.max(activeUntil, tick + 300);
        }
      }
      wake();
    };
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerdown', onMove);
    const onLeave = () => {
      lastRewetAt = null;
      lastDragAt = null;
    };
    root.addEventListener('pointerleave', onLeave);

    const onLost = (event: Event) => {
      event.preventDefault();
      cancelAnimationFrame(frame);
      frame = 0;
      setPainted(false);
    };
    canvas.addEventListener('webglcontextlost', onLost);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(resizeTimer);
      ro.disconnect();
      io.disconnect();
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerdown', onMove);
      root.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
      redrawRef.current = () => {};
      rebuildRef.current = () => {};
      gl.deleteTexture(texture);
      gl.deleteTexture(tintTexture);
      gl.deleteTexture(greenTexture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  useEffect(() => {
    redrawRef.current();
  }, [washIntensity]);

  useEffect(() => {
    rebuildRef.current();
  }, [edgeStyle]);

  const titleSize = !title || title.length <= 34 ? 'titleLarge' : title.length <= 70 ? 'titleMedium' : 'titleSmall';

  const items = [
    title ? (
      <h2 key="title" id={titleId} className={`${styles.title} ${styles[titleSize]}`}>
        {title}
      </h2>
    ) : null,
    body ? <p key="body" className={styles.body}>{body}</p> : null,
    children ? <div key="children" className={styles.extra}>{children}</div> : null,
    buttonLabel ? (
      <a key="button" className={styles.button} href={buttonLink || undefined}>
        {buttonLabel}
      </a>
    ) : null,
  ].filter(Boolean);

  return (
    <section
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      aria-label={title ? undefined : ariaLabel}
      aria-labelledby={title ? titleId : undefined}
    >
      <div className={styles.fallback} aria-hidden="true" />
      <canvas ref={canvasRef} className={painted ? styles.canvas : styles.canvasHidden} aria-hidden="true" />
      <div className={styles.frame}>
        <div ref={contentRef} className={styles.content}>
          {items.map((item, index) => (
            <div
              key={index}
              className={revealed ? styles.item : styles.itemHidden}
              style={{ '--stagger': index } as CSSProperties}
            >
              {item}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
```

```css
.root {
  --color-one: #ff5478;
  --color-two: #ff941a;
  --color-three: #ffd833;
  --color-four: #5cc941;
  --wash-display-font: 'Fredoka';
  --wash-body-font: 'Quicksand';

  position: relative;
  isolation: isolate;
  overflow: hidden;
  container-type: inline-size;
  box-sizing: border-box;
  inline-size: 100%;
  min-block-size: 480px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-items: center;
  padding-block: clamp(64px, 10%, 128px);
  padding-inline: clamp(24px, 8%, 120px);
  background: #fcfbf7;
  color: #29313f;
  font-family: var(--wash-body-font), 'Varela Round', system-ui, sans-serif;
  border-radius: 10px;
  box-shadow:
    0 0 0 1px rgb(41 49 63 / 0.05),
    0 26px 60px -42px rgb(35 42 60 / 0.3);
  caret-color: #c8186c;
}

.root::selection {
  background: color-mix(in srgb, var(--color-one) 26%, transparent);
  color: #29313f;
}

/* static approximation of the finished wash, shown until the canvas paints
   (and permanently if WebGL is unavailable) */
.fallback {
  position: absolute;
  inset: 0;
  z-index: 0;
  background:
    radial-gradient(ellipse 36% 34% at 88% 40%, color-mix(in srgb, var(--color-one) 50%, transparent), transparent 70%),
    radial-gradient(ellipse 46% 18% at 56% 0%, color-mix(in srgb, var(--color-two) 38%, transparent), transparent 70%),
    radial-gradient(ellipse 24% 22% at 4% 40%, color-mix(in srgb, var(--color-two) 32%, transparent), transparent 72%),
    radial-gradient(ellipse 58% 16% at 78% 100%, color-mix(in srgb, var(--color-one) 22%, transparent), transparent 75%),
    #fcfbf7;
}

.canvas,
.canvasHidden {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: block;
  inline-size: 100%;
  block-size: 100%;
  transition: opacity 480ms ease-out;
}

.canvasHidden {
  opacity: 0;
}

.frame {
  position: relative;
  z-index: 3;
  display: grid;
  place-items: center;
  inline-size: 100%;
}

.content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: clamp(14px, 2cqi, 22px);
  inline-size: 100%;
  max-inline-size: 40rem;
  min-inline-size: 0;
  text-align: center;
}

.item,
.itemHidden {
  max-inline-size: 100%;
  min-inline-size: 0;
  transition:
    opacity 850ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 1000ms cubic-bezier(0.22, 1, 0.36, 1),
    filter 850ms cubic-bezier(0.22, 1, 0.36, 1);
  transition-delay: calc(600ms + var(--stagger, 0) * 130ms);
}

.itemHidden {
  opacity: 0;
  transform: translateY(16px);
  filter: blur(7px);
  transition-delay: 0ms;
}

.title {
  margin: 0;
  font-family: var(--wash-display-font), 'Varela Round', 'Arial Rounded MT Bold', sans-serif;
  font-weight: 500;
  line-height: 1.05;
  letter-spacing: -0.02em;
  color: #29313f;
  text-wrap: balance;
  overflow-wrap: anywhere;
  text-shadow: 0 1px 0 rgb(255 255 255 / 0.4);
}

.titleLarge {
  font-size: clamp(36px, 6.2cqi, 64px);
}

.titleMedium {
  font-size: clamp(32px, 5.2cqi, 54px);
}

.titleSmall {
  font-size: clamp(28px, 4.4cqi, 44px);
  line-height: 1.12;
}

.body {
  margin: 0;
  max-inline-size: 34rem;
  font-size: clamp(15px, 1.6cqi, 18px);
  line-height: 1.65;
  color: #4d5563;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.extra {
  max-inline-size: 100%;
}

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-block-size: 46px;
  max-inline-size: 100%;
  box-sizing: border-box;
  margin-block-start: 6px;
  padding-block: 12px;
  padding-inline: 28px;
  border: 1px solid #000;
  border-radius: 10px;
  background: transparent;
  color: #000;
  font-family: var(--wash-body-font), 'Varela Round', system-ui, sans-serif;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.01em;
  text-decoration: none;
  text-align: center;
  overflow-wrap: anywhere;
  transition:
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 240ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 200ms ease-out,
    border-color 200ms ease-out;
}

.button:hover {
  transform: translateY(-1px);
  background: rgb(0 0 0 / 0.06);
}

.button:active {
  transform: translateY(0) scale(0.985);
}

.button:focus-visible {
  outline: 2px solid #000;
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  .item,
  .itemHidden,
  .canvas,
  .canvasHidden,
  .button {
    transition: none;
  }
}
```
