import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@bengkel/shared";
import type { AppEnv, JwtUserPayload } from "../types/env";
import { requireBranchQuery, optionalBranchQuery } from "./branch-query";

function appFor(overrides: Partial<JwtUserPayload>, middleware = requireBranchQuery) {
  const app = new Hono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("user", { sub: "1", id: 1, username: "test", name: "Test", roleId: 1, roleName: "owner", phone: null, permissions: [], branchIds: [1], tokenVersion: 0, ...overrides } as JwtUserPayload);
    await next();
  });
  app.get("/", middleware, (c) => c.json({ ok: true }));
  return app;
}

describe("single-branch query guard", () => {
  it("requires exactly one safe positive integer", async () => {
    const app = appFor({});
    for (const query of ["", "?branchId=0", "?branchId=1&branchId=2", "?branchId=1.5", "?branchId=9007199254740992"])
      expect((await app.request(`/${query}`)).status).toBe(400);
    expect((await app.request("/?branchId=1")).status).toBe(200);
  });
  it("rejects other branches except for an authorized all-branch role", async () => {
    expect((await appFor({}).request("/?branchId=2")).status).toBe(403);
    expect((await appFor({ branchIds: [] }).request("/?branchId=1")).status).toBe(403);
    expect((await appFor({ permissions: [PERMISSIONS.BRANCH_VIEW_ALL] }).request("/?branchId=2")).status).toBe(200);
    expect((await appFor({ roleName: "super-admin", branchIds: [] }).request("/?branchId=2")).status).toBe(200);
  });
});

describe("optional branch query guard", () => {
  it("allows omitted branchId while still validating and scoping explicit branchId", async () => {
    const app = appFor({}, optionalBranchQuery);
    expect((await app.request("/")).status).toBe(200);
    expect((await app.request("/?branchId=1")).status).toBe(200);
    for (const query of ["?branchId=0", "?branchId=1&branchId=2", "?branchId=abc"])
      expect((await app.request(`/${query}`)).status).toBe(400);
    expect((await app.request("/?branchId=2")).status).toBe(403);
    expect((await appFor({ permissions: [PERMISSIONS.BRANCH_VIEW_ALL] }, optionalBranchQuery).request("/?branchId=2")).status).toBe(200);
  });
});
