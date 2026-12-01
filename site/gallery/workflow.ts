import { useCallback, useEffect, useState } from 'react';
import { request } from './edits';

export const STATUS_TONES = ['muted', 'accent', 'info', 'warn', 'good', 'bad'] as const;
export type StatusTone = (typeof STATUS_TONES)[number];
export type WorkStatus = string;
export type StatusDef = { key: WorkStatus; label: string; tone: StatusTone; custom: boolean; locked: boolean };
export type StatusDraft = Pick<StatusDef, 'label' | 'tone'>;

const FALLBACK_STATUSES: StatusDef[] = [
  { key: 'backlog', label: 'Backlog', tone: 'muted', custom: false, locked: true },
  { key: 'in_progress', label: 'In progress', tone: 'accent', custom: false, locked: true },
  { key: 'approved', label: 'Approved', tone: 'good', custom: false, locked: true },
  { key: 'rejected', label: 'Rejected', tone: 'bad', custom: false, locked: true },
];

let statuses = FALLBACK_STATUSES;
let loading: Promise<void> | undefined;
const listeners = new Set<(list: StatusDef[]) => void>();
const publish = (list: StatusDef[]) => {
  statuses = list;
  listeners.forEach((l) => l(list));
};

export const reloadStatuses = () =>
  (loading = request<StatusDef[]>('/api/statuses').then((list) => {
    if (Array.isArray(list)) publish(list);
  }, () => {}));

const statusRequest = async <T>(path: string, init: RequestInit) => {
  const result = await request<T>(path, init);
  await reloadStatuses();
  return result;
};

export const createStatus = (draft: StatusDraft) =>
  statusRequest<StatusDef>('/api/statuses', { method: 'POST', body: JSON.stringify(draft) });
export const updateStatus = (key: WorkStatus, draft: StatusDraft) =>
  statusRequest<StatusDef>(`/api/statuses/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify(draft) });
export const deleteStatus = (key: WorkStatus) =>
  statusRequest<{ ok: true }>(`/api/statuses/${encodeURIComponent(key)}`, { method: 'DELETE' });

export function useStatuses() {
  const [list, setList] = useState(statuses);
  useEffect(() => {
    listeners.add(setList);
    if (!loading) reloadStatuses();
    setList(statuses);
    return () => void listeners.delete(setList);
  }, []);
  return list;
}

export const statusDef = (list: StatusDef[], key: WorkStatus): StatusDef =>
  list.find((s) => s.key === key) ?? { key, label: key, tone: 'muted', custom: false, locked: true };

export type Me = { email: string; name: string };

export type WorkState = {
  name: string;
  status: WorkStatus;
  assigneeEmail: string | null;
  assigneeName: string | null;
  updatedBy: string | null;
  updatedAt: string;
};

export type WorkEvent = {
  id: number;
  action: string;
  status: WorkStatus | null;
  assigneeName: string | null;
  actorEmail: string;
  actorName: string | null;
  at: string;
};

export type StateAction = { action: 'claim' | 'release' } | { action: 'status'; status: WorkStatus };

const LEGACY_STATUS: Record<string, WorkStatus> = { done: 'in_progress' };
export const statusOf = (s?: WorkState): WorkStatus => (!s ? 'backlog' : LEGACY_STATUS[s.status] ?? s.status);
export const firstName = (name?: string | null, email?: string | null) =>
  name?.trim().split(/\s+/)[0] || email?.split('@')[0] || '';

export const postState = (name: string, body: StateAction) =>
  request<WorkState>(`/api/components/${encodeURIComponent(name)}/state`, { method: 'POST', body: JSON.stringify(body) });

export const fetchStates = () =>
  request<WorkState[]>('/api/state').then((list) => (Array.isArray(list) ? list : []));

export const fetchEvents = (name: string) =>
  request<WorkEvent[]>(`/api/components/${encodeURIComponent(name)}/events`).then((list) => (Array.isArray(list) ? list : []));

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    request<Me>('/api/me').then((m) => setMe(m?.email ? m : null), () => {});
  }, []);
  return me;
}

export function useWorkState(name: string) {
  const [state, setState] = useState<WorkState | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [changes, setChanges] = useState(0);

  const refresh = useCallback(() => {
    fetchStates().then((list) => setState(list.find((s) => s.name === name) ?? null), () => setState(null));
  }, [name]);

  useEffect(refresh, [refresh]);

  const run = async (body: StateAction) => {
    setBusy(true);
    setError(undefined);
    try {
      setState(await postState(name, body));
      setChanges((n) => n + 1);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };

  return { state, busy, error, changes, run, refresh };
}

export type WorkStateApi = ReturnType<typeof useWorkState>;

export function useStates() {
  const [byName, setByName] = useState<Record<string, WorkState>>({});
  useEffect(() => {
    fetchStates()
      .then((list) => setByName(Object.fromEntries(list.map((s) => [s.name, s]))))
      .catch(() => {});
  }, []);
  return byName;
}
