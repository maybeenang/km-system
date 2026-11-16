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
      return "bg-sky-500/15 text-sky-700";
    case "DOING":
      return "bg-amber-500/20 text-amber-700";
    case "REJECTED":
      return "bg-destructive/10 text-destructive";
    case "DONE":
      return "bg-emerald-500/15 text-emerald-700";
    default:
      return "bg-muted text-muted-foreground";
  }
}

export function paymentStatusBadgeClass(status: string): string {
  switch (status) {
    case "LUNAS":
      return "bg-emerald-500/15 text-emerald-700";
    case "HUTANG":
      return "bg-orange-500/15 text-orange-700";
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
