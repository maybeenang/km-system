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
  workStatus?: "PENDING" | "ASSIGNED" | "DOING" | "REJECTED" | "DONE";
  paymentStatus?: "NA" | "HUTANG" | "LUNAS";
  assignedTo?: number;
  startDate?: string;
  endDate?: string;
  q?: string;
};

export function useBulkPaymentMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: workOrderService.bulkPayment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      onSuccess?.();
    },
  });
}

export function useWorkOrdersInfiniteQuery(
  filters: WorkOrderFilters,
  limit = 20
) {
  return useInfiniteQuery({
    queryKey: ["work-orders", filters],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      workOrderService.list({ ...filters, cursor: pageParam, limit }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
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
