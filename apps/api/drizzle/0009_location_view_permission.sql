-- Custom SQL migration file, put your code below! --
INSERT OR IGNORE INTO permissions (slug, description) VALUES ('location-view', 'View employee locations in accessible branches');
--> statement-breakpoint
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT DISTINCT rp.role_id, target.id FROM role_permissions rp
JOIN permissions existing ON existing.id = rp.permission_id
JOIN permissions target ON target.slug = 'location-view'
WHERE existing.slug = 'branch-view_all' OR rp.role_id IN (SELECT id FROM roles WHERE name = 'owner');
--> statement-breakpoint
INSERT OR IGNORE INTO user_permissions (user_id, permission_id)
SELECT DISTINCT up.user_id, target.id FROM user_permissions up
JOIN permissions existing ON existing.id = up.permission_id
JOIN permissions target ON target.slug = 'location-view'
WHERE existing.slug = 'branch-view_all';
