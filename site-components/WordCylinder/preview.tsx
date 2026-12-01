import { useMemo } from 'react';
import '@fontsource/archivo/300.css';
import '@fontsource/archivo/400.css';
import '@fontsource/jetbrains-mono/500.css';
import WordCylinder from './Component';
import type { WordCylinderProps } from './Component';

const PARAGRAPH =
  'This caption is far longer than the two short sentences it is meant to be: the owner pasted in the whole method statement, who attends the first workshop, what gets written on the wall, how long the silence lasts before anyone is allowed to propose a fix, and it still has to sit beside the reel without touching anything.';

const worst: WordCylinderProps = {
  chapters: [
    { word: 'Uncompromisingly-over-engineered-headline', caption: PARAGRAPH },
    { word: 'Listen', caption: '' },
    { word: 'Question', caption: PARAGRAPH },
    { word: 'Sketch', caption: 'Short.' },
    { word: 'Reduce', caption: PARAGRAPH },
    { word: 'Refine', caption: PARAGRAPH },
    { word: 'Prototype', caption: PARAGRAPH },
    { word: 'Test', caption: PARAGRAPH },
    { word: 'Measure', caption: PARAGRAPH },
    { word: 'Rewrite', caption: PARAGRAPH },
    { word: 'Align', caption: PARAGRAPH },
    { word: 'Polish', caption: PARAGRAPH },
    { word: 'Proof', caption: PARAGRAPH },
    { word: 'Ship', caption: PARAGRAPH },
    { word: 'Review', caption: PARAGRAPH },
  ],
  finalWord: 'Understanding',
  subline: PARAGRAPH,
  footnote: '',
};

const TRIGGERS = ['auto', 'scroll', 'click'] as const;

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  /* Preview-only: ?trigger=scroll adds room above and below so the scroll
     setting can be tried. The component itself has no such switch. */
  const asked = params.get('trigger');
  const trigger = TRIGGERS.find((t) => t === asked);
  const room = trigger === 'scroll' ? '110vh' : 'clamp(16px, 4vw, 56px)';
  const stage = {
    minHeight: '100vh',
    boxSizing: 'border-box' as const,
    display: 'grid',
    placeItems: 'center',
    paddingInline: 'clamp(0px, 4vw, 56px)',
    paddingBlock: room,
    background: '#1b1b1d',
  };
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1280 }}>
        <WordCylinder {...(isWorst ? worst : {})} {...(trigger ? { trigger } : {})} />
      </div>
    </div>
  );
}
