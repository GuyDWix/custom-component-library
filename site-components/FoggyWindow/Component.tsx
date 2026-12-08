import { useCallback, useEffect, useRef, useState } from 'react';
import type { FocusEvent as ReactFocusEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export type WindowBackground = 'none' | 'image' | 'video';

export interface SteamyRainWindowProps {
  /** Background behind the glass: none (see-through, steams up your page), an image, or a video */
  background?: WindowBackground;
  /** Background image (used when the background is an image) */
  image?: string;
  /** Background video (used when the background is a video) */
  video?: string;
  /** Finger size: how wide a wipe is, 0 to 100 */
  wipeSize?: number;
  /** How foggy the glass is, 0 (clear) to 100 */
  fogDensity?: number;
  /** How fast the fog comes back over wiped glass, 0 (wipes stay) to 100 */
  refogSpeed?: number;
  /** How rainy it is, 0 to 100 */
  rainIntensity?: number;
  /** Corner radius of the window, in pixels */
  cornerRadius?: number;
  className?: string;
}

const DEFAULT_IMAGE = 'https://images.unsplash.com/photo-1470058869958-2a77ade41c02?auto=format&fit=crop&w=1600&q=80';
const VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const SCENE_LABEL = 'A view through a steamed-up, rainy window';
const CAMERA_ON_LABEL = 'Use the camera: wipe with your index finger, or blow to steam up the glass';
const CAMERA_OFF_LABEL = 'Stop the camera';
const CAMERA_ERROR = 'The camera is not available';
const PAUSE_LABEL = 'Pause the rain';
const PLAY_LABEL = 'Play the rain';
const DROP_SPEED = 0.5;
const MOUTH_SENSITIVITY = 0.55;
const PANE_HELP = 'Drag across the glass to wipe the steam away. With the keyboard, use the arrow keys to wipe, and Shift for bigger moves.';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const pct = (v: number | undefined, d: number) => clamp(Number.isFinite(v as number) ? (v as number) : d, 0, 100) / 100;

/* ---------- shaders ---------- */

const VERT = `#version 300 es
in vec2 p;
out vec2 v_uv;
void main(){ v_uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_bg;
uniform sampler2D u_clear;
uniform sampler2D u_drops;
uniform sampler2D u_wet;
uniform vec2 u_res;
uniform vec4 u_cover;
uniform float u_time;
uniform float u_fog;
uniform float u_lod;
uniform float u_blur;
uniform vec3 u_fogColor;
uniform vec4 u_breath;
uniform float u_see;

vec2 cv(vec2 uv){ return clamp(uv, 0.001, 0.999) * u_cover.xy + u_cover.zw; }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }

vec3 blurred(vec2 uv, float aspect){
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 18; i++) {
    float fi = float(i);
    float a = fi * 2.39996;
    float d = sqrt((fi + 0.5) / 18.0);
    vec2 off = vec2(cos(a) / aspect, sin(a)) * d * u_blur;
    acc += textureLod(u_bg, cv(uv + off), u_lod).rgb;
  }
  return acc / 18.0;
}

void main(){
  vec2 uv = v_uv;
  float aspect = u_res.x / u_res.y;
  vec2 px = 1.0 / u_res;
  vec2 q = uv * vec2(aspect, 1.0);

  float n = fbm(q * 3.2 + vec2(u_time * 0.015, -u_time * 0.01));
  float grain = vn(q * 260.0);
  float c = max(texture(u_clear, uv).a, texture(u_wet, uv).a);
  float clearAmt = smoothstep(0.32, 0.62, c + (n - 0.5) * 0.28);

  float fog = u_fog * (0.82 + 0.32 * n) * (1.0 - clearAmt);
  fog += u_fog * 0.14 * smoothstep(0.55, 1.05, uv.y) * (1.0 - clearAmt);

  float bd = length((uv - u_breath.xy) * vec2(aspect, 1.0));
  float bf = u_breath.w * (1.0 - smoothstep(u_breath.z * 0.55, u_breath.z, bd + (n - 0.5) * 0.12));
  fog = max(fog, bf * 0.95);
  fog = clamp(fog, 0.0, 1.0);

  vec4 d = texture(u_drops, uv);
  float sh = texture(u_drops, uv - vec2(-0.6, 2.2) * px).a;
  float a = smoothstep(0.38, 0.55, d.a);

  /* see-through glass: the page behind is blurred by the browser; here only light, grain and drops */
  if (u_see > 0.5) {
    float veil = fog * (0.05 + 0.06 * n) + fog * 0.03 * (grain - 0.5);
    vec4 outc = vec4(u_fogColor * veil, veil);
    float rimW = clearAmt * (1.0 - clearAmt) * 4.0 * u_fog * 0.025;
    outc = vec4(vec3(rimW), rimW) + outc * (1.0 - rimW);
    float shA = 0.16 * smoothstep(0.3, 0.6, sh) * (1.0 - smoothstep(0.3, 0.55, d.a));
    outc = vec4(0.0, 0.0, 0.0, shA) + outc * (1.0 - shA);
    if (a > 0.001) {
      vec2 nr = (d.rg - 0.5) * 2.0;
      float th = d.b;
      vec3 N = normalize(vec3(nr * 1.3, th + 0.15));
      float spec = pow(max(dot(N, normalize(vec3(-0.35, -0.65, 0.68))), 0.0), 38.0);
      float glow = smoothstep(0.1, 0.9, nr.y) * th * 0.5;
      float rimA = (1.0 - smoothstep(0.0, 0.45, th)) * 0.42;
      float L = min(1.0, spec * 1.1 + glow + 0.07 * th);
      vec4 dc = vec4(vec3(L), min(1.0, rimA + L)) * a;
      outc = dc + outc * (1.0 - dc.a);
    }
    o = outc;
    return;
  }

  vec3 sharpC = texture(u_bg, cv(uv)).rgb;
  vec3 blurC = blurred(uv, aspect);
  vec3 col = mix(sharpC, blurC, smoothstep(0.0, 0.3, fog + bf * 0.3));
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, 1.0 + 0.18 * fog);
  col = mix(col, u_fogColor, fog * 0.2);
  col += fog * (0.012 + 0.025 * (grain - 0.5));

  /* wet edge of a wipe: a faint bright rim where steam meets clear glass */
  float rim = clearAmt * (1.0 - clearAmt) * 4.0;
  col += rim * 0.05 * u_fog;

  /* drops: soft blobs merged with a threshold, each a tiny upside-down lens */
  col *= 1.0 - 0.22 * smoothstep(0.3, 0.6, sh) * (1.0 - smoothstep(0.3, 0.55, d.a));
  if (a > 0.001) {
    vec2 nr = (d.rg - 0.5) * 2.0;
    float th = d.b;
    vec2 ruv = uv - nr * vec2(1.0 / aspect, 1.0) * (0.05 + 0.03 * th);
    vec3 dc = texture(u_bg, cv(ruv)).rgb;
    dc = mix(dc, dc * dc * 1.4, 0.25) * (1.02 + 0.12 * th);
    dc *= mix(0.42, 1.0, smoothstep(0.0, 0.55, th));
    vec3 N = normalize(vec3(nr * 1.3, th + 0.15));
    float spec = pow(max(dot(N, normalize(vec3(-0.35, -0.65, 0.68))), 0.0), 38.0);
    float glint = pow(max(dot(N, normalize(vec3(0.3, 0.6, 0.75))), 0.0), 12.0);
    dc += spec * 0.85 + glint * 0.08;
    col = mix(col, dc, a);
  }
  o = vec4(col, 1.0);
}`;

/* ---------- drop simulation types ---------- */

interface Drop {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  thr: number;
  moving: boolean;
  bead: number;
  stick: number;
  seed: number;
  dead: boolean;
}

interface Sim {
  w: number;
  h: number;
  k: number;
  drops: Drop[];
  spawnAcc: number;
  mistAcc: number;
  fadeAcc: number;
  wetAcc: number;
  dryAcc: number;
}

/** Normal-map sprite: red/green = slope, blue = thickness, alpha = soft body for merging */
function makeDropSprite(): HTMLCanvasElement {
  const s = 64;
  const cnv = document.createElement('canvas');
  cnv.width = s;
  cnv.height = s;
  const ctx = cnv.getContext('2d');
  if (!ctx) return cnv;
  const img = ctx.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (x + 0.5) / s * 2 - 1;
      const dy = (y + 0.5) / s * 2 - 1;
      const d = Math.hypot(dx, dy);
      const i = (y * s + x) * 4;
      const a = clamp((1 - d) * 2.3, 0, 1);
      const e = Math.min(1, d / 0.78);
      const nx = d > 0 ? (dx / d) * e : 0;
      const ny = d > 0 ? (dy / d) * e : 0;
      const th = Math.sqrt(Math.max(0, 1 - e * e));
      img.data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round(th * 255);
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return cnv;
}

/** A painted stand-in scene for when no photo is set or it fails to load */
function makeFallbackScene(): HTMLCanvasElement {
  const cnv = document.createElement('canvas');
  cnv.width = 960;
  cnv.height = 600;
  const ctx = cnv.getContext('2d');
  if (!ctx) return cnv;
  const g = ctx.createLinearGradient(0, 0, 0, 600);
  g.addColorStop(0, '#5b7a52');
  g.addColorStop(0.55, '#3d5a33');
  g.addColorStop(1, '#2a3a26');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 960, 600);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tones = ['#9cbf5a', '#6f9a3e', '#c7d77a', '#2f4a2a', '#4f8f3f', '#86a85a'];
  for (let i = 0; i < 140; i++) {
    const x = rnd() * 960;
    const y = rnd() * 600;
    const r = 20 + rnd() * 90;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, tones[i % tones.length]);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.35 + rnd() * 0.4;
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;
  const sun = ctx.createRadialGradient(300, 110, 0, 300, 110, 220);
  sun.addColorStop(0, 'rgba(255,255,250,1)');
  sun.addColorStop(0.35, 'rgba(240,250,230,0.7)');
  sun.addColorStop(1, 'rgba(240,250,230,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 960, 600);
  return cnv;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn(gl.getShaderInfoLog(sh));
    return null;
  }
  return sh;
}

function parseRgb(s: string): [number, number, number] {
  const m = s.match(/[\d.]+/g);
  if (!m || m.length < 3) return [0.88, 0.91, 0.92];
  return [Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255];
}

type CamState = 'off' | 'loading' | 'on' | 'error';

export default function SteamyRainWindow({
  image = DEFAULT_IMAGE,
  video = '',
  wipeSize = 45,
  fogDensity = 75,
  refogSpeed = 60,
  rainIntensity = 55,
  cornerRadius = 4,
  background = 'image',
  className,
}: SteamyRainWindowProps) {
  const seeThrough = background === 'none';
  /* a video background with no video set falls back to the image */
  const bgVideo = background === 'video' ? video : '';
  const paneRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const fingerRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const frostRef = useRef<HTMLDivElement>(null);
  const camVideoRef = useRef<HTMLVideoElement>(null);

  const [glOk, setGlOk] = useState(true);
  const [paused, setPaused] = useState(false);
  const [cam, setCam] = useState<CamState>('off');

  /* live settings read by the loop without restarting it */
  const cfg = useRef({ rain: 0.55, speed: 0.5, fog: 0.75, refog: 0.6, wipe: 0.45, sens: 0.55, paused: false });
  cfg.current = {
    rain: pct(rainIntensity, 55),
    speed: DROP_SPEED,
    fog: pct(fogDensity, 75),
    refog: pct(refogSpeed, 60),
    wipe: pct(wipeSize, 45),
    sens: MOUTH_SENSITIVITY,
    paused,
  };

  /* shared drawing surfaces created in the effect */
  const surf = useRef<{
    clear: HTMLCanvasElement;
    mist: HTMLCanvasElement;
    sim: Sim;
    dirty: boolean;
    breath: { x: number; y: number; r: number; s: number; blowing: boolean };
  } | null>(null);
  const lastWipe = useRef<{ x: number; y: number } | null>(null);
  const kbPos = useRef({ x: 0.5, y: 0.5 });
  const fingerLast = useRef<{ x: number; y: number } | null>(null);

  /** Wipe a stroke in pane-relative 0..1 coordinates */
  const wipe = useCallback((x0: number, y0: number, x1: number, y1: number) => {
    const s = surf.current;
    if (!s) return;
    const { w, h, k } = s.sim;
    const bw = (16 + cfg.current.wipe * 52) * k;
    const ax = x0 * w, ay = y0 * h, bx = x1 * w, by = y1 * h;
    const cc = s.clear.getContext('2d');
    if (cc) {
      cc.globalCompositeOperation = 'source-over';
      cc.strokeStyle = '#fff';
      cc.lineCap = 'round';
      cc.lineJoin = 'round';
      cc.lineWidth = bw;
      cc.beginPath();
      cc.moveTo(ax, ay);
      cc.lineTo(bx + 0.01, by);
      cc.stroke();
    }
    const mc = s.mist.getContext('2d');
    if (mc) {
      mc.globalCompositeOperation = 'destination-out';
      mc.strokeStyle = '#000';
      mc.lineCap = 'round';
      mc.lineWidth = bw * 0.95;
      mc.beginPath();
      mc.moveTo(ax, ay);
      mc.lineTo(bx + 0.01, by);
      mc.stroke();
      mc.globalCompositeOperation = 'source-over';
    }
    /* a finger smears away the drops it passes over */
    const len = Math.hypot(bx - ax, by - ay) || 1;
    for (const d of s.sim.drops) {
      const t = clamp(((d.x - ax) * (bx - ax) + (d.y - ay) * (by - ay)) / (len * len), 0, 1);
      const px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
      if (Math.hypot(d.x - px, d.y - py) < bw * 0.5) d.dead = true;
    }
    s.dirty = true;
  }, []);

  /* ---------- main renderer ---------- */
  useEffect(() => {
    const pane = paneRef.current;
    const canvas = canvasRef.current;
    if (!pane || !canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true, alpha: true });
    if (!gl) {
      setGlOk(false);
      return;
    }
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) {
      setGlOk(false);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setGlOk(false);
      return;
    }
    setGlOk(true);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    const u = {
      res: U('u_res'), cover: U('u_cover'), time: U('u_time'), fog: U('u_fog'), lod: U('u_lod'),
      blur: U('u_blur'), fogColor: U('u_fogColor'), breath: U('u_breath'), see: U('u_see'),
    };
    gl.uniform1i(U('u_bg'), 0);
    gl.uniform1i(U('u_clear'), 1);
    gl.uniform1i(U('u_drops'), 2);
    gl.uniform1i(U('u_wet'), 3);

    const mkTex = (unit: number, mip: boolean) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const bgTex = mkTex(0, true);
    const clearTex = mkTex(1, false);
    const dropTex = mkTex(2, false);
    const wetTex = mkTex(3, false);

    /* background source: video, photo, or the painted stand-in */
    let bgW = 960, bgH = 600;
    let bgReady = false;
    let videoEl: HTMLVideoElement | null = null;
    const uploadBg = (src: TexImageSource, w: number, h: number) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, bgTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.generateMipmap(gl.TEXTURE_2D);
      bgW = w;
      bgH = h;
      bgReady = true;
      if (surf.current) surf.current.dirty = true;
    };
    const useFallback = () => {
      const f = makeFallbackScene();
      uploadBg(f, f.width, f.height);
    };
    useFallback();
    bgReady = false;
    let imgEl: HTMLImageElement | null = null;
    if (seeThrough) {
      bgReady = true;
    } else if (bgVideo) {
      videoEl = document.createElement('video');
      videoEl.crossOrigin = 'anonymous';
      videoEl.muted = true;
      videoEl.loop = true;
      videoEl.playsInline = true;
      videoEl.autoplay = true;
      videoEl.src = bgVideo;
      videoEl.onerror = () => { videoEl = null; useFallback(); };
      videoEl.play().catch(() => undefined);
    } else if (image) {
      imgEl = new Image();
      imgEl.crossOrigin = 'anonymous';
      imgEl.decoding = 'async';
      imgEl.onload = () => { if (imgEl) uploadBg(imgEl, imgEl.naturalWidth, imgEl.naturalHeight); };
      imgEl.onerror = () => useFallback();
      imgEl.src = image;
    } else {
      bgReady = true;
    }

    const sprite = makeDropSprite();
    const clear = document.createElement('canvas');
    const mist = document.createElement('canvas');
    const wet = document.createElement('canvas');
    const dropMap = document.createElement('canvas');
    const sim: Sim = { w: 1, h: 1, k: 1, drops: [], spawnAcc: 0, mistAcc: 0, fadeAcc: 0, wetAcc: 0, dryAcc: 0 };
    const prevBreath = surf.current?.breath;
    surf.current = { clear, mist, sim, dirty: true, breath: prevBreath ?? { x: 0.5, y: 0.5, r: 0, s: 0, blowing: false } };

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fogProbe = probeRef.current;
    let fogColor: [number, number, number] = fogProbe ? parseRgb(getComputedStyle(fogProbe).color) : [0.88, 0.91, 0.92];

    const rand = Math.random;
    const newDrop = (x: number, y: number, r: number): Drop => ({
      x, y, r, vy: 0, vx: 0, thr: (6 + rand() * 3) * sim.k, moving: false, bead: 0, stick: 0, seed: rand() * 100, dead: false,
    });

    const stampMist = (n: number) => {
      const mc = mist.getContext('2d');
      if (!mc) return;
      for (let i = 0; i < n; i++) {
        const r = (0.7 + Math.pow(rand(), 2.2) * 2.2) * sim.k;
        const x = rand() * sim.w, y = rand() * sim.h;
        mc.drawImage(sprite, x - r * 1.3, y - r * 1.3, r * 2.6, r * 2.6);
      }
    };
    const seedStatic = () => {
      sim.drops = [];
      const area = (sim.w * sim.h) / (1100 * 690);
      const n = Math.round((40 + cfg.current.rain * 160) * area);
      for (let i = 0; i < n; i++) {
        const d = newDrop(rand() * sim.w, rand() * sim.h, (1.6 + Math.pow(rand(), 2.6) * 5.5) * sim.k);
        sim.drops.push(d);
      }
      stampMist(Math.round((300 + cfg.current.rain * 1400) * area));
    };

    const resize = () => {
      const rect = pane.getBoundingClientRect();
      const cw = Math.max(1, rect.width), ch = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      const ms = Math.min(1, 1500 / cw);
      const mw = Math.max(1, Math.round(cw * ms)), mh = Math.max(1, Math.round(ch * ms));
      const first = sim.w <= 1;
      for (const c of [clear, mist, wet]) {
        const old = document.createElement('canvas');
        old.width = c.width;
        old.height = c.height;
        old.getContext('2d')?.drawImage(c, 0, 0);
        c.width = mw;
        c.height = mh;
        if (!first) c.getContext('2d')?.drawImage(old, 0, 0, mw, mh);
      }
      dropMap.width = mw;
      dropMap.height = mh;
      const sx = mw / sim.w, sy = mh / sim.h;
      if (!first) for (const d of sim.drops) { d.x *= sx; d.y *= sy; }
      sim.w = mw;
      sim.h = mh;
      sim.k = clamp(mw / 1100, 0.45, 1.5);
      if (first) seedStatic();
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (surf.current) surf.current.dirty = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(pane);

    let visible = true;
    const io = new IntersectionObserver((es) => { visible = es[0]?.isIntersecting ?? true; }, { threshold: 0 });
    io.observe(pane);

    /* ---------- one simulation step ---------- */
    const step = (dt: number) => {
      const c = cfg.current;
      const { k } = sim;
      const area = (sim.w * sim.h) / (1100 * 690);
      const cc = clear.getContext('2d');
      const mc = mist.getContext('2d');
      const wc = wet.getContext('2d');

      /* new drops land */
      sim.spawnAcc += dt * (2 + c.rain * 30) * area * (c.rain > 0 ? 1 : 0);
      while (sim.spawnAcc >= 1) {
        sim.spawnAcc -= 1;
        if (sim.drops.length < 520) {
          sim.drops.push(newDrop(rand() * sim.w, rand() * sim.h * 0.95, (1.4 + Math.pow(rand(), 3.2) * 8) * k));
        }
      }
      sim.mistAcc += dt * c.rain * 260 * area;
      const nm = Math.floor(sim.mistAcc);
      if (nm > 0) { sim.mistAcc -= nm; stampMist(nm); }

      /* tiny droplets slowly evaporate so the glass never saturates */
      sim.dryAcc += dt;
      if (sim.dryAcc > 0.25 && mc) {
        mc.globalCompositeOperation = 'destination-out';
        mc.fillStyle = `rgba(0,0,0,${0.012 + 0.02 * (1 - c.rain)})`;
        mc.fillRect(0, 0, sim.w, sim.h);
        mc.globalCompositeOperation = 'source-over';
        sim.dryAcc = 0;
      }

      /* steam creeps back over wiped glass */
      if (c.refog > 0 && cc) {
        sim.fadeAcc += dt;
        const T = 60 * Math.pow(0.012, c.refog);
        const kr = 1.05 / T;
        const a = 1 - Math.exp(-kr * sim.fadeAcc);
        if (a > 0.025) {
          cc.globalCompositeOperation = 'destination-out';
          cc.fillStyle = `rgba(0,0,0,${a})`;
          cc.fillRect(0, 0, sim.w, sim.h);
          cc.globalCompositeOperation = 'source-over';
          sim.fadeAcc = 0;
        }
        /* rain streaks are a film of water: they stay clear about 3x longer */
        sim.wetAcc += dt;
        const aw = 1 - Math.exp(-(kr / 3) * sim.wetAcc);
        if (aw > 0.025 && wc) {
          wc.globalCompositeOperation = 'destination-out';
          wc.fillStyle = `rgba(0,0,0,${aw})`;
          wc.fillRect(0, 0, sim.w, sim.h);
          wc.globalCompositeOperation = 'source-over';
          sim.wetAcc = 0;
        }
      }

      /* breath steams the glass from the middle outward */
      const b = surf.current?.breath;
      if (b) {
        if (b.blowing) {
          b.s = Math.min(1, b.s + dt * 2.2);
          b.r = Math.min(1.1, b.r + dt * (0.32 + c.sens * 0.1));
        } else {
          b.s = Math.max(0, b.s - dt * 0.35);
          if (b.s === 0) b.r = Math.max(0, b.r - dt * 0.6);
        }
        if (b.s > 0.05 && b.blowing && cc) {
          const cx = b.x * sim.w, cy = b.y * sim.h, rr = b.r * sim.h * 0.95;
          const g = cc.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, rr));
          g.addColorStop(0, 'rgba(0,0,0,0.5)');
          g.addColorStop(0.7, 'rgba(0,0,0,0.25)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          cc.globalCompositeOperation = 'destination-out';
          cc.fillStyle = g;
          cc.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
          cc.globalCompositeOperation = 'source-over';
        }
      }

      /* drops grow, slide, merge and leave wet streaks */
      const g0 = (420 + 1500 * Math.pow(c.speed, 1.4)) * k;
      const moving: Drop[] = [];
      for (const d of sim.drops) {
        if (d.dead) continue;
        if (!d.moving) {
          d.r += dt * 0.05 * k * c.rain * (0.3 + rand());
          if (d.r >= d.thr && c.speed > 0) d.moving = true;
          continue;
        }
        moving.push(d);
        if (d.stick > 0) {
          d.stick -= dt;
          d.vy *= 0.7;
        } else if (rand() < dt * 0.9) {
          d.stick = 0.05 + rand() * 0.35;
        }
        const pull = g0 * Math.min(2.6, d.r / d.thr);
        d.vy += (pull - d.vy * 5) * dt;
        d.vx += (rand() - 0.5) * 14 * k * dt - d.vx * 5 * dt;
        const ox = d.x, oy = d.y;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        const moved = d.y - oy;
        if (moved > 0.01 && wc && mc) {
          wc.strokeStyle = '#fff';
          wc.lineCap = 'round';
          wc.lineWidth = d.r * 0.72;
          wc.beginPath();
          wc.moveTo(ox, oy - d.r * 0.4);
          wc.lineTo(d.x, d.y);
          wc.stroke();
          mc.globalCompositeOperation = 'destination-out';
          mc.lineWidth = d.r * 1.5;
          mc.lineCap = 'round';
          mc.beginPath();
          mc.moveTo(ox, oy);
          mc.lineTo(d.x, d.y);
          mc.stroke();
          mc.globalCompositeOperation = 'source-over';
          d.bead += moved;
          if (d.bead > d.r * (1.4 + rand() * 2.8)) {
            d.bead = 0;
            if (rand() < 0.5 && sim.drops.length < 560) {
              const br = d.r * (0.16 + rand() * 0.2);
              const nd = newDrop(d.x + (rand() - 0.5) * d.r * 0.5, d.y - d.r * (0.9 + rand()), br);
              nd.thr = 99;
              sim.drops.push(nd);
              d.r = Math.max(d.thr * 0.6, d.r * 0.985);
            }
          }
        }
        if (d.y - d.r * 2 > sim.h) d.dead = true;
      }
      /* moving drops swallow what they hit */
      for (const m of moving) {
        if (m.dead) continue;
        for (const o of sim.drops) {
          if (o === m || o.dead) continue;
          const dx = o.x - m.x, dy = o.y - m.y;
          const rr = (m.r + o.r) * 0.75;
          if (dx * dx + dy * dy < rr * rr) {
            const big = m.r >= o.r ? m : o;
            const small = big === m ? o : m;
            big.r = Math.min(16 * k, Math.sqrt(big.r * big.r + small.r * small.r * 0.6));
            big.moving = true;
            if (big.thr > 50) big.thr = big.r;
            small.dead = true;
            if (big === o) { o.vy = Math.max(o.vy, m.vy); }
          }
        }
      }
      sim.drops = sim.drops.filter((d) => !d.dead);
    };

    const drawDrops = () => {
      const dc = dropMap.getContext('2d');
      if (!dc) return;
      dc.clearRect(0, 0, sim.w, sim.h);
      dc.drawImage(mist, 0, 0);
      for (const d of sim.drops) {
        const stretch = d.moving ? 1 + Math.min(0.55, d.vy / (900 * sim.k)) : 1;
        const rw = d.r * (d.moving ? 0.92 : 1);
        const rh = d.r * stretch;
        dc.drawImage(sprite, d.x - rw * 1.3, d.y - rh * 1.3 - (stretch - 1) * d.r * 0.6, rw * 2.6, rh * 2.6);
        if (d.moving && stretch > 1.05) {
          const tr = d.r * 0.55;
          dc.drawImage(sprite, d.x - tr * 1.3, d.y - d.r * 1.25 - tr * 1.3, tr * 2.6, tr * 2.6);
        }
      }
    };

    const render = (t: number) => {
      if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        uploadBg(videoEl, videoEl.videoWidth, videoEl.videoHeight);
      }
      drawDrops();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, clearTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, clear);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, dropTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dropMap);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, wetTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wet);

      const cw = canvas.width, ch = canvas.height;
      const ca = cw / ch, ta = bgW / bgH;
      let sx = 1, sy = 1;
      if (ta > ca) sx = ca / ta;
      else sy = ta / ca;
      const blur = 0.05;
      const texPx = blur * bgH * sy;
      gl.uniform2f(u.res, cw, ch);
      gl.uniform4f(u.cover, sx, sy, (1 - sx) / 2, (1 - sy) / 2);
      gl.uniform1f(u.time, reduced ? 0 : t / 1000);
      gl.uniform1f(u.fog, cfg.current.fog);
      gl.uniform1f(u.blur, blur);
      gl.uniform1f(u.lod, Math.max(0, Math.log2(Math.max(1, texPx / 2.4))));
      gl.uniform3f(u.fogColor, fogColor[0], fogColor[1], fogColor[2]);
      const b = surf.current?.breath ?? { x: 0.5, y: 0.5, r: 0, s: 0 };
      gl.uniform4f(u.breath, b.x, b.y, b.r, b.s);
      gl.uniform1f(u.see, seeThrough ? 1 : 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    if (reduced) {
      /* still glass: a settled field of drops with a few streaks already run */
      for (let i = 0; i < 160; i++) step(1 / 30);
      for (const d of sim.drops) d.moving = false;
    }

    /* see-through: a steam mask for the browser blur, cut by wipes, streaks and drops */
    const frost = frostRef.current;
    const mask = document.createElement('canvas');
    let maskAt = 0;
    const updateFrost = () => {
      if (!frost) return;
      const w = Math.max(1, Math.round(sim.w / 2)), h = Math.max(1, Math.round(sim.h / 2));
      if (mask.width !== w || mask.height !== h) { mask.width = w; mask.height = h; }
      const m = mask.getContext('2d');
      if (!m) return;
      m.globalCompositeOperation = 'source-over';
      m.fillStyle = '#fff';
      m.fillRect(0, 0, w, h);
      m.globalCompositeOperation = 'destination-out';
      /* stacked passes sharpen the edge so a wipe stays crisp until it steams over */
      for (let i = 0; i < 3; i++) {
        m.drawImage(clear, 0, 0, w, h);
        m.drawImage(wet, 0, 0, w, h);
      }
      m.globalAlpha = 1;
      m.drawImage(dropMap, 0, 0, w, h);
      m.drawImage(dropMap, 0, 0, w, h);
      m.globalAlpha = 1;
      const b = surf.current?.breath;
      if (b && b.s > 0.02) {
        m.globalCompositeOperation = 'source-over';
        const cx = b.x * w, cy = b.y * h, rr = Math.max(1, b.r * h);
        const g = m.createRadialGradient(cx, cy, 0, cx, cy, rr);
        g.addColorStop(0, `rgba(255,255,255,${b.s})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        m.fillStyle = g;
        m.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
      }
      const url = `url(${mask.toDataURL('image/png')})`;
      frost.style.maskImage = url;
      frost.style.webkitMaskImage = url;
      frost.style.opacity = String(Math.min(1, cfg.current.fog * 1.15 + (b ? b.s * 0.6 : 0)));
    };

    let raf = 0;
    let last = performance.now();
    let colorCheck = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible) return;
      colorCheck += dt;
      if (colorCheck > 1 && fogProbe) { colorCheck = 0; fogColor = parseRgb(getComputedStyle(fogProbe).color); }
      const s = surf.current;
      const running = !cfg.current.paused && !reduced;
      if (running) step(dt);
      else if (s && cfg.current.refog > 0 && !reduced) {
        /* paused: rain stops but steam still settles back */
        step(0);
      }
      if (running || videoEl || (s && s.dirty) || (s && s.breath.s > 0) || !bgReady || cfg.current.refog > 0) {
        render(now);
        if (s) s.dirty = false;
        if (seeThrough && now - maskAt > 40) { maskAt = now; updateFrost(); }
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      if (imgEl) { imgEl.onload = null; imgEl.onerror = null; }
      if (videoEl) { videoEl.pause(); videoEl.removeAttribute('src'); videoEl.load(); }
      gl.deleteTexture(bgTex);
      gl.deleteTexture(clearTex);
      gl.deleteTexture(dropTex);
      gl.deleteTexture(wetTex);
      gl.deleteProgram(prog);
      gl.deleteBuffer(buf);
    };
  }, [image, bgVideo, seeThrough]);

  /* ---------- pointer wiping ---------- */
  const rel = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, w: r.width, h: r.height };
  };
  const moveCursor = (x: number, y: number, w: number, h: number, show: boolean) => {
    const el = cursorRef.current;
    if (!el) return;
    const ms = Math.min(1, 1500 / w);
    const size = ((16 + cfg.current.wipe * 52) * clamp((w * ms) / 1100, 0.45, 1.5)) / ms;
    el.style.inlineSize = `${size}px`;
    el.style.blockSize = `${size}px`;
    el.style.transform = `translate(${x * w - size / 2}px, ${y * h - size / 2}px)`;
    el.style.opacity = show ? '1' : '0';
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = rel(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    lastWipe.current = { x: p.x, y: p.y };
    wipe(p.x, p.y, p.x, p.y);
    moveCursor(p.x, p.y, p.w, p.h, true);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = rel(e);
    moveCursor(p.x, p.y, p.w, p.h, e.pointerType === 'mouse' || !!lastWipe.current);
    const l = lastWipe.current;
    if (!l) return;
    wipe(l.x, l.y, p.x, p.y);
    lastWipe.current = { x: p.x, y: p.y };
  };
  const endWipe = () => { lastWipe.current = null; };
  const onPointerLeave = () => {
    if (cursorRef.current) cursorRef.current.style.opacity = '0';
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const stepSize = e.shiftKey ? 0.08 : 0.025;
    const k = kbPos.current;
    let { x, y } = k;
    if (e.key === 'ArrowLeft') x -= stepSize;
    else if (e.key === 'ArrowRight') x += stepSize;
    else if (e.key === 'ArrowUp') y -= stepSize;
    else if (e.key === 'ArrowDown') y += stepSize;
    else return;
    e.preventDefault();
    x = clamp(x, 0, 1);
    y = clamp(y, 0, 1);
    wipe(k.x, k.y, x, y);
    kbPos.current = { x, y };
    const r = e.currentTarget.getBoundingClientRect();
    moveCursor(x, y, r.width, r.height, true);
  };
  const onFocus = (e: ReactFocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.matches(':focus-visible')) return;
    const r = e.currentTarget.getBoundingClientRect();
    moveCursor(kbPos.current.x, kbPos.current.y, r.width, r.height, true);
  };

  /* ---------- camera: blowing and finger wiping ---------- */
  const camOn = cam === 'on' || cam === 'loading';
  useEffect(() => {
    if (!camOn) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let face: { detectForVideo: (v: HTMLVideoElement, t: number) => any; close: () => void } | null = null;
    let hand: { detectForVideo: (v: HTMLVideoElement, t: number) => any; close: () => void } | null = null;
    let raf = 0;
    const vid = camVideoRef.current;
    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 }, audio: false });
        if (stopped || !vid) return;
        vid.srcObject = stream;
        await vid.play();
        const url = VISION_URL;
        const vision: any = await import(/* @vite-ignore */ url);
        const files = await vision.FilesetResolver.forVisionTasks(WASM_URL);
        {
          face = await vision.FaceLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: FACE_MODEL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
          });
        }
        {
          hand = await vision.HandLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numHands: 1,
          });
        }
        if (stopped) return;
        setCam('on');
        let lastT = -1;
        const tick = () => {
          raf = requestAnimationFrame(tick);
          if (!vid || vid.readyState < 2 || vid.currentTime === lastT) return;
          lastT = vid.currentTime;
          const now = performance.now();
          if (face) {
            const res = face.detectForVideo(vid, now);
            const lm = res?.faceLandmarks?.[0];
            const s = surf.current;
            if (lm && s) {
              const dist = (a: number, b: number) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);
              const open = dist(13, 14);
              const width = dist(78, 308) || 1;
              const faceW = dist(234, 454) || 1;
              const ratio = open / width;
              const narrow = width / faceW;
              const bs = res.faceBlendshapes?.[0]?.categories ?? [];
              const funnel = bs.find((c: { categoryName: string }) => c.categoryName === 'mouthFunnel')?.score ?? 0;
              const pucker = bs.find((c: { categoryName: string }) => c.categoryName === 'mouthPucker')?.score ?? 0;
              const sens = cfg.current.sens;
              const ratioNeed = 0.95 - sens * 0.6;
              const shapeNeed = 0.62 - sens * 0.42;
              const oShape = ratio > ratioNeed && narrow < 0.34 + sens * 0.08 && open / faceW > 0.02;
              s.breath.blowing = oShape || (Math.max(funnel, pucker * 0.85) > shapeNeed && open / faceW > 0.012);
              s.breath.x = 0.5;
              s.breath.y = 0.5;
            } else if (s) s.breath.blowing = false;
          }
          if (hand) {
            const res = hand.detectForVideo(vid, now);
            const tip = res?.landmarks?.[0]?.[8];
            const pane = paneRef.current;
            const ring = fingerRef.current;
            if (tip && pane) {
              const x = clamp(1 - tip.x, 0, 1), y = clamp(tip.y, 0, 1);
              const l = fingerLast.current;
              const sx = l ? l.x + (x - l.x) * 0.6 : x;
              const sy = l ? l.y + (y - l.y) * 0.6 : y;
              wipe(l ? l.x : sx, l ? l.y : sy, sx, sy);
              fingerLast.current = { x: sx, y: sy };
              const r = pane.getBoundingClientRect();
              if (ring) {
                ring.style.opacity = '1';
                ring.style.transform = `translate(${sx * r.width}px, ${sy * r.height}px)`;
              }
            } else {
              fingerLast.current = null;
              if (ring) ring.style.opacity = '0';
            }
          }
        };
        raf = requestAnimationFrame(tick);
      } catch (err) {
        console.warn(err);
        if (!stopped) setCam('error');
      }
    };
    start();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      if (vid) vid.srcObject = null;
      face?.close();
      hand?.close();
      fingerLast.current = null;
      if (surf.current) surf.current.breath.blowing = false;
      if (fingerRef.current) fingerRef.current.style.opacity = '0';
    };
  }, [camOn, wipe]);

  const camLabel = cam === 'off' || cam === 'error' ? CAMERA_ON_LABEL : CAMERA_OFF_LABEL;

  return (
    <div
      className={[styles.root, className].filter(Boolean).join(' ')}
      data-see={seeThrough ? 'true' : 'false'}
      style={{ borderRadius: `${Math.max(0, Number.isFinite(cornerRadius) ? cornerRadius : 0)}px` }}
    >
      <span ref={probeRef} className={styles.fogProbe} aria-hidden="true" />
      <div
        ref={paneRef}
        className={styles.pane}
        role="img"
        aria-label={SCENE_LABEL}
        aria-description={PANE_HELP}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endWipe}
        onPointerCancel={endWipe}
        onPointerLeave={onPointerLeave}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
      >
        {seeThrough ? (
          <div ref={frostRef} className={styles.frost} aria-hidden="true" />
        ) : (
        <div className={styles.scene} aria-hidden="true">
          {image && !bgVideo ? <img className={styles.sceneImage} src={image} alt="" /> : null}
          <div className={styles.sceneFog} />
        </div>
        )}
        <canvas ref={canvasRef} className={styles.glass} data-ready={glOk ? 'true' : 'false'} aria-hidden="true" />
        <div ref={cursorRef} className={styles.cursor} aria-hidden="true" />
        <div ref={fingerRef} className={styles.finger} aria-hidden="true" />
      </div>

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.pauseButton}
          aria-label={paused ? PLAY_LABEL : PAUSE_LABEL}
          aria-pressed={paused}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z" fill="currentColor" /></svg>
          ) : (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 2.5h2.6v11H4zM9.4 2.5H12v11H9.4z" fill="currentColor" /></svg>
          )}
        </button>
        <button
            type="button"
            className={styles.cameraButton}
            aria-pressed={camOn}
            aria-label={camLabel}
            data-state={cam}
            onClick={() => setCam((c) => (c === 'off' || c === 'error' ? 'loading' : 'off'))}
          >
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
              <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h7A1.5 1.5 0 0 1 13 6.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13.5zM13 8.6l4-2.3v7.4l-4-2.3z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            {cam === 'error' ? <path d="M3 3l14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /> : null}
            </svg>
          </button>
      </div>
      <p className={styles.status} role="status" aria-live="polite">
        {cam === 'error' ? CAMERA_ERROR : ''}
      </p>
      <video ref={camVideoRef} className={styles.camVideo} muted playsInline aria-hidden="true" />
    </div>
  );
}
