import { useEffect, useMemo } from 'react';
import ElasticButton from './Component';
import type { ElasticButtonProps } from './Component';

const worst: ElasticButtonProps = {
  label: 'Reserve-your-extraordinarily-long-hyphenated-seat for the whole season of events and workshops',
  link: '',
  stretch: 100,
  wobble: 100,
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#0b0b0b',
};

const FONT_URL = 'https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400&display=swap';

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';

  // Loads the font for this preview only; the editor loads it on its own.
  useEffect(() => {
    if (document.querySelector(`link[href="${FONT_URL}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_URL;
    document.head.appendChild(link);
  }, []);

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 640 }}>
        <ElasticButton {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
