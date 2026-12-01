// Request bodies, validated by the Worker. The app imports only the inferred types.
import { z } from 'zod';
import { COLOR_KEYS, PRIORITIES, PROJECT_STATUSES, TAG_BADGES, TAG_ICONS, TAG_MARKERS, TODO_STATUSES, type ColorKey } from './types';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const title = z.string().trim().min(1).max(200);
const longText = z.string().max(10_000);
const url = z.string().trim().max(1000);
const id = z.string().min(1).max(64);

export const colorKey = z.enum(COLOR_KEYS as [ColorKey, ...ColorKey[]]);

export const projectCreate = z.object({
  title,
  summary: longText.optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  startDate: isoDate.nullable().optional(),
  endDate: isoDate.nullable().optional(),
  link: url.optional(),
  tagIds: z.array(id).max(100).optional(),
});
export const projectPatch = projectCreate.omit({ tagIds: true }).partial();

export const projectTagsPut = z.object({ tagIds: z.array(id).max(100) });
export const memberPut = z.object({ userId: id, role: z.enum(['editor', 'viewer']) });

export const milestoneCreate = z.object({
  title,
  notes: longText.optional(),
  date: isoDate,
  tagId: id.nullable().optional(),
});
export const milestonePatch = milestoneCreate.partial().extend({ done: z.boolean().optional() });

export const todoCreate = z.object({
  title,
  notes: longText.optional(),
  link: url.optional(),
  dueDate: isoDate.nullable().optional(),
  priority: z.enum(PRIORITIES).optional(),
  status: z.enum(TODO_STATUSES).optional(),
  assigneeId: id.nullable().optional(),
  milestoneId: id.nullable().optional(),
  tagId: id.nullable().optional(),
});
export const todoPatch = todoCreate.partial().extend({ position: z.number().finite().optional() });

export const tagGroupCreate = z.object({
  name: title,
  position: z.number().int().optional(),
  marker: z.enum(TAG_MARKERS).optional(),
  badge: z.enum(TAG_BADGES).optional(),
});
export const tagGroupPatch = tagGroupCreate.partial();

export const tagCreate = z.object({
  groupId: id,
  name: title,
  color: colorKey.optional(),
  icon: z.enum(TAG_ICONS).nullable().optional(),
  position: z.number().int().optional(),
});
export const tagPatch = tagCreate.omit({ groupId: true }).partial();

export const reminderCreate = z.object({
  projectId: id,
  todoId: id.nullable().optional(),
  milestoneId: id.nullable().optional(),
  remindAt: z.iso.datetime(),
  note: z.string().max(500).optional(),
});

export const mePatch = z.object({
  name: title.optional(),
  timezone: z.string().min(1).max(64).optional(),
  notifyEmail: z.boolean().optional(),
  digestHour: z.number().int().min(0).max(23).nullable().optional(),
});

export type ProjectCreate = z.infer<typeof projectCreate>;
export type ProjectPatch = z.infer<typeof projectPatch>;
export type MemberPut = z.infer<typeof memberPut>;
export type MilestoneCreate = z.infer<typeof milestoneCreate>;
export type MilestonePatch = z.infer<typeof milestonePatch>;
export type TodoCreate = z.infer<typeof todoCreate>;
export type TodoPatch = z.infer<typeof todoPatch>;
export type TagGroupCreate = z.infer<typeof tagGroupCreate>;
export type TagGroupPatch = z.infer<typeof tagGroupPatch>;
export type TagCreate = z.infer<typeof tagCreate>;
export type TagPatch = z.infer<typeof tagPatch>;
export type ReminderCreate = z.infer<typeof reminderCreate>;
export type MePatch = z.infer<typeof mePatch>;
