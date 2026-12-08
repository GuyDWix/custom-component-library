import '@fontsource/bricolage-grotesque/400.css';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/700.css';
import { useMemo } from 'react';
import ScanStrip from './Component';
import type { ScanStripProps } from './Component';

const worst: ScanStripProps = {
  cards: [
    {
      image: '',
      imageAlt: 'Missing image',
      twinTitle: 'Extraordinarily Long Product Name With Many Modifiers And Revisions',
      twinLines: [
        'Pneumatochromatographically-calibrated housing',
        'Response 8 Hz to 40 kHz across all operating modes',
        'Weight 265 g',
        'Battery 38 h, USB-C fast charging with passthrough',
        'Warranty 5 years',
        'Colours Many',
      ],
    },
    { image: 'https://static.wixstatic.com/media/11062b_8296ca498b8042a886fb3397d8197e18~mv2.jpg/v1/fill/w_640,h_800,al_c,q_85,enc_auto/11062b_8296ca498b8042a886fb3397d8197e18~mv2.jpg', imageAlt: 'Orange water bottle', twinTitle: 'Bottle', twinLines: [] },
    {
      image: 'https://static.wixstatic.com/media/11062b_a9adc0b443714a4db28360c1adc71695~mv2.jpg/v1/fill/w_640,h_800,al_c,q_85,enc_auto/11062b_a9adc0b443714a4db28360c1adc71695~mv2.jpg',
      imageAlt: 'Smartwatch with a lime screen',
      twinTitle: 'Halo Watch Series Two Limited Edition With Extended Battery and Titanium Case',
      twinLines: ['Battery 9 days', 'Sapphire glass'],
    },
    {
      image: 'https://static.wixstatic.com/media/11062b_6c962b3bfd6a447c9c4ce95609f88dfe~mv2.jpg/v1/fill/w_640,h_800,al_c,q_85,enc_auto/11062b_6c962b3bfd6a447c9c4ce95609f88dfe~mv2.jpg',
      imageAlt: 'Puffer jacket laid flat',
      twinTitle: 'Trail Puffer',
      twinLines: ['Recycled ripstop shell', '650-fill down', 'Weight 720 g', 'Packs into its own pocket', 'Two-way zip', 'Storm hood', 'Sizes XS to 3XL'],
    },
    {
      image: 'https://static.wixstatic.com/media/11062b_9c9bb203cd78431a8d3e8c7e5eab54f0~mv2.jpeg/v1/fill/w_640,h_800,al_c,q_85,enc_auto/11062b_9c9bb203cd78431a8d3e8c7e5eab54f0~mv2.jpeg',
      imageAlt: 'Sport sunglasses',
      twinTitle: 'Shield',
      twinLines: ['UV400'],
    },
    {
      image: 'https://static.wixstatic.com/media/11062b_45f1964719144628a288fe266b80a526~mv2.jpeg/v1/fill/w_640,h_800,al_c,q_85,enc_auto/11062b_45f1964719144628a288fe266b80a526~mv2.jpeg',
      imageAlt: 'Fitness band',
      twinTitle: 'Pulse Band Mini',
      twinLines: ['Battery 10 days', 'Weight 19 g', 'Sleep tracking'],
    },
  ],
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
};

export default function Preview() {
  const isWorst = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search).get('worst') === '1', []);
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <ScanStrip {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
