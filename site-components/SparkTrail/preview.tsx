import { useMemo } from 'react';
import StardustTrailArea from './Component';
import type { StardustTrailAreaProps } from './Component';

const worst: StardustTrailAreaProps = {
  stardustSize: 100,
  amount: 100,
  intensity: 100,
  glowSize: 100,
  showCursor: false,
};

/* test pages only: ?bg=light or ?bg=image changes the page behind the area, ?mode=light-up or ?mode=blend picks the reaction */
const pages: Record<string, Record<string, string>> = {
  light: { backgroundColor: '#f4f1ea' },
  image: {
    backgroundColor: '#2b3a2f',
    backgroundImage: 'url(https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=1600&q=70&auto=format)',
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  },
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
  const page = pages[params.get('bg') ?? ''] ?? {};
  const m = params.get('mode');
  const mode = m === 'light-up' || m === 'blend' ? m : undefined;
  return (
    <div style={{ ...stage, ...(page.backgroundImage || page.backgroundColor ? { backgroundImage: 'none' } : {}), ...page }}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <StardustTrailArea {...(isWorst ? worst : {})} {...(mode ? { backgroundReaction: mode } : {})} />
      </div>
    </div>
  );
}
