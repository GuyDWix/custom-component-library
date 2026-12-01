import { useMemo } from 'react';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/geist-mono/500.css';
import PhoneRemote from './Component';
import type { PhoneRemoteProps, PhoneRemoteSlide } from './Component';

const LONG_TITLE = 'Hand-finished double-faced over-coat in char-grey';

const PARAGRAPH =
  'This is far more than the two short lines the details are meant to hold: the owner pasted in the mill the cloth came from, the weight of it by the metre, the three fittings each piece goes through, the care instructions for the lining and the horn buttons, the delivery window for made-to-order sizes and the reason the collar is cut on the bias, and all of it still has to sit over the photograph without touching the controls.';

const photo = (id: string) =>
  `https://images.unsplash.com/photo-${id}?w=1600&h=1000&fit=crop&q=80`;

const worstSlides: PhoneRemoteSlide[] = Array.from({ length: 12 }, (_, i) => ({
  image:
    i % 3 === 0
      ? ''
      : photo(
          [
            '1515886657613-9f3515b0c78f',
            '1509631179647-0177331693ae',
            '1529139574466-a303027c1d8b',
            '1539109136881-3be0616acf4b',
            '1496747611176-843222e1e57c',
          ][i % 5],
        ),
  alt: i % 4 === 1 ? undefined : 'Look from the collection',
  title: i === 5 ? 'Knit' : LONG_TITLE,
  text: i % 4 === 2 ? undefined : PARAGRAPH,
}));

const worst: PhoneRemoteProps = {
  slides: worstSlides,
  scanLabel: 'Scan this code with your phone camera to take control of the screen',
  waitingLabel: 'Waiting for a phone to scan the code',
  connectedLabel: 'A phone is connected and in control',
  searchingLabel: 'Looking for the big screen this remote belongs to',
  previousLabel: 'Previous look',
  nextLabel: 'Following look',
  detailsLabel: 'Read the full description',
  closeLabel: 'Close the description',
  disconnectLabel: 'Disconnect this phone',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#0b0710',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  /* An optional relay address in the page address, so a real phone can be tried. */
  const relay = params.get('relay') || '';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <PhoneRemote {...(isWorst ? worst : {})} {...(relay ? { relayUrl: relay } : {})} />
      </div>
    </div>
  );
}
