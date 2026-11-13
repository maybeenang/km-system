import { and, desc, eq, like, lt, or } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { buildPaginatedResponse } from "@bengkel/shared";
import { clients } from "../db/schema";
import { logAudit } from "../lib/audit";

export async function listClients(
  db: DrizzleD1Database,
  params: { cursor?: number; limit: number; q?: string }
) {
  const conditions = [];
  if (params.q?.trim()) {
    const pattern = `%${params.q.trim()}%`;
    conditions.push(
      or(
        like(clients.name, pattern),
        like(clients.showroomName, pattern),
        like(clients.phone, pattern)
      )
    );
  }
  if (params.cursor) conditions.push(lt(clients.id, params.cursor));

  const rows = await db
    .select()
    .from(clients)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(clients.id))
    .limit(params.limit + 1);

  return buildPaginatedResponse(rows, params.limit);
}

export async function createClient(
  db: DrizzleD1Database,
  userId: number,
  body: {
    name: string;
    showroomName?: string | null;
    phone?: string | null;
    address?: string | null;
  }
) {
  const [created] = await db.insert(clients).values(body).returning();
  await logAudit(db, {
    userId,
    action: "CREATE",
    entity: "clients",
    entityId: created.id,
    payload: body,
  });
  return created;
}

export async function updateClient(
  db: DrizzleD1Database,
  id: number,
  userId: number,
  body: {
    name?: string;
    showroomName?: string | null;
    phone?: string | null;
    address?: string | null;
  }
) {
  const [updated] = await db
    .update(clients)
    .set(body)
    .where(eq(clients.id, id))
    .returning();
  if (!updated) return null;

  await logAudit(db, {
    userId,
    action: "UPDATE",
    entity: "clients",
    entityId: id,
    payload: body,
  });
  return updated;
}

export async function deleteClient(
  db: DrizzleD1Database,
  id: number,
  userId: number
) {
  const [deleted] = await db
    .delete(clients)
    .where(eq(clients.id, id))
    .returning();
  if (!deleted) return null;

  await logAudit(db, {
    userId,
    action: "DELETE",
    entity: "clients",
    entityId: id,
  });
  return deleted;
}
