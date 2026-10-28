-- A project's color comes from its tag in the color group, so projects keep no color of their own.

ALTER TABLE projects DROP COLUMN color;
