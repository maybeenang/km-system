import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, Plus, Search } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { useClientsInfiniteQuery } from "@/hooks/use-clients";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { getInitials } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";
import { CreateClientSheet } from "@/components/clients/create-client-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";

export function ClientsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const { params, setFilters } = useUrlFilters();
  const search = params.get("q") ?? "";
  const debounced = useDebouncedValue(search);
  const query = useClientsInfiniteQuery(
    { q: debounced.trim() || undefined },
    20,
  );
  const [createOpen, setCreateOpen] = useState(false);
  const clients = query.data?.pages.flatMap((page) => page.data) ?? [];
  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <PageHeader title="" backTo="/work-orders" />
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight">
            Client
          </h1>
          <p className="text-sm text-muted-foreground">
            Cari client dan lihat riwayat pekerjaan.
          </p>
        </div>
        <div className="relative">
          <Search className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(event) => setFilters({ q: event.target.value })}
            aria-label="Cari nama, showroom, atau nomor HP client"
            placeholder="Cari nama, showroom, atau nomor HP..."
            className="h-12 bg-card pl-11"
          />
        </div>
        {hasPermission(PERMISSIONS.WO_CREATE) && (
          <Button type="button" size="lg" onClick={() => setCreateOpen(true)}>
            <Plus data-icon="inline-start" />
            Tambah client
          </Button>
        )}
        {query.isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat client...
          </p>
        ) : query.isError ? (
          <Alert variant="destructive">
            <AlertDescription>Gagal memuat client.</AlertDescription>
          </Alert>
        ) : !clients.length ? (
          <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
            Tidak ada client yang cocok.
          </SurfaceCard>
        ) : (
          <SurfaceCard className="divide-y divide-border/60">
            {clients.map((client) => (
              <button
                key={client.id}
                type="button"
                onClick={() =>
                  navigate(`/clients/${client.id}`, {
                    state: { from: location.pathname + location.search },
                  })
                }
                className="flex w-full cursor-pointer items-center gap-3 p-4 text-left transition-colors first:rounded-t-[22px] last:rounded-b-[22px] hover:bg-muted/30"
              >
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-bold text-primary"
                >
                  {getInitials(client.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">
                    {client.name}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[client.showroomName, client.phone]
                      .filter(Boolean)
                      .join(" · ") || "Belum ada detail kontak"}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </SurfaceCard>
        )}
        {query.hasNextPage && (
          <Button
            type="button"
            variant="outline"
            disabled={query.isFetchingNextPage}
            onClick={() => query.fetchNextPage()}
          >
            {query.isFetchingNextPage ? "Memuat..." : "Muat lebih banyak"}
          </Button>
        )}
        <CreateClientSheet open={createOpen} onOpenChange={setCreateOpen} />
      </div>
    </div>
  );
}
