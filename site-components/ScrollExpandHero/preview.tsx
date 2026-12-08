import { useEffect, useMemo } from 'react';
import '@fontsource/bricolage-grotesque/400.css';
import '@fontsource/bricolage-grotesque/500.css';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/bricolage-grotesque/700.css';
import ScrollExpandHero from './Component';
import type { ScrollExpandHeroProps } from './Component';

const worst: ScrollExpandHeroProps = {
  lineOne: 'Uncompromisingly',
  lineTwo: 'over-engineered',
  image: '',
  title: 'A statement that runs much longer than the short line it was designed to hold, on purpose.',
  body: 'This paragraph is far longer than the sentence or two it is meant to be: the owner pasted the surveyor, the commission year, the elevation the route sits at, the two ridges it is framed between and the reason the guides chose that exact seam in the landscape, and it still has to sit on the photo without being cut off.',
  ctaLabel: 'Read the complete day-by-day itinerary',
  cornerStart: 'Northern elevation survey point, revision four',
  cornerEnd: '',
};

export default function Preview() {
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  const at = params.get('at');

  useEffect(() => {
    if (!at) return;
    const t = window.setTimeout(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, max * Number(at));
    }, 1800);
    return () => window.clearTimeout(t);
  }, [at]);

  return <ScrollExpandHero {...(isWorst ? worst : {})} />;
}
