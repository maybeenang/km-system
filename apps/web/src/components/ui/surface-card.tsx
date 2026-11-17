import type * as React from "react";
import { cn } from "@/lib/utils";

export function SurfaceCard({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-[22px] border border-border bg-card text-card-foreground",
        className
      )}
      {...props}
    />
  );
}
