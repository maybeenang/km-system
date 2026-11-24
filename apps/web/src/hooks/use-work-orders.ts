import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { workOrderService } from "@/services/work-order-service";
import type { WorkOrderCreatePayload } from "@/services/work-order-service";

export type WorkOrderFilters = {
  branchId?: number;
  clientId?: number;
  workStatus?: "PENDING" | "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
  paymentStatus?: "NA" | "HUTANG" | "LUNAS";
  receivable?: boolean;
  assignedTo?: number;
  startDate?: string;
  endDate?: string;
  q?: string;
};

export function useWorkOrderQuery(id: number | undefined) {
  return useQuery({
    queryKey: ["work-orders", "detail", id],
    queryFn: () => workOrderService.detail(id as number),
    enabled: id !== undefined,
    retry: false,
  });
}

export function useMyCompletedWorkOrdersSummary(
  userId?: number,
  branchId?: number,
) {
  return useQuery({
    queryKey: ["work-orders", "summary", "me", userId, branchId],
    queryFn: () => workOrderService.myCompletedSummary(branchId),
    enabled: userId !== undefined && branchId !== undefined,
  });
}

export function useDashboardWorkSummary(branchId?: number) {
  return useQuery({
    queryKey: ["work-orders", "summary", "dashboard", branchId],
    queryFn: () => workOrderService.dashboardSummary(branchId),
    refetchInterval: 60_000,
  });
}

export function useReceivablesSummary(branchId?: number, enabled = true) {
  return useQuery({
    queryKey: ["work-orders", "receivables-summary", branchId],
    queryFn: () => workOrderService.receivablesSummary(branchId),
    enabled,
  });
}

export type ReceivablesFilters = {
  branchId?: number;
  startDate?: string;
  endDate?: string;
  paymentStatus?: "NA" | "HUTANG";
  clientId?: number;
  q?: string;
};

export function useReceivablesInfiniteQuery(
  filters: ReceivablesFilters,
  limit = 20,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: ["work-orders", "receivables", filters, limit],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      workOrderService.receivables({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled,
  });
}

export function useBulkPaymentMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.bulkPayment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["allocation", "report"] });
      onSuccess?.();
    },
  });
}

export function useBulkSettleMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.bulkSettle,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["allocation", "report"] });
      onSuccess?.();
    },
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
    },
  });
}

export function useWorkOrdersInfiniteQuery(
  filters: WorkOrderFilters,
  limit = 20,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: ["work-orders", filters],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      workOrderService.list({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
  });
}

export function useCreateWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      payload,
      files,
    }: {
      payload: WorkOrderCreatePayload;
      files?: { before?: File; after?: File };
    }) => workOrderService.create(payload, files),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["allocation", "report"] });
      onSuccess?.();
    },
  });
}

export function useUpdateWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: Parameters<typeof workOrderService.update>[1];
    }) => workOrderService.update(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      queryClient.invalidateQueries({ queryKey: ["expenses", "profit"] });
      queryClient.invalidateQueries({ queryKey: ["expenses", "feed"] });
      queryClient.invalidateQueries({ queryKey: ["expenses", "cash-flow"] });
      queryClient.invalidateQueries({ queryKey: ["allocation", "report"] });
      onSuccess?.();
    },
  });
}

export function useDeleteWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.remove,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      queryClient.invalidateQueries({ queryKey: ["expenses", "profit"] });
      queryClient.invalidateQueries({ queryKey: ["expenses", "feed"] });
      queryClient.invalidateQueries({ queryKey: ["expenses", "cash-flow"] });
      queryClient.invalidateQueries({ queryKey: ["allocation", "report"] });
      onSuccess?.();
    },
  });
}

export function useAcceptWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.accept,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      onSuccess?.();
    },
  });
}

export function useRejectWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      workOrderService.reject(id, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      onSuccess?.();
    },
  });
}

export function useReassignWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, assignedTo }: { id: number; assignedTo: number }) =>
      workOrderService.reassign(id, { assignedTo }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      onSuccess?.();
    },
  });
}

export function useSettleWorkOrderMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.settle,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["allocation", "report"] });
      onSuccess?.();
    },
  });
}

export function useUploadWorkOrderPhotoMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      type,
      file,
    }: {
      id: number;
      type: "BEFORE" | "AFTER";
      file: File;
    }) => workOrderService.uploadPhoto(id, type, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      queryClient.invalidateQueries({ queryKey: ["work-order-photos"] });
      onSuccess?.();
    },
  });
}

export function useWorkOrderPhotosQuery(id: number | undefined) {
  return useQuery({
    queryKey: ["work-order-photos", id],
    queryFn: () => workOrderService.photos(id as number),
    enabled: id !== undefined,
  });
}
