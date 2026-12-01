import { useEffect, useRef, useState } from 'react';
import styles from './Component.module.css';

export interface StardustTrailAreaProps {
  /** How big each speck of stardust is, 1 (fine dust) to 100 (big stars) */
  stardustSize?: number;
  /** How strong the effect is: more and brighter stardust, 1 (a faint trace) to 100 (a dense, bright trail) */
  intensity?: number;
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
  intensity = 55,
  showCursor = true,
  glowSize = 35,
  className,
}: StardustTrailAreaProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [reduced, setReduced] = useState(false);

  /* the live settings, read every frame so changing one never clears the dust */
  const settings = useRef({ rate: 0, fizz: 0, size: 0, bright: 1, glow: 0, life: 0, throwSpeed: 0, gravity: 0, swirl: 0, idleDrift: false });
  const a = clamp(num(intensity, 55), 1, 100) / 100;
  const z = clamp(num(stardustSize, 40), 1, 100) / 100;
  const gl = clamp(num(glowSize, 35), 0, 100) / 100;
  settings.current = {
    rate: lerp(0.12, 1.4, a * a), // specks per pixel the tip travels
    fizz: lerp(3, 45, a), // specks per second shed while the tip rests
    size: lerp(0.6, 2.8, z),
    bright: lerp(0.45, 1.05, a), // the faint end is softer too, not only sparser
    glow: lerp(0, 110, gl), // glow radius in px around the pointer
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

    /* dust colour is the canvas text colour; each speck is born white, cools into it, then into a deeper dim blue */
    const col = { r: 228, g: 243, b: 255, key: '' };
    let glow: HTMLCanvasElement | null = null;
    const ramp: string[] = [];
    const readColor = () => {
      const c = getComputedStyle(canvas).color;
      if (c === col.key) return;
      const m = c.match(/[\d.]+/g);
      if (!m || m.length < 3) return;
      col.r = +m[0];
      col.g = +m[1];
      col.b = +m[2];
      col.key = c;
      /* 32-step colour ramp, cold (0) to white-hot (31) */
      ramp.length = 0;
      for (let i = 0; i < 32; i++) {
        const h = i / 31;
        let r: number;
        let gg: number;
        let b: number;
        if (h < 0.4) {
          const k = h / 0.4; // a dim, deeper version of the dust colour, into the dust colour
          r = lerp(col.r * 0.6, col.r, k);
          gg = lerp(col.g * 0.68, col.g, k);
          b = lerp(col.b * 0.8, col.b, k);
        } else {
          const k = easeInOutSine((h - 0.4) / 0.6); // spark colour into white-hot
          r = lerp(col.r, 255, k);
          gg = lerp(col.g, 252, k);
          b = lerp(col.b, 255, k);
        }
        ramp.push(`rgb(${Math.round(r)},${Math.round(gg)},${Math.round(b)})`);
      }
      glow = document.createElement('canvas');
      glow.width = glow.height = 64;
      const gc = glow.getContext('2d');
      if (gc) {
        const grd = gc.createRadialGradient(32, 32, 0, 32, 32, 32);
        grd.addColorStop(0, `rgba(${col.r},${col.g},${col.b},0.6)`);
        grd.addColorStop(0.28, `rgba(${col.r},${col.g},${col.b},0.2)`);
        grd.addColorStop(1, `rgba(${col.r},${col.g},${col.b},0)`);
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
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';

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
        ctx.strokeStyle = '#fffaf0';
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
        const alpha = Math.min(1, fadeIn * fadeOut * fl * Math.max(0, twinkle) * cfg.bright);
        if (alpha < 0.02) continue;
        const wdt = size[k] * (0.35 + 0.65 * easeOutCubic(1 - t));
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
        <canvas ref={canvasRef} className={styles.stardust} aria-hidden="true" />
      )}
    </div>
  );
}
