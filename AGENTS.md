# AGENTS.md — bengkel-erp

## Project Overview

`bengkel-erp` is a multi-branch automotive workshop ERP monorepo (pnpm workspaces):
- `apps/api` (`@bengkel/api`): Cloudflare Workers + Hono + Drizzle ORM (D1) + Zod + `jose` + `bcryptjs`
- `apps/web` (`@bengkel/web`): React 19 + Vite + TypeScript + Tailwind CSS v4 + React Router v7 + TanStack Query v5 + React Hook Form + Zod
- `packages/shared` (`@bengkel/shared`): Shared constants, RBAC permissions (`PERMISSIONS`), and Zod schemas/types

## Personality & Communication

- Direct, concise, technical, no filler or unnecessary pleasantries.
- Use clear file paths when referring to files.
- Ask before making destructive changes or altering database schemas in breaking ways.
- Do not suggest next steps unless explicitly asked by the user.

## Development Rules

### General
- Read `PROGRESS.md` at the start of a session for current project state, and update `PROGRESS.md` whenever major features, schemas, or endpoints are added/changed, and after every `git commit`.
- **Never run dev servers (`pnpm dev*`) or builds (`pnpm build`, `vite build`) — the user runs those themselves.** Verify changes with typecheck only (`tsc --noEmit`).
- Keep changes consistent with existing structure, naming, and patterns.
- Share types, permission slugs, and validation schemas via `@bengkel/shared` whenever used by both `api` and `web`.
- Run typecheck (`tsc --noEmit`) after changes to verify no type errors.

### API (`apps/api`)
- Use `createFactory<AppEnv>()` or typed `Hono<AppEnv>` with `Bindings` (`DB`, `JWT_SECRET`) and `Variables` (`user`).
- Validate all inputs with `@hono/zod-validator` (`zValidator`).
- Use cursor-based pagination (`paginationQuerySchema` + `buildPaginatedResponse` from `@bengkel/shared`) on all list endpoints for TanStack Query `useInfiniteQuery` compatibility (`{ data, nextCursor, hasMore }`).
- Protect routes with `authMiddleware` and `requirePermission(...)` from `@bengkel/shared`.
- Scope branch-level data queries to `user.branchIds` unless the user has `branch.view_all`.
- Record significant mutations (WO, expenses, access changes) to `audit_logs`.
- Always update `apps/api/api.http` whenever backend endpoints are added or changed.
- Use Hono CLI (`npx hono routes`, `npx hono request`, `npx hono batch`) to inspect and test endpoints without starting a dev server when possible.

### Database (`apps/api/src/db`)
- Schema lives in `apps/api/src/db/schema.ts` (Drizzle SQLite/D1).
- After schema changes, generate migrations with `pnpm db:generate` and apply locally with `pnpm db:migrate:local`.
- Keep `apps/api/src/db/seed.sql` idempotent (`INSERT OR IGNORE`).

### Web (`apps/web`)
- Use TanStack Query for server state, Zustand for client/auth state, and React Hook Form + Zod for forms.
- Debounce every search with the installed `debounce-fn` library before filtering data or issuing a query; keep the text input responsive.
- Store active list filters and search text in URL query parameters so refresh and browser navigation restore the same view.
- Gate UI actions/routes using `PERMISSIONS` from `@bengkel/shared`.
- Before building any UI page or component, always inspect the relevant design image(s) in `designs/` first as a visual reference (strictly reference only, not literal/actual system data or flow), then adapt it to the actual API and requirements using Tailwind CSS, `cn()`, and shadcn/ui.
- Never use string interpolation/template literals in `className`; always use `cn()`.
- Use `kebab-case` for all file names in `apps/web/src/`.
- Use `FormField` (`apps/web/src/components/ui/form-field.tsx`, wrapping `Controller` + shadcn `Field`) for all forms.
- Edit base shadcn components in `apps/web/src/components/ui/` directly for uniform styling instead of overriding `className` per page.
- Prefer shadcn components (e.g., `Alert` for errors/notices, `NativeSelect` for selects) over manual `<div>` wrappers, and always tune every newly added shadcn component to match the app's design tokens and proportions.
- Keep view/page files clean from business logic and direct HTTP calls; put all API requests in `apps/web/src/services/` (`*-service.ts`) and TanStack Query hooks (`useQuery`, `useInfiniteQuery`, `useMutation` with `useQueryClient()`) in `apps/web/src/hooks/` (`use-*.ts`).
- Split form sheets/dialogs into feature components under `apps/web/src/components/<feature>/` so page files stay focused on layout and composition.
