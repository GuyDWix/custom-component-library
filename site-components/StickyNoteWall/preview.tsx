import { useMemo } from 'react';
import '@fontsource/caveat/600.css';
import '@fontsource/caveat/700.css';
import '@fontsource/wix-madefor-display/400.css';
import '@fontsource/wix-madefor-display/600.css';
import StickyNotesBoard from './Component';
import type { StickyNotesBoardProps } from './Component';

const worst: StickyNotesBoardProps = {
  notes: [
    { text: 'An-extraordinarily-long-hyphenated-reminder-that-refuses-to-wrap-politely', tag: 'Very important task', color: 'gold', x: 40, y: 2, tilt: -1 },
    { text: 'Call Alexandria-Montgomery about the invoice and the Thursday client review', tag: 'Task', color: 'pink', x: 62, y: 28, tilt: 1.2 },
    { text: 'Brand ideas', tag: '', color: 'yellow', x: 2, y: 38, tilt: 0.4 },
    { text: 'Same vibe, new twist, but this time with a whole lot more words on the note', tag: 'Context', color: 'blue', x: 34, y: 52, tilt: -0.6 },
    { text: 'Ship it on Friday', tag: 'P2', color: 'green', x: 66, y: 68, tilt: 1.6 },
    { text: 'Water the plants', tag: 'Home', color: 'yellow', x: 4, y: 70, tilt: -1.4 },
    { text: 'Book flights', tag: 'Trip', color: 'pink', x: 8, y: 6, tilt: 2 },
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
      <div style={{ width: '100%', maxWidth: 760 }}>
        <StickyNotesBoard {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
