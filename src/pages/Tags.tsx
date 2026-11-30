import { Plus, Trash2, Users, X } from 'lucide-react';
import { useState } from 'react';
import { hueOf, type Bootstrap, type ColorKey, type Tag, type TagBadge } from '../../shared/types';
import { ColorButton, CommitInput, Empty, IconButton, Segmented, TagMark } from '../components/ui';
import { api, useAct } from '../lib/api';
import type { Model } from '../lib/model';
import { toast } from '../lib/toast';

const patchTag = (id: string, patch: Partial<Tag>) => (d: Bootstrap): Bootstrap => ({
  ...d,
  tags: d.tags.map((t) => (t.id === id ? { ...t, ...patch } : t)),
});
type Style = 'color' | TagBadge;
// Choosing color for one group moves the previous color group to badges.
const patchStyle = (id: string, style: Style) => (d: Bootstrap): Bootstrap => ({
  ...d,
  tagGroups: d.tagGroups.map((g) => {
    if (g.id === id) return style === 'color' ? { ...g, marker: 'color' as const } : { ...g, marker: 'icon' as const, badge: style };
    return style === 'color' && g.marker === 'color' ? { ...g, marker: 'icon' as const } : g;
  }),
});

export function Tags({ model }: { model: Model }) {
  const act = useAct();
  const [groupName, setGroupName] = useState('');
  const counts = new Map<string, number>();
  for (const p of model.data.projects) for (const id of p.tagIds) counts.set(id, (counts.get(id) ?? 0) + 1);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Tags</h1>
          <p>
            Each group is one way to slice projects, and becomes lanes and matrix axes on the Overview. One group marks its tags with
            color. The others use badges, round for themes and square for deliverables, and square badges can take a color too. A
            color belongs to one group only, so each hue names one thing.
          </p>
          <p>
            Groups are shared. Tags you add are yours, and only you can edit them. Common tags, marked with a people icon, belong to everyone. Another person's
            tags show here when they are on a project you share, or when you add one by typing its name.
          </p>
        </div>
      </div>
      <div className="grid-2">
        {model.groups.map((g) => (
          <GroupCard key={g.id} model={model} groupId={g.id} counts={counts} />
        ))}
        <form
          className="card stack"
          style={{ gap: 8, alignSelf: 'start' }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!groupName.trim()) return;
            act(() => api.createTagGroup({ name: groupName.trim() })).then(() => setGroupName(''));
          }}
        >
          <h2>New group</h2>
          <p className="small secondary" style={{ margin: 0 }}>
            For example Funding, Venue, Collaborators or Medium.
          </p>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="input" style={{ flex: 1 }} placeholder="Group name" value={groupName} onChange={(e) => setGroupName(e.target.value)} />
            <button className="btn" type="submit" disabled={!groupName.trim()}>
              <Plus size={14} /> Add group
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function GroupCard({ model, groupId, counts }: { model: Model; groupId: string; counts: Map<string, number> }) {
  const act = useAct();
  const group = model.groups.find((g) => g.id === groupId)!;
  const [name, setName] = useState('');
  const style: Style = group.marker === 'color' ? 'color' : group.badge;
  // A hue shown by another group stays theirs, and each shade belongs to one tag.
  const shows = (groupId: string) => {
    const g = model.groupById.get(groupId);
    return g?.marker === 'color' || g?.badge === 'square';
  };
  const unavailable =
    (tagId: string) =>
    (key: ColorKey): string | null => {
      if (key === 'neutral') return null;
      const owner = model.data.tags.find((t) => t.groupId !== group.id && shows(t.groupId) && hueOf(t.color) === hueOf(key));
      if (owner) return `hue used by ${model.groupById.get(owner.groupId)?.name ?? 'another group'}`;
      const twin = model.data.tags.find((t) => t.id !== tagId && t.color === key && shows(t.groupId));
      return twin ? `used by ${twin.name}` : null;
    };

  return (
    <section className="card">
      <div className="card-head" style={{ flexWrap: 'nowrap' }}>
        <CommitInput
          className="input-bare"
          style={{ fontWeight: 600, fontSize: 15, flex: 1 }}
          value={group.name}
          aria-label="Group name"
          onCommit={(v) => v.trim() && act(() => api.updateTagGroup(group.id, { name: v.trim() }))}
        />
        <button
          className="icon-btn"
          aria-label={`Delete group ${group.name}`}
          onClick={() => {
            if (confirm(`Delete the group "${group.name}" and its ${group.tags.length} tags? Projects keep everything else.`)) {
              act(() => api.deleteTagGroup(group.id));
            }
          }}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <div className="row small secondary" style={{ marginBottom: 8 }}>
        Marked with
        <Segmented
          label={`${group.name} marker`}
          value={style}
          onChange={(s) =>
            act(
              () => api.updateTagGroup(group.id, s === 'color' ? { marker: 'color' } : { marker: 'icon', badge: s }),
              patchStyle(group.id, s),
            )
          }
          options={[
            { value: 'color', label: 'Color' },
            { value: 'round', label: 'Round badges' },
            { value: 'square', label: 'Square badges' },
          ]}
        />
      </div>
      <div className="list">
        {group.tags.map((t) => {
          const owner = t.ownerId && t.ownerId !== model.data.me.id ? (model.userById.get(t.ownerId)?.name ?? 'Someone') : null;
          if (owner) {
            // Another person's tag reads as a label. A tag added by name can leave this user's menus.
            return (
              <div key={t.id} className="list-row">
                <span className="tag-locked" aria-hidden>
                  <TagMark tag={t} model={model} />
                </span>
                <span style={{ flex: 1 }}>{t.name}</span>
                <span className="small muted">{owner}'s</span>
                <span className="small muted nums">
                  {counts.get(t.id) ?? 0} {counts.get(t.id) === 1 ? 'project' : 'projects'}
                </span>
                {t.picked ? (
                  <button className="icon-btn" aria-label={`Remove ${t.name} from my menus`} title="Remove from my menus" onClick={() => act(() => api.deleteTag(t.id))}>
                    <X size={14} />
                  </button>
                ) : (
                  <span className="icon-btn" aria-hidden style={{ visibility: 'hidden' }} />
                )}
              </div>
            );
          }
          return (
            <div key={t.id} className="list-row">
              {style !== 'round' && (
                <ColorButton
                  value={t.color}
                  unavailable={unavailable(t.id)}
                  onChange={(color) => act(() => api.updateTag(t.id, { color }), patchTag(t.id, { color }))}
                />
              )}
              {/* Color tags show their swatch in the app, and their icon starts calendar event titles. */}
              <IconButton
                value={t.icon}
                label={style === 'color' ? 'Change calendar icon' : undefined}
                onChange={(icon) => act(() => api.updateTag(t.id, { icon }), patchTag(t.id, { icon }))}
              />
              <CommitInput
                className="input-bare"
                style={{ flex: 1 }}
                value={t.name}
                aria-label="Tag name"
                onCommit={(v) => v.trim() && act(() => api.updateTag(t.id, { name: v.trim() }))}
              />
              {t.ownerId === null && (
                <span className="muted" title="Common tag. Anyone can edit it." aria-label="Common tag" style={{ display: 'inline-flex' }}>
                  <Users size={13} />
                </span>
              )}
              <span className="small muted nums">
                {counts.get(t.id) ?? 0} {counts.get(t.id) === 1 ? 'project' : 'projects'}
              </span>
              <button
                className="icon-btn"
                aria-label={`Delete tag ${t.name}`}
                onClick={() => {
                  if (confirm(`Delete the tag "${t.name}"? It is removed from ${counts.get(t.id) ?? 0} projects.`)) {
                    act(() => api.deleteTag(t.id));
                  }
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
        {group.tags.length === 0 && <Empty>No tags yet.</Empty>}
      </div>
      <form
        className="row"
        style={{ marginTop: 10, flexWrap: 'nowrap' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          act(() => api.createTag({ groupId: group.id, name: name.trim() })).then((res) => {
            if (res?.ownerName) toast(`${name.trim()} is ${res.ownerName}'s tag. It now shows in your menus.`);
            if (res) setName('');
          });
        }}
      >
        <input className="input" style={{ flex: 1 }} placeholder={`New ${group.name.toLowerCase()} tag`} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" type="submit" disabled={!name.trim()}>
          <Plus size={14} /> Add
        </button>
      </form>
    </section>
  );
}
