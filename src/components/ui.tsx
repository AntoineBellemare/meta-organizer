import {
  AlertCircle,
  Archive,
  CheckCircle2,
  CircleDot,
  Lightbulb,
  PauseCircle,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HUES, STEPS, TAG_ICONS, type ColorKey, type Project, type PublicUser, type Tag, type TagIcon } from '../../shared/types';
import { TAG_ICON, tagIcon } from '../lib/icons';
import { colorVar, initials, STATUS_LABEL, type Model } from '../lib/model';
import { dismissToast, useToasts } from '../lib/toast';

/**
 * A color swatch for tags in the color group. Other groups get a badge with the tag's icon,
 * round and outlined for themes or square and solid for deliverables. A square badge fills
 * with its tag's color when it has one.
 */
export function TagMark({ tag, model }: { tag: Tag; model: Model }) {
  const group = model.groupById.get(tag.groupId);
  if (group?.marker === 'color') {
    return <span className="swatch" style={{ background: colorVar(tag.color) }} />;
  }
  const Icon = tagIcon(tag.icon);
  const round = group?.badge === 'round';
  const fill = !round && tag.color !== 'neutral' ? { background: colorVar(tag.color), color: `var(--on-${tag.color})` } : undefined;
  return (
    <span className={`tag-badge ${round ? 'round' : 'square'}`} style={fill} title={tag.name} aria-hidden>
      <Icon size={13} strokeWidth={2.25} />
    </span>
  );
}

export function TagChip({ tag, model, onRemove }: { tag: Tag; model: Model; onRemove?: () => void }) {
  return (
    <span className="chip" title={tag.name}>
      <TagMark tag={tag} model={model} />
      <span className="chip-text">{tag.name}</span>
      {onRemove && (
        <button className="icon-btn" style={{ width: 16, height: 16 }} onClick={onRemove} aria-label={`Remove ${tag.name}`}>
          <X size={12} />
        </button>
      )}
    </span>
  );
}

const STATUS_ICON: Record<Project['status'], { icon: LucideIcon; color: string }> = {
  idea: { icon: Lightbulb, color: 'var(--muted)' },
  active: { icon: CircleDot, color: 'var(--good)' },
  paused: { icon: PauseCircle, color: 'var(--warning)' },
  done: { icon: CheckCircle2, color: 'var(--text-2)' },
  archived: { icon: Archive, color: 'var(--muted)' },
};

/** Status always shows icon and label together. */
export function StatusPill({ status }: { status: Project['status'] }) {
  const { icon: Icon, color } = STATUS_ICON[status];
  return (
    <span className="pill">
      <Icon size={12} color={color} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function Avatar({ user, size = 24 }: { user: PublicUser | undefined; size?: number }) {
  if (!user) return null;
  return (
    <span
      className="avatar"
      title={user.name}
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {initials(user.name)}
    </span>
  );
}

export function Meter({ value, total, label }: { value: number; total: number; label: string }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={total} aria-valuenow={value} aria-label={label}>
      <div style={{ width: `${pct}%` }} />
    </div>
  );
}

export function LateBadge({ text }: { text: string }) {
  return (
    <span className="late">
      <AlertCircle size={13} color="var(--critical)" aria-hidden />
      {text}
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Click-to-open panel that closes on outside click or Escape. */
export function Popover({
  button,
  children,
  align = 'left',
}: {
  button: (props: { onClick: () => void; 'aria-expanded': boolean }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="popover-wrap" ref={ref}>
      {button({ onClick: () => setOpen((o) => !o), 'aria-expanded': open })}
      {open && <div className={`popover ${align === 'right' ? 'right' : ''}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

/**
 * Hues run across the wheel and lightness steps run down. `unavailable` gives the reason a
 * shade can't be picked, which keeps each hue with one group and each shade with one tag.
 */
export function ColorPicker({
  value,
  onChange,
  unavailable,
}: {
  value: ColorKey;
  onChange: (c: ColorKey) => void;
  unavailable?: (key: ColorKey) => string | null;
}) {
  const swatch = (key: ColorKey) => {
    const reason = key === value ? null : (unavailable?.(key) ?? null);
    const label = `${key === 'neutral' ? 'Gray' : key.replace('-', ' ')}${reason ? `, ${reason}` : ''}`;
    return (
      <button
        key={key}
        type="button"
        aria-pressed={key === value}
        aria-label={label}
        title={label}
        disabled={Boolean(reason)}
        style={{ background: colorVar(key) }}
        onClick={() => onChange(key)}
      />
    );
  };
  return (
    <div className="swatches" role="group" aria-label="Color">
      {STEPS.flatMap((s) => HUES.map((h) => swatch(`${h}-${s}`)))}
      {swatch('neutral')}
    </div>
  );
}

export function ColorButton({
  value,
  onChange,
  unavailable,
}: {
  value: ColorKey;
  onChange: (c: ColorKey) => void;
  unavailable?: (key: ColorKey) => string | null;
}) {
  return (
    <Popover
      button={(props) => (
        <button {...props} type="button" className="icon-btn" aria-label="Change color">
          <span className="swatch" style={{ background: colorVar(value), width: 14, height: 14, borderRadius: 4 }} />
        </button>
      )}
    >
      {(close) => (
        <ColorPicker
          value={value}
          unavailable={unavailable}
          onChange={(c) => {
            onChange(c);
            close();
          }}
        />
      )}
    </Popover>
  );
}

export function IconButton({ value, onChange, label = 'Change icon' }: { value: TagIcon | null; onChange: (icon: TagIcon) => void; label?: string }) {
  const Current = tagIcon(value);
  return (
    <Popover
      button={(props) => (
        <button {...props} type="button" className="icon-btn" aria-label={label} title={label}>
          <Current size={15} />
        </button>
      )}
    >
      {(close) => (
        <div className="icon-grid" role="group" aria-label="Icon">
          {TAG_ICONS.map((key) => {
            const { icon: Icon, label } = TAG_ICON[key];
            return (
              <button
                key={key}
                type="button"
                aria-pressed={key === value}
                aria-label={label}
                title={label}
                onClick={() => {
                  onChange(key);
                  close();
                }}
              >
                <Icon size={16} />
              </button>
            );
          })}
        </div>
      )}
    </Popover>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Toasts() {
  const toasts = useToasts();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div className="toast" key={t.id}>
          {t.kind === 'done' ? (
            <CheckCircle2 size={16} color="var(--good)" aria-hidden />
          ) : (
            <AlertCircle size={16} color="var(--critical)" aria-hidden />
          )}
          <span>{t.message}</span>
          <button className="icon-btn" onClick={() => dismissToast(t.id)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Covers the app once Access stops accepting the sign-in. Reloading passes through the Access login. */
export function SessionEnded() {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  return (
    <div className="session-ended">
      <div
        className="session-ended-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="session-ended-title"
        aria-describedby="session-ended-text"
      >
        <h2 id="session-ended-title">Your sign-in expired</h2>
        <p id="session-ended-text">The page shows your data as last saved. Sign in again, then redo any edit you just made.</p>
        <button ref={button} className="btn btn-primary" onClick={() => window.location.reload()}>
          Sign in again
        </button>
      </div>
    </div>
  );
}

/**
 * Puts a text field back to its saved value when `onCommit` declines the edit (a falsy
 * result) or returns a useAct write that fails (a promise resolving to undefined).
 */
function revertUnsaved(result: unknown, revert: () => void) {
  void Promise.resolve(result).then((saved) => {
    if (!saved) revert();
  });
}

/** Text input that commits on blur or Enter, and only when the value changed. */
export function CommitInput({
  value,
  onCommit,
  className = 'input',
  ...rest
}: { value: string; onCommit: (v: string) => unknown; className?: string } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange'
>) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) revertUnsaved(onCommit(draft), () => setDraft(value));
  };
  return (
    <input
      {...rest}
      className={className}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setDraft(value);
      }}
    />
  );
}

const completeDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= '1900-01-01' && v <= '2199-12-31';
const SETTLE_MS = 1000;

/**
 * Date input that saves once a date is complete: when the field loses focus, on Enter, or a
 * second after the last change, which covers a date picked from the calendar. Until then the
 * field keeps its own draft. Saving after each keystroke made the browser restart the segment
 * being typed, so typing 25 into the day gave 05 and a year could not be typed at all.
 */
export function CommitDate({
  value,
  onCommit,
  required = false,
  className = 'input',
  ...rest
}: { value: string | null; onCommit: (v: string | null) => unknown; required?: boolean; className?: string } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'type' | 'required'
>) {
  const saved = value ?? '';
  const [draft, setDraft] = useState(saved);
  const input = useRef<HTMLInputElement>(null);
  const current = useRef(saved);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ saved, onCommit, required });
  latest.current = { saved, onCommit, required };

  // A save from elsewhere shows in the field, except while the person is editing it.
  useEffect(() => {
    if (document.activeElement === input.current) return;
    current.current = saved;
    setDraft(saved);
  }, [saved]);

  // `final` is a blur or Enter. A pause only saves a complete date, never a cleared field, since
  // a date with one segment erased also reads as empty.
  const settle = (final: boolean) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const next = current.current;
    const { saved: was, onCommit: commit, required: needed } = latest.current;
    const cleared = next === '' && final && !needed && !input.current?.validity.badInput;
    if (!completeDate(next) && !cleared) {
      if (final) {
        current.current = was;
        setDraft(was);
      }
      return;
    }
    if (next !== was) revertUnsaved(commit(next || null), () => setDraft(was));
  };

  // Closing the editor during the pause still saves a complete date. settle reads only refs.
  useEffect(
    () => () => {
      if (timer.current !== undefined) settle(false);
    },
    [],
  );

  return (
    <input
      {...rest}
      ref={input}
      type="date"
      className={className}
      value={draft}
      onChange={(e) => {
        current.current = e.target.value;
        setDraft(e.target.value);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => settle(false), SETTLE_MS);
      }}
      onBlur={() => settle(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          clearTimeout(timer.current);
          timer.current = undefined;
          current.current = latest.current.saved;
          setDraft(latest.current.saved);
        }
      }}
    />
  );
}

export function CommitTextarea({ value, onCommit, placeholder }: { value: string; onCommit: (v: string) => unknown; placeholder?: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <textarea
      className="textarea"
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== value && revertUnsaved(onCommit(draft), () => setDraft(value))}
    />
  );
}
