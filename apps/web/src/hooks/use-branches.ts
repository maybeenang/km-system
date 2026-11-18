import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { branchService } from "@/services/branch-service";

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
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branches"] });
      queryClient.invalidateQueries({ queryKey: ["branch"] });
      onSuccess?.();
    },
  });
}

export function useUpdateBranchMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) =>
      branchService.update(id, { name }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branches"] });
      queryClient.invalidateQueries({ queryKey: ["branch"] });
      onSuccess?.();
    },
  });
}

export function useDeleteBranchMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: branchService.remove,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branches"] });
      queryClient.invalidateQueries({ queryKey: ["branch"] });
      onSuccess?.();
    },
  });
}
