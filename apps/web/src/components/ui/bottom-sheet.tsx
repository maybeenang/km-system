import type * as React from "react";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "./drawer";
import { cn } from "@/lib/utils";

type BottomSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  /** Optional action rendered at the right of the title row (e.g. edit button). */
  headerAction?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
};

export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  icon,
  headerAction,
  children,
  footer,
  className,
}: BottomSheetProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        className={cn(
          "mx-auto flex max-h-[92dvh] w-full max-w-md flex-col border-border/60 bg-card",
          className,
        )}
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-3 mb-1 h-1.5 w-12 shrink-0 rounded-full bg-border"
        />
        <DrawerHeader className="shrink-0 px-5 pt-2 pb-2 text-left">
          <div className="flex items-center gap-2">
            {icon ? (
              <div className="shrink-0 text-foreground">{icon}</div>
            ) : null}
            <DrawerTitle className="text-lg font-bold text-foreground">
              {title}
            </DrawerTitle>
            {headerAction ? (
              <div className="ml-auto shrink-0">{headerAction}</div>
            ) : null}
          </div>
          {description ? (
            <DrawerDescription className="text-xs text-muted-foreground text-left">
              {description}
            </DrawerDescription>
          ) : (
            <DrawerDescription className="sr-only">
              {typeof title === "string" ? title : "Detail sheet"}
            </DrawerDescription>
          )}
        </DrawerHeader>

        <div className="flex-1 overflow-y-auto px-5 pb-6">{children}</div>

        {footer ? (
          <DrawerFooter className="mt-auto shrink-0 border-t border-border/60 bg-card px-5 pt-3 pb-5">
            {footer}
          </DrawerFooter>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}

export { DrawerClose };
