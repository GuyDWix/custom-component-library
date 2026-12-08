import { useEffect, useMemo } from 'react';
import HoldToLaunch from './Component';
import type { HoldToLaunchProps } from './Component';

/* Manrope is a Wix catalog face; the kit does not ship it, so the preview
   loads it from Google Fonts. The component itself only names it. */
const FONTS = 'https://fonts.googleapis.com/css2?family=Manrope:wght@200;500;600;700&display=swap';

const worst: HoldToLaunchProps = {
  headline: 'Extraordinarily-over-engineered-launch-button',
  label:
    'Press and hold the button until the charge reaches one hundred percent, then let go to place your pre-order for the first production run, which ships in the spring, is limited to four hundred numbered units and cannot be changed or cancelled once the countdown has finished.',
  buttonText: 'Hold to place the pre-order',
  chargingLabel: 'Charging the pre-order, keep holding until the ring is complete',
  readyLabel: 'Fully charged. Release now to place the pre-order for good.',
  launchedLabel:
    'Your pre-order for the first production run is placed. A confirmation with your unit number, the delivery window and the cancellation terms is on its way to your inbox, and nothing is charged until it ships.',
  againLabel: 'Place another pre-order for a second unit',
  disabledLabel:
    'Pre-orders for the first production run are closed because all four hundred numbered units have been claimed. Leave your address and we will write when the second run opens.',
  unit: '',
  holdSeconds: 2.4,
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(0px, 3vw, 40px)',
  background: '#15100c',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  const isDisabled = params.get('disabled') === '1';
  const width = params.get('w');

  useEffect(() => {
    if (document.querySelector(`link[href="${FONTS}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS;
    document.head.appendChild(link);
  }, []);

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: width ? Number(width) : 1280 }}>
        <HoldToLaunch {...(isWorst ? worst : {})} disabled={isDisabled} />
      </div>
    </div>
  );
}
