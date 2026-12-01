import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import { useMemo } from 'react';
import GiftCardFlip from './Component';
import type { GiftCardFlipProps } from './Component';

const worst: GiftCardFlipProps = {
  image: '',
  brandName: 'The Extraordinarily-Long-Named Neighbourhood Bakery & Coffee Roasters',
  amount: '$1,250.00',
  cardLabel: 'Anniversary gift card',
  recipient: 'For Alexandria Montgomery-Featherstonehaugh, with all our love',
  validity: '12 months from the day of purchase',
  code: 'LUMN-4K7Q-92XD-77PL-QW83-ZZ10',
  frontLabel: 'The card itself',
  backLabel: 'Everything else',
  terms:
    'Redeem online or in any of our locations. Cannot be exchanged for cash, combined with other offers, or replaced if lost or stolen. Remaining balance carries over to the next visit, and the card can be topped up at any time at the till.',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#f4f5f7',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <GiftCardFlip {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
