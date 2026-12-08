import { useMemo } from 'react';
import '@fontsource/wix-madefor-display/600.css';
import '@fontsource/wix-madefor-display/700.css';
import '@fontsource/wix-madefor-display/800.css';
import StickerBoard from './Component';
import type { StickerBoardProps, StickerShape, StickerColor } from './Component';

const shapes: StickerShape[] = ['plain', 'heart', 'pill', 'eyes', 'oval', 'starburst', 'holo', 'tag', 'card', 'checker', 'box', 'ticket', 'circle', 'banner', 'smiley'];
const colors: (StickerColor | undefined)[] = ['red', 'pink', 'yellow', 'green', 'brown', undefined];
const words = [
  'An-extraordinarily-long-hyphenated-sticker-word-that-keeps-going',
  'A whole sentence where one word was expected, typed in full by an owner',
  'tiny',
  '?!',
  'Independence',
  '',
];

const worst: StickerBoardProps = {
  resetLabel: 'Put every single sticker back exactly where it started',
  stickers: [
    ...Array.from({ length: 48 }, (_, i) => ({
      shape: shapes[i % shapes.length],
      text: words[i % words.length],
      capitals: i % 4 === 0,
      color: colors[i % colors.length],
      alt: 'An-extraordinarily-long-hyphenated-picture-description',
      x: (i * 37) % 100,
      y: (i * 53) % 100,
      size: i % 7 === 0 ? 2 : 0.6 + (i % 3) * 0.3,
      rotation: ((i * 29) % 50) - 25,
    })),
    { image: '', x: 50, y: 50 },
    { image: 'https://example.invalid/missing.png', alt: 'Broken picture', x: 88, y: 12 },
  ],
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: 'transparent',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  // Preview-only switches for checking settings: ?edge=0, ?peel=easy|stubborn, ?remember=1
  const settings: StickerBoardProps = {
    paperEdge: params.get('edge') !== '0',
    rememberPositions: params.get('remember') === '1',
    peelStrength: (params.get('peel') as StickerBoardProps['peelStrength']) || 'normal',
  };
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <StickerBoard {...settings} {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
