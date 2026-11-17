import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

export const WORK_STATUS_LABELS: Record<string, string> = {
  PENDING: "Menunggu",
  ASSIGNED: "Ditugaskan",
  DOING: "Dikerjakan",
  DONE: "Selesai",
  REJECTED: "Ditolak",
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  NA: "N/A",
  HUTANG: "Hutang",
  LUNAS: "Lunas",
};

export function workStatusBadgeClass(status: string): string {
  switch (status) {
    case "PENDING":
      return "bg-muted text-muted-foreground";
    case "ASSIGNED":
      return "bg-info-soft text-info";
    case "DOING":
      return "bg-progress-soft text-progress";
    case "REJECTED":
      return "bg-destructive/10 text-destructive";
    case "DONE":
      return "bg-success-soft text-success";
    default:
      return "bg-muted text-muted-foreground";
  }
}

export function paymentStatusBadgeClass(status: string): string {
  switch (status) {
    case "LUNAS":
      return "bg-success-soft text-success";
    case "HUTANG":
      return "bg-warning-soft text-warning";
    default:
      return "bg-muted text-muted-foreground";
  }
}

export function WorkStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  return (
    <Badge
      className={cn(
        workStatusBadgeClass(status),
        className
      )}
    >
      {WORK_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

export function PaymentStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  return (
    <Badge
      className={cn(
        paymentStatusBadgeClass(status),
        className
      )}
    >
      {PAYMENT_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}
