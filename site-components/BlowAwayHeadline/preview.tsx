import { useEffect, useMemo } from 'react';
import '@fontsource/bricolage-grotesque/500.css';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/bricolage-grotesque/800.css';
import BlowAwayHeadline from './Component';
import type { BlowAwayHeadlinePreset, BlowAwayHeadlineProps } from './Component';

// Showcase only: the faces the six cell-grid presets name. Codegen loads them itself after a paste.
const PRESET_FONTS =
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@600&family=Kanit:wght@800;900&family=Montserrat:wght@900&family=Oswald:wght@700&family=Syne:wght@800&family=Tektur:wght@900&display=swap';
const PRESETS: BlowAwayHeadlinePreset[] = ['dust', 'switch', 'halftone', 'dingbats', 'typed', 'scanline', 'knockout'];

const worst: BlowAwayHeadlineProps = {
  messages: [
    { text: 'Uncompromisingly-over-engineered-launch-night' },
    {
      text: 'This announcement is far longer than the two or three words it was meant to be: the owner pasted in the venue, the date, the dress code, the name of the band, the time the doors open and a reminder that tickets are limited, and it still has to settle out of the dust without a single word breaking.',
    },
    { text: 'Arrives 12 June' },
    { text: 'Pre-order opens Monday' },
    { text: 'Vingt-quatre heures seulement' },
    { text: 'No' },
    { text: 'Limited to 300 hand-numbered copies' },
    { text: 'Doors 19:00 / Show 20:30' },
    { text: 'See you there' },
  ],
  holdLabel: 'Press and hold here to blow the dust off the announcement',
  micLabel: 'Use my microphone and let me blow at the screen instead',
  micOnLabel: 'The microphone is listening, blow at the screen now',
  micDeniedLabel:
    'The microphone is blocked or missing on this device, so nothing is listening. Holding the button does exactly the same thing.',
  sensitivity: 1.4,
  particleDensity: 'rich',
  loop: true,
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(0px, 3vw, 40px)',
  background: '#1b1c1f',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  /* The library card renders this page at 1280x800 and shows its centre 1040x650, so the
     thumbnail keeps the whole frame inside that window. */
  const isThumb = params.get('thumb') === '1';
  const asked = params.get('preset') as BlowAwayHeadlinePreset | null;
  const preset = asked && PRESETS.includes(asked) ? asked : 'knockout';
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = PRESET_FONTS;
    document.head.appendChild(link);
    return () => link.remove();
  }, []);
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: isThumb ? 1040 : 1280 }}>
        <BlowAwayHeadline {...(isWorst ? worst : {})} preset={preset} />
      </div>
    </div>
  );
}
