import { useMemo } from 'react';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import PanelAccordion from './Component';
import type { PanelAccordionProps } from './Component';

const worst: PanelAccordionProps = {
  linkLabel: 'Read the complete case study and drawings',
  items: [
    { title: 'The Uncompromisingly-Over-Engineered Hillside Residence', tag: 'A very long location label, Northern Territories, 2019 to 2025', detail: 'This description is far longer than the sentence or two it is meant to be. The owner pasted the surveyor, the commission year, the elevation the house sits at, the two ridges it is framed between and the reason the architect chose that exact seam in the landscape, and it still has to sit inside the panel without being cut off.', href: '#', image: '' },
    { title: 'No photo', detail: 'Missing image.' },
    { title: 'Short' },
    { title: 'Four', href: '#' },
    { title: 'Five' },
    { title: 'Six' },
    { title: 'Seven' },
  ],
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  alignItems: 'center',
  padding: 'clamp(12px, 3vw, 40px)',
  background: '#e8e8e4',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <PanelAccordion {...(isWorst ? worst : {})} />
    </div>
  );
}
