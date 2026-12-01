import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

/** One stop on the reel: a large word and the short text that explains it. */
export interface WordCylinderChapter {
  /** The large word on the reel. */
  word: string;
  /** The short text shown beside the reel while this word faces the visitor. */
  caption?: string;
}

export interface WordCylinderProps {
  /** The words on the reel, in order, each with its explanation. */
  chapters?: WordCylinderChapter[];
  /** The last word, which the reel lands on and enlarges into the headline. */
  finalWord?: string;
  /** The small accent-coloured mark after the headline. Leave empty for none. */
  headlineMark?: string;
  /** The sentence shown beside the headline once it lands. */
  subline?: string;
  /** One quiet line under the subline. */
  footnote?: string;
  /** What turns the reel by itself: a timer, the visitor's scroll, or nothing.
      A click or a drag on the reel turns it in every case. */
  trigger?: 'auto' | 'scroll' | 'click';
  /** How long each word rests when the reel turns on its own. */
  speed?: 'slow' | 'medium' | 'fast';
  /** How much the reel bounces as it snaps onto a word. */
  spring?: 'none' | 'subtle' | 'lively';
  /** How closely the words are packed around the reel. */
  density?: 'open' | 'regular' | 'tight';
  /** How quickly the words above and below fade into the dark. */
  fog?: 'light' | 'medium' | 'dense';
  /** How soft the words above and below look. */
  blur?: 'none' | 'soft' | 'deep';
  /** How much the last word grows when it lands. */
  headlineGrowth?: 'none' | 'subtle' | 'bold';
  /** Thin lines above and below the word that faces the visitor. */
  showLines?: boolean;
  /** The small "01 / 05" counter. */
  showCounter?: boolean;
  /** The row of progress marks, which also jump to a word when pressed. */
  showProgress?: boolean;
  /** Scrolling with a mouse wheel or trackpad over the reel turns it, word by
      word. At the first and last word the page scrolls on as usual. */
  wheelTurns?: boolean;
  className?: string;
}

const DEFAULT_CHAPTERS: WordCylinderChapter[] = [
  {
    word: 'Listen',
    caption: 'Every brief starts with what is not said. We take notes before we take positions.',
  },
  {
    word: 'Question',
    caption: 'We pull the problem apart until the real question falls out of it.',
  },
  {
    word: 'Sketch',
    caption: 'Fast, cheap and wrong on purpose. Paper before pixels, always.',
  },
  {
    word: 'Reduce',
    caption: 'Remove everything that carries no weight. Then remove one more thing.',
  },
  {
    word: 'Refine',
    caption: 'A hundred small corrections nobody will notice on their own.',
  },
];

const DWELL_MS = { slow: 3800, medium: 2700, fast: 1800 };
const SPRING = {
  none: { k: 0, damp: 0 },
  subtle: { k: 0.085, damp: 0.74 },
  lively: { k: 0.07, damp: 0.8 },
};
const SLOTS = { open: 10, regular: 12, tight: 16 };
const FOG_POW = { light: 1.4, medium: 1, dense: 0.7 };
const BLUR_PX = { none: 0, soft: 6, deep: 10 };
const GROWTH = { none: 1, subtle: 1.2, bold: 1.35 };

/* Share of each step of scroll where the reel rests on its word. */
const SCROLL_DWELL = 0.45;
/* The reel starts this many words back and turns in to the first one. */
const LEAD_IN = -2;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const indexFor = (p: number, stops: number) => {
  const raw = clamp((p - 0.2) / 0.8) * (stops - 1);
  const i = Math.min(stops - 2, Math.floor(raw));
  const f = raw - i;
  const g = smooth(clamp((f - SCROLL_DWELL / 2) / (1 - SCROLL_DWELL)));
  return Math.min(stops - 1, i + g);
};

const two = (n: number) => String(n).padStart(2, '0');

export default function WordCylinder({
  chapters = DEFAULT_CHAPTERS,
  finalWord = 'Clarity',
  headlineMark = '.',
  subline = 'What is left when every word has earned its place.',
  footnote = 'Studio principles, No. 01',
  trigger = 'auto',
  speed = 'medium',
  spring = 'subtle',
  density = 'regular',
  fog = 'medium',
  blur = 'soft',
  headlineGrowth = 'bold',
  showLines = true,
  showCounter = true,
  showProgress = true,
  wheelTurns = true,
  className,
}: WordCylinderProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const headingId = `wcy-h-${uid}`;

  const cleaned = (Array.isArray(chapters) ? chapters : [])
    .map((c) => ({ word: String(c?.word || '').trim(), caption: String(c?.caption || '').trim() }))
    .filter((c) => c.word !== '');
  const list = cleaned.length ? cleaned : DEFAULT_CHAPTERS;
  const headline = String(finalWord || '').trim() || 'Clarity';
  const mark = String(headlineMark || '').trim();
  const words = [...list.map((c) => c.word), headline];
  const wordsKey = words.join('\n') + '\n' + mark;
  const stops = words.length;
  const last = stops - 1;

  const dwellMs = DWELL_MS[speed] ?? DWELL_MS.medium;
  const springCfg = SPRING[spring] ?? SPRING.subtle;
  const fogPow = FOG_POW[fog] ?? FOG_POW.medium;
  const blurMax = BLUR_PX[blur] ?? BLUR_PX.soft;
  const growth = GROWTH[headlineGrowth] ?? GROWTH.bold;

  const rootRef = useRef<HTMLElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);
  const posRef = useRef(LEAD_IN);
  const velRef = useRef(0);
  const goalRef = useRef(0);
  const kickRef = useRef<() => void>(() => undefined);
  const viewportRef = useRef(0);
  const scrollPRef = useRef(0);
  const holdRef = useRef<number | null>(null);
  const steeredRef = useRef(false);
  const dragRef = useRef<{ id: number; x: number; y: number; from: number; moved: boolean } | null>(null);
  const draggedRef = useRef(false);
  const rowRef = useRef(100);

  const [x, setX] = useState(LEAD_IN);
  const [width, setWidth] = useState(1200);
  const [textH, setTextH] = useState(120);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [inView, setInView] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [autoState, setAutoState] = useState<'playing' | 'paused' | 'done'>('playing');
  const [fontTick, setFontTick] = useState(0);
  const [em, setEm] = useState<{ max: number; final: number; each: number[] }>({
    max: Math.max(4, ...words.map((w) => w.length)) * 0.52,
    final: (headline.length + (mark ? 1 : 0)) * 0.52,
    each: words.map((w, i) => (w.length + (i === words.length - 1 && mark ? 1 : 0)) * 0.52),
  });

  /* ------------------------- reduced motion ------------------------- */
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduceMotion(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  /* ------------- nudge the measurement once the face lands ---------- */
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return undefined;
    let alive = true;
    document.fonts
      .load('400 100px "Archivo"', wordsKey)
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
  }, [wordsKey]);

  /* ---------- real word widths, so the longest always fits ---------- */
  useEffect(() => {
    const box = measureRef.current;
    if (!box) return;
    const spans = Array.from(box.children) as HTMLElement[];
    if (!spans.length) return;
    const widths = spans.map((s) => Math.max(0.5, s.getBoundingClientRect().width / 100));
    /* The reel is sized by its ordinary words; a word far longer than the
       rest (a pasted-in name) shrinks on its own instead of shrinking them all. */
    const sorted = [...widths].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const max = Math.max(0.5, ...widths.filter((w) => w <= median * 2));
    const final = widths[widths.length - 1];
    setEm((prev) =>
      prev.max === max && prev.final === final && prev.each.join() === widths.join()
        ? prev
        : { max, final, each: widths },
    );
  }, [wordsKey, fontTick]);

  /* ------------------------ size to container ----------------------- */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined') return undefined;
    const measure = () => {
      const w = root.clientWidth || 1200;
      setWidth((prev) => (prev === w ? prev : w));
      const h = textRef.current ? textRef.current.offsetHeight : 0;
      if (h) setTextH((prev) => (prev === h ? prev : h));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) {
      ro.observe(root);
      if (textRef.current) ro.observe(textRef.current);
    }
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      if (ro) ro.disconnect();
    };
  }, []);

  /* Stops all work off-screen, and reports the height of the scrolling area,
     so nothing has to read the viewport. */
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.rootBounds && e.rootBounds.height) viewportRef.current = e.rootBounds.height;
        });
        setInView(entries.some((e) => e.isIntersecting));
      },
      { rootMargin: '0px', threshold: [0, 0.25] },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  /* The reel itself: a small spring that chases whichever word is wanted. */
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (goalRef.current > last) goalRef.current = last;

    if (reduceMotion) {
      /* No turning: rest on the headline, and jump straight to any word asked for. */
      if (!steeredRef.current) goalRef.current = last;
      const snap = () => {
        posRef.current = goalRef.current;
        velRef.current = 0;
        setX(goalRef.current);
      };
      kickRef.current = snap;
      snap();
      return () => {
        kickRef.current = () => undefined;
      };
    }

    if (!inView) return undefined;

    let raf = 0;
    let prev = 0;
    let owed = 0;
    /* The spring is stepped on a fixed 60-per-second clock, however often the
       screen actually repaints, so it turns at the same pace on every display. */
    const stepOnce = (goal: number) => {
      if (springCfg.k === 0) {
        const d = goal - posRef.current;
        posRef.current = Math.abs(d) < 0.0005 ? goal : posRef.current + d * 0.16;
        velRef.current = 0;
      } else {
        velRef.current = velRef.current * springCfg.damp + (goal - posRef.current) * springCfg.k;
        posRef.current += velRef.current;
        if (Math.abs(velRef.current) < 0.0002 && Math.abs(goal - posRef.current) < 0.0005) {
          posRef.current = goal;
          velRef.current = 0;
        }
      }
    };
    const tick = (ts: number) => {
      const goal = goalRef.current;
      owed += prev ? Math.min(250, ts - prev) : 1000 / 60;
      prev = ts;
      while (owed >= 1000 / 60 && posRef.current !== goal) {
        stepOnce(goal);
        owed -= 1000 / 60;
      }
      setX(posRef.current);
      if (posRef.current === goal) {
        raf = 0;
        prev = 0;
        owed = 0;
      } else {
        raf = requestAnimationFrame(tick);
      }
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    kickRef.current = kick;
    kick();
    return () => {
      cancelAnimationFrame(raf);
      kickRef.current = () => undefined;
    };
  }, [springCfg, reduceMotion, inView, last]);

  /* Turns on its own: one word at a time, once through, then rests on the headline. */
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (reduceMotion || trigger !== 'auto' || !inView || autoState !== 'playing') return undefined;
    const id = window.setInterval(() => {
      const next = Math.min(last, Math.round(goalRef.current) + 1);
      goalRef.current = next;
      kickRef.current();
      if (next >= last) setAutoState('done');
    }, dwellMs);
    return () => window.clearInterval(id);
  }, [reduceMotion, trigger, inView, autoState, dwellMs, last]);

  /* Follows the scroll: the block's own travel up the scrolling area, from
     first appearing to sitting just above the middle of it. */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined') return undefined;
    if (reduceMotion || trigger !== 'scroll' || !inView) return undefined;
    const read = () => {
      const r = root.getBoundingClientRect();
      const area = viewportRef.current || r.height * 1.4;
      const travel = area * 0.55 + r.height / 2;
      const p = travel > 0 ? clamp((area - r.top) / travel) : 1;
      scrollPRef.current = p;
      /* A word picked by hand stays until the visitor scrolls on. */
      if (holdRef.current !== null) {
        if (Math.abs(p - holdRef.current) < 0.06) return;
        holdRef.current = null;
      }
      goalRef.current = indexFor(p, last + 1);
      kickRef.current();
    };
    read();
    window.addEventListener('scroll', read, { passive: true, capture: true });
    window.addEventListener('resize', read);
    return () => {
      window.removeEventListener('scroll', read, true);
      window.removeEventListener('resize', read);
    };
  }, [reduceMotion, trigger, inView, last]);

  /* The visitor has taken the reel: it stops turning by itself and goes
     where it is sent, whole words or part-way while it is being dragged. */
  const steerTo = (v: number) => {
    steeredRef.current = true;
    holdRef.current = scrollPRef.current;
    goalRef.current = clamp(v, 0, last);
    if (trigger === 'auto') setAutoState((s) => (s === 'playing' ? 'paused' : s));
    kickRef.current();
  };

  const jumpTo = (i: number) => steerTo(Math.round(i));

  /* A mouse wheel or trackpad over the reel turns it: the reel follows the
     scroll part-way, then settles on the nearest word once the scrolling
     stops. At either end the scroll is left alone, so the page moves on. */
  const steerRef = useRef(steerTo);
  steerRef.current = steerTo;
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined') return undefined;
    if (!wheelTurns || trigger === 'scroll') return undefined;
    let settle = 0;
    let lastAt = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; /* pinch-zoom on a trackpad */
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? root.clientHeight : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      const d = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
      if (d === 0) return;
      const at = goalRef.current;
      /* Lets the page scroll on past the first and last word. */
      if ((d > 0 && at >= last - 0.001) || (d < 0 && at <= 0.001)) return;
      e.preventDefault();
      /* A new gesture after a pause starts from the word the reel rests on. */
      const now = e.timeStamp;
      const base = now - lastAt > 260 ? Math.round(at) : at;
      lastAt = now;
      /* About one word per mouse-wheel notch; a trackpad moves it smoothly. */
      const move = clamp(d / 110, -0.9, 0.9);
      steerRef.current(base + move);
      window.clearTimeout(settle);
      settle = window.setTimeout(() => steerRef.current(Math.round(goalRef.current)), 140);
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      root.removeEventListener('wheel', onWheel);
      window.clearTimeout(settle);
    };
  }, [wheelTurns, trigger, last]);

  const advance = () => {
    const next = Math.round(goalRef.current) + 1;
    jumpTo(next > last ? 0 : next);
  };

  /* Dragging the reel up or down turns it and lets go onto the nearest word.
     A sideways drag does the same, so a touch screen, where an up-and-down
     drag has to stay free for scrolling the page, can still turn it. */
  const onReelDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    dragRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      from: clamp(posRef.current, 0, last),
      moved: false,
    };
    draggedRef.current = false;
  };

  const onReelMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const pull = Math.abs(dy) >= Math.abs(dx) ? -dy : -dx;
    if (!d.moved) {
      if (Math.abs(pull) < 6) return;
      d.moved = true;
      draggedRef.current = true;
      setDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* the drag still works while the pointer stays over the reel */
      }
    }
    steerTo(d.from + pull / Math.max(24, rowRef.current));
  };

  const onReelUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    if (d.moved) {
      setDragging(false);
      jumpTo(goalRef.current);
    }
  };

  const onReelClick = () => {
    /* The click that ends a drag is not a request for the next word. */
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    advance();
  };

  const toggleAuto = () => {
    if (autoState === 'playing') {
      setAutoState('paused');
      return;
    }
    if (Math.round(goalRef.current) >= last) {
      goalRef.current = 0;
      kickRef.current();
    }
    setAutoState('playing');
  };

  /* ----------------------------- geometry --------------------------- */
  const W = Math.max(280, width);
  const compact = W < 760;
  const pad = compact ? 20 : Math.round(clamp(W * 0.045, 40, 72));
  const textW = compact ? W - pad * 2 : Math.min(320, Math.round(W * 0.24));
  const reelLeft = pad + (compact ? 0 : Math.max(104, Math.round(W * 0.075)));
  const reelAvail = Math.max(
    80,
    compact ? W - pad * 2 : W - reelLeft - textW - pad - Math.round(W * 0.05),
  );
  const baseH = Math.round(clamp(W * 0.5, 480, 720));
  const fit = reelAvail / Math.max(0.5, em.max);
  const wordSize = Math.max(8, Math.min(compact ? 84 : 168, fit, compact ? 999 : baseH * 0.2));
  /* Each word's own size: the reel size, or smaller if that word would not fit. */
  const sizeOf = (i: number) => Math.min(wordSize, reelAvail / Math.max(0.5, em.each[i] ?? em.max));
  const finalSize = sizeOf(last);
  const headGrow = Math.max(1, Math.min(growth, reelAvail / Math.max(1, em.final * finalSize)));
  /* A narrow frame gives each row more air, so the neighbours sit clear of the lines. */
  const rowH = wordSize * (compact ? 1.36 : 1.16);
  rowRef.current = rowH;
  const slots = Math.max(stops + 2, SLOTS[density] ?? SLOTS.regular);
  const step = 360 / slots;
  const R = rowH / 2 / Math.tan((step * Math.PI) / 360);
  const P = Math.max(900, R * 3.6);
  const lineGap = compact ? wordSize * 0.68 : rowH * 0.58;

  /* A narrow frame stacks top-down: reel, then text, then the progress marks.
     A wide one is a letterbox with the text hanging from the centre line. */
  const centerY = compact
    ? Math.round(rowH * 1.45 + 44)
    : Math.round(Math.max(baseH, (textH + 84) * 2) / 2);
  const textTop = compact ? Math.round(centerY + rowH * 1.3 + 16) : centerY - 10;
  const H = compact ? textTop + textH + 76 : centerY * 2;

  const landed = easeIO(clamp((x - (last - 0.5)) / 0.5));
  const subIn = ease(clamp((x - (last - 0.3)) / 0.3));
  const active = clamp(Math.round(x), 0, last);

  /* Spare slots repeat the chapter words, never the headline, and run
     backwards from the first word so the reel reads as one continuous loop. */
  const fillerIndex = (i: number) => {
    const n = list.length;
    return (((i - slots) % n) + n) % n;
  };
  const fillerFor = (i: number) => list[fillerIndex(i)].word;

  const nodes = [];
  for (let i = 0; i < slots; i += 1) {
    let a = (i - x) * step;
    a = ((((a + 180) % 360) + 360) % 360) - 180;
    if (Math.abs(a) > 96) continue;
    /* A narrow frame shows one neighbour above and below, no more. */
    if (compact && Math.abs(a) > step * 1.5) continue;
    const t = clamp(Math.abs(a) / 90);
    const fogged = clamp(Math.pow(t, 0.62 * fogPow) * 1.1);
    const isReal = i < stops;
    const isFinal = i === last;
    const bright = isFinal ? Math.max(1 - fogged, landed) : 1 - fogged;
    let op = (1 - Math.pow(t, 2.2)) * (isReal ? 1 : 0.55) * (0.14 + 0.86 * bright);
    if (!isFinal) op *= 1 - landed;
    if (op < 0.01) continue;
    const scale = isFinal ? 1 + (headGrow - 1) * landed : 1;
    const soft = blurMax * Math.pow(t, 1.3) * (isFinal ? 1 - landed : 1);
    const front = 1 - clamp(Math.abs(a) / step);
    nodes.push(
      <div
        key={i}
        className={styles.word}
        style={{
          blockSize: rowH,
          /* Keep this font-size INLINE, in px, on this element. Each word is
             fitted to the reel by measurement; a host that rewrites class
             font-sizes per breakpoint (Wix Studio's automatic mobile scaling
             of styleable parts) must not be able to resize it. Do not move it
             into CSS, a part style or a scale transform. */
          fontSize: isReal ? sizeOf(i) : sizeOf(fillerIndex(i)),
          opacity: op,
          transform: `rotateX(${(-a).toFixed(3)}deg) translateZ(${R.toFixed(2)}px) translateY(-50%) scale(${scale.toFixed(4)})`,
          filter: soft > 0.15 ? `blur(${soft.toFixed(2)}px)` : 'none',
        }}
      >
        {isReal ? words[i] : fillerFor(i)}
        {isFinal && mark ? (
          <span className={styles.mark} style={{ opacity: Math.max(front, landed) }}>
            {mark}
          </span>
        ) : null}
      </div>,
    );
  }

  const sceneVars = {
    '--cy': `${centerY}px`,
    '--pad': `${pad}px`,
    '--glow-x': compact ? '40%' : '34%',
    '--glow-w': compact ? '90%' : '60%',
    '--fade-top': `${Math.max(0, Math.round(centerY - rowH * (compact ? 1.05 : 1.25)))}px`,
    '--fade-bottom': `${Math.max(0, Math.round(compact ? H - textTop + 12 : H - centerY - rowH * 1.25))}px`,
  } as CSSProperties;

  const lineShift = lineGap * (1 + (headGrow - 1) * landed * 0.9);
  const showPause = trigger === 'auto' && !reduceMotion && autoState !== 'done';

  return (
    <section
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      aria-labelledby={headingId}
      style={{ blockSize: `${Math.round(H)}px` }}
    >
      <div className={styles.measure} ref={measureRef} aria-hidden="true">
        {words.map((w, i) => (
          <span className={styles.measureSpan} key={`${i}-${w}`}>
            {w}
            {i === last ? mark : ''}
          </span>
        ))}
      </div>

      <div className={styles.scene} style={sceneVars}>
        <div className={styles.glow} aria-hidden="true" />

        {showLines ? (
          <>
            <div
              className={styles.line}
              aria-hidden="true"
              style={{ insetBlockStart: centerY - lineShift, opacity: 1 - landed * 0.4 }}
            />
            <div
              className={styles.line}
              aria-hidden="true"
              style={{ insetBlockStart: centerY + lineShift, opacity: 1 - landed * 0.4 }}
            />
          </>
        ) : null}

        <div
          className={styles.lens}
          aria-hidden="true"
          style={{ perspective: `${P.toFixed(0)}px`, perspectiveOrigin: `${compact ? 30 : 32}% ${centerY}px` }}
        >
          <div
            className={styles.reel}
            style={{
              insetInlineStart: reelLeft,
              insetBlockStart: centerY,
              transform: `translateZ(${(-R).toFixed(2)}px)`,
            }}
          >
            {nodes}
          </div>
        </div>

        <div className={styles.fadeTop} aria-hidden="true" />
        <div className={styles.fadeBottom} aria-hidden="true" />

        <button
          type="button"
          className={dragging ? styles.turnDragging : styles.turn}
          aria-label="Turn the reel to the next word"
          aria-description="Drag up or down, or scroll over it, to turn the reel by hand."
          onClick={onReelClick}
          onPointerDown={onReelDown}
          onPointerMove={onReelMove}
          onPointerUp={onReelUp}
          onPointerCancel={onReelUp}
        />

        {showCounter ? (
          <div
            className={compact ? styles.counterCompact : styles.counter}
            aria-hidden="true"
            style={{
              insetBlockStart: compact ? 18 : centerY - 9,
              opacity: 1 - landed,
              /* Inline for the same reason as the words: hosts must not rescale it. */
              fontSize: 12,
            }}
          >
            <span className={styles.counterDot} />
            <span className={styles.counterNow} style={{ fontSize: 12 }}>{two(Math.min(active, list.length - 1) + 1)}</span>
            <span className={styles.counterTotal} style={{ fontSize: 12 }}>/ {two(list.length)}</span>
          </div>
        ) : null}

        <div
          className={styles.text}
          ref={textRef}
          style={{
            insetInlineStart: compact ? pad : W - pad - textW,
            insetBlockStart: textTop,
            inlineSize: textW,
          }}
        >
          <ol className={styles.captions}>
            {list.map((c, i) => {
              const o = clamp(1 - Math.abs(x - i) * 2.6) * (1 - landed);
              return (
                <li
                  className={styles.captionItem}
                  key={`${i}-${c.word}`}
                  style={{
                    opacity: o,
                    visibility: o > 0.005 ? 'visible' : 'hidden',
                    transform: `translateY(${((x - i) * -18).toFixed(2)}px)`,
                  }}
                >
                  <span className={styles.srOnly}>{c.word}</span>
                  <p className={styles.caption}>{c.caption}</p>
                </li>
              );
            })}
          </ol>
          <div
            className={styles.ending}
            style={{
              opacity: subIn,
              visibility: subIn > 0.005 ? 'visible' : 'hidden',
              transform: `translateY(${((1 - subIn) * 14).toFixed(2)}px)`,
            }}
          >
            <h2 className={styles.srOnly} id={headingId}>
              {headline}
            </h2>
            <p className={styles.subline}>{subline}</p>
            {footnote ? <p className={styles.footnote}>{footnote}</p> : null}
          </div>
        </div>

        {showProgress || showPause ? (
          <div className={compact ? styles.progressCompact : styles.progress}>
            {showProgress
              ? words.map((w, i) => {
                  const on = clamp(1 - Math.abs(x - i));
                  const barClass =
                    i < x + 0.5
                      ? i === active
                        ? styles.tickBarActive
                        : styles.tickBarPast
                      : styles.tickBar;
                  return (
                    <button
                      type="button"
                      className={styles.tick}
                      key={`${i}-${w}`}
                      aria-label={w}
                      aria-current={i === active ? 'step' : undefined}
                      onClick={() => jumpTo(i)}
                    >
                      <span className={barClass} style={{ opacity: 0.6 + on * 0.4 }} />
                    </button>
                  );
                })
              : null}
            {showPause ? (
              <button
                type="button"
                className={styles.pause}
                aria-label={autoState === 'playing' ? 'Pause the reel' : 'Play the reel'}
                onClick={toggleAuto}
              >
                <span className={autoState === 'playing' ? styles.iconPause : styles.iconPlay} />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
