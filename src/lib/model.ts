import { useMemo } from 'react';
import type { Bootstrap, ColorKey, Milestone, Project, PublicUser, Tag, TagGroup, Todo } from '../../shared/types';
import type { Filters } from './filters';

export const colorVar = (key: ColorKey | string | null | undefined) => `var(--${key || 'neutral'})`;

export const STATUS_LABEL: Record<Project['status'], string> = {
  idea: 'Idea',
  active: 'Active',
  paused: 'Paused',
  done: 'Done',
  archived: 'Archived',
};
export const OPEN_STATUSES: Project['status'][] = ['idea', 'active', 'paused'];

export type GroupWithTags = TagGroup & { tags: Tag[] };

export interface Model {
  data: Bootstrap;
  projectById: Map<string, Project>;
  tagById: Map<string, Tag>;
  userById: Map<string, PublicUser>;
  groups: GroupWithTags[];
  groupById: Map<string, GroupWithTags>;
  /** The group whose tags are drawn in color. Every other group uses icons. */
  colorGroup: GroupWithTags | undefined;
  todosByProject: Map<string, Todo[]>;
  milestonesByProject: Map<string, Milestone[]>;
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

export function useModel(data: Bootstrap): Model {
  return useMemo(() => {
    const tagsByGroup = groupBy(data.tags, (t) => t.groupId);
    const groups = data.tagGroups.map((g) => ({ ...g, tags: tagsByGroup.get(g.id) ?? [] }));
    return {
      data,
      projectById: new Map(data.projects.map((p) => [p.id, p])),
      tagById: new Map(data.tags.map((t) => [t.id, t])),
      userById: new Map(data.users.map((u) => [u.id, u])),
      groups,
      groupById: new Map(groups.map((g) => [g.id, g])),
      colorGroup: groups.find((g) => g.marker === 'color'),
      todosByProject: groupBy(data.todos, (t) => t.projectId),
      milestonesByProject: groupBy(data.milestones, (m) => m.projectId),
    };
  }, [data]);
}

/** Tags of a project within one group, in the group's order. */
export function projectTagsIn(model: Model, project: Project, groupId: string): Tag[] {
  const group = model.groups.find((g) => g.id === groupId);
  if (!group) return [];
  const ids = new Set(project.tagIds);
  return group.tags.filter((t) => ids.has(t.id));
}

/** A project takes the color of its first tag in the color group, so each hue names one tag. */
export function projectColor(model: Model, project: Project): ColorKey {
  const group = model.colorGroup;
  return (group && projectTagsIn(model, project, group.id)[0]?.color) || 'neutral';
}

/**
 * Colors for views that color projects by any tag group, such as the timeline. Nine slots in this
 * order keep each neighbor apart for colorblind readers on the light and dark surfaces (worst
 * adjacent separation 13.5 OKLab ×100, target 8). Green sits third so the default Subcategory
 * order gives Nature green.
 */
const VIEW_PALETTE: ColorKey[] = ['coral-2', 'violet-2', 'green-3', 'magenta-3', 'lime-2', 'blue-3', 'yellow-2', 'teal-3', 'orange-2'];

/**
 * Each tag's color when a view colors by this group. A group whose tags all carry distinct hues
 * keeps them. Otherwise its tags take the view palette in tag order, and tags past the ninth stay
 * gray, since more hues than that stop being told apart.
 */
export function groupColors(model: Model, groupId: string | undefined): Map<string, ColorKey> {
  const tags = (groupId && model.groupById.get(groupId)?.tags) || [];
  const own = tags.length > 0 && tags.every((t) => t.color !== 'neutral') && new Set(tags.map((t) => t.color)).size === tags.length;
  return new Map(tags.map((t, i) => [t.id, own ? t.color : (VIEW_PALETTE[i] ?? 'neutral')]));
}

/** The output a milestone or todo works toward, when it names a tag from a square-badge group. */
export function outputOf(model: Model, item: { tagId: string | null }): Tag | undefined {
  const tag = item.tagId ? model.tagById.get(item.tagId) : undefined;
  const group = tag && model.groupById.get(tag.groupId);
  return group?.marker === 'icon' && group.badge === 'square' ? tag : undefined;
}

export function isShared(project: Project) {
  return project.members.length > 1;
}

export function progress(model: Model, projectId: string) {
  const todos = model.todosByProject.get(projectId) ?? [];
  const done = todos.filter((t) => t.status === 'done').length;
  return { done, total: todos.length };
}

export function nextMilestone(model: Model, projectId: string): Milestone | undefined {
  return (model.milestonesByProject.get(projectId) ?? []).find((m) => !m.doneAt);
}

/**
 * Filter semantics: tags OR within a group, AND across groups. Status "open"
 * means idea, active or paused.
 */
export function filterProjects(model: Model, filters: Filters): Project[] {
  const meId = model.data.me.id;
  const q = filters.q.trim().toLowerCase();
  const selectedByGroup = new Map<string, Set<string>>();
  for (const tagId of filters.tagIds) {
    const tag = model.tagById.get(tagId);
    if (!tag) continue;
    const set = selectedByGroup.get(tag.groupId) ?? new Set<string>();
    set.add(tagId);
    selectedByGroup.set(tag.groupId, set);
  }

  return model.data.projects.filter((p) => {
    if (filters.status === 'open' && !OPEN_STATUSES.includes(p.status)) return false;
    if (filters.status !== 'open' && filters.status !== 'all' && p.status !== filters.status) return false;
    if (filters.scope === 'mine' && p.ownerId !== meId) return false;
    if (filters.scope === 'shared' && !isShared(p)) return false;
    if (q && !`${p.title} ${p.summary}`.toLowerCase().includes(q)) return false;
    for (const selected of selectedByGroup.values()) {
      if (!p.tagIds.some((id) => selected.has(id))) return false;
    }
    return true;
  });
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
