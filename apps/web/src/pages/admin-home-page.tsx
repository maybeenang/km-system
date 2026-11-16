import { useNavigate } from "react-router-dom";
import { Lock, MapPin, Receipt, Tag } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { useProfitQuery } from "@/hooks/use-expenses";
import { useWorkOrdersInfiniteQuery } from "@/hooks/use-work-orders";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SettingsMenuItem } from "@/components/ui/settings-menu-item";
import { BottomNav } from "@/components/layout/bottom-nav";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";
import { PERMISSIONS } from "@bengkel/shared";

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
  const canManageAccess = useAuthStore((s) =>
    s.hasPermission(PERMISSIONS.CMS_MANAGE_ACCESS),
  );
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
        {branches.length > 0 && !canManageAccess && (
          <Tabs
            value={selectedBranchId?.toString() ?? "all"}
            onValueChange={(value) =>
              setFilters({ branchId: value === "all" ? undefined : Number(value) })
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
        {branches.length > 0 && canManageAccess && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setFilters({ branchId: undefined })}
              className={cn(
                "shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors cursor-pointer",
                selectedBranchId === undefined
                  ? "bg-foreground text-card"
                  : "border border-border bg-card text-foreground",
              )}
            >
              Semua cabang
            </button>
            {branches.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setFilters({ branchId: b.id })}
                className={cn(
                  "shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors cursor-pointer",
                  selectedBranchId === b.id
                    ? "bg-foreground text-card"
                    : "border border-border bg-card text-foreground",
                )}
              >
                {b.name}
              </button>
            ))}
          </div>
        )}

        {/* Dark Kas Bersih Card */}
        <div className="rounded-2xl bg-foreground p-5 text-card space-y-4">
          <div className="flex items-center justify-between text-xs text-card/70">
            <span>Kas bersih</span>
            <span>Periode berjalan</span>
          </div>
          <p className="text-3xl font-extrabold tracking-tight">
            {formatRupiah(profit?.netProfit ?? 0)}
          </p>
          <div className="divide-y divide-card/15 border-t border-card/15 pt-2">
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-card/80">Total cash in</span>
              <span className="font-bold">
                {formatRupiah(profit?.totalIncome ?? 0)}
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-card/80">Pengeluaran</span>
              <span className="font-bold">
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
              <span className="rounded-full bg-foreground px-2 py-0.5 text-xs font-bold text-card">
                {rejectedWos.length}
              </span>
            </div>
            <SurfaceCard className="divide-y divide-border/60">
              {rejectedWos.map((wo) => (
                <div key={wo.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-semibold text-destructive">
                      Ditolak
                    </span>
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
              onClick={() => navigate("/closings")}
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
    </div>
  );
}
