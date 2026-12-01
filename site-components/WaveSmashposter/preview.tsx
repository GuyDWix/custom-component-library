import '@fontsource/anton/400.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import { useMemo } from 'react';
import HandCrushPoster from './Component';
import type { HandCrushPosterProps } from './Component';

const worst: HandCrushPosterProps = {
  posterHeadline: 'Opening extraordinarily soon',
  posterName: 'Kristiansand—Vesterbrogade—Winterlight, the after-hours listening-room residency',
  posterDate: '',
  revealHeadline: 'The after-hours listening-room residency opens on the fourteenth of March',
  revealText:
    'Twelve seats a night, every night from the fourteenth of March until the last Sunday in June, in the old boiler room under the north stair. Leave your name and we will hold one of those seats for you during the first week, before the public booking page goes live, and we will write to you once with the entrance code and nothing else afterwards.',
  actionLabel: 'Hold one of the twelve seats for me during the first week',
  actionLink: '',
  cameraButtonLabel: 'Turn on the laptop camera so a hand can fold the poster shut',
  cameraOffMessage:
    'The camera is switched off or was not allowed, so tap the poster, or press Enter while it is focused, to crush it instead.',
  handSensitivity: 1,
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#09090b',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <HandCrushPoster {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
