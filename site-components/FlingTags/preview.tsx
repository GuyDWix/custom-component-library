import { useEffect, useMemo } from 'react';
import FlingTags from './Component';
import type { FlingTagsProps } from './Component';

/* Inter is a Wix catalog face; the kit does not ship it, so the preview loads it from
   Google Fonts. The component itself only names it. */
const FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@500&display=swap';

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
    { label: 'Events' },
    { label: 'Merch', url: '#merch' },
    { label: 'Pitching' },
    { label: 'Identity', url: '#identity' },
    { label: 'Signage' },
    { label: 'Books', url: '#books' },
    { label: 'Apps' },
    { label: 'Posters', url: '#posters' },
    { label: 'Photography-and-post-production', url: '#post' },
    { label: 'Sound' },
    { label: 'Logos', url: '#logos' },
    { label: 'Animation' },
    { label: 'Podcasts', url: '#podcasts' },
    { label: 'Newsletters' },
    { label: 'Icons', url: '#icons' },
    { label: 'Murals' },
  ],
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(0px, 3vw, 40px)',
  background: '#0d0d0f',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  const width = Number(params.get('w')) || 1280;

  useEffect(() => {
    if (document.querySelector(`link[href="${FONTS}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS;
    document.head.appendChild(link);
  }, []);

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
  if (params.get('size') === 'medium') props.size = 'medium';
  if (params.get('liquid') === '0') props.liquid = false;

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: width }}>
        <FlingTags {...props} />
      </div>
    </div>
  );
}
