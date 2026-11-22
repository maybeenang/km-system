import { useEffect } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchStore } from "@/stores/branch-store";
import { useAllBranchesQuery } from "@/hooks/use-branches";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";

/** URL wins on navigation; otherwise the last valid selection follows the user. */
export function useBranchScope() {
  const userId = useAuthStore((state) => state.user?.id);
  const selection = useBranchStore((state) =>
    userId ? state.selections[userId] : undefined,
  );
  const select = useBranchStore((state) => state.select);
  const query = useAllBranchesQuery();
  const { params, setFilters } = useUrlFilters();
  const requested = positiveIdParam(params, "branchId");
  const branches = query.data ?? [];
  const valid = (id: number | undefined) =>
    branches.some((branch) => branch.id === id);
  const branchId = valid(requested)
    ? requested
    : valid(selection)
      ? selection
      : branches[0]?.id;
  useEffect(() => {
    if (userId && branchId && selection !== branchId) select(userId, branchId);
  }, [userId, branchId, selection, select]);
  return {
    branches,
    branchId,
    isLoading: query.isLoading,
    isError: query.isError,
    setBranchId: (id: number) => {
      if (!userId || !valid(id)) return;
      select(userId, id);
      setFilters({ branchId: id, pages: undefined, assignedTo: undefined });
    },
  };
}
