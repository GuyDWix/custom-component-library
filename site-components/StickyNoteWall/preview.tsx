import { useMemo } from 'react';
import '@fontsource/caveat/600.css';
import '@fontsource/caveat/700.css';
import '@fontsource/wix-madefor-display/400.css';
import '@fontsource/wix-madefor-display/600.css';
import StickyNotesBoard from './Component';
import type { StickyNotesBoardProps } from './Component';

const worst: StickyNotesBoardProps = {
  notes: [
    { text: 'An-extraordinarily-long-hyphenated-brand-name-that-refuses-to-wrap-politely', heading: 'Naming shortlist for the new identity', bodyColor: '', stripColor: '#fcc209', x: 34, y: 4, tilt: -1 },
    { text: 'Call Alexandria-Montgomery about the logo revisions and the Thursday client presentation', heading: 'Client', bodyColor: '', stripColor: '#fe94fd', x: 52, y: 30, tilt: 1.2 },
    { text: 'Moodboard', heading: '', bodyColor: '', stripColor: '#f3ff64', x: 4, y: 38, tilt: 0.4 },
    { text: 'Same palette, new twist, but this time with a whole lot more words about type, color and tone', heading: 'Typography', bodyColor: '', stripColor: '#7fd1ff', x: 20, y: 58, tilt: -0.6 },
    { text: 'Send final files', heading: 'Delivery', bodyColor: '', stripColor: '#8efe5a', x: 72, y: 62, tilt: 1.6 },
    { text: 'Export the logo suite', heading: 'Files', bodyColor: '', stripColor: '#f3ff64', x: 8, y: 6, tilt: -1.4 },
    { text: 'Kickoff call', heading: 'Day 1', bodyColor: '', stripColor: '#fe94fd', x: 80, y: 6, tilt: 2 },
  ],
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#ffffff',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1280 }}>
        <StickyNotesBoard {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
