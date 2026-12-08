import React, { useEffect, useMemo } from 'react';
import CoverFlow, { CoverFlowItem, CoverFlowProps } from './Component';

/**
 * Gallery preview.
 * The component sizes itself to its container (ResizeObserver, no viewport
 * units), so the preview only has to give it a full-width box.
 * Add ?worst=1 to the URL to see the worst case.
 */

/* Showcase only: load the Wix catalog faces the component names. */
const FONT_HREF =
  'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400&family=DM+Sans:wght@300;400&display=swap';

function useShowcaseFonts() {
  useEffect(() => {
    if (document.querySelector(`link[href="${FONT_HREF}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_HREF;
    document.head.appendChild(link);
  }, []);
}

const U = (id: string) => `https://images.unsplash.com/photo-${id}?w=1200&h=1500&fit=crop&q=80`;
const PHOTOS = [
  '1486406146926-c627a92ad1ab',
  '1431576901776-e539bd916ba2',
  '1487958449943-2429e8be8625',
  '1470723710355-95304d8aece4',
  '1518005020951-eccb494ad742',
  '1513694203232-719a280e022f',
  '1500530855697-b586d89ba3ee',
  '1506744038136-46273834b3fb',
  '1449157291145-7efd050a4d0e',
].map(U);

/* Worst case: 3x the items, a very long hyphenated title, a paragraph where
   one line is expected, a photo that fails to load, missing titles and captions. */
const worstItems: CoverFlowItem[] = [...PHOTOS, ...PHOTOS, ...PHOTOS].map((image, i) => ({
  image,
  title: ['Ascent', 'Vertical Study', 'Folded Plane', 'Signal', 'Reflections-on-an-Unfinished-Courtyard-at-First-Light', 'Quiet Room'][i] || '',
  caption:
    [
      'Mara Lind — Archival pigment print, 2023',
      '',
      'Ines Calvo — C-type print, 2021',
      'Ren Aoki — Pigment on cotton rag, 2022',
      'Lea Moreau — Chromogenic print made over three winters in a studio flooded with north light, mounted on aluminium and shown here for the first time alongside the working sketches, 2020',
    ][i] || '',
}));
worstItems[4].image = 'https://images.unsplash.com/photo-0000000000000-missing?w=1200';
const worst: CoverFlowProps = { items: worstItems };
const empty: CoverFlowProps = { items: [{ image: '', title: '', caption: '' }] };

export default function Preview(props: CoverFlowProps) {
  useShowcaseFonts();
  const params = useMemo(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const isWorst = params.get('worst') === '1';
  /* ?empty=1 shows the one-item-with-no-photo case */
  const isEmpty = params.get('empty') === '1';
  return (
    <div style={{ width: '100%', overflow: 'hidden' }}>
      <CoverFlow {...(isWorst ? worst : {})} {...(isEmpty ? empty : {})} {...props} />
    </div>
  );
}

/** Variants shown as separate cards in the gallery. */
export const variants: { name: string; props: CoverFlowProps }[] = [
  {
    name: 'Museum (default)',
    props: {},
  },
  {
    name: 'Landscape',
    props: {
      aspect: 'landscape',
      cardSize: 'large',
      angle: '55',
      spotlight: false,
      imageTreatment: 'muted',
    },
  },
  {
    name: 'Contact sheet',
    props: {
      aspect: 'square',
      imageTreatment: 'grayscale',
      cardSize: 'small',
      spacing: 'loose',
      angle: '45',
      depth: 'shallow',
      reflection: false,
      snapFeel: 'snappy',
    },
  },
];
