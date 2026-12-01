import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import styles from './Component.module.css';

export interface HandCrushPosterProps {
  /** The big word printed on the poster. */
  posterHeadline?: string;
  /** The name line at the foot of the poster. */
  posterName?: string;
  /** The date line under the name. */
  posterDate?: string;
  /** Headline of the message the crushed poster uncovers. */
  revealHeadline?: string;
  /** Sentence of the message the crushed poster uncovers. */
  revealText?: string;
  /** Label of the button in the uncovered message. */
  actionLabel?: string;
  /** Where that button goes. */
  actionLink?: string;
  /** Label of the button that turns the camera on. */
  cameraButtonLabel?: string;
  /** Line shown instead when the camera is blocked or missing. */
  cameraOffMessage?: string;
  /** 1 means the hand has to fill the picture, 10 folds the poster from far away. */
  handSensitivity?: number;
  /** Off means the poster only folds on a tap or a key press. */
  crushWithHand?: boolean;
  className?: string;
}

type Phase = 'intact' | 'crushing' | 'open';
type Camera = 'idle' | 'starting' | 'live' | 'blocked' | 'unsupported';
type Vars = CSSProperties & Record<string, string | number>;

const PANELS = 14;
const FOLD = 0.69;
const DUST = 10;

export default function HandCrushPoster({
  posterHeadline = 'Coming soon',
  posterName = 'Nocturne — the late room',
  posterDate = 'Doors open 14 March',
  revealHeadline = 'You got in early.',
  revealText =
    'The late room opens on 14 March with twelve seats a night. Leave your name and one of them is held for you in the first week.',
  actionLabel = 'Hold me a seat',
  actionLink = '#',
  cameraButtonLabel = 'Use my camera',
  cameraOffMessage = 'Camera is off — tap the poster to crush it.',
  handSensitivity = 7,
  crushWithHand = true,
  className,
}: HandCrushPosterProps) {
  const [phase, setPhase] = useState<Phase>('intact');
  const [camera, setCamera] = useState<Camera>('idle');
  const [squeeze, setSqueeze] = useState(0);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const revealRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const phaseRef = useRef<Phase>('intact');
  const squeezeRef = useRef(0);
  const calmRef = useRef(false);
  const busyRef = useRef(false);
  const frameRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  // The sheet is a stack of upright panels; folding swings each one toward the middle.
  const panels = useMemo(
    () =>
      Array.from({ length: PANELS }, (unused, index) => {
        const offset = (index + 0.5) / PANELS - 0.5;
        return {
          key: index,
          lit: index % 2 === 0,
          box: {
            insetInlineStart: `${(index / PANELS) * 100}%`,
            inlineSize: `${100 / PANELS}%`,
          } as CSSProperties,
          face: {
            inlineSize: `${PANELS * 100}%`,
            insetInlineStart: `${-index * 100}%`,
          } as CSSProperties,
          vars: {
            '--shift': (-offset * PANELS * FOLD * 100).toFixed(1),
            '--dir': index % 2 === 0 ? 1 : -1,
          } as Vars,
        };
      }),
    [],
  );

  const stopCamera = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) stream.getTracks().forEach((track) => track.stop());
    const video = videoRef.current;
    if (video) video.srcObject = null;
  }, []);

  const settle = useCallback((value: number) => {
    squeezeRef.current = value;
    setSqueeze(value);
  }, []);

  const finish = useCallback(() => {
    phaseRef.current = 'open';
    setPhase('open');
  }, []);

  const crush = useCallback(() => {
    if (phaseRef.current !== 'intact') return;
    phaseRef.current = 'crushing';
    busyRef.current = true;
    stopCamera();
    setCamera((was) => (was === 'live' ? 'idle' : was));

    if (calmRef.current) {
      settle(0);
      finish();
      return;
    }

    settle(1);
    setPhase('crushing');
    timerRef.current = window.setTimeout(finish, 1300);
  }, [finish, settle, stopCamera]);

  // Tap and keyboard: fold the sheet over three quarters of a second, then crush it.
  const foldByTap = useCallback(() => {
    if (phaseRef.current !== 'intact' || busyRef.current) return;
    if (calmRef.current) {
      crush();
      return;
    }
    busyRef.current = true;
    stopCamera();
    setCamera((was) => (was === 'live' ? 'idle' : was));

    const from = squeezeRef.current;
    const start = performance.now();
    const step = (time: number) => {
      const t = Math.min(1, (time - start) / 760);
      settle(from + (1 - from) * t * t * (3 - 2 * t));
      if (t < 1) {
        frameRef.current = requestAnimationFrame(step);
      } else {
        busyRef.current = false;
        crush();
      }
    };
    frameRef.current = requestAnimationFrame(step);
  }, [crush, settle, stopCamera]);

  const startCamera = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCamera('unsupported');
      return;
    }
    setCamera('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
        audio: false,
      });
      if (phaseRef.current !== 'intact') {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setCamera('live');
    } catch {
      setCamera('blocked');
    }
  }, []);

  // Follow the visitor's motion setting: no folding, the message simply takes the poster's place.
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const read = () => {
      calmRef.current = query.matches;
    };
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      stopCamera();
    },
    [stopCamera],
  );

  useEffect(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (camera !== 'live' || !video || !stream) return;
    video.srcObject = stream;
    const started = video.play();
    if (started && typeof started.catch === 'function') started.catch(() => undefined);
  }, [camera]);

  // Track the hand: keep a slow picture of the still room and measure what stands in front
  // of it, counting a moving hand too. The nearer the hand, the tighter the fold.
  // Nothing leaves the browser; the small picture is read and thrown away frame by frame.
  useEffect(() => {
    if (camera !== 'live' || phase !== 'intact') return;

    const width = 48;
    const height = 36;
    const total = width * height;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const maskCtx = maskRef.current ? maskRef.current.getContext('2d') : null;
    const paint = maskCtx ? maskCtx.createImageData(width, height) : null;

    const steps = Math.min(10, Math.max(1, Math.round(handSensitivity)));
    const full = 0.22 - (steps - 1) * 0.019;
    const faint = 0.015;

    const room = new Float32Array(total);
    const now = new Uint8Array(total);
    const before = new Uint8Array(total);
    let frame = 0;
    let seen = 0;
    let held = 0;
    let last = 0;
    let visible = true;

    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.15 },
    );
    if (rootRef.current) observer.observe(rootRef.current);

    const tick = (time: number) => {
      frame = requestAnimationFrame(tick);
      if (!visible || time - last < 55) return;
      last = time;

      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth) return;
      ctx.drawImage(video, 0, 0, width, height);
      const { data } = ctx.getImageData(0, 0, width, height);
      for (let i = 0, p = 0; p < total; i += 4, p += 1) {
        now[p] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
      }

      seen += 1;
      // The first moment is the camera settling its exposure: learn the room, judge nothing.
      if (seen <= 12) {
        for (let p = 0; p < total; p += 1) room[p] += (now[p] - room[p]) * 0.4;
        before.set(now);
        return;
      }

      let covered = 0;
      let moving = 0;
      for (let p = 0; p < total; p += 1) {
        const near = Math.abs(now[p] - room[p]) > 16;
        if (near) covered += 1;
        if (Math.abs(now[p] - before[p]) > 14) moving += 1;
        // Learn the empty room quickly, but keep whatever is standing in front of it.
        room[p] += (now[p] - room[p]) * (near ? 0.004 : 0.06);
        if (paint) {
          const q = p * 4;
          paint.data[q] = 226;
          paint.data[q + 1] = 92;
          paint.data[q + 2] = 60;
          paint.data[q + 3] = near ? 150 : 0;
        }
      }
      before.set(now);
      if (paint && maskCtx) maskCtx.putImageData(paint, 0, 0);

      // The whole picture changing at once is a light being switched, not a hand.
      if (covered / total > 0.74) {
        room.set(now);
        settle(0);
        return;
      }

      const share = Math.max(covered / total, (moving / total) * 1.3);
      const target = Math.min(1, Math.max(0, (share - faint) / (full - faint)));

      if (calmRef.current) {
        if (target > 0.92) crush();
        return;
      }

      const next = squeezeRef.current + (target - squeezeRef.current) * 0.35;
      settle(next);
      // Holding the hand near the camera for about half a second closes it, so the
      // visitor never has to find an exact distance.
      held = next > 0.78 ? held + 1 : 0;
      if (held >= 10) crush();
    };

    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [camera, phase, handSensitivity, crush, settle]);

  useEffect(() => {
    if (phase !== 'open') return;
    const root = rootRef.current;
    const panel = revealRef.current;
    if (!root || !panel) return;
    if (document.activeElement && root.contains(document.activeElement)) {
      panel.focus({ preventScroll: true });
    }
  }, [phase]);

  const intact = phase === 'intact';

  // Step the big word down so a long headline still sits inside the sheet, one word per line.
  const longestWord = posterHeadline
    .trim()
    .split(/\s+/)
    .reduce((longest, word) => Math.max(longest, word.length), 1);
  const headlineScale = Math.max(
    0.34,
    Math.min(1, 8.7 / longestWord, 46 / Math.max(posterHeadline.trim().length, 1)),
  );

  const rootVars: Vars = {
    '--squeeze': squeeze.toFixed(3),
    '--headline-scale': headlineScale.toFixed(3),
  };

  const printed = (
    <>
      <span className={styles.ink} aria-hidden="true" />
      <span className={styles.halftone} aria-hidden="true" />
      <span className={styles.grain} aria-hidden="true" />
      <span className={styles.sheetBody}>
        <span className={styles.headline}>{posterHeadline}</span>
        <span className={styles.foot}>
          <span className={styles.rule} aria-hidden="true" />
          {posterName ? <span className={styles.name}>{posterName}</span> : null}
          {posterDate ? <span className={styles.date}>{posterDate}</span> : null}
        </span>
      </span>
    </>
  );

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')} style={rootVars}>
      <div className={styles.stage}>
        <div
          className={[styles.reveal, intact ? '' : styles.revealOn].filter(Boolean).join(' ')}
          ref={revealRef}
          tabIndex={-1}
          aria-live="polite"
        >
          <span className={styles.revealRule} aria-hidden="true" />
          <h3 className={styles.revealHeadline}>{revealHeadline}</h3>
          <p className={styles.revealText}>{revealText}</p>
          <a className={styles.action} href={actionLink || '#'}>
            {actionLabel}
          </a>
        </div>

        <div className={styles.slot}>
          <span
            className={[styles.patch, intact ? '' : styles.patchOn].filter(Boolean).join(' ')}
            aria-hidden="true"
          />
          <span
            className={[styles.cast, phase === 'open' ? styles.castGone : ''].filter(Boolean).join(' ')}
            aria-hidden="true"
          />

          <button
            type="button"
            className={[styles.sheet, phase === 'open' ? styles.sheetGone : ''].filter(Boolean).join(' ')}
            onClick={foldByTap}
            disabled={!intact}
            aria-label={[posterHeadline, posterName, posterDate].filter(Boolean).join('. ')}
            aria-description="Move a hand toward the camera, or press Enter, to fold the poster shut and read what is behind it."
          >
            <span
              className={[styles.band, phase === 'crushing' ? styles.bandFalling : ''].filter(Boolean).join(' ')}
              aria-hidden="true"
            >
              <span className={styles.bandBack} />
              {panels.map((panel) => (
                <span
                  key={panel.key}
                  className={[styles.panel, panel.lit ? styles.panelLit : styles.panelShade].join(' ')}
                  style={{ ...panel.box, ...panel.vars }}
                >
                  <span className={styles.panelFace} style={panel.face}>
                    {printed}
                  </span>
                </span>
              ))}
            </span>
          </button>

          {phase === 'crushing' ? (
            <span className={styles.dust} aria-hidden="true">
              {Array.from({ length: DUST }, (unused, index) => {
                const vars: Vars = {
                  '--dx': (((index % 5) - 2) * 7 + (index % 2 ? 3 : -3)).toFixed(1),
                  '--dd': `${(0.22 + (index % 5) * 0.05).toFixed(2)}s`,
                };
                return <span key={index} className={styles.mote} style={vars} />;
              })}
            </span>
          ) : null}
        </div>

        {crushWithHand && intact ? (
          <div className={styles.dock}>
            <div className={styles.lens} hidden={camera !== 'live'}>
              <video ref={videoRef} className={styles.feed} muted playsInline aria-hidden="true" />
              <canvas ref={maskRef} className={styles.mask} width={48} height={36} aria-hidden="true" />
              <span className={styles.lensRing} aria-hidden="true" />
            </div>
            {camera === 'idle' || camera === 'starting' ? (
              <button type="button" className={styles.camButton} onClick={startCamera} disabled={camera === 'starting'}>
                <span className={styles.camDot} aria-hidden="true" />
                {cameraButtonLabel}
              </button>
            ) : null}
            {camera === 'blocked' || camera === 'unsupported' ? <p className={styles.note}>{cameraOffMessage}</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
