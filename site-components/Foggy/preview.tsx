import { useMemo } from 'react';
import '@fontsource/instrument-serif/400.css';
import CornerClock from './Component';
import type { CornerClockProps } from './Component';

const worst: CornerClockProps = {
  timeZone: 'Not/AZone',
  launchDate: '2027-09-30',
  use12Hour: true,
  monthNames: 'JANUARY,FEBRUARY,MARCH,APRIL,MAY,JUNE,JULY,AUGUST,SEPTEMBER,OCTOBER,NOVEMBER,DECEMBER',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#111111',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <CornerClock {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
