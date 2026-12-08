import { useEffect, useMemo } from 'react';
import RollingPriceToggle from './Component';
import type { RollingPriceOption } from './Component';

const worstOptions: RollingPriceOption[] = [
  {
    label: 'Pay as you go, billed every month',
    price: 9.5,
    period: 'per month, billed monthly with no long term commitment',
    saving: '',
    features: [
      'Everyday current account with no minimum balance and no monthly maintenance fee whatsoever',
      'Round-up savings pot',
      'Free cash withdrawals at any partner machine in the country',
      'Card payments abroad',
      'Monthly statements',
    ].join('\n'),
  },
  {
    label: 'Quarterly instalments',
    price: 1249.99,
    period: 'per quarter, billed every three months',
    saving: 'Save $1,000,000.00 compared with paying monthly for a whole decade',
    features: [
      'Everyday current account with no minimum balance and no monthly maintenance fee whatsoever',
      'Round-up savings pot',
      'Card payments abroad',
      'Free cash withdrawals at any partner machine in the country',
      'Monthly statements',
      'Spending insights and category budgets',
      'Joint account for up to four family members',
      'Dedicated relationship manager',
    ].join('\n'),
  },
  {
    label: 'Yearly, paid up front',
    price: 12499.99,
    period: 'per year',
    saving: 'Save 20%',
    features: [
      'Boosted savings rate on balances up to the first one hundred thousand',
      'Card payments abroad',
      'Round-up savings pot',
      'Everyday current account with no minimum balance and no monthly maintenance fee whatsoever',
      'Free cash withdrawals at any partner machine in the country',
      'Priority phone support, answered by a named person within two minutes',
      'Spending insights and category budgets',
      'Joint account for up to four family members',
      'Dedicated relationship manager',
      'Travel insurance for the whole household',
      'Early access to new savings products',
      'Annual financial health check',
    ].join('\n'),
  },
  {
    label: 'Every two years',
    price: 3,
    period: 'per day',
    saving: 'Save $5',
    features: 'Everyday current account\nRound-up savings pot',
  },
];

const crossTile =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='34' height='34'><path d='M0 .5h3M31 .5h3M.5 0v3M.5 31v3' stroke='%23647496' stroke-opacity='0.12' stroke-width='1' fill='none'/></svg>\")";

const stage = {
  minHeight: '100vh',
  boxSizing: 'border-box' as const,
  display: 'grid',
  placeItems: 'center',
  padding: 'clamp(16px, 4vw, 56px)',
  backgroundColor: '#f6f8fd',
  backgroundImage: `${crossTile}, linear-gradient(rgba(100, 116, 150, 0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(100, 116, 150, 0.045) 1px, transparent 1px)`,
  backgroundSize: '34px 34px, 34px 34px, 34px 34px',
  backgroundPosition: 'center top',
};

export default function Preview() {
  const params = useMemo(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), []);
  const isWorst = params.get('worst') === '1';

  // Showcase only: load Inter (a Wix catalog font; Studio 2 loads it itself after paste).
  useEffect(() => {
    if (document.getElementById('rp-inter')) return;
    const link = document.createElement('link');
    link.id = 'rp-inter';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap';
    document.head.appendChild(link);
  }, []);

  return (
    <div style={stage}>
      <div style={{ width: '100%', maxWidth: 1200 }}>
        <RollingPriceToggle {...(isWorst ? { options: worstOptions, currency: 'CHF ' } : {})} />
      </div>
    </div>
  );
}
