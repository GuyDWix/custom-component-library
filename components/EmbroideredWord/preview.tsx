import { useMemo } from 'react';
import '@fontsource/sacramento/400.css';
import '@fontsource/manrope/400.css';
import EmbroideredWord from './Component';
import type { EmbroideredWordProps } from './Component';

const worst: EmbroideredWordProps = {
  text: 'Handmade in small batches at our seaside studio since 1987, Llanfairpwllgwyngyll',
  captionTopLeft: 'Hand-beaded couture pieces from our little atelier by the harbour',
  captionTopRight: 'Commissions open for weddings and anniversaries',
  captionBottomLeft: 'Every single piece is entirely one of a kind',
  captionBottomRight: 'Visit the studio shop, Tuesday to Saturday',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1100 }}>
        <EmbroideredWord resewOnHover={params.get('resew') === '1'} {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
