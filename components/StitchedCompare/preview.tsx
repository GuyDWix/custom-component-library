import { useEffect, useMemo } from 'react';
import type { CSSProperties } from 'react';
import StitchedCompare from './Component';

// Preview only: load the Wix catalog faces the component names (codegen loads them on paste).
const FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap';

const stage: CSSProperties = {
  minHeight: '100vh',
  boxSizing: 'border-box',
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#f1f1f1',
};

const worst = {
  beforeImage: '',
  afterImage: '',
  beforeAlt: 'No before photo supplied yet',
  afterAlt: 'No after photo supplied yet',
  beforeLabel:
    'Before — original 1970s living room with worn oak floors, cracked plaster walls, a boarded-up fireplace and single-glazed windows that let the winter draught straight in',
  afterLabel:
    'After — opened to the kitchen, new wide-plank floors, restored fireplace, double-glazed picture windows and warm lighting, finished in eight weeks on a fixed-price contract',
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
      <div style={{ width: '100%', maxWidth: 1160 }}>
        <StitchedCompare {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
