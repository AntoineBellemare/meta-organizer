// Types shared by the Worker API and the React app. JSON is camelCase.

/** Hues around the OKLCH wheel in wheel order, each in four lightness steps. Keep in sync with scripts/palette.mjs. */
export const HUES = ['red', 'coral', 'orange', 'yellow', 'lime', 'green', 'teal', 'cyan', 'blue', 'violet', 'magenta'] as const;
export type Hue = (typeof HUES)[number];
export const STEPS = [1, 2, 3, 4] as const;
export type ColorKey = `${Hue}-${(typeof STEPS)[number]}` | 'neutral';
export const COLOR_KEYS: ColorKey[] = [...HUES.flatMap((h) => STEPS.map((s) => `${h}-${s}` as const)), 'neutral'];
/** The hue a color key belongs to, or null for neutral. */
export const hueOf = (key: string): Hue | null => (key === 'neutral' ? null : (key.slice(0, key.lastIndexOf('-')) as Hue));

export const PROJECT_STATUSES = ['idea', 'active', 'paused', 'done', 'archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const ROLES = ['owner', 'editor', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const PRIORITIES = ['low', 'normal', 'high'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const TODO_STATUSES = ['todo', 'doing', 'done'] as const;
export type TodoStatus = (typeof TODO_STATUSES)[number];

/** One tag group marks its tags with color, the others with icons. */
export const TAG_MARKERS = ['color', 'icon'] as const;
export type TagMarker = (typeof TAG_MARKERS)[number];

/** Icon groups draw round outlined badges (themes) or square solid badges (deliverables). */
export const TAG_BADGES = ['round', 'square'] as const;
export type TagBadge = (typeof TAG_BADGES)[number];

/** Lucide icon names offered for tags in icon groups. */
export const TAG_ICONS = [
  'file-text', 'book-open', 'pen-line', 'newspaper', 'hand-coins', 'landmark', 'mic',
  'presentation', 'box', 'shapes', 'projector', 'drama', 'music', 'audio-waveform',
  'headphones', 'image', 'film', 'camera', 'package', 'rocket', 'code', 'database',
  'table', 'globe', 'users', 'graduation-cap', 'brain', 'heart-pulse', 'flask-conical',
  'microscope', 'palette', 'sparkles', 'award', 'lightbulb', 'wrench', 'tag', 'brain-circuit',
  'eye', 'leaf', 'disc-3', 'languages', 'bot', 'infinity', 'dna',
] as const;
export type TagIcon = (typeof TAG_ICONS)[number];

/** Any user, as other users see them. */
export interface PublicUser {
  id: string;
  email: string;
  name: string;
}

/** The signed-in user. */
export interface Me extends PublicUser {
  timezone: string;
  notifyEmail: boolean;
  digestHour: number | null;
  calendarUrl: string | null;
  /** True when running locally with the DEV_USER_EMAIL stand-in for Access. */
  dev: boolean;
}

export interface ProjectMember {
  userId: string;
  role: Role;
}

export interface Project {
  id: string;
  ownerId: string;
  title: string;
  summary: string;
  status: ProjectStatus;
  startDate: string | null;
  endDate: string | null;
  link: string;
  createdAt: string;
  updatedAt: string;
  myRole: Role;
  members: ProjectMember[];
  tagIds: string[];
}

export interface TagGroup {
  id: string;
  name: string;
  position: number;
  marker: TagMarker;
  badge: TagBadge;
}

export interface Tag {
  id: string;
  groupId: string;
  name: string;
  color: ColorKey;
  /** Shown instead of the color when the tag's group uses icons. */
  icon: TagIcon | null;
  position: number;
  /** The person who made the tag and alone edits it. Null marks a common tag anyone can edit. */
  ownerId: string | null;
  /** Another person's tag this user added to their menus by typing its name. */
  picked: boolean;
}

/** One recorded change to a project, milestone or todo. */
export interface HistoryItem {
  id: string;
  createdAt: string;
  userName: string | null;
  /** app for the organizer itself, connector for an MCP client such as Claude. */
  source: 'app' | 'connector';
  client: string | null;
  entity: 'project' | 'milestone' | 'todo';
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'undo';
  summary: string;
  projectId: string | null;
  projectTitle: string;
  undoOf: string | null;
  undoneAt: string | null;
}

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  notes: string;
  date: string;
  doneAt: string | null;
  /** The output this milestone works toward, usually a tag from the Output group. A submission counts. */
  tagId: string | null;
}

export interface Todo {
  id: string;
  projectId: string;
  milestoneId: string | null;
  title: string;
  notes: string;
  link: string;
  dueDate: string | null;
  priority: Priority;
  status: TodoStatus;
  assigneeId: string | null;
  /** The output this todo works toward, usually a tag from the Output group. */
  tagId: string | null;
  position: number;
  doneAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Reminder {
  id: string;
  userId: string;
  projectId: string;
  todoId: string | null;
  milestoneId: string | null;
  remindAt: string;
  note: string;
  sentAt: string | null;
}

/** Everything the signed-in user can see, loaded in one request. */
export interface Bootstrap {
  me: Me;
  users: PublicUser[];
  projects: Project[];
  tagGroups: TagGroup[];
  tags: Tag[];
  milestones: Milestone[];
  todos: Todo[];
  reminders: Reminder[];
}
