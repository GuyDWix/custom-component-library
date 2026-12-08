import { useMemo } from 'react';
import '@fontsource/wix-madefor-display/500.css';
import '@fontsource/ibm-plex-mono/400.css';
import XeroxCircles from './Component';
import type { XeroxCirclesProps } from './Component';

const worst: XeroxCirclesProps = {
  firstWord: 'EXTRAORDINARILY',
  secondWord: 'UNREASONABLELONGWORD',
  noteTitle: 'AN EXTREMELY LONG HEADLINE THAT KEEPS GOING AND GOING ACROSS THE BOARD',
  noteSubtitle: 'A VERY LONG SUBTITLE FROM A PLACE WITH A VERY LONG NAME INDEED',
  noteDetails: '40.7128° N      74.0060° W      PLUS MORE DETAILS',
  noteLink: 'ANEXCEEDINGLYLONGWEBSITEADDRESSWITHNOSPACES.COM',
  noteSign: 'LONGSIGNATURE©',
  circleSize: 13,
  floatSpeed: 3,
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  placeItems: 'center',
  padding: 0,
  background: '#e4e2dc',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1920 }}>
        <XeroxCircles {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
