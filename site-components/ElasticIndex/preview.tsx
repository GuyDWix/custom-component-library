import { useMemo } from 'react';
import '@fontsource/anton/400.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import ElasticIndex from './Component';
import type { ElasticIndexItem, ElasticIndexProps } from './Component';

const photo = (id: string) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=70`;

const PARAGRAPH =
  'Mixed-use riverside hall with a public reading room, three rehearsal studios, a ferry landing and a rooftop orchard, delivered in four phases with the municipality, two engineering firms and a residents committee that met every second Thursday for six years.';

const BASE: ElasticIndexItem[] = [
  {
    title: 'Uncompromisingly-Over-Engineered-Riverside-Hall',
    meta: PARAGRAPH,
    year: '2019 to 2026',
    image: photo('1487958449943-2429e8be8625'),
    alt: 'White modern building against a clear sky',
    url: '#riverside-hall',
  },
  { title: 'No Image Here', meta: 'A row with no picture and no link', year: '2025', image: '' },
  { title: 'Bare', image: photo('1511818966892-d7d671e672a2'), alt: '' },
  {
    title: 'Internationalisation Pavilion',
    meta: PARAGRAPH,
    image: '',
    url: '#pavilion',
  },
  {
    title: 'Salt Works',
    meta: 'Cultural centre, Aveiro',
    year: '2026',
    image: photo('1486718448742-163732cd1544'),
    alt: 'Pale building volume',
    url: '#salt-works',
  },
  {
    title: 'The Very Long Name Of A Quite Ordinary Courtyard House',
    year: '2024',
    image: 'https://images.unsplash.com/photo-0000000000000-dead?w=10',
    alt: 'An image that does not load',
    url: '#courtyard',
  },
  { title: 'Kiln Yard', meta: 'Studio housing, Ghent', year: '2025', image: photo('1494526585095-c41746248156'), alt: 'House', url: '#kiln' },
  { title: 'X', meta: '', year: '', image: '', url: '' },
];

const worst: ElasticIndexProps = {
  items: [...BASE, ...BASE, ...BASE],
  stretch: 2,
  springiness: 'loose',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  padding: 'clamp(0px, 2vw, 32px)',
  background: '#dfe2e7',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1280, marginInline: 'auto' }}>
        <ElasticIndex {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
