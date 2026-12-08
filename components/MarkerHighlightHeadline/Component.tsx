import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import styles from './Component.module.css';

export type MarkStyle = 'highlight' | 'underline' | 'circle' | 'arrow';

export interface MarkerHighlightHeadlineProps {
  headline?: string;
  markStyle?: MarkStyle;
  kicker?: string;
  badge?: string;
  caption?: string;
  className?: string;
}

type Segment = { text: string; mark: number };
type Stroke = { d: string; width: number; delay: number; duration: number; pass: number };

const STAGGER = 0.2;
const START = 0.15;

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function split(headline: string): Segment[] {
  const out: Segment[] = [];
  let mark = 0;
  headline.split(/\*([^*]+)\*/).forEach((text, i) => {
    if (!text) return;
    out.push(i % 2 ? { text, mark: mark++ } : { text, mark: -1 });
  });
  return out;
}

function seeded(seed: number) {
  let s = seed * 2654435761;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n: number) => n.toFixed(1);

function smooth(pts: [number, number][]) {
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [mx, my] = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
    d += ` Q${f(pts[i][0])} ${f(pts[i][1])} ${f(mx)} ${f(my)}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L${f(last[0])} ${f(last[1])}`;
}

/* One thick neon marker stroke: a wobbly pull from left to right with uneven pressure. */
function scribblePath(x: number, y: number, w: number, h: number, rnd: () => number) {
  const left = x - h * (0.04 + rnd() * 0.1);
  const right = x + w + h * (0.04 + rnd() * 0.12);
  const tilt = (rnd() - 0.5) * h * 0.12;
  const j = () => (rnd() - 0.5) * h * 0.07;
  const mid = y + h * 0.62;
  const pts: [number, number][] = [];
  const steps = 5;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([left + (right - left) * t, mid + tilt * (0.5 - t) * 2 + j() + Math.sin(t * 3.2 + rnd()) * h * 0.02]);
  }
  return smooth(pts);
}

/* Heavy black dry-brush bars under the word: a fat one, then a shorter one stacked below. */
function underlinePasses(x: number, y: number, w: number, h: number, rnd: () => number) {
  const tilt = (rnd() - 0.5) * h * 0.07;
  const line = (yy: number, from: number, to: number) =>
    `M${f(x + from)} ${f(yy + tilt)} Q${f(x + (from + to) / 2)} ${f(yy + (rnd() - 0.5) * h * 0.06)} ${f(x + to)} ${f(yy - tilt)}`;
  return [
    { d: line(y + h * 0.92, -h * 0.12, w + h * 0.16), width: h * 0.17 },
    { d: line(y + h * 1.06, w * (0.12 + rnd() * 0.12), w * 0.94), width: h * 0.1 },
  ];
}

/* Big loose lime loops that overshoot the word, like a marker going round it twice. */
function loopPath(x: number, y: number, w: number, h: number, rnd: () => number, grow: number) {
  const cx = x + w / 2 + (rnd() - 0.5) * h * 0.1;
  const cy = y + h * 0.54;
  const rx = w / 2 + h * (0.34 + grow);
  const ry = h * (0.62 + grow * 0.8);
  const tilt = (rnd() - 0.5) * 0.12;
  const start = Math.PI * (0.8 + rnd() * 0.3);
  const turn = Math.PI * 2 * 1.35;
  const steps = 36;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start + turn * t;
    const drift = 1 + (t - 0.5) * 0.16 + Math.sin(t * 7 + rnd()) * 0.02;
    const px = Math.cos(a) * rx * drift;
    const py = Math.sin(a) * ry * drift;
    pts.push([cx + px - py * tilt, cy + py + px * tilt]);
  }
  return smooth(pts);
}

/* Heavy black brush arrow aiming at the word from below-right: one shaft and two head strokes. */
function arrowStrokes(x: number, y: number, w: number, h: number, rnd: () => number) {
  const len = h * (1.25 + rnd() * 0.2);
  const ang = Math.PI * (0.2 + rnd() * 0.06);
  const tipX = x + w * 0.92;
  const tipY = y + h * 0.98;
  const tailX = tipX + Math.cos(ang) * len;
  const tailY = tipY + Math.sin(ang) * len;
  const bend = (rnd() - 0.5) * h * 0.18;
  const head = (side: number) => {
    const a = ang + side * (0.5 + rnd() * 0.12);
    const l = len * (0.38 + rnd() * 0.08);
    return `M${f(tipX - h * 0.02)} ${f(tipY - h * 0.02)} L${f(tipX + Math.cos(a) * l)} ${f(tipY + Math.sin(a) * l)}`;
  };
  return [
    { d: `M${f(tailX)} ${f(tailY)} Q${f((tipX + tailX) / 2 + bend)} ${f((tipY + tailY) / 2 - bend)} ${f(tipX)} ${f(tipY)}`, width: h * 0.1 },
    { d: head(-1), width: h * 0.085 },
    { d: head(1), width: h * 0.085 },
  ];
}

export default function MarkerHighlightHeadline({
  headline = 'Good work is *honest*, useful and *quietly unforgettable*.',
  markStyle = 'highlight',
  kicker = 'Studio notes',
  badge = 'S2',
  caption = 'Marker lines, loops and arrows for the words that matter.',
  className,
}: MarkerHighlightHeadlineProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const brushId = `mh-brush-${uid}`;
  const stageRef = useRef<HTMLDivElement>(null);
  const markRefs = useRef<(HTMLElement | null)[]>([]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [drawn, setDrawn] = useState(false);
  const [canHover, setCanHover] = useState(false);

  const segments = useMemo(() => split(headline), [headline]);

  const measure = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const origin = stage.getBoundingClientRect();
    const next: Stroke[] = [];
    let order = 0;
    markRefs.current.forEach((el, mark) => {
      if (!el) return;
      Array.from(el.getClientRects())
        .filter((r) => r.width > 2)
        .forEach((r, line) => {
          const x = r.left - origin.left;
          const y = r.top - origin.top;
          const rnd = seeded(mark * 31 + line * 7 + 1);
          const delay = START + order * STAGGER;
          const duration = Math.min(1.1, 0.5 + r.width / 900);
          order++;
          if (markStyle === 'underline') {
            underlinePasses(x, y, r.width, r.height, rnd).forEach((p, pass) =>
              next.push({ ...p, delay: delay + pass * duration * 0.5, duration: duration * (pass ? 0.6 : 1), pass }),
            );
          } else if (markStyle === 'arrow') {
            arrowStrokes(x, y, r.width, r.height, rnd).forEach((p, pass) =>
              next.push({ ...p, delay: delay + (pass ? 0.35 + pass * 0.12 : 0), duration: pass ? 0.22 : 0.45, pass }),
            );
          } else if (markStyle === 'circle') {
            [0, 0.07].forEach((grow, pass) =>
              next.push({
                d: loopPath(x, y, r.width, r.height, rnd, grow),
                width: r.height * 0.07,
                delay: delay + pass * 0.3,
                duration: duration + 0.5,
                pass,
              }),
            );
          } else {
            next.push({ d: scribblePath(x, y, r.width, r.height, rnd), width: r.height * 0.46, delay, duration, pass: 0 });
          }
        });
    });
    setBox({ w: origin.width, h: origin.height });
    setStrokes(next);
  }, [markStyle]);

  useIsoLayoutEffect(() => {
    markRefs.current.length = segments.length;
    measure();
  }, [segments, measure]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(stage);
    document.fonts?.ready.then(measure).catch(() => undefined);
    return () => ro.disconnect();
  }, [measure]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDrawn(true);
      return;
    }
    if (window.matchMedia('(hover: hover)').matches) {
      setCanHover(true);
      return;
    }
    // Touch screens have no hover: draw once when the headline scrolls into view.
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setDrawn(true);
        io.disconnect();
      },
      { threshold: 0.45 },
    );
    io.observe(stage);
    return () => io.disconnect();
  }, []);

  const isBlack = markStyle === 'underline' || markStyle === 'arrow';
  const strokeClass = isBlack ? styles.pen : styles.brush;

  return (
    <div
      className={[styles.root, className].filter(Boolean).join(' ')}
      onMouseEnter={canHover ? () => setDrawn(true) : undefined}
      onMouseLeave={canHover ? () => setDrawn(false) : undefined}
    >
      <div className={styles.inner}>
        {kicker && <p className={styles.kicker}>{kicker}</p>}
        <div ref={stageRef} className={styles.stage}>
          <svg
            className={styles.ink}
            width={box.w}
            height={box.h}
            viewBox={`0 0 ${box.w || 1} ${box.h || 1}`}
            aria-hidden="true"
            focusable="false"
            data-drawn={drawn ? '' : undefined}
          >
            <defs>
              <filter id={brushId} filterUnits="userSpaceOnUse" x={-80} y={-80} width={box.w + 160} height={box.h + 160}>
                <feTurbulence type="fractalNoise" baseFrequency="0.012 0.42" numOctaves="2" seed="7" result="streaks" />
                <feColorMatrix
                  in="streaks"
                  type="matrix"
                  values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.2 1.4"
                  result="streakAlpha"
                />
                <feComposite in="SourceGraphic" in2="streakAlpha" operator="in" result="streaked" />
                <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="3" result="edge" />
                <feDisplacementMap in="streaked" in2="edge" scale="5" xChannelSelector="R" yChannelSelector="G" />
              </filter>
              <filter id={`${brushId}-m`} filterUnits="userSpaceOnUse" x={-80} y={-80} width={box.w + 160} height={box.h + 160}>
                <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="5" result="wobble" />
                <feDisplacementMap in="SourceGraphic" in2="wobble" scale="8" xChannelSelector="R" yChannelSelector="G" result="rough" />
                <feTurbulence type="fractalNoise" baseFrequency="0.008 0.45" numOctaves="2" seed="11" result="ink" />
                <feColorMatrix in="ink" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.55 0 0 0 0.6" result="inkAlpha" />
                <feComposite in="rough" in2="inkAlpha" operator="in" />
              </filter>
            </defs>
            {strokes.map((s, i) => (
              <path
                key={i}
                className={[strokeClass, isBlack ? styles.lime : '', markStyle === 'highlight' ? styles.flat : '', s.pass ? styles.secondPass : ''].filter(Boolean).join(' ')}
                d={s.d}
                pathLength={1}
                filter={isBlack ? `url(#${brushId})` : markStyle === 'highlight' ? `url(#${brushId}-m)` : undefined}
                style={
                  {
                    strokeWidth: s.width,
                    '--mh-delay': `${s.delay}s`,
                    '--mh-duration': `${s.duration}s`,
                  } as CSSProperties
                }
              />
            ))}
          </svg>
          <h2 className={styles.headline}>
            {segments.map((seg, i) =>
              seg.mark < 0 ? (
                <span key={i} className={styles.text}>
                  {seg.text}
                </span>
              ) : (
                <mark
                  key={i}
                  ref={(el) => {
                    markRefs.current[seg.mark] = el;
                  }}
                  className={styles.mark}
                >
                  {seg.text}
                </mark>
              ),
            )}
            {badge && (
              <span className={styles.badge}>
                <span className={styles.badgeText}>{Array.from(badge).slice(0, 2).join('')}</span>
              </span>
            )}
          </h2>
        </div>
        {caption && <p className={styles.caption}>{caption}</p>}
      </div>
    </div>
  );
}
