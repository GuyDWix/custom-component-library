import { useMemo } from 'react';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/jetbrains-mono/400.css';
import PosterPeel from './Component';
import type { PosterPeelProps, PosterPeelSheet } from './Component';

const LONG_WORD = 'UNCOMPROMISINGLY-OVER-WHEAT-PASTED-SHEET';
const PARAGRAPH =
  'This line is far longer than the single phrase a poster line usually gets. The owner pasted the whole wall text in: the printer, the paper stock, the edition size, the year it was pulled and the street it first went up on, and it still has to sit on the sheet without covering the word.';

const worstPosters: PosterPeelSheet[] = Array.from({ length: 12 }, (_, i) => ({
  word: i === 0 ? LONG_WORD : `SHEET-NUMBER-${i + 1}`,
  line: i === 1 ? '' : PARAGRAPH,
}));

const worst: PosterPeelProps = {
  title: 'A wall of layers pasted over one another until the brick stops showing through at all',
  posters: worstPosters,
  series: 'Street Series, Autumn Through Winter, Numbered Run 2026',
  venue: 'Hall Four, The Old Print Works, Open Late Every Thursday',
  details: [
    { label: 'Doors open at', value: '19:00 until late' },
    { label: 'Entry', value: 'Free, no ticket' },
    { label: 'Paper stock', value: 'A1 / 90g uncoated' },
  ],
  image: '',
  imageAlt: '',
  scrollLength: 4,
};

const page = {
  background: '#efede8',
  minHeight: '100vh',
};


export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  return (
    <div style={page}>
      <div>
        <PosterPeel {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
