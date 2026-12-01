import { useEffect, useMemo } from 'react';
import BreakTheLimits from './Component';
import type { BreakTheLimitsProps } from './Component';

const worst: BreakTheLimitsProps = { text: 'Internationalization breaks every limit imaginable', fontSize: 64, cardTitle: '001 / A very long card title that keeps going and going', cardRows: [{ label: 'Origin', value: 'An extraordinarily-long-hyphenated-origin-that-refuses-to-wrap' }, { label: 'Process', value: 'Fully washed' }, { label: 'Weight', value: 'Midnight tobacco, burnt honey, orange peel, smoke, cacao nibs' }, { label: 'Roaster', value: 'Alto Roasters / London' }, { label: 'Notes', value: 'More rows than usual' }] };

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'block',
  padding: 0,
  background: '#fbf8f5',
};

const FONT_HREF =
  'https://fonts.googleapis.com/css2?family=Syne:wght@700&family=IBM+Plex+Mono:wght@400;600&display=swap';

export default function Preview() {
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_HREF;
    document.head.appendChild(link);
    return () => { link.remove(); };
  }, []);
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  const withReset = params.get('reset') !== '0';
    return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1400, margin: '0 auto' }}>
        <BreakTheLimits {...(isWorst ? worst : {})} {...(withReset ? { showReset: true } : {})} />
      </div>
    </div>
  );
}
