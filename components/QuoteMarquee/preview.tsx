import { useEffect } from 'react';
import type { CSSProperties } from 'react';
import QuoteMarquee from './Component';
import type { Quote } from './Component';

const WORST_QUOTES: Quote[] = [
  {
    text:
      'Honestly I was skeptical at first because we had already tried three other tools that promised the same thing, but after the first week our **whole team**, including the two people who usually refuse to change anything, had moved over without being asked. The onboarding was gentle, the defaults were sensible, and every time we hit an edge case the answer was already in the help docs. **Worth it.**',
    name: 'Maximiliana Alexandra Wolfeschlegelsteinhausen-Bergerdorff',
    role: 'Senior Vice President of Customer Experience & Operational Excellence, Internationale Handelsgesellschaft',
    rating: 3,
  },
  {
    text: 'Short one.',
    name: 'Al',
    photo: 'https://images.unsplash.com/photo-0000000000000-broken',
  },
  {
    text: 'A medium length quote with **no rating**, to see how the card holds when optional parts are missing.',
    name: 'Jordan Example',
    role: 'Tester',
  },
];

const page: CSSProperties = {
  minHeight: '100vh',
  margin: 0,
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  boxSizing: 'border-box',
  overflowX: 'hidden',
};

export default function Preview() {
  useEffect(() => {
    document.body.style.margin = '0';
    document.body.style.background = '#0b120b';
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@200;300;400;500;700&display=swap';
    document.head.appendChild(link);
    return () => link.remove();
  }, []);
  const worst = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('worst') === '1';
  return <main style={page}>{worst ? <QuoteMarquee quotes={WORST_QUOTES} /> : <QuoteMarquee />}</main>;
}
