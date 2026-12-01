import { useMemo } from 'react';
import '@fontsource/syne/600.css';
import '@fontsource/syne/700.css';
import FlingTags from './Component';
import type { FlingTagsProps } from './Component';

const worst: FlingTagsProps = {
  title:
    'Everything the studio has ever been asked to do, written out in full because nobody could agree on which three things to keep on the homepage',
  tags: [
    { label: 'Award-winning-cross-platform-brand-experiences', url: '#long' },
    { label: 'Branding' },
    { label: 'Motion', url: '' },
    { label: 'Web design', url: '#web' },
    { label: 'Strategy' },
    { label: 'Art direction', url: '#art' },
    { label: 'Packaging', url: '#packaging' },
    { label: 'Type design' },
    { label: 'Copywriting', url: '#copy' },
    { label: 'Illustration', url: '#illustration' },
    { label: 'Campaigns' },
    { label: 'Editorial', url: '#editorial' },
    { label: 'Naming', url: '#naming' },
    { label: 'Research and discovery workshops', url: '#research' },
    { label: 'Sound' },
    { label: 'Photography', url: '#photo' },
    { label: 'Exhibition design', url: '#exhibition' },
    { label: 'UX' },
    { label: 'Design systems', url: '#systems' },
    { label: 'Wayfinding', url: '#wayfinding' },
    { label: 'Film', url: '#film' },
    { label: 'Social' },
    { label: 'Print production', url: '#print' },
    { label: 'Creative-technology', url: '#tech' },
  ],
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(0px, 2vw, 40px)',
  background: '#f4f1fb',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  /* ?reduced=1 shows the reduced-motion layout without changing the system setting */
  useMemo(() => {
    if (typeof window === 'undefined' || params.get('reduced') !== '1') return;
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query.includes('prefers-reduced-motion')
        ? ({
            matches: true,
            media: query,
            onchange: null,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            addListener: () => undefined,
            removeListener: () => undefined,
            dispatchEvent: () => false,
          } as MediaQueryList)
        : real(query);
  }, [params]);
  const props: FlingTagsProps = isWorst ? { ...worst } : {};
  if (params.get('gravity') === 'none') props.gravity = 'none';
  if (params.get('size') === 'medium') props.size = 'medium';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1280 }}>
        <FlingTags {...props} />
      </div>
    </div>
  );
}
