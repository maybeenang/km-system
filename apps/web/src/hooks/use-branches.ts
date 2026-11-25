import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import type { PaginatedResponse } from "@bengkel/shared";
import { branchService, type Branch } from "@/services/branch-service";
import { useAuthStore } from "@/stores/auth-store";

export function useAllBranchesQuery() {
  const user = useAuthStore((state) => state.user);
  return useQuery({
    queryKey: [
      "branches",
      "all",
      user?.id,
      user?.roleName,
      user?.branchIds,
      user?.permissions,
    ],
    enabled: !!user,
    queryFn: async () => {
      const branches = [];
      let cursor: number | undefined;
      do {
        const page = await branchService.list(cursor, 100);
        branches.push(...page.data);
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);
      return branches;
    },
  });
}

export function useBranchQuery(id: number) {
  return useQuery({
    queryKey: ["branch", id],
    enabled: Number.isSafeInteger(id) && id > 0,
    queryFn: async () => {
      let cursor: number | undefined;
      do {
        const page = await branchService.list(cursor, 100);
        const branch = page.data.find((item) => item.id === id);
        if (branch) return branch;
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);
      return null;
    },
  });
}

export function useBranchesInfiniteQuery(limit = 20) {
  return useInfiniteQuery({
    queryKey: ["branches"],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => branchService.list(pageParam, limit),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useCreateBranchMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: branchService.create,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["branches"] }),
        queryClient.invalidateQueries({ queryKey: ["branch"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useUpdateBranchMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name, sortOrder }: { id: number; name: string; sortOrder?: number }) =>
      branchService.update(id, { name, sortOrder }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["branches"] }),
        queryClient.invalidateQueries({ queryKey: ["branch"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useDeleteBranchMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: branchService.remove,
    onSuccess: async (_res, deletedId) => {
      queryClient.removeQueries({ queryKey: ["branch", deletedId] });
      queryClient.setQueriesData<Branch[]>(
        { queryKey: ["branches", "all"] },
        (old) => (Array.isArray(old) ? old.filter((b) => b.id !== deletedId) : old),
      );
      queryClient.setQueriesData<InfiniteData<PaginatedResponse<Branch>>>(
        {
          queryKey: ["branches"],
          predicate: (query) => !query.queryKey.includes("all"),
        },
        (old) => {
          if (!old || !("pages" in old) || !Array.isArray(old.pages)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              data: page.data.filter((item) => item.id !== deletedId),
            })),
          };
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["branches"] }),
        queryClient.invalidateQueries({ queryKey: ["branch"] }),
      ]);
      onSuccess?.();
    },
  });
}
