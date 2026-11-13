import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { PERMISSIONS } from "@bengkel/shared";
import { authMiddleware } from "../middlewares/auth";
import { listActiveLocations, recordLocation } from "../services/location-service";
import type { AppEnv } from "../types/env";

const locationsRoute = new Hono<AppEnv>();

locationsRoute.use("*", authMiddleware);

locationsRoute.post(
  "/",
  zValidator(
    "json",
    z.object({
      lat: z.string().min(1),
      lng: z.string().min(1),
    })
  ),
  async (c) => {
    const { lat, lng } = c.req.valid("json");
    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const created = await recordLocation(db, Number(user.sub), lat, lng);
    if (!created) {
      return c.json(
        { error: "Tracking hanya aktif saat status CHECKED_IN" },
        400
      );
    }

    return c.json({ data: created }, 201);
  }
);

locationsRoute.get("/", async (c) => {
  const user = c.get("user");
  const db = drizzle(c.env.DB);

  const canViewAll =
    user.roleName === "super-admin" ||
    user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);

  return c.json({
    data: await listActiveLocations(db, {
      canViewAll,
      userBranchIds: user.branchIds,
    }),
  });
});

export default locationsRoute;
