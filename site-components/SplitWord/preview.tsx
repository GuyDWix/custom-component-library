import { useMemo } from 'react';
import '@fontsource/archivo/400.css';
import '@fontsource/archivo/600.css';
import '@fontsource/jetbrains-mono/500.css';
import SplitWordReveal from './Component';
import type { SplitWordRevealProps } from './Component';

const LONG_WORD = 'UNCOMPROMISINGLY-OVER-ENGINEERED-HEADLINE';

const PARAGRAPH =
  'This footnote is far longer than the single quiet line it is meant to be: the owner pasted in the surveyor, the commission year, the elevation the house sits at, the two ridges it is framed between and the reason the architect chose that exact seam in the landscape, and it still has to sit under the word without touching it.';

const worst: SplitWordRevealProps = {
  word: LONG_WORD,
  image: '',
  imageAlt: '',
  footnote: PARAGRAPH,
  topCaptions: [
    { text: 'Northern elevation survey point, revision four', side: 'left' },
    { text: '(02) Second reading', side: 'left' },
    { text: '(03) Third reading', side: 'left' },
    { text: 'Elev. 1,412.885 m above mean sea level', side: 'right' },
    { text: 'Bearing 284.5 degrees', side: 'right' },
    { text: 'Fig. 05 / 12', side: 'right' },
  ],
  bottomCaptions: [],
  gapSize: 'large',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#d7d5cf',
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
        <SplitWordReveal {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
