import { useEffect, useRef } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Component.module.css';

export interface EyesClickToCopyButtonProps {
  label?: string;
  link?: string;
  openInNewTab?: boolean;
  className?: string;
}

function Action({
  link,
  openInNewTab,
  className,
  events,
  elementRef,
  children,
}: {
  link?: string;
  openInNewTab?: boolean;
  className: string;
  events?: HTMLAttributes<HTMLElement>;
  elementRef?: (node: HTMLElement | null) => void;
  children: ReactNode;
}) {
  if (link && link.trim()) {
    return (
      <a
        ref={elementRef}
        className={className}
        href={link}
        {...(openInNewTab ? { target: '_blank', rel: 'noreferrer noopener' } : {})}
        {...events}
      >
        {children}
      </a>
    );
  }
  return (
    <button ref={elementRef} type="button" className={className} {...events}>
      {children}
    </button>
  );
}

export default function EyesClickToCopyButton({
  label = "Click to Copy",
  link = '#',
  openInNewTab = false,
  className,
}: EyesClickToCopyButtonProps) {
  const elementRef = useRef<HTMLElement | null>(null);
  const pupilRefs = useRef<(HTMLSpanElement | null)[]>([]);

  // Pupils follow the pointer while the button is on screen (not with reduced motion).
  useEffect(() => {
    const el = elementRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let visible = false;
    const onMove = (event: PointerEvent) => {
      if (!visible) return;
      for (const pupil of pupilRefs.current) {
        const eye = pupil?.parentElement;
        if (!pupil || !eye) continue;
        const box = eye.getBoundingClientRect();
        const dx = event.clientX - (box.left + box.width / 2);
        const dy = event.clientY - (box.top + box.height / 2);
        const angle = Math.atan2(dy, dx);
        const reach = Math.min(Math.hypot(dx, dy) / 8, box.width * 0.3);
        pupil.style.translate = `${Math.cos(angle) * reach}px ${Math.sin(angle) * reach}px`;
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    observer.observe(el);
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('pointermove', onMove);
    };
  }, []);
  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')}>
      <Action
        link={link}
        openInNewTab={openInNewTab}
        className={styles.button}
        elementRef={(node) => {
          elementRef.current = node;
        }}
      >
        <span className={styles.label}>{label}</span>
        <span className={styles.eyes} aria-hidden="true">
          {[0, 1].map((index) => (
            <span key={index} className={styles.eye}>
              <span
                ref={(node) => {
                  pupilRefs.current[index] = node;
                }}
                className={styles.pupil}
              />
            </span>
          ))}
        </span>
      </Action>
    </div>
  );
}
