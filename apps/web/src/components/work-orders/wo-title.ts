import type { WorkOrderItem } from "@/services/work-order-service";

/** "Nama Client — Showroom" (showroom optional), used as WO titles. */
export function woClientTitle(
  wo: Pick<WorkOrderItem, "clientName" | "showroomName">,
): string {
  const name = wo.clientName ?? "Client";
  return wo.showroomName ? `${name} — ${wo.showroomName}` : name;
}
