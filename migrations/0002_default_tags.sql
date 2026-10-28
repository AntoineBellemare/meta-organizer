-- Starting vocabulary. Rename, recolor or delete these on the Tags page.
-- Colors follow the validated categorical order within each group.

INSERT INTO tag_groups (id, name, position) VALUES
  ('grp-category', 'Category', 0),
  ('grp-output', 'Output', 1);

INSERT INTO tags (id, group_id, name, color, position) VALUES
  ('tag-research', 'grp-category', 'Research', 'c1', 0),
  ('tag-art', 'grp-category', 'Art', 'c2', 1),
  ('tag-software', 'grp-category', 'Software', 'c3', 2),
  ('tag-teaching', 'grp-category', 'Teaching', 'c4', 3),
  ('tag-writing', 'grp-category', 'Writing', 'c5', 4),
  ('tag-admin', 'grp-category', 'Admin', 'c6', 5),

  ('tag-paper', 'grp-output', 'Paper', 'c1', 0),
  ('tag-grant', 'grp-output', 'Grant', 'c2', 1),
  ('tag-talk', 'grp-output', 'Talk', 'c3', 2),
  ('tag-installation', 'grp-output', 'Installation', 'c4', 3),
  ('tag-performance', 'grp-output', 'Performance', 'c5', 4),
  ('tag-exhibition', 'grp-output', 'Exhibition', 'c6', 5),
  ('tag-release', 'grp-output', 'Software release', 'c7', 6),
  ('tag-dataset', 'grp-output', 'Dataset', 'c8', 7);
