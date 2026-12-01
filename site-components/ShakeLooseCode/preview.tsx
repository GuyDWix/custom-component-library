import { useMemo } from 'react';
import '@fontsource/anton/400.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import ShakeLooseCode from './Component';
import type { ShakeLooseCodeProps } from './Component';

const worst: ShakeLooseCodeProps = {
  code: 'WINTER-2026-VIP4',
  offerTitle: 'Thirty-five-percent-off-everything-storewide',
  offerDetail:
    'This line is meant to be one short sentence, but the owner pasted the whole policy: the code works once per customer on full-price items only, cannot be combined with the loyalty discount or with gift cards, excludes pre-orders and the outlet shelf, and runs out at midnight on the last Sunday of the month in whichever time zone the order is shipped to.',
  shakeLabel: 'Press and hold here to shake the tray',
  enableMotionLabel: 'Let me shake my phone instead',
  copyLabel: 'Copy the discount code',
  copiedLabel: 'Copied to your clipboard',
  effort: 'hard',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(0px, 4vw, 56px)',
  background: '#0c1232',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <ShakeLooseCode {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
