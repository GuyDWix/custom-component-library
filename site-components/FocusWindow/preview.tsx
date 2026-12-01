import { useMemo } from 'react';
import '@fontsource/wix-madefor-display/400.css';
import '@fontsource/wix-madefor-display/600.css';
import FocusWindow from './Component';
import type { FocusWindowProps } from './Component';

const worst: FocusWindowProps = {
  image: '',
  productName: 'An-extraordinarily-long-hyphenated-product-name-that-refuses-to-wrap',
  productDetails:
    'A whole paragraph of details, because an owner pasted the full product description where three short lines were expected. Hand-painted acetate, polarised lenses, a case and a cloth, made in a small workshop.',
  buttonLabel: 'Continue to the very long call to action that an owner typed in full',
  buttonLink: '',
  windowWidth: 40,
  startPosition: 100,
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#151618',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <FocusWindow {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
