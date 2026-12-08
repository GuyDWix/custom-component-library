import { useMemo } from 'react';
import SteamyRainWindow from './Component';
import type { SteamyRainWindowProps, WindowBackground } from './Component';

const worst: SteamyRainWindowProps = {
  image: '',
  wipeSize: 100,
  fogDensity: 100,
  refogSpeed: 100,
  rainIntensity: 100,
};

const SAMPLE_VIDEO = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#101312',
};

/* Preview only: a busy page behind a see-through window, so the steam has something to cover */
const pageBehind = {
  ...stage,
  position: 'relative' as const,
  background:
    'radial-gradient(circle at 18% 22%, #ff6b4a 0 14%, transparent 15%), radial-gradient(circle at 78% 30%, #3a7bff 0 18%, transparent 19%), radial-gradient(circle at 60% 82%, #ffd23f 0 16%, transparent 17%), linear-gradient(135deg, #f4efe6, #e3ecf2)',
};

const pageWord = {
  position: 'absolute' as const,
  inset: 0,
  display: 'grid',
  placeItems: 'center',
  margin: 0,
  fontFamily: 'system-ui, sans-serif',
  fontSize: 'clamp(48px, 13vw, 180px)',
  fontWeight: 800,
  letterSpacing: '-0.04em',
  color: '#14181a',
  pointerEvents: 'none' as const,
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  // Preview-only switches: ?bg=none | image | video, ?radius=40
  const bg = (params.get('bg') as WindowBackground) || 'image';
  const settings: SteamyRainWindowProps = {
    background: bg,
    video: bg === 'video' ? SAMPLE_VIDEO : '',
    ...(params.get('radius') ? { cornerRadius: Number(params.get('radius')) } : {}),
  };
  const see = bg === 'none';
  return (
    <div style={see ? pageBehind : stage}>
      {see ? <p style={pageWord} aria-hidden="true">Rainy day</p> : null}
      <div style={{ width: '100%', maxWidth: 1200, position: 'relative' }}>
        <SteamyRainWindow {...settings} {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
