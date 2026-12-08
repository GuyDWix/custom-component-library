import { useMemo } from 'react';
import '@fontsource/anton/400.css';
import VelocityMarquee from './Component';
import type { VelocityMarqueeProps } from './Component';

const worst: VelocityMarqueeProps = {
  items: [
    { text: 'Uncompromisingly-over-engineered-in-every-possible-way', image: '' },
    { text: 'A', image: '' },
    { text: 'A phrase that is really a whole sentence the owner pasted in by mistake' },
    { text: 'Made to move' }, { text: 'Small batches' }, { text: 'Resoled for life' }, { text: 'Since 2014' },
    { text: 'Nine' }, { text: 'Ten' }, { text: 'Eleven' }, { text: 'Twelve' },
  ],
};

// The stage is tall on purpose: scrolling it shows the band speeding up and leaning.
const stage = {
  minHeight: '230vh',
  boxSizing: 'border-box' as const,
  paddingTop: '16vh',
  background: '#101116',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <VelocityMarquee {...(isWorst ? worst : {})} />
    </div>
  );
}
