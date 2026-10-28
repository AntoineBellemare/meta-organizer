-- Icon groups draw round outlined badges (themes) or square solid badges (deliverables).
ALTER TABLE tag_groups ADD COLUMN badge TEXT NOT NULL DEFAULT 'square' CHECK (badge IN ('round', 'square'));

-- Square badges fill with their tag's color, so tags in icon groups start in ink until given a color of their own.
UPDATE tags SET color = 'neutral' WHERE group_id IN (SELECT id FROM tag_groups WHERE marker = 'icon');
