import { useEffect, useMemo } from 'react';
import ReceiptCard from './Component';
import type { ReceiptCardProps, ReceiptItem } from './Component';

const FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;600;700&family=Montserrat:wght@600&family=Cormorant+Garamond:wght@500&display=swap';

const worstItems: ReceiptItem[] = [
  { name: 'Extra-large oat milk cappuccino with an additional shot of single-origin Ethiopian espresso and cinnamon', price: 7.85 },
  { name: 'Tea', price: 2 },
  { name: 'Smoked salmon, crème fraîche and dill on toasted sourdough', price: 14.5 },
  { name: 'Gift wrapping (no charge)' },
  { name: 'Croissant', price: 3.8 },
  { name: 'Pain au chocolat', price: 3.9 },
  { name: 'Seasonal fruit bowl with granola, honey and Greek yoghurt', price: 9.25 },
  { name: 'Sparkling water 750ml', price: 4 },
  { name: 'Banana bread', price: 3.6 },
  { name: 'Catering platter for twelve people', price: 1249.99 },
  { name: 'Iced matcha', price: 5.5 },
  { name: 'Takeaway cup deposit', price: 0.5 },
];

const worst: ReceiptCardProps = {
  label: 'Order summary receipt',
  number: 'No. 2026-118-004821',
  logoStyle: 'text',
  title: 'The Very Long Named Neighbourhood Bakery',
  logoLine: 'Bakery, coffee roasters & weekend market stall',
  tagline: '/1847 Westminster Bridge Road, Unit 12B, Riverside Market Hall/',
  meta: '',
  items: worstItems,
  totalLabel: 'Amount due including service',
  currency: 'CHF ',
  contact: 'tel. +41 44 555 01 23 · hello@verylongbakeryname.ch',
  handle: '@theverylongneighbourhoodbakery',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#f1eeea',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';

  useEffect(() => {
    if (document.querySelector(`link[href="${FONTS_HREF}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS_HREF;
    document.head.appendChild(link);
  }, []);

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1100 }}>
        <ReceiptCard {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
