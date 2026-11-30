-- Tags of the color group keep their swatch in the app and gain an icon for calendar event titles,
-- where it shows as an emoji after the kind mark. Known categories start with a fitting icon.
UPDATE tags SET icon = CASE id
  WHEN 'tag-science' THEN 'microscope'
  WHEN 'tag-artscience' THEN 'dna'
  WHEN 'tag-art' THEN 'palette'
  WHEN 'tag-research' THEN 'flask-conical'
  WHEN 'tag-software' THEN 'code'
  WHEN 'tag-teaching' THEN 'graduation-cap'
  WHEN 'tag-writing' THEN 'pen-line'
  WHEN 'tag-admin' THEN 'wrench'
END
WHERE icon IS NULL AND id IN (
  'tag-science', 'tag-artscience', 'tag-art', 'tag-research',
  'tag-software', 'tag-teaching', 'tag-writing', 'tag-admin'
);
