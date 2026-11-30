-- Every create, edit and delete of a project, milestone or todo, with the state before and after,
-- so any change can be undone and nothing an agent or a person does is lost.
CREATE TABLE history (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  project_id TEXT,                         -- no foreign key, so entries outlive a deleted project
  project_title TEXT NOT NULL DEFAULT '',
  entity TEXT NOT NULL CHECK (entity IN ('project', 'milestone', 'todo')),
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete', 'undo')),
  source TEXT NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'connector')),
  client TEXT,                             -- the connector's client name, such as Claude
  summary TEXT NOT NULL DEFAULT '',
  before_state TEXT,                       -- JSON snapshot, NULL when the item did not exist
  after_state TEXT,                        -- JSON snapshot, NULL when the item no longer exists
  undo_of TEXT,                            -- the entry an undo reversed
  undone_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_history_created ON history(created_at);
CREATE INDEX idx_history_project ON history(project_id, created_at);
CREATE INDEX idx_history_user ON history(user_id, created_at);
