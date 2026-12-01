import { useMemo } from 'react';
import FoldedPaperHeadline from './Component';
import type { FoldedPaperHeadlineProps } from './Component';

const worst: FoldedPaperHeadlineProps = {
  items: Array.from({ length: 5 }, (_, i) => ({
    tag: i === 0 ? 'Extraordinarily long category name' : 'Express',
    title: i === 0 ? 'An extraordinarily long headline that keeps going and going well past any sensible length' : i === 1 ? 'Go.' : 'Make it bold.',
  })),
};

// The component is just the strip; the stage only supplies a cream page behind it.
const stage = {
  minHeight: '100vh',
  padding: 'clamp(16px, 4vw, 56px)',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  background: 'transparent',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1100 }}>
        <FoldedPaperHeadline {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
