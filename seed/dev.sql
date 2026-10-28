-- Local development users (npm run db:seed:local). antoine@example.com is DEV_USER_EMAIL.

INSERT INTO users (id, email, name, timezone) VALUES
  ('u-antoine', 'antoine@example.com', 'Antoine', 'America/Toronto'),
  ('u-mar', 'mar@example.com', 'Mar', 'America/Toronto');
