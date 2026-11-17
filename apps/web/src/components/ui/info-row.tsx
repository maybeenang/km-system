import { cn } from "@/lib/utils";

type InfoRowProps = {
  label: string;
  value: string;
  className?: string;
};

export function InfoRow({ label, value, className }: InfoRowProps) {
  return (
    <div className={cn("flex items-center justify-between gap-4 text-sm", className)}>
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right font-semibold text-foreground">{value}</span>
    </div>
  );
}
