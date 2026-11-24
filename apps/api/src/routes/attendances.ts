import { Hono } from "hono";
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
  const db = c.get("db");
  const active = await getActiveAttendance(db, Number(user.sub));
  return c.json({ data: active });
});

attendancesRoute.post("/check-in", async (c) => {
  const user = c.get("user");
  if (!user.branchIds.length)
    return c.json({ error: "Belum ada cabang untuk check-in" }, 400);
  const db = c.get("db");

  const res = await checkInUser(db, Number(user.sub), [
    ...new Set(user.branchIds),
  ]);
  if (res.conflict) return c.json({ error: "Sudah check-in" }, 409);
  return c.json({ data: res.data }, 201);
});

attendancesRoute.post("/pause", async (c) => {
  const user = c.get("user");
  const db = c.get("db");

  const updated = await togglePauseUser(db, Number(user.sub));
  if (!updated) return c.json({ error: "Belum check-in" }, 400);
  return c.json({ data: updated });
});

attendancesRoute.post("/check-out", async (c) => {
  const user = c.get("user");
  const db = c.get("db");

  const updated = await checkOutUser(db, Number(user.sub));
  if (!updated) return c.json({ error: "Belum check-in" }, 400);
  return c.json({ data: updated });
});

export default attendancesRoute;
