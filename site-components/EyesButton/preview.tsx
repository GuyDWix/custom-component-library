import { useMemo } from 'react';
import '@fontsource/wix-madefor-display/400.css';
import '@fontsource/wix-madefor-display/500.css';
import EyesClickToCopyButton from './Component';
import type { EyesClickToCopyButtonProps } from './Component';

const worst: EyesClickToCopyButtonProps = {
  label: 'An-extraordinarily-long-hyphenated-call-to-action that an owner typed in full, far past one short line',
  link: '',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#f6f6f4',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 480 }}>
        <EyesClickToCopyButton {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
