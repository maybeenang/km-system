import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import type { PaginatedResponse } from "@bengkel/shared";
import { branchService } from "@/services/branch-service";
import { clientService, type ClientItem } from "@/services/client-service";

export function useClientQuery(id: number | undefined) {
  return useQuery({
    queryKey: ["clients", "detail", id],
    queryFn: () => clientService.detail(id!),
    enabled: id !== undefined,
    retry: false,
  });
}

export function useClientsInfiniteQuery(
  filters: { q?: string } = {},
  limit = 100,
) {
  return useInfiniteQuery({
    queryKey: ["clients", filters, limit],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      clientService.list({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useBranchMembersQuery(branchId: number | undefined) {
  return useQuery({
    queryKey: ["branches", branchId, "members"],
    queryFn: () => branchService.members(branchId as number),
    enabled: branchId !== undefined,
    refetchOnMount: "always",
  });
}

export function useCreateClientMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: clientService.create,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
      onSuccess?.();
    },
  });
}

export function useUpdateClientMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: Parameters<typeof clientService.update>[1];
    }) => clientService.update(id, payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["clients"] }),
        queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
      ]);
      onSuccess?.();
    },
  });
}

export function useDeleteClientMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: clientService.remove,
    onSuccess: async (_res, deletedId) => {
      queryClient.removeQueries({ queryKey: ["clients", "detail", deletedId] });
      queryClient.setQueriesData<InfiniteData<PaginatedResponse<ClientItem>>>(
        {
          queryKey: ["clients"],
          predicate: (query) => !query.queryKey.includes("detail"),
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
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
      onSuccess?.();
    },
  });
}
