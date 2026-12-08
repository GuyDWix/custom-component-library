import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

/** Word shapes carry text; picture shapes are drawn art */
export type WordShape =
  | 'plain'
  | 'pill'
  | 'oval'
  | 'tag'
  | 'card'
  | 'box'
  | 'ticket'
  | 'banner'
  | 'circle'
  | 'starburst';
export type PictureShape =
  | 'smiley'
  | 'eyes'
  | 'sparkle'
  | 'spiky'
  | 'asterisk'
  | 'daisy'
  | 'rays'
  | 'heart'
  | 'checker'
  | 'cursor'
  | 'holo';
export type StickerShape = WordShape | PictureShape;
export type StickerColor = 'original' | 'red' | 'pink' | 'yellow' | 'green' | 'brown';

export interface Sticker {
  /** Sticker shape. Word shapes show the text; picture shapes are drawings */
  shape?: StickerShape;
  /** The words on a word sticker */
  text?: string;
  /** Show the words in capitals */
  capitals?: boolean;
  /** Colour from the palette; 'original' keeps the shape's own colour */
  color?: StickerColor;
  /** Your own sticker picture (a PNG with a see-through background works best) */
  image?: string;
  /** What a picture sticker shows, for screen readers */
  alt?: string;
  /** Position across, 0 to 100 */
  x?: number;
  /** Position down, 0 to 100 */
  y?: number;
  /** Size, 0.5 (small) to 2 (large) */
  size?: number;
  /** Tilt in degrees */
  rotation?: number;
}

export interface StickerBoardProps {
  stickers?: Sticker[];
  /** Let visitors peel stickers off and stick them somewhere else */
  allowPeel?: boolean;
  /** Stickers are slapped on one by one when the board scrolls into view */
  entrance?: boolean;
  /** How hard visitors have to pull before a sticker comes free */
  peelStrength?: 'easy' | 'normal' | 'stubborn';
  /** Paper crinkle strength: 0 (smooth vinyl) to 2 (very crinkled) */
  crinkle?: number;
  /** Cream paper border around each sticker */
  paperEdge?: boolean;
  /** Keep moved stickers where the visitor left them when they come back */
  rememberPositions?: boolean;
  /** Show a small button that puts every sticker back in place, once something has moved */
  showReset?: boolean;
  /** Name of the reset button, read by screen readers and shown on hover */
  resetLabel?: string;
  /** Screen-reader name for the whole board */
  boardLabel?: string;
  /** Screen-reader help for moving a sticker */
  moveHelp?: string;
  className?: string;
}

const DEFAULT_STICKERS: Sticker[] = [
  { shape: 'circle', color: 'original', text: 'Stay curious • stay curious • ', capitals: true, x: 19, y: 27, size: 1.15, rotation: -8 },
  { shape: 'spiky', color: 'original', alt: 'Pink star', x: 33, y: 10, size: 0.75, rotation: 12 },
  { shape: 'starburst', color: 'original', text: 'Made to be seen', capitals: true, x: 47, y: 22, size: 0.95, rotation: 14 },
  { shape: 'tag', color: 'original', text: 'Please do not disturb!', capitals: true, x: 74, y: 18, rotation: -10 },
  { shape: 'smiley', color: 'original', alt: 'Smiling face', x: 92, y: 40, size: 0.8, rotation: -8 },
  { shape: 'plain', color: 'original', text: 'Make it simple, make it stand out.', capitals: true, x: 61, y: 45, rotation: -3 },
  { shape: 'rays', color: 'original', alt: 'Sunburst', x: 23, y: 58, rotation: 6 },
  { shape: 'card', color: 'original', text: 'Put your phone away', capitals: true, x: 38, y: 63, rotation: 9 },
  { shape: 'sparkle', color: 'original', alt: 'Green sparkle', x: 83, y: 62, size: 0.95, rotation: 10 },
  { shape: 'asterisk', color: 'original', alt: 'Black asterisk', x: 61, y: 70, size: 0.7, rotation: 10 },
  { shape: 'oval', color: 'original', text: 'Now or never', capitals: true, x: 13, y: 83, rotation: -12 },
  { shape: 'ticket', color: 'original', text: 'Progress over perfection', capitals: true, x: 32, y: 90, size: 0.9, rotation: 5 },
  { shape: 'eyes', color: 'original', alt: 'Two googly eyes', x: 51, y: 86, size: 0.85, rotation: 6 },
  { shape: 'box', color: 'original', text: 'Design for fun', capitals: true, x: 74, y: 84, size: 1.05, rotation: -4 },
];

const COLORS: StickerColor[] = ['red', 'pink', 'yellow', 'green', 'brown'];
const WORD_SHAPES: WordShape[] = ['plain', 'pill', 'oval', 'tag', 'card', 'box', 'ticket', 'banner', 'circle', 'starburst'];
const PICTURE_SHAPES: PictureShape[] = ['smiley', 'eyes', 'sparkle', 'spiky', 'asterisk', 'daisy', 'rays', 'heart', 'checker', 'cursor', 'holo'];

type Pos = { x: number; y: number };
type Vec = { x: number; y: number };

/**
 * A sticker being peeled. p0 is where it was grabbed, p is where that point is now
 * (both in the sticker's own, untilted pixels). The fold sits halfway between them.
 */
type Curl = { i: number; w: number; h: number; p0: Vec; p: Vec; v: Vec; target: Vec; rot: number; sx: number; sy: number; back?: boolean };

const pt = (x: number, y: number) => `${x.toFixed(1)}px ${y.toFixed(1)}px`;

/** Keep the part of a polygon on one side of a line (f >= 0) */
function clipPoly(poly: Vec[], f: (q: Vec) => number) {
  const out: Vec[] = [];
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k];
    const b = poly[(k + 1) % poly.length];
    const fa = f(a);
    const fb = f(b);
    if (fa >= 0) out.push(a);
    if (fa >= 0 !== fb >= 0) {
      const t = fa / (fa - fb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

/**
 * Fold geometry. front: the part still stuck down. flap: the part lifted off (before folding).
 * matrix: mirrors the lifted part over the fold line so its paper back shows.
 * shade: a mask that darkens the back further from the fold, so it reads as a bend.
 */
function foldGeometry(c: Curl, m: number) {
  const { w, h, p0, p } = c;
  const dx = p.x - p0.x;
  const dy = p.y - p0.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.8) return null;
  const ux = dx / len;
  const uy = dy / len;
  const mx = (p0.x + p.x) / 2;
  const my = (p0.y + p.y) / 2;
  const f = (q: Vec) => (q.x - mx) * ux + (q.y - my) * uy;
  const rect: Vec[] = [
    { x: -m, y: -m },
    { x: w + m, y: -m },
    { x: w + m, y: h + m },
    { x: -m, y: h + m },
  ];
  const front = clipPoly(rect, f);
  const flap = clipPoly(rect, (q) => -f(q));
  const mu = mx * ux + my * uy;
  const a = 1 - 2 * ux * ux;
  const b = -2 * ux * uy;
  const d = 1 - 2 * uy * uy;
  // Shade gradient along the direction away from the fold, in the flap's own box
  const gx = -ux;
  const gy = -uy;
  const theta = Math.atan2(gx, -gy);
  const lg = Math.abs(w * Math.sin(theta)) + Math.abs(h * Math.cos(theta));
  const foldAt = (mx - w / 2) * gx + (my - h / 2) * gy + lg / 2;
  const reach = Math.max(w, h) * 0.9;
  const poly = (pts: Vec[]) => (pts.length < 3 ? 'polygon(0 0, 0 0, 0 0)' : `polygon(${pts.map((q) => pt(q.x, q.y)).join(', ')})`);
  return {
    gone: front.length < 3,
    front: poly(front),
    flap: poly(flap),
    matrix: `matrix(${a.toFixed(4)}, ${b.toFixed(4)}, ${b.toFixed(4)}, ${d.toFixed(4)}, ${(2 * mu * ux).toFixed(1)}, ${(2 * mu * uy).toFixed(1)})`,
    // A small peel stands up off the page; a long pull lays the flap almost flat over the sticker
    curl: `translate(${mx.toFixed(1)}px, ${my.toFixed(1)}px) rotate3d(${(-uy).toFixed(4)}, ${ux.toFixed(4)}, 0, ${(180 - 34 * clamp(1 - len / (Math.max(w, h) * 1.3), 0, 1)).toFixed(1)}deg) translate(${(-mx).toFixed(1)}px, ${(-my).toFixed(1)}px)`,
    shade: `linear-gradient(${((theta * 180) / Math.PI).toFixed(1)}deg, transparent ${foldAt.toFixed(1)}px, rgb(0 0 0 / 0.18) ${(foldAt + reach * 0.15).toFixed(1)}px, rgb(0 0 0 / 0.75) ${(foldAt + reach).toFixed(1)}px)`,
    shine: `linear-gradient(${((theta * 180) / Math.PI).toFixed(1)}deg, transparent ${(foldAt - 1).toFixed(1)}px, rgb(0 0 0 / 0.9) ${(foldAt + 2).toFixed(1)}px, transparent ${(foldAt + Math.min(18, reach * 0.18)).toFixed(1)}px)`,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const startPos = (s: Sticker): Pos => ({ x: clamp(s.x ?? 50, 3, 97), y: clamp(s.y ?? 50, 4, 96) });

const star = (points: number, outer: number, inner: number, turn = -Math.PI / 2) => {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = turn + (i * Math.PI) / points;
    const r = i % 2 ? inner : outer;
    pts.push(`${(50 + Math.cos(a) * r).toFixed(2)},${(50 + Math.sin(a) * r).toFixed(2)}`);
  }
  return pts.join(' ');
};

const SPIKY = star(10, 49, 30);

function CircleBadge({ text, pathId }: { text: string; pathId: string }) {
  return (
    <svg viewBox="0 0 100 100" className={styles.badgeArt} aria-hidden="true">
      <defs>
        <path id={pathId} d="M50 50 m-35 0 a35 35 0 1 1 70 0 a35 35 0 1 1 -70 0" />
      </defs>
      <text className={styles.circleText}>
        <textPath href={`#${pathId}`} textLength="216" lengthAdjust="spacing">
          {text}
        </textPath>
      </text>
      <polygon points={star(6, 9, 4)} className={`${styles.circleStar} ${styles.accent}`} />
    </svg>
  );
}

function PictureArt({ shape, uid }: { shape: PictureShape; uid: string }) {
  switch (shape) {
    case 'smiley':
      return (
        <svg viewBox="0 0 100 100" className={styles.art} aria-hidden="true">
          <circle cx="50" cy="50" r="46" className={`${styles.smileyFace} ${styles.tint}`} />
          <ellipse cx="37" cy="40" rx="5" ry="8" className={`${styles.ink} ${styles.accent}`} />
          <ellipse cx="63" cy="40" rx="5" ry="8" className={`${styles.ink} ${styles.accent}`} />
          <path d="M30 58 Q50 78 70 58" fill="none" strokeWidth="6" strokeLinecap="round" className={`${styles.inkStroke} ${styles.accentStroke}`} />
        </svg>
      );
    case 'eyes':
      return (
        <svg viewBox="0 0 100 60" className={styles.art} aria-hidden="true">
          <ellipse cx="27" cy="30" rx="22" ry="27" className={`${styles.eyeWhite} ${styles.tintStroke}`} strokeWidth="5" />
          <ellipse cx="73" cy="30" rx="22" ry="27" className={`${styles.eyeWhite} ${styles.tintStroke}`} strokeWidth="5" />
          <ellipse cx="33" cy="36" rx="10" ry="12" className={`${styles.ink} ${styles.tint}`} />
          <ellipse cx="79" cy="36" rx="10" ry="12" className={`${styles.ink} ${styles.tint}`} />
          <circle cx="36" cy="32" r="3" fill="#fff" />
          <circle cx="82" cy="32" r="3" fill="#fff" />
        </svg>
      );
    case 'sparkle':
      return (
        <svg viewBox="0 0 100 100" className={styles.art} aria-hidden="true">
          <path d="M50 3 C55 35 65 45 97 50 C65 55 55 65 50 97 C45 65 35 55 3 50 C35 45 45 35 50 3 Z" className={`${styles.sparkleFill} ${styles.tint}`} />
        </svg>
      );
    case 'spiky':
      return (
        <svg viewBox="0 0 100 100" className={styles.art} aria-hidden="true">
          <polygon points={SPIKY} className={`${styles.spikyFill} ${styles.tint} ${styles.tintStroke}`} strokeLinejoin="round" strokeWidth="3" />
        </svg>
      );
    case 'asterisk':
      return (
        <svg viewBox="0 0 100 100" className={styles.art} aria-hidden="true">
          <g className={`${styles.ink} ${styles.tint}`}>
            {[0, 60, 120].map((r) => (
              <rect key={r} x="39" y="2" width="22" height="96" rx="5" transform={`rotate(${r} 50 50)`} />
            ))}
          </g>
        </svg>
      );
    case 'daisy':
      return (
        <svg viewBox="0 0 100 100" className={styles.art} aria-hidden="true">
          <g className={`${styles.daisyFill} ${styles.tint}`}>
            {Array.from({ length: 9 }, (_, i) => {
              const a = (i / 9) * Math.PI * 2;
              return <circle key={i} cx={50 + Math.cos(a) * 30} cy={50 + Math.sin(a) * 30} r="19" />;
            })}
            <circle cx="50" cy="50" r="32" />
          </g>
        </svg>
      );
    case 'rays':
      return (
        <svg viewBox="0 0 100 100" className={styles.art} aria-hidden="true">
          <circle cx="50" cy="50" r="48" className={`${styles.raysDisc} ${styles.tint}`} />
          <g className={`${styles.raysLine} ${styles.accentStroke}`} strokeWidth="3.2" strokeLinecap="round">
            {Array.from({ length: 20 }, (_, i) => {
              const a = (i / 20) * Math.PI * 2;
              return <line key={i} x1={50 + Math.cos(a) * 12} y1={50 + Math.sin(a) * 12} x2={50 + Math.cos(a) * 44} y2={50 + Math.sin(a) * 44} />;
            })}
          </g>
          <circle cx="50" cy="50" r="10" className={`${styles.raysCore} ${styles.accent}`} />
        </svg>
      );
    case 'checker':
      return (
        <svg viewBox="0 0 100 40" className={styles.art} aria-hidden="true">
          <rect x="0" y="0" width="100" height="40" className={styles.checkerLight} />
          {Array.from({ length: 10 }, (_, i) => (
            <rect key={i} x={(i % 5) * 20 + (Math.floor(i / 5) ? 10 : 0)} y={Math.floor(i / 5) * 20} width="10" height="20" className={`${styles.ink} ${styles.tint}`} />
          ))}
        </svg>
      );
    case 'cursor':
      return (
        <svg viewBox="0 0 100 100" className={styles.art} aria-hidden="true">
          <path d="M8 10 L88 40 L56 52 L80 78 L68 90 L44 64 L30 92 Z" className={`${styles.cursorFill} ${styles.tint}`} />
        </svg>
      );
    case 'holo':
      return (
        <svg viewBox="0 0 100 100" className={`${styles.art} ${styles.holoArt}`} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}h`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffd6f2" />
              <stop offset="0.25" stopColor="#c3f0ff" />
              <stop offset="0.5" stopColor="#d9ffc9" />
              <stop offset="0.75" stopColor="#fff2b8" />
              <stop offset="1" stopColor="#e2cbff" />
            </linearGradient>
          </defs>
          <g fill={`url(#${uid}h)`}>
            {[0, 60, 120].map((r) => (
              <rect key={r} x="41" y="4" width="18" height="92" rx="3" transform={`rotate(${r + 15} 50 50)`} />
            ))}
          </g>
        </svg>
      );
    case 'heart':
    default:
      return (
        <svg viewBox="0 0 100 100" className={styles.art} aria-hidden="true">
          <path d="M50 88 C20 68 6 50 6 32 C6 18 17 8 30 8 C39 8 46 13 50 21 C54 13 61 8 70 8 C83 8 94 18 94 32 C94 50 80 68 50 88 Z" className={`${styles.heartFill} ${styles.tint}`} />
        </svg>
      );
  }
}

/** The paper edge, crinkle, gloss, grain and contact shadow, drawn around any shape */
function MaterialFilters({ id, edge, crinkle, paper }: { id: string; edge: number; crinkle: number; paper: boolean }) {
  // With the paper edge off, the outline hugs the sticker itself
  const grow = paper ? (edge * 0.5).toFixed(2) : '0';
  const soften = paper ? (edge * 0.42).toFixed(2) : '0.35';
  return (
    <svg className={styles.defs} aria-hidden="true" focusable="false">
      <defs>
        {[0, 1, 2].map((k) => (
          <filter key={k} id={`${id}${k}`} x="-30%" y="-30%" width="160%" height="170%" colorInterpolationFilters="sRGB">
            {/* Smooth, even die-cut outline that follows the shape, letters included */}
            <feMorphology in="SourceAlpha" operator="dilate" radius={grow} result="grow" />
            <feGaussianBlur in="grow" stdDeviation={soften} result="soft" />
            <feComponentTransfer in="soft" result="outline">
              <feFuncA type="linear" slope="22" intercept="-2.2" />
            </feComponentTransfer>
            <feFlood floodColor="#fff8ea" />
            <feComposite in2="outline" operator="in" result="paper" />
            <feMerge result="body">
              <feMergeNode in="paper" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
            {/* Crinkles: a soft height map lit from the top left */}
            {/* Thin sharp crease lines, mostly sideways like glued paper: contour lines of a stretched noise */}
            <feTurbulence type="fractalNoise" baseFrequency="0.004 0.012" numOctaves="3" seed={k * 11 + 4} result="field" />
            <feComponentTransfer in="field" result="ridges">
              <feFuncA type="table" tableValues="0 0 0 0 0 0 0.25 1 0.25 0 0 0 0 0 0" />
            </feComponentTransfer>
            <feGaussianBlur in="ridges" stdDeviation="0.5" result="creases" />
            {/* A second, finer set of small crinkles */}
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="2" seed={k * 7 + 1} result="field2" />
            <feComponentTransfer in="field2" result="ridges2">
              <feFuncA type="table" tableValues="0 0 0 0 0 0.6 0 0 0 0 0" />
            </feComponentTransfer>
            <feComposite in="creases" in2="ridges2" operator="arithmetic" k1="0" k2="1" k3="0.45" k4="0" result="wrinkle" />
            <feDiffuseLighting in="wrinkle" surfaceScale={(1.7 * crinkle).toFixed(2)} diffuseConstant="1.03" lightingColor="#ffffff" result="shade">
              <feDistantLight azimuth="235" elevation="60" />
            </feDiffuseLighting>
            <feBlend in="body" in2="shade" mode="multiply" result="lit" />
            <feComposite in="lit" in2="outline" operator="in" result="litIn" />
            {/* Gloss on the crests of the crinkles */}
            <feSpecularLighting in="wrinkle" surfaceScale={(1.7 * crinkle).toFixed(2)} specularConstant="0.6" specularExponent="24" lightingColor="#ffffff" result="spec">
              <feDistantLight azimuth="235" elevation="38" />
            </feSpecularLighting>
            <feComposite in="spec" in2="outline" operator="in" result="specIn" />
            {/* Fine paper grain */}
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed={k + 2} result="grain" />
            <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.35 0 0 0 -0.16" result="specks" />
            <feComposite in="specks" in2="outline" operator="in" result="grainIn" />
            {/* Contact shadow on the page */}
            <feGaussianBlur in="outline" stdDeviation={(edge * 0.22).toFixed(2)} result="shBlur" />
            <feOffset in="shBlur" dx="0" dy={(edge * 0.12).toFixed(2)} result="shOff" />
            <feFlood floodColor="#3d170f" floodOpacity="0.1" />
            <feComposite in2="shOff" operator="in" result="shadow" />
            <feMerge>
              <feMergeNode in="shadow" />
              <feMergeNode in="litIn" />
              <feMergeNode in="grainIn" />
              <feMergeNode in="specIn" />
            </feMerge>
          </filter>
        ))}
        {/* The paper back of a peeled corner: same outline, plain backing paper, soft crinkle */}
        <filter id={`${id}b`} x="-30%" y="-30%" width="160%" height="170%" colorInterpolationFilters="sRGB">
          <feMorphology in="SourceAlpha" operator="dilate" radius={grow} result="grow" />
          <feGaussianBlur in="grow" stdDeviation={soften} result="soft" />
          <feComponentTransfer in="soft" result="outline">
            <feFuncA type="linear" slope="22" intercept="-2.2" />
          </feComponentTransfer>
          <feFlood floodColor="#e9e5dc" />
          <feComposite in2="outline" operator="in" result="back" />
          <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="9" result="wrinkle" />
          <feDiffuseLighting in="wrinkle" surfaceScale={(1.6 * crinkle).toFixed(2)} diffuseConstant="1.08" lightingColor="#ffffff" result="shade">
            <feDistantLight azimuth="225" elevation="62" />
          </feDiffuseLighting>
          <feBlend in="back" in2="shade" mode="multiply" result="lit" />
          <feComposite in="lit" in2="outline" operator="in" />
        </filter>
      </defs>
    </svg>
  );
}

export default function StickerBoard({
  stickers = DEFAULT_STICKERS,
  allowPeel = true,
  entrance = true,
  peelStrength = 'normal',
  crinkle = 1,
  paperEdge = true,
  rememberPositions = false,
  showReset = true,
  resetLabel = 'Reset stickers',
  boardLabel = 'Sticker board',
  moveHelp = 'Drag to peel it off and stick it somewhere else, or use the arrow keys',
  className,
}: StickerBoardProps) {
  const fid = `sb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const boardRef = useRef<HTMLDivElement>(null);
  const [positions, setPositions] = useState<Pos[]>(() => stickers.map(startPos));
  const [order, setOrder] = useState<number[]>(() => stickers.map((_, i) => i));
  const [held, setHeld] = useState<number | null>(null);
  const [free, setFree] = useState(false);
  const [landed, setLanded] = useState<number | null>(null);
  const [curl, setCurl] = useState<Curl | null>(null);
  const [lean, setLean] = useState(0);
  const [holo, setHolo] = useState(0);
  const [edge, setEdge] = useState(6);
  const [phase, setPhase] = useState<'static' | 'wait' | 'in'>('static');
  const drag = useRef<{ i: number; dx: number; dy: number; free: boolean; lastX: number; lastT: number } | null>(null);
  const curlRef = useRef<Curl | null>(null);
  const raf = useRef<number | undefined>(undefined);
  const reduced = useRef(false);
  const landTimer = useRef<number | undefined>(undefined);

  const [moved, setMoved] = useState(false);
  // One saved layout per sticker set, kept in the visitor's own browser
  const storageKey = `sticker-board:${stickers.map((s) => `${s.shape}|${s.text ?? ''}|${s.x}|${s.y}`).join(';')}`;

  useEffect(() => {
    let start = stickers.map(startPos);
    let restored = false;
    if (rememberPositions) {
      try {
        const saved = JSON.parse(window.localStorage.getItem(storageKey) || 'null');
        if (Array.isArray(saved) && saved.length === stickers.length) {
          start = saved.map((q: Pos) => ({ x: clamp(Number(q.x) || 50, 3, 97), y: clamp(Number(q.y) || 50, 4, 96) }));
          restored = true;
        }
      } catch {
        // Storage can be blocked; the board still works, it just won't remember
      }
    }
    setPositions(start);
    setOrder(stickers.map((_, i) => i));
    setMoved(restored);
  }, [stickers, rememberPositions, storageKey]);

  useEffect(() => {
    if (!rememberPositions || !moved) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(positions));
    } catch {
      // Ignore: remembering is a nice-to-have
    }
  }, [positions, moved, rememberPositions, storageKey]);

  const resetAll = () => {
    setPositions(stickers.map(startPos));
    setOrder(stickers.map((_, i) => i));
    setMoved(false);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  };

  // The paper edge scales with the board
  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const update = () => setEdge(clamp(el.getBoundingClientRect().width * 0.0062, 3, 8));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const el = boardRef.current;
    if (!entrance || !el || typeof IntersectionObserver === 'undefined' || reduced.current) return;
    setPhase('wait');
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setPhase('in');
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [entrance]);

  useEffect(
    () => () => {
      window.clearTimeout(landTimer.current);
      if (raf.current) cancelAnimationFrame(raf.current);
    },
    [],
  );

  // The peeled point chases its target with a soft spring, so the paper lags and settles like a real sheet
  const runCurl = useCallback(() => {
    if (raf.current) return;
    const tick = () => {
      const c = curlRef.current;
      if (!c) {
        raf.current = undefined;
        return;
      }
      if (c.back) {
        // Laying back down: shrink the peel along the same fold, never past flat (no flip to the other side)
        const ex = c.p.x - c.p0.x;
        const ey = c.p.y - c.p0.y;
        const dist = Math.hypot(ex, ey);
        const next = reduced.current ? 0 : Math.max(0, dist * 0.74 - 0.4);
        if (next < 0.5) {
          curlRef.current = null;
          setCurl(null);
          raf.current = undefined;
          return;
        }
        c.p = { x: c.p0.x + (ex / dist) * next, y: c.p0.y + (ey / dist) * next };
        setCurl({ ...c });
        raf.current = requestAnimationFrame(tick);
        return;
      }
      // Held: the paper trails the finger softly, with no bounce
      c.p = reduced.current
        ? { ...c.target }
        : { x: c.p.x + (c.target.x - c.p.x) * 0.24, y: c.p.y + (c.target.y - c.p.y) * 0.24 };
      const rest = Math.hypot(c.target.x - c.p.x, c.target.y - c.p.y) < 0.3;
      if (rest) c.p = { ...c.target };
      setCurl({ ...c });
      raf.current = rest ? undefined : requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, []);

  const bringToFront = useCallback((i: number) => {
    setOrder((o) => [...o.filter((n) => n !== i), i]);
  }, []);

  const toPercent = (clientX: number, clientY: number) => {
    const r = boardRef.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * 100, y: ((clientY - r.top) / r.height) * 100 };
  };

  /** Screen point to the sticker's own untilted pixels */
  const toLocal = (c: Curl, clientX: number, clientY: number): Vec => {
    const a = (-c.rot * Math.PI) / 180;
    const rx = clientX - c.sx;
    const ry = clientY - c.sy;
    return { x: rx * Math.cos(a) - ry * Math.sin(a) + c.w / 2, y: rx * Math.sin(a) + ry * Math.cos(a) + c.h / 2 };
  };

  const stickDown = (i: number) => {
    setLanded(i);
    window.clearTimeout(landTimer.current);
    landTimer.current = window.setTimeout(() => setLanded(null), 520);
  };

  const onPointerDown = (i: number) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!allowPeel || !boardRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const die = e.currentTarget.querySelector<HTMLElement>('[data-die]');
    const w = die?.offsetWidth ?? 80;
    const h = die?.offsetHeight ?? 80;
    const box = e.currentTarget.getBoundingClientRect();
    const c: Curl = {
      i,
      w,
      h,
      rot: stickers[i]?.rotation ?? 0,
      sx: box.left + box.width / 2,
      sy: box.top + box.height / 2,
      p0: { x: 0, y: 0 },
      p: { x: 0, y: 0 },
      v: { x: 0, y: 0 },
      target: { x: 0, y: 0 },
    };
    const g = toLocal(c, e.clientX, e.clientY);
    c.p0 = { x: clamp(g.x, 0, w), y: clamp(g.y, 0, h) };
    c.p = { ...c.p0 };
    // A first lift: the grabbed edge comes up a little toward the middle
    const tx = w / 2 - c.p0.x;
    const ty = h / 2 - c.p0.y;
    const tl = Math.hypot(tx, ty) || 1;
    const lift = Math.min(w, h) * 0.3;
    c.target = { x: c.p0.x + (tx / tl) * lift, y: c.p0.y + (ty / tl) * lift };
    curlRef.current = c;
    setCurl({ ...c });
    runCurl();
    drag.current = { i, dx: 0, dy: 0, free: false, lastX: e.clientX, lastT: performance.now() };
    bringToFront(i);
    setLanded(null);
    setHeld(i);
    setFree(false);
    setLean(0);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const c = curlRef.current;
    if (!d.free && c) {
      // Still stuck: the grabbed point follows the pointer and the fold sweeps across
      const q = toLocal(c, e.clientX, e.clientY);
      c.target = q;
      runCurl();
      const geo = foldGeometry({ ...c, p: q }, 0);
      const pulled = Math.hypot(q.x - c.p0.x, q.y - c.p0.y);
      const reach = Math.max(c.w, c.h) * (peelStrength === 'easy' ? 0.9 : peelStrength === 'stubborn' ? 2.8 : 1.7);
      const fullyOff = peelStrength !== 'stubborn' && geo?.gone;
      if (!(fullyOff || pulled > reach)) return;
      // Peeled all the way: the sticker comes free and hangs from the pointer by its grab point
      const a = (c.rot * Math.PI) / 180;
      const ox = c.w / 2 - c.p0.x;
      const oy = c.h / 2 - c.p0.y;
      const centerX = e.clientX + ox * Math.cos(a) - oy * Math.sin(a);
      const centerY = e.clientY + ox * Math.sin(a) + oy * Math.cos(a);
      const pp = toPercent(e.clientX, e.clientY);
      const cp = toPercent(centerX, centerY);
      d.free = true;
      d.dx = cp.x - pp.x;
      d.dy = cp.y - pp.y;
      d.lastX = e.clientX;
      d.lastT = performance.now();
      curlRef.current = null;
      setCurl(null);
      setFree(true);
      setPositions((ps) => ps.map((v, n) => (n === d.i ? { x: clamp(cp.x, 3, 97), y: clamp(cp.y, 4, 96) } : v)));
      return;
    }
    if (!d.free) return;
    const p = toPercent(e.clientX, e.clientY);
    const now = performance.now();
    const vx = (e.clientX - d.lastX) / Math.max(8, now - d.lastT);
    d.lastX = e.clientX;
    d.lastT = now;
    setLean((l) => l * 0.6 + clamp(vx * 12, -14, 14) * 0.4);
    setHolo((h) => h + vx * 12);
    setPositions((ps) => ps.map((q, n) => (n === d.i ? { x: clamp(p.x + d.dx, 3, 97), y: clamp(p.y + d.dy, 4, 96) } : q)));
  };

  const endDrag = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const c = curlRef.current;
    if (c) {
      // Let go while still stuck: the paper springs back down flat
      c.back = true;
      runCurl();
    }
    setHeld(null);
    setFree(false);
    setLean(0);
    if (d.free) {
      stickDown(d.i);
      setMoved(true);
    }
  };

  const onKeyDown = (i: number) => (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!allowPeel) return;
    const step = e.shiftKey ? 8 : 2;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    bringToFront(i);
    setMoved(true);
    setPositions((ps) => ps.map((q, n) => (n === i ? { x: clamp(q.x + m[0], 3, 97), y: clamp(q.y + m[1], 4, 96) } : q)));
  };

  const crinkleAmount = clamp(crinkle ?? 1, 0, 2);
  const reducedMotion = reduced.current;

  return (
    <section className={[styles.root, className].filter(Boolean).join(' ')} aria-label={boardLabel} data-phase={phase}>
      <MaterialFilters id={fid} edge={edge} crinkle={crinkleAmount} paper={paperEdge} />
      <div ref={boardRef} className={styles.board}>
        {stickers.map((s, i) => {
          const pos = positions[i] ?? { x: 50, y: 50 };
          const isHeld = held === i;
          const text = (s.text ?? '').trim();
          const isPicture = !!s.image || PICTURE_SHAPES.includes(s.shape as PictureShape);
          const word: WordShape = WORD_SHAPES.includes(s.shape as WordShape) ? (s.shape as WordShape) : 'pill';
          const label = isPicture ? s.alt || 'Sticker' : text || 'Sticker';
          const material = `url(#${fid}${i % 3})`;
          const tone = s.color && COLORS.includes(s.color) ? s.color : undefined;
          const geo = curl && curl.i === i ? foldGeometry(curl, edge * 3 + 6) : null;
          const style = {
            insetInlineStart: `${pos.x}%`,
            insetBlockStart: `${pos.y}%`,
            zIndex: isHeld || curl?.i === i ? 1000 : order.indexOf(i) + 1,
            '--s': clamp(s.size ?? 1, 0.4, 2.2),
            '--r': `${(s.rotation ?? 0) + (isHeld ? lean : 0)}deg`,
            '--delay': `${Math.min(i, 16) * 60}ms`,
            '--holo': `${holo % 360}deg`,
          } as CSSProperties;

          const content = isPicture ? (
            <span className={styles.picture} data-shape={s.image ? 'image' : s.shape} data-color={tone}>
              {s.image ? (
                <>
                  <span className={styles.imageFallback} aria-hidden="true" />
                  <img
                    className={styles.image}
                    src={s.image}
                    alt=""
                    draggable={false}
                    onError={(e) => {
                      e.currentTarget.style.visibility = 'hidden';
                    }}
                  />
                </>
              ) : (
                <PictureArt shape={s.shape as PictureShape} uid={`${fid}a${i}`} />
              )}
            </span>
          ) : word === 'circle' ? (
            <span className={styles.badge} data-shape="circle" data-caps={s.capitals ? 'true' : 'false'} data-color={tone}>
              <CircleBadge text={text} pathId={`${fid}p${i}`} />
            </span>
          ) : word === 'starburst' ? (
            <span className={styles.badge} data-shape="starburst" data-caps={s.capitals ? 'true' : 'false'} data-color={tone}>
              <span className={styles.badgeText}>{text}</span>
            </span>
          ) : word === 'plain' ? (
            <span className={styles.lettering} data-caps={s.capitals ? 'true' : 'false'} data-color={tone}>
              <span className={styles.text}>{text}</span>
            </span>
          ) : (
            <span className={styles.face} data-shape={word} data-caps={s.capitals ? 'true' : 'false'} data-color={tone}>
              <span className={styles.wordText}>{text}</span>
            </span>
          );

          return (
            <div
              key={i}
              role="button"
              tabIndex={0}
              className={styles.sticker}
              data-shape={isPicture ? (s.image ? 'image' : s.shape) : word}
              data-caps={s.capitals ? 'true' : 'false'}
              data-color={tone}
              data-held={isHeld ? 'true' : 'false'}
              data-free={isHeld && free ? 'true' : 'false'}
              data-movable={allowPeel ? 'true' : 'false'}
              style={style}
              aria-label={label}
              aria-description={allowPeel ? moveHelp : undefined}
              onPointerDown={onPointerDown(i)}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
              onKeyDown={onKeyDown(i)}
            >
              <span className={styles.slap}>
                <span className={styles.land} data-landing={landed === i ? 'true' : 'false'}>
                  <span className={styles.peel}>
                    <span className={styles.die} data-die="" style={{ filter: material, clipPath: geo?.front }}>
                      {content}
                    </span>
                    {geo && (
                      // The lifted part: the same sticker, folded over and seen from its paper back
                      <span className={styles.flap} style={{ transform: reducedMotion ? geo.matrix : geo.curl }} aria-hidden="true">
                        <span className={styles.flapClip} style={{ clipPath: geo.flap }}>
                          <span className={styles.flapBack} style={{ filter: `url(#${fid}b)` }}>
                            {content}
                          </span>
                          <span
                            className={styles.flapShade}
                            style={{ filter: `url(#${fid}b) brightness(0.62)`, WebkitMaskImage: geo.shade, maskImage: geo.shade }}
                          >
                            {content}
                          </span>
                          <span
                            className={styles.flapShade}
                            style={{ filter: `url(#${fid}b) brightness(1.12)`, WebkitMaskImage: geo.shine, maskImage: geo.shine }}
                          >
                            {content}
                          </span>
                        </span>
                      </span>
                    )}
                  </span>
                </span>
              </span>
            </div>
          );
        })}
        {showReset && moved && resetLabel && (
          <button type="button" className={styles.reset} onClick={resetAll} aria-label={resetLabel} title={resetLabel}>
            <svg viewBox="0 0 16 16" className={styles.resetIcon} aria-hidden="true" focusable="false">
              <path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5" fill="none" strokeWidth="1.7" strokeLinecap="round" />
              <path d="M2.6 2.4v3.2h3.2" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>
    </section>
  );
}
