import { useMemo } from 'react';
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/instrument-sans/600.css';
import ClapGallery from './Component';
import type { ClapGalleryProps, ClapGalleryWork } from './Component';

const LONG_MEDIUM =
  'Hand-coated platinum-palladium contact print from an 8 x 10 inch negative on Japanese gampi tissue, mounted to a museum board, float-framed behind anti-reflective glass, with the printer’s pencil annotations left along the lower margin and a second, smaller proof kept in the portfolio box that travels with the work, 61 x 76 cm framed.';

const u = (id: string) => `https://images.unsplash.com/photo-${id}?w=1200&h=1500&fit=crop&q=80`;

const base: ClapGalleryWork[] = [
  {
    image: u('1486718448742-163732cd1544'),
    alt: 'Two curved terracotta walls rising toward a blue sky',
    title: 'North-Stair-Light-Well-Study-Number-Forty-Seven',
    credit: 'Ines Varga-Montgomery and the Kiln Passage Collective, 2019 to 2021',
    medium: LONG_MEDIUM,
  },
  { image: '', alt: '', title: 'Untitled', credit: 'Unknown, undated' },
  {
    image: u('1541701494587-cb58502866ab'),
    alt: 'Blue and orange ink clouds in dark water',
    title: 'Undertow No. 4',
    medium: 'Ink in water, chromogenic print',
  },
  { image: '', title: 'Second-Missing-Picture-With-A-Long-Hyphenated-Name', credit: 'Tomas Reyes, 2023', medium: LONG_MEDIUM },
  {
    image: u('1487958449943-2429e8be8625'),
    alt: 'A white angular building under a pale sky',
    title: 'Fold',
    credit: 'Mara Lindqvist, 2019',
    medium: 'Gelatin silver print, 75 x 100 cm',
  },
];

const worstWorks: ClapGalleryWork[] = [0, 1, 2].flatMap((round) =>
  base.map((w, i) => (round === 0 ? w : { ...w, title: `${w.title ?? 'Work'} (${round * 5 + i + 1})` })),
);

const worst: ClapGalleryProps = {
  works: worstWorks,
  listenLabel: 'Listen for claps through this device’s microphone',
  listeningLabel: 'Listening now: one clap switches the lights, two quick claps walk to the next work',
  micDeniedLabel:
    'The microphone is blocked for this page, so clapping is unavailable. The light switch, the arrow buttons and the keyboard do exactly the same.',
  lightsLabel: 'Gallery lights',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#0b0c0e',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <ClapGallery {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
