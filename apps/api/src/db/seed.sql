-- Seed Roles
INSERT OR IGNORE INTO roles (id, name, description) VALUES
  (1, 'super-admin', 'Full system access across all branches, settings, and RBAC'),
  (2, 'owner', 'Business owner with access to reports and branch operations'),
  (3, 'karyawan', 'Workshop staff / mechanic');

-- Seed Permissions
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES
  (1, 'wo.create', 'Create work order'),
  (2, 'wo.edit_price', 'Edit work order price'),
  (3, 'wo.status_hutang', 'Set work order status to HUTANG'),
  (4, 'wo.status_lunas', 'Set work order status to LUNAS'),
  (5, 'wo.delete', 'Delete work order'),
  (6, 'exp.create', 'Create expense'),
  (7, 'exp.view_all', 'View all expenses'),
  (8, 'report.view_profit', 'View profit report'),
  (9, 'branch.view_all', 'View all branches'),
  (10, 'cms.manage_access', 'Manage roles and permissions');

-- Seed Role Permissions for Owner (id = 1)
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES
  (1, 1),
  (1, 2),
  (1, 3),
  (1, 4),
  (1, 5),
  (1, 6),
  (1, 7),
  (1, 8),
  (1, 9),
  (1, 10);

-- Seed Default Branch
INSERT OR IGNORE INTO branches (id, name) VALUES
  (1, 'Cabang Pusat');

-- Seed Default Client
INSERT OR IGNORE INTO clients (id, name, phone, address) VALUES
  (1, 'Pelanggan Umum', '-', '-');

-- Seed Default Super Admin (password: password123)
INSERT OR IGNORE INTO users (id, name, username, phone, password_hash, role_id, is_active) VALUES
  (1, 'Super Admin', 'superadmin', '081234567890', '$2a$10$jCDOG0e6axWMyTcpqO6Th.AWb90UivFnfSAU9gTYlWz7KGvW8UdJy', 1, 1);

INSERT OR IGNORE INTO user_branches (user_id, branch_id) VALUES
  (1, 1);

-- Seed System Setting Keys (is_system = 1)
INSERT OR IGNORE INTO setting_keys (id, key, label, type, "group", default_value, description, is_system, is_locked) VALUES
  (1, 'base_price', 'Harga dasar pekerjaan', 'number', 'harga', '150000', 'Harga dasar default untuk pekerjaan baru', 1, 0),
  (2, 'company_name', 'Nama perusahaan', 'string', 'umum', 'KM-System', 'Nama bengkel yang tampil di aplikasi', 1, 0),
  (3, 'tracking_interval_minutes', 'Interval kirim lokasi (menit)', 'number', 'pelacakan_lokasi', '5', 'Interval pengiriman titik GPS karyawan saat check-in', 1, 0),
  (4, 'damage_types', 'Jenis kerusakan', 'json', 'pekerjaan', '["Jarum mati","Panel / LCD mati","Odometer / kalibrasi"]', 'Opsi jenis kerusakan spidometer', 1, 0),
  (5, 'expense_categories', 'Kategori pengeluaran', 'json', 'keuangan', '["BBM & transport","Sparepart","Operasional"]', 'Opsi kategori pengeluaran kas', 1, 0);
