import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import styles from './Component.module.css';

/** One work hanging on the gallery wall. */
export interface ClapGalleryWork {
  /** Picture of the work. Leave empty to show a painted tone instead. */
  image?: string;
  /** Description of the picture for screen readers. */
  alt?: string;
  /** Title of the work. */
  title?: string;
  /** Artist and year. */
  credit?: string;
  /** Medium and size. */
  medium?: string;
}

export interface ClapGalleryProps {
  /** The works on the wall, in walking order. */
  works?: ClapGalleryWork[];
  /** Whether the lights come on by themselves when the gallery scrolls into view. */
  startLit?: boolean;
  /** How easily a clap is heard, from 1 (only loud claps) to 10 (soft claps). */
  sensitivity?: number;
  /** Text on the quiet button that turns on clap listening. */
  listenLabel?: string;
  /** Text shown on that button while it is listening. */
  listeningLabel?: string;
  /** Text shown when the microphone is blocked or missing. */
  micDeniedLabel?: string;
  /** Label of the light switch. */
  lightsLabel?: string;
  /** Name of the previous button. */
  previousLabel?: string;
  /** Name of the next button. */
  nextLabel?: string;
  className?: string;
}

type MicState = 'idle' | 'requesting' | 'listening' | 'denied' | 'unsupported';

interface AudioRig {
  ctx: AudioContext;
  stream: MediaStream;
  timer: number;
}

const DEFAULT_WORKS: ClapGalleryWork[] = [
  {
    image: 'https://images.unsplash.com/photo-1486718448742-163732cd1544?w=1200&h=1500&fit=crop&q=80',
    alt: 'Two curved terracotta walls rising toward a clear blue sky',
    title: 'Kiln Passage',
    credit: 'Ines Varga, 2021',
    medium: 'Archival pigment print on cotton rag, 90 x 112 cm',
  },
  {
    image: 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?w=1200&h=1200&fit=crop&q=80',
    alt: 'Blue and orange ink clouds billowing through dark water',
    title: 'Undertow No. 4',
    credit: 'Tomas Reyes, 2023',
    medium: 'Ink in water, chromogenic print, 100 x 100 cm',
  },
  {
    image: 'https://images.unsplash.com/photo-1487958449943-2429e8be8625?w=1200&h=1600&fit=crop&q=80',
    alt: 'A white angular building of glass and tile under a pale sky',
    title: 'Fold',
    credit: 'Mara Lindqvist, 2019',
    medium: 'Gelatin silver print, 75 x 100 cm',
  },
  {
    image: 'https://images.unsplash.com/photo-1549490349-8643362247b5?w=1500&h=1250&fit=crop&q=80',
    alt: 'Glossy swirls of magenta, violet and white poured paint',
    title: 'Slow Violet',
    credit: 'Dev Anand, 2022',
    medium: 'Acrylic pour on aluminium panel, 120 x 100 cm',
  },
  {
    image: 'https://images.unsplash.com/photo-1558591710-4b4a1ae0f04d?w=1200&h=1500&fit=crop&q=80',
    alt: 'Soft white ribbed curves flowing diagonally',
    title: 'Drift Study',
    credit: 'Hana Okabe, 2024',
    medium: 'Pigment print on baryta paper, 90 x 112 cm',
  },
];

/* Frame proportions (width / height) cycle so the hang is not uniform. */
const ASPECTS = [0.8, 1, 0.75, 1.2, 0.8];

const STAGE_HELP =
  'L or Space switches the lights. Left and right arrows walk between works. Home and End jump to the first and last.';

/* Walk spring: slightly under-damped so the wall carries a little inertia. */
const SPRING_K = 74;
const SPRING_C = 13.5;
const DIP_MS = 190;
const DOUBLE_WINDOW_MS = 450;
const CONFIRM_SLACK_MS = 190;
const OFFSCREEN_MIC_MS = 20000;

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function Chevron({ back }: { back?: boolean }) {
  return (
    <svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path
        d={back ? 'M12 4.5 6.5 10l5.5 5.5' : 'M8 4.5 13.5 10 8 15.5'}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MicIcon({ off }: { off?: boolean }) {
  return (
    <svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="7.5" y="2.5" width="5" height="9" rx="2.5" />
        <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" />
        {off ? <path d="M3.5 3.5l13 13" /> : null}
      </g>
    </svg>
  );
}

export default function ClapGallery({
  works = DEFAULT_WORKS,
  startLit = true,
  sensitivity = 6,
  listenLabel = 'Listen for claps',
  listeningLabel = 'One clap for lights, two to walk on',
  micDeniedLabel = 'Microphone is off. The switch and arrows do the same.',
  lightsLabel = 'Lights',
  previousLabel = 'Previous work',
  nextLabel = 'Next work',
  className,
}: ClapGalleryProps) {
  const count = works.length;
  const uid = useId();
  const titleId = `${uid}-title`;
  const noteId = `${uid}-note`;

  const [index, setIndex] = useState(0);
  const [lit, setLit] = useState(false);
  const [travelling, setTravelling] = useState(false);
  const [mic, setMic] = useState<MicState>('idle');
  const [announce, setAnnounce] = useState('');
  const [failed, setFailed] = useState<Record<number, boolean>>({});

  const current = clamp(index, 0, Math.max(0, count - 1));
  const work: ClapGalleryWork | undefined = works[current];

  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const meterRef = useRef<HTMLSpanElement>(null);

  const posRef = useRef(0);
  const velRef = useRef(0);
  const targetRef = useRef(0);
  const rafRef = useRef(0);
  const dipTimerRef = useRef(0);
  const countRef = useRef(count);
  const litRef = useRef(lit);
  const travellingRef = useRef(false);
  const reducedRef = useRef(false);
  const mountedRef = useRef(true);
  const startedRef = useRef(false);
  const sensitivityRef = useRef(sensitivity);
  const audioRef = useRef<AudioRig | null>(null);
  const offscreenTimerRef = useRef(0);
  const singleTimerRef = useRef(0);
  const dragRef = useRef({
    id: -1,
    active: false,
    x0: 0,
    pos0: 0,
    pitch: 1,
    lastT: 0,
    lastP: 0,
    v: 0,
  });

  countRef.current = count;
  litRef.current = lit;
  sensitivityRef.current = sensitivity;

  const applyPos = useCallback(() => {
    const el = trackRef.current;
    if (el) el.style.setProperty('--pos', posRef.current.toFixed(4));
  }, []);

  const setTravel = useCallback((v: boolean) => {
    if (travellingRef.current === v) return;
    travellingRef.current = v;
    setTravelling(v);
  }, []);

  const runSpring = useCallback(() => {
    if (rafRef.current) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
      last = now;
      const target = targetRef.current;
      const acc = -SPRING_K * (posRef.current - target) - SPRING_C * velRef.current;
      velRef.current += acc * dt;
      posRef.current += velRef.current * dt;
      if (!Number.isFinite(posRef.current) || !Number.isFinite(velRef.current)) {
        posRef.current = target;
        velRef.current = 0;
      }
      const off = Math.abs(posRef.current - target);
      const speed = Math.abs(velRef.current);
      /* The lights return a little before the wall has fully come to rest. */
      if (off < 0.07 && speed < 0.7) setTravel(false);
      if (off < 0.0015 && speed < 0.02) {
        posRef.current = target;
        velRef.current = 0;
        applyPos();
        rafRef.current = 0;
        setTravel(false);
        return;
      }
      applyPos();
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, [applyPos, setTravel]);

  const goTo = useCallback(
    (to: number) => {
      const n = countRef.current;
      if (n < 1) return;
      const t = clamp(Math.round(to), 0, n - 1);
      if (t === targetRef.current) return;
      targetRef.current = t;
      window.clearTimeout(dipTimerRef.current);
      if (reducedRef.current) {
        posRef.current = t;
        velRef.current = 0;
        applyPos();
        setIndex(t);
        return;
      }
      if (litRef.current && !travellingRef.current) {
        /* Lights dip first, then the wall starts to move. */
        setTravel(true);
        dipTimerRef.current = window.setTimeout(() => {
          setIndex(t);
          runSpring();
        }, DIP_MS);
      } else {
        setTravel(true);
        setIndex(t);
        runSpring();
      }
    },
    [applyPos, runSpring, setTravel],
  );

  const step = useCallback(
    (dir: number, wrap?: boolean) => {
      const n = countRef.current;
      if (n < 2) return;
      let t = targetRef.current + dir;
      if (wrap) t = (t + n) % n;
      goTo(t);
    },
    [goTo],
  );

  const toggleLights = useCallback(() => {
    const next = !litRef.current;
    litRef.current = next;
    setLit(next);
    setAnnounce(`${lightsLabel} ${next ? 'on' : 'off'}`);
  }, [lightsLabel]);

  const actionsRef = useRef({ toggleLights, step });
  actionsRef.current = { toggleLights, step };

  /* Announce the work after a move. */
  const firstAnnounceRef = useRef(true);
  useEffect(() => {
    if (firstAnnounceRef.current) {
      firstAnnounceRef.current = false;
      return;
    }
    const w = works[current];
    if (!w) return;
    setAnnounce(`${w.title ?? ''} ${current + 1} / ${count}`.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  /* Keep the wall in range if the list of works gets shorter. */
  useEffect(() => {
    const max = Math.max(0, count - 1);
    if (targetRef.current > max) {
      targetRef.current = max;
      posRef.current = max;
      velRef.current = 0;
      applyPos();
      setIndex(max);
    }
  }, [count, applyPos]);

  const stopMic = useCallback((next: MicState = 'idle') => {
    const rig = audioRef.current;
    audioRef.current = null;
    window.clearTimeout(singleTimerRef.current);
    singleTimerRef.current = 0;
    if (rig) {
      window.clearInterval(rig.timer);
      rig.stream.getTracks().forEach((t) => t.stop());
      rig.ctx.close().catch(() => undefined);
    }
    if (mountedRef.current) {
      setMic((s) => (s === 'listening' || s === 'requesting' ? next : s));
    }
  }, []);

  /* Reduced motion, in-view lights, off-screen and hidden-tab microphone release. */
  useEffect(() => {
    mountedRef.current = true;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedRef.current = mq.matches;
    const onMq = () => {
      reducedRef.current = mq.matches;
    };
    mq.addEventListener?.('change', onMq);

    let lightTimer = 0;
    const enter = () => {
      window.clearTimeout(offscreenTimerRef.current);
      if (startLit && !startedRef.current) {
        startedRef.current = true;
        lightTimer = window.setTimeout(() => {
          litRef.current = true;
          setLit(true);
        }, 320);
      }
    };
    const leave = () => {
      window.clearTimeout(offscreenTimerRef.current);
      if (audioRef.current) {
        offscreenTimerRef.current = window.setTimeout(() => stopMic('idle'), OFFSCREEN_MIC_MS);
      }
    };

    let io: IntersectionObserver | null = null;
    const el = rootRef.current;
    if (el && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          const e = entries[entries.length - 1];
          if (e.isIntersecting && e.intersectionRatio >= 0.35) enter();
          else if (!e.isIntersecting) leave();
        },
        { threshold: [0, 0.35, 0.6] },
      );
      io.observe(el);
    } else {
      enter();
    }

    const onVisibility = () => {
      if (document.hidden) stopMic('idle');
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mountedRef.current = false;
      mq.removeEventListener?.('change', onMq);
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(lightTimer);
      window.clearTimeout(offscreenTimerRef.current);
      window.clearTimeout(dipTimerRef.current);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      stopMic('idle');
    };
  }, [startLit, stopMic]);

  const startMic = useCallback(async () => {
    type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };
    const Ctor = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!Ctor || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMic('unsupported');
      return;
    }
    setMic('requesting');
    let ctx: AudioContext;
    let stream: MediaStream;
    try {
      ctx = new Ctor();
    } catch {
      setMic('unsupported');
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch {
      ctx.close().catch(() => undefined);
      if (mountedRef.current) setMic('denied');
      return;
    }
    if (!mountedRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => undefined);
      return;
    }
    try {
      await ctx.resume();
    } catch {
      /* stays suspended; the loop below simply reads silence */
    }
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0;
    source.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const rig: AudioRig = { ctx, stream, timer: 0 };
    audioRef.current = rig;

    /* Detector state. */
    let floor = 0.01;
    const history = [0, 0, 0, 0];
    let pendingT = 0;
    let pendingPeak = 0;
    let hold = false;
    let lastOnset = -1e9;
    let firstClapT = -1e9;
    let level = 0;

    const heard = (onsetT: number, now: number) => {
      const meter = meterRef.current;
      if (meter && typeof meter.animate === 'function' && !reducedRef.current) {
        meter.animate([{ opacity: 1, filter: 'brightness(1.9)' }, { opacity: 1, filter: 'brightness(1)' }], {
          duration: 260,
          easing: 'ease-out',
        });
      }
      if (singleTimerRef.current && onsetT - firstClapT <= DOUBLE_WINDOW_MS + 40) {
        window.clearTimeout(singleTimerRef.current);
        singleTimerRef.current = 0;
        actionsRef.current.step(1, true);
        return;
      }
      firstClapT = onsetT;
      const wait = Math.max(0, onsetT + DOUBLE_WINDOW_MS + CONFIRM_SLACK_MS - now);
      singleTimerRef.current = window.setTimeout(() => {
        singleTimerRef.current = 0;
        actionsRef.current.toggleLights();
      }, wait);
    };

    /* Read on a timer, not on animation frames: hearing must not depend on how often the page paints. */
    const tick = () => {
      if (audioRef.current !== rig) return;
      const now = performance.now();
      analyser.getFloatTimeDomainData(buf);
      let peak = 0;
      let sum = 0;
      let dsum = 0;
      let prev = buf[0];
      for (let i = 0; i < buf.length; i += 1) {
        const v = buf[i];
        const a = v < 0 ? -v : v;
        if (a > peak) peak = a;
        sum += v * v;
        const d = v - prev;
        dsum += d * d;
        prev = v;
      }
      const rms = Math.sqrt(sum / buf.length);
      /* Brightness of the sound: the frequency a pure tone with this much sample-to-sample change would have. */
      const ratio = sum > 1e-9 ? dsum / sum : 0;
      const hz = (ctx.sampleRate / Math.PI) * Math.asin(Math.min(1, Math.sqrt(ratio) / 2));

      const s = clamp(Number.isFinite(sensitivityRef.current) ? sensitivityRef.current : 6, 1, 10);
      const t = (s - 1) / 9;
      const overFloor = 12 - 8 * t;
      const minPeak = 0.3 - 0.24 * t;

      if (pendingT) {
        const dt = now - pendingT;
        if (dt < 28 && peak > pendingPeak) pendingPeak = peak;
        if (dt >= 55 && peak < pendingPeak * 0.3) {
          const onset = pendingT;
          pendingT = 0;
          heard(onset, now);
        } else if (dt > 185) {
          /* Still loud: a voice, a chord, a door. Wait for quiet before listening again. */
          pendingT = 0;
          hold = true;
        }
      } else if (hold) {
        if (peak < minPeak * 0.5) hold = false;
      } else {
        const before = history[1];
        if (
          peak > minPeak &&
          peak > floor * overFloor &&
          before < peak * 0.4 &&
          hz > 1400 &&
          now - lastOnset > 110
        ) {
          pendingT = now;
          pendingPeak = peak;
          lastOnset = now;
        } else {
          floor = floor * 0.97 + rms * 0.03;
        }
      }
      history.shift();
      history.push(peak);

      const target = Math.min(1, Math.sqrt(peak) * 1.15);
      level = target > level ? target : level * 0.86;
      const meter = meterRef.current;
      if (meter) meter.style.transform = `scaleX(${Math.max(0.04, level).toFixed(3)})`;

    };
    rig.timer = window.setInterval(tick, 15);
    setMic('listening');
  }, []);

  const onMicClick = useCallback(() => {
    if (mic === 'listening' || mic === 'requesting') stopMic('idle');
    else void startMic();
  }, [mic, startMic, stopMic]);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    switch (e.key) {
      case 'ArrowRight':
        e.preventDefault();
        step(1);
        break;
      case 'ArrowLeft':
        e.preventDefault();
        step(-1);
        break;
      case 'Home':
        e.preventDefault();
        goTo(0);
        break;
      case 'End':
        e.preventDefault();
        goTo(count - 1);
        break;
      case 'l':
      case 'L':
        e.preventDefault();
        toggleLights();
        break;
      case ' ':
        if (e.target === stageRef.current) {
          e.preventDefault();
          toggleLights();
        }
        break;
      default:
    }
  };

  /* Drag the wall. A flick carries its speed into the spring. */
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || count < 1) return;
    const track = trackRef.current;
    let pitch = (stageRef.current?.clientWidth ?? 600) * 0.6;
    if (track && track.children.length > 1) {
      const a = track.children[0] as HTMLElement;
      const b = track.children[1] as HTMLElement;
      const d = Math.abs(b.offsetLeft - a.offsetLeft);
      if (d > 1) pitch = d;
    }
    dragRef.current = {
      id: e.pointerId,
      active: false,
      x0: e.clientX,
      pos0: posRef.current,
      pitch,
      lastT: performance.now(),
      lastP: posRef.current,
      v: 0,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (d.id !== e.pointerId) return;
    const dx = e.clientX - d.x0;
    if (!d.active) {
      if (Math.abs(dx) < 8 || count < 2) return;
      d.active = true;
      d.x0 = e.clientX;
      d.pos0 = posRef.current;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* capture is a nicety */
      }
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      window.clearTimeout(dipTimerRef.current);
      velRef.current = 0;
      setTravel(true);
      return;
    }
    let p = d.pos0 - dx / d.pitch;
    const max = count - 1;
    if (p < 0) p *= 0.35;
    else if (p > max) p = max + (p - max) * 0.35;
    const now = performance.now();
    const dt = (now - d.lastT) / 1000;
    if (dt > 0.004) {
      const inst = (p - d.lastP) / dt;
      d.v = d.v * 0.6 + inst * 0.4;
      d.lastT = now;
      d.lastP = p;
    }
    posRef.current = p;
    applyPos();
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (d.id !== e.pointerId) return;
    d.id = -1;
    if (!d.active) {
      if (cancelled) return;
      const hit = (e.target as HTMLElement).closest?.('[data-slot]');
      if (hit) {
        const i = Number(hit.getAttribute('data-slot'));
        if (Number.isFinite(i) && i !== targetRef.current) goTo(i);
      }
      return;
    }
    d.active = false;
    const stale = performance.now() - d.lastT > 120;
    const v = cancelled || stale ? 0 : clamp(d.v, -6, 6);
    const p = posRef.current;
    const from = Math.round(d.pos0);
    let t = Math.round(p + v * 0.12);
    if (t === from && Math.abs(p - d.pos0) > 0.16) t = from + (p > d.pos0 ? 1 : -1);
    t = clamp(t, 0, count - 1);
    targetRef.current = t;
    if (reducedRef.current) {
      posRef.current = t;
      velRef.current = 0;
      applyPos();
      setIndex(t);
      setTravel(false);
      return;
    }
    velRef.current = v;
    setIndex(t);
    runSpring();
  };

  const lightOn = lit && !travelling;
  const listening = mic === 'listening';
  const blocked = mic === 'denied' || mic === 'unsupported';

  return (
    <section
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      aria-labelledby={work?.title ? titleId : undefined}
      aria-roledescription="gallery"
    >
      <div className={styles.room} onKeyDown={onKeyDown}>
        <div className={styles.wall}>
          <div
            ref={stageRef}
            className={styles.stage}
            tabIndex={0}
            role="group"
            aria-label={work?.title || undefined}
            aria-description={STAGE_HELP}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => endDrag(e, false)}
            onPointerCancel={(e) => endDrag(e, true)}
          >
            <div className={styles.rail} aria-hidden="true" />
            <div ref={trackRef} className={styles.track}>
              {works.map((w, i) => {
                const on = lightOn && i === current;
                const near = lightOn && Math.abs(i - current) === 1;
                const hasImage = Boolean(w.image) && !failed[i];
                const slotStyle = {
                  '--i': i,
                  '--a': ASPECTS[i % ASPECTS.length],
                } as CSSProperties;
                return (
                  <div
                    key={i}
                    className={styles.slot}
                    style={slotStyle}
                    data-slot={i}
                    aria-hidden={i === current ? undefined : true}
                  >
                    <div className={[styles.pool, on ? styles.poolOn : ''].filter(Boolean).join(' ')} aria-hidden="true" />
                    <div className={styles.fixture} aria-hidden="true">
                      <span className={[styles.lens, on ? styles.lensOn : ''].filter(Boolean).join(' ')} />
                    </div>
                    <div className={[styles.hang, i === current ? '' : styles.hangAway].filter(Boolean).join(' ')}>
                      <div
                        className={[styles.shadow, on ? styles.shadowOn : ''].filter(Boolean).join(' ')}
                        aria-hidden="true"
                      />
                      <figure
                        className={[styles.work, on ? styles.workOn : '', near ? styles.workNear : '']
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <div className={styles.mat}>
                          <div
                            className={[styles.art, styles[`tone${i % 5}`]].filter(Boolean).join(' ')}
                            role={!hasImage && w.alt ? 'img' : undefined}
                            aria-label={!hasImage && w.alt ? w.alt : undefined}
                          >
                            {hasImage ? (
                              <img
                                className={styles.image}
                                src={w.image}
                                alt={w.alt ?? ''}
                                loading={Math.abs(i - current) <= 1 ? 'eager' : 'lazy'}
                                decoding="async"
                                draggable={false}
                                onError={() => setFailed((f) => ({ ...f, [i]: true }))}
                              />
                            ) : null}
                          </div>
                        </div>
                      </figure>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={[styles.label, lightOn ? styles.labelOn : '', travelling ? styles.labelAway : '']
              .filter(Boolean)
              .join(' ')}>
            <div key={current} className={styles.labelInner}>
              {work?.title ? (
                <h3 id={titleId} className={styles.title}>
                  {work.title}
                </h3>
              ) : null}
              {work?.credit ? <p className={styles.credit}>{work.credit}</p> : null}
              {work?.medium ? <p className={styles.medium}>{work.medium}</p> : null}
            </div>
          </div>
        </div>

        <div className={styles.bar}>
          <button
            type="button"
            className={styles.switch}
            role="switch"
            aria-checked={lit}
            onClick={toggleLights}
          >
            <span className={[styles.switchTrack, lit ? styles.switchTrackOn : ''].filter(Boolean).join(' ')} aria-hidden="true">
              <span className={[styles.switchThumb, lit ? styles.switchThumbOn : ''].filter(Boolean).join(' ')} />
            </span>
            <span className={styles.switchText}>{lightsLabel}</span>
          </button>

          <div className={styles.nav}>
            <button
              type="button"
              className={styles.navButton}
              aria-label={previousLabel}
              disabled={count < 2 || current === 0}
              onClick={() => step(-1)}
            >
              <Chevron back />
            </button>
            <span className={styles.counter} aria-hidden="true">
              {count ? current + 1 : 0} / {count}
            </span>
            <button
              type="button"
              className={styles.navButton}
              aria-label={nextLabel}
              disabled={count < 2 || current === count - 1}
              onClick={() => step(1)}
            >
              <Chevron />
            </button>
          </div>

          <div className={styles.mic}>
            <button
              type="button"
              className={[styles.micButton, listening ? styles.micButtonOn : ''].filter(Boolean).join(' ')}
              aria-pressed={listening}
              aria-busy={mic === 'requesting' || undefined}
              aria-describedby={blocked ? noteId : undefined}
              disabled={mic === 'unsupported'}
              onClick={onMicClick}
            >
              <MicIcon off={blocked} />
              <span className={styles.micText}>{listening ? listeningLabel : listenLabel}</span>
              {listening ? (
                <span className={styles.meter} aria-hidden="true">
                  <span ref={meterRef} className={styles.meterFill} />
                </span>
              ) : null}
            </button>
            {blocked ? (
              <p id={noteId} className={styles.micNote} role="status">
                {micDeniedLabel}
              </p>
            ) : null}
          </div>
        </div>

        <p className={styles.srOnly} aria-live="polite">
          {announce}
        </p>
      </div>
    </section>
  );
}
