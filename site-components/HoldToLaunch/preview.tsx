import { useMemo } from 'react';
import '@fontsource/sora/400.css';
import '@fontsource/sora/600.css';
import '@fontsource/sora/700.css';
import HoldToLaunch from './Component';
import type { HoldToLaunchProps } from './Component';

const worst: HoldToLaunchProps = {
  headline: 'Extraordinarily-over-engineered-launch-button',
  label:
    'Press and hold the button until the charge reaches one hundred percent, then let go to place your pre-order for the first production run, which ships in the spring, is limited to four hundred numbered units and cannot be changed or cancelled once the countdown has finished.',
  chargingLabel: 'Charging the pre-order, keep holding until the ring is complete',
  readyLabel: 'Fully charged. Release now to place the pre-order for good.',
  launchedLabel:
    'Your pre-order for the first production run is placed. A confirmation with your unit number, the delivery window and the cancellation terms is on its way to your inbox, and nothing is charged until it ships.',
  againLabel: 'Place another pre-order for a second unit',
  disabledLabel:
    'Pre-orders for the first production run are closed because all four hundred numbered units have been claimed. Leave your address and we will write when the second run opens.',
  holdSeconds: 2.4,
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(0px, 3vw, 40px)',
  background: '#050505',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  const isDisabled = params.get('disabled') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1280 }}>
        <HoldToLaunch {...(isWorst ? worst : {})} disabled={isDisabled} />
      </div>
    </div>
  );
}
