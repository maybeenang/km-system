import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, MapPin, Receipt, Tag } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { useProfitQuery } from "@/hooks/use-expenses";
import { useWorkOrdersInfiniteQuery } from "@/hooks/use-work-orders";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ReassignWorkOrderSheet } from "@/components/work-orders/reassign-work-order-sheet";
import type { WorkOrderItem } from "@/services/work-order-service";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SettingsMenuItem } from "@/components/ui/settings-menu-item";
import { BottomNav } from "@/components/layout/bottom-nav";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

export function AdminHomePage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const [reassigningWo, setReassigningWo] = useState<WorkOrderItem | null>(null);
  const { data: branchPages } = useBranchesInfiniteQuery(50);
  const branches = branchPages?.pages.flatMap((p) => p.data) ?? [];

  const { params, setFilters } = useUrlFilters();
  const selectedBranchId = positiveIdParam(params, "branchId");

  const { data: profit } = useProfitQuery(selectedBranchId);
  const { data: rejectedPages } = useWorkOrdersInfiniteQuery(
    { branchId: selectedBranchId, workStatus: "REJECTED" },
    5,
  );
  const rejectedWos = rejectedPages?.pages.flatMap((p) => p.data) ?? [];

  if (!user) return null;

  return (
    <div className="min-h-screen bg-background px-5 pt-6 pb-28">
      <div className="mx-auto w-full max-w-md space-y-6">
        {/* Header */}
        <header className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">Selamat pagi,</p>
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
              {user.name}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => navigate("/profile")}
            aria-label="Profil"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-bold text-primary cursor-pointer"
          >
            {getInitials(user.name)}
          </button>
        </header>

        {/* Branch Selector */}
        {branches.length > 0 && (
          <Tabs
            value={selectedBranchId?.toString() ?? "all"}
            onValueChange={(value) =>
              setFilters({
                branchId: value === "all" ? undefined : Number(value),
              })
            }
          >
            <TabsList className="max-w-full justify-start overflow-x-auto">
              <TabsTrigger value="all" className="shrink-0 flex-none">
                Semua cabang
              </TabsTrigger>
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
        {/* Dark Kas Bersih Card */}
        <div className="space-y-4 rounded-[26px] bg-foreground p-5 text-card shadow-[0_12px_24px_rgba(22,21,15,0.14)]">
          <div className="flex items-center justify-between text-xs text-card/70">
            <span>Kas bersih</span>
            <span>Periode berjalan</span>
          </div>
          <p className="font-display text-[40px] leading-none font-bold tracking-tight tabular-nums">
            {formatRupiah(profit?.netProfit ?? 0)}
          </p>
          <div className="divide-y divide-card/15 border-t border-card/15 pt-2">
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-card/80">Total cash in</span>
              <span className="font-display text-lg font-semibold tabular-nums">
                {formatRupiah(profit?.totalIncome ?? 0)}
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-card/80">Pengeluaran</span>
              <span className="font-display text-lg font-semibold tabular-nums">
                - {formatRupiah(profit?.totalExpense ?? 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Perlu Tindakan */}
        {rejectedWos.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-foreground">
                Perlu tindakan
              </h2>
              <Badge variant="count">
                {rejectedWos.length}
              </Badge>
            </div>
            <SurfaceCard className="divide-y divide-border/60">
              {rejectedWos.map((wo) => (
                <div key={wo.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <Badge variant="destructive">
                      Ditolak
                    </Badge>
                    <span className="font-mono text-xs text-muted-foreground">
                      #{wo.id}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-foreground">
                    {wo.plateNumber}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {wo.vehicleInfo || wo.description || "-"}
                  </p>
                  {wo.rejectReason && (
                    <p className="text-xs text-destructive">
                      Alasan: {wo.rejectReason}
                    </p>
                  )}
                  {hasPermission(PERMISSIONS.WO_ASSIGN) && wo.closingId === null && (
                    <Button type="button" className="mt-3 w-full" onClick={() => setReassigningWo(wo)}>
                      Tugaskan ulang
                    </Button>
                  )}
                </div>
              ))}
            </SurfaceCard>
          </section>
        )}

        {/* Aksi Cepat */}
        <section className="space-y-2.5">
          <h2 className="text-base font-bold text-foreground">Aksi cepat</h2>
          <SurfaceCard className="divide-y divide-border/60">
            <SettingsMenuItem
              icon={Receipt}
              title="Catat pengeluaran"
              description="Tambah catatan kas keluar cabang"
              onClick={() => navigate("/expenses")}
            />
            <SettingsMenuItem
              icon={Tag}
              title="Semua pekerjaan"
              description="Pantau status & pembayaran WO"
              onClick={() => navigate("/work-orders")}
            />
            <SettingsMenuItem
              icon={Lock}
              title="Tutup buku"
              description="Rekap & kunci periode bulanan"
              onClick={() => navigate("/expenses?tab=closings")}
            />
            <SettingsMenuItem
              icon={MapPin}
              title="Pantau lokasi"
              description="Lihat posisi karyawan aktif"
              onClick={() => navigate("/locations")}
            />
          </SurfaceCard>
        </section>
      </div>

      <BottomNav />
      <ReassignWorkOrderSheet workOrder={reassigningWo} onClose={() => setReassigningWo(null)} />
    </div>
  );
}
