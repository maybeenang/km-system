import { ArrowRight, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDateTime, formatRupiah } from "@/lib/format";
import type { WorkOrderItem } from "@/services/work-order-service";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PaymentStatusBadge, WorkStatusBadge } from "./wo-badges";
import { woClientTitle } from "@/lib/format";
import { isWorkOrderBulkSelectable } from "@/lib/work-orders";
import { ClientLink } from "@/components/clients/client-link";

type WorkOrderListItemProps = {
  workOrder: WorkOrderItem;
  userId: number;
  isSelecting: boolean;
  selected: boolean;
  acceptPending: boolean;
  onOpen: () => void;
  onToggleSelection: () => void;
  onAccept: () => void;
  onReject: () => void;
  onComplete: () => void;
};

export function WorkOrderListItem({
  workOrder,
  userId,
  isSelecting,
  selected,
  acceptPending,
  onOpen,
  onToggleSelection,
  onAccept,
  onReject,
  onComplete,
}: WorkOrderListItemProps) {
  const selectable = isWorkOrderBulkSelectable(workOrder);
  const handleCardAction = () => {
    if (isSelecting) {
      if (selectable) onToggleSelection();
    } else {
      onOpen();
    }
  };

  return (
    <div
      role={isSelecting ? "checkbox" : "button"}
      tabIndex={isSelecting && !selectable ? -1 : 0}
      aria-checked={isSelecting ? selected : undefined}
      aria-disabled={isSelecting && !selectable ? true : undefined}
      aria-label={
        isSelecting ? `Pilih pekerjaan ${woClientTitle(workOrder)}` : undefined
      }
      onClick={handleCardAction}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          handleCardAction();
        }
      }}
      className={cn(
        "flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-[22px] last:rounded-b-[22px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isSelecting && !selectable && "cursor-not-allowed opacity-50",
        selected && "bg-primary/10 hover:bg-primary/10",
      )}
    >
      {isSelecting && (
        <Checkbox
          aria-hidden="true"
          tabIndex={-1}
          checked={selected}
          disabled={!selectable}
          className="mt-0.5 pointer-events-none"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
            {isSelecting ? (
              woClientTitle(workOrder)
            ) : (
              <>
                <ClientLink clientId={workOrder.clientId}>
                  {workOrder.clientName || "Tanpa client"}
                </ClientLink>
                {workOrder.showroomName && ` — ${workOrder.showroomName}`}
              </>
            )}
          </p>
          {workOrder.totalAmount !== null && (
            <span className="shrink-0 font-display text-base font-semibold tabular-nums text-foreground">
              {formatRupiah(workOrder.totalAmount)}
            </span>
          )}
        </div>
        {workOrder.vehicleInfo && (
          <p className="truncate text-xs text-muted-foreground">
            {workOrder.vehicleInfo}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {workOrder.plateNumber && (
            <span className="rounded-md bg-foreground px-2 py-0.5 font-display text-xs font-bold tracking-wide text-card">
              {workOrder.plateNumber}
            </span>
          )}
          <WorkStatusBadge status={workOrder.workStatus} />
          <PaymentStatusBadge status={workOrder.paymentStatus} />
          {workOrder.assignedToName && workOrder.assignedTo !== userId && (
            <span className="text-xs text-muted-foreground">
              {workOrder.assignedToName}
            </span>
          )}
        </div>
        {workOrder.workStatus === "DONE" && workOrder.completedAt && (
          <p className="text-xs text-muted-foreground">
            Selesai {formatDateTime(workOrder.completedAt)}
          </p>
        )}
        {!isSelecting &&
          workOrder.workStatus === "PENDING" &&
          workOrder.assignedTo === userId && (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1"
                disabled={acceptPending}
                onClick={(event) => {
                  event.stopPropagation();
                  onReject();
                }}
              >
                Tolak
              </Button>
              <Button
                type="button"
                size="sm"
                className="flex-1"
                disabled={acceptPending}
                onClick={(event) => {
                  event.stopPropagation();
                  onAccept();
                }}
              >
                <span>Terima tugas</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        {!isSelecting &&
          workOrder.workStatus === "DOING" &&
          workOrder.assignedTo === userId && (
            <Button
              type="button"
              size="sm"
              className="w-full"
              onClick={(event) => {
                event.stopPropagation();
                onComplete();
              }}
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Selesaikan</span>
            </Button>
          )}
      </div>
    </div>
  );
}
