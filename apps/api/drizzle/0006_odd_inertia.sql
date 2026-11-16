-- Keep existing IDs and grants. The local database has both Owner and owner;
-- the role with assigned users becomes canonical owner.
UPDATE roles SET name = 'owner-legacy'
WHERE name = 'owner' AND EXISTS (SELECT 1 FROM roles WHERE name = 'Owner');
--> statement-breakpoint
UPDATE roles SET name = 'owner' WHERE name = 'Owner';
--> statement-breakpoint
UPDATE roles SET name = lower(replace(name, ' ', '-'))
WHERE name <> lower(replace(name, ' ', '-'));
--> statement-breakpoint
UPDATE permissions SET slug = replace(slug, '.', '-')
WHERE slug LIKE '%.%';
--> statement-breakpoint
CREATE TABLE __identifier_format_guard (
  value TEXT NOT NULL CHECK (value = 'ok')
);
--> statement-breakpoint
INSERT INTO __identifier_format_guard (value)
SELECT 'invalid' FROM roles
WHERE name = '' OR name GLOB '*[^a-z0-9_-]*';
--> statement-breakpoint
INSERT INTO __identifier_format_guard (value)
SELECT 'invalid' FROM permissions
WHERE slug = '' OR slug GLOB '*[^a-z0-9_-]*';
--> statement-breakpoint
DROP TABLE __identifier_format_guard;
--> statement-breakpoint
CREATE TRIGGER roles_name_format_insert
BEFORE INSERT ON roles
FOR EACH ROW
WHEN NEW.name = '' OR NEW.name GLOB '*[^a-z0-9_-]*'
BEGIN
  SELECT RAISE(ABORT, 'Invalid role name');
END;
--> statement-breakpoint
CREATE TRIGGER roles_name_format_update
BEFORE UPDATE OF name ON roles
FOR EACH ROW
WHEN NEW.name = '' OR NEW.name GLOB '*[^a-z0-9_-]*'
BEGIN
  SELECT RAISE(ABORT, 'Invalid role name');
END;
--> statement-breakpoint
CREATE TRIGGER permissions_slug_format_insert
BEFORE INSERT ON permissions
FOR EACH ROW
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9_-]*'
BEGIN
  SELECT RAISE(ABORT, 'Invalid permission slug');
END;
--> statement-breakpoint
CREATE TRIGGER permissions_slug_format_update
BEFORE UPDATE OF slug ON permissions
FOR EACH ROW
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9_-]*'
BEGIN
  SELECT RAISE(ABORT, 'Invalid permission slug');
END;
