import { useEffect, useRef, useState } from 'react';
import styles from './Component.module.css';

export interface StardustTrailAreaProps {
  /** How big each speck of stardust is, 1 (fine dust) to 100 (big stars) */
  stardustSize?: number;
  /** How much stardust the trail leaves, 1 (a few specks) to 100 (a thick trail) */
  amount?: number;
  /** How bright and strong the stardust looks, 1 (soft and faint) to 100 (bright) */
  intensity?: number;
  /** How the stardust reacts to what is behind it: adapt (bright on dark backgrounds, deep and rich on light ones), light-up (it adds light to the background, like a glow passing over it), blend (it takes its colour from the background) */
  backgroundReaction?: 'adapt' | 'light-up' | 'blend';
  /** Show the normal mouse pointer over the area (turn off to let the stardust be the pointer) */
  showCursor?: boolean;
  /** Size of the soft glow around the pointer, 0 (no glow) to 100 (a wide glow) */
  glowSize?: number;
  className?: string;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const num = (v: number | undefined, d: number) => (Number.isFinite(v as number) ? (v as number) : d);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

/* colour helpers: rgb 0-255 <-> hue 0-1, saturation 0-1, lightness 0-1 */
const toHsl = (r: number, g: number, b: number) => {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
};
const fromHsl = (h: number, s: number, l: number) => {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
};

const MAX = 1800;

/* a tiny seeded random so every run feels alike without Math.random in render */
const makeRandom = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export default function StardustTrailArea({
  stardustSize = 40,
  amount = 55,
  intensity = 55,
  backgroundReaction = 'adapt',
  showCursor = true,
  glowSize = 35,
  className,
}: StardustTrailAreaProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [reduced, setReduced] = useState(false);

  /* the live settings, read every frame so changing one never clears the dust */
  const settings = useRef({ rate: 0, fizz: 0, size: 0, bright: 1, glow: 0, reaction: 'adapt' as 'adapt' | 'light-up' | 'blend', life: 0, throwSpeed: 0, gravity: 0, swirl: 0, idleDrift: false });
  const a = clamp(num(amount, 55), 1, 100) / 100;
  const it = clamp(num(intensity, 55), 1, 100) / 100;
  const z = clamp(num(stardustSize, 40), 1, 100) / 100;
  const gl = clamp(num(glowSize, 35), 0, 100) / 100;
  settings.current = {
    rate: lerp(0.12, 1.4, a * a), // specks per pixel the tip travels
    fizz: lerp(3, 45, a), // specks per second shed while the tip rests
    size: lerp(0.6, 2.8, z),
    bright: lerp(0.4, 1.1, it),
    glow: lerp(0, 110, gl), // glow radius in px around the pointer
    reaction: backgroundReaction === 'light-up' || backgroundReaction === 'blend' ? backgroundReaction : 'adapt',
    /* the motion itself is fixed, tuned to feel like drifting stardust */
    life: 2.1, // seconds
    throwSpeed: 92,
    gravity: 9, // px / s²
    swirl: 85, // air speed, px / s
    idleDrift: false,
  };

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rand = makeRandom(20261129);

    /* ---------- particle pool (flat arrays: cheap at 60fps) ---------- */
    const px = new Float32Array(MAX);
    const py = new Float32Array(MAX);
    const vx = new Float32Array(MAX);
    const vy = new Float32Array(MAX);
    const age = new Float32Array(MAX);
    const life = new Float32Array(MAX);
    const size = new Float32Array(MAX);
    const drag = new Float32Array(MAX); // light sparks lose speed faster
    const seed = new Float32Array(MAX);
    let count = 0;

    /* ---------- size and colour ---------- */
    let W = 1;
    let H = 1;
    let dpr = 1;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.round(r.width * dpr));
      const ch = Math.max(1, Math.round(r.height * dpr));
      W = r.width;
      H = r.height;
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
    };
    resize();

    /* the colour behind the area: the first solid background up the page (white when none is set) */
    const bg = { r: 255, g: 255, b: 255 };
    const readBackground = () => {
      let el: Element | null = root;
      while (el) {
        const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
        if (m && m.length >= 3 && (m.length < 4 || +m[3] > 0.5)) {
          bg.r = +m[0];
          bg.g = +m[1];
          bg.b = +m[2];
          return;
        }
        el = el.parentElement;
      }
      bg.r = bg.g = bg.b = 255;
    };

    /* the dust colour is the canvas text colour; how it is used depends on the background reaction */
    const col = { r: 228, g: 243, b: 255 };
    let key = '';
    let additive = true; // light adds up (on dark backgrounds) or ink builds up (on light ones)
    let glow: HTMLCanvasElement | null = null;
    const ramp: string[] = [];
    const rgb = (c: number[]) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
    const readColor = () => {
      const c = getComputedStyle(canvas).color;
      const m = c.match(/[\d.]+/g);
      if (!m || m.length < 3) return;
      readBackground();
      const mode = settings.current.reaction;
      const k2 = `${c}|${bg.r},${bg.g},${bg.b}|${mode}`;
      if (k2 === key) return;
      key = k2;
      col.r = +m[0];
      col.g = +m[1];
      col.b = +m[2];
      const lightBg = (0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b) / 255 > 0.55;
      const dust = toHsl(col.r, col.g, col.b);
      const back = toHsl(bg.r, bg.g, bg.b);
      /* blend takes the hue of the background (or keeps the dust's own hue on a grey one) */
      const hue = mode === 'blend' && back[1] > 0.08 ? back[0] : dust[0];
      const sat = mode === 'blend' ? Math.max(back[1], 0.55) : Math.max(dust[1], 0.4);
      ramp.length = 0;
      let base: number[];
      if (lightBg && mode !== 'light-up') {
        /* on a light background: deep, rich dust that builds up like ink */
        additive = false;
        base = mode === 'blend' ? fromHsl(hue, Math.min(1, sat + 0.15), 0.34) : fromHsl(hue, Math.min(1, sat + 0.2), 0.3);
        const pale = fromHsl(hue, sat, 0.46);
        for (let i = 0; i < 32; i++) {
          const k = easeInOutSine(i / 31);
          ramp.push(rgb([lerp(pale[0], base[0], k), lerp(pale[1], base[1], k), lerp(pale[2], base[2], k)]));
        }
      } else {
        /* on a dark background (and always for light-up): each speck is born white and cools into the dust colour */
        additive = true;
        base = mode === 'blend' ? fromHsl(hue, sat, 0.78) : [col.r, col.g, col.b];
        for (let i = 0; i < 32; i++) {
          const h = i / 31;
          if (h < 0.4) {
            const k = h / 0.4; // a dim, deeper version of the dust colour, into the dust colour
            ramp.push(rgb([lerp(base[0] * 0.6, base[0], k), lerp(base[1] * 0.68, base[1], k), lerp(base[2] * 0.8, base[2], k)]));
          } else {
            const k = easeInOutSine((h - 0.4) / 0.6); // dust colour into white-hot
            ramp.push(rgb([lerp(base[0], 255, k), lerp(base[1], 252, k), lerp(base[2], 255, k)]));
          }
        }
      }
      glow = document.createElement('canvas');
      glow.width = glow.height = 64;
      const gc = glow.getContext('2d');
      if (gc) {
        const [r, g, b] = base.map(Math.round);
        const s0 = additive ? 0.6 : 0.3;
        const grd = gc.createRadialGradient(32, 32, 0, 32, 32, 32);
        grd.addColorStop(0, `rgba(${r},${g},${b},${s0})`);
        grd.addColorStop(0.28, `rgba(${r},${g},${b},${s0 / 3})`);
        grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
        gc.fillStyle = grd;
        gc.fillRect(0, 0, 64, 64);
      }
    };
    readColor();

    /* ---------- the air: a slowly turning, swirling current (curl of a smooth field) ---------- */
    let airT = 0;
    const air = { x: 0, y: 0 };
    const airAt = (x: number, y: number) => {
      const f = 900 / Math.max(300, W);
      const X = x * f;
      const Y = y * f;
      const t = airT;
      const a1 = X * 0.011 + t * 0.4;
      const b1 = Y * 0.013 - t * 0.3;
      const a2 = (X + Y) * 0.007 + t * 0.55;
      const a3 = X * 0.023 - Y * 0.019 - t * 0.8;
      const dX = 0.011 * Math.cos(a1) * Math.cos(b1) + 0.0042 * Math.cos(a2) - 0.00805 * Math.sin(a3);
      const dY = -0.013 * Math.sin(a1) * Math.sin(b1) + 0.0042 * Math.cos(a2) + 0.00665 * Math.sin(a3);
      air.x = dY * 55;
      air.y = -dX * 55;
    };

    /* ---------- the sparkler tip: a spring that follows the pointer with ease and a little overshoot ---------- */
    const tip = { x: W * 0.14, y: H * 0.6, vx: 0, vy: 0, tx: W * 0.14, ty: H * 0.6, heat: 0, lit: false, speed: 0 };
    const STIFF = 170;
    const DAMP = 2 * Math.sqrt(STIFF) * 0.72; // slightly under-damped: it swings past and settles

    /* ---------- emitting ---------- */
    const spawn = (x: number, y: number, ivx: number, ivy: number) => {
      if (count >= MAX) return -1;
      const cfg = settings.current;
      const i = count++;
      px[i] = x;
      py[i] = y;
      vx[i] = ivx;
      vy[i] = ivy;
      age[i] = 0;
      const r = rand();
      life[i] = cfg.life * (0.45 + r * 0.9);
      size[i] = cfg.size * (0.4 + Math.pow(rand(), 3) * 1.4); // mostly fine dust, a few bright stars
      drag[i] = 1.4 + rand() * 2.2;
      seed[i] = rand() * 100;
      return i;
    };

    /* one spark thrown from the tip: random direction, a few fast and many slow, carrying some of the tip's swing */
    const throwSpark = (x: number, y: number, power = 1) => {
      const cfg = settings.current;
      const ang = rand() * Math.PI * 2;
      const r = rand();
      const sp = cfg.throwSpeed * (0.1 + r * r * 1.1) * power;
      spawn(x, y, Math.cos(ang) * sp + tip.vx * 0.12, Math.sin(ang) * sp + tip.vy * 0.12);
    };

    let carry = 0;
    let fizzCarry = 0;

    /* ---------- pointer: listens on the page so text or images on top never block it ---------- */
    let lastInput = -1e9;
    let script: { t: number; kind: 'intro' | 'idle' } | null = null;
    let introDone = false;
    let snap = true; // jump the tip to the first point instead of springing across the area

    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      return x < 0 || y < 0 || x > r.width || y > r.height ? null : { x, y };
    };
    const aim = (x: number, y: number) => {
      tip.tx = x;
      tip.ty = y;
      if (snap) {
        tip.x = x;
        tip.y = y;
        tip.vx = tip.vy = 0;
        snap = false;
      }
      tip.lit = true;
    };
    const onMove = (e: PointerEvent) => {
      const p = local(e);
      if (!p) {
        tip.lit = false;
        return;
      }
      if (script) script = null;
      if (!tip.lit && tip.heat < 0.05) snap = true;
      lastInput = performance.now();
      aim(p.x, p.y);
    };
    const onDown = (e: PointerEvent) => {
      const p = local(e);
      if (!p) return;
      if (script) script = null;
      lastInput = performance.now();
      if (tip.heat < 0.05) snap = true;
      aim(p.x, p.y);
    };
    const onLeave = () => {
      tip.lit = false;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);

    /* scripted sparkler: an eased loop on the way in, a slow figure-eight while idle */
    const scriptPoint = (k: 'intro' | 'idle', t: number) => {
      if (k === 'intro') {
        const q = clamp(t / 1.9, 0, 1);
        const e = easeInOutSine(q);
        return {
          x: W * (lerp(0.12, 0.78, e) + Math.sin(e * Math.PI * 2) * 0.05),
          y: H * (0.62 - Math.sin(e * Math.PI) * 0.3 + Math.cos(e * Math.PI * 2) * 0.06 - 0.06),
          done: q >= 1,
        };
      }
      return { x: W * (0.5 + Math.sin(t * 0.5) * 0.3), y: H * (0.5 + Math.sin(t * 1.0) * 0.19), done: false };
    };

    /* ---------- loop ---------- */
    let raf = 0;
    let prev = 0;
    let frame = 0;
    const step = (dt: number, now: number) => {
      const cfg = settings.current;
      airT += dt;

      /* the tip springs toward its target; travel throws sparks along the curve it actually draws */
      const ox = tip.x;
      const oy = tip.y;
      const ax = (tip.tx - tip.x) * STIFF - tip.vx * DAMP;
      const ay = (tip.ty - tip.y) * STIFF - tip.vy * DAMP;
      tip.vx += ax * dt;
      tip.vy += ay * dt;
      tip.x += tip.vx * dt;
      tip.y += tip.vy * dt;
      tip.speed = Math.hypot(tip.vx, tip.vy);

      /* heat eases in fast when lit and moving, and cools slowly once left alone */
      const since = script ? 0 : (now - lastInput) / 1000;
      const want = tip.lit ? (since < 0.5 ? 1 : Math.max(0, 1 - (since - 0.5) / 0.5)) : 0;
      tip.heat += (want - tip.heat) * (want > tip.heat ? 1 - Math.exp(-dt * 14) : 1 - Math.exp(-dt * 5));

      if (tip.heat > 0.02) {
        const travel = Math.hypot(tip.x - ox, tip.y - oy);
        carry += travel * cfg.rate * tip.heat;
        fizzCarry += cfg.fizz * dt * tip.heat * tip.heat;
        let n = Math.floor(carry);
        carry -= n;
        for (let j = 0; j < n; j++) {
          const t = (j + rand()) / n;
          throwSpark(lerp(ox, tip.x, t), lerp(oy, tip.y, t), 0.75 + Math.min(0.9, tip.speed / 1400));
        }
        n = Math.floor(fizzCarry);
        fizzCarry -= n;
        for (let j = 0; j < n; j++) throwSpark(tip.x, tip.y, 0.8);
      }

      /* sparks: drag, hot air lifts them, cooling lets gravity win, the air curls them, the tip's wake sweeps them */
      const wakeR = 90 + cfg.size * 20;
      let i = 0;
      while (i < count) {
        age[i] += dt;
        if (age[i] >= life[i] || px[i] < -60 || px[i] > W + 60 || py[i] < -200 || py[i] > H + 40) {
          const j = --count;
          px[i] = px[j]; py[i] = py[j]; vx[i] = vx[j]; vy[i] = vy[j];
          age[i] = age[j]; life[i] = life[j]; size[i] = size[j]; drag[i] = drag[j];
          seed[i] = seed[j];
          continue;
        }
        const t = age[i] / life[i];
        const heat = Math.exp(-t * 2.2);

        const k = Math.exp(-drag[i] * dt);
        vx[i] *= k;
        vy[i] *= k;
        /* hot sparks float (buoyancy), cooler ones fall: a natural rise-hang-drop arc */
        vy[i] += (cfg.gravity * (1 - heat * 0.85) - 60 * heat * heat) * dt;
        /* the air takes over as a spark slows and ages */
        if (cfg.swirl > 0) {
          airAt(px[i], py[i]);
          const pull = (0.6 + t * 2.4) * dt;
          vx[i] += (air.x * cfg.swirl - vx[i]) * pull * 0.35;
          vy[i] += (air.y * cfg.swirl - vy[i]) * pull * 0.2;
        }
        /* the tip's wake: sparks near the moving tip get swept along with it */
        if (tip.speed > 60) {
          const dx = px[i] - tip.x;
          const dy = py[i] - tip.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < wakeR * wakeR) {
            const f = (1 - smooth(Math.sqrt(d2) / wakeR)) * 2.2 * dt;
            vx[i] += (tip.vx - vx[i]) * f;
            vy[i] += (tip.vy - vy[i]) * f;
          }
        }
        px[i] += vx[i] * dt;
        py[i] += vy[i] * dt;

        i++;
      }
    };

    const draw = (now: number) => {
      const cfg = settings.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = additive ? 'lighter' : 'source-over';
      ctx.lineCap = 'round';
      const lightUp = cfg.reaction === 'light-up';

      /* the tip: a breathing glow and a white-hot core, stretched a little in the direction it travels */
      if (glow && tip.heat > 0.01) {
        if (cfg.glow > 1) {
          const breathe = 0.85 + 0.15 * Math.sin(now * 0.011) * Math.sin(now * 0.0047);
          const hs = cfg.glow * (0.6 + tip.heat * 0.4) * breathe;
          ctx.globalAlpha = Math.pow(tip.heat, 1.5) * 0.4;
          ctx.drawImage(glow, tip.x - hs, tip.y - hs, hs * 2, hs * 2);
        }
        const st = Math.min(26, tip.speed * 0.018);
        const nx = tip.speed > 1 ? tip.vx / tip.speed : 0;
        const ny = tip.speed > 1 ? tip.vy / tip.speed : 0;
        ctx.globalAlpha = tip.heat * 0.95;
        ctx.strokeStyle = ramp[31] || '#ffffff';
        ctx.lineWidth = cfg.size * 2.6 * (0.6 + tip.heat * 0.4);
        ctx.beginPath();
        ctx.moveTo(tip.x - nx * st, tip.y - ny * st);
        ctx.lineTo(tip.x + 0.01, tip.y);
        ctx.stroke();
      }

      for (let k = 0; k < count; k++) {
        const t = age[k] / life[k];
        const heat = Math.exp(-t * 2.2);
        /* eased fade: pops in over 40ms, holds, then dims smoothly; every speck twinkles */
        const fadeIn = Math.min(1, age[k] / 0.04);
        const fadeOut = 1 - Math.pow(t, 1.6);
        const twinkle = 0.6 + 0.4 * Math.sin(now * 0.006 * (1 + (seed[k] % 3)) + seed[k] * 7) * Math.sin(now * 0.0023 + seed[k]);
        const fl = 0.8 + 0.2 * Math.sin(now * 0.03 + seed[k]);
        const alpha = Math.min(1, fadeIn * fadeOut * fl * Math.max(0, twinkle) * cfg.bright * (additive ? 1 : 1.7));
        if (alpha < 0.02) continue;
        const wdt = size[k] * (0.35 + 0.65 * easeOutCubic(1 - t)) * (additive ? 1 : 1.3);
        /* motion streak: length follows real speed (fps-independent), capped */
        const sp = Math.hypot(vx[k], vy[k]);
        const len = Math.min(10, sp * 0.018);
        const nx = sp > 0.01 ? vx[k] / sp : 0;
        const ny = sp > 0.01 ? vy[k] / sp : 0;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ramp[Math.round(clamp(heat * 1.15, 0, 1) * 31)] || '#ffa94d';
        ctx.lineWidth = wdt;
        ctx.beginPath();
        ctx.moveTo(px[k] - nx * len, py[k] - ny * len);
        ctx.lineTo(px[k] + 0.01, py[k]);
        ctx.stroke();
        if (glow && (k & 3) === 0) {
          const gs = wdt * 6;
          ctx.globalAlpha = alpha * (0.2 + heat * 0.25);
          ctx.drawImage(glow, px[k] - gs, py[k] - gs, gs * 2, gs * 2);
        }
        /* light-up: a wide, faint wash of light around the trail, so the background itself brightens */
        if (lightUp && glow && (k & 1) === 0) {
          const ws = 16 + wdt * 10;
          ctx.globalAlpha = alpha * heat * 0.12;
          ctx.drawImage(glow, px[k] - ws, py[k] - ws, ws * 2, ws * 2);
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const real = prev ? Math.min((now - prev) / 1000, 0.25) : 1 / 60;
      prev = now;
      if (++frame % 30 === 0) readColor();
      resize();
      const cfg = settings.current;

      if (!script) {
        if (!introDone) {
          introDone = true;
          script = { t: 0, kind: 'intro' };
          snap = true;
        } else if (cfg.idleDrift && now - lastInput > 2500 && tip.heat < 0.3) {
          script = { t: 0, kind: 'idle' };
        }
      }
      if (script) {
        script.t += real; // real time, so the sweep keeps its pace on slow devices
        const sp = scriptPoint(script.kind, script.t);
        aim(sp.x, sp.y);
        if (sp.done) {
          script = null;
          lastInput = now - 1000; // let the tip cool down gently after the sweep
        }
      }

      /* fixed small physics steps keep springs and arcs stable whatever the frame rate */
      let left = Math.min(real, 0.1);
      while (left > 1e-4) {
        const h = Math.min(left, 1 / 120);
        step(h, now);
        left -= h;
      }
      draw(now);
    };
    const start = () => {
      if (!raf) {
        prev = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) start();
      else stop();
    });
    io.observe(root);

    return () => {
      stop();
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, [reduced]);

  return (
    <div ref={rootRef} className={[styles.root, showCursor ? '' : styles.noCursor, className].filter(Boolean).join(' ')}>
      {reduced ? (
        <div className={styles.still} aria-hidden="true">
          <span className={styles.stillGlow} />
        </div>
      ) : (
        <canvas ref={canvasRef} className={[styles.stardust, backgroundReaction === 'light-up' ? styles.lightUp : ''].filter(Boolean).join(' ')} aria-hidden="true" />
      )}
    </div>
  );
}
