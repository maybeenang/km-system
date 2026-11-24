import { useEffect } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchStore } from "@/stores/branch-store";
import { useAllBranchesQuery } from "@/hooks/use-branches";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";

/** URL wins on navigation; otherwise the last valid selection (or "all" when multi-branch) follows the user. */
export function useBranchScope(options: { allowAll?: boolean } = {}) {
  const { allowAll = true } = options;
  const userId = useAuthStore((state) => state.user?.id);
  const selection = useBranchStore((state) =>
    userId ? state.selections[userId] : undefined,
  );
  const select = useBranchStore((state) => state.select);
  const query = useAllBranchesQuery();
  const { params, setFilters } = useUrlFilters();
  const rawParam = params.get("branchId");
  const requestedAll = allowAll && rawParam === "all";
  const requested = positiveIdParam(params, "branchId");
  const branches = query.data ?? [];
  const showAllOption = allowAll && branches.length > 1;
  const valid = (id: number | undefined): id is number =>
    typeof id === "number" && branches.some((branch) => branch.id === id);

  let resolvedSelection: number | "all" | undefined;
  if (branches.length === 0) {
    resolvedSelection = undefined;
  } else if (branches.length === 1) {
    resolvedSelection = branches[0].id;
  } else if (requestedAll) {
    resolvedSelection = "all";
  } else if (valid(requested)) {
    resolvedSelection = requested;
  } else if (selection === "all" && showAllOption) {
    resolvedSelection = "all";
  } else if (typeof selection === "number" && valid(selection)) {
    resolvedSelection = selection;
  } else {
    resolvedSelection = showAllOption ? "all" : branches[0].id;
  }

  useEffect(() => {
    if (userId && resolvedSelection !== undefined && selection !== resolvedSelection) {
      select(userId, resolvedSelection);
    }
  }, [userId, resolvedSelection, selection, select]);

  const branchId = typeof resolvedSelection === "number" ? resolvedSelection : undefined;
  const isAllSelected = resolvedSelection === "all";

  return {
    branches,
    branchId,
    isAllSelected,
    showAllOption,
    hasBranches: branches.length > 0,
    isLoading: query.isLoading,
    isError: query.isError,
    setBranchId: (id: number | undefined) => {
      if (!userId) return;
      if (id === undefined) {
        if (!showAllOption) return;
        select(userId, "all");
        setFilters({ branchId: "all", pages: undefined, assignedTo: undefined });
        return;
      }
      if (!valid(id)) return;
      select(userId, id);
      setFilters({ branchId: id, pages: undefined, assignedTo: undefined });
    },
  };
}
