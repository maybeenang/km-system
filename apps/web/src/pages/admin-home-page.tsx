import { PageRefreshButton } from "@/components/layout/page-refresh";
import {
  getInitials,
  formatDate,
  formatJakartaDate,
  formatRupiah,
} from "@/lib/format";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, MapPin, Receipt, Tag } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchScope } from "@/hooks/use-branch-scope";
import { useProfitQuery } from "@/hooks/use-expenses";
import {
  useReceivablesSummary,
  useWorkOrdersInfiniteQuery,
} from "@/hooks/use-work-orders";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ReassignWorkOrderSheet } from "@/components/work-orders/reassign-work-order-sheet";
import type { WorkOrderItem } from "@/services/work-order-service";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SettingsMenuItem } from "@/components/ui/settings-menu-item";
import { BottomNav } from "@/components/layout/bottom-nav";
import { DashboardCharts } from "@/components/dashboard/dashboard-charts";

export function AdminHomePage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const [reassigningWo, setReassigningWo] = useState<WorkOrderItem | null>(
    null,
  );
  const {
    branches,
    branchId: selectedBranchId,
    showAllOption,
    hasBranches,
    setBranchId,
    isLoading: loadingBranches,
    isError: branchesError,
  } = useBranchScope();

  const today = formatJakartaDate(new Date());
  const canViewReceivables = hasPermission(PERMISSIONS.EXP_VIEW_ALL);
  const receivables = useReceivablesSummary(
    selectedBranchId,
    canViewReceivables && hasBranches,
  );
  const { data: profit, isError: profitError } = useProfitQuery(
    selectedBranchId,
    hasBranches,
    {
      startDate: `${today.slice(0, 7)}-01`,
      endDate: today,
    },
  );
  const { data: rejectedPages } = useWorkOrdersInfiniteQuery(
    { branchId: selectedBranchId, workStatus: "REJECTED" },
    5,
    hasBranches,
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
          <div className="flex shrink-0 items-center gap-2">
            <PageRefreshButton />
            <button
              type="button"
              onClick={() => navigate("/profile")}
              aria-label="Profil"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-bold text-primary cursor-pointer"
            >
              {getInitials(user.name)}
            </button>
          </div>
        </header>

        {/* Branch Selector */}
        {branches.length > 1 && (
          <Tabs
            value={selectedBranchId ? String(selectedBranchId) : "all"}
            onValueChange={(value) =>
              setBranchId(value === "all" ? undefined : Number(value))
            }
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
        {/* Dark Kas Bersih Card */}
        <div className="space-y-4 rounded-[26px] bg-foreground p-5 text-card shadow-[0_12px_24px_rgba(22,21,15,0.14)]">
          <div className="flex items-center justify-between text-xs text-card/70">
            <span>Kas bersih</span>
            <span>1 – {formatDate(today)}</span>
          </div>
          <p className="font-display text-[40px] leading-none font-bold tracking-tight tabular-nums">
            {profit ? formatRupiah(profit.netProfit) : "—"}
          </p>
          <div className="divide-y divide-card/15 border-t border-card/15 pt-2">
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-card/80">Total cash in</span>
              <span className="font-display text-lg font-semibold tabular-nums">
                {profit ? formatRupiah(profit.totalIncome) : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-card/80">Pengeluaran</span>
              <span className="font-display text-lg font-semibold tabular-nums">
                {profit ? `- ${formatRupiah(profit.totalExpense)}` : "—"}
              </span>
            </div>
            {canViewReceivables && (
              <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="text-card/80">Piutang</p>
                  <p className="text-xs text-card/60">
                    {receivables.isError
                      ? "Gagal memuat piutang"
                      : receivables.data
                        ? `${receivables.data.count} pekerjaan · semua periode`
                        : "Memuat piutang..."}
                  </p>
                </div>
                <span className="shrink-0 font-display text-lg font-semibold tabular-nums">
                  {receivables.data?.total != null
                    ? formatRupiah(receivables.data.total)
                    : "—"}
                </span>
              </div>
            )}
          </div>
          {profitError && (
            <p role="alert" className="text-xs text-card/80">
              Gagal memuat ringkasan kas.
            </p>
          )}
        </div>

        {/* Perlu Tindakan */}
        {rejectedWos.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-foreground">
                Perlu tindakan
              </h2>
              <Badge variant="count">{rejectedWos.length}</Badge>
            </div>
            <SurfaceCard className="divide-y divide-border/60">
              {rejectedWos.map((wo) => (
                <div key={wo.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <Badge variant="destructive">Ditolak</Badge>
                    <span className="font-mono text-xs text-muted-foreground">
                      #{wo.id}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-foreground">
                    {wo.plateNumber || wo.clientName || `WO #${wo.id}`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {wo.vehicleInfo || wo.description || "-"}
                  </p>
                  {wo.rejectReason && (
                    <p className="text-xs text-destructive">
                      Alasan: {wo.rejectReason}
                    </p>
                  )}
                  {hasPermission(PERMISSIONS.WO_ASSIGN) &&
                    wo.closingId === null && (
                      <Button
                        type="button"
                        className="mt-3 w-full"
                        onClick={() => setReassigningWo(wo)}
                      >
                        Tugaskan ulang
                      </Button>
                    )}
                </div>
              ))}
            </SurfaceCard>
          </section>
        )}

        {hasBranches ? (
          <DashboardCharts branchId={selectedBranchId} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {loadingBranches
              ? "Memuat cabang..."
              : branchesError
                ? "Gagal memuat cabang."
                : "Tidak ada cabang tersedia."}
          </p>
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
              onClick={() => navigate("/closings")}
            />
            {hasPermission(PERMISSIONS.LOCATION_VIEW) && (
              <SettingsMenuItem
                icon={MapPin}
                title="Pantau lokasi"
                description="Lihat posisi karyawan aktif"
                onClick={() => navigate("/locations")}
              />
            )}
          </SurfaceCard>
        </section>
      </div>

      <BottomNav />
      <ReassignWorkOrderSheet
        workOrder={reassigningWo}
        onClose={() => setReassigningWo(null)}
      />
    </div>
  );
}
