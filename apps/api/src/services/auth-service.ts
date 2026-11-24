import { eq, or, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { SignJWT } from "jose";
import { verifyPassword } from "../lib/password";
import {
  users,
  roles,
  rolePermissions,
  userPermissions,
  permissions,
  userBranches,
} from "../db/schema";

export async function buildUserSession(db: DrizzleD1Database, userId: number) {
  const [userRow] = await db
    .select({
      id: users.id,
      name: users.name,
      username: users.username,
      phone: users.phone,
      email: users.email,
      tokenVersion: users.tokenVersion,
      roleId: users.roleId,
      roleName: roles.name,
      isActive: users.isActive,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow || !userRow.isActive) return null;

  const [rolePermRows, directPermRows, branchRows] = await Promise.all([
    db
      .select({ slug: permissions.slug })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.roleId, userRow.roleId)),
    db
      .select({ slug: permissions.slug })
      .from(userPermissions)
      .innerJoin(permissions, eq(userPermissions.permissionId, permissions.id))
      .where(eq(userPermissions.userId, userRow.id)),
    db
      .select({ branchId: userBranches.branchId })
      .from(userBranches)
      .where(eq(userBranches.userId, userRow.id)),
  ]);

  const mergedPermissions = Array.from(
    new Set([
      ...rolePermRows.map((p) => p.slug),
      ...directPermRows.map((p) => p.slug),
    ]),
  );

  return {
    id: userRow.id,
    name: userRow.name,
    username: userRow.username,
    phone: userRow.phone,
    email: userRow.email,
    tokenVersion: userRow.tokenVersion,
    roleId: userRow.roleId,
    roleName: userRow.roleName,
    permissions: mergedPermissions,
    branchIds: branchRows.map((b) => b.branchId),
  };
}

export async function signTokens(
  secretStr: string,
  user: NonNullable<Awaited<ReturnType<typeof buildUserSession>>>,
  rememberMe: boolean,
  sessionId: string,
) {
  const secret = new TextEncoder().encode(secretStr);

  const accessToken = await new SignJWT({
    sub: String(user.id),
    username: user.username,
    name: user.name,
    roleId: user.roleId,
    roleName: user.roleName,
    permissions: user.permissions,
    branchIds: user.branchIds,
    tokenVersion: user.tokenVersion,
    sid: sessionId,
    type: "access",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(secret);

  const refreshToken = await new SignJWT({
    sub: String(user.id),
    rememberMe,
    tokenVersion: user.tokenVersion,
    sid: sessionId,
    type: "refresh",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(rememberMe ? "30d" : "1d")
    .sign(secret);

  return { accessToken, refreshToken };
}

export async function authenticateUserWithStatus(
  db: DrizzleD1Database,
  username: string,
  password: string,
) {
  let [userRow] = await db
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
      isActive: users.isActive,
    })
    .from(users)
    .where(eq(users.username, username))
    .limit(1);

  if (!userRow) {
    const identifier = username.trim();
    if (!identifier) return null;
    const matches = await db
      .select({
        id: users.id,
        passwordHash: users.passwordHash,
        isActive: users.isActive,
      })
      .from(users)
      .where(
        or(
          sql`lower(${users.email}) = ${identifier.toLowerCase()}`,
          eq(users.phone, identifier),
        ),
      )
      .limit(2);
    if (matches.length !== 1) return null;
    [userRow] = matches;
  }

  if (!userRow || !userRow.isActive) return null;
  const verification = await verifyPassword(password, userRow.passwordHash);
  if (!verification.valid) return null;

  const user = await buildUserSession(db, userRow.id);
  if (!user) return null;

  return {
    user,
    needsPasswordRehash: verification.needsRehash,
  };
}

export async function authenticateUser(
  db: DrizzleD1Database,
  username: string,
  password: string,
) {
  const result = await authenticateUserWithStatus(db, username, password);
  return result?.user ?? null;
}
