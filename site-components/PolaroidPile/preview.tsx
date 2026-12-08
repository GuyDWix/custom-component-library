import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/600.css';
import '@fontsource/instrument-sans/700.css';
import { useMemo } from 'react';
import TicketStubRSVP from './Component';
import type { TicketStubRSVPProps } from './Component';

const worst: TicketStubRSVPProps = {
  eventName: 'The Extraordinarily-Long-Hyphenated Midsummer Riverside Sunset Half-Marathon Training Run',
  details: [
    { label: 'Date', value: 'Thursday 6 March 2026' },
    { label: 'Start time', value: '19:00' },
    { label: 'Distance', value: '5K, 10K or 21K, choose on the night' },
    { label: 'Pace groups', value: 'Easy, steady and fast' },
    { label: 'Cost', value: 'Free' },
  ],
  venue:
    'Meet at the Riverside Steps beside the Old Corn Exchange, 4 Mill Lane, Lower Marsh Street, Westminster, London',
  imageUrl: '',
  stubLabel: 'Join',
  tearButtonLabel: 'Tear off to join this run',
  confirmMessage:
    "You're on the list, and we can't wait to run with you. Bring water and a light layer, and we'll send a reminder the morning of the run.",
  ctaLabel: 'Add this run to your calendar',
  undoLabel: 'I can no longer make it',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(12px, 4vw, 48px)',
  background: '#0b0b0c',
};

export default function Preview() {
  const isWorst = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search).get('worst') === '1',
    [],
  );
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 760 }}>
        <TicketStubRSVP {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
