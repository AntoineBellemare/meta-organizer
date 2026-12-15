-- Local development users (npm run db:seed:local). alex@example.com is DEV_USER_EMAIL.

INSERT INTO users (id, email, name, timezone) VALUES
  ('u-alex', 'alex@example.com', 'Alex', 'America/Toronto'),
  ('u-sam', 'sam@example.com', 'Sam', 'America/Toronto');
