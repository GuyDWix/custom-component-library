import '@fontsource/space-grotesk/700.css';
import '@fontsource/google-sans/400.css';
import '@fontsource/google-sans/500.css';
import '@fontsource/google-sans/600.css';
import { useMemo } from 'react';
import GoalJarFill from './Component';
import type { GoalJarFillProps } from './Component';

const worst: GoalJarFillProps = {
  amount: 1234567890,
  goal: 1000000000,
  label:
    'Community orchard, beekeeping cooperative and riverside pantry replanting fund for the Llanfairpwllgwyngyll valley',
  currencySymbol: 'CHF',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: 'radial-gradient(120% 80% at 50% 0%, #161c3a 0%, #05070f 70%)',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <GoalJarFill {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
