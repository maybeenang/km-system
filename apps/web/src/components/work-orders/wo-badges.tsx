import { cn } from "@/lib/utils";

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
      return "bg-primary/30 text-foreground";
    case "DOING":
      return "bg-muted text-foreground";
    case "REJECTED":
      return "bg-destructive/10 text-destructive";
    case "DONE":
      return "bg-foreground text-card";
    default:
      return "bg-muted text-muted-foreground";
  }
}

export function paymentStatusBadgeClass(status: string): string {
  switch (status) {
    case "LUNAS":
      return "bg-foreground text-card";
    case "HUTANG":
      return "bg-destructive/10 text-destructive";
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
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
        workStatusBadgeClass(status),
        className
      )}
    >
      {WORK_STATUS_LABELS[status] ?? status}
    </span>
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
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
        paymentStatusBadgeClass(status),
        className
      )}
    >
      {PAYMENT_STATUS_LABELS[status] ?? status}
    </span>
  );
}
