import { useLocation, useNavigate } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, CircleHelp, Clock3 } from "lucide-react";
import type { FinanceFeedItem } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import { formatRecordedTime, formatRupiah } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { PaymentStatusBadge } from "@/components/work-orders/wo-badges";

export function FinanceTransactionItem({
  item,
  selectedBranchId,
  branchCount,
  branchName,
  canEditReceipt = false,
  onReceipt,
}: {
  item: FinanceFeedItem;
  selectedBranchId?: number;
  branchCount: number;
  branchName?: string;
  canEditReceipt?: boolean;
  onReceipt: (item: FinanceFeedItem) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const isIncome = item.type === "INCOME";
  const isReceivable = item.type === "RECEIVABLE";
  const Icon = isReceivable
    ? item.paymentStatus === "HUTANG"
      ? Clock3
      : CircleHelp
    : isIncome
      ? ArrowDownLeft
      : ArrowUpRight;
  const isWorkOrderIncome =
    (isIncome || isReceivable) && item.workOrderId !== null;
  const showroomName = item.showroomName?.trim();
  const title =
    isWorkOrderIncome && item.clientName
      ? `${isReceivable ? "Pekerjaan" : "Pelunasan"} ${item.clientName}${showroomName ? ` (${showroomName})` : ""}`
      : isReceivable
        ? `Pekerjaan #${item.workOrderId}`
        : item.title;
  const subtitle = isWorkOrderIncome
    ? [item.plateNumber, item.vehicleInfo].filter(Boolean).join(" · ")
    : [item.category, item.notes].filter(Boolean).join(" · ") ||
      (item.workOrderId ? `Pekerjaan #${item.workOrderId}` : null);
  const color = isReceivable
    ? item.paymentStatus === "HUTANG"
      ? "text-warning"
      : "text-muted-foreground"
    : isIncome
      ? "text-success"
      : "text-destructive";
  const recordedTime = formatRecordedTime(item.createdAt);
  return (
    <div
      role={isWorkOrderIncome ? "button" : undefined}
      tabIndex={isWorkOrderIncome ? 0 : undefined}
      onClick={
        isWorkOrderIncome
          ? () =>
              navigate(`/work-orders/${item.workOrderId}`, {
                state: {
                  from: location.pathname + location.search,
                },
              })
          : undefined
      }
      onKeyDown={
        isWorkOrderIncome
          ? (event) => {
              if (
                event.target === event.currentTarget &&
                (event.key === "Enter" || event.key === " ")
              ) {
                event.preventDefault();
                navigate(`/work-orders/${item.workOrderId}`, {
                  state: {
                    from: location.pathname + location.search,
                  },
                });
              }
            }
          : undefined
      }
      className={cn(
        "flex items-center gap-3 py-3",
        isWorkOrderIncome &&
          "cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      <Icon className={cn("h-5 w-5 shrink-0", color)} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-bold text-foreground">{title}</p>
        {isReceivable && item.paymentStatus && (
          <PaymentStatusBadge status={item.paymentStatus} />
        )}
        {(subtitle || (selectedBranchId === undefined && branchCount > 1)) && (
          <p className="break-words text-xs text-muted-foreground">
            {[
              subtitle,
              selectedBranchId === undefined && branchCount > 1
                ? branchName
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {recordedTime && (
          <p className="text-xs text-muted-foreground">{recordedTime} WIB</p>
        )}
      </div>
      {item.amount !== null && (
        <span
          className={cn(
            "shrink-0 font-display text-base font-semibold tabular-nums",
            color,
          )}
        >
          {!isReceivable && (isIncome ? "+ " : "- ")}
          {formatRupiah(item.amount)}
        </span>
      )}
      {item.type === "EXPENSE" &&
        (item.receiptKey || (canEditReceipt && item.closingId === null)) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(event) => {
              event.stopPropagation();
              onReceipt(item);
            }}
          >
            {item.receiptKey ? "Struk" : "+ Struk"}
          </Button>
        )}
    </div>
  );
}
