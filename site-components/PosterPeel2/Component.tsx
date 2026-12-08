import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import styles from './Component.module.css';

export interface PosterPeelSheet {
  /** The one big word printed across the sheet. */
  word: string;
  /** The line of copy under or beside the word. */
  line: string;
}

export interface PosterPeelDetail {
  label: string;
  value: string;
}

export interface PosterPeelProps {
  /** Names the section for screen readers; nothing is printed on the wall. */
  title?: string;
  /** The stack of pasted sheets, top one first. */
  posters?: PosterPeelSheet[];
  /** Small print on every sheet: the series or run name. */
  series?: string;
  /** Small print on every sheet: where and when. */
  venue?: string;
  /** Printed details on the first and second sheets. */
  details?: PosterPeelDetail[];
  /** Photo on the last sheet. Leave empty for a printed tone instead. */
  image?: string;
  /** Description of that photo. */
  imageAlt?: string;
  /** How many screen heights the peel is scrubbed over. */
  scrollLength?: number;
  /** How closely the peel follows the scrollbar. */
  glide?: 'none' | 'soft' | 'long';
  /** Paper grain and wall mottle. */
  wallTexture?: boolean;
  /** Start each sheet with its corner already lifted. */
  cornerLifted?: boolean;
  className?: string;
}

const DEFAULT_POSTERS: PosterPeelSheet[] = [
  { word: 'PRINT', line: 'Posters for the public wall' },
  { word: 'PASTE', line: 'Wheat, water and a wide brush' },
  { word: 'PEEL', line: 'Every layer leaves a trace' },
  { word: 'AGAIN', line: 'The wall keeps the record' },
];

const DEFAULT_DETAILS: PosterPeelDetail[] = [
  { label: 'Doors', value: '19:00' },
  { label: 'Entry', value: 'Free' },
  { label: 'Paper', value: 'A1 / 90g' },
];

const DEFAULT_IMAGE =
  'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1200&h=900&fit=crop&q=80';

const GLIDE: Record<'none' | 'soft' | 'long', number> = { none: 1, soft: 0.14, long: 0.07 };

/** Lift corner, travel direction across the sheet, cycled over the stack. */
const CORNERS: number[][] = [
  [1, 0, -1, 0.82],
  [1, 1, -1, -0.9],
  [0, 0, 1, 0.86],
];
/** Paste-up slop: each sheet sits a few pixels off the one below. */
const OFFSETS: number[][] = [
  [0, 0, -0.5],
  [7, -5, 0.9],
  [-6, 6, -1.1],
  [5, 9, 0.5],
];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeIO = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const two = (n: number) => String(n).padStart(2, '0');

export default function PosterPeel({
  title = 'Layers on a public wall',
  posters = DEFAULT_POSTERS,
  series = 'Street Series 2026',
  venue = 'Hall 4 — Open late',
  details = DEFAULT_DETAILS,
  image = DEFAULT_IMAGE,
  imageAlt = 'A concrete facade photographed from below',
  scrollLength = 4,
  glide = 'soft',
  wallTexture = true,
  cornerLifted = true,
  className,
}: PosterPeelProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const sectionRef = useRef<HTMLElement | null>(null);
  const rafRef = useRef(0);
  const targetRef = useRef(0);
  const currentRef = useRef(0);

  const [progress, setProgress] = useState(0);
  const [stageH, setStageH] = useState(720);
  const [width, setWidth] = useState(1280);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [inView, setInView] = useState(true);
  const [imageOk, setImageOk] = useState(true);

  useEffect(() => setImageOk(true), [image]);

  /* ------------------------- reduced motion ------------------------- */
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduceMotion(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  /* ----------------------------- measure ---------------------------- */
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof window === 'undefined') return undefined;
    const measure = () => {
      const h = window.innerHeight || 720;
      const w = section.clientWidth || 1280;
      setStageH((prev) => (prev === h ? prev : h));
      setWidth((prev) => (prev === w ? prev : w));
    };
    measure();
    window.addEventListener('resize', measure);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(section);
    return () => {
      window.removeEventListener('resize', measure);
      if (ro) ro.disconnect();
    };
  }, []);

  /* ---------------------- stop work off-screen ---------------------- */
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => setInView(entries.some((e) => e.isIntersecting)),
      { rootMargin: '240px' },
    );
    io.observe(section);
    return () => io.disconnect();
  }, []);

  /* --------------------------- scroll scrub -------------------------- */
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof window === 'undefined') return undefined;
    if (reduceMotion || !inView) return undefined;
    const smoothing = GLIDE[glide] ?? GLIDE.soft;

    const read = () => {
      const r = section.getBoundingClientRect();
      const travel = r.height - (window.innerHeight || 0);
      targetRef.current = travel > 0 ? clamp(-r.top / travel) : 0;
    };
    const tick = () => {
      const d = targetRef.current - currentRef.current;
      currentRef.current =
        Math.abs(d) < 0.0004 ? targetRef.current : currentRef.current + d * smoothing;
      setProgress(currentRef.current);
      rafRef.current =
        currentRef.current === targetRef.current ? 0 : requestAnimationFrame(tick);
    };
    const onScroll = () => {
      read();
      if (!rafRef.current) rafRef.current = requestAnimationFrame(tick);
    };

    read();
    currentRef.current = targetRef.current;
    setProgress(targetRef.current);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, [glide, reduceMotion, inView]);

  /* ---------------------------- the stack ---------------------------- */
  const sheets = posters.length > 0 ? posters : [{ word: '', line: '' }];
  const count = sheets.length;
  const peels = Math.max(0, count - 1);
  const t0 = 0.05;
  const t1 = 0.93;
  const slot = peels > 0 ? (t1 - t0) / peels : 1;
  const screens =
    peels === 0 ? 1 : Math.max(2, Math.min(10, Math.max(scrollLength || 4, peels * 0.9 + 1)));

  const p = reduceMotion ? t0 + slot * 0.31 : progress;
  const seg = (a: number, b: number) => clamp((p - a) / (b - a));
  const peelT = Array.from({ length: peels }, (_, i) =>
    seg(t0 + i * slot + slot * 0.06, t0 + (i + 1) * slot - slot * 0.1),
  );
  let active = peelT.findIndex((t) => t < 1);
  if (active < 0) active = peels;

  const compact = width < 760;
  const availH = Math.round(stageH * (compact ? 0.84 : 0.88));
  const widthCap = Math.round(width * (compact ? 0.88 : 0.62));
  let ph = Math.round(Math.min(availH, widthCap * 1.414));
  let pw = Math.round(ph / 1.414);
  if (pw > widthCap) {
    pw = widthCap;
    ph = Math.round(pw * 1.414);
  }
  const u = pw / 100;
  const m = Math.round(u * 6);
  const lab = Math.max(12, Math.round(u * 2.3));

  /* ----------------------- half-plane clipping ----------------------- */
  const clipHalf = (C: number[], uu: number[], d: number, keepPos: boolean) => {
    const rect = [
      [0, 0],
      [pw, 0],
      [pw, ph],
      [0, ph],
    ];
    const g = (q: number[]) =>
      ((q[0] - C[0]) * uu[0] + (q[1] - C[1]) * uu[1] - d) * (keepPos ? 1 : -1);
    const out: number[][] = [];
    for (let k = 0; k < 4; k++) {
      const a = rect[k];
      const b = rect[(k + 1) % 4];
      const ga = g(a);
      const gb = g(b);
      if (ga >= 0) out.push(a);
      if (ga >= 0 !== gb >= 0) {
        const t = ga / (ga - gb);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  };
  const poly = (pts: number[][]) =>
    pts.length < 3
      ? 'polygon(0 0, 0 0, 0 0)'
      : `polygon(${pts.map((q) => `${q[0].toFixed(2)}px ${q[1].toFixed(2)}px`).join(', ')})`;

  const peelState = (i: number) => {
    const cfg = CORNERS[i % CORNERS.length];
    const C = [cfg[0] * pw, cfg[1] * ph];
    const len = Math.hypot(cfg[2], cfg[3]) || 1;
    const uu = [cfg[2] / len, cfg[3] / len];
    const corners4 = [
      [0, 0],
      [pw, 0],
      [pw, ph],
      [0, ph],
    ];
    const D = Math.max(...corners4.map((q) => (q[0] - C[0]) * uu[0] + (q[1] - C[1]) * uu[1]));
    const raw = peelT[i];
    const pre = cornerLifted
      ? i === 0
        ? 0.075
        : /* The corner curls up gently over the first quarter of the slot; a
             short, eased-out ramp made it pop up in a single scroll step. */
          0.03 * easeIO(clamp((p - (t0 + i * slot)) / (slot * 0.25)))
      : 0;
    const dn = pre + (1.06 - pre) * easeIO(raw);
    return { C, uu, D, d: D * dn, dn, raw };
  };

  /* --------------------------- compositions -------------------------- */
  const monoRow = (items: string[], cls: string, style?: CSSProperties) => (
    <div className={cls} style={{ fontSize: lab, gap: Math.round(u * 2), ...style }}>
      {items.filter(Boolean).map((t, k) => (
        <span className={styles.monoItem} key={k}>
          {t}
        </span>
      ))}
    </div>
  );

  const fitBlock = (len: number, boxW: number, maxH: number, base: number) => {
    if (len < 1) return Math.round(base);
    const fs = Math.sqrt((maxH * boxW) / (len * 0.53 * 1.08));
    return Math.max(12, Math.round(Math.min(base, fs)));
  };

  const wordSize = (boxed: number, len: number, cap: number, k = 0.64) => {
    const want = boxed / (Math.max(1, len) * k);
    const floor = Math.max(16, Math.round(u * 7));
    const size = Math.min(want, cap);
    return size < floor ? { fs: floor, wrap: true } : { fs: Math.round(size), wrap: false };
  };

  const composition = (i: number) => {
    const sheet = sheets[i];
    const word = sheet.word || '';
    const line = sheet.line || '';
    const no = two(i + 1);
    const kind = i === count - 1 ? 'D' : (['A', 'B', 'C'][i % 3] as 'A' | 'B' | 'C');
    const pad = { padding: m } as CSSProperties;

    if (kind === 'A') {
      const { fs, wrap } = wordSize(pw - m * 1.6, word.length, ph * 0.3);
      return (
        <div className={styles.compA} style={pad}>
          <div
            className={styles.disc}
            style={{
              insetInlineEnd: -pw * 0.16,
              insetBlockStart: ph * 0.07,
              width: pw * 0.82,
              height: pw * 0.82,
            }}
          />
          {monoRow(compact ? [no, series] : [no, venue, series], styles.monoRowInk)}
          <div
            className={styles.lineInk}
            style={{
              fontSize: fitBlock(line.length, pw * 0.5, ph * 0.28, u * 5.4),
              maxWidth: pw * 0.5,
              marginBlockStart: m * 0.7,
            }}
          >
            {line}
          </div>
          <div className={styles.spacer} />
          <div
            className={wrap ? styles.wordInkWrap : styles.wordInk}
            style={{ fontSize: fs, marginInlineStart: -Math.round(fs * 0.055) }}
          >
            {word}
          </div>
          <div className={styles.rule} style={{ marginBlock: m * 0.55 }} />
          <div
            className={styles.detailGrid}
            style={{ fontSize: lab, gap: Math.round(u * 3), marginBlockEnd: m * 0.6 }}
          >
            {details.slice(0, 3).map((d, k) => (
              <div className={styles.detailCell} key={k}>
                <span className={styles.detailLabel}>{d.label}</span>
                <span className={styles.detailValue}>{d.value}</span>
              </div>
            ))}
          </div>
          {monoRow([series, `${no} / ${two(count)}`], styles.monoRowQuiet)}
        </div>
      );
    }

    if (kind === 'B') {
      const { fs, wrap } = wordSize(ph - m * 2, word.length, pw * 0.5, 0.66);
      return (
        <div className={styles.compB}>
          <div
            className={wrap ? styles.wordRotWrap : styles.wordRot}
            style={{
              insetInlineStart: Math.round(m * 0.5),
              insetBlockStart: ph - m,
              width: ph - m * 2,
              fontSize: fs,
            }}
          >
            {word}
          </div>
          <div
            className={styles.compBCol}
            style={{ insetInlineStart: pw * (compact ? 0.44 : 0.54), insetInlineEnd: m, insetBlock: m }}
          >
            {monoRow(compact ? [no] : [no, series], styles.monoRowPaper)}
            <div className={styles.bigNumeral} style={{ fontSize: Math.round(u * 20) }}>
              {no}
            </div>
            <div
              className={styles.linePaper}
              style={{
                fontSize: fitBlock(line.length, pw * 0.44, ph * 0.3, u * 4.6),
                marginBlockStart: m * 0.5,
              }}
            >
              {line}
            </div>
            <div className={styles.spacer} />
            <div className={styles.detailList} style={{ fontSize: lab }}>
              {details.map((d, k) => (
                <div className={styles.detailRow} key={k}>
                  <span className={styles.detailLabelAlt}>{d.label}</span>
                  <span className={styles.detailValueAlt}>{d.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (kind === 'C') {
      const { fs, wrap } = wordSize(pw - m * 1.4, word.length, ph * 0.34);
      const bandH = Math.round(ph * 0.52);
      return (
        <div className={styles.compC}>
          <div className={styles.band} style={{ height: bandH }} />
          <div className={styles.compCInner} style={pad}>
          {monoRow(compact ? [no] : [no, venue], styles.monoRowOnBand)}
          {wrap ? (
            <div className={styles.wordInkWrap} style={{ fontSize: fs, marginBlockStart: m }}>
              {word}
            </div>
          ) : (
            <>
              <div
                className={styles.wordOnBand}
                style={{
                  fontSize: fs,
                  insetInlineStart: Math.round(m * 0.6),
                  insetBlockStart: bandH - fs * 0.74,
                }}
              >
                {word}
              </div>
              <div
                className={styles.wordBelowBand}
                style={{
                  fontSize: fs,
                  insetInlineStart: Math.round(m * 0.6),
                  insetBlockStart: bandH,
                  height: Math.round(fs * 0.2),
                }}
              >
                <div style={{ transform: `translateY(${-fs * 0.74}px)` }}>{word}</div>
              </div>
            </>
          )}
          <div className={styles.spacer} />
          <div className={styles.compCFoot} style={{ gap: m }}>
            <div
              className={styles.lineInk}
              style={{ fontSize: fitBlock(line.length, pw * 0.55, ph * 0.2, u * 4.8) }}
            >
              {line}
            </div>
            <div className={styles.compCNote} style={{ fontSize: lab }}>
              {`${no} / ${two(count)} · ${series}`}
            </div>
          </div>
          {monoRow([series, venue], styles.monoRowQuiet, { marginBlockStart: m * 0.6 })}
          </div>
        </div>
      );
    }

    const { fs, wrap } = wordSize(pw - m * 1.6, word.length, ph * 0.24);
    return (
      <div className={styles.compD} style={pad}>
        {monoRow(compact ? [no, series] : [no, venue, series], styles.monoRowInk)}
        <div
          className={wrap ? styles.wordInkWrap : styles.wordInk}
          style={{ fontSize: fs, marginInlineStart: -Math.round(fs * 0.055), marginBlockStart: m * 0.4 }}
        >
          {word}
        </div>
        <div className={styles.compDRow} style={{ gap: m * 0.6, marginBlockStart: m * 0.3 }}>
          <div
            className={styles.lineInk}
            style={{
              fontSize: fitBlock(line.length, pw * 0.62, ph * 0.16, u * 4.8),
              maxWidth: pw * 0.62,
            }}
          >
            {line}
          </div>
          <div className={styles.dot} style={{ width: u * 7, height: u * 7 }} />
        </div>
        <div className={styles.imageSlot} style={{ marginBlock: m * 0.7 }}>
          {image && imageOk ? (
            <img
              className={styles.image}
              src={image}
              alt={imageAlt}
              draggable="false"
              loading="lazy"
              onError={() => setImageOk(false)}
            />
          ) : (
            <div className={styles.imageFallback} />
          )}
        </div>
        {monoRow([series, `${no} / ${two(count)}`], styles.monoRowQuiet)}
      </div>
    );
  };

  /* ------------------------------ sheets ----------------------------- */
  const renderSheet = (i: number) => {
    const [ox, oy, rot] = OFFSETS[i % OFFSETS.length];
    const isPeeling = i < peels;
    const st = isPeeling ? peelState(i) : null;
    /* The flap leaves on its own stretch of scroll: from just before the fold
       clears the far corner until just after the next slot starts, which also
       uses the idle gap between peels. A short exit read as a snap. */
    const exitT = isPeeling ? seg(t0 + i * slot + slot * 0.7, t0 + (i + 1) * slot + slot * 0.05) : 0;
    /* A sheet that has fully left stays in place, hidden, so the stack always
       holds one sheet per poster, in poster order. */
    const gone = !!st && exitT >= 1;
    const lifted = !gone && !!st && st.d > 0.5;
    /* Every sheet always carries its print. Drawing only the active sheet and
       the next one left deeper sheets blank, and their edges (visible through the
       paste-up offsets) snapped between blank and printed as the stack advanced. */
    const needsComp = true;

    let remainClip = 'none';
    let flap: ReactNode = null;
    let under: ReactNode = null;
    let bend: ReactNode = null;

    if (st && lifted) {
      const { C, uu, d } = st;
      remainClip = poly(clipHalf(C, uu, d, true));
      const peeledPts = clipHalf(C, uu, d, false);
      const k = C[0] * uu[0] + C[1] * uu[1] + d;
      const a = 1 - 2 * uu[0] * uu[0];
      const b = -2 * uu[0] * uu[1];
      const dd = 1 - 2 * uu[1] * uu[1];
      const e = 2 * k * uu[0];
      const f2 = 2 * k * uu[1];
      const ang = Math.atan2(-uu[0], uu[1]);
      const dir = [Math.sin(ang), -Math.cos(ang)];
      const L = Math.abs(pw * dir[0]) + Math.abs(ph * dir[1]) || 1;
      const tAt = (q: number[]) =>
        (((q[0] - pw / 2) * dir[0] + (q[1] - ph / 2) * dir[1]) / L) * 100 + 50;
      const P0 = [C[0] + d * uu[0], C[1] + d * uu[1]];
      const tf = tAt(P0);
      const tc = tAt(C);
      const span = tc - tf;
      const at = (r: number) => (tf + span * r).toFixed(2);
      /* No fade: at the end of the peel the flap keeps full opacity and is pulled
         off the stage along the fold direction, starting slowly while it is still
         attached and accelerating away, so it never sweeps across in one step. */
      const slide = exitT;
      const pull = easeIO(slide) * (pw + ph) * 0.8;
      /* The flap stays solid, but the shadow it casts on the next sheet must go
         with it: once the fold passes the far corner every gradient stop lies
         past the sheet, which painted the whole next poster in the darkest
         shade until the old sheet was removed, then snapped back. */
      /* Shading also grows with the curl, so it never switches on as the
         corner first lifts. */
      const growK = clamp(d / 60);
      const shadowK = (1 - slide) * growK;
      const angDeg = (ang * 180) / Math.PI;
      const shadowLen = Math.min(d, 26 + d * 0.12);

      flap = (
        <div
          className={styles.flap}
          style={{
            filter: `drop-shadow(${3 + d * 0.02}px ${6 + d * 0.035}px ${8 + d * 0.04}px rgba(18, 18, 17, ${(0.3 * growK).toFixed(3)}))`,
            transform: `translate(${uu[0] * pull}px, ${uu[1] * pull}px)`,
          }}
        >
          <div
            className={styles.flapBack}
            style={{
              width: pw,
              height: ph,
              transform: `matrix(${a}, ${b}, ${b}, ${dd}, ${e}, ${f2})`,
              clipPath: poly(peeledPts),
            }}
          >
            {needsComp ? <div className={styles.flapGhost}>{composition(i)}</div> : null}
            <div className={styles.flapFibre} />
            <div
              className={styles.flapShade}
              style={{
                backgroundImage: `linear-gradient(${angDeg}deg, rgba(255,255,255,0) ${at(0)}%, rgba(255,255,255,0.58) ${at(0.06)}%, rgba(255,255,255,0.12) ${at(0.3)}%, rgba(0,0,0,0.045) ${at(0.75)}%, rgba(0,0,0,0.11) ${at(1)}%)`,
              }}
            />
          </div>
        </div>
      );
      under = (
        <div
          className={styles.foldShadow}
          style={{
            width: pw,
            height: ph,
            clipPath: poly(peeledPts),
            backgroundImage: `linear-gradient(${angDeg}deg, rgba(18,18,17,${(0.36 * shadowK).toFixed(3)}) ${tf.toFixed(2)}%, rgba(18,18,17,${(0.1 * shadowK).toFixed(3)}) ${(tf + ((shadowLen * 0.35) / L) * 100).toFixed(2)}%, rgba(18,18,17,0) ${(tf + (shadowLen / L) * 100).toFixed(2)}%)`,
          }}
        />
      );
      bend = (
        <div
          className={styles.bendShade}
          style={{
            clipPath: remainClip,
            backgroundImage: `linear-gradient(${angDeg}deg, rgba(0,0,0,${(0.13 * shadowK).toFixed(3)}) ${tf.toFixed(2)}%, rgba(0,0,0,0) ${(tf - (14 / L) * 100).toFixed(2)}%)`,
          }}
        />
      );
    }

    return (
      <div
        className={styles.sheet}
        key={i}
        style={{
          insetInlineStart: -pw / 2 + ox,
          insetBlockStart: -ph / 2 + oy,
          width: pw,
          height: ph,
          transform: `rotate(${rot}deg)`,
          zIndex: count - i,
          visibility: gone ? 'hidden' : undefined,
        }}
      >
        {under}
        <div className={styles.sheetFace} style={{ clipPath: remainClip }}>
          {needsComp ? composition(i) : null}
          <div className={styles.sheetSheen} />
          {wallTexture ? (
            <svg className={styles.sheetGrain} width="100%" height="100%" aria-hidden="true">
              <rect width="100%" height="100%" filter={`url(#${uid}-grain)`} />
            </svg>
          ) : null}
        </div>
        {bend}
        {flap}
      </div>
    );
  };

  const sectionHeight = reduceMotion ? stageH : Math.round(stageH * screens);
  const sceneX = Math.round(width * 0.5);
  const sceneY = Math.round(stageH * 0.5);

  return (
    <section
      ref={sectionRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      aria-label={title}
      style={{ height: `${sectionHeight}px` }}
    >
      <div className={styles.sticky} style={{ height: `${stageH}px` }}>
        <svg className={styles.defs} width="0" height="0" aria-hidden="true">
          <defs>
            <filter id={`${uid}-grain`} x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
              <feColorMatrix
                type="matrix"
                values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.55 0"
              />
            </filter>
            <filter id={`${uid}-wall`} x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="4" seed="3" />
              <feColorMatrix
                type="matrix"
                values="0 0 0 0 0.3  0 0 0 0 0.3  0 0 0 0 0.28  0 0 0 0.5 0"
              />
            </filter>
          </defs>
        </svg>

        {wallTexture ? (
          <svg className={styles.wallGrain} width="100%" height="100%" aria-hidden="true">
            <rect width="100%" height="100%" filter={`url(#${uid}-wall)`} />
            <rect width="100%" height="100%" filter={`url(#${uid}-grain)`} opacity="0.5" />
          </svg>
        ) : null}
        <div className={styles.wallLight} aria-hidden="true" />

        <ol className={styles.srOnly}>
          {sheets.map((s, i) => (
            <li key={i}>{s.line ? `${s.word} — ${s.line}` : s.word}</li>
          ))}
        </ol>

        <div
          className={styles.scene}
          aria-hidden="true"
          style={{ insetInlineStart: sceneX, insetBlockStart: sceneY }}
        >
          <div
            className={styles.stackShadow}
            style={{
              insetInlineStart: -pw / 2 - 12,
              insetBlockStart: -ph / 2 - 6,
              width: pw + 26,
              height: ph + 22,
            }}
          />
          <div className={styles.stack}>{sheets.map((_, i) => renderSheet(i))}</div>
        </div>

      </div>
    </section>
  );
}
