import { useEffect, useMemo } from 'react';
import StepCardFan from './Component';
import type { StepCardFanProps } from './Component';

// The showcase loads the same catalog face the component names.
const FONTS_HREF = 'https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700&display=swap';

const worst: StepCardFanProps = {
  heading: 'Everything that happens between your very first message and the day your brand-new website finally goes live',
  stepsToShow: 15,
  steps: [
    {
      title: 'Discovery-and-requirements-gathering-workshop session',
      text:
        'We sit down together, in person or on a video call, and go through your goals, your audience, the competitors you admire, the pages you need and every integration your business relies on, so nothing is missed later.',
    },
    { title: 'Quote' },
    { title: 'Contract and deposit', text: 'Sign online and pay a 30% deposit.' },
    { title: 'Content collection', text: 'Send us your texts, photos and logo.' },
    { title: 'Sitemap', text: 'We agree on the pages and navigation.' },
    { title: 'Wireframes', text: 'Simple layouts for every page.' },
    { title: 'Visual design', text: 'Colours, type and imagery applied.' },
    { title: 'Your feedback', text: 'Two rounds of changes are included.' },
    { title: 'Build', text: 'We build the site on Wix.' },
    { title: 'Testing', text: 'Every page on phone, tablet and desktop.' },
    { title: 'Training', text: 'A short session so you can edit it yourself.' },
    { title: 'Domain setup', text: 'We connect your domain.' },
    { title: 'Launch', text: 'The site goes live.' },
    { title: 'Check-in', text: 'We check in after two weeks.' },
    { title: 'Ongoing care', text: 'Optional monthly support.' },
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
  const lengthParam = params.get('length');
  const cardLength = lengthParam === 'short' || lengthParam === 'long' ? lengthParam : undefined;

  useEffect(() => {
    if (document.querySelector(`link[href="${FONTS_HREF}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS_HREF;
    document.head.appendChild(link);
  }, []);

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <StepCardFan {...(isWorst ? worst : {})} cardLength={cardLength} />
      </div>
    </div>
  );
}
