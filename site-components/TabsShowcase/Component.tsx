import { useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import styles from './Component.module.css';

export interface TabsShowcaseTab {
  label: string;
  title: string;
  description: string;
  buttonLabel: string;
  buttonUrl: string;
  linkLabel: string;
  linkUrl: string;
}

export interface TabsShowcaseProps {
  tabs?: TabsShowcaseTab[];
  previousLabel?: string;
  nextLabel?: string;
  className?: string;
}

export const MAX_TABS = 3;

export const defaultTabs: TabsShowcaseTab[] = [
  {
    label: 'Start here',
    title: 'Your story, beautifully told.',
    description: 'Share what makes your work special in a few clear, confident words, and let visitors explore the rest at their own pace.',
    buttonLabel: 'Start exploring',
    buttonUrl: '#',
    linkLabel: 'How it works',
    linkUrl: '#',
  },
  {
    label: 'Features',
    title: 'Everything in one place.',
    description: 'Switch between sections instantly, with smooth transitions and layouts that adapt to any screen.',
    buttonLabel: 'See features',
    buttonUrl: '#',
    linkLabel: 'Compare plans',
    linkUrl: '#',
  },
  {
    label: 'Details',
    title: 'Crafted down to the pixel.',
    description: 'Typography, spacing and color are tuned so every message lands clearly and feels considered.',
    buttonLabel: 'Read specs',
    buttonUrl: '#',
    linkLabel: 'Documentation',
    linkUrl: '#',
  },
];

const shiftClasses = [styles.shift0, styles.shift1, styles.shift2];
const pad = (n: number) => String(n).padStart(2, '0');

const ArrowLeft = () => (
  <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </svg>
);
const ArrowRight = () => (
  <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12h14M12 5l7 7-7 7" />
  </svg>
);
const ArrowUpRight = () => (
  <svg className={styles.iconSmall} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);

export default function TabsShowcase({
  tabs: allTabs = defaultTabs,
  previousLabel = 'Previous',
  nextLabel = 'Next',
  className,
}: TabsShowcaseProps) {
  const tabs = allTabs.slice(0, MAX_TABS); // three sections is the design limit
  const uid = useId();
  const [active, setActive] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const count = tabs.length;
  const current = Math.min(active, Math.max(count - 1, 0));

  const go = (n: number, focus = false) => {
    if (count === 0) return;
    const next = (n + count) % count;
    setActive(next);
    if (focus) tabRefs.current[next]?.focus();
  };

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(current + 1, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(current - 1, true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      go(0, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      go(count - 1, true);
    }
  };

  if (count === 0) return <div className={[styles.root, className].filter(Boolean).join(' ')} />;

  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')}>
      <div className={styles.stage}>
        <div className={[styles.art, shiftClasses[current % shiftClasses.length]].join(' ')}>
          <div className={styles.grain} aria-hidden="true" />
        </div>

        <section className={styles.card}>
          <div className={styles.tabs} role="tablist" onKeyDown={onTabKey}>
            {tabs.map((tab, i) => (
              <button
                key={`${uid}-tab-${i}`}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                className={styles.tab}
                role="tab"
                type="button"
                id={`${uid}-tab-${i}`}
                aria-selected={i === current}
                aria-controls={`${uid}-panel-${i}`}
                tabIndex={i === current ? 0 : -1}
                onClick={() => go(i)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className={styles.panels}>
            {tabs.map((tab, i) => (
              <div
                key={`${uid}-panel-${i}`}
                className={[styles.panel, i === current && styles.panelOn].filter(Boolean).join(' ')}
                role="tabpanel"
                id={`${uid}-panel-${i}`}
                aria-labelledby={`${uid}-tab-${i}`}
                hidden={i !== current}
              >
                <h2 className={styles.title}>{tab.title}</h2>
                <p className={styles.description}>{tab.description}</p>
                <div className={styles.actions}>
                  {tab.buttonLabel ? (
                    <a className={styles.button} href={tab.buttonUrl || '#'}>
                      {tab.buttonLabel}
                      <ArrowRight />
                    </a>
                  ) : null}
                  {tab.linkLabel ? (
                    <a className={styles.link} href={tab.linkUrl || '#'}>
                      {tab.linkLabel}
                      <ArrowUpRight />
                    </a>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className={styles.controls}>
        <div className={styles.nav}>
          <button className={styles.navButton} type="button" aria-label={previousLabel} onClick={() => go(current - 1)}>
            <ArrowLeft />
          </button>
          <button className={styles.navButtonDark} type="button" aria-label={nextLabel} onClick={() => go(current + 1)}>
            <ArrowRight />
          </button>
        </div>
        <div className={styles.progress} aria-hidden="true">
          <span className={styles.progressFill} style={{ inlineSize: `${((current + 1) / count) * 100}%` }} />
        </div>
        <div className={styles.count} aria-live="polite">
          {pad(current + 1)} / {pad(count)}
        </div>
      </div>
    </div>
  );
}
