-- Seed Roles (idempotent on unique `name`)
INSERT INTO roles (name, description) VALUES
  ('super-admin', 'Full system access across all branches, settings, and RBAC'),
  ('owner', 'Business owner with access to reports and branch operations'),
  ('karyawan', 'Workshop staff / mechanic'),
  ('system-automatic-closing', 'System identity for automatic monthly closings')
ON CONFLICT (name) DO NOTHING;

-- Seed Permissions
INSERT INTO permissions (slug, description) VALUES
  ('wo-create', 'Create work order (self-report own work)'),
  ('wo-edit_price', 'Edit work order price'),
  ('wo-status_hutang', 'Set work order status to HUTANG'),
  ('wo-status_lunas', 'Set work order status to LUNAS'),
  ('wo-delete', 'Delete work order'),
  ('exp-create', 'Create expense'),
  ('exp-view_all', 'View all expenses'),
  ('report-view_profit', 'View profit report'),
  ('branch-view_all', 'View all branches'),
  ('cms-manage_access', 'Manage roles and permissions'),
  ('wo-assign', 'Assign work orders to other employees'),
  ('wo-view_price', 'View work order price'),
  ('wo-view_all', 'View work orders in accessible branches'),
  ('wo-bulk_payment', 'Bulk select and update payment status on work orders list'),
  ('location-view', 'View employee locations in accessible branches')
ON CONFLICT (slug) DO NOTHING;

-- Seed Role Permissions (roles resolved by name, not fixed id)
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
  WHERE r.name = 'super-admin'
  AND p.slug IN ('wo-create','wo-edit_price','wo-status_hutang','wo-status_lunas','wo-bulk_payment','wo-delete','exp-create','exp-view_all','report-view_profit','branch-view_all','cms-manage_access','wo-assign','wo-view_price','wo-view_all','location-view')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
  WHERE r.name = 'owner'
  AND p.slug IN ('wo-create','wo-edit_price','wo-status_hutang','wo-status_lunas','wo-bulk_payment','wo-delete','exp-create','exp-view_all','report-view_profit','branch-view_all','wo-assign','wo-view_price','wo-view_all','location-view')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
  WHERE r.name = 'karyawan' AND p.slug = 'wo-create'
ON CONFLICT DO NOTHING;

-- Seed Default Branch
INSERT INTO branches (id, name) VALUES
  (1, 'Cabang Pusat')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('branches', 'id'), COALESCE((SELECT MAX(id) FROM branches), 1), true);

-- Seed Default Super Admin (password: password123) and System Automatic Closing identity
INSERT INTO users (name, username, phone, password_hash, role_id, is_active)
  SELECT 'Super Admin', 'superadmin', '081234567890', '$2a$10$jCDOG0e6axWMyTcpqO6Th.AWb90UivFnfSAU9gTYlWz7KGvW8UdJy', id, true
  FROM roles WHERE name = 'super-admin'
ON CONFLICT (username) DO NOTHING;

INSERT INTO users (name, username, password_hash, role_id, is_active)
  SELECT 'Tutup buku otomatis', '__system_automatic_closing__', '!disabled', id, false
  FROM roles WHERE name = 'system-automatic-closing'
ON CONFLICT (username) DO NOTHING;

INSERT INTO user_branches (user_id, branch_id)
  SELECT id, 1 FROM users WHERE username = 'superadmin'
ON CONFLICT DO NOTHING;

-- Seed System Setting Keys (is_system = true).
INSERT INTO setting_keys (key, label, type, "group", default_value, description, is_system, is_locked) VALUES
  ('base_price', 'Harga dasar pekerjaan', 'number', 'harga', '200000', 'Harga dasar default untuk pekerjaan baru (dapat dioverride per cabang)', true, false),
  ('company_name', 'Nama perusahaan', 'string', 'umum', 'KM-System', 'Nama bengkel yang tampil di aplikasi', true, false),
  ('tracking_interval_minutes', 'Interval kirim lokasi (menit)', 'number', 'pelacakan_lokasi', '5', 'Interval pengiriman titik GPS karyawan saat check-in', true, false),
  ('damage_types', 'Jenis kerusakan', 'json', 'pekerjaan', '["Jarum mati","Panel / LCD mati","Odometer / kalibrasi"]', 'Opsi jenis kerusakan spidometer', true, false),
  ('expense_categories', 'Kategori pengeluaran', 'json', 'keuangan', '["BBM & transport","Sparepart","Operasional"]', 'Opsi kategori pengeluaran kas', true, false)
ON CONFLICT (key) DO NOTHING;

INSERT INTO automatic_closing_config (id, start_period)
  VALUES (1, to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM'))
ON CONFLICT (id) DO NOTHING;
