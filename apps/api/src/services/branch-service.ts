import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { buildPaginatedResponse } from "@bengkel/shared";
import { branches, userBranches, users } from "../db/schema";
import { logAudit } from "../lib/audit";

export async function listBranches(
  db: DrizzleD1Database,
  params: {
    canViewAll: boolean;
    userBranchIds: number[];
    cursor?: number;
    limit: number;
  },
) {
  if (!params.canViewAll && params.userBranchIds.length === 0) {
    return { data: [], nextCursor: null, hasMore: false };
  }

  const conditions = [];
  if (!params.canViewAll) {
    conditions.push(inArray(branches.id, params.userBranchIds));
  }
  if (params.cursor) conditions.push(sql`(${branches.sortOrder}, ${branches.id}) > (SELECT sort_order, id FROM branches WHERE id = ${params.cursor})`);

  const rows = await db
    .select()
    .from(branches)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(branches.sortOrder), asc(branches.id))
    .limit(params.limit + 1);

  return buildPaginatedResponse(rows, params.limit);
}

export async function listBranchMembers(
  db: DrizzleD1Database,
  branchId: number,
) {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      username: users.username,
      isCheckedIn:
        sql<boolean>`exists (select 1 from attendances a where a.user_id = ${users.id} and a.branch_id = ${branchId} and a.status in ('CHECKED_IN', 'PAUSED'))`.mapWith(
          Boolean,
        ),
    })
    .from(userBranches)
    .innerJoin(users, eq(userBranches.userId, users.id))
    .where(and(eq(userBranches.branchId, branchId), eq(users.isActive, true)));

  return rows;
}

export async function createBranch(
  db: DrizzleD1Database,
  userId: number,
  name: string,
) {
  const [created] = await db.insert(branches).values({ name, sortOrder: sql`coalesce((select max(sort_order) + 1 from branches), 1)` }).returning();
  await logAudit(db, {
    userId,
    action: "CREATE",
    entity: "branches",
    entityId: created.id,
    payload: { name },
  });
  return created;
}

export async function updateBranch(
  db: DrizzleD1Database,
  id: number,
  userId: number,
  name: string,
  sortOrder?: number,
) {
  const [updated] = await db
    .update(branches)
    .set({ name, ...(sortOrder !== undefined ? { sortOrder } : {}) })
    .where(eq(branches.id, id))
    .returning();
  if (!updated) return null;

  await logAudit(db, {
    userId,
    action: "UPDATE",
    entity: "branches",
    entityId: id,
    payload: { name, ...(sortOrder !== undefined ? { sortOrder } : {}) },
  });
  return updated;
}

export async function deleteBranch(
  db: DrizzleD1Database,
  id: number,
  userId: number,
) {
  const [deleted] = await db
    .delete(branches)
    .where(eq(branches.id, id))
    .returning();
  if (!deleted) return null;

  await logAudit(db, {
    userId,
    action: "DELETE",
    entity: "branches",
    entityId: id,
  });
  return deleted;
}
