import type { WorkOrderItem } from "@/services/work-order-service";

export function isWorkOrderBulkSelectable(workOrder: WorkOrderItem): boolean {
  return workOrder.workStatus === "DONE" && workOrder.closingId === null;
}
