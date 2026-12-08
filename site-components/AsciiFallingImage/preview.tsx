import { useMemo } from 'react';
import '@fontsource/wix-madefor-display/400.css';
import '@fontsource/wix-madefor-display/500.css';
import AsciiFallImage from './Component';
import type { AsciiFallImageProps } from './Component';

const worst: AsciiFallImageProps = {
  image: '',
  imageAlt: '',
  imageShape: 'rectangle',
  title: 'An-extraordinarily-long-hyphenated-headline-that-refuses-to-wrap and keeps going',
  asciiText: '',
  detail: 'fine',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={{ background: '#0f1115' }}>
      <AsciiFallImage
        {...(isWorst ? worst : {})}
        {...(params.get('reveal') ? { revealOn: params.get('reveal') as AsciiFallImageProps['revealOn'] } : {})}
        {...(params.get('fall') ? { fallOn: params.get('fall') as AsciiFallImageProps['fallOn'] } : {})}
        {...(params.get('ripple') ? { rippleSize: Number(params.get('ripple')) } : {})}
        {...(params.get('image') ? { image: params.get('image') as string } : {})}
      />
    </div>
  );
}
