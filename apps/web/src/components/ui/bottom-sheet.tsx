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
import { Button } from "./button";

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
          "mx-auto flex max-h-[92dvh] w-full max-w-md flex-col border-border bg-card",
          className,
        )}
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-3 mb-1 h-1 w-10 shrink-0 rounded-full bg-border"
        />
        <DrawerHeader className="shrink-0 px-5 pt-2 pb-2 text-left">
          <div className="flex items-center gap-2">
            {icon ? (
              <div className="shrink-0 text-foreground">{icon}</div>
            ) : null}
            <DrawerTitle className="font-display text-2xl leading-tight font-bold tracking-tight text-foreground">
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

        <div data-slot="bottom-sheet-body" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-2 pb-6">
          {children}
        </div>

        {footer ? (
          <DrawerFooter className="mt-auto shrink-0 border-t border-border bg-card px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {footer}
          </DrawerFooter>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}

/** A native form with the spacing shared by sheet forms. */
export function BottomSheetForm({ className, ...props }: React.ComponentProps<"form">) {
  return <form className={cn("space-y-4", className)} {...props} />;
}

/** A submit action associated with a form in the scrollable sheet body. */
export function BottomSheetSubmit({ className, ...props }: React.ComponentProps<typeof Button>) {
  return <Button {...props} type="submit" size="lg" className={cn("w-full", className)} />;
}

export { DrawerClose };
