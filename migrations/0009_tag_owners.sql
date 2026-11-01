-- A tag belongs to the person who made it, and only they rename, recolor or delete it.
-- A tag without an owner is common, and anyone can edit it.
ALTER TABLE tags ADD COLUMN owner_id TEXT REFERENCES users(id) ON DELETE SET NULL;

-- Another person's tags that a user added to their own menus by typing the same name.
CREATE TABLE tag_users (
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (tag_id, user_id)
);
CREATE INDEX tag_users_user ON tag_users(user_id);

-- Themes and categories made so far belong to the first user. Outputs stay common.
UPDATE tags SET owner_id = (SELECT id FROM users ORDER BY created_at, rowid LIMIT 1)
WHERE group_id IN (SELECT id FROM tag_groups WHERE name IN ('Category', 'Subcategory'));
