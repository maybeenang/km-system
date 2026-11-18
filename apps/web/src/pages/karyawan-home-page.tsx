import { getInitials } from "@/lib/format";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, LogIn, LogOut, MapPin, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate, formatRupiah } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";
import {
  useAttendanceMeQuery,
  useCheckInMutation,
  useCheckOutMutation,
  usePauseMutation,
} from "@/hooks/use-home";
import {
  useAcceptWorkOrderMutation,
  useMyCompletedWorkOrdersSummary,
  useWorkOrdersInfiniteQuery,
} from "@/hooks/use-work-orders";
import { Button } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Badge } from "@/components/ui/badge";
import { BottomNav } from "@/components/layout/bottom-nav";
import { RejectWorkOrderSheet } from "@/components/work-orders/reject-work-order-sheet";
import { CompleteWorkOrderSheet } from "@/components/work-orders/complete-work-order-sheet";
import { PaymentStatusBadge } from "@/components/work-orders/wo-badges";
import { WoDetailSheet } from "@/components/work-orders/wo-detail-sheet";
import { woClientTitle } from "@/lib/format";
import type { WorkOrderItem } from "@/services/work-order-service";

export function KaryawanHomePage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { data: attendance } = useAttendanceMeQuery();
  const checkInMutation = useCheckInMutation();
  const pauseMutation = usePauseMutation();
  const checkOutMutation = useCheckOutMutation();
  const acceptWoMutation = useAcceptWorkOrderMutation();
  const completedSummary = useMyCompletedWorkOrdersSummary(user?.id);
  const [rejectingWo, setRejectingWo] = useState<WorkOrderItem | null>(null);
  const [completingWo, setCompletingWo] = useState<WorkOrderItem | null>(null);
  const [detailWoId, setDetailWoId] = useState<number | null>(null);

  const { data: assignedPages } = useWorkOrdersInfiniteQuery(
    { workStatus: "PENDING", assignedTo: user?.id },
    10,
  );
  const { data: doingPages } = useWorkOrdersInfiniteQuery(
    { workStatus: "DOING", assignedTo: user?.id },
    10,
  );
  const { data: donePages } = useWorkOrdersInfiniteQuery(
    { workStatus: "DONE", assignedTo: user?.id },
    10,
  );

  const assignedWos = assignedPages?.pages.flatMap((p) => p.data) ?? [];
  const doingWos = doingPages?.pages.flatMap((p) => p.data) ?? [];
  const doneWos = donePages?.pages.flatMap((p) => p.data) ?? [];
  // List is ordered newest first; show only the most recent few.
  const latestDoneWos = doneWos.slice(0, 5);
  const detailWo =
    detailWoId !== null
      ? (doneWos.find((w) => w.id === detailWoId) ?? null)
      : null;
  const taskCount = assignedWos.length + doingWos.length;

  if (!user) return null;

  const defaultBranchId = user.branchIds[0] ?? 1;
  const status = attendance?.status ?? "CHECKED_OUT";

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

        {/* Attendance Card */}
        <SurfaceCard
          className={cn(
            "space-y-4 p-5",
            status === "CHECKED_IN" &&
              "border-primary bg-primary shadow-[0_10px_24px_rgba(180,130,0,0.15)]",
          )}
        >
          <div className="flex items-center justify-between">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
                status === "CHECKED_IN"
                  ? "bg-foreground text-card"
                  : status === "PAUSED"
                    ? "bg-muted text-foreground"
                    : "bg-muted text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  status === "CHECKED_IN"
                    ? "bg-green-400"
                    : "bg-muted-foreground",
                )}
              />
              {status === "CHECKED_IN"
                ? "Sedang bertugas"
                : status === "PAUSED"
                  ? "Sedang jeda"
                  : "Belum bertugas"}
            </span>
          </div>

          <div className="flex items-end gap-3">
            <span
              className={cn(
                "font-display text-[52px] leading-none font-bold tabular-nums text-subtle",
                status === "CHECKED_IN" && "text-foreground",
              )}
            >
              {completedSummary.data?.count ?? "—"}
            </span>
            <div>
              <p className="text-sm font-bold text-foreground">
                Selesai bulan ini
              </p>
              <p className="text-xs text-muted-foreground">
                {completedSummary.isError
                  ? "Gagal memuat jumlah"
                  : "Periode berjalan"}
              </p>
            </div>
          </div>

          {status === "CHECKED_OUT" ? (
            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={checkInMutation.isPending}
              onClick={() => checkInMutation.mutate(defaultBranchId)}
            >
              <LogIn className="h-5 w-5" />
              <span>
                {checkInMutation.isPending
                  ? "Memproses..."
                  : "Check-in sekarang"}
              </span>
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="flex-1"
                disabled={pauseMutation.isPending}
                onClick={() => pauseMutation.mutate()}
              >
                {status === "PAUSED" ? (
                  <>
                    <Play className="h-4 w-4" />
                    <span>Lanjut</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4" />
                    <span>Jeda</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="inverse"
                size="lg"
                className="flex-1"
                disabled={checkOutMutation.isPending}
                onClick={() => checkOutMutation.mutate()}
              >
                <LogOut className="h-4 w-4" />
                <span>Check-out</span>
              </Button>
            </div>
          )}

          <div
            className={cn(
              "flex items-center gap-2 text-xs text-muted-foreground",
              status === "CHECKED_IN" && "text-foreground/75",
            )}
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>
              {status === "CHECKED_IN"
                ? "Pelacakan lokasi aktif"
                : status === "PAUSED"
                  ? "Pelacakan lokasi dijeda"
                  : "Lokasi baru dibagikan setelah kamu check-in"}
            </span>
          </div>
        </SurfaceCard>

        {/* Tugas: menunggu konfirmasi + sedang dikerjakan (hidden when empty) */}
        {taskCount > 0 && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-foreground">Tugas</h2>
              <Badge variant="count">{taskCount}</Badge>
            </div>

            <div className="space-y-3">
              {doingWos.map((wo) => (
                <SurfaceCard key={wo.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <Badge variant="progress">Sedang dikerjakan</Badge>
                    <span className="font-mono text-xs text-muted-foreground">
                      #{wo.id}
                    </span>
                  </div>
                  <div>
                    <p className="text-base font-bold text-foreground">
                      {wo.plateNumber}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {wo.vehicleInfo || wo.description || "-"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    className="w-full"
                    onClick={() => setCompletingWo(wo)}
                  >
                    <span>Selesaikan</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </SurfaceCard>
              ))}
              {assignedWos.map((wo) => (
                <SurfaceCard key={wo.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <Badge variant="info">Menunggu konfirmasi</Badge>
                    <span className="font-mono text-xs text-muted-foreground">
                      #{wo.id}
                    </span>
                  </div>
                  <div>
                    <p className="text-base font-bold text-foreground">
                      {wo.plateNumber}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {wo.vehicleInfo || wo.description || "-"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      className="flex-1"
                      disabled={acceptWoMutation.isPending}
                      onClick={() => setRejectingWo(wo)}
                    >
                      Tolak
                    </Button>
                    <Button
                      type="button"
                      className="flex-1"
                      disabled={acceptWoMutation.isPending}
                      onClick={() => acceptWoMutation.mutate(wo.id)}
                    >
                      <span>Terima tugas</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </SurfaceCard>
              ))}
            </div>
          </section>
        )}

        {/* Pekerjaan terakhir yang sudah diselesaikan */}
        {latestDoneWos.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-foreground">
                Pekerjaan terakhir
              </h2>
              <button
                type="button"
                onClick={() => navigate("/work-orders")}
                className="flex items-center gap-1 text-xs font-semibold text-foreground underline-offset-2 hover:underline cursor-pointer"
              >
                <span>Lihat semua</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <SurfaceCard className="divide-y divide-border/60">
              {latestDoneWos.map((wo) => (
                <button
                  key={wo.id}
                  type="button"
                  onClick={() => setDetailWoId(wo.id)}
                  className="block w-full space-y-2 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-[22px] last:rounded-b-[22px]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="truncate text-sm font-bold text-foreground">
                      {woClientTitle(wo)}
                    </p>
                    {wo.totalAmount !== null && (
                      <span className="shrink-0 font-display text-base font-semibold tabular-nums text-foreground">
                        {formatRupiah(wo.totalAmount)}
                      </span>
                    )}
                  </div>
                  {wo.vehicleInfo && (
                    <p className="truncate text-xs text-muted-foreground">
                      {wo.vehicleInfo}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {wo.plateNumber && (
                      <span className="rounded-md bg-foreground px-2 py-0.5 font-display text-xs font-bold tracking-wide text-card">
                        {wo.plateNumber}
                      </span>
                    )}
                    <PaymentStatusBadge status={wo.paymentStatus} />
                    <span className="ml-auto text-xs text-muted-foreground">
                      {formatDate(wo.updatedAt)}
                    </span>
                  </div>
                </button>
              ))}
            </SurfaceCard>
          </section>
        )}
      </div>

      <BottomNav />

      <RejectWorkOrderSheet
        workOrder={rejectingWo}
        onClose={() => setRejectingWo(null)}
      />
      <CompleteWorkOrderSheet
        workOrder={completingWo}
        onClose={() => setCompletingWo(null)}
      />
      <WoDetailSheet workOrder={detailWo} onClose={() => setDetailWoId(null)} />
    </div>
  );
}
