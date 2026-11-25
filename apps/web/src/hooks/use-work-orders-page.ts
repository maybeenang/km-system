import { useEffect, useMemo, useReducer, useRef } from "react";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { isWorkOrderBulkSelectable } from "@/lib/work-orders";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useBranchScope } from "@/hooks/use-branch-scope";
import { useAttendanceMeQuery } from "@/hooks/use-home";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";
import {
  useAcceptWorkOrderMutation,
  useBulkPaymentMutation,
  useWorkOrdersInfiniteQuery,
  type WorkOrderFilters,
} from "@/hooks/use-work-orders";
import type { WorkOrderItem } from "@/services/work-order-service";

type State = {
  filterOpen: boolean;
  createOpen: boolean;
  selecting: boolean;
  selected: Set<number>;
  bulkOpen: boolean;
  detailId: number | null;
  completing: WorkOrderItem | null;
  rejecting: WorkOrderItem | null;
};
const initial: State = {
  filterOpen: false,
  createOpen: false,
  selecting: false,
  selected: new Set(),
  bulkOpen: false,
  detailId: null,
  completing: null,
  rejecting: null,
};
type Action =
  | { type: "set"; value: Partial<State> }
  | { type: "toggle"; id: number }
  | { type: "cancel" };
function reducer(state: State, action: Action): State {
  if (action.type === "set") return { ...state, ...action.value };
  if (action.type === "cancel")
    return { ...state, selecting: false, selected: new Set(), bulkOpen: false };
  const selected = new Set(state.selected);
  if (selected.has(action.id)) selected.delete(action.id);
  else selected.add(action.id);
  return { ...state, selected };
}

export function useWorkOrdersPage() {
  const [state, dispatch] = useReducer(reducer, initial);
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const permissions = {
    create: hasPermission(PERMISSIONS.WO_CREATE),
    assign: hasPermission(PERMISSIONS.WO_ASSIGN),
    hutang: hasPermission(PERMISSIONS.WO_STATUS_HUTANG),
    lunas: hasPermission(PERMISSIONS.WO_STATUS_LUNAS),
    bulkPayment: hasPermission(PERMISSIONS.WO_BULK_PAYMENT),
  };
  const { data: attendance } = useAttendanceMeQuery();
  const mustCheckIn =
    !permissions.assign && attendance?.status !== "CHECKED_IN";
  const { params, setFilters } = useUrlFilters();
  const branchScope = useBranchScope();
  const search = params.get("q") ?? "";
  const debouncedSearch = useDebouncedValue(search);
  const filters = useMemo<WorkOrderFilters>(() => {
    const payment = params.get("paymentStatus");
    const status = params.get("workStatus");
    return {
      branchId: branchScope.branchId,
      assignedTo: positiveIdParam(params, "assignedTo"),
      paymentStatus:
        payment === "NA" || payment === "HUTANG" || payment === "LUNAS"
          ? payment
          : undefined,
      workStatus:
        status === "PENDING" ||
        status === "ASSIGNED" ||
        status === "DOING" ||
        status === "REJECTED" ||
        status === "DONE"
          ? status
          : undefined,
      startDate: params.get("startDate") || undefined,
      endDate: params.get("endDate") || undefined,
    };
  }, [params, branchScope.branchId]);
  const queryFilters = useMemo(
    () => ({ ...filters, q: debouncedSearch.trim() || undefined }),
    [filters, debouncedSearch],
  );
  const query = useWorkOrdersInfiniteQuery(
    queryFilters,
    20,
    branchScope.hasBranches,
  );
  const accept = useAcceptWorkOrderMutation();
  const bulk = useBulkPaymentMutation(() => dispatch({ type: "cancel" }));
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const requestedPages = positiveIdParam(params, "pages") ?? 1;
  const loadedPages = query.data?.pages.length ?? 0;
  const filterKey = JSON.stringify([queryFilters, search]);
  const currentFilterKey = useRef(filterKey);
  currentFilterKey.current = filterKey;
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } =
    query;
  const searchSettled = search === debouncedSearch;

  useEffect(() => {
    if (
      searchSettled &&
      loadedPages > 0 &&
      loadedPages < requestedPages &&
      hasNextPage &&
      !isFetching &&
      !isFetchNextPageError
    ) {
      void fetchNextPage({ cancelRefetch: false });
    }
  }, [
    loadedPages,
    requestedPages,
    hasNextPage,
    isFetching,
    isFetchNextPageError,
    fetchNextPage,
    searchSettled,
  ]);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (
      !target ||
      !hasNextPage ||
      isFetching ||
      isFetchNextPageError ||
      loadedPages < requestedPages ||
      !searchSettled
    )
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting)
          void fetchNextPage({ cancelRefetch: false }).then((result) => {
            if (
              !result.isFetchNextPageError &&
              currentFilterKey.current === filterKey
            )
              setFilters({ pages: result.data?.pages.length });
          });
      },
      { rootMargin: "200px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [
    hasNextPage,
    isFetching,
    isFetchNextPageError,
    fetchNextPage,
    loadedPages,
    requestedPages,
    filterKey,
    setFilters,
    searchSettled,
  ]);

  const workOrders = query.data?.pages.flatMap((page) => page.data) ?? [];
  const selectable = workOrders.filter(isWorkOrderBulkSelectable);
  const selected = selectable.filter((wo) => state.selected.has(wo.id));
  const setState = (value: Partial<State>) => dispatch({ type: "set", value });
  const changeSearch = (q: string) => {
    setFilters({ q, pages: undefined });
    setState({ selected: new Set() });
  };
  const applyFilters = (next: WorkOrderFilters) => {
    setFilters({
      branchId: next.branchId,
      assignedTo: next.assignedTo,
      workStatus: next.workStatus,
      paymentStatus: next.paymentStatus,
      startDate: next.startDate,
      endDate: next.endDate,
      pages: undefined,
    });
    setState({ selected: new Set() });
  };
  const retry = () => {
    void fetchNextPage().then((result) => {
      if (
        !result.isFetchNextPageError &&
        currentFilterKey.current === filterKey &&
        result.data &&
        result.data.pages.length > requestedPages
      )
        setFilters({ pages: result.data.pages.length });
    });
  };
  return {
    state,
    setState,
    permissions,
    attendanceStatus: attendance?.status ?? "CHECKED_OUT",
    mustCheckIn,
    filters,
    search,
    changeSearch,
    applyFilters,
    branchScope,
    activeFilterCount: Object.entries(filters).filter(
      ([key, value]) => key !== "branchId" && value !== undefined,
    ).length,
    userId: Number(user?.id ?? 0),
    query,
    accept,
    bulk,
    loadMoreRef,
    retry,
    workOrders: state.selecting ? selectable : workOrders,
    hasWorkOrders: workOrders.length > 0,
    detail: workOrders.find((wo) => wo.id === state.detailId) ?? null,
    selectedCount: selected.length,
    allSelected: selectable.length > 0 && selected.length === selectable.length,
    selectableCount: selectable.length,
    toggle: (id: number) => dispatch({ type: "toggle", id }),
    toggleAll: () =>
      setState({
        selected:
          selected.length === selectable.length
            ? new Set()
            : new Set(selectable.map((wo) => wo.id)),
      }),
    cancel: () => dispatch({ type: "cancel" }),
    submitBulk: (paymentStatus: "HUTANG" | "LUNAS") => {
      if (branchScope.hasBranches) {
        bulk.mutate({
          ...(branchScope.branchId ? { branchId: branchScope.branchId } : {}),
          ids: selected.map((wo) => wo.id),
          paymentStatus,
        });
      }
    },
  };
}
export type WorkOrdersPageModel = ReturnType<typeof useWorkOrdersPage>;
