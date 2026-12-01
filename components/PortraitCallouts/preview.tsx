import '@fontsource/public-sans/300.css';
import '@fontsource/public-sans/400.css';
import '@fontsource/public-sans/600.css';
import '@fontsource/public-sans/700.css';
import { useMemo } from 'react';
import ProductCallouts from './Component';
import type { ProductCalloutsProps } from './Component';

const worst: ProductCalloutsProps = {
  image: '',
  callouts: [
    { label: 'Pump', text: 'Airless pump keeps the formula fresh to the very last drop, with no preservatives needed' },
    { label: 'Key ingredients', text: 'Ceramides, squalane, panthenol and a fermented rice-water complex' },
    { label: 'Texture', text: 'Rich balm that melts into a silky oil' },
    { label: 'An unreasonably long label for a callout point', text: 'Supercalifragilisticexpialidociouslyhydrating' },
    { label: 'Size', text: '50 ml' },
    { label: 'Sixth point (should be hidden)', text: 'Only five callouts are shown' },
  ],
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#ffffff',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <ProductCallouts {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
