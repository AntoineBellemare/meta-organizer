-- Dated sample projects for trying the views (npm run db:seed:local).
-- They use the default tags that the migrations create.

INSERT INTO projects (id, owner_id, title, summary, status, start_date, end_date) VALUES
  ('p-toolbox', 'u-alex', 'Toolbox 2.0', 'Signal analysis toolbox, new API and documentation.', 'active', '2026-06-01', '2027-03-31'),
  ('p-tide', 'u-alex', 'Tide installation', 'Installation linking body rhythms and ocean data.', 'active', '2026-09-01', '2027-08-31'),
  ('p-gallery', 'u-alex', 'Gallery cycle', 'Exhibition and live performance cycle.', 'active', '2026-04-15', '2026-12-15'),
  ('p-paper', 'u-alex', 'Perception paper', 'Write up the online experiment and release the dataset.', 'active', '2026-02-01', '2027-03-31'),
  ('p-workshops', 'u-alex', 'Signal workshops', 'Workshop series on real-time biosignal pipelines.', 'paused', '2026-10-01', '2027-05-31'),
  ('p-grant', 'u-alex', 'Research grant 2027', 'Application, budget and letters.', 'active', '2026-10-01', '2027-01-15'),
  ('p-website', 'u-alex', 'Website refresh', 'New portfolio pages and figures.', 'done', '2026-05-01', '2026-09-30'),
  ('p-poetry', 'u-alex', 'Generative poetry', 'Generative text performance.', 'idea', '2027-01-15', '2027-06-30'),
  ('p-reading', 'u-alex', 'Reading list', 'Books and papers to read this year.', 'idea', NULL, NULL),
  ('p-sam-studio', 'u-sam', 'Studio series', 'Sam''s private project. Alex never sees it.', 'active', '2026-11-01', '2027-02-28');

INSERT INTO project_members (project_id, user_id, role) VALUES
  ('p-toolbox', 'u-alex', 'owner'),
  ('p-tide', 'u-alex', 'owner'),
  ('p-tide', 'u-sam', 'editor'),
  ('p-gallery', 'u-alex', 'owner'),
  ('p-gallery', 'u-sam', 'editor'),
  ('p-paper', 'u-alex', 'owner'),
  ('p-workshops', 'u-alex', 'owner'),
  ('p-grant', 'u-alex', 'owner'),
  ('p-website', 'u-alex', 'owner'),
  ('p-poetry', 'u-alex', 'owner'),
  ('p-reading', 'u-alex', 'owner'),
  ('p-sam-studio', 'u-sam', 'owner');

INSERT INTO project_tags (project_id, tag_id) VALUES
  ('p-toolbox', 'tag-software'), ('p-toolbox', 'tag-research'), ('p-toolbox', 'tag-release'), ('p-toolbox', 'tag-paper'),
  ('p-tide', 'tag-art'), ('p-tide', 'tag-research'), ('p-tide', 'tag-installation'), ('p-tide', 'tag-grant'),
  ('p-gallery', 'tag-art'), ('p-gallery', 'tag-exhibition'), ('p-gallery', 'tag-performance'),
  ('p-paper', 'tag-research'), ('p-paper', 'tag-writing'), ('p-paper', 'tag-paper'), ('p-paper', 'tag-dataset'),
  ('p-workshops', 'tag-teaching'), ('p-workshops', 'tag-software'), ('p-workshops', 'tag-talk'),
  ('p-grant', 'tag-admin'), ('p-grant', 'tag-grant'),
  ('p-website', 'tag-software'), ('p-website', 'tag-release'),
  ('p-poetry', 'tag-art'), ('p-poetry', 'tag-writing'), ('p-poetry', 'tag-performance'),
  ('p-reading', 'tag-writing'),
  ('p-sam-studio', 'tag-art'), ('p-sam-studio', 'tag-exhibition');

INSERT INTO milestones (id, project_id, title, date, done_at, tag_id) VALUES
  ('m-tb-1', 'p-toolbox', 'API freeze', '2026-11-20', NULL, NULL),
  ('m-tb-2', 'p-toolbox', 'v2.0 release', '2027-02-15', NULL, 'tag-release'),
  ('m-tide-1', 'p-tide', 'Grant submitted', '2026-10-15', '2026-10-14T18:00:00.000Z', 'tag-grant'),
  ('m-tide-2', 'p-tide', 'Prototype on site', '2027-03-10', NULL, NULL),
  ('m-tide-3', 'p-tide', 'Public opening', '2027-07-01', NULL, 'tag-installation'),
  ('m-gal-1', 'p-gallery', 'Vernissage', '2026-11-07', NULL, 'tag-exhibition'),
  ('m-gal-2', 'p-gallery', 'Closing performance', '2026-12-12', NULL, 'tag-performance'),
  ('m-par-1', 'p-paper', 'Draft to co-authors', '2026-10-20', NULL, NULL),
  ('m-par-2', 'p-paper', 'Submission', '2026-12-01', NULL, 'tag-paper'),
  ('m-par-3', 'p-paper', 'Dataset release', '2027-03-15', NULL, 'tag-dataset'),
  ('m-ws-1', 'p-workshops', 'First workshop', '2027-01-22', NULL, 'tag-talk'),
  ('m-grant-1', 'p-grant', 'Letter of intent', '2026-11-02', NULL, NULL),
  ('m-grant-2', 'p-grant', 'Full application', '2027-01-15', NULL, 'tag-grant'),
  ('m-web-1', 'p-website', 'Launch', '2026-09-30', '2026-09-30T20:00:00.000Z', NULL),
  ('m-studio-1', 'p-sam-studio', 'Studio opening', '2026-12-05', NULL, NULL);

INSERT INTO todos (id, project_id, milestone_id, title, due_date, priority, status, assignee_id, position, done_at) VALUES
  ('t-1', 'p-toolbox', 'm-tb-1', 'Rename API arguments', '2026-11-05', 'normal', 'doing', 'u-alex', 1, NULL),
  ('t-2', 'p-toolbox', 'm-tb-1', 'Write migration guide', '2026-11-18', 'normal', 'todo', 'u-alex', 2, NULL),
  ('t-3', 'p-toolbox', 'm-tb-2', 'Benchmark the metrics', '2027-01-20', 'low', 'todo', NULL, 3, NULL),
  ('t-4', 'p-tide', 'm-tide-2', 'Choose hydrophone model', '2026-10-24', 'high', 'todo', 'u-sam', 1, NULL),
  ('t-5', 'p-tide', 'm-tide-2', 'Site visit with the harbour team', '2026-11-12', 'normal', 'todo', 'u-alex', 2, NULL),
  ('t-6', 'p-tide', NULL, 'Sketch the room layout', '2026-10-30', 'normal', 'doing', 'u-sam', 3, NULL),
  ('t-7', 'p-tide', 'm-tide-1', 'Budget table', '2026-10-10', 'high', 'done', 'u-alex', 4, '2026-10-09T15:00:00.000Z'),
  ('t-8', 'p-gallery', 'm-gal-1', 'Print wall texts', '2026-10-29', 'high', 'todo', 'u-sam', 1, NULL),
  ('t-9', 'p-gallery', 'm-gal-1', 'Calibrate projectors', '2026-11-04', 'high', 'todo', 'u-alex', 2, NULL),
  ('t-10', 'p-gallery', 'm-gal-2', 'Rehearsal schedule', '2026-11-25', 'normal', 'todo', NULL, 3, NULL),
  ('t-11', 'p-paper', 'm-par-1', 'Final figures', '2026-10-18', 'high', 'todo', 'u-alex', 1, NULL),
  ('t-12', 'p-paper', 'm-par-2', 'Answer co-author comments', '2026-11-15', 'normal', 'todo', 'u-alex', 2, NULL),
  ('t-13', 'p-paper', 'm-par-2', 'Upload dataset to OSF', '2026-11-28', 'normal', 'todo', 'u-alex', 3, NULL),
  ('t-14', 'p-grant', 'm-grant-1', 'Draft letter of intent', '2026-10-26', 'high', 'doing', 'u-alex', 1, NULL),
  ('t-15', 'p-grant', 'm-grant-2', 'Ask for support letters', '2026-11-10', 'normal', 'todo', 'u-alex', 2, NULL),
  ('t-16', 'p-grant', 'm-grant-2', 'Budget justification', '2026-12-15', 'normal', 'todo', 'u-alex', 3, NULL),
  ('t-17', 'p-workshops', 'm-ws-1', 'Book the room', '2026-12-01', 'low', 'todo', 'u-alex', 1, NULL),
  ('t-18', 'p-website', NULL, 'Compress portfolio images', '2026-09-20', 'normal', 'done', 'u-alex', 1, '2026-09-19T12:00:00.000Z'),
  ('t-19', 'p-reading', NULL, 'Pick three books for the winter', NULL, 'low', 'todo', 'u-alex', 1, NULL),
  ('t-20', 'p-poetry', NULL, 'Collect source texts', '2027-01-30', 'low', 'todo', 'u-alex', 1, NULL),
  ('t-21', 'p-sam-studio', 'm-studio-1', 'Frame the prints', '2026-11-20', 'normal', 'todo', 'u-sam', 1, NULL);

INSERT INTO reminders (id, user_id, project_id, todo_id, milestone_id, remind_at, note) VALUES
  ('r-1', 'u-alex', 'p-gallery', NULL, 'm-gal-1', '2026-11-06T13:00:00.000Z', 'Bring the spare cables');
