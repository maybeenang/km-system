-- Custom SQL migration file, put your code below! --
INSERT OR IGNORE INTO permissions (slug, description) VALUES ('wo-view_all', 'View work orders in accessible branches');
--> statement-breakpoint
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT DISTINCT rp.role_id, target.id FROM role_permissions rp
JOIN permissions existing ON existing.id = rp.permission_id
JOIN permissions target ON target.slug = 'wo-view_all'
WHERE existing.slug IN ('wo-assign', 'exp-view_all', 'wo-edit_price', 'wo-status_hutang', 'wo-status_lunas');
--> statement-breakpoint
INSERT OR IGNORE INTO user_permissions (user_id, permission_id)
SELECT DISTINCT up.user_id, target.id FROM user_permissions up
JOIN permissions existing ON existing.id = up.permission_id
JOIN permissions target ON target.slug = 'wo-view_all'
WHERE existing.slug IN ('wo-assign', 'exp-view_all', 'wo-edit_price', 'wo-status_hutang', 'wo-status_lunas');
