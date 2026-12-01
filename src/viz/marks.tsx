import { Check } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { ColorKey, Tag } from '../../shared/types';
import { tagIcon } from '../lib/icons';
import { colorVar } from '../lib/model';

/** Open while ahead, done once reached or completed, late when its date passed while open. */
export type ItemState = 'open' | 'done' | 'late';

export function itemState(date: string, done: boolean, today: string): ItemState {
  if (done) return 'done';
  return date < today ? 'late' : 'open';
}

/** Custom properties that give a mark its project's color and the ink that reads on it. */
export const markColor = (color: ColorKey): CSSProperties =>
  ({ '--c': colorVar(color), '--on-c': `var(--on-${color}, var(--text))` }) as CSSProperties;

/**
 * A milestone: a ring in its project's color while ahead, filled with a check once reached,
 * ringed in red with an exclamation mark when late. A milestone tied to an output, such as a
 * paper submission, shows that output's icon inside the ring.
 */
export function MilestoneMark({ state, color, output }: { state: ItemState; color: ColorKey; output?: Tag }) {
  const Icon = output ? tagIcon(output.icon) : null;
  return (
    <span className={`mk-ms ${state}`} style={markColor(color)} aria-hidden>
      {state === 'done' ? (
        <Check size={11} strokeWidth={3.25} />
      ) : state === 'late' ? (
        <span className="mk-late">!</span>
      ) : Icon ? (
        <Icon size={11} strokeWidth={2.5} />
      ) : (
        <span className="mk-dot" />
      )}
    </span>
  );
}

/** A tag as a small round badge: its icon on the color it takes in the current view. */
export function TagDot({ tag, color }: { tag: Tag; color: ColorKey }) {
  const Icon = tagIcon(tag.icon);
  return (
    <span className="mk-tag" style={markColor(color)} title={tag.name} aria-hidden>
      <Icon size={10} strokeWidth={2.5} />
    </span>
  );
}

/**
 * A todo's due date: a small dot, hollow once done, red when late. It is ink, or the color of its
 * output when the view colors by outputs.
 */
export function TodoMark({ state, color }: { state: ItemState; color?: ColorKey }) {
  return <span className={`mk-td ${state}${color ? ' colored' : ''}`} style={color ? markColor(color) : undefined} aria-hidden />;
}
