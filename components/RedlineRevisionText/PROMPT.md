Create a custom element called "Redline Revision Text". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: sentence with edits (text, optional replacement word), handwritten note. Add other settings if they help.

The site owner must be able to select and style each of these separately: sentence text, handwritten replacement words, handwritten note.

```tsx
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AnimationEvent, CSSProperties, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface RedlineSegment {
  text: string;
  replacement?: string;
}

export interface RedlineRevisionTextProps {
  segments?: RedlineSegment[];
  note?: string;
  className?: string;
}

export const defaultSegments: RedlineSegment[] = [
  { text: 'We write ' },
  { text: 'copy', replacement: 'stories' },
  { text: ' that ' },
  { text: 'nobody reads', replacement: 'people remember' },
  { text: ', ' },
  { text: 'eventually', replacement: 'from line one' },
  { text: '.' },
];

type Phase = 'final' | 'idle' | 'run';
type Cue = { strikeAt: number; caretAt: number; writeAt: number; writeFor: number };

const START = 0.5;
const STRIKE = 0.55;
const GAP = 0.45;

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const isEdit = (s: RedlineSegment) => Boolean(s.replacement && s.replacement !== s.text);
const typeScale = (chars: number) => Math.min(1, Math.max(0.5, Math.sqrt(70 / Math.max(chars, 1))));
const sec = (n: number) => `${n.toFixed(2)}s`;
const leadingPunct = (text: string) => /^[.,;:!?)\]»”’…]+/.exec(text)?.[0] ?? '';
const cx = (...names: (string | false)[]) => names.filter(Boolean).join(' ');

function buildCues(segments: RedlineSegment[]) {
  let t = START;
  const cues = segments.map((s): Cue | null => {
    if (!isEdit(s)) return null;
    const strikeAt = t;
    const caretAt = t + (s.text.trim() ? STRIKE * 0.8 : 0);
    const writeAt = caretAt + 0.2;
    const writeFor = Math.min(1.6, Math.max(0.5, 0.3 + (s.replacement ?? '').length * 0.045));
    t = writeAt + writeFor + GAP;
    return { strikeAt, caretAt, writeAt, writeFor };
  });
  return { cues, end: t - GAP + 0.15 };
}

export default function RedlineRevisionText({
  segments = defaultSegments,
  note = 'Sharper. Ship it. — R.',
  className,
}: RedlineRevisionTextProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>('final');
  const [visible, setVisible] = useState(true);
  const [done, setDone] = useState(false);
  const [runId, setRunId] = useState(0);
  const doneRef = useRef(false);

  const { cues, end } = useMemo(() => buildCues(segments), [segments]);
  const lastEdit = cues.reduce((last, c, i) => (c ? i : last), -1);
  const hasEdits = lastEdit >= 0;
  const finalText = segments.map((s) => (isEdit(s) ? s.replacement : s.text)).join('');

  useIsoLayoutEffect(() => {
    if (!hasEdits || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPhase((p) => (query.matches ? 'final' : p === 'final' ? 'idle' : p));
    sync();
    query.addEventListener?.('change', sync);
    return () => query.removeEventListener?.('change', sync);
  }, [hasEdits]);

  useEffect(() => {
    const node = rootRef.current;
    if (!node || phase === 'final') return;
    if (typeof IntersectionObserver === 'undefined') {
      setPhase('run');
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        setVisible(entry.isIntersecting);
        if (entry.isIntersecting) setPhase((p) => (p === 'idle' ? 'run' : p));
        else if (doneRef.current) {
          doneRef.current = false;
          setDone(false);
          setPhase('idle');
        }
      },
      { threshold: 0.35 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [phase === 'final']);

  const replay = useCallback(() => {
    doneRef.current = false;
    setDone(false);
    setRunId((r) => r + 1);
    setPhase('run');
  }, []);

  const onPointerEnter = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && phase === 'run' && done) replay();
  };

  const onAnimationEnd = (e: AnimationEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).dataset.last === '1') {
      doneRef.current = true;
      setDone(true);
    }
  };

  const run = phase === 'run';
  const idle = phase === 'idle';
  const rootStyle = {
    '--rrt-play': visible ? 'running' : 'paused',
    '--rrt-scale': typeScale(finalText.length).toFixed(3),
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      className={cx(styles.root, className ?? false)}
      style={rootStyle}
      onPointerEnter={onPointerEnter}
      onAnimationEnd={onAnimationEnd}
    >
      <div className={styles.sheet}>
        <div className={styles.grain} aria-hidden="true" />

        <p className={styles.srOnly}>{finalText}</p>
        <p key={runId} className={styles.sentence} aria-hidden="true">
          {segments.map((s, i) => {
            const cue = cues[i];
            const lead = cues[i - 1] ? leadingPunct(s.text) : '';
            if (!cue) return <span key={i}>{s.text.slice(lead.length)}</span>;
            const tail = cues[i + 1] ? '' : leadingPunct(segments[i + 1]?.text ?? '');
            const cueStyle = {
              '--strike-at': sec(cue.strikeAt),
              '--write-at': sec(cue.writeAt),
              '--write-for': sec(cue.writeFor),
              '--mark-at': sec(cue.writeAt + cue.writeFor - 0.05),
            } as CSSProperties;
            const last = i === lastEdit && !note;
            const marked = i === lastEdit;
            return (
              <span key={i} className={styles.glue}>
              <span className={styles.edit} style={cueStyle}>
                <span className={styles.old}>
                  {s.text && (
                    <span className={cx(styles.strike, idle && styles.strikeIdle, run && styles.strikeRun)}>{s.text}</span>
                  )}
                </span>
                <span className={styles.insertWrap}>
                  <span
                    className={cx(
                      styles.insert,
                      idle && styles.insertIdle,
                      run && styles.insertRun,
                      marked && styles.mark,
                      marked && idle && styles.markIdle,
                      marked && run && styles.markRun,
                    )}
                    data-last={last ? '1' : undefined}
                  >
                    {s.replacement}
                  </span>
                </span>
              </span>
              {tail}
              </span>
            );
          })}
        </p>

        {note && (
          <p key={`n${runId}`} className={styles.noteRow} aria-hidden="true">
            <span
              className={cx(styles.note, idle && styles.noteIdle, run && styles.noteRun)}
              style={{ '--write-at': sec(end), '--write-for': sec(0.9) } as CSSProperties}
              data-last={hasEdits ? '1' : undefined}
            >
              {note}
            </span>
          </p>
        )}
        {note && <p className={styles.srOnly}>{note}</p>}
      </div>
    </div>
  );
}
```

```css
.root {
  --accent: #ec4a1d;
  --ink: #111111;
  --rrt-font-type: 'Archivo', 'Helvetica Neue', Arial, sans-serif;
  --rrt-font-hand: 'Mansalva', 'Bradley Hand', 'Segoe Print', 'Noteworthy', cursive;
  --rrt-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  position: relative;
  container-type: inline-size;
  inline-size: 100%;
  box-sizing: border-box;
  color: var(--ink);
  font-family: var(--rrt-font-type);
}

.sheet {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  box-sizing: border-box;
  padding-block: clamp(40px, 9cqi, 112px) clamp(40px, 8cqi, 104px);
  padding-inline: clamp(20px, 7cqi, 88px);
  background: #eeece8;
  text-align: center;
}

.sheet::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background:
    radial-gradient(90% 70% at 30% 20%, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0) 60%),
    radial-gradient(80% 60% at 80% 95%, rgba(120, 112, 100, 0.12) 0%, rgba(120, 112, 100, 0) 70%);
}

.grain {
  position: absolute;
  inset: 0;
  z-index: -1;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.3  0 0 0 0 0.29  0 0 0 0 0.27  0 0 0 .6 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
  background-size: 220px 220px;
  opacity: 0.38;
  mix-blend-mode: multiply;
  pointer-events: none;
}

.srOnly {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

.sentence {
  margin: 0;
  margin-inline: auto;
  max-inline-size: 86cqi;
  padding-block-start: 0.6em;
  font-size: clamp(26px, calc(6.2cqi * var(--rrt-scale, 1)), 72px);
  font-weight: 900;
  line-height: 2.05;
  letter-spacing: -0.02em;
  word-spacing: 0.06em;
  text-transform: uppercase;
  text-wrap: balance;
  overflow-wrap: break-word;
  color: var(--ink);
}

.sentence::selection {
  background: color-mix(in srgb, var(--accent) 28%, transparent);
}

.glue {
  white-space: nowrap;
}

.edit {
  white-space: normal;
  position: relative;
  display: inline-grid;
  max-inline-size: 100%;
  justify-items: center;
  line-height: 0.98;
  vertical-align: baseline;
}

.old {
  grid-area: 1 / 1;
  align-self: end;
  max-inline-size: 100%;
  min-block-size: 0.98em;
  color: var(--ink);
}

.strike {
  margin-inline: -0.14em;
  padding-inline: 0.14em;
  background-image: linear-gradient(
    -2deg,
    transparent 41%,
    color-mix(in srgb, var(--accent) 80%, transparent) 42.5%,
    var(--accent) 45%,
    var(--accent) 55%,
    color-mix(in srgb, var(--accent) 80%, transparent) 57.5%,
    transparent 59%
  );
  background-repeat: no-repeat;
  background-position: 0 54%;
  background-size: 100% 0.62em;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}

.strikeIdle {
  background-size: 0% 0.62em;
}

.strikeRun {
  animation: rrtStrike 0.5s cubic-bezier(0.6, 0.05, 0.35, 1) var(--strike-at) both;
  animation-play-state: var(--rrt-play, running);
}

.insertWrap {
  grid-area: 1 / 1;
  align-self: start;
  max-inline-size: 100%;
  transform: translateY(calc(-100% + 0.1em)) rotate(-3deg);
  font-family: var(--rrt-font-hand);
  font-size: 0.86em;
  font-weight: 400;
  letter-spacing: 0;
  line-height: 1.05;
  text-align: center;
  text-transform: none;
  white-space: normal;
  overflow-wrap: anywhere;
}

.insert {
  display: inline-block;
  padding-inline: 0.12em 0.22em;
  padding-block-end: 0.14em;
  color: var(--accent);
  -webkit-text-stroke: 0.035em var(--accent);
  paint-order: stroke fill;
}

.insertIdle {
  clip-path: inset(-30% 102% -30% -6%);
}

.insertRun {
  animation: rrtWrite var(--write-for) cubic-bezier(0.45, 0.05, 0.3, 1) var(--write-at) both;
  animation-play-state: var(--rrt-play, running);
}

.mark {
  background-image: linear-gradient(-1.5deg, transparent 30%, var(--accent) 34%, var(--accent) 70%, transparent 74%);
  background-repeat: no-repeat;
  background-position: 0.08em 100%;
  background-size: calc(100% - 0.2em) 0.2em;
}

.markIdle {
  background-size: 0% 0.2em;
}

.markRun {
  animation:
    rrtWrite var(--write-for) cubic-bezier(0.45, 0.05, 0.3, 1) var(--write-at) both,
    rrtMark 0.45s var(--rrt-ease-out) var(--mark-at) both;
  animation-play-state: var(--rrt-play, running);
}

.noteRow {
  margin: 0;
  margin-block-start: clamp(8px, 2.4cqi, 28px);
}

.note {
  display: inline-block;
  max-inline-size: 100%;
  padding-inline: 0.1em 0.3em;
  font-family: var(--rrt-font-hand);
  font-size: clamp(22px, 4.2cqi, 44px);
  font-weight: 400;
  -webkit-text-stroke: 0.03em var(--accent);
  line-height: 1.25;
  color: var(--accent);
  transform: rotate(-2deg);
  overflow-wrap: anywhere;
}

.noteIdle {
  clip-path: inset(-30% 102% -30% -6%);
}

.noteRun {
  animation: rrtWrite var(--write-for) cubic-bezier(0.45, 0.05, 0.3, 1) var(--write-at) both;
  animation-play-state: var(--rrt-play, running);
}

@container (max-width: 480px) {
  .sentence {
    line-height: 2.2;
  }
}

@keyframes rrtStrike {
  from {
    background-size: 0% 0.62em;
  }
  to {
    background-size: 100% 0.62em;
  }
}

@keyframes rrtMark {
  from {
    background-size: 0% 0.2em;
  }
  to {
    background-size: calc(100% - 0.2em) 0.2em;
  }
}

@keyframes rrtWrite {
  from {
    clip-path: inset(-30% 102% -30% -6%);
    filter: blur(1.2px);
    opacity: 0.6;
  }
  60% {
    filter: blur(0);
    opacity: 1;
  }
  to {
    clip-path: inset(-30% -6% -30% -6%);
    filter: blur(0);
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .strikeRun,
  .insertRun,
  .markRun,
  .noteRun {
    animation: none;
  }
}
```
