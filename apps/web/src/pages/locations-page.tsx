import { PageRefreshButton } from "@/components/layout/page-refresh";
import { useState } from "react";
import { ChevronRight, MapPin } from "lucide-react";
import type { EmployeeLocation } from "@bengkel/shared";
import { useBranchScope } from "@/hooks/use-branch-scope";
import { useEmployeeLocations } from "@/hooks/use-locations";
import { formatDateTime, getInitials } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BottomNav } from "@/components/layout/bottom-nav";
import {
  isValidLocationPoint,
  LocationMap,
} from "@/components/locations/location-map";
import { LocationHistorySheet } from "@/components/locations/location-history-sheet";

export function LocationsPage() {
  const {
    branchId,
    branches,
    showAllOption,
    hasBranches,
    setBranchId,
    isLoading: loadingBranches,
    isError: branchesError,
  } = useBranchScope();
  const query = useEmployeeLocations(branchId, hasBranches);
  const employees = query.data?.pages.flatMap((page) => page.data) ?? [];
  const [selected, setSelected] = useState<EmployeeLocation | null>(null);
  const points = employees
    .filter(
      (employee) =>
        employee.status !== "CHECKED_OUT" &&
        employee.lat !== null &&
        employee.lng !== null,
    )
    .map((employee) => ({
      id: employee.id,
      lat: employee.lat!,
      lng: employee.lng!,
      label: employee.userName,
    }))
    .filter(isValidLocationPoint);
  return (
    <main className="min-h-screen bg-background px-5 pt-6 pb-28">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Pantau lokasi
          </h1>
          <PageRefreshButton />
        </div>
        {branches.length > 1 && (
          <Tabs
            value={branchId ? String(branchId) : "all"}
            onValueChange={(value) => {
              setSelected(null);
              setBranchId(value === "all" ? undefined : Number(value));
            }}
          >
            <TabsList className="max-w-full justify-start overflow-x-auto">
              {showAllOption && (
                <TabsTrigger value="all" className="shrink-0 flex-none">
                  Semua cabang
                </TabsTrigger>
              )}
              {branches.map((branch) => (
                <TabsTrigger
                  key={branch.id}
                  value={String(branch.id)}
                  className="shrink-0 flex-none"
                >
                  {branch.name}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
        {!hasBranches ? (
          <p className="text-sm text-muted-foreground">
            {loadingBranches
              ? "Memuat cabang..."
              : branchesError
                ? "Gagal memuat cabang."
                : "Tidak ada cabang tersedia."}
          </p>
        ) : query.isError ? (
          <Alert variant="destructive">
            <AlertDescription>Gagal memuat lokasi karyawan.</AlertDescription>
          </Alert>
        ) : query.isLoading ? (
          <p className="text-sm text-muted-foreground">Memuat lokasi...</p>
        ) : (
          <>
            {points.length > 0 ? (
              <LocationMap points={points} />
            ) : (
              <SurfaceCard className="flex flex-col items-center gap-2 p-6 text-center text-sm text-muted-foreground">
                <MapPin />
                <p>Belum ada lokasi karyawan aktif yang tersedia.</p>
              </SurfaceCard>
            )}
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-bold">Karyawan</h2>
              <span className="text-xs text-muted-foreground">
                {employees.length} ditampilkan
              </span>
            </div>
            {employees.length === 0 ? (
              <SurfaceCard className="p-4 text-sm text-muted-foreground">
                Belum ada riwayat check-in.
              </SurfaceCard>
            ) : (
              <SurfaceCard className="divide-y divide-border px-4">
                {employees.map((employee) => (
                  <button
                    key={employee.id}
                    type="button"
                    onClick={() => setSelected(employee)}
                    className="flex w-full cursor-pointer items-center gap-3 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">
                      {getInitials(employee.userName)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">
                        {employee.userName}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {employee.recordedAt
                          ? `Lokasi terakhir ${formatDateTime(employee.recordedAt)} WIB`
                          : "Belum ada lokasi"}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {branches.find(
                          (branch) => branch.id === employee.branchId,
                        )?.name ?? `Cabang #${employee.branchId}`}
                      </span>
                    </span>
                    <Badge
                      variant={
                        employee.status === "CHECKED_IN" ? "success" : "neutral"
                      }
                    >
                      {employee.status === "CHECKED_IN"
                        ? "Check-in"
                        : employee.status === "PAUSED"
                          ? "Jeda"
                          : "Check-out"}
                    </Badge>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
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
          </>
        )}
        <p className="text-xs text-muted-foreground">
          Lokasi dikirim saat karyawan check-in dan aplikasi terbuka serta
          terlihat. Waktu menunjukkan pembaruan terakhir.
        </p>
      </div>
      <BottomNav />
      {selected && (
        <LocationHistorySheet
          employee={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </main>
  );
}
