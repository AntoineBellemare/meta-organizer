import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type {
  MePatch,
  MemberPut,
  MilestoneCreate,
  MilestonePatch,
  ProjectCreate,
  ProjectPatch,
  ReminderCreate,
  TagCreate,
  TagGroupCreate,
  TagGroupPatch,
  TagPatch,
  TodoCreate,
  TodoPatch,
} from '../../shared/schemas';
import type { Bootstrap, HistoryItem } from '../../shared/types';
import { endSession, SessionEndedError } from './session';
import { toast } from './toast';

const DEV_USER_KEY = 'organizer.devUser';

/** Local development only: which seeded user the requests act as. */
export function getDevUser(): string | null {
  try {
    return localStorage.getItem(DEV_USER_KEY);
  } catch {
    return null;
  }
}
export function setDevUser(email: string | null) {
  try {
    if (email) localStorage.setItem(DEV_USER_KEY, email);
    else localStorage.removeItem(DEV_USER_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** A failed API call, with its HTTP status so callers can tell a conflict from other errors. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T = { ok: true }>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const devUser = getDevUser();
  if (devUser) headers['X-Dev-User'] = devUser;

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    // Access answers an expired sign-in with a redirect to its login page on another origin.
    // Followed, that redirect fails as a CORS error, so it is caught here as a redirect.
    redirect: 'manual',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.type === 'opaqueredirect' || res.status === 401) {
    endSession();
    throw new SessionEndedError();
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw new ApiError(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`, res.status);
  }
  return (await res.json()) as T;
}

type Id = { id: string };

export const api = {
  bootstrap: () => request<Bootstrap>('GET', '/bootstrap'),

  updateMe: (patch: MePatch) => request('PATCH', '/me', patch),
  rotateCalendar: () => request<{ calendarUrl: string }>('POST', '/me/calendar-token'),
  disableCalendar: () => request('DELETE', '/me/calendar-token'),

  createProject: (body: ProjectCreate) => request<Id>('POST', '/projects', body),
  updateProject: (id: string, patch: ProjectPatch) => request('PATCH', `/projects/${id}`, patch),
  deleteProject: (id: string) => request('DELETE', `/projects/${id}`),
  setProjectTags: (id: string, tagIds: string[]) => request('PUT', `/projects/${id}/tags`, { tagIds }),
  shareProject: (id: string, body: MemberPut) => request('PUT', `/projects/${id}/members`, body),
  removeMember: (id: string, userId: string) => request('DELETE', `/projects/${id}/members/${userId}`),

  createMilestone: (projectId: string, body: MilestoneCreate) => request<Id>('POST', `/projects/${projectId}/milestones`, body),
  updateMilestone: (id: string, patch: MilestonePatch) => request('PATCH', `/milestones/${id}`, patch),
  deleteMilestone: (id: string) => request('DELETE', `/milestones/${id}`),

  createTodo: (projectId: string, body: TodoCreate) => request<Id>('POST', `/projects/${projectId}/todos`, body),
  updateTodo: (id: string, patch: TodoPatch) => request('PATCH', `/todos/${id}`, patch),
  deleteTodo: (id: string) => request('DELETE', `/todos/${id}`),

  createReminder: (body: ReminderCreate) => request<Id>('POST', '/reminders', body),
  deleteReminder: (id: string) => request('DELETE', `/reminders/${id}`),

  createTagGroup: (body: TagGroupCreate) => request<Id>('POST', '/tag-groups', body),
  updateTagGroup: (id: string, patch: TagGroupPatch) => request('PATCH', `/tag-groups/${id}`, patch),
  deleteTagGroup: (id: string) => request('DELETE', `/tag-groups/${id}`),
  /** `ownerName` comes back when the name matched another person's tag, which joins this user's menus. */
  createTag: (body: TagCreate) => request<Id & { ownerName?: string | null }>('POST', '/tags', body),
  updateTag: (id: string, patch: TagPatch) => request('PATCH', `/tags/${id}`, patch),
  deleteTag: (id: string) => request('DELETE', `/tags/${id}`),

  history: (opts: { project?: string; source?: 'app' | 'connector'; before?: string; limit?: number }) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(opts)) if (v !== undefined && v !== '') q.set(k, String(v));
    return request<{ items: HistoryItem[] }>('GET', `/history?${q}`);
  },
  /** Puts the item back as it was before the change. force overwrites later changes to it. */
  undoChange: (id: string, force = false) => request<{ ok: true; summary: string }>('POST', `/history/${id}/undo${force ? '?force=1' : ''}`),
};

export const BOOTSTRAP_KEY = ['bootstrap'] as const;

export function useBootstrap() {
  return useQuery({ queryKey: BOOTSTRAP_KEY, queryFn: api.bootstrap });
}

/**
 * Runs a write. `optimistic` edits the cached data right away so checkboxes and
 * inline edits feel instant. A failed write puts the cached data back and resolves
 * to undefined, so the screen keeps showing what the database holds. The cache is
 * refetched afterwards either way.
 */
export function useAct() {
  const qc = useQueryClient();
  return useCallback(
    async <T,>(write: () => Promise<T>, optimistic?: (data: Bootstrap) => Bootstrap): Promise<T | undefined> => {
      let before: Bootstrap | undefined;
      if (optimistic) {
        await qc.cancelQueries({ queryKey: BOOTSTRAP_KEY });
        before = qc.getQueryData<Bootstrap>(BOOTSTRAP_KEY);
        qc.setQueryData<Bootstrap>(BOOTSTRAP_KEY, (data) => (data ? optimistic(data) : data));
      }
      try {
        return await write();
      } catch (err) {
        if (before) qc.setQueryData(BOOTSTRAP_KEY, before);
        // The sign-in dialog explains an expired sign-in.
        if (!(err instanceof SessionEndedError)) toast(err instanceof Error ? err.message : 'Something went wrong');
        return undefined;
      } finally {
        await qc.invalidateQueries({ queryKey: BOOTSTRAP_KEY });
      }
    },
    [qc],
  );
}
