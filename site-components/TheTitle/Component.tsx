import { useEffect, useRef, useState } from 'react';
import styles from './Component.module.css';

export interface ExtrudedWordProps {
  /** The word or short line shown */
  text?: string;
  /** Letter size, 10 to 100 (the word shrinks to fit when it would not fit) */
  textSize?: number;
  /** How strong the trail is: how far the outline copies stretch out while the word moves, 0 (none) to 100 */
  intensity?: number;
  /** How many outline copies make up the trail, 4 to 60 */
  copies?: number;
  /** How smoothly the word follows the cursor, 0 (snaps to it) to 100 (slow, soft glide) */
  easing?: number;
  /** How much the word overshoots and settles back, 0 (none) to 100 (bouncy) */
  bounce?: number;
  /** How much the word slants in the direction it moves, 0 (none) to 100 */
  skew?: number;
  /** How far the word turns in 3D to look at the cursor while it moves, 0 (stays flat) to 100 */
  turn?: number;
  /** How deep the 3D letters get while the word turns, 0 (flat) to 100 */
  depth?: number;
  /** How much soft glow follows the cursor, 0 (none) to 100 (big and bright) */
  glow?: number;
  className?: string;
}

const HISTORY_MS = 900;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const num = (v: number | undefined, d: number) => (Number.isFinite(v as number) ? (v as number) : d);

interface Sample {
  t: number;
  x: number;
  y: number;
}

export default function ExtrudedWord({
  text = 'WOW',
  textSize = 100,
  intensity = 30,
  copies = 26,
  easing = 68,
  bounce = 12,
  skew = 28,
  turn = 50,
  depth = 75,
  glow: glowAmount = 60,
  className,
}: ExtrudedWordProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const wordRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLHeadingElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const layerRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [reduced, setReduced] = useState(false);

  const shown = text.trim() || 'WOW';
  const size = clamp(num(textSize, 100), 10, 100);
  const strength = clamp(num(intensity, 30), 0, 100) / 100;
  const count = Math.round(clamp(num(copies, 26), 4, 60));
  const ease = clamp(num(easing, 68), 0, 100) / 100;
  const spring = clamp(num(bounce, 12), 0, 100) / 100;
  const slant = clamp(num(skew, 28), 0, 100) / 100;
  const turnAmt = clamp(num(turn, 50), 0, 100) / 100;
  const deep3d = clamp(num(depth, 75), 0, 100) / 100;
  const glowLevel = clamp(num(glowAmount, 60), 0, 100) / 100;

  /* letter size: the setting, capped so the longest word always fits the width */
  const widthOf = (w: string) =>
    [...w].reduce((sum, ch) => sum + (/[WM]/.test(ch) ? 0.98 : /[A-Z]/.test(ch) ? 0.76 : /[a-z]/.test(ch) ? 0.58 : 0.45), 0);
  const longest = shown.split(/[\s-]+/).reduce((m, w) => Math.max(m, widthOf(w)), 0.5);
  const fit = 86 / longest;
  const fontSize = `${Math.min(size * 0.8, fit).toFixed(2)}cqi`;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const word = wordRef.current;
    const face = faceRef.current;
    const tiltEl = tiltRef.current;
    if (!root || !word || !face || !tiltEl) return;
    const layers = layerRefs.current.slice(0, count);

    /*
     * The outline copies copy the word's own look, so whatever font, size, weight,
     * spacing or colour is set on the word in the editor, the trail matches it.
     */
    let lastLook = '';
    const syncLook = () => {
      const cs = getComputedStyle(face);
      const look = [cs.fontFamily, cs.fontWeight, cs.fontStyle, cs.fontSize, cs.lineHeight, cs.letterSpacing, cs.textTransform, cs.color].join('|');
      if (look === lastLook) return;
      lastLook = look;
      for (const el of layers) {
        if (!el) continue;
        el.style.fontFamily = cs.fontFamily;
        el.style.fontWeight = cs.fontWeight;
        el.style.fontStyle = cs.fontStyle;
        el.style.fontSize = cs.fontSize;
        el.style.lineHeight = cs.lineHeight;
        el.style.letterSpacing = cs.letterSpacing;
        el.style.textTransform = cs.textTransform;
        el.style.webkitTextStrokeColor = cs.color;
      }
    };
    syncLook();

    if (reduced) {
      /* still: a short fixed trail down and to the right shows the depth */
      word.style.transform = '';
      tiltEl.style.transform = `perspective(9em) rotateX(${(8 * turnAmt).toFixed(2)}deg) rotateY(${(-14 * turnAmt).toFixed(2)}deg)`;
      layers.forEach((el, i) => {
        if (el) el.style.transform = `translate3d(0, 0, ${(-((i + 1) / count) * 0.45 * deep3d - (i + 1) * 0.0004).toFixed(4)}em)`;
      });
      return;
    }

    /*
     * The word sticks to the pointer: it chases it on a spring, kept inside the
     * frame, and slants in the direction it travels. The outline copies behind it
     * trail along the path it just travelled, so they stream out while it moves
     * and fold back in behind the letters as it comes to rest.
     */
    const pos = { x: 0, y: 0 };
    const vel = { x: 0, y: 0 };
    const tilt = { x: 0, v: 0 };
    /* 3D turn toward the cursor, on its own spring */
    const rot = { x: 0, y: 0, vx: 0, vy: 0 };
    const maxTurn = 48 * turnAmt;
    const target = { x: 0, y: 0 };
    const glow = { x: 0.5, y: 0.5, o: 0, to: 0 };
    let history: Sample[] = [];
    let raf = 0;
    let last = 0;
    let visible = true;

    /* easing: stiffer spring = snappier; bounce: less damping = more overshoot */
    const stiff = 320 - ease * 285;
    const damp = 2 * Math.sqrt(stiff) * (1 - spring * 0.6);
    const trailMs = strength * 520;
    const maxSkew = slant * 18;

    /* how far the word may travel from the centre, in pixels */
    const room = () => {
      const r = root.getBoundingClientRect();
      width = r.width || 1;
      reach = {
        x: Math.max(0, (r.width - word.offsetWidth) / 2 - r.width * 0.02),
        y: Math.max(r.width * 0.04, (r.height - word.offsetHeight) / 2 - r.width * 0.015),
      };
      return reach;
    };

    const sampleAt = (t: number) => {
      for (let i = history.length - 1; i > 0; i--) {
        const a = history[i - 1];
        const b = history[i];
        if (a.t <= t) {
          const k = b.t === a.t ? 0 : clamp((t - a.t) / (b.t - a.t), 0, 1);
          return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
        }
      }
      return history.length ? history[0] : pos;
    };

    const render = (now: number) => {
      const fontPx = parseFloat(getComputedStyle(face).fontSize) || 100;
      const maxTrail = fontPx * 2 * strength;
      word.style.transform = `translate3d(${pos.x.toFixed(2)}px, ${pos.y.toFixed(2)}px, 0) skewX(${tilt.x.toFixed(3)}deg)`;
      tiltEl.style.transform = `perspective(9em) rotateX(${rot.x.toFixed(3)}deg) rotateY(${rot.y.toFixed(3)}deg)`;
      /* the letters only grow deep while the word is turned, and flatten as it settles */
      const open = maxTurn > 0 ? clamp((Math.abs(rot.x) + Math.abs(rot.y)) / (maxTurn * 0.55), 0, 1) : 0;
      const zDepth = fontPx * 0.55 * deep3d * open;
      for (let i = 0; i < layers.length; i++) {
        const el = layers[i];
        if (!el) continue;
        const f = (i + 1) / count;
        const p = sampleAt(now - f * trailMs);
        let dx = p.x - pos.x;
        let dy = p.y - pos.y;
        /* keep the trail within reach so the word stays readable */
        const cap = maxTrail * f;
        const len = Math.hypot(dx, dy);
        if (len > cap) {
          dx *= cap / len;
          dy *= cap / len;
        }
        const z = -(f * zDepth + (i + 1) * 0.03);
        el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, ${z.toFixed(2)}px)`;
      }
      const g = glowRef.current;
      if (g) {
        g.style.setProperty('--gx', `${(glow.x * 100).toFixed(2)}%`);
        g.style.setProperty('--gy', `${(glow.y * 100).toFixed(2)}%`);
        g.style.opacity = (glow.o * Math.pow(glowLevel, 0.8)).toFixed(3);
      }
    };

    /* the face turns toward the cursor, as far as the word still has to go to reach it */
    let width = 1;
    let reach = { x: 0, y: 0 };
    const turnGoal = () => {
      /* aim at the point the word can actually reach, so it turns back flat once it gets there */
      const tx = clamp(target.x, -reach.x, reach.x);
      const ty = clamp(target.y, -reach.y, reach.y);
      return {
        x: clamp((-(ty - pos.y) / width) * 420 * turnAmt, -maxTurn, maxTurn),
        y: clamp(((tx - pos.x) / width) * 420 * turnAmt, -maxTurn, maxTurn),
      };
    };

    const advance = (s: number, lim: { x: number; y: number }) => {
      const tx = clamp(target.x, -lim.x, lim.x);
      const ty = clamp(target.y, -lim.y, lim.y);
      vel.x += ((tx - pos.x) * stiff - vel.x * damp) * s;
      vel.y += ((ty - pos.y) * stiff - vel.y * damp) * s;
      pos.x += vel.x * s;
      pos.y += vel.y * s;
      /* skew: leans into the sideways motion on its own soft spring */
      const goal = clamp(-vel.x * 0.025 * slant, -maxSkew, maxSkew);
      tilt.v += ((goal - tilt.x) * 220 - tilt.v * 20) * s;
      tilt.x += tilt.v * s;
      const g3 = turnGoal();
      rot.vx += ((g3.x - rot.x) * 200 - rot.vx * 17) * s;
      rot.vy += ((g3.y - rot.y) * 200 - rot.vy * 17) * s;
      rot.x += rot.vx * s;
      rot.y += rot.vy * s;
    };

    const tick = (now: number) => {
      const dt = last ? Math.min(64, now - last) : 16;
      last = now;
      const lim = room();
      let left = dt / 1000;
      while (left > 0) {
        const s = Math.min(left, 1 / 120);
        advance(s, lim);
        left -= s;
      }
      history.push({ t: now, x: pos.x, y: pos.y });
      while (history.length > 2 && history[1].t < now - HISTORY_MS) history.shift();
      glow.o += (glow.to - glow.o) * (1 - Math.pow(0.9, dt / 16.7));
      render(now);

      const tail = history[0];
      const still =
        Math.abs(vel.x) + Math.abs(vel.y) < 2 &&
        Math.abs(clamp(target.x, -lim.x, lim.x) - pos.x) + Math.abs(clamp(target.y, -lim.y, lim.y) - pos.y) < 0.5 &&
        Math.abs(tilt.x) + Math.abs(tilt.v) < 0.02 &&
        Math.abs(turnGoal().x - rot.x) + Math.abs(turnGoal().y - rot.y) + Math.abs(rot.vx) + Math.abs(rot.vy) < 0.05 &&
        now - tail.t > trailMs &&
        Math.abs(tail.x - pos.x) + Math.abs(tail.y - pos.y) < 0.3 &&
        Math.abs(glow.to - glow.o) < 0.002;
      if (still) {
        vel.x = 0;
        vel.y = 0;
        tilt.x = 0;
        tilt.v = 0;
        render(now);
      }
      raf = still || !visible ? 0 : requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!raf && visible) {
        syncLook();
        last = 0;
        history = [{ t: performance.now(), x: pos.x, y: pos.y }];
        raf = requestAnimationFrame(tick);
      }
    };

    const onMove = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      /* the word's centre goes to the pointer, anywhere on the page, kept in the frame */
      target.x = e.clientX - (r.left + r.width / 2);
      target.y = e.clientY - (r.top + r.height / 2);
      /* the glow layer reaches 30% past the top and bottom of the frame */
      glow.x = (e.clientX - r.left) / r.width;
      glow.y = (e.clientY - r.top + r.height * 0.3) / (r.height * 1.6);
      glow.to = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? 1 : 0;
      kick();
    };
    const onLeave = () => {
      glow.to = 0;
      kick();
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) kick();
    });
    io.observe(root);

    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    render(performance.now());
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, [reduced, strength, count, ease, spring, slant, turnAmt, deep3d, shown, fontSize, glowLevel]);

  const layerEls = [];
  for (let i = count - 1; i >= 0; i--) {
    const t = (i + 1) / count;
    layerEls.push(
      <span
        key={i}
        ref={(el) => {
          layerRefs.current[i] = el;
        }}
        className={styles.layer}
        aria-hidden="true"
        style={{ opacity: Number((1 - t * 0.6).toFixed(3)) }}
      >
        {shown}
      </span>,
    );
  }

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')}>
      {glowLevel > 0 ? (
        <div
          ref={glowRef}
          className={styles.glow}
          aria-hidden="true"
          style={{ ['--glow-size' as string]: `${(26 + glowLevel * 44).toFixed(1)}cqi` }}
        />
      ) : null}
      <div className={styles.stage}>
        <div ref={wordRef} className={styles.word} style={{ fontSize }}>
          <div ref={tiltRef} className={styles.tilt}>
            {strength > 0 || deep3d > 0 ? layerEls : null}
            <h2 ref={faceRef} className={styles.face}>
              {shown}
            </h2>
          </div>
        </div>
      </div>
    </div>
  );
}
