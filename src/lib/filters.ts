import { useSyncExternalStore } from 'react';
import type { ProjectStatus } from '../../shared/types';

/** Project filters shared by the Overview and Projects pages, remembered per browser. */
export interface Filters {
  q: string;
  status: 'open' | 'all' | ProjectStatus;
  scope: 'all' | 'mine' | 'shared';
  tagIds: string[];
  range: '6m' | '12m' | '24m' | 'all';
}

const KEY = 'organizer.filters';
const DEFAULTS: Filters = { q: '', status: 'open', scope: 'all', tagIds: [], range: '12m' };

function load(): Filters {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Filters>) } : DEFAULTS;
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
  setFilters({ ...DEFAULTS, range: current.range });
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
