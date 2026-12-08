import { useEffect, useMemo } from 'react';
import ClapGallery from './Component';
import type { ClapGalleryProps, ClapGalleryWork } from './Component';

/* Inter is a Wix catalog face; the kit does not ship it, so the preview loads it from
   Google Fonts. The component itself only names it. */
const FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500&display=swap';

const U = 'https://images.unsplash.com/photo-';
const Q = '?auto=format&fit=crop&w=480&q=70';

const worstWorks: ClapGalleryWork[] = [
  {
    image: `${U}1486718448742-163732cd1544${Q}`,
    alt: 'A white stair in hard light',
    title:
      'Untitled (the stair behind the museum, photographed every morning for a year until the light finally agreed)',
    credit: 'Ines Varga-Montgomery and the Thursday Evening Darkroom Collective, 2019 to 2024',
    medium: 'Forty-eight pigment prints on cotton rag, mounted on aluminium, with a handwritten index',
  },
  { image: 'https://example.invalid/missing.jpg', alt: 'Missing picture', title: 'Broken link', credit: 'No picture loads' },
  { title: 'No picture at all' },
  { image: `${U}1541701494587-cb58502866ab${Q}` },
  { image: `${U}1549490349-8643362247b5${Q}`, alt: 'Folded paint', title: 'A', credit: 'B', medium: 'C' },
  {
    image: `${U}1558591710-4b4a1ae0f04d${Q}`,
    alt: 'Pale field',
    title: 'Supercalifragilisticexpialidocious-and-then-some-more-without-a-single-space',
    medium: 'Oil',
  },
  { image: `${U}1506905925346-21bda4d32df4${Q}`, alt: 'Mountains above cloud', title: 'Above the cloud line' },
];

const worst: ClapGalleryProps = {
  works: worstWorks,
  previousLabel: 'Go back to the previous work on the ring',
  nextLabel: 'Go on to the next work on the ring',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(0px, 3vw, 40px)',
  background: '#dcdbd7',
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

  /* ?reduced=1 shows the reduced-motion behaviour without changing the system setting */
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

  const props: ClapGalleryProps = isWorst ? { ...worst } : {};
  const n = Number(params.get('n'));
  if (n > 0) props.works = Array.from({ length: n }, (_, i) => worstWorks[i % worstWorks.length]);

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: width }}>
        <ClapGallery {...props} />
      </div>
    </div>
  );
}
