import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { relativeTime } from './edits';
import {
  STATUS_TONES, createStatus, deleteStatus, fetchEvents, firstName, statusDef, statusOf, updateStatus, useStatuses,
  type Me, type StatusDef, type StatusDraft, type WorkEvent, type WorkStateApi, type WorkStatus,
} from './workflow';

const eventLine = (e: WorkEvent, statuses: StatusDef[]) => {
  const actor = e.actorName || e.actorEmail;
  const what = e.action === 'claim' ? 'claimed it' : e.action === 'release' ? 'released it' : `set ${e.status ? statusDef(statuses, e.status).label : e.action}`;
  return `${actor} ${what}`;
};

export function History({ name, version }: { name: string; version: number }) {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<WorkEvent[]>();
  const statuses = useStatuses();

  useEffect(() => {
    if (open) fetchEvents(name).then(setEvents, () => setEvents([]));
  }, [name, open, version]);

  return (
    <details className="g-group" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="g-group__title">History</summary>
      <div className="g-group__body">
        {!events ? (
          <p className="g-muted">Loading…</p>
        ) : events.length ? (
          <ol className="g-history__list">
            {events.map((e) => (
              <li key={e.id}>
                <span>{eventLine(e, statuses)}</span>
                <time className="g-muted" dateTime={e.at} title={new Date(e.at).toLocaleString()}>{relativeTime(e.at)}</time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="g-muted">No changes yet.</p>
        )}
      </div>
    </details>
  );
}

type Editing = { key: WorkStatus | null; locked: boolean } & StatusDraft;

function StatusForm({ editing, onDone }: { editing: Editing; onDone: () => void }) {
  const [draft, setDraft] = useState<StatusDraft>(editing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const isNew = !editing.key;

  const attempt = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    attempt(() => (editing.key ? updateStatus(editing.key, draft) : createStatus(draft)));
  };

  const remove = () => editing.key && confirm(`Delete "${editing.label}" for everyone?`) && attempt(() => deleteStatus(editing.key!));

  return (
    <form className="g-status-form" onSubmit={save} aria-label={isNew ? 'New status' : 'Edit status'}>
      <input
        className="g-status-form__input"
        aria-label="Status name"
        placeholder="Status name"
        maxLength={40}
        autoFocus
        value={draft.label}
        onChange={(e) => setDraft({ ...draft, label: e.target.value })}
      />
      <div className="g-status-form__tones" role="radiogroup" aria-label="Colour">
        {STATUS_TONES.map((tone) => (
          <button
            key={tone}
            type="button"
            role="radio"
            aria-checked={draft.tone === tone}
            aria-label={tone}
            className={`g-status-form__tone g-tone--${tone}`}
            onClick={() => setDraft({ ...draft, tone })}
          >
            <span className="g-dot" />
          </button>
        ))}
      </div>
      {error && <p className="g-status-form__error" role="alert">{error}</p>}
      <div className="g-status-form__actions">
        {!isNew && !editing.locked && <button type="button" className="g-status-form__delete" disabled={busy} onClick={remove}>Delete</button>}
        <button type="button" className="g-btn g-btn--ghost g-btn--sm" disabled={busy} onClick={onDone}>Cancel</button>
        <button type="submit" className="g-btn g-btn--primary g-btn--sm" disabled={busy || !draft.label.trim()}>{isNew ? 'Add' : 'Save'}</button>
      </div>
      <p className="g-status-form__hint g-muted">Shared with everyone.</p>
    </form>
  );
}

function StatusMenu({ status, disabled, onPick }: { status: WorkStatus; disabled: boolean; onPick: (s: WorkStatus) => void }) {
  const statuses = useStatuses();
  const current = statusDef(statuses, status);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return setEditing(null);
    const close = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    addEventListener('pointerdown', close);
    return () => removeEventListener('pointerdown', close);
  }, [open]);

  const pick = (s: WorkStatus) => {
    setOpen(false);
    root.current?.querySelector('button')?.focus();
    if (s !== status) onPick(s);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return editing ? setEditing(null) : pick(status);
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step || !open || editing) return;
    e.preventDefault();
    const items = [...(root.current?.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(at + step + items.length) % items.length]?.focus();
  };

  return (
    <div className="g-menu" ref={root} onKeyDown={onKeyDown}>
      <button
        type="button"
        className={`g-select g-tone--${current.tone}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Status: ${current.label}`}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <span className="g-dot" />
        {current.label}
        <span className="g-select__chevron" aria-hidden="true" />
      </button>
      {open && (editing ? (
        <div className="g-menu__list">
          <StatusForm editing={editing} onDone={() => setEditing(null)} />
        </div>
      ) : (
        <div className="g-menu__list" role="menu" aria-label="Status">
          <div className="g-menu__scroll">
            {statuses.map((s) => (
              <div key={s.key} className={`g-menu__row g-tone--${s.tone}`}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={s.key === status}
                  className="g-menu__item"
                  autoFocus={s.key === status}
                  onClick={() => pick(s.key)}
                >
                  <span className="g-dot" />
                  {s.label}
                </button>
                <button
                  type="button"
                  className="g-menu__edit"
                  aria-label={`Edit ${s.label}`}
                  title="Edit"
                  onClick={() => setEditing({ key: s.key, label: s.label, tone: s.tone, locked: s.locked })}
                >
                  ✎
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="g-menu__add" onClick={() => setEditing({ key: null, label: '', tone: 'info', locked: false })}>
            + New status
          </button>
        </div>
      ))}
    </div>
  );
}

export function ClaimControl({ work, me }: { work: WorkStateApi; me: Me | null }) {
  const { state, busy, run } = work;
  const holder = state?.assigneeEmail;
  const claim = () => run({ action: 'claim' });

  if (!holder) {
    return <button type="button" className="g-btn g-btn--primary g-btn--sm" disabled={busy} onClick={claim}>Claim</button>;
  }
  if (holder === me?.email) {
    return (
      <div className="g-claim g-claim--mine">
        <span>You're on it</span>
        <button type="button" className="g-claim__btn" disabled={busy} onClick={() => run({ action: 'release' })}>Release</button>
      </div>
    );
  }
  const who = firstName(state?.assigneeName, holder);
  return (
    <div className="g-claim" title={state?.assigneeName ?? holder}>
      <span>{who} is on it</span>
      <button type="button" className="g-claim__btn" disabled={busy} onClick={() => confirm(`Take over from ${who}?`) && claim()}>
        Take over
      </button>
    </div>
  );
}

export default function StatusControl({ work }: { work: WorkStateApi }) {
  return <StatusMenu status={statusOf(work.state ?? undefined)} disabled={work.busy} onPick={(status) => work.run({ action: 'status', status })} />;
}
