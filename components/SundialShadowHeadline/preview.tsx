import '@fontsource/league-spartan/400.css';
import '@fontsource/league-spartan/600.css';
import { useMemo } from 'react';
import SundialShadowHeadline from './Component';

const WORST_TEXT =
  'The longest afternoon drifts sideways through heat haze, salt flats and the slow arithmetic of daylight';

const stage = {
  height: '100vh',
  overflow: 'hidden' as const,
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: 'transparent',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    []
  );
  const worst = params.get('worst') === '1';
  const sun = Number(params.get('sun')) || undefined;

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200, maxHeight: '100%' }}>
        <SundialShadowHeadline text={worst ? WORST_TEXT : undefined} sunSize={sun} />
      </div>
    </div>
  );
}
