import '@fontsource/manrope/600.css';
import '@fontsource/manrope/500.css';
import { useMemo } from 'react';
import RainbowCardTrail from './Component';

const WORST_HEADLINE = 'Million creators published their very first site this year';
const WORST_CAPTION =
  'A much longer caption that keeps going to check the card holds its shape: people built, shared and came back again and again, from tiny portfolios to full online stores.';

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  background: '#d5a6f0',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    []
  );
  const worst = params.get('worst') === '1';
  const scroll = params.get('scroll') === '1';

  return (
    <div style={stage}>
      <div style={{ width: '100%' }}>
        <RainbowCardTrail
          moveWith={scroll ? 'scroll' : 'pointer'}
          headline={worst ? WORST_HEADLINE : undefined}
          caption={worst ? WORST_CAPTION : undefined}
        />
      </div>
    </div>
  );
}
