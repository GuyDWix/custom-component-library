import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export type DropTrigger = 'hover' | 'click' | 'scroll' | 'inView' | 'load';

export interface BreakTheLimitsProps {
  text?: string;
  ticketTitle?: string;
  ticketRows?: { label: string; value: string }[];
  size?: number;
  bounciness?: number;
  /** What makes the letters fall: pointer enters the stage, a click or tap, scrolling, the stage coming into view, or page load */
  trigger?: DropTrigger;
  scrollLength?: number;
  dropSpeed?: number;
  ticketTilt?: number;
  ticketSize?: number;
  className?: string;
}

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const DEFAULT_ROWS = [
  { label: 'Mission', value: 'Push past what feels safe' },
  { label: 'Warning', value: 'Side effects include progress' },
];
const FLOOR_PAD = 2;
const GRAVITY = 3600;

interface Body {
  x: number; y: number; vx: number; vy: number; a: number; w: number;
  r: number; hw: number; hh: number; drag: boolean; held: boolean; in: boolean;
  box: boolean; cw: number; ch: number; im: number;
}

interface World { bodies: Body[]; w: number; h: number; bounce: number; overlap: number; gravity: number; }

interface DragState {
  index: number; pointerId: number; offX: number; offY: number;
  tx: number; ty: number; pvx: number; pvy: number; lastT: number; lastX: number; lastY: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const fontFor = (unit: number) => Math.max(13, unit * 0.13);

function collideBox(bx: Body, c: Body, e: number) {
  const px = clamp(c.x, bx.x - bx.cw, bx.x + bx.cw);
  const py = clamp(c.y, bx.y - bx.ch, bx.y + bx.ch);
  let dx = c.x - px;
  let dy = c.y - py;
  let dist = Math.hypot(dx, dy);
  let nx: number;
  let ny: number;
  let pen: number;
  if (dist > 0.0001) {
    if (dist >= c.r) return;
    nx = dx / dist; ny = dy / dist; pen = c.r - dist;
  } else {
    const ox = bx.cw - Math.abs(c.x - bx.x);
    const oy = bx.ch - Math.abs(c.y - bx.y);
    if (ox < oy) { nx = c.x >= bx.x ? 1 : -1; ny = 0; pen = ox + c.r; } else { nx = 0; ny = c.y >= bx.y ? 1 : -1; pen = oy + c.r; }
  }
  const imb = bx.drag ? 0 : bx.im;
  const imc = c.drag ? 0 : c.im;
  const sum = imb + imc;
  if (sum === 0) return;
  const push = pen * 0.85;
  bx.x -= nx * push * (imb / sum); bx.y -= ny * push * (imb / sum);
  c.x += nx * push * (imc / sum); c.y += ny * push * (imc / sum);
  const vn = (c.vx - bx.vx) * nx + (c.vy - bx.vy) * ny;
  if (vn < 0) {
    const j = (-(1 + e) * vn) / sum;
    bx.vx -= j * nx * imb; bx.vy -= j * ny * imb;
    c.vx += j * nx * imc; c.vy += j * ny * imc;
  }
}

function stepWorld(world: World, dt: number) {
  const { bodies, w, h, bounce } = world;
  const e = 0.08 + (bounce / 100) * 0.6;
  const floor = h - FLOOR_PAD;

  for (const b of bodies) {
    if (!b.drag && !b.held) {
      b.vy += world.gravity * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.w = 0;
      b.a *= 1 - Math.min(1, 12 * dt);
    }
  }

  world.overlap = 0;
  for (let iter = 0; iter < 4; iter += 1) {
    for (let i = 0; i < bodies.length; i += 1) {
      const A = bodies[i];
      if (A.held) continue;
      for (let j = i + 1; j < bodies.length; j += 1) {
        const B = bodies[j];
        if (B.held) continue;
        if (A.box || B.box) {
          if (A.box && B.box) continue;
          if (A.box) collideBox(A, B, e); else collideBox(B, A, e);
          continue;
        }
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const min = A.r + B.r;
        if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
        const dist = Math.hypot(dx, dy) || 0.0001;
        if (dist >= min) continue;
        if (iter === 0) world.overlap = Math.max(world.overlap, min - dist);
        const nx = dx / dist;
        const ny = dy / dist;
        const ima = A.drag ? 0 : A.im;
        const imb = B.drag ? 0 : B.im;
        const sum = ima + imb;
        if (sum === 0) continue;
        const push = (min - dist) * 0.85;
        A.x -= nx * push * (ima / sum);
        A.y -= ny * push * (ima / sum);
        B.x += nx * push * (imb / sum);
        B.y += ny * push * (imb / sum);
        const rvx = B.vx - A.vx;
        const rvy = B.vy - A.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          const jn = (-(1 + e) * vn) / sum;
          A.vx -= jn * nx * ima; A.vy -= jn * ny * ima;
          B.vx += jn * nx * imb; B.vy += jn * ny * imb;
          const vt = rvx * -ny + rvy * nx;
          const spin = vt * 0.12;
          if (!A.drag) { A.vx += -ny * vt * 0.04 * (ima / sum); A.vy += nx * vt * 0.04 * (ima / sum); A.w += spin / A.r; }
          if (!B.drag) { B.vx -= -ny * vt * 0.04 * (imb / sum); B.vy -= nx * vt * 0.04 * (imb / sum); B.w += spin / B.r; }
        }
      }
    }
    for (const b of bodies) {
      if (b.held) continue;
      if (!b.in && b.y - b.r >= 0) b.in = true;
      const ex = b.box ? b.cw : b.r;
      const ey = b.box ? b.ch : b.r;
      if (b.x - ex < 0) { b.x = ex; if (b.vx < 0) b.vx = -b.vx * e; }
      if (b.x + ex > w) { b.x = w - ex; if (b.vx > 0) b.vx = -b.vx * e; }
      if (b.in && b.y - ey < 0) { b.y = ey; if (b.vy < 0) b.vy = -b.vy * e; }
      if (b.y + ey > floor) {
        b.y = floor - ey;
        if (b.vy > 0) b.vy = b.vy > 160 ? -b.vy * e : 0;
        if (!b.drag) {
          b.vx *= 1 - Math.min(1, 5 * dt);
          b.w += (b.vx / b.r - b.w) * Math.min(1, 10 * dt);
        }
      }
    }
  }
}

function settle(world: World) {
  for (let i = 0; i < 420; i += 1) stepWorld(world, 1 / 60);
  for (const b of world.bodies) { b.vx = 0; b.vy = 0; b.w = 0; }
}

export default function BreakTheLimits({
  text = 'BREAK THE LIMITS',
  ticketTitle = '001 / NO LIMITS',
  ticketRows = DEFAULT_ROWS,
  size = 64,
  bounciness = 50,
  trigger = 'hover',
  scrollLength = 160,
  dropSpeed = 100,
  ticketTilt = 15,
  ticketSize = 100,
  className,
}: BreakTheLimitsProps) {
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const letterRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const worldRef = useRef<World>({ bodies: [], w: 0, h: 0, bounce: bounciness, overlap: 0, gravity: GRAVITY * (dropSpeed / 100) });
  const dragRef = useRef<DragState | null>(null);
  const runningRef = useRef(false);
  const inViewRef = useRef(true);
  const rafRef = useRef(0);
  const lastRef = useRef(0);
  const calmRef = useRef(0);
  const zRef = useRef(1);
  const reducedRef = useRef(false);
  const releasedRef = useRef(0);
  const scrolledRef = useRef(false);
  const idleRef = useRef(0);
  const progressRef = useRef(0);
  const restRef = useRef(0);
  const orderRef = useRef<number[]>([]);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [fontTick, setFontTick] = useState(0);
  const [fit, setFit] = useState(0);
  const typeRef = useRef<HTMLDivElement>(null);

  const words = useMemo(
    () => (text || '').trim().split(/\s+/).filter(Boolean).slice(0, 12).map((w) => Array.from(w).slice(0, 24)),
    [text],
  );
  const total = words.reduce((n, w) => n + w.length, 0);
  const hasTicket = Boolean(ticketTitle) || (ticketRows || []).length > 0;
  const bodyCount = total + (hasTicket ? 1 : 0);
  const fs = (fit || 64) * (clamp(size, 30, 200) / 100);

  const paint = useCallback(() => {
    const { bodies } = worldRef.current;
    for (let i = 0; i < bodies.length; i += 1) {
      const el = letterRefs.current[i];
      const b = bodies[i];
      if (el && b) {
        el.style.transform = `translate3d(${(b.x - b.hw).toFixed(2)}px, ${(b.y - b.hh).toFixed(2)}px, 0) rotate(${b.a.toFixed(4)}rad)`;
      }
    }
  }, []);

  const tick = useCallback((t: number) => {
    const world = worldRef.current;
    const dt = Math.min((t - lastRef.current) / 1000 || 1 / 60, 0.1);
    lastRef.current = t;
    const drag = dragRef.current;
    const sub = Math.max(2, Math.ceil(dt / (1 / 120)));
    for (let s = 0; s < sub; s += 1) {
      if (drag) {
        const b = world.bodies[drag.index];
        if (b) {
          const ex = b.box ? b.cw : b.r;
          const ey = b.box ? b.ch : b.r;
          const tx = clamp(drag.tx - drag.offX, ex, world.w - ex);
          const ty = clamp(drag.ty - drag.offY, ey, world.h - FLOOR_PAD - ey);
          b.x += (tx - b.x) * 0.45;
          b.y += (ty - b.y) * 0.45;
          b.vx = drag.pvx;
          b.vy = drag.pvy;
          b.w *= 0.9;
        }
      }
      stepWorld(world, dt / sub);
    }
    paint();
    let energy = 0;
    for (const b of world.bodies) if (!b.held) energy = Math.max(energy, Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.w) * b.r * 0.3);
    calmRef.current = !drag && energy < 30 && world.overlap < 1.5 ? calmRef.current + 1 : 0;
    if (calmRef.current > 40 || !inViewRef.current) {
      for (const b of world.bodies) { if (!b.drag && !b.held && calmRef.current > 40) { b.vx = 0; b.vy = 0; b.w = 0; } }
      runningRef.current = false;
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [paint]);

  const wake = useCallback(() => {
    calmRef.current = 0;
    if (runningRef.current || !inViewRef.current) return;
    runningRef.current = true;
    lastRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  /* Letters fall one by one as the stage scrolls up the page. */
  const checkScroll = useCallback(() => {
    const el = stageRef.current;
    const world = worldRef.current;
    if (!el || reducedRef.current || !scrolledRef.current || releasedRef.current >= world.bodies.length) return;
    const p = clamp(progressRef.current, 0, 1);
    const target = Math.ceil(p * world.bodies.length);
    let any = false;
    while (releasedRef.current < target) {
      const b = world.bodies[orderRef.current[releasedRef.current]];
      releasedRef.current += 1;
      if (b && b.held) {
        b.held = false;
        b.vx = (Math.random() - 0.5) * 240;
        b.vy = 250;
        b.w = (Math.random() - 0.5) * 3;
        any = true;
      }
    }
    if (any) wake();
  }, [wake]);

  /* Whatever is still standing falls, one piece at a time. */
  const dropAll = useCallback(() => {
    if (reducedRef.current || releasedRef.current >= worldRef.current.bodies.length) return;
    window.clearInterval(restRef.current);
    restRef.current = window.setInterval(() => {
      const world = worldRef.current;
      if (releasedRef.current >= world.bodies.length) { window.clearInterval(restRef.current); return; }
      const b = world.bodies[orderRef.current[releasedRef.current]];
      releasedRef.current += 1;
      if (b && b.held) {
        b.held = false;
        b.vx = (Math.random() - 0.5) * 240;
        b.vy = 250;
        wake();
      }
    }, 45);
  }, [wake]);

  useEffect(() => {
    if (trigger !== 'scroll') return undefined;
    const onScroll = () => {
      scrolledRef.current = true;
      const root = rootRef.current;
      if (root) {
        const r = root.getBoundingClientRect();
        const travel = Math.max(1, r.height - (window.innerHeight || 800));
        progressRef.current = Math.max(progressRef.current, clamp(-r.top / (travel * 0.6), 0, 1));
      }
      window.clearInterval(restRef.current);
      window.clearTimeout(idleRef.current);
      checkScroll();
      if (!reducedRef.current) idleRef.current = window.setTimeout(dropAll, 450);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.clearTimeout(idleRef.current);
      window.clearInterval(restRef.current);
    };
  }, [trigger, checkScroll, dropAll]);

  /* Measure the stage, watch visibility, wait for the font. */
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    reducedRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ro = new ResizeObserver(() => {
      setBox((prev) => {
        const w = Math.round(el.clientWidth);
        const h = Math.round(el.clientHeight);
        return prev.w === w && prev.h === h ? prev : { w, h };
      });
    });
    ro.observe(el);
    const io = new IntersectionObserver(([entry]) => {
      inViewRef.current = entry.isIntersecting;
      if (entry.isIntersecting) wake();
    });
    io.observe(el);
    const bump = () => setFontTick((n) => n + 1);
    if (document.fonts) {
      document.fonts.ready.then(bump);
      document.fonts.addEventListener('loadingdone', bump);
    }
    return () => { if (document.fonts) document.fonts.removeEventListener('loadingdone', bump); ro.disconnect(); io.disconnect(); cancelAnimationFrame(rafRef.current); runningRef.current = false; };
  }, [wake]);

  /* Find the font size that makes the biggest word fill the stage. */
  useIsoLayoutEffect(() => {
    const type = typeRef.current;
    const stage = stageRef.current;
    if (!type || !stage || !box.w || !box.h) return;
    stage.removeAttribute('data-physics');
    letterRefs.current.forEach((el) => { if (el) { el.style.width = ''; el.style.height = ''; el.style.transform = ''; } });
    let maxW = 1;
    type.querySelectorAll('[data-word]').forEach((w) => { maxW = Math.max(maxW, w.getBoundingClientRect().width); });
    const cur = parseFloat(getComputedStyle(type).fontSize) || 64;
    const byWidth = (cur * box.w * 0.6) / maxW;
    const byHeight = (box.h * 0.94) / (Math.max(1, words.length) * 0.8);
    const next = Math.round(Math.min(byWidth, byHeight, 520));
    if (Math.abs(next - fit) > 1) setFit(next);
  }, [box.w, box.h, text, fontTick, size, fit, words.length]);

  /* Lay the letters out as a headline, then turn each one into a body at the same spot. */
  useIsoLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || !box.w || !box.h || !fit) return;
    const world = worldRef.current;
    stage.removeAttribute('data-physics');
    const els = letterRefs.current.slice(0, bodyCount);
    els.forEach((el) => { if (el) { el.style.width = ''; el.style.height = ''; el.style.transform = ''; } });
    const sr = stage.getBoundingClientRect();
    world.w = box.w;
    world.h = box.h;
    world.bounce = bounciness;
    world.bodies = els.map((el, i) => {
      const r = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: fs * 0.6, height: fs };
      const bw = Math.max(4, r.width);
      const bh = r.height;
      const isBox = i >= total;
      const rad = isBox ? Math.max(bw, bh) * 0.25 : Math.max(bw, bh * 0.8) * 0.54;
      return {
        x: r.left - sr.left + bw / 2, y: r.top - sr.top + bh / 2, vx: 0, vy: 0, a: 0, w: 0,
        r: isBox ? bh / 2 : rad, hw: bw / 2, hh: bh / 2,
        drag: false, held: true, in: true,
        box: isBox, cw: bw / 2, ch: bh / 2 + (isBox ? bw * 0.06 : 0), im: isBox ? 1 / (90 * 90) : 1 / (rad * rad),
      };
    });
    els.forEach((el, i) => {
      const b = world.bodies[i];
      if (el && b) { el.style.width = `${b.hw * 2}px`; el.style.height = `${b.hh * 2}px`; }
    });
    stage.setAttribute('data-physics', 'true');
    orderRef.current = world.bodies.map((_, i) => i).sort((a, b) => ((a * 7919) % 31) - ((b * 7919) % 31) || a - b);
    window.clearInterval(restRef.current);
    releasedRef.current = 0;
    progressRef.current = 0;
    paint();
    if (!reducedRef.current && trigger === 'load') {
      const timer = window.setTimeout(() => {
        world.bodies.forEach((b) => { b.held = false; b.w = (Math.random() - 0.5) * 2; });
        releasedRef.current = world.bodies.length;
        wake();
      }, 700);
      return () => window.clearTimeout(timer);
    }
    checkScroll();
    return undefined;
  }, [box.w, box.h, fs, fit, bodyCount, total, text, fontTick, trigger, ticketTitle, ticketRows, paint, wake, checkScroll]);

  useEffect(() => {
    const el = stageRef.current;
    if (trigger !== 'inView' || !el || !fit) return undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { dropAll(); io.disconnect(); }
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [trigger, dropAll, fit, box.w, box.h]);

  useEffect(() => { worldRef.current.bounce = bounciness; }, [bounciness]);
  useEffect(() => { worldRef.current.gravity = GRAVITY * (clamp(dropSpeed, 30, 300) / 100); }, [dropSpeed]);

  const localPoint = (e: ReactPointerEvent) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerEnter = () => {
    if (trigger === 'hover') dropAll();
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (trigger === 'click' || trigger === 'hover') dropAll();
    const world = worldRef.current;
    const p = localPoint(e);
    let hit = -1;
    for (let i = world.bodies.length - 1; i >= 0; i -= 1) {
      const b = world.bodies[i];
      if (b.held) continue;
      const inside = b.box
        ? Math.abs(p.x - b.x) <= b.cw && Math.abs(p.y - b.y) <= b.ch
        : Math.hypot(p.x - b.x, p.y - b.y) <= Math.max(b.r, b.hh * 0.8);
      if (inside) { hit = i; break; }
    }
    if (hit >= 0) {
      const b = world.bodies[hit];
      b.drag = true;
      b.w = 0;
      zRef.current += 1;
      const el = letterRefs.current[hit];
      if (el) el.style.zIndex = String(zRef.current);
      dragRef.current = {
        index: hit, pointerId: e.pointerId, offX: p.x - b.x, offY: p.y - b.y,
        tx: p.x, ty: p.y, pvx: 0, pvy: 0, lastT: performance.now(), lastX: p.x, lastY: p.y,
      };
      stageRef.current!.setPointerCapture(e.pointerId);
      stageRef.current!.dataset.grabbing = 'true';
    } else {
      for (const b of world.bodies) {
        if (b.held) continue;
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        const dist = Math.hypot(dx, dy);
        const fall = clamp(1 - dist / 340, 0, 1);
        if (fall > 0) {
          b.vy -= (520 + Math.random() * 380) * fall;
          b.vx += (dx / (dist || 1)) * 380 * fall;
          b.w += (Math.random() - 0.5) * 9 * fall;
        }
      }
    }
    wake();
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const p = localPoint(e);
    const now = performance.now();
    const dt = Math.max(8, now - d.lastT) / 1000;
    d.pvx = d.pvx * 0.5 + clamp((p.x - d.lastX) / dt, -2600, 2600) * 0.5;
    d.pvy = d.pvy * 0.5 + clamp((p.y - d.lastY) / dt, -2600, 2600) * 0.5;
    d.lastT = now; d.lastX = p.x; d.lastY = p.y;
    d.tx = p.x; d.ty = p.y;
  };

  const release = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const b = worldRef.current.bodies[d.index];
    if (b) {
      const idle = performance.now() - d.lastT > 90;
      b.drag = false;
      b.vx = idle ? 0 : d.pvx;
      b.vy = idle ? 0 : d.pvy;
      b.w = clamp(b.vx / 900, -6, 6);
    }
    dragRef.current = null;
    delete stageRef.current!.dataset.grabbing;
    wake();
  };

  const rootClass = [styles.root, className].filter(Boolean).join(' ');
  let idx = -1;

  return (
    <section
      ref={rootRef}
      className={rootClass}
      aria-label={text}
      role="img"
      style={trigger === 'scroll' ? { minBlockSize: `${100 + clamp(scrollLength, 0, 600)}svh` } : undefined}
    >
      <div
        ref={stageRef}
        className={styles.stage}
        onPointerEnter={onPointerEnter}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div ref={typeRef} className={styles.type} aria-hidden="true" style={{ fontSize: fs }}>
          {words.map((word, wi) => (
            <span key={`${wi}-${word.join('')}`} data-word className={styles.word}>
              {word.map((ch, ci) => {
                idx += 1;
                const i = idx;
                return (
                  <span key={ci} ref={(el) => { letterRefs.current[i] = el; }} className={styles.letter}>{ch}</span>
                );
              })}
            </span>
          ))}
        </div>
        {hasTicket && (
          <aside
            ref={(el) => { letterRefs.current[total] = el; }}
            className={styles.ticket}
            style={{ '--tilt': `${clamp(ticketTilt, -90, 90)}deg`, '--scale': clamp(ticketSize, 40, 200) / 100 } as CSSProperties}
          >
            <div className={styles.ticketCard}>
            {ticketTitle && <p className={styles.ticketTitle}>{ticketTitle}</p>}
            <dl className={styles.ticketRows}>
              {(ticketRows || []).map((row, i) => (
                <div key={i} className={styles.ticketRow}>
                  <dt className={styles.ticketLabel}>{row.label}:</dt>
                  <dd className={styles.ticketValue}>{row.value}</dd>
                </div>
              ))}
            </dl>
            </div>
          </aside>
        )}
      </div>
    </section>
  );
}
