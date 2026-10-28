-- One tag group carries color and the others carry icons, so each hue means one thing.

ALTER TABLE tag_groups ADD COLUMN marker TEXT NOT NULL DEFAULT 'icon' CHECK (marker IN ('color', 'icon'));
ALTER TABLE tags ADD COLUMN icon TEXT;

UPDATE tag_groups SET marker = 'color'
WHERE id = (SELECT id FROM tag_groups ORDER BY position, name LIMIT 1);

UPDATE tags SET icon = CASE id
  WHEN 'tag-paper' THEN 'file-text'
  WHEN 'tag-grant' THEN 'hand-coins'
  WHEN 'tag-talk' THEN 'mic'
  WHEN 'tag-installation' THEN 'box'
  WHEN 'tag-performance' THEN 'drama'
  WHEN 'tag-exhibition' THEN 'image'
  WHEN 'tag-release' THEN 'package'
  WHEN 'tag-dataset' THEN 'database'
END
WHERE icon IS NULL AND id IN (
  'tag-paper', 'tag-grant', 'tag-talk', 'tag-installation',
  'tag-performance', 'tag-exhibition', 'tag-release', 'tag-dataset'
);
