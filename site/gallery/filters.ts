import type { Entry } from './data';
import { statusOf, type Me, type StatusDef, type WorkState, type WorkStatus } from './workflow';

export type StatusFilter = WorkStatus | 'mine';
/** status: null = every status; otherwise the union of the picked ones. */
export type Filters = { q: string; status: StatusFilter[] | null };

export const statusFilters = (statuses: StatusDef[]): { value: StatusFilter; label: string }[] => [
  { value: 'mine', label: 'Mine' },
  ...statuses.map((s) => ({ value: s.key, label: s.label })),
];

export function readFilters(): Filters {
  const p = new URLSearchParams(location.search);
  const status = p.get('status');
  return { q: p.get('q') ?? '', status: status === null || status === 'all' ? null : status.split(',').filter(Boolean) };
}

const LAST_FILTERS_KEY = 'gallery.lastFilters';

export function writeFilters(f: Filters) {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.status) p.set('status', f.status.join(','));
  const qs = p.toString();
  history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
  try { sessionStorage.setItem(LAST_FILTERS_KEY, qs); } catch {}
}

export function galleryHref() {
  try {
    const qs = sessionStorage.getItem(LAST_FILTERS_KEY);
    return qs ? `./?${qs}` : './';
  } catch {
    return './';
  }
}

export const matchesSearch = (e: Entry, q: string) => {
  const needle = q.trim().toLowerCase();
  return !needle || [e.title, e.name, e.job].some((s) => s?.toLowerCase().includes(needle));
};

export function matchesStatus(f: StatusFilter, state: WorkState | undefined, me: Me | null) {
  if (f === 'mine') return !!me && state?.assigneeEmail === me.email;
  return statusOf(state) === f;
}

export const matchesStatuses = (fs: StatusFilter[] | null, state: WorkState | undefined, me: Me | null) =>
  !fs || fs.some((f) => matchesStatus(f, state, me));
