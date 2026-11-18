-- Seed Roles (no fixed ids: dedupe on unique `name`, so UI-created roles
-- can't consume these ids and make OR IGNORE skip the seed rows)
INSERT OR IGNORE INTO roles (name, description) VALUES
  ('super-admin', 'Full system access across all branches, settings, and RBAC'),
  ('owner', 'Business owner with access to reports and branch operations'),
  ('karyawan', 'Workshop staff / mechanic');

-- Seed Permissions
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES
  (1, 'wo-create', 'Create work order (self-report own work)'),
  (2, 'wo-edit_price', 'Edit work order price'),
  (3, 'wo-status_hutang', 'Set work order status to HUTANG'),
  (4, 'wo-status_lunas', 'Set work order status to LUNAS'),
  (5, 'wo-delete', 'Delete work order'),
  (6, 'exp-create', 'Create expense'),
  (7, 'exp-view_all', 'View all expenses'),
  (8, 'report-view_profit', 'View profit report'),
  (9, 'branch-view_all', 'View all branches'),
  (10, 'cms-manage_access', 'Manage roles and permissions'),
  (11, 'wo-assign', 'Assign work orders to other employees'),
  (12, 'wo-view_price', 'View work order price');

INSERT OR IGNORE INTO permissions (slug, description)
VALUES ('wo-view_all', 'View work orders in accessible branches');
INSERT OR IGNORE INTO permissions (slug, description)
VALUES ('location-view', 'View employee locations in accessible branches');

-- Seed Role Permissions (roles resolved by name, not fixed id)
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r, permissions p
  WHERE r.name = 'super-admin'
  AND p.slug IN ('wo-create','wo-edit_price','wo-status_hutang','wo-status_lunas','wo-delete','exp-create','exp-view_all','report-view_profit','branch-view_all','cms-manage_access','wo-assign','wo-view_price','wo-view_all','location-view');

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r, permissions p
  WHERE r.name = 'owner'
  AND p.slug IN ('wo-create','wo-edit_price','wo-status_hutang','wo-status_lunas','wo-delete','exp-create','exp-view_all','report-view_profit','branch-view_all','wo-assign','wo-view_price','wo-view_all','location-view');

-- karyawan: self-report own work only
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r, permissions p
  WHERE r.name = 'karyawan' AND p.slug = 'wo-create';

-- Seed Default Branch
INSERT OR IGNORE INTO branches (id, name) VALUES
  (1, 'Cabang Pusat');

-- Seed Default Client
INSERT OR IGNORE INTO clients (id, name, phone, address) VALUES
  (1, 'Pelanggan Umum', '-', '-');

-- Seed Default Super Admin (password: password123)
INSERT OR IGNORE INTO users (id, name, username, phone, password_hash, role_id, is_active)
  SELECT 1, 'Super Admin', 'superadmin', '081234567890', '$2a$10$jCDOG0e6axWMyTcpqO6Th.AWb90UivFnfSAU9gTYlWz7KGvW8UdJy', id, 1
  FROM roles WHERE name = 'super-admin';

INSERT OR IGNORE INTO user_branches (user_id, branch_id) VALUES
  (1, 1);

-- Seed System Setting Keys (is_system = 1).
-- No fixed ids: dedupe happens on the unique `key` column, so CMS-created
-- keys can't collide with these ids (fixed ids made OR IGNORE skip rows).
INSERT OR IGNORE INTO setting_keys (key, label, type, "group", default_value, description, is_system, is_locked) VALUES
  ('base_price', 'Harga dasar pekerjaan', 'number', 'harga', '150000', 'Harga dasar default untuk pekerjaan baru (dapat dioverride per cabang)', 1, 0),
  ('company_name', 'Nama perusahaan', 'string', 'umum', 'KM-System', 'Nama bengkel yang tampil di aplikasi', 1, 0),
  ('tracking_interval_minutes', 'Interval kirim lokasi (menit)', 'number', 'pelacakan_lokasi', '5', 'Interval pengiriman titik GPS karyawan saat check-in', 1, 0),
  ('damage_types', 'Jenis kerusakan', 'json', 'pekerjaan', '["Jarum mati","Panel / LCD mati","Odometer / kalibrasi"]', 'Opsi jenis kerusakan spidometer', 1, 0),
  ('expense_categories', 'Kategori pengeluaran', 'json', 'keuangan', '["BBM & transport","Sparepart","Operasional"]', 'Opsi kategori pengeluaran kas', 1, 0);

-- Seed base_price override per branch (each branch has its own base price)
INSERT OR IGNORE INTO setting_values (setting_key_id, branch_id, value)
  SELECT id, 1, '150000' FROM setting_keys WHERE key = 'base_price'
  AND NOT EXISTS (
    SELECT 1 FROM setting_values
    WHERE setting_key_id = (SELECT id FROM setting_keys WHERE key = 'base_price')
      AND branch_id = 1
  );
