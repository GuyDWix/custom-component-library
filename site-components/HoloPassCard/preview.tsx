import { useMemo } from 'react';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import HoloPassCard from './Component';
import type { HoloPassCardProps } from './Component';

const worst: HoloPassCardProps = {
  eventName:
    'The Twelfth International Gathering for Independent Lighting Designers, Material Researchers and Everyone Who Has Ever Argued About the Exact Colour of Daylight in a Room Facing North',
  holderName: 'Anneliese-Margarethe Oyelaran-Featherstonehaugh',
  role: '',
  venue: '',
  passNumber: '00427-881',
  date: 'Thursday 12 March to Saturday 14 March 2027',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: 'linear-gradient(180deg, #e9ecf1 0%, #d9dde5 100%)',
  overflow: 'hidden',
};

// Preview-only: ?sensor=granted|denied imitates a phone that asks before sharing motion,
// so the "Enable tilt" button and the denied state can be looked at on a desktop.
function fakeSensor(mode: string | null) {
  if (typeof window === 'undefined' || (mode !== 'granted' && mode !== 'denied')) return;
  const w = window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } };
  if (!w.DeviceOrientationEvent) w.DeviceOrientationEvent = {};
  w.DeviceOrientationEvent.requestPermission = () => Promise.resolve(mode);
  Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5, configurable: true });
}

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  useMemo(() => fakeSensor(params.get('sensor')), [params]);
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <HoloPassCard {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
