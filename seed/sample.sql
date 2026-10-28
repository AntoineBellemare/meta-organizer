-- Dated sample projects for trying the views (npm run db:sample:local).
-- They use the default Category tags, so they load into a database without seed/portfolio.sql.

INSERT INTO projects (id, owner_id, title, summary, status, start_date, end_date) VALUES
  ('p-biotuner', 'u-antoine', 'Biotuner 2.0', 'Harmonic analysis toolbox, new API and documentation.', 'active', '2026-06-01', '2027-03-31'),
  ('p-hsa', 'u-antoine', 'Human–Sea Attunement', 'Installation linking physiological rhythms and ocean data.', 'active', '2026-09-01', '2027-08-31'),
  ('p-soma', 'u-antoine', 'Soma Mundi', 'Exhibition and live performance cycle.', 'active', '2026-04-15', '2026-12-15'),
  ('p-pareidolia', 'u-antoine', 'Pareidolia paper', 'Write up the online experiment and release the dataset.', 'active', '2026-02-01', '2027-03-31'),
  ('p-goofi', 'u-antoine', 'Goofi workshops', 'Workshop series on real-time biosignal pipelines.', 'paused', '2026-10-01', '2027-05-31'),
  ('p-grant', 'u-antoine', 'Research grant 2027', 'Application, budget and letters.', 'active', '2026-10-01', '2027-01-15'),
  ('p-website', 'u-antoine', 'Website refresh', 'New portfolio pages and figures.', 'done', '2026-05-01', '2026-09-30'),
  ('p-latent', 'u-antoine', 'Latent poetry', 'Generative text performance.', 'idea', '2027-01-15', '2027-06-30'),
  ('p-reading', 'u-antoine', 'Reading list', 'Books and papers to read this year.', 'idea', NULL, NULL),
  ('p-mar-studio', 'u-mar', 'Studio series', 'Mar''s private project. Antoine never sees it.', 'active', '2026-11-01', '2027-02-28');

INSERT INTO project_members (project_id, user_id, role) VALUES
  ('p-biotuner', 'u-antoine', 'owner'),
  ('p-hsa', 'u-antoine', 'owner'),
  ('p-hsa', 'u-mar', 'editor'),
  ('p-soma', 'u-antoine', 'owner'),
  ('p-soma', 'u-mar', 'editor'),
  ('p-pareidolia', 'u-antoine', 'owner'),
  ('p-goofi', 'u-antoine', 'owner'),
  ('p-grant', 'u-antoine', 'owner'),
  ('p-website', 'u-antoine', 'owner'),
  ('p-latent', 'u-antoine', 'owner'),
  ('p-reading', 'u-antoine', 'owner'),
  ('p-mar-studio', 'u-mar', 'owner');

INSERT INTO project_tags (project_id, tag_id) VALUES
  ('p-biotuner', 'tag-software'), ('p-biotuner', 'tag-research'), ('p-biotuner', 'tag-release'), ('p-biotuner', 'tag-paper'),
  ('p-hsa', 'tag-art'), ('p-hsa', 'tag-research'), ('p-hsa', 'tag-installation'), ('p-hsa', 'tag-grant'),
  ('p-soma', 'tag-art'), ('p-soma', 'tag-exhibition'), ('p-soma', 'tag-performance'),
  ('p-pareidolia', 'tag-research'), ('p-pareidolia', 'tag-writing'), ('p-pareidolia', 'tag-paper'), ('p-pareidolia', 'tag-dataset'),
  ('p-goofi', 'tag-teaching'), ('p-goofi', 'tag-software'), ('p-goofi', 'tag-talk'),
  ('p-grant', 'tag-admin'), ('p-grant', 'tag-grant'),
  ('p-website', 'tag-software'), ('p-website', 'tag-release'),
  ('p-latent', 'tag-art'), ('p-latent', 'tag-writing'), ('p-latent', 'tag-performance'),
  ('p-reading', 'tag-writing'),
  ('p-mar-studio', 'tag-art'), ('p-mar-studio', 'tag-exhibition');

INSERT INTO milestones (id, project_id, title, date, done_at, tag_id) VALUES
  ('m-bt-1', 'p-biotuner', 'API freeze', '2026-11-20', NULL, NULL),
  ('m-bt-2', 'p-biotuner', 'v2.0 release', '2027-02-15', NULL, 'tag-release'),
  ('m-hsa-1', 'p-hsa', 'Grant submitted', '2026-10-15', '2026-10-14T18:00:00.000Z', 'tag-grant'),
  ('m-hsa-2', 'p-hsa', 'Prototype on site', '2027-03-10', NULL, NULL),
  ('m-hsa-3', 'p-hsa', 'Public opening', '2027-07-01', NULL, 'tag-installation'),
  ('m-soma-1', 'p-soma', 'Vernissage', '2026-11-07', NULL, 'tag-exhibition'),
  ('m-soma-2', 'p-soma', 'Closing performance', '2026-12-12', NULL, 'tag-performance'),
  ('m-par-1', 'p-pareidolia', 'Draft to co-authors', '2026-10-20', NULL, NULL),
  ('m-par-2', 'p-pareidolia', 'Submission', '2026-12-01', NULL, 'tag-paper'),
  ('m-par-3', 'p-pareidolia', 'Dataset release', '2027-03-15', NULL, 'tag-dataset'),
  ('m-goofi-1', 'p-goofi', 'First workshop', '2027-01-22', NULL, 'tag-talk'),
  ('m-grant-1', 'p-grant', 'Letter of intent', '2026-11-02', NULL, NULL),
  ('m-grant-2', 'p-grant', 'Full application', '2027-01-15', NULL, 'tag-grant'),
  ('m-web-1', 'p-website', 'Launch', '2026-09-30', '2026-09-30T20:00:00.000Z', NULL),
  ('m-studio-1', 'p-mar-studio', 'Studio opening', '2026-12-05', NULL, NULL);

INSERT INTO todos (id, project_id, milestone_id, title, due_date, priority, status, assignee_id, position, done_at) VALUES
  ('t-1', 'p-biotuner', 'm-bt-1', 'Rename peaks API arguments', '2026-11-05', 'normal', 'doing', 'u-antoine', 1, NULL),
  ('t-2', 'p-biotuner', 'm-bt-1', 'Write migration guide', '2026-11-18', 'normal', 'todo', 'u-antoine', 2, NULL),
  ('t-3', 'p-biotuner', 'm-bt-2', 'Benchmark harmonicity metrics', '2027-01-20', 'low', 'todo', NULL, 3, NULL),
  ('t-4', 'p-hsa', 'm-hsa-2', 'Choose hydrophone model', '2026-10-24', 'high', 'todo', 'u-mar', 1, NULL),
  ('t-5', 'p-hsa', 'm-hsa-2', 'Site visit with the harbour team', '2026-11-12', 'normal', 'todo', 'u-antoine', 2, NULL),
  ('t-6', 'p-hsa', NULL, 'Sketch the room layout', '2026-10-30', 'normal', 'doing', 'u-mar', 3, NULL),
  ('t-7', 'p-hsa', 'm-hsa-1', 'Budget table', '2026-10-10', 'high', 'done', 'u-antoine', 4, '2026-10-09T15:00:00.000Z'),
  ('t-8', 'p-soma', 'm-soma-1', 'Print wall texts', '2026-10-29', 'high', 'todo', 'u-mar', 1, NULL),
  ('t-9', 'p-soma', 'm-soma-1', 'Calibrate projectors', '2026-11-04', 'high', 'todo', 'u-antoine', 2, NULL),
  ('t-10', 'p-soma', 'm-soma-2', 'Rehearsal schedule', '2026-11-25', 'normal', 'todo', NULL, 3, NULL),
  ('t-11', 'p-pareidolia', 'm-par-1', 'Final figures', '2026-10-18', 'high', 'todo', 'u-antoine', 1, NULL),
  ('t-12', 'p-pareidolia', 'm-par-2', 'Answer co-author comments', '2026-11-15', 'normal', 'todo', 'u-antoine', 2, NULL),
  ('t-13', 'p-pareidolia', 'm-par-2', 'Upload dataset to OSF', '2026-11-28', 'normal', 'todo', 'u-antoine', 3, NULL),
  ('t-14', 'p-grant', 'm-grant-1', 'Draft letter of intent', '2026-10-26', 'high', 'doing', 'u-antoine', 1, NULL),
  ('t-15', 'p-grant', 'm-grant-2', 'Ask for support letters', '2026-11-10', 'normal', 'todo', 'u-antoine', 2, NULL),
  ('t-16', 'p-grant', 'm-grant-2', 'Budget justification', '2026-12-15', 'normal', 'todo', 'u-antoine', 3, NULL),
  ('t-17', 'p-goofi', 'm-goofi-1', 'Book the room', '2026-12-01', 'low', 'todo', 'u-antoine', 1, NULL),
  ('t-18', 'p-website', NULL, 'Compress portfolio images', '2026-09-20', 'normal', 'done', 'u-antoine', 1, '2026-09-19T12:00:00.000Z'),
  ('t-19', 'p-reading', NULL, 'Pick three books for the winter', NULL, 'low', 'todo', 'u-antoine', 1, NULL),
  ('t-20', 'p-latent', NULL, 'Collect source texts', '2027-01-30', 'low', 'todo', 'u-antoine', 1, NULL),
  ('t-21', 'p-mar-studio', 'm-studio-1', 'Frame the prints', '2026-11-20', 'normal', 'todo', 'u-mar', 1, NULL);

INSERT INTO reminders (id, user_id, project_id, todo_id, milestone_id, remind_at, note) VALUES
  ('r-1', 'u-antoine', 'p-soma', NULL, 'm-soma-1', '2026-11-06T13:00:00.000Z', 'Bring the spare cables');
