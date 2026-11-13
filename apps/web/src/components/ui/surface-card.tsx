import type * as React from "react";
import { cn } from "@/lib/utils";

export function SurfaceCard({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border/60 bg-card text-card-foreground",
        className
      )}
      {...props}
    />
  );
}
