import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/fraunces/400.css';
import { useMemo } from 'react';
import TabsShowcase from './Component';
import type { TabsShowcaseProps, TabsShowcaseTab } from './Component';

const longTab = (n: number): TabsShowcaseTab => ({
  label: `Section ${n}`,
  title: `Extraordinarily-long-hyphenated-headline-number-${n} that keeps going across several lines`,
  description:
    'A whole paragraph where a single sentence is expected: it explains the idea, the audience, the benefits, the pricing logic and what happens after the visitor clicks, so the card has to grow without breaking.',
  buttonLabel: 'Start your free trial today',
  buttonUrl: '#',
  linkLabel: 'Read the full documentation',
  linkUrl: '#',
});

const worst: TabsShowcaseProps = {
  tabs: [
    longTab(1),
    longTab(2),
    { ...longTab(3), label: 'Short', buttonLabel: '', linkLabel: '' },
    longTab(4), // ignored: the component shows three sections at most
  ],
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#faf8f5',
};

export default function Preview() {
  const isWorst = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search).get('worst') === '1',
    [],
  );

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1180 }}>
        <TabsShowcase {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
