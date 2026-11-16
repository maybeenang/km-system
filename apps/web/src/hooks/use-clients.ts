import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { branchService } from "@/services/branch-service";
import { clientService } from "@/services/client-service";

export function useClientsInfiniteQuery(
  filters: { q?: string } = {},
  limit = 100
) {
  return useInfiniteQuery({
    queryKey: ["clients", filters],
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
  });
}

export function useCreateClientMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: clientService.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["clients"] });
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
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      onSuccess?.();
    },
  });
}

export function useDeleteClientMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: clientService.remove,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      onSuccess?.();
    },
  });
}
