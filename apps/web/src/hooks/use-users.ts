import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  rbacService,
  userService,
  type UpdateUserPayload,
} from "@/services/user-service";

export function useUsersInfiniteQuery(limit = 20) {
  return useInfiniteQuery({
    queryKey: ["users"],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => userService.list(pageParam, limit),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useAllUsersQuery() {
  return useQuery({
    queryKey: ["users", "all"],
    queryFn: async () => {
      const users = [];
      let cursor: number | undefined;
      do {
        const page = await userService.list(cursor, 100);
        users.push(...page.data);
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);
      return users;
    },
  });
}

export function useCreateUserMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: userService.create,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      onSuccess?.();
    },
  });
}

export function useUpdateUserMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateUserPayload }) =>
      userService.update(id, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      onSuccess?.();
    },
  });
}

export function useRolesQuery() {
  return useQuery({
    queryKey: ["rbac", "roles"],
    queryFn: rbacService.listRoles,
  });
}

export function usePermissionsQuery() {
  return useQuery({
    queryKey: ["rbac", "permissions"],
    queryFn: rbacService.listPermissions,
  });
}

export function useSavePermissionMutation(onSuccess?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...payload
    }: {
      id?: number;
      slug: string;
      description: string | null;
    }) =>
      id
        ? rbacService.updatePermission(id, payload)
        : rbacService.createPermission(payload),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["rbac"] }),
        client.invalidateQueries({ queryKey: ["users"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useDeletePermissionMutation(onSuccess?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: rbacService.deletePermission,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["rbac"] }),
        client.invalidateQueries({ queryKey: ["users"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useCreateRoleMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: rbacService.createRole,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["rbac", "roles"] });
      onSuccess?.();
    },
  });
}

export function useUpdateRolePermissionsMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      roleId,
      permissionIds,
    }: {
      roleId: number;
      permissionIds: number[];
    }) => rbacService.updateRolePermissions(roleId, permissionIds),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["rbac", "roles"] });
      onSuccess?.();
    },
  });
}

export function useUpdateRoleMutation(onSuccess?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      roleId,
      payload,
    }: {
      roleId: number;
      payload: { name: string; description: string | null };
    }) => rbacService.updateRole(roleId, payload),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["rbac", "roles"] }),
        client.invalidateQueries({ queryKey: ["users"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useDeleteRoleMutation(onSuccess?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: rbacService.deleteRole,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["rbac", "roles"] });
      onSuccess?.();
    },
  });
}
