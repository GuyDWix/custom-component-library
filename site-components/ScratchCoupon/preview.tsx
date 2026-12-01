import { useMemo } from 'react';
import '@fontsource/fraunces/400.css';
import '@fontsource/fraunces/600.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import ScratchCoupon from './Component';
import type { ScratchCouponProps } from './Component';

const worst: ScratchCouponProps = {
  title: 'Twice-yearly-members-only-end-of-season-thank-you',
  detail:
    'This small print is far longer than the single quiet sentence it is meant to be: the owner pasted in who qualifies, which collections are excluded, the date the offer closes, the fact that it cannot be combined with the loyalty discount, what happens to it if an order is returned, and a reminder that the code is tied to the email address it was sent to.',
  prize: 'HARVEST-WEEKEND-2026',
  prizeNote:
    'Thirty percent off everything in the autumn collection, plus free delivery on the same order, when this code is entered at checkout before the last Sunday of the month.',
  image: '',
  imageAlt: '',
  revealLabel: 'Scratch the whole panel for me',
  copyLabel: 'Copy the voucher code',
  copiedLabel: 'Copied to your clipboard',
  revealAt: 0.8,
  brushSize: 'broad',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#dedcd3',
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
        <ScratchCoupon {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
