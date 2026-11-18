import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";

type ClientLinkProps = {
  clientId: number;
  children: ReactNode;
  className?: string;
  onNavigate?: () => void;
};

export function ClientLink({
  clientId,
  children,
  className,
  onNavigate,
}: ClientLinkProps) {
  const location = useLocation();
  return (
    <Link
      to={`/clients/${clientId}`}
      state={{ from: location.pathname + location.search }}
      onClick={(event) => {
        event.stopPropagation();
        if (
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey
        )
          onNavigate?.();
      }}
      className={cn(
        "rounded-sm underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
    >
      {children}
    </Link>
  );
}
