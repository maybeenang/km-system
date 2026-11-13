# PROGRESS.md — bengkel-erp

Ringkasan progres pengembangan untuk handoff antar session.

## 1. Setup & Rules
- `AGENTS.md`: aturan komunikasi, arsitektur monorepo (`apps/api`, `apps/web`, `packages/shared`), konvensi Hono, Drizzle, dan Zod.
- `.agents/skills/hono`: skill Hono terpasang lokal untuk project ini.

## 2. Database (`apps/api/src/db/`)
Schema di `apps/api/src/db/schema.ts` sudah di-refine dan di-migrate ke D1 lokal (`0002_married_mulholland_black.sql`):
- `branches`: `id`, `name`, `createdAt`
- `clients`: `id`, `name`, `showroomName` (nullable), `phone`, `address`, `createdAt`
- `roles`: `super-admin`, `owner`, `karyawan`
- `permissions` & `role_permissions`: RBAC berbasis role
- `user_permissions`: direct permission per user (additive terhadap `role_permissions`)
- `users`: tambah kolom `phone` (nullable)
- `user_branches`: mapping user ke cabang
- `work_orders`: `assignedTo`, `closingId`, `paymentStatus` (`NA | HUTANG | LUNAS`), `workStatus` (`ASSIGNED | DOING | REJECTED | DONE`)
- `expenses`: `type` (`INCOME | EXPENSE`), `workOrderId`, `closingId`
- `setting_keys` & `setting_values`: CMS settings (`isSystem`, `isLocked`, global + override per `branchId`)
- `monthly_closings`: arsip tutup buku bulanan per cabang
- `attendances` & `location_logs`: absensi (`CHECKED_IN | PAUSED | CHECKED_OUT`) & tracking GPS real-time
- `audit_logs`: log aktivitas permanen

Seed (`apps/api/src/db/seed.sql`) sudah dijalankan ke D1 lokal:
- Default branch: `Cabang Pusat` (`id: 1`)
- Default client: `Pelanggan Umum` (`id: 1`)
- Default user: `username: "superadmin"`, `password: "password123"` (role `super-admin`, branch `1`)
- System setting keys (`is_system = 1`): `base_price`, `company_name`, `tracking_interval_minutes`, `damage_types`, `expense_categories`

## 3. REST API (`apps/api/src/`)
- `apps/api/src/types/env.ts`: `AppEnv`, `Bindings`, `Variables`, `JwtUserPayload`
- `apps/api/src/middlewares/auth.ts`:
  - `authMiddleware`: verifikasi `Authorization: Bearer <token>` via `jose`
  - `requirePermission(slug)`: cek permission dari `c.get("user").permissions`
- `apps/api/src/routes/auth.ts`:
  - `POST /api/auth/login`: validasi Zod, cek `isActive` + `bcryptjs`, gabung `role_permissions ∪ user_permissions`, load `user_branches`, sign JWT `HS256` (7 hari)
  - `GET /api/auth/me`: protected, return `user` dari JWT
- `apps/api/src/routes/branches.ts`: `GET/POST/PATCH/DELETE /api/branches` (scoped ke `user.branchIds` kecuali punya `branch.view_all`)
- `apps/api/src/routes/clients.ts`: `GET/POST/PATCH/DELETE /api/clients` (support `?q=` search)
- `apps/api/src/routes/rbac.ts`: `GET /api/rbac/roles`, `GET /api/rbac/permissions`, `PUT /api/rbac/roles/:id/permissions`
- `apps/api/src/routes/users.ts`: `GET/POST/PATCH /api/users` (assign `roleId`, `branchIds`, `permissionIds` direct)
- `apps/api/src/routes/settings.ts`: `GET /api/settings`, `GET /api/settings/:key`, `POST /api/settings/keys`, `PUT /api/settings/values` (global + override `branchId`, auto-parse `json`/`boolean`/`number`)
- `apps/api/src/routes/work-orders.ts`: `GET/POST/PATCH/DELETE /api/work-orders` (auto-sync `INCOME` ke `expenses` saat `LUNAS`, audit log)
- `apps/api/src/routes/expenses.ts`: `GET/POST /api/expenses`, `GET /api/expenses/profit` (audit log)
- `apps/api/src/routes/attendances.ts`: `GET /api/attendances/me`, `POST /api/attendances/check-in|pause|check-out`
- `apps/api/src/routes/locations.ts`: `POST /api/locations`, `GET /api/locations`
- `apps/api/src/routes/closings.ts`: `GET/POST /api/closings` (tutup buku bulanan)
- `apps/api/src/services/*`: seluruh business logic backend dipisahkan dari `routes/` ke `services/`
- `apps/api/src/lib/audit.ts`: helper `logAudit` ke `audit_logs`
- `apps/api/src/index.ts`: mount semua route di atas
- `apps/api/api.http`: file REST Client untuk test semua endpoint
- Unit test & coverage (`pnpm --filter @bengkel/api test`): **28 passed (28)**

## 4. Frontend (`apps/web/`)
- **Auth & API**: `axios` (`apps/web/src/lib/api.ts`) dengan `withCredentials: true`, `accessToken` di RAM via Zustand (`apps/web/src/stores/auth-store.ts`), `refreshToken` di `HttpOnly` cookie, auto-refresh on `401`.
- **UI System**: shadcn/ui (`button`, `input`, `label`, `field`, `drawer`, `native-select`, `alert`, `tabs`) + komponen reusable (`FormField`, `BottomSheet`, `PageHeader`, `SurfaceCard`, `InfoRow`, `SettingsMenuItem`), font `@fontsource-variable/plus-jakarta-sans`.
- **Arsitektur**:
  - `apps/web/src/services/`: `auth-service.ts`, `settings-service.ts`, `branch-service.ts`, `user-service.ts`
  - `apps/web/src/hooks/`: `use-settings.ts`, `use-branches.ts`, `use-users.ts` (pakai `useQueryClient()`)
  - `apps/web/src/components/<feature>/`: form sheet terpisah (`CreateKeySheet`, `EditValueSheet`, `CreateBranchSheet`, `EditBranchSheet`, `CreateUserSheet`, `EditUserSheet`)
- **Halaman Selesai**:
  - `/login` (`login-page.tsx`)
  - `/profile` (`profile-page.tsx`)
  - `/settings` (`settings-page.tsx`)
  - `/settings/cms` (`cms-page.tsx` — `?tab=all|single|list`, dynamic input sesuai tipe)
  - `/settings/branches` (`branches-page.tsx` — infinite scroll CRUD)
  - `/settings/users` (`users-page.tsx` — infinite scroll CRUD + role/branches/direct permissions)
  - `/settings/roles` (`roles-page.tsx` — list role, tambah role, atur permission pakai `Switch`)
  - `/settings/permissions` (`permissions-page.tsx` — daftar permission per modul)
  - `/settings/audit-logs` (`audit-logs-page.tsx` — filter rentang tanggal, infinite scroll, detail payload)

## 5. Next Step
- **Frontend Operasional (`apps/web`)**: Bottom Navigation, Dashboard (`/`) + Chart, Work Orders (`/work-orders`), Clients (`/clients`), Expenses (`/expenses`), Check-in/Tracking, Tutup Buku (`/closings`).
