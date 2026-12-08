import { useMemo } from 'react';
import '@fontsource/inter-tight/500.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/600.css';
import ArcCarousel from './Component';
import type { ArcCarouselProps } from './Component';

const U = 'https://images.unsplash.com/photo-';

const worst: ArcCarouselProps = {
  linkLabel: 'Read the full day-by-day itinerary',
  items: [
    { title: 'The Uncompromisingly-Long-Distance-Transcontinental Overland Traverse', meta: 'This line is much longer than the short note it is meant to be: every country, every border crossing, the season and the guide are all listed here in one breath.', href: '#', image: '' },
    { title: 'Short', image: `${U}1508739773434-c26b3d09e071?w=720&h=960&fit=crop` },
    { title: 'No photo and no link', meta: 'Missing image' },
  ],
};

const stage = {
  minHeight: '100vh',
  display: 'grid',
  alignItems: 'center',
  background: '#0b0c10',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <ArcCarousel {...(isWorst ? worst : {})} />
    </div>
  );
}
