import { useSyncExternalStore } from 'react';
import type { ProjectStatus } from '../../shared/types';

/** Project filters shared by the Overview and Projects pages, remembered per browser. */
export interface Filters {
  q: string;
  status: 'open' | 'all' | ProjectStatus;
  scope: 'all' | 'mine' | 'shared';
  tagIds: string[];
}

const KEY = 'organizer.filters';
const DEFAULTS: Filters = { q: '', status: 'open', scope: 'all', tagIds: [] };

function load(): Filters {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const { q, status, scope, tagIds } = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Filters>) };
    return { q, status, scope, tagIds };
  } catch {
    return DEFAULTS;
  }
}

let current = load();
const listeners = new Set<() => void>();

export function setFilters(patch: Partial<Filters>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((l) => l());
}

export function resetFilters() {
  setFilters(DEFAULTS);
}

export function isFiltered(f: Filters) {
  return f.q !== '' || f.status !== 'open' || f.scope !== 'all' || f.tagIds.length > 0;
}

export function useFilters(): Filters {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
