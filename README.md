# km-system (bengkel-erp)

**Multi-branch automotive workshop ERP** — monorepo pnpm workspaces untuk sistem ERP bengkel mobil multi-cabang, dengan API di Cloudflare Workers dan web admin modern.

## Arsitektur

| Paket | Path | Teknologi |
|---|---|---|
| `@bengkel/api` | `apps/api` | Cloudflare Workers + Hono + Drizzle ORM (D1) + Zod + `jose` (JWT) + bcryptjs |
| `@bengkel/web` | `apps/web` | React 19 + Vite + TypeScript + Tailwind CSS v4 + React Router v7 + TanStack Query v5 + React Hook Form + Zod |
| `@bengkel/shared` | `packages/shared` | Konstanta bersama, permission RBAC (`PERMISSIONS`) |

## Fitur (dari struktur & panduan AGENTS.md)

- RBAC (role-based access control) dengan permission granular
- Multi-branch (multi-cabang bengkel)
- Deployment otomatis via GitHub Actions (`.github/workflows/deploy.yml`)

## Prasyarat

- Node.js + pnpm
- Akun Cloudflare (Workers + D1)

## Instalasi

```bash
pnpm install
```

## Menjalankan

```bash
pnpm dev:api          # API (Wrangler dev)
pnpm dev:web          # Web frontend (Vite)
```

## Database

```bash
pnpm db:generate          # generate Drizzle client
pnpm db:migrate:local     # migrasi (lokal D1)
pnpm db:seed:local        # seed data lokal
```

## Deployment

Workflow `.github/workflows/deploy.yml` menangani deploy ke Cloudflare Workers.

## Dokumentasi Agent

Repo ini menyertakan panduan AI-agent: `AGENTS.md` dan `.agents/skills/` (hono, shadcn) — berguna untuk pengembangan berbantuan AI (Arsitektur, konvensi, dan aturan komposisi UI terdokumentasi di sana).

## Lisensi

Private — tidak ada lisensi yang dideklarasikan.
