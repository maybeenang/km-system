import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import {
  locationInputSchema,
  paginationQuerySchema,
  PERMISSIONS,
} from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { requireBranchQuery } from "../middlewares/branch-query";
import {
  listEmployeeLocations,
  listLocationHistory,
  recordLocation,
} from "../services/location-service";
import type { AppEnv, JwtUserPayload } from "../types/env";

const locationsRoute = new Hono<AppEnv>();
const locationQuerySchema = paginationQuerySchema.extend({
  branchId: z.coerce.number().int().positive(),
});
function scope(user: JwtUserPayload) {
  return {
    canViewAll:
      user.roleName === "super-admin" ||
      user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL),
    userBranchIds: user.branchIds,
  };
}
locationsRoute.use("*", authMiddleware);

locationsRoute.post("/", zValidator("json", locationInputSchema), async (c) => {
  const { lat, lng } = c.req.valid("json");
  const created = await recordLocation(
    drizzle(c.env.DB),
    Number(c.get("user").sub),
    lat,
    lng,
  );
  if (!created)
    return c.json(
      { error: "Tracking hanya aktif saat status CHECKED_IN" },
      400,
    );
  return c.json({ data: created }, 201);
});

locationsRoute.get(
  "/",
  requirePermission(PERMISSIONS.LOCATION_VIEW),
  requireBranchQuery,
  zValidator("query", locationQuerySchema),
  async (c) => {
    return c.json(
      await listEmployeeLocations(drizzle(c.env.DB), {
        ...scope(c.get("user")),
        ...c.req.valid("query"),
      }),
    );
  },
);

locationsRoute.get(
  "/users/:id/history",
  requirePermission(PERMISSIONS.LOCATION_VIEW),
  requireBranchQuery,
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  zValidator("query", locationQuerySchema.extend({ date: z.string().date() })),
  async (c) => {
    const { date, ...query } = c.req.valid("query");
    return c.json(
      await listLocationHistory(
        drizzle(c.env.DB),
        c.req.valid("param").id,
        date,
        { ...scope(c.get("user")), ...query },
      ),
    );
  },
);

export default locationsRoute;
