import { useEffect, useState, type KeyboardEvent } from 'react';
import { request } from './edits';
import { firstName } from './workflow';

type Note = { body: string; updatedByEmail: string; updatedByName: string | null; updatedAt: string };

const notesPath = (name: string) => `/api/components/${encodeURIComponent(name)}/notes`;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function Notes({ name }: { name: string }) {
  const [note, setNote] = useState<Note | null>();
  const [draft, setDraft] = useState<string>();
  const [conflict, setConflict] = useState<Note | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    request<Note | null>(notesPath(name)).then(setNote, () => setNote(null));
  }, [name]);

  const close = () => {
    setDraft(undefined);
    setConflict(undefined);
    setError(undefined);
  };

  const save = async (base: Note | null | undefined = note) => {
    setBusy(true);
    setError(undefined);
    try {
      setNote(await request<Note>(notesPath(name), { method: 'PUT', body: JSON.stringify({ body: draft, baseUpdatedAt: base?.updatedAt ?? null }) }));
      close();
    } catch (err) {
      const { status, body } = err as Error & { status?: number; body?: { latest?: Note | null } };
      if (status === 409) setConflict(body?.latest ?? null);
      else setError((err as Error).message);
    }
    setBusy(false);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
    if (e.key === 'Escape') close();
  };

  if (note === undefined) return null;
  const editing = draft !== undefined;
  const author = note && firstName(note.updatedByName, note.updatedByEmail);

  return (
    <section className="g-notes" aria-label="Notes">
      <header className="g-notes__head">
        <h2 className="g-notes__title">Notes</h2>
        {note?.body && !editing && <span className="g-muted">{author} · {when(note.updatedAt)}</span>}
        {!editing && (
          <button type="button" className="g-btn g-btn--ghost g-btn--sm g-notes__edit" onClick={() => setDraft(note?.body ?? '')}>
            {note?.body ? 'Edit' : 'Add notes'}
          </button>
        )}
      </header>
      {editing ? (
        <>
          <textarea
            className="g-notes__input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Feedback, open issues, decisions…"
            aria-label="Notes"
            rows={5}
            autoFocus
          />
          {conflict !== undefined && (
            <p className="g-editor__notice g-editor__notice--warn" role="alert">
              {conflict ? `${firstName(conflict.updatedByName, conflict.updatedByEmail)} saved notes while you were editing.` : 'The notes changed while you were editing.'}
              <button type="button" className="g-btn g-btn--ghost g-btn--sm" disabled={busy} onClick={() => save(conflict)}>Overwrite</button>
              <button type="button" className="g-btn g-btn--ghost g-btn--sm" onClick={() => { setNote(conflict); close(); }}>Discard mine</button>
            </p>
          )}
          {error && <p className="g-editor__notice g-editor__notice--bad" role="alert">{error}</p>}
          <div className="g-notes__actions">
            <button type="button" className="g-btn g-btn--ghost g-btn--sm" onClick={close}>Cancel</button>
            <button type="button" className="g-btn g-btn--primary g-btn--sm" disabled={busy || conflict !== undefined} onClick={() => save()}>Save</button>
          </div>
        </>
      ) : note?.body ? (
        <p className="g-notes__body">{note.body}</p>
      ) : (
        <p className="g-muted">No notes yet.</p>
      )}
    </section>
  );
}
