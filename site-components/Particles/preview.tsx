import { useEffect, useMemo } from 'react';
import GrainScatterTitle from './Component';
import type { GrainScatterTitleProps } from './Component';

const FONT_URL = 'https://fonts.googleapis.com/css2?family=Inter:wght@800&display=swap';

const worst: GrainScatterTitleProps = {
  text: 'An-extraordinarily-long-hyphenated-headline that keeps going far past one short word',
  spread: 1,
  effectSize: 1,
  grainSize: 3,
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';

  // Preview only: load the Inter face the component names.
  useEffect(() => {
    if (document.querySelector(`link[href="${FONT_URL}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_URL;
    document.head.appendChild(link);
  }, []);

  return (
    <div style={{ background: '#7dff6b' }}>
      <div style={{ blockSize: '12vh' }} />
      <GrainScatterTitle {...(isWorst ? worst : {})} />
      <div style={{ blockSize: '110vh' }} />
    </div>
  );
}
