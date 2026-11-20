import type { PaginatedResponse } from "@bengkel/shared";
import { api } from "@/lib/api";

export type UserItem = {
  id: number;
  name: string;
  username: string;
  phone: string | null;
  email: string | null;
  roleId: number;
  roleName: string;
  isActive: boolean;
  createdAt: string;
  branchIds: number[];
  directPermissionIds: number[];
};

export type RoleItem = {
  id: number;
  name: string;
  description: string | null;
  permissionIds: number[];
};

export type PermissionItem = {
  id: number;
  slug: string;
  description: string | null;
};

export type CreateUserPayload = {
  name: string;
  username: string;
  phone?: string | null;
  email?: string | null;
  password: string;
  roleId: number;
  isActive?: boolean;
  branchIds?: number[];
  permissionIds?: number[];
};

export type UpdateUserPayload = {
  name?: string;
  phone?: string | null;
  email?: string | null;
  password?: string;
  roleId?: number;
  isActive?: boolean;
  branchIds?: number[];
  permissionIds?: number[];
};

export const userService = {
  list: (cursor?: number, limit = 20) =>
    api
      .get<PaginatedResponse<UserItem>>("/api/users", {
        params: { cursor, limit },
      })
      .then((r) => r.data),
  create: (payload: CreateUserPayload) =>
    api
      .post<{ data: UserItem }>("/api/users", payload)
      .then((r) => r.data.data),
  update: (id: number, payload: UpdateUserPayload) =>
    api
      .patch<{ data: UserItem }>(`/api/users/${id}`, payload)
      .then((r) => r.data.data),
};

export const rbacService = {
  listRoles: () =>
    api.get<{ data: RoleItem[] }>("/api/rbac/roles").then((r) => r.data.data),
  listPermissions: () =>
    api
      .get<{ data: PermissionItem[] }>("/api/rbac/permissions")
      .then((r) => r.data.data),
  createPermission: (payload: { slug: string; description: string | null }) =>
    api
      .post<{ data: PermissionItem }>("/api/rbac/permissions", payload)
      .then((r) => r.data.data),
  updatePermission: (
    id: number,
    payload: { slug: string; description: string | null },
  ) =>
    api
      .patch<{ data: PermissionItem }>(`/api/rbac/permissions/${id}`, payload)
      .then((r) => r.data.data),
  deletePermission: (id: number) =>
    api.delete(`/api/rbac/permissions/${id}`).then((r) => r.data),
  createRole: (payload: {
    name: string;
    description?: string | null;
    permissionIds?: number[];
  }) =>
    api
      .post<{ data: RoleItem }>("/api/rbac/roles", payload)
      .then((r) => r.data.data),
  updateRolePermissions: (roleId: number, permissionIds: number[]) =>
    api
      .put(`/api/rbac/roles/${roleId}/permissions`, { permissionIds })
      .then((r) => r.data),
  updateRole: (
    roleId: number,
    payload: { name: string; description: string | null },
  ) => api.patch(`/api/rbac/roles/${roleId}`, payload).then((r) => r.data),
  deleteRole: (roleId: number) =>
    api.delete(`/api/rbac/roles/${roleId}`).then((r) => r.data),
};
