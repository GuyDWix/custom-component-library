import { useEffect, useMemo } from 'react';
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/instrument-sans/600.css';
import IslandNav from './Component';
import type { IslandNavProps } from './Component';

const worst: IslandNavProps = {
  brand: 'Maison Orrin-Vandersteen & Daughters',
  ctaLabel: 'Book a private fitting appointment',
  links: [
    { label: 'Ready-to-wear collections', note: 'This note is far longer than the single short line it is meant to be, because the owner pasted a whole paragraph about the season in here.', image: '' },
    { label: 'Campaigns', note: '' },
    { label: 'Atelier-and-workroom', image: '' },
    { label: 'Journal' },
    { label: 'Stockists' },
    { label: 'Sustainability' },
    { label: 'Careers' },
    { label: 'Press' },
  ],
  contactLabel: 'appointments-and-private-clients@maison-orrin-vandersteen.example',
  socials: [
    { label: 'Instagram' }, { label: 'Vimeo' }, { label: 'Newsletter' }, { label: 'Pinterest' }, { label: 'LinkedIn' }, { label: 'TikTok' },
  ],
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  padding: 'clamp(12px, 2.4vw, 28px)',
  background:
    'linear-gradient(180deg, rgba(10,12,16,0.15), rgba(10,12,16,0.35)), #c9ced6 url(https://images.unsplash.com/photo-1541972621150-b7a509e9c114?w=2000&h=1400&fit=crop) center / cover',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  const startOpen = params.get('open') === '1';

  useEffect(() => {
    if (!startOpen) return;
    const t = window.setTimeout(() => {
      document.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')?.click();
    }, 500);
    return () => window.clearTimeout(t);
  }, [startOpen]);

  return (
    <div style={stage}>
      <IslandNav {...(isWorst ? worst : {})} />
    </div>
  );
}
