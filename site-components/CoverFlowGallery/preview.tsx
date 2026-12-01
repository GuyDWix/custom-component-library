import React from 'react';
import CoverFlow, { CoverFlowProps } from './Component';

/**
 * Gallery preview.
 * The component sizes itself to its container (ResizeObserver, no viewport
 * units), so the preview only has to give it a full-width box.
 */
export default function Preview(props: CoverFlowProps) {
  return (
    <div style={{ width: '100%', overflow: 'hidden' }}>
      <CoverFlow {...props} />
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
    name: 'Daylight',
    props: {
      eyebrow: 'Gallery 1 — Daylight',
      backgroundColor: '#F5F4F1',
      floorColor: '#E7E5E1',
      lightColor: '#FFFFFF',
      textColor: '#1C1917',
      mutedColor: '#78716C',
      accentColor: '#1C1917',
      spotlight: false,
      imageTreatment: 'muted',
    },
  },
  {
    name: 'Contact sheet',
    props: {
      eyebrow: 'Gallery 2 — Contact Sheet',
      aspect: 'square',
      imageTreatment: 'grayscale',
      cardSize: 'small',
      spacing: 'loose',
      angle: '45',
      depth: 'shallow',
      reflection: false,
      snapFeel: 'snappy',
      titleFont: 'DM Sans',
      titleSize: '32',
    },
  },
];
