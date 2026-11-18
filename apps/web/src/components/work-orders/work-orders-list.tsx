import { Search, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SurfaceCard } from "@/components/ui/surface-card";
import { WorkOrderListItem } from "./work-order-list-item";
import type { WorkOrdersPageModel } from "@/hooks/use-work-orders-page";

export function WorkOrdersSearch({ model }: { model: WorkOrdersPageModel }) {
  return (
    <div className="flex gap-2">
      <div className="relative flex-1">
        <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={model.search}
          onChange={(e) => model.changeSearch(e.target.value)}
          aria-label="Cari pekerjaan berdasarkan client, showroom, pelaksana, plat nomor, atau kendaraan"
          placeholder="Cari client, showroom, pelaksana..."
          className="h-12 rounded-2xl bg-card pl-11"
        />
      </div>
      <button
        type="button"
        onClick={() => model.setState({ filterOpen: true })}
        aria-label="Filter pekerjaan"
        className={cn(
          "relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-foreground text-card transition-colors hover:bg-foreground/85 cursor-pointer",
        )}
      >
        <SlidersHorizontal className="h-5 w-5" />
        {model.activeFilterCount > 0 && (
          <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-lg border border-foreground bg-primary text-[10px] font-bold text-primary-foreground">
            {model.activeFilterCount}
          </span>
        )}
      </button>
    </div>
  );
}

export function WorkOrdersList({ model }: { model: WorkOrdersPageModel }) {
  const { state, query } = model;
  if (query.isLoading)
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Memuat pekerjaan...
      </p>
    );
  if (!model.workOrders.length)
    return (
      <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
        {state.selecting
          ? "Tidak ada pekerjaan yang dapat dipilih pada daftar yang dimuat."
          : "Tidak ada pekerjaan yang cocok dengan filter."}
      </SurfaceCard>
    );
  return (
    <SurfaceCard className="divide-y divide-border/60">
      {model.workOrders.map((wo) => (
        <WorkOrderListItem
          key={wo.id}
          workOrder={wo}
          userId={model.userId}
          isSelecting={state.selecting}
          selected={state.selected.has(wo.id)}
          acceptPending={model.accept.isPending}
          onOpen={() => model.setState({ detailId: wo.id })}
          onToggleSelection={() => model.toggle(wo.id)}
          onAccept={() => model.accept.mutate(wo.id)}
          onReject={() => model.setState({ rejecting: wo })}
          onComplete={() => model.setState({ completing: wo })}
        />
      ))}
    </SurfaceCard>
  );
}

export function WorkOrdersPagination({
  model,
}: {
  model: WorkOrdersPageModel;
}) {
  if (!model.query.hasNextPage) return null;
  return (
    <div
      ref={model.loadMoreRef}
      className="py-2 text-center"
      aria-live="polite"
    >
      {model.query.isFetchingNextPage && (
        <p className="text-sm text-muted-foreground">Memuat pekerjaan...</p>
      )}
      {model.query.isFetchNextPageError && (
        <Button type="button" variant="outline" onClick={model.retry}>
          Gagal memuat. Coba lagi
        </Button>
      )}
    </div>
  );
}
