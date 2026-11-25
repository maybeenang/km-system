INSERT INTO permissions (slug, description) VALUES
  ('wo-bulk_payment', 'Bulk select and update payment status on work orders list')
ON CONFLICT (slug) DO NOTHING;
--> statement-breakpoint
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
  WHERE r.name IN ('super-admin', 'owner')
  AND p.slug = 'wo-bulk_payment'
ON CONFLICT DO NOTHING;
