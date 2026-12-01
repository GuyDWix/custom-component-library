import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import styles from './Component.module.css';

/** One line of small type that rides a cut edge. */
export interface SplitWordCaption {
  /** The line of small type. */
  text: string;
  /** Which end of the cut edge it sits at. */
  side?: 'left' | 'right';
}

export interface SplitWordRevealProps {
  /** The single word that gets cut in half. Shown in capitals. */
  word?: string;
  /** What appears inside the opening band. */
  revealMode?: 'image' | 'word';
  /** The word shown inside the band when the band reveals a word. */
  secondWord?: string;
  /** Photograph revealed inside the band. */
  image?: string;
  /** Description of the photograph for screen readers. */
  imageAlt?: string;
  /** How the photograph is toned. */
  imageTreatment?: 'natural' | 'muted' | 'grayscale';
  /** Small lines that ride the upper cut edge. */
  topCaptions?: SplitWordCaption[];
  /** Small lines that ride the lower cut edge. */
  bottomCaptions?: SplitWordCaption[];
  /** One quiet line along the bottom of the frame. */
  footnote?: string;
  /** How far apart the two halves finish. */
  gapSize?: 'small' | 'medium' | 'large';
  /** Whether the band is as wide as the word or as wide as the frame. */
  bandWidth?: 'word' | 'full';
  /** How much the halves overshoot before they settle. */
  overshoot?: 'none' | 'subtle' | 'springy';
  /** Draw the accent hairline along the cut before it opens. */
  showCutLine?: boolean;
  /** What drives the cut: hovering it, the visitor's scroll, or coming into view. */
  trigger?: 'hover' | 'scroll' | 'view';
  /** How long the opening takes when it is not following the scrollbar. */
  speed?: 'slow' | 'medium' | 'fast';
  /** How closely the opening follows the scrollbar when it opens on scroll. */
  glide?: 'locked' | 'soft' | 'loose';
  className?: string;
}

const DEFAULT_TOP: SplitWordCaption[] = [
  { text: '(01) Site', side: 'left' },
  { text: 'Elev. 412 m', side: 'right' },
];

const DEFAULT_BOTTOM: SplitWordCaption[] = [
  { text: 'Hardanger', side: 'left' },
  { text: 'Fig. 05 / 12', side: 'right' },
];

const DEFAULT_IMAGE =
  'https://images.unsplash.com/photo-1541972621150-b7a509e9c114?w=2000&h=760&fit=crop&q=80';

const GAP_K = { small: 0.5, medium: 0.72, large: 0.9 };
const OVER_K = { none: 0, subtle: 1, springy: 2.2 };
const GLIDE = { locked: 1, soft: 0.12, loose: 0.08 };
const SPEED = { slow: 2400, medium: 1600, fast: 1050 };
/* Answering a pointer has to feel instant, so hover runs on its own, much
   shorter clock rather than the scrubbed timing. */
const HOVER_MS = { slow: 1250, medium: 820, fast: 520 };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeSoft = (t: number) => Math.sin((t * Math.PI) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const backOut = (t: number, s: number) => {
  const c = 1.70158 * s;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};

interface Metrics {
  w: number;
  w2: number;
  base: number;
  cap: number;
}

export default function SplitWordReveal({
  word = 'Horizon',
  revealMode = 'image',
  secondWord = 'Line',
  image = DEFAULT_IMAGE,
  imageAlt = 'Layered blue mountain ridges fading into haze under a pale sky',
  imageTreatment = 'natural',
  topCaptions = DEFAULT_TOP,
  bottomCaptions = DEFAULT_BOTTOM,
  footnote = 'A house set between two lines of the landscape',
  gapSize = 'medium',
  bandWidth = 'word',
  overshoot = 'subtle',
  showCutLine = true,
  trigger = 'hover',
  speed = 'medium',
  glide = 'soft',
  className,
}: SplitWordRevealProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const headingId = `swr-h-${uid}`;
  const footId = `swr-f-${uid}`;

  const cut = String(word || '').trim().toUpperCase() || 'HORIZON';
  const inner = String(secondWord || '').trim().toUpperCase() || 'LINE';
  const src = String(image || '').trim();
  const note = String(footnote || '');

  const gapK = GAP_K[gapSize] ?? GAP_K.medium;
  const overK = OVER_K[overshoot] ?? OVER_K.subtle;
  const smoothing = GLIDE[glide] ?? GLIDE.soft;
  const duration = SPEED[speed] ?? SPEED.medium;
  const hoverMs = HOVER_MS[speed] ?? HOVER_MS.medium;
  const fullBand = bandWidth === 'full';

  const rootRef = useRef<HTMLElement | null>(null);
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const capTopRef = useRef<HTMLDivElement | null>(null);
  const capBotRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const measure2Ref = useRef<HTMLSpanElement | null>(null);
  const rafRef = useRef(0);
  const targetRef = useRef(0);
  const currentRef = useRef(0);
  const viewportRef = useRef(0);
  const playedRef = useRef(false);

  const [progress, setProgress] = useState(0);
  const wasClosingRef = useRef(false);
  const closeCapRef = useRef(Infinity);
  const lastOpenedRef = useRef(0);
  const [width, setWidth] = useState(1200);
  const [sceneH, setSceneH] = useState(600);
  const [capBox, setCapBox] = useState({ top: 0, bottom: 0 });
  const [reduceMotion, setReduceMotion] = useState(false);
  const [hoverCapable, setHoverCapable] = useState(true);
  const [pointerOver, setPointerOver] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inView, setInView] = useState(false);
  const [wellInView, setWellInView] = useState(false);
  const [entered, setEntered] = useState(false);
  const [imageOk, setImageOk] = useState(true);
  const [fontTick, setFontTick] = useState(0);
  const [m, setM] = useState<Metrics>({
    w: Math.max(1, cut.length) * 0.62,
    w2: Math.max(1, inner.length) * 0.62,
    base: 0.86,
    cap: 0.72,
  });

  useEffect(() => setImageOk(true), [src]);

  /* ------------------------- reduced motion ------------------------- */
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduceMotion(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  /* --- can this device hover at all? a phone falls back to on-view --- */
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(hover: hover)');
    const apply = () => setHoverCapable(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  /* ----------- entrance, on mount only so it cannot stall ----------- */
  useEffect(() => {
    const t = setTimeout(() => setEntered(true), 40);
    return () => clearTimeout(t);
  }, []);

  /* ------------- nudge the measurement once the face lands ---------- */
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return undefined;
    let alive = true;
    document.fonts
      .load('600 100px "Archivo"', cut + inner)
      .then(() => {
        if (alive) setFontTick((t) => t + 1);
      })
      .catch(() => undefined);
    const t1 = setTimeout(() => {
      if (alive) setFontTick((t) => t + 1);
    }, 900);
    const t2 = setTimeout(() => {
      if (alive) setFontTick((t) => t + 1);
    }, 2400);
    return () => {
      alive = false;
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [cut, inner]);

  /* ------ real font metrics: the cut has to land on the capitals ----- */
  useEffect(() => {
    const el = measureRef.current;
    const el2 = measure2Ref.current;
    if (!el || typeof document === 'undefined') return;
    let base = 0.86;
    let cap = 0.72;
    try {
      const ctx = document.createElement('canvas').getContext('2d');
      if (ctx) {
        ctx.font = '600 100px "Archivo", "Helvetica Neue", Arial, sans-serif';
        const h = ctx.measureText('H');
        const fa = (h.fontBoundingBoxAscent || 96) / 100;
        const fd = (h.fontBoundingBoxDescent || 24) / 100;
        base = (1 - (fa + fd)) / 2 + fa;
        cap = (h.actualBoundingBoxAscent || 72) / 100;
      }
    } catch {
      /* keep the defaults */
    }
    const w = el.getBoundingClientRect().width / 100;
    const w2 = el2 ? el2.getBoundingClientRect().width / 100 : 1;
    setM((prev) =>
      prev.w === w && prev.w2 === w2 && prev.base === base && prev.cap === cap
        ? prev
        : { w, w2, base, cap },
    );
  }, [cut, inner, fontTick]);

  /* ------------------------ size to container ----------------------- */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined') return undefined;
    const measure = () => {
      const w = root.clientWidth || 1200;
      setWidth((prev) => (prev === w ? prev : w));
      const scene = sceneRef.current;
      if (scene) {
        const h = scene.clientHeight || 600;
        setSceneH((prev) => (prev === h ? prev : h));
      }
      const ct = capTopRef.current ? capTopRef.current.offsetHeight : 0;
      const cb = capBotRef.current ? capBotRef.current.offsetHeight : 0;
      setCapBox((prev) => (prev.top === ct && prev.bottom === cb ? prev : { top: ct, bottom: cb }));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) {
      ro.observe(root);
      if (sceneRef.current) ro.observe(sceneRef.current);
      if (capTopRef.current) ro.observe(capTopRef.current);
      if (capBotRef.current) ro.observe(capBotRef.current);
    }
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      if (ro) ro.disconnect();
    };
  }, []);

  /* Stops all work off-screen, and is also where the height of the scrolling
     area comes from: the observer reports it, so nothing reads the viewport. */
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    /* No root margin: rootBounds must be the true scrolling area, since the
       scroll driver measures the block's travel against it. */
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.rootBounds && e.rootBounds.height) viewportRef.current = e.rootBounds.height;
        });
        setInView(entries.some((e) => e.isIntersecting));
        const last = entries[entries.length - 1];
        if (!last) return;
        const area = last.rootBounds ? last.rootBounds.height : 0;
        const shown = last.intersectionRect ? last.intersectionRect.height : 0;
        /* Most of it is showing, or it is taller than the screen and fills
           most of the screen. Opening earlier than this puts the whole reveal
           down in the bottom edge of the screen, where it cannot be watched. */
        const enough = last.intersectionRatio >= 0.7 || (area > 0 && shown >= area * 0.6);
        const gone = last.intersectionRatio <= 0.15;
        setWellInView((prev) => (enough ? true : gone ? false : prev));
      },
      { rootMargin: '0px', threshold: [0, 0.15, 0.4, 0.7, 0.85, 1] },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  /* One block, sized from its own container: narrow frames get a taller, more
     upright shape, wide ones a letterbox. No viewport units anywhere. */
  const stageK = lerp(1.18, 0.58, clamp((width - 360) / 840));
  const stageH = Math.round(Math.min(820, Math.max(420, width * stageK)));

  /* Scroll driver: progress is the block's own travel across the scrolling
     area, from first appearing to sitting just above the middle of it. */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined') return undefined;
    if (reduceMotion || trigger !== 'scroll' || !inView) return undefined;

    const read = () => {
      const r = root.getBoundingClientRect();
      const area = viewportRef.current || r.height * 1.4;
      const travel = area * 0.55 + r.height / 2;
      targetRef.current = travel > 0 ? clamp((area - r.top) / travel) : 1;
    };
    const tick = () => {
      const d = targetRef.current - currentRef.current;
      currentRef.current =
        Math.abs(d) < 0.0004 ? targetRef.current : currentRef.current + d * smoothing;
      setProgress(currentRef.current);
      rafRef.current = currentRef.current === targetRef.current ? 0 : requestAnimationFrame(tick);
    };
    const onScroll = () => {
      read();
      if (!rafRef.current) rafRef.current = requestAnimationFrame(tick);
    };

    /* Deliberately no snap to target here: a block that is already on screen at
       load eases open from closed instead of appearing part-way through. From
       then on the cut follows the scroll in both directions. */
    read();
    if (!rafRef.current) rafRef.current = requestAnimationFrame(tick);
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, [smoothing, reduceMotion, inView, trigger]);

  /* View driver: the same curve, played once over a set time instead. */
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (reduceMotion || trigger !== 'view' || !inView || playedRef.current) return undefined;
    let start = 0;
    const step = (ts: number) => {
      if (!start) start = ts;
      const t = clamp((ts - start) / duration);
      currentRef.current = t;
      setProgress(t);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = 0;
        playedRef.current = true;
      }
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, [reduceMotion, trigger, inView, duration]);

  /* The reveal driver, and its equivalent where there is no pointer. With a
     pointer it follows hover and keyboard focus. On a touch screen, which can
     do neither, the block opens as it arrives in the viewport and closes once
     it has scrolled away again, so the reveal is never out of reach. */
  /* Pointer and keyboard focus hold the cut open independently: taking the
     pointer away must not shut a block the keyboard is still sitting on, and
     tabbing away must not shut one the pointer is still over. */
  const openTarget = hoverCapable ? pointerOver || focused : wellInView;
  /* A pointer has to be answered at once; a reveal that plays as the block
     arrives is meant to be watched, so it keeps the longer clock. */
  const revealMs = hoverCapable ? hoverMs : duration;
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (reduceMotion || trigger !== 'hover') return undefined;
    const to = openTarget ? 1 : 0;
    const from = currentRef.current;
    if (from === to) return undefined;
    const span = Math.max(1, revealMs * Math.abs(to - from));
    /* Both directions ease out, so the halves are already moving in the first
       frames rather than creeping away from where they were resting; the sine
       curve leaves rest more gently than the cubic one and lands softer. */
    const curve = easeSoft;
    let raf = 0;
    let start = 0;
    const step = (ts: number) => {
      if (!start) start = ts;
      const t = clamp((ts - start) / span);
      const v = from + (to - from) * curve(t);
      currentRef.current = v;
      setProgress(v);
      raf = t < 1 ? requestAnimationFrame(step) : 0;
    };
    raf = requestAnimationFrame(step);
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [openTarget, reduceMotion, trigger, revealMs]);

  /* ----------------------------- geometry --------------------------- */
  const W = Math.max(280, width);
  const compact = W < 760;
  const margin = compact ? 20 : 48;
  const gutter = compact ? margin : Math.min(240, Math.max(170, W * 0.16));
  const H = Math.max(240, sceneH);
  const avail = Math.max(80, W - gutter * 2);
  const F = Math.min(avail / Math.max(0.4, m.w), H * 0.46);
  const wordW = m.w * F;
  const capH = m.cap * F;
  const cutEm = m.base - m.cap / 2;
  /* The cut runs along the middle of a whole pixel row, so the hairline is one
     crisp pixel and every edge around it lands on a whole pixel too. */
  const cy = Math.round(H / 2) + 0.5;
  const wordLeft = (W - wordW) / 2;
  const wordTop = cy - cutEm * F;
  const reserve = compact ? 56 : 84;
  /* On a wide frame the caption blocks hang off the cut edges, so they set the
     ceiling on how far the halves may travel. On a narrow frame they sit inside
     the band, so they set a floor on how far it must open instead. */
  const capReach = Math.max(capBox.top, capBox.bottom);
  const outsideLimit = compact ? 0 : capReach * 2 + 20;
  const maxGap = Math.max(48, H - Math.max(capH, outsideLimit) - reserve);
  const insideNeed = compact ? Math.min(maxGap, capBox.top + capBox.bottom + 40) : 0;
  const gFinal = Math.max(48, Math.max(maxGap * gapK, insideNeed));

  const p = reduceMotion ? 1 : progress;
  const seg = (a: number, b: number) => clamp((p - a) / (b - a));

  const openT = seg(0.1, 0.84);
  const shaped = overK > 0 ? backOut(clamp(openT), 0.55 * overK) : easeIO(openT);
  const openedRaw = overK > 0 ? lerp(easeIO(openT), shaped, ease(openT)) : shaped;
  /* Closing must never widen the cut. Run backwards, the overshoot curve would
     swell past the open size before shrinking, so while a hover reveal closes the
     opening is capped at the value it had when the pointer left. Continuous from
     any point, and monotonic all the way down. */
  const closing = trigger === 'hover' && !openTarget;
  if (closing && !wasClosingRef.current) closeCapRef.current = lastOpenedRef.current;
  wasClosingRef.current = closing;
  const opened = closing ? Math.min(openedRaw, closeCapRef.current) : openedRaw;
  lastOpenedRef.current = opened;
  /* The closed word keeps a constant 3px paper slit. It used to ramp from 3px
     down to 0 over the first tenth of the progress, which made the close end
     with a jump: the halves met at 1px and then sprang back open to 3px. A
     constant floor keeps the gap shrinking monotonically into its rest. */
  const restGap = reduceMotion ? 0 : 3;
  const gapRaw = Math.max(gFinal * opened, restGap);
  /* An odd whole number of pixels keeps both cut edges on whole pixels. */
  const gap = Math.max(1, 2 * Math.round((gapRaw - 1) / 2) + 1);
  /* The photograph band stays out of sight until the cut has really opened,
     so the closed word shows a clean paper slit, never a dark strip. */
  const bandOp = clamp((gap - 5) / 12);
  const imgScale = lerp(1.2, 1, ease(seg(0.12, 0.96)));
  const cutLineOp = 1 - seg(0.06, 0.2);

  const bandLeft = fullBand ? margin : wordLeft;
  const bandW = fullBand ? Math.max(40, W - margin * 2) : wordW;
  const imgH = gFinal * 1.14;
  const topY = cy - gap / 2;

  const capCols = compact || fullBand ? '1fr 0px 1fr' : `1fr ${Math.round(bandW)}px 1fr`;
  const capOpacity = compact ? clamp((gap - 70) / 60) : entered ? 1 : 0;
  const innerSize = Math.min(
    (gFinal * 0.62) / Math.max(0.5, m.cap),
    (bandW * 0.92) / Math.max(0.5, m.w2),
  );

  const showImage = revealMode === 'image' && src !== '' && imageOk;
  const showInnerWord = revealMode === 'word';

  const imageClass =
    imageTreatment === 'grayscale'
      ? styles.bandImageGray
      : imageTreatment === 'muted'
        ? styles.bandImageMuted
        : styles.bandImage;

  const sceneVars = {
    '--gap': gap.toFixed(2),
    '--band-op': bandOp.toFixed(3),
    '--top-y': topY.toFixed(2),
    '--cy': cy.toFixed(2),
    '--margin': String(margin),
    '--band-left': bandLeft.toFixed(2),
    '--band-width': bandW.toFixed(2),
    '--word-left': wordLeft.toFixed(2),
    '--word-top': wordTop.toFixed(2),
    '--word-size': F.toFixed(2),
    '--cut': (cutEm * F).toFixed(2),
    '--img-height': imgH.toFixed(2),
    '--img-scale': imgScale.toFixed(4),
    '--cut-op': cutLineOp.toFixed(3),
    '--entered': entered ? '1' : '0',
    '--cap-cols': capCols,
    '--cap-opacity': capOpacity.toFixed(3),
    '--cap-top-shift': compact ? '8px' : 'calc(-100% - 8px)',
    '--cap-bottom-shift': compact ? 'calc(-100% - 8px)' : '8px',
    '--inner-size': innerSize.toFixed(2),
    '--scrim-top': `${Math.round(Math.min(gap * 0.45, capBox.top + 10))}px`,
    '--scrim-bottom': `${Math.round(Math.min(gap * 0.45, capBox.bottom + 10))}px`,
  } as CSSProperties;

  /* .footRow sits outside .scene, so it needs its own copy of the two
     properties it reads; custom properties do not inherit sideways. */
  const footVars = {
    '--margin': String(margin),
    '--entered': entered ? '1' : '0',
  } as CSSProperties;

  const pick = (list: SplitWordCaption[], right: boolean) =>
    (Array.isArray(list) ? list : []).filter(
      (c) => c && c.text && (c.side === 'right') === right,
    );

  return (
    <section
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      aria-labelledby={headingId}
      aria-describedby={note ? footId : undefined}
      aria-description={
        trigger === 'hover' && hoverCapable
          ? 'Point at or focus this block to open the cut and reveal what is inside it.'
          : undefined
      }
      tabIndex={trigger === 'hover' && hoverCapable ? 0 : undefined}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') setPointerOver(true);
      }}
      onPointerLeave={() => setPointerOver(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{ blockSize: `${stageH}px` }}
    >
      <div className={styles.measure} aria-hidden="true">
        <span ref={measureRef} className={styles.measureSpan} style={{ fontSize: 100 }}>
          {cut}
        </span>
        <span ref={measure2Ref} className={styles.measureSpan} style={{ fontSize: 100 }}>
          {inner}
        </span>
      </div>

      <div className={styles.scene} ref={sceneRef} style={sceneVars}>
          <div className={styles.band}>
            <div className={styles.bandFill} aria-hidden="true" />
            {showImage ? (
              <img
                className={imageClass}
                src={src}
                alt={imageAlt}
                draggable="false"
                decoding="async"
                onError={() => setImageOk(false)}
              />
            ) : null}
            {showInnerWord ? (
              <span className={styles.bandWord} aria-hidden="true" style={{ fontSize: innerSize }}>
                {inner}
              </span>
            ) : null}
            <div className={styles.bandScrim} aria-hidden="true" />
          </div>

          <h2 className={styles.heading} id={headingId}>
            <span className={styles.srOnly}>{cut}</span>
            {/* Word sizes are set INLINE in px on purpose. The word is fitted to
                the frame by measurement; Wix Studio's automatic mobile scaling
                rewrites the font-size of styleable parts (and of every span) with
                class rules, which shrank the word to a sliver between the halves.
                Keep these inline when building; do not move them into part styles. */}
            <span className={styles.wordTop} aria-hidden="true" style={{ fontSize: F }}>
              <span className={styles.wordInkUp} style={{ fontSize: F }}>{cut}</span>
            </span>
            <span className={styles.wordBottom} aria-hidden="true" style={{ fontSize: F }}>
              <span className={styles.wordInkDown} style={{ fontSize: F }}>{cut}</span>
            </span>
          </h2>

          {showCutLine ? (
            <div className={styles.cutLine} aria-hidden="true">
              <div className={styles.cutLineFill} />
            </div>
          ) : null}

          <div className={styles.capRowTop} ref={capTopRef}>
            <div className={styles.capGroupStart}>
              {pick(topCaptions, false).map((c) => (
                <span className={styles.caption} style={{ fontSize: 12 }} key={`ts-${c.text}`}>
                  {c.text}
                </span>
              ))}
            </div>
            <div className={styles.capSpacer} aria-hidden="true" />
            <div className={styles.capGroupEnd}>
              {pick(topCaptions, true).map((c) => (
                <span className={styles.caption} style={{ fontSize: 12 }} key={`te-${c.text}`}>
                  {c.text}
                </span>
              ))}
            </div>
          </div>

          <div className={styles.capRowBottom} ref={capBotRef}>
            <div className={styles.capGroupStart}>
              {pick(bottomCaptions, false).map((c) => (
                <span className={styles.caption} style={{ fontSize: 12 }} key={`bs-${c.text}`}>
                  {c.text}
                </span>
              ))}
            </div>
            <div className={styles.capSpacer} aria-hidden="true" />
            <div className={styles.capGroupEnd}>
              {pick(bottomCaptions, true).map((c) => (
                <span className={styles.caption} style={{ fontSize: 12 }} key={`be-${c.text}`}>
                  {c.text}
                </span>
              ))}
            </div>
          </div>
      </div>

      <div className={styles.footRow} style={footVars}>
        <p className={styles.footnote} id={footId}>
          {note}
        </p>
      </div>
    </section>
  );
}
