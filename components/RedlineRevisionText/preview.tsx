import { useEffect, useMemo } from 'react';
import RedlineRevisionText from './Component';
import type { RedlineSegment } from './Component';

const worstSegments: RedlineSegment[] = [
  { text: 'For more than twenty-five years our internationally recognised multidisciplinary studio has ' },
  { text: 'made', replacement: 'carefully handcrafted and relentlessly user-tested' },
  { text: ' websites, ' },
  { text: 'brochures, catalogues, leaflets and assorted printed collateral', replacement: 'campaigns' },
  { text: ' and ' },
  { text: '', replacement: 'award-winning' },
  { text: ' identities for ' },
  { text: 'companies', replacement: 'Anticonstitutionnellement-Großunternehmen' },
  { text: ' that want to be ' },
  { text: 'noticed', replacement: 'remembered' },
  { text: ' ' },
  { text: 'someday', replacement: 'tomorrow' },
  { text: '.' },
];

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const worst = params.get('worst') === '1';

  // Showcase only: load the same Wix catalog faces the component names (codegen loads them itself).
  useEffect(() => {
    const id = 'rrt-fonts';
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Archivo:wght@900&family=Mansalva&display=swap';
    document.head.appendChild(link);
  }, []);

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 980 }}>
        <RedlineRevisionText
          {...(worst
            ? {
                segments: worstSegments,
                note: 'Much better — but please trim this before it goes to the printer on Thursday morning. R.',
              }
            : {})}
        />
      </div>
    </div>
  );
}
