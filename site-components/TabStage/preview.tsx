import { useMemo } from 'react';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/inter/300.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import TabStage from './Component';
import type { TabStageLink, TabStageProps, TabStageSocialLink } from './Component';

const LONG_LABEL = 'Conservation-and-Adaptive-Reuse-Consultancy';
const PARAGRAPH =
  'This caption is far longer than the single line a caption normally gets: the owner pasted in the whole project note, the client, the year it completed, the photographer and the materials, and it still has to sit cleanly beside the picture at every width.';

const worstLinks: TabStageLink[] = Array.from({ length: 15 }, (_, i) => ({
  label: i === 0 ? LONG_LABEL : `Section number ${i + 1}`,
  url: `#section-${i + 1}`,
  caption: i === 1 ? '' : PARAGRAPH,
  image:
    i === 2
      ? ''
      : 'https://images.unsplash.com/photo-1787499684271-5197624d22fc?w=900&h=1100&fit=crop&q=80',
}));

const worstSocials: TabStageSocialLink[] = [
  { label: 'Instagram', url: '#instagram' },
  { label: 'LinkedIn', url: '#linkedin' },
  { label: 'Pinterest', url: '#pinterest' },
  { label: 'Behance', url: '#behance' },
  { label: 'Are.na', url: '#arena' },
];

const worst: TabStageProps = {
  logoText: 'Atelier Nord Architecture and Interiors',
  links: worstLinks,
  socialLinks: worstSocials,
  contactEmail: 'studio.enquiries.and.new.projects@ateliernord.studio',
  contactAddress: 'Akersgata 18, fourth floor, 0158 Oslo, Norway',
  linkSize: 'huge',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#0f0f10',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <TabStage {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
