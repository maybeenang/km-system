import { createMiddleware } from "hono/factory";
import { PERMISSIONS } from "@bengkel/shared";
import type { AppEnv, JwtUserPayload } from "../types/env";

function isBranchAuthorized(user: JwtUserPayload, branchId: number): boolean {
  return (
    user.roleName === "super-admin" ||
    user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL) ||
    user.branchIds.includes(branchId)
  );
}

/** List/report endpoints that must always query exactly one authorized branch. */
export const requireBranchQuery = createMiddleware<AppEnv>(async (c, next) => {
  const raw = c.req.queries("branchId");
  if (!raw || raw.length !== 1 || !/^[1-9]\d*$/.test(raw[0]))
    return c.json({ error: "Pilih satu cabang yang valid" }, 400);
  const id = Number(raw[0]);
  if (!Number.isSafeInteger(id)) return c.json({ error: "Pilih satu cabang yang valid" }, 400);
  if (!isBranchAuthorized(c.get("user"), id))
    return c.json({ error: "Cabang di luar akses Anda" }, 403);
  await next();
});

/** Endpoints that allow omitting `branchId` (all accessible branches) or filtering to one authorized branch. */
export const optionalBranchQuery = createMiddleware<AppEnv>(async (c, next) => {
  const raw = c.req.queries("branchId");
  if (!raw || raw.length === 0) {
    await next();
    return;
  }
  if (raw.length !== 1 || !/^[1-9]\d*$/.test(raw[0]))
    return c.json({ error: "Pilih satu cabang yang valid" }, 400);
  const id = Number(raw[0]);
  if (!Number.isSafeInteger(id)) return c.json({ error: "Pilih satu cabang yang valid" }, 400);
  if (!isBranchAuthorized(c.get("user"), id))
    return c.json({ error: "Cabang di luar akses Anda" }, 403);
  await next();
});
