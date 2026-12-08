import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/700.css';
import { useMemo } from 'react';
import MarkerHighlightHeadline from './Component';
import type { MarkerHighlightHeadlineProps } from './Component';

const variants: MarkerHighlightHeadlineProps[] = [
  {},
  {
    kicker: 'Spring menu',
    badge: '26',
    caption: 'Seasonal plates, changing weekly.',
    headline: 'Slow bread, *wild greens*\nand a very good reason to\n*stay late*.',
    markStyle: 'underline',
  },
  {
    kicker: 'Festival',
    badge: '12',
    caption: 'June 12 to 14, in the old harbour.',
    headline: 'Three days. One city. *Zero* boring talks.',
    markStyle: 'circle',
  },
  {
    kicker: 'New',
    badge: 'A1',
    caption: 'Ready when you are.',
    headline: 'Start with the *first* page.',
    markStyle: 'arrow',
  },
];

const worst: MarkerHighlightHeadlineProps = {
  kicker: 'Annual report of the International Association of Extraordinarily Long Organisation Names, volume twelve',
  headline:
    'We rebuilt the *Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch booking flow* from scratch so that *every single customer, everywhere in the world,* can finally check out in under *thirty seconds* without ever talking to a *human* being',
};

const card = {
  background: '#fff',
  color: '#000',
  border: 'none',
  borderRadius: 0,
  boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04), 0 6px 24px rgba(0, 0, 0, 0.06)',
  padding: 'clamp(19px, 4.2cqi, 48px) clamp(10px, 3.6vw, 43px)',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#f2f2ee',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200, display: 'grid', gap: 24 }}>
        {isWorst ? (
          <div style={card}><MarkerHighlightHeadline {...worst} /></div>
        ) : (
          variants.map((v, i) => <div key={i} style={card}><MarkerHighlightHeadline {...v} /></div>)
        )}
      </div>
    </div>
  );
}
