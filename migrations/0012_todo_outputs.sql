-- A todo can name the output it works toward, like a milestone, such as Paper for "Write the methods".

ALTER TABLE todos ADD COLUMN tag_id TEXT REFERENCES tags(id) ON DELETE SET NULL;
