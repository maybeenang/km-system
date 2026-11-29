# km-system (bengkel-erp)

A **multi-branch automotive workshop ERP** in a pnpm workspace monorepo, with an API running on Cloudflare Workers and a modern web admin.

## Architecture

| Package | Path | Technology |
|---|---|---|
| `@bengkel/api` | `apps/api` | Cloudflare Workers + Hono + Drizzle ORM (D1) + Zod + `jose` (JWT) + bcryptjs |
| `@bengkel/web` | `apps/web` | React 19 + Vite + TypeScript + Tailwind CSS v4 + React Router v7 + TanStack Query v5 + React Hook Form + Zod |
| `@bengkel/shared` | `packages/shared` | Shared constants, RBAC permissions (`PERMISSIONS`) |

## Features (from structure and AGENTS.md)

- Role-based access control with granular permissions
- Multi-branch workshop support
- Automated deployment via GitHub Actions (`.github/workflows/deploy.yml`)

## Prerequisites

- Node.js + pnpm
- A Cloudflare account (Workers + D1)

## Installation

```bash
pnpm install
```

## Running

```bash
pnpm dev:api          # API (Wrangler dev)
pnpm dev:web          # Web frontend (Vite)
```

## Database

```bash
pnpm db:generate          # generate Drizzle client
pnpm db:migrate:local     # run migrations (local D1)
pnpm db:seed:local        # seed local data
```

## Deployment

The `.github/workflows/deploy.yml` workflow handles deployment to Cloudflare Workers.

## Agent Documentation

This repo ships AI agent guides: `AGENTS.md` and `.agents/skills/` (hono, shadcn). They document architecture, conventions, and UI composition rules for AI assisted development.

## License

Private; no license declared.
