import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, desc, eq, like, lt, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import {
  PERMISSIONS,
  paginationQuerySchema,
  buildPaginatedResponse,
} from "@bengkel/shared";
import { clients } from "../db/schema";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import { logAudit } from "../lib/audit";
import type { AppEnv } from "../types/env";

const createClientSchema = z.object({
  name: z.string().min(1),
  showroomName: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
});

const updateClientSchema = createClientSchema.partial();

const clientsRoute = new Hono<AppEnv>();

clientsRoute.use("*", authMiddleware);

clientsRoute.get(
  "/",
  zValidator(
    "query",
    paginationQuerySchema.extend({ q: z.string().optional() })
  ),
  async (c) => {
    const { cursor, limit, q } = c.req.valid("query");
    const db = drizzle(c.env.DB);

    const conditions = [];
    if (q?.trim()) {
      const pattern = `%${q.trim()}%`;
      conditions.push(
        or(
          like(clients.name, pattern),
          like(clients.showroomName, pattern),
          like(clients.phone, pattern)
        )
      );
    }
    if (cursor) conditions.push(lt(clients.id, cursor));

    const rows = await db
      .select()
      .from(clients)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(clients.id))
      .limit(limit + 1);

    return c.json(buildPaginatedResponse(rows, limit));
  }
);

clientsRoute.post("/", zValidator("json", createClientSchema), async (c) => {
  const body = c.req.valid("json");
  const db = drizzle(c.env.DB);

  const user = c.get("user");
  const [created] = await db.insert(clients).values(body).returning();
  await logAudit(db, {
    userId: Number(user.sub),
    action: "CREATE",
    entity: "clients",
    entityId: created.id,
    payload: body,
  });
  return c.json({ data: created }, 201);
});

clientsRoute.patch("/:id", zValidator("json", updateClientSchema), async (c) => {
  const id = Number(c.req.param("id"));
  if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

  const body = c.req.valid("json");
  const db = drizzle(c.env.DB);

  const [updated] = await db
    .update(clients)
    .set(body)
    .where(eq(clients.id, id))
    .returning();

  if (!updated) return c.json({ error: "Client not found" }, 404);
  const user = c.get("user");
  await logAudit(db, {
    userId: Number(user.sub),
    action: "UPDATE",
    entity: "clients",
    entityId: id,
    payload: body,
  });
  return c.json({ data: updated });
});

clientsRoute.delete(
  "/:id",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const db = drizzle(c.env.DB);
    const [deleted] = await db
      .delete(clients)
      .where(eq(clients.id, id))
      .returning();

    if (!deleted) return c.json({ error: "Client not found" }, 404);
    const user = c.get("user");
    await logAudit(db, {
      userId: Number(user.sub),
      action: "DELETE",
      entity: "clients",
      entityId: id,
    });
    return c.json({ ok: true });
  }
);

export default clientsRoute;
