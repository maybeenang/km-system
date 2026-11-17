import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { PERMISSIONS } from "@bengkel/shared";
import { expenses } from "../db/schema";
import { authMiddleware } from "../middlewares/auth";
import { getStorageProvider } from "../lib/storage";
import type { AppEnv } from "../types/env";

const filesRoute = new Hono<AppEnv>();

filesRoute.use("*", authMiddleware);

filesRoute.get("/*", async (c) => {
  const key = c.req.path.replace(/^.*\/api\/files\//, "");
  if (!key) return c.json({ error: "Invalid file key" }, 400);

  if (key.startsWith("expenses/")) {
    const user = c.get("user");
    const [expense] = await drizzle(c.env.DB).select({ branchId: expenses.branchId, createdBy: expenses.createdBy }).from(expenses).where(eq(expenses.receiptKey, key)).limit(1);
    if (!expense) return c.json({ error: "File not found" }, 404);
    const canViewAll = user.roleName === "super-admin" || user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
    if ((!canViewAll && !user.branchIds.includes(expense.branchId)) ||
      (user.roleName !== "super-admin" && !user.permissions.includes(PERMISSIONS.EXP_VIEW_ALL) && expense.createdBy !== Number(user.sub))) {
      return c.json({ error: "Forbidden" }, 403);
    }
  }

  const storage = getStorageProvider(c.env);
  const file = await storage.get(key);
  if (!file) return c.json({ error: "File not found" }, 404);

  return new Response(file.data, {
    headers: {
      "content-type": file.mimeType,
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
});

export default filesRoute;
