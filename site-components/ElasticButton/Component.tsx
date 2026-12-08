import { useEffect, useRef } from 'react';
import styles from './Component.module.css';

export interface ElasticButtonProps {
  /** The text on the button. */
  label?: string;
  /** Where the button goes when clicked. */
  link?: string;
  /** Open the link in a new tab. */
  openInNewTab?: boolean;
  /** How far the outline stretches toward the cursor, 0 to 100. */
  stretch?: number;
  /** How long it jiggles before it settles, 0 to 100. */
  wobble?: number;
  className?: string;
}

type Point = { x: number; y: number; nx: number; ny: number };

/** Room around the button where the outline can stretch into. Matches the CSS inset of the shape. */
const ROOM = 64;

/** Evenly spaced points around a rounded rectangle, each with its outward direction. */
function outline(w: number, h: number, r: number): Point[] {
  const edgeX = Math.max(0, w - 2 * r);
  const edgeY = Math.max(0, h - 2 * r);
  const arc = (Math.PI * r) / 2;
  const perimeter = 2 * edgeX + 2 * edgeY + 4 * arc;
  const count = Math.max(48, Math.min(180, Math.round(perimeter / 7)));
  const step = perimeter / count;
  const pts: Point[] = [];
  for (let i = 0; i < count; i += 1) {
    let s = i * step;
    // top edge, left to right
    if (s < edgeX) { pts.push({ x: r + s, y: 0, nx: 0, ny: -1 }); continue; }
    s -= edgeX;
    if (s < arc) { const a = -Math.PI / 2 + s / r; pts.push(corner(w - r, r, r, a)); continue; }
    s -= arc;
    if (s < edgeY) { pts.push({ x: w, y: r + s, nx: 1, ny: 0 }); continue; }
    s -= edgeY;
    if (s < arc) { const a = s / r; pts.push(corner(w - r, h - r, r, a)); continue; }
    s -= arc;
    if (s < edgeX) { pts.push({ x: w - r - s, y: h, nx: 0, ny: 1 }); continue; }
    s -= edgeX;
    if (s < arc) { const a = Math.PI / 2 + s / r; pts.push(corner(r, h - r, r, a)); continue; }
    s -= arc;
    if (s < edgeY) { pts.push({ x: 0, y: h - r - s, nx: -1, ny: 0 }); continue; }
    s -= edgeY;
    const a = Math.PI + s / r;
    pts.push(corner(r, r, r, a));
  }
  return pts;
}

function corner(cx: number, cy: number, r: number, a: number): Point {
  const nx = Math.cos(a);
  const ny = Math.sin(a);
  return { x: cx + nx * r, y: cy + ny * r, nx, ny };
}

/** Signed distance from a point to the rounded rectangle (negative inside). */
function distanceToShape(px: number, py: number, w: number, h: number, r: number) {
  const qx = Math.abs(px - w / 2) - (w / 2 - r);
  const qy = Math.abs(py - h / 2) - (h / 2 - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Smooth closed curve through the points. */
function smoothPath(xs: Float32Array, ys: Float32Array) {
  const n = xs.length;
  const f = (v: number) => v.toFixed(2);
  let d = `M${f(xs[0])} ${f(ys[0])}`;
  for (let i = 0; i < n; i += 1) {
    const i0 = (i - 1 + n) % n;
    const i2 = (i + 1) % n;
    const i3 = (i + 2) % n;
    const c1x = xs[i] + (xs[i2] - xs[i0]) / 6;
    const c1y = ys[i] + (ys[i2] - ys[i0]) / 6;
    const c2x = xs[i2] - (xs[i3] - xs[i]) / 6;
    const c2y = ys[i2] - (ys[i3] - ys[i]) / 6;
    d += `C${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(xs[i2])} ${f(ys[i2])}`;
  }
  return `${d}Z`;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function ElasticButton({
  label = 'Elastic Button',
  link = '#',
  openInNewTab = false,
  stretch = 60,
  wobble = 55,
  className,
}: ElasticButtonProps) {
  const buttonRef = useRef<HTMLAnchorElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const settings = useRef({ stretch, wobble });
  settings.current = { stretch, wobble };

  useEffect(() => {
    const button = buttonRef.current;
    const svg = svgRef.current;
    const path = pathRef.current;
    if (!button || !svg || !path) return undefined;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let w = 0;
    let h = 0;
    let r = 0;
    let pts: Point[] = [];
    let disp = new Float32Array(0);
    let vel = new Float32Array(0);
    let xs = new Float32Array(0);
    let ys = new Float32Array(0);
    let pointer: { x: number; y: number } | null = null;
    let frame = 0;
    let onScreen = true;

    const draw = () => {
      for (let i = 0; i < pts.length; i += 1) {
        const p = pts[i];
        xs[i] = p.x + p.nx * disp[i];
        ys[i] = p.y + p.ny * disp[i];
      }
      path.setAttribute('d', smoothPath(xs, ys));
    };

    const build = () => {
      w = button.offsetWidth;
      h = button.offsetHeight;
      if (!w || !h) return;
      r = Math.min(h / 2, w / 2, 40);
      pts = outline(w, h, r);
      disp = new Float32Array(pts.length);
      vel = new Float32Array(pts.length);
      xs = new Float32Array(pts.length);
      ys = new Float32Array(pts.length);
      svg.setAttribute('viewBox', `${-ROOM} ${-ROOM} ${w + 2 * ROOM} ${h + 2 * ROOM}`);
      draw();
    };

    const reach = () => h * (0.6 + clamp(settings.current.stretch, 0, 100) / 100);

    const tick = () => {
      frame = 0;
      const s = clamp(settings.current.stretch, 0, 100) / 100;
      const wob = clamp(settings.current.wobble, 0, 100) / 100;
      const maxPull = Math.min(ROOM - 6, h * (0.2 + 0.7 * s));
      const spring = 0.075;
      const damping = 0.74 + 0.2 * wob;
      const neck = h * 0.42;
      const n = pts.length;
      let energy = 0;

      let fade = 0;
      if (pointer) {
        const dist = distanceToShape(pointer.x, pointer.y, w, h, r);
        const limit = reach();
        fade = dist < limit * 0.65 ? 1 : clamp(1 - (dist - limit * 0.65) / (limit * 0.35), 0, 1);
        if (dist >= limit) pointer = null;
      }

      for (let i = 0; i < n; i += 1) {
        let target = 0;
        if (pointer && fade > 0) {
          const p = pts[i];
          const dx = pointer.x - p.x;
          const dy = pointer.y - p.y;
          const along = dx * p.nx + dy * p.ny;
          const side2 = Math.max(0, dx * dx + dy * dy - along * along);
          const weight = Math.exp(-side2 / (2 * neck * neck));
          target = along > 0
            ? Math.min(along * 0.82, maxPull) * weight * fade
            : h * 0.08 * weight * Math.exp(-(along * along) / (2 * neck * neck));
        }
        const smooth = 0.18 * (disp[(i - 1 + n) % n] + disp[(i + 1) % n] - 2 * disp[i]);
        vel[i] = (vel[i] + (target - disp[i]) * spring + smooth) * damping;
        energy += Math.abs(vel[i]) + Math.abs(target - disp[i]) * 0.1;
      }
      for (let i = 0; i < n; i += 1) disp[i] += vel[i];
      draw();

      if (pointer || energy > 0.02 * n) frame = requestAnimationFrame(tick);
      else { disp.fill(0); vel.fill(0); draw(); }
    };

    const wake = () => {
      if (!frame && onScreen && !reduce.matches) frame = requestAnimationFrame(tick);
    };

    const ripple = (strength: number, waves: number) => {
      const n = pts.length;
      for (let i = 0; i < n; i += 1) vel[i] += strength * Math.sin((i / n) * Math.PI * 2 * waves);
      wake();
    };

    const onMove = (e: PointerEvent) => {
      if (reduce.matches || !onScreen) return;
      const rect = button.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (distanceToShape(x, y, w, h, r) < reach()) {
        pointer = { x, y };
        wake();
      } else if (pointer) {
        pointer = null;
        wake();
      }
    };
    const onRelease = () => { if (pointer) { pointer = null; wake(); } };
    const onDown = (e: PointerEvent) => {
      if (reduce.matches) return;
      const rect = button.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const n = pts.length;
      for (let i = 0; i < n; i += 1) {
        const p = pts[i];
        const d2 = (p.x - x) ** 2 + (p.y - y) ** 2;
        vel[i] -= 2.6 * Math.exp(-d2 / (2 * (h * 0.9) ** 2));
      }
      wake();
    };
    const onFocus = () => { if (button.matches(':focus-visible')) ripple(1.6, 3); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter') ripple(-2.2, 2); };

    build();
    const resize = new ResizeObserver(build);
    resize.observe(button);
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (!onScreen) { pointer = null; cancelAnimationFrame(frame); frame = 0; disp.fill(0); vel.fill(0); draw(); }
    });
    seen.observe(button);

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onRelease);
    window.addEventListener('blur', onRelease);
    document.addEventListener('pointerup', onRelease);
    document.addEventListener('pointercancel', onRelease);
    button.addEventListener('pointerdown', onDown);
    button.addEventListener('focus', onFocus);
    button.addEventListener('keydown', onKey);

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onRelease);
      window.removeEventListener('blur', onRelease);
      document.removeEventListener('pointerup', onRelease);
      document.removeEventListener('pointercancel', onRelease);
      button.removeEventListener('pointerdown', onDown);
      button.removeEventListener('focus', onFocus);
      button.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')}>
      <a
        ref={buttonRef}
        className={styles.button}
        href={link || '#'}
        target={openInNewTab ? '_blank' : undefined}
        rel={openInNewTab ? 'noopener noreferrer' : undefined}
      >
        <svg ref={svgRef} className={styles.surface} aria-hidden="true" focusable="false">
          <path ref={pathRef} className={styles.shape} />
        </svg>
        <span className={styles.label}>{label}</span>
      </a>
    </div>
  );
}
