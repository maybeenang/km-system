import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { authMiddleware } from "../middlewares/auth";
import {
  checkInUser,
  checkOutUser,
  getActiveAttendance,
  togglePauseUser,
} from "../services/attendance-service";
import type { AppEnv } from "../types/env";

const attendancesRoute = new Hono<AppEnv>();

attendancesRoute.use("*", authMiddleware);

attendancesRoute.get("/me", async (c) => {
  const user = c.get("user");
  const db = drizzle(c.env.DB);
  const active = await getActiveAttendance(db, Number(user.sub));
  return c.json({ data: active });
});

attendancesRoute.post(
  "/check-in",
  zValidator("json", z.object({ branchId: z.number().int().positive() })),
  async (c) => {
    const { branchId } = c.req.valid("json");
    const user = c.get("user");
    const db = drizzle(c.env.DB);

    const res = await checkInUser(db, Number(user.sub), branchId);
    if (res.conflict) return c.json({ error: "Sudah check-in" }, 409);
    return c.json({ data: res.data }, 201);
  }
);

attendancesRoute.post("/pause", async (c) => {
  const user = c.get("user");
  const db = drizzle(c.env.DB);

  const updated = await togglePauseUser(db, Number(user.sub));
  if (!updated) return c.json({ error: "Belum check-in" }, 400);
  return c.json({ data: updated });
});

attendancesRoute.post("/check-out", async (c) => {
  const user = c.get("user");
  const db = drizzle(c.env.DB);

  const updated = await checkOutUser(db, Number(user.sub));
  if (!updated) return c.json({ error: "Belum check-in" }, 400);
  return c.json({ data: updated });
});

export default attendancesRoute;
