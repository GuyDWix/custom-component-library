import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import styles from './Component.module.css';

export interface TabStageLink {
  label: string;
  url: string;
  caption: string;
  image: string;
}

export interface TabStageSocialLink {
  label: string;
  url: string;
}

export interface TabStageProps {
  logoText?: string;
  links?: TabStageLink[];
  socialLinks?: TabStageSocialLink[];
  contactEmail?: string;
  contactAddress?: string;
  revealSpeed?: 'quick' | 'medium' | 'slow';
  linkStagger?: 'tight' | 'normal' | 'loose';
  letterRoll?: 'italic' | 'plain' | 'off';
  imagePreview?: boolean;
  linkNumbers?: boolean;
  height?: 'compact' | 'standard' | 'tall';
  displayFont?: 'Instrument Serif' | 'Fraunces' | 'Inter';
  linkWeight?: 'light' | 'regular' | 'medium';
  linkSize?: 'medium' | 'large' | 'huge';
  className?: string;
}

type Vars = CSSProperties & Record<string, string | number>;

interface Layer {
  idx: number;
  key: number;
  still: boolean;
}

const DEFAULT_LINKS: TabStageLink[] = [
  {
    label: 'Work',
    url: '#work',
    caption: 'Selected projects 2014—2026',
    image: 'https://images.unsplash.com/photo-1779641774851-9bd6c763e4e1?w=900&h=1100&fit=crop&q=80',
  },
  {
    label: 'Studio',
    url: '#studio',
    caption: 'The people and the process',
    image: 'https://images.unsplash.com/photo-1787499684271-5197624d22fc?w=900&h=1100&fit=crop&q=80',
  },
  {
    label: 'Journal',
    url: '#journal',
    caption: 'Notes on material and light',
    image: 'https://images.unsplash.com/photo-1762967015556-4b3cfadb1f06?w=900&h=1100&fit=crop&q=80',
  },
  {
    label: 'Services',
    url: '#services',
    caption: 'Architecture · Interiors · Objects',
    image: 'https://images.unsplash.com/photo-1521194263619-39ecc5b55c61?w=900&h=1100&fit=crop&q=80',
  },
  {
    label: 'Contact',
    url: '#contact',
    caption: 'Start a conversation',
    image: 'https://images.unsplash.com/photo-1773168754421-206a58d35bec?w=900&h=1100&fit=crop&q=80',
  },
];

const DEFAULT_SOCIALS: TabStageSocialLink[] = [
  { label: 'Instagram', url: '#instagram' },
  { label: 'LinkedIn', url: '#linkedin' },
  { label: 'Pinterest', url: '#pinterest' },
];

const REVEAL_MS: Record<string, number> = { quick: 700, medium: 1000, slow: 1300 };
const STAGGER_MS: Record<string, number> = { tight: 40, normal: 70, loose: 100 };
const LINK_SCALE: Record<string, number> = { medium: 0.8, large: 1, huge: 1.18 };
const LINK_WEIGHT: Record<string, number> = { light: 300, regular: 400, medium: 500 };

const HEIGHT_CLASS: Record<string, string> = {
  compact: styles.heightCompact,
  standard: styles.heightStandard,
  tall: styles.heightTall,
};

const pad2 = (n: number) => String(n).padStart(2, '0');

export default function TabStage({
  logoText = 'Atelier Nord',
  links = DEFAULT_LINKS,
  socialLinks = DEFAULT_SOCIALS,
  contactEmail = 'hello@ateliernord.studio',
  contactAddress = 'Akersgata 18, 0158 Oslo',
  revealSpeed = 'medium',
  linkStagger = 'normal',
  letterRoll = 'italic',
  imagePreview = true,
  linkNumbers = true,
  height = 'standard',
  displayFont = 'Instrument Serif',
  linkWeight = 'regular',
  linkSize = 'large',
  className,
}: TabStageProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const layerKey = useRef(0);

  const [reduced, setReduced] = useState(false);
  const [inView, setInView] = useState(false);
  const [active, setActive] = useState(0);
  const [layers, setLayers] = useState<Layer[]>([{ idx: 0, key: 0, still: true }]);

  const items = links.length > 0 ? links : DEFAULT_LINKS;
  const count = items.length;
  const current = Math.min(active, count - 1);
  const revealMs = REVEAL_MS[revealSpeed] ?? 1000;

  /* --------------------------- reduced motion ---------------------------- */

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  /* ----------------------------- in view --------------------------------- */

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setInView(entry.isIntersecting);
      },
      { threshold: 0.15 },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  /* --------------------------- preview layers ---------------------------- */

  const activate = useCallback((index: number) => {
    setActive(index);
    setLayers((previous) => {
      if (previous[previous.length - 1].idx === index) return previous;
      layerKey.current += 1;
      return [...previous.slice(-2), { idx: index, key: layerKey.current, still: false }];
    });
  }, []);

  /* ------------------------------- render -------------------------------- */

  const sheetVars: Vars = {
    '--reveal-ms': `${revealMs}ms`,
    '--stagger': `${STAGGER_MS[linkStagger] ?? 70}ms`,
    '--link-scale': LINK_SCALE[linkSize] ?? 1,
    '--link-weight': LINK_WEIGHT[linkWeight] ?? 400,
    '--n': count,
  };

  const sheetClass = [
    styles.sheet,
    inView ? styles.sheetPlay : null,
    displayFont === 'Fraunces' ? styles.sheetFraunces : null,
    displayFont === 'Inter' ? styles.sheetSans : null,
  ]
    .filter(Boolean)
    .join(' ');

  const renderLabel = (label: string) => {
    if (letterRoll === 'off') return <span className={styles.label}>{label}</span>;
    // Chunked by word, and after each hyphen, so a very long name wraps at a
    // sensible point instead of being cut off; the per-letter delay keeps running.
    const chunks = label.match(/[^\s-]+-|[^\s-]+|\s+/g) ?? [label];
    let at = 0;
    return (
      <span className={styles.label} aria-hidden="true">
        {chunks.map((chunk, c) => (
          <span key={c} className={styles.word}>
            {Array.from(chunk).map((character, k) => {
              const j = at++;
              const glyph = character === ' ' ? ' ' : character;
              return (
                <span key={k} className={styles.glyph} style={{ '--j': j } as Vars}>
                  <span className={styles.roll}>
                    <span className={styles.face}>{glyph}</span>
                    <span
                      className={[
                        styles.faceAlt,
                        letterRoll === 'plain' ? styles.faceAltPlain : null,
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {glyph}
                    </span>
                  </span>
                </span>
              );
            })}
          </span>
        ))}
      </span>
    );
  };

  return (
    <section
      ref={rootRef}
      className={[styles.root, HEIGHT_CLASS[height] ?? styles.heightStandard, className]
        .filter(Boolean)
        .join(' ')}
    >
      <div className={styles.stage}>
        <div className={sheetClass} style={sheetVars}>
          <div className={styles.panel}>
            <div className={styles.body}>
              <nav className={styles.nav} aria-label="Site menu">
                <ul className={styles.list}>
                  {items.map((link, i) => (
                    <li key={i} className={styles.item}>
                      <a
                        className={[styles.link, i === current ? styles.linkActive : null]
                          .filter(Boolean)
                          .join(' ')}
                        style={{ '--i': i } as Vars}
                        href={link.url || '#'}
                        aria-label={link.label}
                        onMouseEnter={() => activate(i)}
                        onFocus={() => activate(i)}
                      >
                        {linkNumbers ? (
                          <span
                            className={[styles.num, i === current ? styles.numActive : null]
                              .filter(Boolean)
                              .join(' ')}
                            aria-hidden="true"
                          >
                            {pad2(i + 1)}
                          </span>
                        ) : null}
                        {renderLabel(link.label)}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>

              {imagePreview ? (
                <div className={styles.preview} aria-hidden="true">
                  <div className={styles.previewFrame}>
                    {layers.map((layer) => {
                      const source = items[layer.idx % count];
                      if (!source) return null;
                      const still = layer.still || reduced;
                      // A link with no picture still gets a layer, carrying the frame's own
                      // ground, so it wipes up over and hides the picture of the link before
                      // it instead of leaving that one under the new caption and number.
                      const bare = !source.image;
                      return (
                        <div
                          key={layer.key}
                          className={[
                            styles.layer,
                            still ? styles.layerStill : null,
                            bare ? styles.layerBare : null,
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          {bare ? null : (
                            <img
                              className={[styles.layerImage, still ? styles.layerImageStill : null]
                                .filter(Boolean)
                                .join(' ')}
                              src={source.image}
                              alt=""
                              draggable={false}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className={styles.previewMeta}>
                    <span key={current} className={styles.caption}>
                      {items[current] ? items[current].caption : ''}
                    </span>
                    <span className={styles.count}>
                      {pad2(current + 1)}
                      <span className={styles.countTotal}> / {pad2(count)}</span>
                    </span>
                  </div>
                </div>
              ) : null}
            </div>

            <div className={styles.foot}>
              <div className={styles.footGroup}>
                <a className={styles.footLink} href={`mailto:${contactEmail}`}>
                  {contactEmail}
                </a>
                <span className={styles.footText}>{contactAddress}</span>
              </div>
              <div className={styles.footGroup}>
                {socialLinks.map((social, i) => (
                  <a key={i} className={styles.footLink} href={social.url || '#'}>
                    {social.label}
                  </a>
                ))}
              </div>
            </div>
          </div>

          {logoText ? (
            <header className={styles.header}>
              <span className={styles.logo}>{logoText}</span>
            </header>
          ) : null}
        </div>
      </div>
    </section>
  );
}
