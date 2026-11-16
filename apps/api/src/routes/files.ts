import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { authMiddleware } from "../middlewares/auth";
import { getStorageProvider } from "../lib/storage";
import type { AppEnv } from "../types/env";

const filesRoute = new Hono<AppEnv>();

filesRoute.use("*", authMiddleware);

filesRoute.get("/*", async (c) => {
  const key = c.req.path.replace(/^.*\/api\/files\//, "");
  if (!key) return c.json({ error: "Invalid file key" }, 400);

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
