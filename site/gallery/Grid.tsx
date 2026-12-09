import { useEffect, useMemo, useRef, useState } from 'react';
import { StudioLogo } from './StudioLogo';
import { SHOW_REVIEW, metaLine, type Entry } from './data';
import { matchesSearch, statusFilters, matchesStatus, matchesStatuses, readFilters, writeFilters, type Filters, type StatusFilter } from './filters';
import Badges from './Badges';
import { useCatalog } from './catalog';
import { authorOf, relativeTime, type VersionSummary } from './edits';
import NewComponent from './NewComponent';
import Thumb from './Thumb';
import { statusOf, useMe, useStates, useStatuses, type WorkState } from './workflow';

function StatusFilterMenu({ value, counts, total, options, onChange }: {
  value: Filters['status'];
  counts: Record<string, number>;
  total: number;
  options: ReturnType<typeof statusFilters>;
  onChange: (v: Filters['status']) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const allBox = useRef<HTMLInputElement>(null);
  const allStatuses = options.map((o) => o.value).filter((v) => v !== 'mine');
  const picked = value ?? allStatuses;
  const some = !!value?.length;
  const toggle = (v: StatusFilter) => {
    if (!value && v === 'mine') return onChange(['mine']);
    const next = picked.includes(v) ? picked.filter((p) => p !== v) : [...picked, v];
    onChange(allStatuses.every((s) => next.includes(s)) && !next.includes('mine') ? null : next);
  };
  const label = !value ? 'All statuses'
    : value.length === 1 ? options.find((o) => o.value === value[0])?.label ?? value[0]
    : value.length ? `${value.length} statuses` : 'No statuses';

  useEffect(() => {
    if (allBox.current) allBox.current.indeterminate = some;
  }, [some, open]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="g-status-menu" ref={root}>
      <button type="button" className="g-filter-select" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
      {open && (
        <fieldset className="g-status-menu__list" aria-label="Filter by status">
          <label className="g-status-menu__item g-status-menu__item--all">
            <input ref={allBox} type="checkbox" checked={!value} onChange={() => onChange(value ? null : [])} />
            {`All statuses (${total})`}
          </label>
          {options.map((o) => (
            <label key={o.value} className="g-status-menu__item">
              <input type="checkbox" checked={picked.includes(o.value)} onChange={() => toggle(o.value)} />
              {`${o.label} (${counts[o.value] ?? 0})`}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

function Card({ entry, edit, state }: { entry: Entry; edit?: VersionSummary; state?: WorkState }) {
  const muted = SHOW_REVIEW && statusOf(state) === 'rejected';
  return (
    <li>
      <a className={`g-card${muted ? ' g-card--muted' : ''}`} href={`?view=${encodeURIComponent(entry.name)}`}>
        <Thumb name={entry.name} title={entry.title} hasVersion={!!edit} scroll={entry.thumbnailScroll} />
        <div className="g-card__body">
          <h2 className="g-card__title">{entry.title}</h2>
          {metaLine(entry) && <p className="g-card__meta">{metaLine(entry)}</p>}
          {entry.job && <p className="g-card__job">{entry.job}</p>}
          <Badges state={state ?? null} />
          {edit && (
            <span className="g-pill g-pill--edited g-card__edited" title={`Edited by ${authorOf(edit)} · ${relativeTime(edit.createdAt)}`}>
              {entry.inRepo ? 'Edited' : 'New'}
            </span>
          )}
        </div>
      </a>
    </li>
  );
}

export default function Grid() {
  const [filters, setFilters] = useState<Filters>(readFilters);
  const { entries, versions } = useCatalog();
  const states = useStates();
  const me = useMe();
  const statuses = useStatuses();
  const filterOptions = useMemo(() => {
    const options = statusFilters(statuses);
    const stale = (filters.status ?? []).filter((v) => !options.some((o) => o.value === v));
    return [...options, ...stale.map((v) => ({ value: v, label: v }))];
  }, [statuses, filters.status]);
  const found = useMemo(() => entries.filter((e) => matchesSearch(e, filters.q)), [entries, filters.q]);
  const shown = useMemo(
    () => (SHOW_REVIEW ? found.filter((e) => matchesStatuses(filters.status, states[e.name], me)) : found),
    [found, filters.status, states, me],
  );
  const counts = useMemo(
    () => Object.fromEntries(filterOptions.map((o) => [o.value, found.filter((e) => matchesStatus(o.value, states[e.name], me)).length])),
    [filterOptions, found, states, me],
  );
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  useEffect(() => writeFilters(filters), [filters]);
  useEffect(() => {
    document.title = 'Custom Component Library';
  }, []);

  return (
    <main className="g-page">
      <header className="g-header">
        <StudioLogo className="g-header__logo" />
        <h1 className="g-header__title">Custom Component Library</h1>
        <p className="g-header__count">
          {shown.length === entries.length ? `${entries.length} components` : `${shown.length} of ${entries.length} components`}
        </p>
        {SHOW_REVIEW && <NewComponent taken={(name) => entries.some((e) => e.name === name)} />}
      </header>

      <div className="g-filters" role="search">
        <input
          type="search"
          className="g-search"
          placeholder="Search components"
          aria-label="Search components"
          value={filters.q}
          onChange={(e) => set({ q: e.target.value })}
        />
        {SHOW_REVIEW && (
          <StatusFilterMenu value={filters.status} counts={counts} total={found.length} options={filterOptions} onChange={(status) => set({ status })} />
        )}
      </div>

      {shown.length ? (
        <ul className="g-grid">
          {shown.map((e) => <Card key={e.name} entry={e} edit={versions[e.name]} state={states[e.name]} />)}
        </ul>
      ) : (
        <p className="g-empty">No components match these filters.</p>
      )}
    </main>
  );
}
