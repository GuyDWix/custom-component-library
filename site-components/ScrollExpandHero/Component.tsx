import { useEffect, useRef, useState } from 'react';
import styles from './Component.module.css';

export interface ScrollExpandHeroProps {
  /** First line of the giant headline. It slides away to the left. */
  lineOne?: string;
  /** Second line of the giant headline. It slides away to the right. */
  lineTwo?: string;
  /** Photo that grows from a small tile to fill the screen. */
  image?: string;
  /** Description of the photo for screen readers. */
  imageAlt?: string;
  /** Optional looping video shown instead of the photo. The photo is used as its poster. */
  video?: string;
  /** Short statement that appears once the photo fills the screen. */
  title?: string;
  /** A sentence or two under the statement. */
  body?: string;
  /** Words on the button. Leave empty to hide it. */
  ctaLabel?: string;
  /** Where the button goes. */
  ctaHref?: string;
  /** Small note in the top corner at the start. */
  cornerStart?: string;
  /** Small note in the opposite top corner. */
  cornerEnd?: string;
  /** How much scrolling the whole reveal takes. */
  scrollLength?: 'short' | 'medium' | 'long';
  className?: string;
}

const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const span = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));

export default function ScrollExpandHero({
  lineOne = 'Above the',
  lineTwo = 'cloud line',
  image = 'https://images.unsplash.com/photo-1519681393784-d120267933ba?w=2400&h=1500&fit=crop',
  imageAlt = 'A snow-covered peak under a sky full of stars',
  video = '',
  title = 'Eleven huts, one ridge, no signal.',
  body = 'A seven-day traverse for people who would rather earn the view. Small groups, mountain guides, and dinner waiting at 2,400 metres.',
  ctaLabel = 'Plan the traverse',
  ctaHref = '#plan',
  cornerStart = 'Alta Via Nord',
  cornerEnd = 'Open June to September',
  scrollLength = 'medium',
  className,
}: ScrollExpandHeroProps) {
  const rootRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLSpanElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const oneRef = useRef<HTMLSpanElement>(null);
  const twoRef = useRef<HTMLSpanElement>(null);
  const riseOneRef = useRef<HTMLSpanElement>(null);
  const riseTwoRef = useRef<HTMLSpanElement>(null);
  const cornersRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // One loop reads the scroll position, eases toward it and writes every moving style.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || reduce) return;
    let raf = 0;
    let visible = true;
    let began = 0;
    let p = -1;

    const frame = (now: number) => {
      raf = 0;
      if (!began) began = now;
      const introT = span(now - began, 150, 1550);
      const intro = 1 - Math.pow(1 - introT, 4);

      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const range = rect.height - vh;
      const target = range > 0 ? span(-rect.top, 0, range) : 0;
      p = p < 0 ? target : p + (target - p) * 0.16;
      if (Math.abs(target - p) < 0.0004) p = target;

      const w = el.clientWidth || 1280;
      const portrait = w / vh < 0.85;
      const cutBlock = portrait ? 31 : 25;
      const cutInline = portrait ? 17 : 35;
      const grow = 1 - inOut(span(p, 0.04, 0.64));
      const ib = (cutBlock + (50 - cutBlock) * (1 - intro)) * grow;
      const ii = (cutInline + (50 - cutInline) * (1 - intro)) * grow;
      const round = 22 * (1 - span(p, 0.3, 0.64));
      const slide = inOut(span(p, 0.02, 0.62)) * w * 0.7;
      const rise = (1 - intro) * 108;

      if (mediaRef.current) mediaRef.current.style.clipPath = `inset(${ib}% ${ii}% ${ib}% ${ii}% round ${round}px)`;
      if (innerRef.current) innerRef.current.style.transform = `scale(${1.3 - 0.3 * inOut(span(p, 0, 0.7)) + 0.12 * (1 - intro)})`;
      if (scrimRef.current) scrimRef.current.style.opacity = String(span(p, 0.5, 0.8));
      if (headRef.current) headRef.current.style.opacity = String(1 - span(p, 0.5, 0.64));
      if (oneRef.current) oneRef.current.style.transform = `translate3d(${-slide}px, 0, 0)`;
      if (twoRef.current) twoRef.current.style.transform = `translate3d(${slide}px, 0, 0)`;
      if (riseOneRef.current) riseOneRef.current.style.transform = `translateY(${rise}%)`;
      if (riseTwoRef.current) riseTwoRef.current.style.transform = `translateY(${rise}%)`;
      if (cornersRef.current) cornersRef.current.style.opacity = String(intro * (1 - span(p, 0.02, 0.16)));
      if (captionRef.current) {
        captionRef.current.style.opacity = String(span(p, 0.68, 0.84));
        captionRef.current.style.transform = `translateY(${56 * (1 - inOut(span(p, 0.66, 0.9)))}px)`;
        captionRef.current.style.pointerEvents = p > 0.7 ? 'auto' : 'none';
      }
      if (barRef.current) barRef.current.style.transform = `scaleX(${p})`;

      if (visible) raf = requestAnimationFrame(frame);
    };

    const io = new IntersectionObserver((entries) => {
      visible = !!entries[0]?.isIntersecting;
      if (visible && !raf) raf = requestAnimationFrame(frame);
      const v = videoRef.current;
      if (v) {
        if (visible) v.play().catch(() => undefined);
        else v.pause();
      }
    });
    io.observe(el);
    raf = requestAnimationFrame(frame);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [reduce]);

  const mediaNode = video ? (
    <video
      ref={videoRef}
      className={styles.fill}
      src={video}
      poster={image || undefined}
      muted
      loop
      playsInline
      aria-label={imageAlt || undefined}
    />
  ) : image ? (
    <img className={styles.fill} src={image} alt={imageAlt} draggable={false} />
  ) : null;

  const caption = (
    <>
      {title ? <p className={styles.title}>{title}</p> : null}
      {body ? <p className={styles.body}>{body}</p> : null}
      {ctaLabel ? (
        <a className={styles.cta} href={ctaHref}>
          {ctaLabel}
          <svg className={styles.ctaIcon} viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </a>
      ) : null}
    </>
  );

  if (reduce) {
    return (
      <section ref={rootRef} className={[styles.rootStill, className].filter(Boolean).join(' ')}>
        <h2 className={styles.headlineStill}>
          {lineOne} {lineTwo}
        </h2>
        <div className={styles.mediaStill}>
          {mediaNode}
          <span className={`${styles.scrim} ${styles.scrimStill}`} />
          <div className={styles.captionStill}>{caption}</div>
        </div>
      </section>
    );
  }

  const lengthClass =
    scrollLength === 'short' ? styles.short : scrollLength === 'long' ? styles.long : styles.medium;

  return (
    <section ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')}>
      <div className={[styles.track, lengthClass].join(' ')}>
      <div className={styles.sticky}>
        <div ref={mediaRef} className={styles.media} style={{ clipPath: 'inset(50% 50% 50% 50% round 22px)' }}>
          <div ref={innerRef} className={styles.mediaInner}>
            {mediaNode}
          </div>
          <span ref={scrimRef} className={styles.scrim} style={{ opacity: 0 }} />
        </div>

        <h2 ref={headRef} className={styles.headline}>
          <span ref={oneRef} className={styles.clipOne}>
            <span ref={riseOneRef} className={styles.line} style={{ transform: 'translateY(108%)' }}>
              {lineOne}
            </span>
          </span>
          <span ref={twoRef} className={`${styles.clipOne} ${styles.clipTwo}`}>
            <span ref={riseTwoRef} className={styles.line} style={{ transform: 'translateY(108%)' }}>
              {lineTwo}
            </span>
          </span>
        </h2>

        {cornerStart || cornerEnd ? (
          <div ref={cornersRef} className={styles.corners} style={{ opacity: 0 }}>
            <span>{cornerStart}</span>
            <span>{cornerEnd}</span>
          </div>
        ) : null}

        <div ref={captionRef} className={styles.caption} style={{ opacity: 0 }}>
          {caption}
        </div>

        <span ref={barRef} className={styles.bar} style={{ transform: 'scaleX(0)' }} aria-hidden="true" />
      </div>
      </div>
    </section>
  );
}
