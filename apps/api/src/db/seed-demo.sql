-- Local demo data for the last 90 days. Run seed.sql first.
-- Fixed high IDs make this file safe to run repeatedly without duplicating rows.

INSERT OR IGNORE INTO branches (id, name, created_at) VALUES
  (101, 'Cabang Selatan', datetime('now', '-120 days')),
  (102, 'Cabang Timur', datetime('now', '-120 days'));

INSERT OR IGNORE INTO clients (id, name, showroom_name, phone, address, created_at) VALUES
  (9001, 'Budi Santoso', 'Mitra Motor', '081290000001', 'Jakarta Selatan', datetime('now', '-120 days')),
  (9002, 'Siti Rahma', 'Sinar Jaya Mobil', '081290000002', 'Depok', datetime('now', '-120 days')),
  (9003, 'Andi Pratama', NULL, '081290000003', 'Bekasi', datetime('now', '-120 days')),
  (9004, 'Rina Wulandari', 'Prima Auto', '081290000004', 'Tangerang', datetime('now', '-120 days')),
  (9005, 'Dedi Kurniawan', NULL, '081290000005', 'Jakarta Timur', datetime('now', '-120 days')),
  (9006, 'Nina Kartika', 'Berkah Jaya Motor', '081290000006', 'Bogor', datetime('now', '-120 days')),
  (9007, 'Agus Setiawan', NULL, '081290000007', 'Jakarta Pusat', datetime('now', '-120 days')),
  (9008, 'Lina Marlina', 'Sentosa Auto', '081290000008', 'Cibubur', datetime('now', '-120 days')),
  (9009, 'Fajar Nugroho', NULL, '081290000009', 'Cikarang', datetime('now', '-120 days')),
  (9010, 'Dewi Lestari', 'Maju Jaya Mobil', '081290000010', 'Jakarta Barat', datetime('now', '-120 days')),
  (9011, 'Hendra Wijaya', NULL, '081290000011', 'Serpong', datetime('now', '-120 days')),
  (9012, 'Wulan Sari', 'Wulan Motor', '081290000012', 'Cileungsi', datetime('now', '-120 days'));

-- Demo accounts use the default local password: password123.
WITH demo_users(id, name, username, phone) AS (VALUES
  (9001, 'Rizky Saputra', 'demo_rizky', '081291000001'),
  (9002, 'Maya Putri', 'demo_maya', '081291000002'),
  (9003, 'Dimas Prakoso', 'demo_dimas', '081291000003'),
  (9004, 'Nadia Aulia', 'demo_nadia', '081291000004'),
  (9005, 'Bayu Ramadhan', 'demo_bayu', '081291000005'),
  (9006, 'Ayu Permata', 'demo_ayu', '081291000006')
)
INSERT OR IGNORE INTO users (id, name, username, phone, password_hash, role_id, is_active, created_at)
SELECT d.id, d.name, d.username, d.phone,
  '$2a$10$jCDOG0e6axWMyTcpqO6Th.AWb90UivFnfSAU9gTYlWz7KGvW8UdJy',
  r.id, 1, datetime('now', '-120 days')
FROM demo_users d CROSS JOIN roles r WHERE r.name = 'karyawan';

INSERT OR IGNORE INTO user_branches (user_id, branch_id) VALUES
  (9001, 1), (9002, 1),
  (9003, 101), (9004, 101),
  (9005, 102), (9006, 102);

-- 90 work orders, oldest first; the last 12 remain in active/rejected states.
WITH RECURSIVE seq(n) AS (
  SELECT 0 UNION ALL SELECT n + 1 FROM seq WHERE n < 89
)
INSERT OR IGNORE INTO work_orders (
  id, branch_id, client_id, created_by, assigned_to, plate_number,
  vehicle_info, description, total_amount, payment_status, work_status,
  reject_reason, completed_at, created_at, updated_at
)
SELECT
  900001 + n,
  CASE n % 3 WHEN 0 THEN 1 WHEN 1 THEN 101 ELSE 102 END,
  9001 + (n % 12),
  (SELECT id FROM users WHERE username = 'superadmin'),
  9001 + (n % 3) * 2 + ((n / 3) % 2),
  printf('B %04d %s', 1100 + n, CASE n % 4 WHEN 0 THEN 'ABC' WHEN 1 THEN 'DEF' WHEN 2 THEN 'GHI' ELSE 'JKL' END),
  CASE n % 6 WHEN 0 THEN 'Toyota Avanza' WHEN 1 THEN 'Honda Brio' WHEN 2 THEN 'Suzuki Ertiga' WHEN 3 THEN 'Mitsubishi Xpander' WHEN 4 THEN 'Toyota Innova' ELSE 'Daihatsu Sigra' END,
  CASE n % 5 WHEN 0 THEN 'Jarum spidometer mati' WHEN 1 THEN 'Panel LCD redup' WHEN 2 THEN 'Odometer tidak akurat' WHEN 3 THEN 'Lampu indikator mati' ELSE 'Kalibrasi spidometer' END,
  125000 + (n % 7) * 25000,
  CASE WHEN n >= 78 THEN 'NA' WHEN n % 10 < 6 THEN 'LUNAS' WHEN n % 10 < 9 THEN 'HUTANG' ELSE 'NA' END,
  CASE WHEN n < 78 THEN 'DONE' WHEN n % 3 = 0 THEN 'DOING' WHEN n % 3 = 1 THEN 'PENDING' ELSE 'REJECTED' END,
  CASE WHEN n >= 78 AND n % 3 = 2 THEN 'Jadwal bentrok dengan pekerjaan lain' ELSE NULL END,
  CASE WHEN n < 78 THEN datetime(date('now', '+7 hours'), '-89 days', '+' || n || ' days', '+6 hours') ELSE NULL END,
  datetime(date('now', '+7 hours'), '-89 days', '+' || n || ' days', '+2 hours'),
  datetime(date('now', '+7 hours'), '-89 days', '+' || n || ' days', CASE WHEN n < 78 THEN '+6 hours' ELSE '+3 hours' END)
FROM seq;

-- Paid work orders appear in the cash ledger as income.
INSERT OR IGNORE INTO expenses (
  id, branch_id, created_by, work_order_id, type, title, amount, notes, created_at
)
SELECT
  920001 + (id - 900001), branch_id, (SELECT id FROM users WHERE username = 'superadmin'), id, 'INCOME',
  'Pembayaran pekerjaan ' || plate_number, total_amount,
  'Pembayaran lunas', completed_at
FROM work_orders
WHERE id BETWEEN 900001 AND 900090 AND payment_status = 'LUNAS';

-- 45 cash expenses spread evenly over the same period.
WITH RECURSIVE seq(n) AS (
  SELECT 0 UNION ALL SELECT n + 1 FROM seq WHERE n < 44
)
INSERT OR IGNORE INTO expenses (
  id, branch_id, created_by, type, title, amount, notes, created_at
)
SELECT
  910001 + n,
  CASE n % 3 WHEN 0 THEN 1 WHEN 1 THEN 101 ELSE 102 END,
  (SELECT id FROM users WHERE username = 'superadmin'), 'EXPENSE',
  CASE n % 5 WHEN 0 THEN 'Beli BBM operasional' WHEN 1 THEN 'Suku cadang kecil' WHEN 2 THEN 'Peralatan bengkel' WHEN 3 THEN 'Biaya listrik' ELSE 'Konsumsi tim' END,
  35000 + (n % 9) * 18000,
  'Catatan pengeluaran demo',
  datetime(date('now', '+7 hours'), '-88 days', '+' || (n * 2) || ' days', '+4 hours')
FROM seq;

-- Checked-out attendance for six employees over the last 12 days.
WITH RECURSIVE seq(n) AS (
  SELECT 0 UNION ALL SELECT n + 1 FROM seq WHERE n < 11
)
INSERT OR IGNORE INTO attendances (
  id, user_id, branch_id, status, checked_in_at, checked_out_at
)
SELECT
  930001 + (u.id - 9001) * 12 + n,
  u.id,
  CASE WHEN u.id IN (9001, 9002) THEN 1 WHEN u.id IN (9003, 9004) THEN 101 ELSE 102 END,
  'CHECKED_OUT',
  datetime(date('now', '+7 hours'), '-12 days', '+' || n || ' days', '+2 hours'),
  datetime(date('now', '+7 hours'), '-12 days', '+' || n || ' days', '+10 hours')
FROM seq CROSS JOIN users u
WHERE u.id BETWEEN 9001 AND 9006;

-- Two currently active employees make the location view useful.
INSERT OR IGNORE INTO attendances (id, user_id, branch_id, status, checked_in_at) VALUES
  (930101, 9001, 1, 'CHECKED_IN', datetime('now', '-2 hours')),
  (930102, 9003, 101, 'PAUSED', datetime('now', '-2 hours'));

INSERT OR IGNORE INTO location_logs (
  id, user_id, attendance_id, lat, lng, recorded_at
)
SELECT
  940001 + (id - 930001), user_id, id,
  CASE branch_id WHEN 1 THEN '-6.2088' WHEN 101 THEN '-6.2615' ELSE '-6.2250' END,
  CASE branch_id WHEN 1 THEN '106.8456' WHEN 101 THEN '106.8106' ELSE '106.8850' END,
  CASE WHEN status = 'CHECKED_OUT' THEN datetime(checked_in_at, '+3 hours') ELSE datetime('now', '-20 minutes') END
FROM attendances
WHERE id BETWEEN 930001 AND 930102;

-- Audit history for work orders and manually recorded expenses.
INSERT OR IGNORE INTO audit_logs (id, user_id, action, entity, entity_id, payload, created_at)
SELECT 950001 + (id - 900001), (SELECT id FROM users WHERE username = 'superadmin'), 'CREATE', 'work_orders', id,
  json_object('branchId', branch_id, 'clientId', client_id, 'workStatus', 'PENDING'), created_at
FROM work_orders WHERE id BETWEEN 900001 AND 900090;

INSERT OR IGNORE INTO audit_logs (id, user_id, action, entity, entity_id, payload, created_at)
SELECT 951001 + (id - 900001), assigned_to, 'UPDATE', 'work_orders', id,
  json_object('workStatus', 'DONE', 'totalAmount', total_amount), completed_at
FROM work_orders WHERE id BETWEEN 900001 AND 900090 AND work_status = 'DONE';

INSERT OR IGNORE INTO audit_logs (id, user_id, action, entity, entity_id, payload, created_at)
SELECT 952001 + (id - 910001), created_by, 'CREATE', 'expenses', id,
  json_object('title', title, 'amount', amount, 'type', type), created_at
FROM expenses WHERE id BETWEEN 910001 AND 910045;
