import { PageRefreshButton } from "@/components/layout/page-refresh";
import { getInitials } from "@/lib/format";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  LogIn,
  LogOut,
  MapPin,
  Pause,
  Play,
  Plus,
} from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import { formatDate, formatRupiah } from "@/lib/format";
import { requestCurrentPosition } from "@/lib/geolocation";
import { locationService } from "@/services/location-service";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchScope } from "@/hooks/use-branch-scope";
import { useLocationTrackingStore } from "@/stores/location-tracking-store";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getApiErrorMessage } from "@/lib/error";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Badge } from "@/components/ui/badge";
import { BottomNav } from "@/components/layout/bottom-nav";
import { RejectWorkOrderSheet } from "@/components/work-orders/reject-work-order-sheet";
import { CompleteWorkOrderSheet } from "@/components/work-orders/complete-work-order-sheet";
import { CreateWorkOrderSheet } from "@/components/work-orders/create-work-order-sheet";
import { PaymentStatusBadge } from "@/components/work-orders/wo-badges";
import { WoDetailSheet } from "@/components/work-orders/wo-detail-sheet";
import { WorkOrderListItem } from "@/components/work-orders/work-order-list-item";
import { ClientLink } from "@/components/clients/client-link";
import type { WorkOrderItem } from "@/services/work-order-service";

export function KaryawanHomePage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canCreate = hasPermission(PERMISSIONS.WO_CREATE);
  const canAssign = hasPermission(PERMISSIONS.WO_ASSIGN);
  const branchScope = useBranchScope();
  const trackingState = useLocationTrackingStore((s) => s.state);
  const setTrackingState = useLocationTrackingStore((s) => s.setState);
  const setGestureInFlight = useLocationTrackingStore(
    (s) => s.setGestureInFlight,
  );
  const { data: attendance } = useAttendanceMeQuery();
  const checkInMutation = useCheckInMutation();
  const pauseMutation = usePauseMutation();
  const checkOutMutation = useCheckOutMutation();
  const acceptWoMutation = useAcceptWorkOrderMutation();
  const completedSummary = useMyCompletedWorkOrdersSummary(
    user?.id,
    branchScope.branchId,
  );
  const [rejectingWo, setRejectingWo] = useState<WorkOrderItem | null>(null);
  const [completingWo, setCompletingWo] = useState<WorkOrderItem | null>(null);
  const [detailWoId, setDetailWoId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const { data: assignedPages } = useWorkOrdersInfiniteQuery(
    {
      workStatus: "PENDING",
      assignedTo: user?.id,
      branchId: branchScope.branchId,
    },
    10,
    !!branchScope.branchId,
  );
  const { data: doingPages } = useWorkOrdersInfiniteQuery(
    {
      workStatus: "DOING",
      assignedTo: user?.id,
      branchId: branchScope.branchId,
    },
    10,
    !!branchScope.branchId,
  );
  const { data: donePages } = useWorkOrdersInfiniteQuery(
    {
      workStatus: "DONE",
      assignedTo: user?.id,
      branchId: branchScope.branchId,
    },
    10,
    !!branchScope.branchId,
  );

  const assignedWos = assignedPages?.pages.flatMap((p) => p.data) ?? [];
  const doingWos = doingPages?.pages.flatMap((p) => p.data) ?? [];
  const doneWos = donePages?.pages.flatMap((p) => p.data) ?? [];
  // List is ordered newest first; show only the most recent few.
  const latestDoneWos = doneWos.slice(0, 5);
  const detailWo =
    detailWoId !== null
      ? ([...doneWos, ...doingWos, ...assignedWos].find(
          (w) => w.id === detailWoId,
        ) ?? null)
      : null;
  const taskCount = assignedWos.length + doingWos.length;

  if (!user) return null;

  const status = attendance?.status ?? "CHECKED_OUT";
  const isAttendancePending =
    checkInMutation.isPending ||
    pauseMutation.isPending ||
    checkOutMutation.isPending;
  const mustCheckInToCreate = !canAssign && status !== "CHECKED_IN";

  const resetAttendanceErrors = () => {
    checkInMutation.reset();
    pauseMutation.reset();
    checkOutMutation.reset();
  };

  const handleCheckIn = () => {
    resetAttendanceErrors();
    setTrackingState("requesting");
    setGestureInFlight(true);
    const locationPromise = requestCurrentPosition();
    const checkInPromise = checkInMutation.mutateAsync();
    checkInPromise.catch(() => {});
    void locationPromise
      .then(async (geo) => {
        if (!geo.ok) {
          setTrackingState(geo.reason);
          return;
        }
        try {
          await checkInPromise;
          if (!navigator.onLine) {
            setTrackingState("error");
            return;
          }
          await locationService.record(geo.lat, geo.lng);
          setTrackingState(
            document.visibilityState === "visible" ? "active" : "hidden",
          );
        } catch {
          setTrackingState("error");
        }
      })
      .finally(() => {
        setGestureInFlight(false);
      });
  };

  const handleRetryLocation = () => {
    setTrackingState("requesting");
    setGestureInFlight(true);
    void requestCurrentPosition()
      .then(async (geo) => {
        if (!geo.ok) {
          setTrackingState(geo.reason);
          return;
        }
        if (!navigator.onLine) {
          setTrackingState("error");
          return;
        }
        await locationService.record(geo.lat, geo.lng);
        setTrackingState(
          document.visibilityState === "visible" ? "active" : "hidden",
        );
      })
      .catch(() => setTrackingState("error"))
      .finally(() => setGestureInFlight(false));
  };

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
        {branchScope.branches.length > 1 && (
          <Tabs
            value={String(branchScope.branchId ?? "")}
            onValueChange={(value) => branchScope.setBranchId(Number(value))}
          >
            <TabsList className="max-w-full justify-start overflow-x-auto">
              {branchScope.branches.map((branch) => (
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
              disabled={isAttendancePending || !user.branchIds.length}
              onClick={handleCheckIn}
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
                disabled={isAttendancePending}
                onClick={() => {
                  resetAttendanceErrors();
                  pauseMutation.mutate();
                }}
              >
                {status === "PAUSED" ? (
                  <>
                    <Play className="h-4 w-4" />
                    <span>{pauseMutation.isPending ? "Memproses..." : "Lanjut"}</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4" />
                    <span>{pauseMutation.isPending ? "Memproses..." : "Jeda"}</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="inverse"
                size="lg"
                className="flex-1"
                disabled={isAttendancePending}
                onClick={() => {
                  resetAttendanceErrors();
                  checkOutMutation.mutate();
                }}
              >
                <LogOut className="h-4 w-4" />
                <span>
                  {checkOutMutation.isPending ? "Memproses..." : "Check-out"}
                </span>
              </Button>
            </div>
          )}
          {!user.branchIds.length && status === "CHECKED_OUT" && (
            <Alert variant="destructive">
              <AlertDescription>
                Belum ada cabang untuk check-in. Hubungi administrator.
              </AlertDescription>
            </Alert>
          )}
          {(checkInMutation.isError ||
            pauseMutation.isError ||
            checkOutMutation.isError) && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(
                  checkInMutation.error ??
                    pauseMutation.error ??
                    checkOutMutation.error,
                  "Gagal memperbarui absensi.",
                )}
              </AlertDescription>
            </Alert>
          )}

          <div
            className={cn(
              "flex items-center justify-between gap-2 text-xs text-muted-foreground",
              status === "CHECKED_IN" && "text-foreground/75",
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span>
                {status === "CHECKED_IN"
                  ? trackingState === "active"
                    ? "Lokasi dibagikan saat aplikasi terbuka dan terlihat"
                    : trackingState === "denied"
                      ? "Izin lokasi ditolak. Check-in tetap aktif; aktifkan izin lokasi di browser/PWA."
                      : trackingState === "unavailable"
                        ? "Lokasi tidak tersedia. Periksa GPS perangkat."
                        : trackingState === "error"
                          ? "Lokasi belum terkirim. Periksa koneksi internet."
                          : trackingState === "hidden"
                            ? "Lokasi dijeda saat aplikasi tidak terlihat."
                            : "Menyiapkan lokasi..."
                  : status === "PAUSED"
                    ? "Pelacakan lokasi dijeda"
                    : "Lokasi baru dibagikan setelah kamu check-in"}
              </span>
            </div>
            {status === "CHECKED_IN" &&
              (trackingState === "denied" ||
                trackingState === "unavailable" ||
                trackingState === "error") && (
                <button
                  type="button"
                  onClick={handleRetryLocation}
                  className="shrink-0 font-semibold text-foreground underline underline-offset-2 cursor-pointer"
                >
                  Coba lagi
                </button>
              )}
          </div>
        </SurfaceCard>

        {canCreate && branchScope.branchId && (
          <div className="space-y-2">
            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={mustCheckInToCreate}
              onClick={() => setCreateOpen(true)}
            >
              <Plus />
              Tambah pekerjaan
            </Button>
            {mustCheckInToCreate && (
              <Alert>
                <AlertDescription>
                  {status === "PAUSED"
                    ? "Lanjutkan bertugas dari jeda terlebih dahulu untuk membuat pekerjaan."
                    : "Check-in terlebih dahulu untuk membuat pekerjaan."}
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}

        {/* Tugas: menunggu konfirmasi + sedang dikerjakan (hidden when empty) */}
        {taskCount > 0 && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-foreground">Tugas</h2>
              <Badge variant="count">{taskCount}</Badge>
            </div>

            <div className="space-y-3">
              {[...doingWos, ...assignedWos].map((wo) => (
                <SurfaceCard key={wo.id}>
                  <WorkOrderListItem
                    workOrder={wo}
                    userId={Number(user.id)}
                    isSelecting={false}
                    selected={false}
                    acceptPending={acceptWoMutation.isPending}
                    onOpen={() => setDetailWoId(wo.id)}
                    onToggleSelection={() => {}}
                    onAccept={() => acceptWoMutation.mutate(wo.id)}
                    onReject={() => setRejectingWo(wo)}
                    onComplete={() => setCompletingWo(wo)}
                  />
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
                <div
                  key={wo.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setDetailWoId(wo.id)}
                  onKeyDown={(event) => {
                    if (
                      event.target === event.currentTarget &&
                      (event.key === "Enter" || event.key === " ")
                    ) {
                      event.preventDefault();
                      setDetailWoId(wo.id);
                    }
                  }}
                  className="block w-full space-y-2 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-[22px] last:rounded-b-[22px]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="truncate text-sm font-bold text-foreground">
                      <ClientLink clientId={wo.clientId}>
                        {wo.clientName || "Tanpa client"}
                      </ClientLink>
                      {wo.showroomName && ` — ${wo.showroomName}`}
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
                </div>
              ))}
            </SurfaceCard>
          </section>
        )}
      </div>

      <BottomNav />

      <CreateWorkOrderSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        branchId={branchScope.branchId}
      />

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
