import { useMemo } from 'react';
import SmokeCursorArea from './Component';
import type { SmokeCursorAreaProps } from './Component';

const worst: SmokeCursorAreaProps = {
  amount: 100,
  puffSize: 100,
  linger: 100,
  swirl: 100,
  push: 100,
  idleDrift: true,
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#eef0f3',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <SmokeCursorArea {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
