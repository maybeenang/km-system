import { and, desc, eq, ilike, lt, or } from "drizzle-orm";
import type { AppDb } from "../db/client";
import { buildPaginatedResponse } from "@bengkel/shared";
import { clients } from "../db/schema";
import { logAudit } from "../lib/audit";

export async function listClients(
  db: AppDb,
  params: { cursor?: number; limit: number; q?: string },
) {
  const conditions = [];
  if (params.q?.trim()) {
    const pattern = `%${params.q.trim()}%`;
    conditions.push(
      or(
        ilike(clients.name, pattern),
        ilike(clients.showroomName, pattern),
        ilike(clients.phone, pattern),
      ),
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
  db: AppDb,
  userId: number,
  body: {
    name: string;
    showroomName?: string | null;
    phone?: string | null;
    address?: string | null;
  },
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
  db: AppDb,
  id: number,
  userId: number,
  body: {
    name?: string;
    showroomName?: string | null;
    phone?: string | null;
    address?: string | null;
  },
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

export async function deleteClient(db: AppDb, id: number, userId: number) {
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
