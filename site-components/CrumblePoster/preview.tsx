import { useEffect, useMemo } from 'react';
import CrumpledPoster from './Component';
import type { CrumpledPosterProps } from './Component';

// Wix catalog families used by the component: Anton (title) and Fraunces (paragraph, subtitle).
// The kit has no Fontsource package for them, so the preview loads the same families here.
const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Anton&family=Fraunces:opsz,wght@9..144,500&display=swap';

const worst: CrumpledPosterProps = {
  posters: [
    {
      title: 'An-extraordinarily-long-hyphenated-poster-headline-word and then a whole sentence',
      subtitle: 'A subtitle that is much longer than a couple of words',
      paragraph:
        'A full paragraph where one short line was expected, written out by an owner who had a lot to say about the event, the venue, the dates and who should come along.',
    },
    { title: 'Tiny', subtitle: '', paragraph: '' },
    { title: '', subtitle: 'No title here', paragraph: 'Only the small words are filled in.' },
    { title: 'Four', subtitle: 'Fourth', paragraph: 'A fourth poster reuses the first colours.' },
    { title: 'Five posters in a row', subtitle: '05', paragraph: 'More posters than colours.' },
    { title: 'Six and still going strong', subtitle: 'Last', paragraph: 'Many posters.' },
  ],
  crumpleStrength: 2,
  secondsPerPoster: 2.5,
  crumpleSpeed: 2,
  handControl: true,
  handLabel: 'Turn my camera on and crumple this poster with my own hand',
  handHint: 'Hold your open hand up to the camera, then squeeze it slowly into a tight fist to crumple',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#0d0d0d',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS_URL;
    document.head.appendChild(link);
    return () => link.remove();
  }, []);
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <CrumpledPoster {...(isWorst ? worst : params.get('hand') === '1' ? { handControl: true } : {})} />
      </div>
    </div>
  );
}
