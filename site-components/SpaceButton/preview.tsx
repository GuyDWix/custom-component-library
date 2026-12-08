import { useMemo } from 'react';
import '@fontsource/wix-madefor-display/400.css';
import ShaderButton from './Component';
import type { ShaderButtonProps } from './Component';

const worst: ShaderButtonProps = {
  label: 'Continue-to-the-extraordinarily-long-checkout-confirmation-step and finish your order today',
  link: '',
};

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  background: '#000000',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';
  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 640, display: 'grid', placeItems: 'center' }}>
        <ShaderButton {...(isWorst ? worst : {})} />
      </div>
    </div>
  );
}
