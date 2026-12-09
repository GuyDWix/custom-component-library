import '@fontsource/bodoni-moda/400.css';
import '@fontsource/bodoni-moda/500.css';
import '@fontsource/bodoni-moda/700.css';
import '@fontsource/pinyon-script/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/700.css';
import { useEffect, useMemo, useRef } from 'react';
import WaxSealInvite from './Component';
import type { WaxSealInviteProps } from './Component';

const worst: WaxSealInviteProps = {
  cornerTitle: 'The annual founders celebration / summer edition',
  cornerText: 'Long tables, small growers and a string trio until the light goes.',
  details: 'Saturday 14 June 2027\nArrivals from 6.30 pm, dinner seated 7.15 pm\nThe Walled Garden, 1200 Old Orangery Lane, Upper Castellanos Valley',
  footer: 'Dress is garden-party smart; flat shoes are wise on the lawn. Vegetarian and allergy-friendly menus on request.',
  heading: 'The Montgomery-Vanderhoeven-Castellanos Midsummer Garden Supper and Annual Founders Celebration',
  text: 'Join us for an unhurried long-table dinner in the walled garden behind the old orangery: six seasonal courses from our kitchen, natural wines from small growers across the valley, a string trio until the light goes, then coffee, petits fours and candlelight in the glasshouse until very late. Dress is garden-party smart; flat shoes are wise on the lawn. Vegetarian and allergy-friendly menus on request.',
  dateLine: 'Saturday 14 June 2027 · arrivals from 6.30 pm, dinner seated at 7.15 pm sharp',
  sealInitials: 'MVC',
  imageUrl: '',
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
  const startOpen = isWorst || params.get('open') === '1';
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (startOpen) ref.current?.querySelector('button')?.click();
  }, [startOpen]);

  return (
    <div style={stage}>
      <div ref={ref} style={{ width: '100%', maxWidth: 880 }}>
        <WaxSealInvite {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
