import { useMemo } from 'react';
import '@fontsource/wix-madefor-display/400.css';
import '@fontsource/wix-madefor-display/500.css';
import '@fontsource/wix-madefor-display/600.css';
import '@fontsource/wix-madefor-display/700.css';
import '@fontsource/wix-madefor-display/800.css';
import '@fontsource/sora/300.css';
import MyComponent from './Component';
import type { MyComponentProps } from './Component';

const longName = 'The-extraordinarily-long-hyphenated-project-name-that-refuses-to-wrap-politely';

const worst: MyComponentProps = {
  leftWord: 'A studio name that is far too long for a corner',
  rightWord: 'About us and contact',
  title: 'A selection of work that an owner decided deserved an extremely long title line',
  books: Array.from({ length: 36 }, (_, i) => ({
    title: i % 4 === 0 ? longName : `Project ${i + 1}`,
    year: i % 4 === 2 ? '' : '2025',
    subtitle: i % 3 === 0 ? 'A rather long description of what this project was, where, and for whom, 2025' : i % 3 === 1 ? 'Branding' : '',
    image: i % 5 === 0 ? '' : i % 5 === 1 ? 'https://example.invalid/missing.jpg' : 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=600&q=70',
    link: i % 2 ? '#' : '',
  })),
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  alignItems: 'center',
  background: '#0b0b10',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <MyComponent {...(isWorst ? worst : {})} />
    </div>
  );
}
