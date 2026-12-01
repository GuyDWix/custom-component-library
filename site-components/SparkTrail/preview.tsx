import { useMemo } from 'react';
import StardustTrailArea from './Component';
import type { StardustTrailAreaProps } from './Component';

const worst: StardustTrailAreaProps = {
  stardustSize: 100,
  intensity: 100,
  glowSize: 100,
  showCursor: false,
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  // the area itself is see-through; this dark checkerboard is only the page behind it
  backgroundColor: '#0b1020',
  backgroundImage: 'repeating-conic-gradient(#141a2e 0% 25%, #0b1020 0% 50%)',
  backgroundSize: '32px 32px',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <StardustTrailArea {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
