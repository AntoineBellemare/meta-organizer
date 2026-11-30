// Calendar feed options shared by the Worker feed and the Settings card.
import { CALENDAR_HEX } from './palette';
import { hueOf, type TagIcon } from './types';

export const CALENDAR_KINDS = ['milestones', 'todos'] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];

/** Value of `?category=` for projects without a tag in the color group. */
export const NO_CATEGORY = 'none';

/** First emoji of each event title, so the kind reads at a glance when calendars share a color. */
export const CALENDAR_MARK = {
  milestones: '🏁',
  done: '✅',
  todos: '📌',
} as const;

/**
 * Emoji standing in for each tag icon in calendar titles, which hold text only.
 * The category's emoji follows the kind mark, as in "🏁🔬 Sea Project · Submit paper".
 */
export const TAG_EMOJI: Record<TagIcon, string> = {
  'file-text': '📄',
  'book-open': '📖',
  'pen-line': '✍️',
  newspaper: '📰',
  'hand-coins': '💰',
  landmark: '🏛️',
  mic: '🎤',
  presentation: '📊',
  box: '📦',
  shapes: '🔷',
  projector: '📽️',
  drama: '🎭',
  music: '🎵',
  'audio-waveform': '🔊',
  headphones: '🎧',
  image: '🖼️',
  film: '🎬',
  camera: '📷',
  package: '📦',
  rocket: '🚀',
  code: '💻',
  database: '🗄️',
  table: '📋',
  globe: '🌐',
  users: '👥',
  'graduation-cap': '🎓',
  brain: '🧠',
  'heart-pulse': '💓',
  'flask-conical': '🧪',
  microscope: '🔬',
  palette: '🎨',
  sparkles: '✨',
  award: '🏆',
  lightbulb: '💡',
  wrench: '🔧',
  tag: '🏷️',
  'brain-circuit': '🧠',
  eye: '👁️',
  leaf: '🍃',
  'disc-3': '💿',
  languages: '🗣️',
  bot: '🤖',
  infinity: '♾️',
  dna: '🧬',
};

/** Emoji of a tag icon, or an empty string when the tag has none. */
export const tagEmoji = (icon: string | null | undefined): string => (icon && TAG_EMOJI[icon as TagIcon]) || '';

/**
 * Color of one calendar, as uppercase hex. The hue comes from the category's color key and the
 * lightness from the kind (dark for milestones, light for todos). No category, or a neutral one, is gray.
 */
export function calendarColor(colorKey: string | null | undefined, kind: CalendarKind = 'milestones'): string {
  const hue = colorKey ? hueOf(colorKey) : null;
  return (CALENDAR_HEX[hue ?? 'neutral'] ?? CALENDAR_HEX.neutral)[kind].toUpperCase();
}

/** Feed URL for one kind and one category. `category` is a tag id or NO_CATEGORY; leave either out to keep everything. */
export function calendarFeedUrl(base: string, opts: { kind?: CalendarKind; category?: string } = {}): string {
  const params = new URLSearchParams();
  if (opts.kind) params.set('kind', opts.kind);
  if (opts.category) params.set('category', opts.category);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
