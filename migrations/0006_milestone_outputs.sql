-- A milestone can name the output it delivers. The timeline draws that tag's badge on the milestone date.

ALTER TABLE milestones ADD COLUMN tag_id TEXT REFERENCES tags(id) ON DELETE SET NULL;

-- At badge size a rocket reads apart from the installation box.
UPDATE tags SET icon = 'rocket' WHERE id = 'tag-release' AND icon = 'package';
