import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { clients, workOrders } from "../db/schema";
import { PERMISSIONS, paginationQuerySchema } from "@bengkel/shared";
import { authMiddleware, requirePermission } from "../middlewares/auth";
import {
  createClient,
  deleteClient,
  listClients,
  updateClient,
} from "../services/client-service";
import type { AppEnv } from "../types/env";

const createClientSchema = z.object({
  name: z.string().trim().min(1),
  showroomName: z.string().optional().nullable(),
  phone: z.string().trim().min(1, "Nomor HP wajib diisi"),
  address: z.string().optional().nullable(),
});

const updateClientSchema = z.object({
  name: z.string().trim().min(1).optional(),
  showroomName: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
});

const clientsRoute = new Hono<AppEnv>();

clientsRoute.use("*", authMiddleware);

clientsRoute.get(
  "/",
  zValidator(
    "query",
    paginationQuerySchema.extend({ q: z.string().optional() }),
  ),
  async (c) => {
    const query = c.req.valid("query");
    const db = c.get("db");
    return c.json(await listClients(db, query));
  },
);

clientsRoute.get(
  "/:id",
  zValidator("param", z.object({ id: z.coerce.number().int().positive() })),
  async (c) => {
    const [client] = await c.get("db")
      .select()
      .from(clients)
      .where(eq(clients.id, c.req.valid("param").id))
      .limit(1);
    if (!client) return c.json({ error: "Client not found" }, 404);
    return c.json({ data: client });
  },
);

clientsRoute.post("/", zValidator("json", createClientSchema), async (c) => {
  const body = c.req.valid("json");
  const user = c.get("user");
  const db = c.get("db");
  const created = await createClient(db, Number(user.sub), body);
  return c.json({ data: created }, 201);
});

clientsRoute.patch(
  "/:id",
  async (c, next) => {
    const user = c.get("user");
    if (
      user.roleName !== "super-admin" &&
      !user.permissions.includes(PERMISSIONS.WO_ASSIGN) &&
      !user.permissions.includes(PERMISSIONS.CMS_MANAGE_ACCESS)
    )
      return c.json({ error: "Forbidden" }, 403);
    await next();
  },
  zValidator("json", updateClientSchema),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const body = c.req.valid("json");
    const user = c.get("user");
    const db = c.get("db");

    const updated = await updateClient(db, id, Number(user.sub), body);
    if (!updated) return c.json({ error: "Client not found" }, 404);
    return c.json({ data: updated });
  },
);

clientsRoute.delete(
  "/:id",
  requirePermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (Number.isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const user = c.get("user");
    const db = c.get("db");

    const [linkedWorkOrder] = await db
      .select({ id: workOrders.id })
      .from(workOrders)
      .where(eq(workOrders.clientId, id))
      .limit(1);
    if (linkedWorkOrder)
      return c.json(
        { error: "Client yang memiliki pekerjaan tidak dapat dihapus" },
        409,
      );

    const deleted = await deleteClient(db, id, Number(user.sub));
    if (!deleted) return c.json({ error: "Client not found" }, 404);
    return c.json({ ok: true });
  },
);

export default clientsRoute;
