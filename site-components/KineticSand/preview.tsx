import { useMemo } from 'react';
import ChladniSand from './Component';
import type { ChladniSandProps } from './Component';

const worst: ChladniSandProps = {
  patternSize: 50,
  cursorSize: 300,
  buttonAction: 'shuffle',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#f4f4f3',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <ChladniSand {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
