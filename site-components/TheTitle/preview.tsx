import { useMemo } from 'react';
import '@fontsource/wix-madefor-display/800.css';
import ExtrudedWord from './Component';
import type { ExtrudedWordProps } from './Component';

const worst: ExtrudedWordProps = {
  text: 'Extraordinary-Neighbourhood-Bakery-and-Coffee Studio opening this spring',
  textSize: 100,
  intensity: 100,
  copies: 60,
  easing: 100,
  bounce: 100,
  skew: 100,
  turn: 100,
  depth: 100,
  glow: 100,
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
        <ExtrudedWord {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
