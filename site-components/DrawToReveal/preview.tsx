import { useMemo } from 'react';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import DrawToReveal from './Component';
import type { DrawToRevealProps } from './Component';

const PARAGRAPH =
  'This was meant to be one calm sentence, but the owner pasted the whole note in: the kitchen opens at six, the first seating is at half past, the tasting runs to nine courses with a pause after the fifth, the room holds twenty-two, children are welcome at the early seating only, and anyone arriving by the coast road should allow an extra quarter of an hour because the bridge is single-lane until spring.';

const worst: DrawToRevealProps = {
  prompt: 'Draw a circle, a heart or a check mark anywhere on this sheet to choose.',
  shapes: [
    {
      shape: 'circle',
      label: 'See-the-whole-nine-course-winter-tasting-menu',
      revealTitle: 'The-uncompromisingly-long-nine-course-winter-menu',
      revealText: PARAGRAPH,
      linkLabel: 'Read-the-full-menu-and-the-wine-pairing-notes',
      linkUrl: '#menu',
    },
    {
      shape: 'heart',
      label: 'Save-this-evening-to-my-shortlist-for-later-on',
      revealTitle: 'Saved for later.',
    },
    {
      shape: 'check',
      label: 'Yes-I-will-be-there-with-one-plus-one-guest-too',
      revealTitle: 'You are on the list, with one guest, at the early seating.',
      revealText: PARAGRAPH,
      linkLabel: 'Add it to your calendar',
      linkUrl: '',
    },
  ],
  retryLabel: 'Go-back-and-draw-a-different-shape-instead',
  missLabel:
    'That drawing did not look enough like a circle, a heart or a check mark for us to be sure which one you meant, so nothing was chosen.',
  strictness: 'strict',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#e6e3dc',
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
        <DrawToReveal {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
