import { useEffect, useMemo } from 'react';
import ScratchCoupon from './Component';
import type { ScratchCouponProps } from './Component';

/* Bricolage Grotesque is a Wix catalog face; the kit does not ship it, so the preview
   loads it from Google Fonts. The component itself only names it. */
const FONTS =
  'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,500;12..96,600;12..96,700;12..96,800&display=swap';

const worst: ScratchCouponProps = {
  passLabel: 'Members-only-early-access-scratch-pass',
  passNumber: 'Nº 0002481',
  saving: 'Free shipping',
  savingLabel: 'on your whole order',
  title:
    'An extraordinarily-generous-thank-you for staying with us through the whole first year, with something taken off everything in your next order',
  codeLabel: 'Your personal code for this order',
  prize: 'FERNWOOD-WINTER-2026-25',
  prizeNote:
    'Enter this code at checkout within 30 days. It works once, on full-price items only, and cannot be combined with another offer or exchanged for store credit.',
  hiddenNote: 'Scratch the cloud above with your finger or the cursor to find the code that belongs to this pass.',
  detail:
    'Scratch the foil to find your code. One code per customer, it works on anything in the shop except gift cards and pre-orders, and it expires thirty days after the pass is first opened, whether or not the foil has been scratched.',
  revealLabel: 'Scratch it off for me instead',
  copyLabel: 'Copy the code to the clipboard',
  copiedLabel: 'Copied to the clipboard',
  revealAt: 0.4,
  brushSize: 'broad',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(12px, 3vw, 40px)',
  background: '#f3f3f1',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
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
        <ScratchCoupon {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
