import '@fontsource/caveat/500.css';
import '@fontsource/caveat/700.css';
import '@fontsource/onest/400.css';
import '@fontsource/onest/600.css';
import { useMemo } from 'react';
import MarkerHighlightHeadline from './Component';
import type { MarkerHighlightHeadlineProps } from './Component';

const variants: MarkerHighlightHeadlineProps[] = [
  {},
  {
    kicker: 'Spring menu',
    headline: 'Slow bread, *wild greens* and a very good reason to *stay late*.',
    markStyle: 'underline',
  },
  {
    kicker: '',
    headline: 'Three days. One city. *Zero* boring talks.',
    markStyle: 'circle',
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
  border: '1px solid #000',
  borderRadius: 6,
  padding: 'clamp(32px, 7cqi, 80px) clamp(16px, 6vw, 72px)',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: `#d5a3f5 url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .22 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`,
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
