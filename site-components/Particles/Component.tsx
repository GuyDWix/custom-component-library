import { useEffect, useRef, useState } from 'react';
import styles from './Component.module.css';

export interface GrainScatterTitleProps {
  /** The word or short line shown big. */
  text?: string;
  /** What scatters the letters: the cursor only, or the cursor plus scrolling the title away. */
  trigger?: 'hoverAndScroll' | 'hover';
  /** How far the grains fly apart (0.2 to 1). */
  spread?: number;
  /** How wide the scattered area around the cursor is, compared with the letter height (0.1 to 1). */
  effectSize?: number;
  /** How quickly the grains fly apart under the cursor (0.25 to 2, 1 is normal). */
  scatterSpeed?: number;
  /** How quickly the letters rebuild themselves after the cursor leaves (0.25 to 2, 1 is normal). */
  rebuildSpeed?: number;
  /** How big each loose grain is, in pixels (0.5 to 3). */
  grainSize?: number;
  className?: string;
}

/** Spring strength at normal speed, how quickly a released grain flies home, and how long the last ones wait. */
const SPRING = 80;
const RETURN = 4;
const WAIT = 2;
/** How quickly a grain picks up the cursor's push at normal scatter speed. */
const RISE = 30;
/** Most grains the effect will move at once; above this each grain covers more of the letter. */
const MAX_GRAINS = 220000;
const MAX_CANVAS_PIXELS = 4.6e6;
const ENTRY_STAGGER = 700;
const ENTRY_LENGTH = 1300;
const REDUCED_HEAT = 0.16;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const within = (v: number | undefined, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const ease = (v: number) => 1 - Math.pow(1 - clamp01(v), 3);

/** Small seeded random generator, so every build of the same text scatters the same way. */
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

/** Turns any CSS colour into red, green, blue and alpha bytes. */
function toRgba(color: string): [number, number, number, number] {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  const x = c.getContext('2d');
  if (!x) return [11, 11, 11, 255];
  x.fillStyle = '#0b0b0b';
  x.fillStyle = color;
  x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2], d[3]];
}

export default function GrainScatterTitle({
  text = 'Breathe',
  trigger = 'hoverAndScroll',
  spread = 0.3,
  effectSize = 0.2,
  scatterSpeed = 1,
  rebuildSpeed = 1,
  grainSize = 0.5,
  className,
}: GrainScatterTitleProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** When the first-view entrance started (-1 until the title is first seen). */
  const entryAt = useRef(-1);
  const [reduced, setReduced] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    const title = titleRef.current;
    const textEl = textRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!stage || !title || !textEl || !canvas || !ctx) return;

    const strength = Math.min(1, Math.max(0.2, spread));
    const out = within(scatterSpeed, 0.25, 2, 1);
    const reb = within(rebuildSpeed, 0.25, 2, 1);
    // One spring for flying out, another for flying home, each set by its own speed.
    const Kout = SPRING * out * out;
    const Cout = 2 * Math.sqrt(Kout) * 0.82;
    const Kback = SPRING * reb;
    const Cback = 2 * Math.sqrt(Kback) * 0.82;
    const back = RETURN * reb;
    const waitScale = WAIT / reb;
    const grainPx = within(grainSize, 0.5, 3, 0.5);
    const brush = Math.min(1, Math.max(0.1, Number.isFinite(effectSize) ? effectSize : 0.2));
    const useScroll = trigger !== 'hover';

    // Grain state, one entry per grain: home, position, speed, scatter direction and heat.
    let n = 0;
    let hx = new Float32Array(0);
    let hy = new Float32Array(0);
    let px = new Float32Array(0);
    let py = new Float32Array(0);
    let vx = new Float32Array(0);
    let vy = new Float32Array(0);
    let ox = new Float32Array(0);
    let oy = new Float32Array(0);
    let heat = new Float32Array(0);
    let delay = new Float32Array(0);
    let wait = new Float32Array(0);
    let late = new Float32Array(0);
    let fine = new Float32Array(0);
    let gust = new Float32Array(0);
    let order = new Float32Array(0);
    let alpha = new Uint8Array(0);

    let Wd = 0;
    let Hd = 0;
    let dpr = 1;
    let cell = 1;
    let fontPx = 100;
    let colour = 0;
    let colourKey = '';
    let image: ImageData | null = null;
    /** Pixel offsets that make up one loose grain (a small disc at the chosen size). */
    let grainAt = new Int32Array([0]);
    let grainSpan = 1;
    let buf = new Uint32Array(0);

    let raf = 0;
    let last = 0;
    let inView = false;
    let disposed = false;
    let built = false;
    const pointer = { on: false, x: 0, y: 0, vx: 0, vy: 0, t: 0, lastX: 0, lastY: 0, hold: 0 };
    let stageRect = stage.getBoundingClientRect();

    /** Sizes the heading so it fills the width; long text wraps onto a few lines instead. */
    const fit = () => {
      const W = title.clientWidth;
      if (!W) return;
      textEl.style.whiteSpace = 'nowrap';
      title.style.fontSize = '100px';
      const w = textEl.getBoundingClientRect().width;
      // The widest single word (split at spaces and hyphens) must always fit on its own line.
      let word = 0;
      const node = textEl.firstChild;
      if (node && node.nodeType === Node.TEXT_NODE) {
        const raw = node.textContent ?? '';
        const range = document.createRange();
        const re = /[^\s\-–/]+[\-–/]?/g;
        let mt: RegExpExecArray | null;
        while ((mt = re.exec(raw))) {
          range.setStart(node, mt.index);
          range.setEnd(node, mt.index + mt[0].length);
          word = Math.max(word, range.getBoundingClientRect().width);
        }
      }
      textEl.style.whiteSpace = '';
      const oneLine = w > 0 ? ((W * 0.985) / w) * 100 : 100;
      const wordFit = word > 0 ? ((W * 0.97) / word) * 100 : Infinity;
      const min = Math.min(wordFit, Math.max(40, W * 0.075));
      const max = Math.min(W * 0.5, 520, wordFit);
      title.style.fontSize = `${Math.min(max, Math.max(min, oneLine)).toFixed(2)}px`;
    };

    const readColour = () => {
      const c = getComputedStyle(title).color;
      if (c === colourKey) return false;
      colourKey = c;
      const [r, g, b, a] = toRgba(c);
      colour = ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
      return true;
    };

    const build = () => {
      if (disposed) return;
      fit();
      readColour();
      stageRect = stage.getBoundingClientRect();
      const cw = stageRect.width;
      const ch = stageRect.height;
      if (!cw || !ch) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cw * ch * dpr * dpr > MAX_CANVAS_PIXELS) dpr = Math.max(1, Math.sqrt(MAX_CANVAS_PIXELS / (cw * ch)));
      Wd = Math.max(1, Math.round(cw * dpr));
      Hd = Math.max(1, Math.round(ch * dpr));
      canvas.width = Wd;
      canvas.height = Hd;
      image = ctx.createImageData(Wd, Hd);
      buf = new Uint32Array(image.data.buffer);
      {
        const size = Math.max(1, Math.round(grainPx * dpr));
        const r = size / 2;
        const at: number[] = [];
        for (let gy = 0; gy < size; gy++) {
          for (let gx = 0; gx < size; gx++) {
            const ddx = gx + 0.5 - r;
            const ddy = gy + 0.5 - r;
            if (size < 3 || ddx * ddx + ddy * ddy <= r * r + 0.25) at.push(gy * Wd + gx);
          }
        }
        grainAt = Int32Array.from(at);
        grainSpan = size;
      }

      // Draw each letter exactly where the page put it, onto a hidden canvas.
      const off = document.createElement('canvas');
      off.width = Wd;
      off.height = Hd;
      const o = off.getContext('2d', { willReadFrequently: true });
      const node = textEl.firstChild;
      if (!o || !node || node.nodeType !== Node.TEXT_NODE) return;
      const cs = getComputedStyle(textEl);
      fontPx = parseFloat(cs.fontSize) || 100;
      o.setTransform(dpr, 0, 0, dpr, 0, 0);
      o.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      o.textBaseline = 'alphabetic';
      o.fillStyle = '#000';
      const m = o.measureText('H');
      const ascent = m.fontBoundingBoxAscent || fontPx * 0.97;
      const tt = cs.textTransform;
      const raw = node.textContent ?? '';
      const range = document.createRange();
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < raw.length; ) {
        const code = raw.codePointAt(i) ?? 32;
        const len = code > 0xffff ? 2 : 1;
        let ch = raw.slice(i, i + len);
        range.setStart(node, i);
        range.setEnd(node, i + len);
        i += len;
        if (!ch.trim()) continue;
        if (tt === 'uppercase') ch = ch.toUpperCase();
        else if (tt === 'lowercase') ch = ch.toLowerCase();
        const rects = range.getClientRects();
        let r: DOMRect | null = null;
        for (let k = 0; k < rects.length; k++) if (rects[k].width > 0) r = rects[k];
        if (!r) continue;
        const x = r.left - stageRect.left;
        const y = r.top - stageRect.top;
        o.fillText(ch, x, y + ascent);
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, r.right - stageRect.left);
        maxY = Math.max(maxY, r.bottom - stageRect.top);
      }
      range.detach?.();
      if (!(maxX > minX)) {
        n = 0;
        built = true;
        return;
      }
      // Only scan around the letters, with room for wide glyphs and italics.
      const pad = fontPx * 0.4;
      const x0 = Math.max(0, Math.floor((minX - pad) * dpr));
      const y0 = Math.max(0, Math.floor((minY - pad) * dpr));
      const x1 = Math.min(Wd, Math.ceil((maxX + pad) * dpr));
      const y1 = Math.min(Hd, Math.ceil((maxY + pad) * dpr));
      const data = o.getImageData(0, 0, Wd, Hd).data;

      let inked = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) if (data[(y * Wd + x) * 4 + 3] > 24) inked++;
      }
      cell = Math.max(1, Math.round(dpr));
      if (inked / (cell * cell) > MAX_GRAINS) cell = Math.ceil(Math.sqrt(inked / MAX_GRAINS));

      const cap = Math.ceil((x1 - x0) / cell) * Math.ceil((y1 - y0) / cell);
      const tx = new Float32Array(cap);
      const ty = new Float32Array(cap);
      const ta = new Uint8Array(cap);
      let count = 0;
      const area = cell * cell;
      for (let y = y0; y < y1; y += cell) {
        for (let x = x0; x < x1; x += cell) {
          let sum = 0;
          for (let yy = 0; yy < cell && y + yy < Hd; yy++) {
            for (let xx = 0; xx < cell && x + xx < Wd; xx++) sum += data[((y + yy) * Wd + x + xx) * 4 + 3];
          }
          const a = sum / area;
          if (a < 10) continue;
          tx[count] = x;
          ty[count] = y;
          ta[count] = Math.round((a * (colour >>> 24)) / 255);
          count++;
        }
      }

      n = count;
      hx = tx.slice(0, n);
      hy = ty.slice(0, n);
      alpha = ta.slice(0, n);
      px = new Float32Array(n);
      py = new Float32Array(n);
      vx = new Float32Array(n);
      vy = new Float32Array(n);
      ox = new Float32Array(n);
      oy = new Float32Array(n);
      heat = new Float32Array(n);
      delay = new Float32Array(n);
      wait = new Float32Array(n);
      late = new Float32Array(n);
      fine = new Float32Array(n);
      gust = new Float32Array(n);
      order = new Float32Array(n);
      const rnd = seeded(n * 7 + raw.length * 131);
      const spanX = x1 - x0 || 1;
      for (let i = 0; i < n; i++) {
        // Most grains move a little, a few fly far: this gives the dense core and the soft sprayed edge.
        const ang = rnd() * Math.PI * 2;
        const mag = Math.min(2, 0.5 * Math.pow(-Math.log(1 - rnd() * 0.997), 2));
        ox[i] = Math.cos(ang) * mag;
        oy[i] = Math.sin(ang) * mag * 0.92;
        late[i] = rnd();
        fine[i] = 0.12 + rnd() * 0.45;
        gust[i] = 0.35 + rnd() * 1.1;
        order[i] = (hx[i] - x0) / spanX + (rnd() - 0.5) * 0.22;
        // Each grain waits its own moment before flying home; far-flung ones tend to come back last.
        delay[i] = (0.03 + 0.6 * Math.pow(rnd(), 1.6) + 0.08 * mag) * waitScale;
        px[i] = hx[i];
        py[i] = hy[i];
      }
      // Not seen yet: start the grains already scattered, so the entrance only condenses.
      if (entryAt.current < 0 && !reduced) {
        const S = fontPx * dpr * 0.45 * strength;
        for (let i = 0; i < n; i++) {
          px[i] = hx[i] + ox[i] * S;
          py[i] = hy[i] + oy[i] * S;
        }
      }
      built = true;
    };

    const scrollFloor = () => {
      if (!useScroll) return 0;
      const r = stage.getBoundingClientRect();
      // Scatters as the title leaves past the top of the screen.
      const p = clamp01(-r.top / Math.max(1, r.height * 0.85));
      return p * p;
    };

    const draw = (now: number, dt: number) => {
      if (!image) return false;
      buf.fill(0);
      const S = fontPx * dpr * 0.45 * strength;
      const far = Math.max(1.5, cell * 1.5);
      const R = fontPx * dpr * brush;
      const R2 = R * R;
      const drop = Math.exp(-dt * back);
      const rise = 1 - Math.exp(-dt * RISE * out);
      const floor = reduced ? 0 : scrollFloor();
      const waiting = entryAt.current < 0 && !reduced;
      const entryStart = entryAt.current;
      const entering = waiting || (entryStart >= 0 && now < entryStart + ENTRY_STAGGER * 1.2 + ENTRY_LENGTH);
      const pOn = (pointer.on || now < pointer.hold) && !reduced;
      const pX = pointer.x;
      const pY = pointer.y;
      const speed = Math.hypot(pointer.vx, pointer.vy);
      const push = Math.min(1, speed / (1400 * dpr)) * 180 * dpr;
      const wind = 2;
      const settle = dt > 0;
      // A slow, smooth current that moves neighbouring grains together like smoke.
      const tf = now / 1000;
      const fq = 1 / (fontPx * dpr * 0.55);
      const flow = S * 0.22;
      let busy = false;
      let entryLeft = false;
      const lastX = Wd - cell;
      const lastY = Hd - cell;

      for (let i = 0; i < n; i++) {
        let h = reduced ? REDUCED_HEAT : heat[i];
        if (!reduced && h > 0) {
          // Released grains hold their place until their own moment, then fly home quickly,
          // so the letter fills back in grain by grain rather than fading as one.
          if (wait[i] > 0) wait[i] -= dt;
          else h *= drop;
        }
        if (h < 0.0005) h = 0;
        // Cursor heat is kept; the entrance and scrolling only add on top while they run.
        let e2 = h;
        if (entering) {
          const e = waiting ? 1 : 1 - ease((now - entryStart - order[i] * ENTRY_STAGGER) / ENTRY_LENGTH);
          if (e > 0.001) entryLeft = true;
          if (e > e2) e2 = e;
        }
        if (floor > 0) {
          const f = floor * 1.7 - late[i] * 0.7;
          if (f > e2) e2 = f;
        }
        if (pOn) {
          const dx = hx[i] - pX;
          const dy = hy[i] - pY;
          if (dx < R && dx > -R && dy < R && dy > -R) {
            const d2 = dx * dx + dy * dy;
            if (d2 < R2) {
              const d = Math.sqrt(d2) || 1;
              const q = 1 - d / R;
              const inf = q * q * (3 - 2 * q);
              if (inf > h) h += (inf - h) * rise;
              if (h > e2) e2 = h;
              if (inf > 0.03) wait[i] = delay[i];
              const k = inf * dt * gust[i];
              vx[i] += (pointer.vx * wind + (dx / d) * push) * k;
              vy[i] += (pointer.vy * wind + (dy / d) * push) * k;
            }
          }
        }
        heat[i] = h;
        // Squared, so a cooling letter closes up quickly at the end instead of staying fuzzy.
        const amt = e2 * e2;
        h = e2;

        let tX = hx[i] + ox[i] * amt * S;
        let tY = hy[i] + oy[i] * amt * S;
        if (amt > 0.01 && !reduced) {
          const fx = hx[i] * fq;
          const fy = hy[i] * fq;
          const f = flow * amt;
          tX += f * (Math.sin(fy * 2.1 + tf * 0.9 + late[i] * 0.6) + 0.6 * Math.sin(fx * 1.3 - tf * 0.7));
          tY += f * (Math.sin(fx * 1.7 - tf * 0.8 + late[i] * 0.6) + 0.6 * Math.sin(fy * 1.1 + tf * 0.6));
        }
        let x = px[i];
        let y = py[i];
        if (reduced) {
          x = tX;
          y = tY;
        } else if (settle) {
          const going = wait[i] > 0 || entering;
          const k = going ? Kout : Kback;
          const c = going ? Cout : Cback;
          const ax = k * (tX - x) - c * vx[i];
          const ay = k * (tY - y) - c * vy[i];
          vx[i] += ax * dt;
          vy[i] += ay * dt;
          x += vx[i] * dt;
          y += vy[i] * dt;
          const off = Math.abs(tX - x) + Math.abs(tY - y);
          const moving = Math.abs(vx[i]) + Math.abs(vy[i]);
          if (h === 0 && off < 0.35 && moving < 4) {
            x = tX;
            y = tY;
            vx[i] = 0;
            vy[i] = 0;
          } else busy = true;
        }
        px[i] = x;
        py[i] = y;

        const ix = Math.round(x);
        const iy = Math.round(y);
        if (ix < 0 || iy < 0 || ix > lastX || iy > lastY) continue;
        const at = iy * Wd + ix;
        const dist = Math.abs(x - hx[i]) + Math.abs(y - hy[i]);
        if (dist > far * (0.4 + fine[i])) {
          // Loose grains are small dots in the title's own colour, at the chosen grain size.
          const a = dist > far * 3 ? colour >>> 24 : alpha[i];
          const col = ((colour & 0x00ffffff) | (a << 24)) >>> 0;
          if (grainSpan === 1) buf[at] = col;
          else if (ix + grainSpan < Wd && iy + grainSpan < Hd) {
            for (let g = 0; g < grainAt.length; g++) buf[at + grainAt[g]] = col;
          }
          continue;
        }
        {
          const col = ((colour & 0x00ffffff) | (alpha[i] << 24)) >>> 0;
          for (let yy = 0; yy < cell; yy++) {
            const row = at + yy * Wd;
            for (let xx = 0; xx < cell; xx++) buf[row + xx] = col;
          }
        }
      }
      ctx.putImageData(image, 0, 0);
      return busy || (entering && entryLeft) || (pOn && n > 0);
    };

    const frame = (now: number) => {
      raf = 0;
      if (disposed || !inView || !built) return;
      const dt = Math.min(1 / 30, last ? (now - last) / 1000 : 1 / 60);
      last = now;
      // The cursor's speed fades out when it stops moving.
      const still = now - pointer.t > 60;
      if (still) {
        const f = Math.exp(-dt * 14);
        pointer.vx *= f;
        pointer.vy *= f;
      }
      const more = draw(now, dt);
      if (more && !reduced) raf = requestAnimationFrame(frame);
    };

    const kick = () => {
      if (!raf && inView && built && !disposed && !reduced) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    };

    const startEntry = () => {
      if (entryAt.current >= 0 || reduced || n === 0) return;
      entryAt.current = performance.now();
    };

    const refresh = () => {
      if (disposed) return;
      build();
      if (!built) return;
      if (inView) startEntry();
      // Before the title is first seen it waits as a loose cloud of grain (see draw).
      draw(performance.now(), 0);
      setReady(true);
      kick();
    };

    const toLocal = (e: PointerEvent) => {
      stageRect = stage.getBoundingClientRect();
      return [(e.clientX - stageRect.left) * dpr, (e.clientY - stageRect.top) * dpr] as const;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && e.type === 'pointermove' && !pointer.on) return;
      const [x, y] = toLocal(e);
      const now = performance.now();
      if (pointer.on && pointer.t) {
        const dt = Math.max(8, now - pointer.t) / 1000;
        const cap = 6000 * dpr;
        const nvx = Math.max(-cap, Math.min(cap, (x - pointer.lastX) / dt));
        const nvy = Math.max(-cap, Math.min(cap, (y - pointer.lastY) / dt));
        pointer.vx += (nvx - pointer.vx) * 0.5;
        pointer.vy += (nvy - pointer.vy) * 0.5;
      }
      pointer.on = true;
      pointer.x = x;
      pointer.y = y;
      pointer.lastX = x;
      pointer.lastY = y;
      pointer.t = now;
      kick();
    };
    const onDown = (e: PointerEvent) => {
      if (readColour()) refresh();
      onMove(e);
    };
    const onLeave = () => {
      pointer.on = false;
      pointer.vx = 0;
      pointer.vy = 0;
      kick();
    };
    const onEnter = (e: PointerEvent) => {
      if (readColour()) refresh();
      if (e.pointerType !== 'touch') onMove(e);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      // A quick tap keeps its burst open for a moment, so it reads on a phone.
      pointer.hold = performance.now() + 420;
      onLeave();
    };
    const onScroll = () => kick();

    const io = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) {
        if (readColour()) refresh();
        startEntry();
        kick();
      }
    });
    io.observe(stage);

    let lastWidth = -1;
    const ro = new ResizeObserver(() => {
      if (stage.clientWidth === lastWidth) return;
      const first = lastWidth < 0;
      lastWidth = stage.clientWidth;
      if (!first) refresh();
    });
    ro.observe(stage);

    stage.addEventListener('pointerenter', onEnter);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerdown', onDown);
    stage.addEventListener('pointerleave', onLeave);
    stage.addEventListener('pointercancel', onLeave);
    stage.addEventListener('pointerup', onUp);
    if (useScroll) window.addEventListener('scroll', onScroll, { passive: true });
    const fonts = document.fonts;
    fonts?.addEventListener?.('loadingdone', refresh);
    refresh();
    fonts?.ready.then(refresh).catch(() => undefined);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      stage.removeEventListener('pointerenter', onEnter);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerdown', onDown);
      stage.removeEventListener('pointerleave', onLeave);
      stage.removeEventListener('pointercancel', onLeave);
      stage.removeEventListener('pointerup', onUp);
      window.removeEventListener('scroll', onScroll);
      fonts?.removeEventListener?.('loadingdone', refresh);
    };
  }, [text, trigger, spread, effectSize, scatterSpeed, rebuildSpeed, grainSize, reduced]);

  return (
    <section className={[styles.root, className].filter(Boolean).join(' ')}>
      <div ref={stageRef} className={styles.stage}>
        <h2 ref={titleRef} className={styles.title}>
          <span ref={textRef} className={ready ? styles.textHidden : styles.text}>
            {text}
          </span>
        </h2>
        <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      </div>
    </section>
  );
}
